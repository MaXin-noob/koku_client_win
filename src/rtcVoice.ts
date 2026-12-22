import VERTC, { MediaType, NetworkQuality, StreamIndex, type IRTCEngine } from '@volcengine/rtc';
import RTCAIAnsExtension, { AnsMode, EventTypes as AIAnsEventTypes } from '@volcengine/rtc/extension-ainr';

export type RtcVoiceGateMode = 'normal' | 'vad' | 'ptt';

/** 本地 VAD 的音量报告间隔（毫秒） */
const VAD_REPORT_INTERVAL_MS = 200;
/**
 * 本地 VAD 的 linearVolume 阈值：SDK 取值范围 [0,255]，
 * 其中 0-25 近似无声、26-75 低音量，因此 >=26 视为正在说话。
 */
const VAD_VOLUME_THRESHOLD = 26;
/** 话音低于阈值后的尾音保持时间（毫秒），避免吞字 */
const VAD_HOLD_MS = 600;
/** 延迟统计兜底轮询间隔（毫秒） */
const STATS_FALLBACK_INTERVAL_MS = 2000;
/** onNetworkQuality 的质量文本兜底映射（数值越大越差） */
const NETWORK_QUALITY_LABELS: Record<number, string> = {
  [NetworkQuality.UNKNOWN]: '未知',
  [NetworkQuality.EXCELLENT]: '优',
  [NetworkQuality.GOOD]: '良',
  [NetworkQuality.POOR]: '中',
  [NetworkQuality.BAD]: '差',
  [NetworkQuality.VBAD]: '极差',
  [NetworkQuality.DOWN]: '已断开',
};

export interface RtcVoiceJoinOptions {
  appId: string;
  token: string;
  roomId: string;
  userId: string;
  canPublish: boolean;
  canSubscribe: boolean;
  micOn: boolean;
  micGain: number;
  outputGain: number;
  outputMuted: boolean;
  micDeviceId?: string;
  speakerDeviceId?: string;
  /** 有效麦克风门控模式：normal=micOn 直接生效；vad=本地语音活动检测；ptt=按住说话 */
  gateMode?: RtcVoiceGateMode;
  /** 是否启用火山引擎 AI 降噪插件（默认 true，不支持时回退浏览器内置降噪） */
  aiNoiseSuppressionEnabled?: boolean;
  onVadSpeakingChange?: (speaking: boolean) => void;
  /** “谁在说话”统一检测回调：返回当前正在说话的 RTC userId 数组（本地+远端） */
  onSpeakingUsersChange?: (userIds: string[]) => void;
}

export interface RtcVoiceStats {
  /** 显示用延迟（毫秒，四舍五入）：优先本地 audioStats.rtt，缺失时回退远端 audioStats.rtt / totalRtt */
  latencyMs: number | null;
  /** 原始丢包率 0..1：取本地（上行）与远端（下行）audioLossRate 的较大值 */
  lossRate: number | null;
  /** 无毫秒延迟时的网络质量文本兜底（优/良/中/差/极差/已断开/未知） */
  networkQualityLabel: string | null;
}

export function rtcErrorMessage(error: unknown): string {
  const record = typeof error === 'object' && error !== null ? (error as { name?: unknown; message?: unknown }) : null;
  const name = typeof record?.name === 'string' ? record.name : '';
  const message = typeof record?.message === 'string' ? record.message : '';
  const raw = (message || (typeof error === 'string' ? error : String(error ?? ''))).trim();
  if (name === 'NotAllowedError' || /NotAllowedError|Permission dismissed|Permission denied/i.test(raw)) {
    return '无法使用麦克风，请检查系统麦克风权限';
  }
  if (name === 'NotFoundError' || /NotFoundError|Requested device not found/i.test(raw)) {
    return '未找到可用的麦克风设备，请检查系统音频设备';
  }
  if (name === 'NotReadableError' || /NotReadableError|Device in use/i.test(raw)) {
    return '麦克风不可用，可能被其他应用占用';
  }
  return raw.trim() || '语音连接失败，请稍后重试';
}

export class RtcVoiceSession {
  private engine: IRTCEngine | null = null;
  private options: RtcVoiceJoinOptions | null = null;
  private readonly remoteUserIds = new Set<string>();
  private readonly userVolumes = new Map<string, number>();
  private micPublished = false;
  private audioCaptureStarted = false;
  private aiNoiseSuppressionEnabled = true;
  private aiAnsExtension: RTCAIAnsExtension | null = null;
  private audioCaptureConfigApplied = false;
  private gateMode: RtcVoiceGateMode = 'normal';
  private vadActive = false;
  private vadTimer: number | null = null;
  private lastVoiceAt = 0;
  private pttHeld = false;
  private readonly speakingUserIds = new Set<string>();
  private readonly speakingTimers = new Map<string, number>();
  private localRtt: number | null = null;
  private localLossRate: number | null = null;
  private remoteRtt: number | null = null;
  private remoteTotalRtt: number | null = null;
  private remoteLossRate: number | null = null;
  private networkQualityLabel: string | null = null;
  private statsPollTimer: number | null = null;
  private readonly onStats?: (stats: RtcVoiceStats | null) => void;

  constructor(
    private readonly onError?: (message: string) => void,
    onStats?: (stats: RtcVoiceStats | null) => void,
  ) {
    this.onStats = onStats;
  }

  private notifyError(error: unknown): void {
    this.onError?.(rtcErrorMessage(error));
  }

  /**
   * 注册火山引擎 AI 降噪插件。任何失败都只 console.warn，
   * 并回退到浏览器内置 noiseSuppression，不阻断通话。
   */
  private async setupAiNoiseSuppression(engine: IRTCEngine): Promise<void> {
    try {
      const ext = new RTCAIAnsExtension();
      let supported = false;
      try {
        supported = await ext.isSupported();
      } catch (error) {
        console.warn('[RtcVoice] AI 降噪插件支持检测失败：', error);
      }
      if (!supported) {
        console.warn('[RtcVoice] 当前环境不支持 AI 降噪插件，回退浏览器内置降噪');
        return;
      }
      if (this.engine !== engine) return;
      try {
        await engine.registerExtension(ext);
      } catch (error) {
        console.warn('[RtcVoice] 注册 AI 降噪插件失败，回退浏览器内置降噪：', error);
        return;
      }
      if (this.engine !== engine) return;
      ext.on(AIAnsEventTypes.onUnsupported, (data) => {
        console.warn('[RtcVoice] AI 降噪插件不支持：', data?.message ?? '');
      });
      ext.on(AIAnsEventTypes.onOverload, (data) => {
        console.warn('[RtcVoice] AI 降噪插件负载过高：', data?.elapsedTime ?? 0);
      });
      ext.on(AIAnsEventTypes.onError, (data) => {
        console.warn('[RtcVoice] AI 降噪插件运行出错：', data?.message ?? '');
        void ext.resume().catch((error) => console.warn('[RtcVoice] AI 降噪插件恢复失败：', error));
      });
      this.aiAnsExtension = ext;
      await this.applyAiNoiseSuppression();
    } catch (error) {
      console.warn('[RtcVoice] AI 降噪插件初始化失败，回退浏览器内置降噪：', error);
    }
  }

  private async applyAiNoiseSuppression(): Promise<void> {
    const ext = this.aiAnsExtension;
    if (!ext) return;
    try {
      if (this.aiNoiseSuppressionEnabled) {
        await ext.setAnsMode(AnsMode.AUTO);
        ext.enable();
      } else {
        ext.disable();
      }
    } catch (error) {
      console.warn('[RtcVoice] 切换 AI 降噪状态失败：', error);
    }
  }

  /** 设置页「启用 AI 降噪」开关变更：有通话时立即生效；无通话时记住，下次 join 使用。 */
  setAiNoiseSuppression(enabled: boolean): void {
    if (this.aiNoiseSuppressionEnabled === enabled) return;
    this.aiNoiseSuppressionEnabled = enabled;
    void this.applyAiNoiseSuppression();
  }

  private async applyAudioCaptureConfig(engine: IRTCEngine): Promise<void> {
    if (this.audioCaptureConfigApplied) return;
    try {
      await engine.setAudioCaptureConfig({
        noiseSuppression: true,
        echoCancellation: true,
        autoGainControl: true,
      });
      this.audioCaptureConfigApplied = true;
    } catch (error) {
      console.warn('[RtcVoice] 设置浏览器内置降噪失败：', error);
    }
  }

  private resetStats(): void {
    this.stopStatsPolling();
    this.localRtt = null;
    this.localLossRate = null;
    this.remoteRtt = null;
    this.remoteTotalRtt = null;
    this.remoteLossRate = null;
    this.networkQualityLabel = null;
    this.onStats?.(null);
  }

  private emitStats(): void {
    const latency = this.localRtt ?? this.remoteRtt ?? this.remoteTotalRtt;
    const losses = [this.localLossRate, this.remoteLossRate].filter(
      (value): value is number => value !== null,
    );
    const lossRate = losses.length > 0 ? Math.max(...losses) : null;
    const networkQualityLabel = this.networkQualityLabel;
    this.onStats?.(
      latency === null && lossRate === null && networkQualityLabel === null
        ? null
        : { latencyMs: latency === null ? null : Math.round(latency), lossRate, networkQualityLabel },
    );
  }

  private clearVadTimer(): void {
    if (this.vadTimer !== null) {
      window.clearTimeout(this.vadTimer);
      this.vadTimer = null;
    }
  }

  private stopStatsPolling(): void {
    if (this.statsPollTimer !== null) {
      window.clearInterval(this.statsPollTimer);
      this.statsPollTimer = null;
    }
  }

  /** 兜底轮询：onLocalStreamStats 的 audioStats.rtt 可能缺失，改从 getLocalAudioStats/getRemoteAudioStats 取。 */
  private pollAudioStats(): void {
    const engine = this.engine;
    if (!engine) return;
    try {
      const localAudio = engine.getLocalAudioStats()?.mainAudioStats;
      if (localAudio) {
        if (Number.isFinite(localAudio.rtt) && localAudio.rtt > 0) this.localRtt = localAudio.rtt;
        if (Number.isFinite(localAudio.audioLossRate)) this.localLossRate = localAudio.audioLossRate;
      }
      let remoteRtt: number | null = null;
      let remoteTotalRtt: number | null = null;
      let remoteLossRate: number | null = null;
      for (const list of Object.values(engine.getRemoteAudioStats() ?? {})) {
        for (const userStats of list ?? []) {
          const audio = userStats?.mainAudioStats;
          if (!audio) continue;
          if (Number.isFinite(audio.rtt) && audio.rtt > 0) remoteRtt = Math.max(remoteRtt ?? 0, audio.rtt);
          if (Number.isFinite(audio.totalRtt) && audio.totalRtt > 0) {
            remoteTotalRtt = Math.max(remoteTotalRtt ?? 0, audio.totalRtt);
          }
          if (Number.isFinite(audio.audioLossRate)) remoteLossRate = Math.max(remoteLossRate ?? 0, audio.audioLossRate);
        }
      }
      if (remoteRtt !== null) this.remoteRtt = remoteRtt;
      if (remoteTotalRtt !== null) this.remoteTotalRtt = remoteTotalRtt;
      if (remoteLossRate !== null) this.remoteLossRate = remoteLossRate;
      this.emitStats();
    } catch {
      // 统计接口偶发失败不影响通话
    }
  }

  private startStatsPolling(): void {
    this.stopStatsPolling();
    this.pollAudioStats();
    this.statsPollTimer = window.setInterval(() => this.pollAudioStats(), STATS_FALLBACK_INTERVAL_MS);
  }

  private emitSpeakingUsers(): void {
    this.options?.onSpeakingUsersChange?.([...this.speakingUserIds]);
  }

  private markSpeaking(userId: string): void {
    if (!userId) return;
    if (!this.speakingUserIds.has(userId)) {
      this.speakingUserIds.add(userId);
      this.emitSpeakingUsers();
    }
    const previous = this.speakingTimers.get(userId);
    if (previous !== undefined) window.clearTimeout(previous);
    const timer = window.setTimeout(() => {
      this.speakingTimers.delete(userId);
      if (this.speakingUserIds.delete(userId)) this.emitSpeakingUsers();
    }, VAD_HOLD_MS);
    this.speakingTimers.set(userId, timer);
  }

  private clearSpeaking(userId: string): void {
    const timer = this.speakingTimers.get(userId);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      this.speakingTimers.delete(userId);
    }
    if (this.speakingUserIds.delete(userId)) this.emitSpeakingUsers();
  }

  private clearAllSpeaking(): void {
    for (const timer of this.speakingTimers.values()) window.clearTimeout(timer);
    this.speakingTimers.clear();
    if (this.speakingUserIds.size > 0) {
      this.speakingUserIds.clear();
      this.emitSpeakingUsers();
    }
  }

  private resetVadState(): void {
    this.clearVadTimer();
    if (this.vadActive) {
      this.vadActive = false;
      this.options?.onVadSpeakingChange?.(false);
    }
  }

  private shouldTransmit(): boolean {
    if (!this.options?.micOn) return false;
    if (this.gateMode === 'vad') return this.vadActive;
    if (this.gateMode === 'ptt') return this.pttHeld;
    return true;
  }

  private shouldCapture(): boolean {
    if (!this.options?.micOn) return false;
    if (this.gateMode === 'ptt') return this.pttHeld;
    // VAD 模式需要保持本地采集，才能收到 onLocalAudioPropertiesReport 的 linearVolume。
    return true;
  }

  private async syncMicState(): Promise<void> {
    const engine = this.engine;
    if (!engine || !this.options || !this.options.canPublish) return;
    const shouldCapture = this.shouldCapture();
    const shouldTransmit = this.shouldTransmit();
    if (shouldCapture && !this.audioCaptureStarted) {
      await engine.startAudioCapture();
      this.audioCaptureStarted = true;
    }
    if (!shouldCapture && this.audioCaptureStarted) {
      if (this.micPublished) {
        await engine.unpublishStream(MediaType.AUDIO);
        this.micPublished = false;
      }
      await engine.stopAudioCapture();
      this.audioCaptureStarted = false;
      return;
    }
    if (shouldTransmit && !this.micPublished) {
      await engine.publishStream(MediaType.AUDIO);
      this.micPublished = true;
    } else if (!shouldTransmit && this.micPublished) {
      await engine.unpublishStream(MediaType.AUDIO);
      this.micPublished = false;
    }
  }

  private setVadActive(active: boolean): void {
    if (this.vadActive === active) return;
    this.vadActive = active;
    this.options?.onVadSpeakingChange?.(active);
    void this.syncMicState().catch((error) => this.notifyError(error));
  }

  private handleLocalAudioPropertiesReport(
    event: Array<{ streamIndex: StreamIndex; audioPropertiesInfo: { linearVolume: number } }>,
  ): void {
    let volume = 0;
    for (const info of event) {
      if (info.streamIndex === StreamIndex.STREAM_INDEX_MAIN) {
        volume = Math.max(volume, info.audioPropertiesInfo?.linearVolume ?? 0);
      }
    }
    const userId = this.options?.userId;
    const localAllowed = Boolean(this.options?.micOn) && (this.gateMode !== 'ptt' || this.pttHeld);
    if (userId) {
      if (localAllowed && volume >= VAD_VOLUME_THRESHOLD) this.markSpeaking(userId);
      else if (!localAllowed) this.clearSpeaking(userId);
    }
    if (this.gateMode !== 'vad' || !this.options?.micOn) return;
    if (volume >= VAD_VOLUME_THRESHOLD) {
      this.lastVoiceAt = Date.now();
      this.clearVadTimer();
      this.vadTimer = window.setTimeout(() => {
        this.vadTimer = null;
        if (Date.now() - this.lastVoiceAt >= VAD_HOLD_MS) this.setVadActive(false);
      }, VAD_HOLD_MS);
      this.setVadActive(true);
    }
  }

  private handleRemoteAudioPropertiesReport(
    event: Array<{
      streamKey: { userId: string; streamIndex: StreamIndex };
      audioPropertiesInfo: { linearVolume: number };
    }>,
  ): void {
    for (const info of event) {
      if (info.streamKey.streamIndex !== StreamIndex.STREAM_INDEX_MAIN) continue;
      const userId = info.streamKey.userId;
      const volume = info.audioPropertiesInfo?.linearVolume ?? 0;
      if (userId && volume >= VAD_VOLUME_THRESHOLD) this.markSpeaking(userId);
    }
  }

  private applyCaptureVolume(): void {
    if (!this.engine || !this.options) return;
    this.engine.setCaptureVolume(StreamIndex.STREAM_INDEX_MAIN, Math.round(this.options.micGain * 100));
  }

  private applyPlaybackVolume(): void {
    if (!this.engine || !this.options) return;
    const base = this.options.outputMuted ? 0 : Math.round(this.options.outputGain * 100);
    for (const userId of this.remoteUserIds) {
      const volume = Math.min(400, Math.round(base * (this.userVolumes.get(userId) ?? 1)));
      this.engine.setPlaybackVolume(userId, StreamIndex.STREAM_INDEX_MAIN, volume);
    }
  }

  /** 按 RTC userId 设置个人音量倍率（0–2，0 = 单独静音）。未在房间内也会先记住。 */
  setUserVolume(userId: string, gain: number): void {
    if (!Number.isFinite(gain)) return;
    const next = Math.min(2, Math.max(0, gain));
    if (next === 1) this.userVolumes.delete(userId);
    else this.userVolumes.set(userId, next);
    this.applyPlaybackVolume();
  }

  /** 用完整的 RTC userId → 音量倍率映射替换逐用户音量。 */
  setUserVolumes(volumes: Record<string, number>): void {
    this.userVolumes.clear();
    for (const [userId, gain] of Object.entries(volumes)) {
      if (!Number.isFinite(gain)) continue;
      const next = Math.min(2, Math.max(0, gain));
      if (next !== 1) this.userVolumes.set(userId, next);
    }
    this.applyPlaybackVolume();
  }

  async join(options: RtcVoiceJoinOptions): Promise<void> {
    this.options = options;
    this.gateMode = options.gateMode ?? 'normal';
    if (options.aiNoiseSuppressionEnabled !== undefined) {
      this.aiNoiseSuppressionEnabled = options.aiNoiseSuppressionEnabled;
    }
    this.audioCaptureStarted = false;
    this.audioCaptureConfigApplied = false;
    this.micPublished = false;
    this.pttHeld = false;
    this.vadActive = false;
    this.clearVadTimer();
    this.clearAllSpeaking();
    const engine = VERTC.createEngine(options.appId);
    this.engine = engine;
    this.resetStats();
    await this.setupAiNoiseSuppression(engine);

    engine.on(VERTC.events.onUserJoined, (event) => {
      this.remoteUserIds.add(event.userInfo.userId);
      this.applyPlaybackVolume();
    });
    engine.on(VERTC.events.onUserLeave, (event) => {
      this.remoteUserIds.delete(event.userInfo.userId);
      this.clearSpeaking(event.userInfo.userId);
    });
    engine.on(VERTC.events.onUserPublishStream, (event) => {
      this.remoteUserIds.add(event.userId);
      this.applyPlaybackVolume();
    });
    engine.on(VERTC.events.onError, (event) => {
      this.notifyError(new Error(`RTC 错误：${event.errorCode}`));
    });
    engine.on(VERTC.events.onLocalStreamStats, (stats) => {
      if (stats.isScreen) return;
      if (Number.isFinite(stats.audioStats.rtt) && stats.audioStats.rtt > 0) this.localRtt = stats.audioStats.rtt;
      if (Number.isFinite(stats.audioStats.audioLossRate)) this.localLossRate = stats.audioStats.audioLossRate;
      this.emitStats();
    });
    engine.on(VERTC.events.onRemoteStreamStats, (stats) => {
      if (stats.isScreen) return;
      if (Number.isFinite(stats.audioStats.rtt) && stats.audioStats.rtt > 0) this.remoteRtt = stats.audioStats.rtt;
      if (Number.isFinite(stats.audioStats.totalRtt) && stats.audioStats.totalRtt > 0) {
        this.remoteTotalRtt = stats.audioStats.totalRtt;
      }
      if (Number.isFinite(stats.audioStats.audioLossRate)) this.remoteLossRate = stats.audioStats.audioLossRate;
      this.emitStats();
    });
    engine.on(VERTC.events.onNetworkQuality, (uplinkQuality, downlinkQuality) => {
      this.networkQualityLabel = NETWORK_QUALITY_LABELS[Math.max(uplinkQuality, downlinkQuality)] ?? '未知';
      this.emitStats();
    });
    engine.on(VERTC.events.onLocalAudioPropertiesReport, (event) => {
      this.handleLocalAudioPropertiesReport(event);
    });
    engine.on(VERTC.events.onRemoteAudioPropertiesReport, (event) => {
      this.handleRemoteAudioPropertiesReport(event);
    });
    engine.enableAudioPropertiesReport({ interval: VAD_REPORT_INTERVAL_MS });

    try {
      await engine.joinRoom(
        options.token,
        options.roomId,
        { userId: options.userId },
        {
          isAutoPublish: false,
          isAutoSubscribeAudio: options.canSubscribe,
          isAutoSubscribeVideo: false,
        },
      );
      if (this.engine !== engine) return;

      if (options.micDeviceId) {
        try {
          await engine.setAudioCaptureDevice(options.micDeviceId);
        } catch (error) {
          this.notifyError(error);
        }
      }
      if (options.speakerDeviceId) {
        try {
          await engine.setAudioPlaybackDevice(options.speakerDeviceId);
        } catch (error) {
          this.notifyError(error);
        }
      }
      await this.applyAudioCaptureConfig(engine);
      await this.syncMicState();
      this.applyCaptureVolume();
      this.applyPlaybackVolume();
      this.startStatsPolling();
    } catch (error) {
      this.resetStats();
      this.notifyError(error);
      throw error;
    }
  }

  async setMic(on: boolean): Promise<void> {
    if (!this.options) return;
    this.options.micOn = on;
    if (!on) {
      this.resetVadState();
      this.clearSpeaking(this.options.userId);
    }
    try {
      await this.syncMicState();
    } catch (error) {
      this.notifyError(error);
      throw error;
    }
  }

  setGateMode(mode: RtcVoiceGateMode): void {
    if (this.gateMode === mode) return;
    this.gateMode = mode;
    if (mode === 'vad') {
      this.clearVadTimer();
    } else {
      this.resetVadState();
    }
    if (mode !== 'ptt') this.pttHeld = false;
    void this.syncMicState().catch((error) => this.notifyError(error));
  }

  setPttHeld(held: boolean): void {
    if (this.pttHeld === held) return;
    this.pttHeld = held;
    if (!held && this.options?.userId) this.clearSpeaking(this.options.userId);
    if (this.gateMode === 'ptt') {
      void this.syncMicState().catch((error) => this.notifyError(error));
    }
  }

  setMicGain(value: number): void {
    if (!this.options) return;
    this.options.micGain = value;
    this.applyCaptureVolume();
  }

  setOutputGain(value: number): void {
    if (!this.options) return;
    this.options.outputGain = value;
    this.applyPlaybackVolume();
  }

  setOutputMuted(muted: boolean): void {
    if (!this.options) return;
    this.options.outputMuted = muted;
    this.applyPlaybackVolume();
  }

  async setDevices(micDeviceId: string, speakerDeviceId: string): Promise<void> {
    if (!this.options) return;
    this.options.micDeviceId = micDeviceId;
    this.options.speakerDeviceId = speakerDeviceId;
    const engine = this.engine;
    if (!engine) return;
    if (micDeviceId) {
      try {
        await engine.setAudioCaptureDevice(micDeviceId);
      } catch (error) {
        this.notifyError(error);
      }
    }
    if (speakerDeviceId) {
      try {
        await engine.setAudioPlaybackDevice(speakerDeviceId);
      } catch (error) {
        this.notifyError(error);
      }
    }
  }

  async leave(): Promise<void> {
    const engine = this.engine;
    const aiAnsExtension = this.aiAnsExtension;
    this.aiAnsExtension = null;
    this.audioCaptureConfigApplied = false;
    this.clearVadTimer();
    if (this.vadActive) {
      this.vadActive = false;
      this.options?.onVadSpeakingChange?.(false);
    }
    this.clearAllSpeaking();
    this.audioCaptureStarted = false;
    this.pttHeld = false;
    this.gateMode = 'normal';
    this.engine = null;
    this.options = null;
    this.remoteUserIds.clear();
    this.micPublished = false;
    this.resetStats();
    if (aiAnsExtension) {
      try {
        aiAnsExtension.disable();
      } catch {
        // 插件已释放时忽略
      }
    }
    if (!engine) return;
    try {
      await engine.stopAudioCapture();
    } catch {
      // 未采集时忽略
    }
    try {
      await engine.leaveRoom();
    } catch {
      // 已离线时忽略
    }
    try {
      VERTC.destroyEngine(engine);
    } catch {
      // 已销毁时忽略
    }
  }
}

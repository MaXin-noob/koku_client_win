import VERTC, { MediaType, StreamIndex, type IRTCEngine } from '@volcengine/rtc';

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
}

export interface RtcVoiceStats {
  /** 显示用延迟（毫秒，四舍五入）：优先本地 audioStats.rtt，缺失时回退远端 audioStats.rtt / totalRtt */
  latencyMs: number | null;
  /** 原始丢包率 0..1：取本地（上行）与远端（下行）audioLossRate 的较大值 */
  lossRate: number | null;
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
  private micPublished = false;
  private localRtt: number | null = null;
  private localLossRate: number | null = null;
  private remoteRtt: number | null = null;
  private remoteTotalRtt: number | null = null;
  private remoteLossRate: number | null = null;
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

  private resetStats(): void {
    this.localRtt = null;
    this.localLossRate = null;
    this.remoteRtt = null;
    this.remoteTotalRtt = null;
    this.remoteLossRate = null;
    this.onStats?.(null);
  }

  private emitStats(): void {
    const latency = this.localRtt ?? this.remoteRtt ?? this.remoteTotalRtt;
    const losses = [this.localLossRate, this.remoteLossRate].filter(
      (value): value is number => value !== null,
    );
    const lossRate = losses.length > 0 ? Math.max(...losses) : null;
    this.onStats?.(
      latency === null && lossRate === null
        ? null
        : { latencyMs: latency === null ? null : Math.round(latency), lossRate },
    );
  }

  private applyCaptureVolume(): void {
    if (!this.engine || !this.options) return;
    this.engine.setCaptureVolume(StreamIndex.STREAM_INDEX_MAIN, Math.round(this.options.micGain * 100));
  }

  private applyPlaybackVolume(): void {
    if (!this.engine || !this.options) return;
    const volume = this.options.outputMuted ? 0 : Math.round(this.options.outputGain * 100);
    for (const userId of this.remoteUserIds) {
      this.engine.setPlaybackVolume(userId, StreamIndex.STREAM_INDEX_MAIN, volume);
    }
  }

  async join(options: RtcVoiceJoinOptions): Promise<void> {
    this.options = options;
    const engine = VERTC.createEngine(options.appId);
    this.engine = engine;
    this.resetStats();

    engine.on(VERTC.events.onUserJoined, (event) => {
      this.remoteUserIds.add(event.userInfo.userId);
      this.applyPlaybackVolume();
    });
    engine.on(VERTC.events.onUserLeave, (event) => {
      this.remoteUserIds.delete(event.userInfo.userId);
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
      this.localRtt = Number.isFinite(stats.audioStats.rtt) ? stats.audioStats.rtt : null;
      this.localLossRate = Number.isFinite(stats.audioStats.audioLossRate)
        ? stats.audioStats.audioLossRate
        : null;
      this.emitStats();
    });
    engine.on(VERTC.events.onRemoteStreamStats, (stats) => {
      if (stats.isScreen) return;
      this.remoteRtt = Number.isFinite(stats.audioStats.rtt) ? stats.audioStats.rtt : null;
      this.remoteTotalRtt = Number.isFinite(stats.audioStats.totalRtt) ? stats.audioStats.totalRtt : null;
      this.remoteLossRate = Number.isFinite(stats.audioStats.audioLossRate)
        ? stats.audioStats.audioLossRate
        : null;
      this.emitStats();
    });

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
      if (options.micOn && options.canPublish) {
        await engine.startAudioCapture();
        await engine.publishStream(MediaType.AUDIO);
        this.micPublished = true;
      }
      this.applyCaptureVolume();
      this.applyPlaybackVolume();
    } catch (error) {
      this.resetStats();
      this.notifyError(error);
      throw error;
    }
  }

  async setMic(on: boolean): Promise<void> {
    if (!this.options) return;
    this.options.micOn = on;
    const engine = this.engine;
    if (!engine || !this.options.canPublish) return;
    try {
      if (on) {
        if (!this.micPublished) {
          await engine.startAudioCapture();
          await engine.publishStream(MediaType.AUDIO);
          this.micPublished = true;
        }
      } else {
        if (this.micPublished) {
          await engine.unpublishStream(MediaType.AUDIO);
          this.micPublished = false;
        }
        await engine.stopAudioCapture();
      }
    } catch (error) {
      this.notifyError(error);
      throw error;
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
    this.engine = null;
    this.options = null;
    this.remoteUserIds.clear();
    this.micPublished = false;
    this.resetStats();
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

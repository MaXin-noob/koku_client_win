export type VadMode = 'auto' | 'activity' | 'ptt';
export type SpeakingOverlaySide = 'left' | 'right';

export interface VoiceSettings {
  micDeviceId: string;
  speakerDeviceId: string;
  pttEnabled: boolean;
  vadMode: VadMode;
  aiNoiseSuppressionEnabled: boolean;
  autoActivateOnServerSwitch: boolean;
  autoReactivate: boolean;
  speakingOverlayEnabled: boolean;
  speakingOverlaySide: SpeakingOverlaySide;
}

export interface AudioDeviceOption {
  deviceId: string;
  label: string;
}

export const VOICE_SETTINGS_EVENT = 'kuko:voice-settings-changed';

const STORAGE_KEY = 'kuko.voiceSettings';
const LAST_VOICE_CHANNEL_KEY = 'kuko.lastVoiceChannel';

export interface LastVoiceChannelState {
  roomId: string;
  micOn: boolean;
}

export function readLastVoiceChannelState(): LastVoiceChannelState | null {
  try {
    const raw = localStorage.getItem(LAST_VOICE_CHANNEL_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<LastVoiceChannelState>;
    if (typeof value.roomId !== 'string' || !value.roomId) return null;
    return { roomId: value.roomId, micOn: value.micOn === true };
  } catch {
    return null;
  }
}

export function writeLastVoiceChannelState(state: LastVoiceChannelState): void {
  try {
    localStorage.setItem(LAST_VOICE_CHANNEL_KEY, JSON.stringify(state));
  } catch {
    // 本地存储不可用时忽略
  }
}

const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  micDeviceId: '',
  speakerDeviceId: '',
  pttEnabled: false,
  vadMode: 'auto',
  aiNoiseSuppressionEnabled: true,
  autoActivateOnServerSwitch: true,
  autoReactivate: true,
  speakingOverlayEnabled: true,
  speakingOverlaySide: 'left',
};

function normalizeVoiceSettings(raw: unknown): VoiceSettings {
  const value = raw && typeof raw === 'object' ? (raw as Partial<VoiceSettings>) : {};
  const vadMode: VadMode =
    value.vadMode === 'activity' || value.vadMode === 'ptt' ? value.vadMode : 'auto';
  return {
    micDeviceId: typeof value.micDeviceId === 'string' ? value.micDeviceId : '',
    speakerDeviceId: typeof value.speakerDeviceId === 'string' ? value.speakerDeviceId : '',
    pttEnabled: value.pttEnabled === true,
    vadMode,
    aiNoiseSuppressionEnabled: value.aiNoiseSuppressionEnabled !== false,
    autoActivateOnServerSwitch: value.autoActivateOnServerSwitch !== false,
    autoReactivate: value.autoReactivate !== false,
    speakingOverlayEnabled: value.speakingOverlayEnabled !== false,
    speakingOverlaySide: value.speakingOverlaySide === 'right' ? 'right' : 'left',
  };
}

export function readVoiceSettings(): VoiceSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? normalizeVoiceSettings(JSON.parse(raw)) : { ...DEFAULT_VOICE_SETTINGS };
  } catch {
    return { ...DEFAULT_VOICE_SETTINGS };
  }
}

export function writeVoiceSettings(next: VoiceSettings): VoiceSettings {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // 本地存储不可用时忽略
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(VOICE_SETTINGS_EVENT));
  }
  return next;
}

export function updateVoiceSettings(patch: Partial<VoiceSettings>): VoiceSettings {
  return writeVoiceSettings({ ...readVoiceSettings(), ...patch });
}

export async function enumerateAudioDevices(kind: 'audioinput' | 'audiooutput'): Promise<AudioDeviceOption[]> {
  try {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return [];
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((device) => device.kind === kind)
      .map((device, index) => ({
        deviceId: device.deviceId,
        label:
          device.label?.trim() ||
          (kind === 'audioinput' ? `麦克风 ${index + 1}` : `扬声器 ${index + 1}`),
      }));
  } catch {
    return [];
  }
}

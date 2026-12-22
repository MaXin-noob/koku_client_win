import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Avatar, Button, Checkbox, Input, Select, Toast } from '@douyinfe/semi-ui';
import { getVersion } from '@tauri-apps/api/app';
import type { KukoUser } from '../api';
import { deleteAvatar, friendlyError, updateMe, uploadAvatar } from '../api';
import { changeCloudBasePassword } from '../cloudbaseAuth';
import { checkForUpdatesManually } from '../updater';
import {
  enumerateAudioDevices,
  readVoiceSettings,
  updateVoiceSettings,
  type AudioDeviceOption,
  type VoiceSettings,
} from '../voiceSettings';
import { POKE_TEXT_MAX, readPokeText, savePokeText } from '../pokeSettings';
import { APP_VERSION } from '../appVersion';
import './user-settings.css';

const USERNAME_RE = /^[A-Za-z0-9_.-]{3,32}$/;
const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

export type UserSettingsSection = 'profile' | 'security' | 'interaction' | 'voice' | 'version';

const SETTINGS_SECTIONS: Array<{ key: UserSettingsSection; label: string }> = [
  { key: 'profile', label: '个人资料' },
  { key: 'security', label: '账号安全' },
  { key: 'interaction', label: '互动' },
  { key: 'voice', label: '语音设置' },
  { key: 'version', label: '版本设置' },
];

const SECTION_ANCHOR_PREFIX = 'us-cat-';

function sectionAnchorId(section: UserSettingsSection): string {
  return `${SECTION_ANCHOR_PREFIX}${section}`;
}

interface UserSettingsPageProps {
  user: KukoUser;
  sessionToken: string;
  onUserChange: (user: KukoUser) => void;
  outputGain?: number;
  onOutputGainChange?: (value: number) => void;
  onClose?: () => void;
  initialSection?: UserSettingsSection;
}

function displayNameOf(user: KukoUser): string {
  return user.username?.trim() || user.email?.trim() || 'KUKO 用户';
}

function initialOf(name: string): string {
  return Array.from(name)[0]?.toUpperCase() ?? '?';
}

export default function UserSettingsPage({
  user,
  sessionToken,
  onUserChange,
  outputGain = 1,
  onOutputGainChange,
  onClose,
  initialSection = 'profile',
}: UserSettingsPageProps) {
  const [activeSection, setActiveSection] = useState<UserSettingsSection>(initialSection);
  const [username, setUsername] = useState(user.username ?? '');
  const [usernameBusy, setUsernameBusy] = useState(false);
  const [usernameError, setUsernameError] = useState('');
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [voiceSettings, setVoiceSettings] = useState<VoiceSettings>(() => readVoiceSettings());
  const [pokeText, setPokeText] = useState(() => readPokeText());
  const [audioInputs, setAudioInputs] = useState<AudioDeviceOption[]>([]);
  const [audioOutputs, setAudioOutputs] = useState<AudioDeviceOption[]>([]);
  const contentRef = useRef<HTMLElement | null>(null);
  const scrollLockRef = useRef(0);
  const scrollLockTimerRef = useRef<number | null>(null);
  const [appVersion, setAppVersion] = useState('');
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const checkUpdatesInFlightRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    const loadDevices = async () => {
      const [inputs, outputs] = await Promise.all([
        enumerateAudioDevices('audioinput'),
        enumerateAudioDevices('audiooutput'),
      ]);
      if (cancelled) return;
      setAudioInputs(inputs);
      setAudioOutputs(outputs);
    };
    void loadDevices();
    const media = navigator.mediaDevices;
    media?.addEventListener?.('devicechange', loadDevices);
    return () => {
      cancelled = true;
      media?.removeEventListener?.('devicechange', loadDevices);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const isTauriRuntime = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
    if (!isTauriRuntime) {
      setAppVersion(APP_VERSION);
      return () => {
        cancelled = true;
      };
    }
    void getVersion()
      .then((version) => {
        if (!cancelled) setAppVersion(version);
      })
      .catch((error) => {
        console.error('读取应用版本失败：', error);
        if (!cancelled) setAppVersion(APP_VERSION);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const changeVoiceSettings = (patch: Partial<VoiceSettings>) => {
    setVoiceSettings(updateVoiceSettings(patch));
  };

  useEffect(() => {
    setUsername(user.username ?? '');
    setUsernameError('');
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPasswordError('');
  }, [user]);

  const displayName = displayNameOf(user);
  const avatarSrc = user.avatar?.trim() || undefined;

  const saveUsername = async () => {
    const next = username.trim();
    if (!USERNAME_RE.test(next)) {
      setUsernameError('用户名需为 3–32 位，只能包含字母、数字、下划线、点和短横线');
      return;
    }
    if (next === (user.username ?? '')) return;
    setUsernameError('');
    setUsernameBusy(true);
    try {
      const result = await updateMe(sessionToken, { username: next });
      onUserChange(result.user);
      Toast.success('用户名已更新');
    } catch (error) {
      setUsernameError(friendlyError(error));
    } finally {
      setUsernameBusy(false);
    }
  };

  const pickAvatar = () => fileRef.current?.click();

  const onAvatarFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!AVATAR_TYPES.includes(file.type)) {
      Toast.error('仅支持 JPEG、PNG、GIF、WebP 图片');
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      Toast.error('头像文件不能超过 5 MiB');
      return;
    }
    setAvatarBusy(true);
    try {
      const result = await uploadAvatar(sessionToken, file);
      onUserChange(result.user);
      Toast.success('头像已更新');
    } catch (error) {
      Toast.error(friendlyError(error));
    } finally {
      setAvatarBusy(false);
    }
  };

  const removeAvatar = async () => {
    setAvatarBusy(true);
    try {
      const result = await deleteAvatar(sessionToken);
      onUserChange(result.user);
      Toast.success('头像已删除');
    } catch (error) {
      Toast.error(friendlyError(error));
    } finally {
      setAvatarBusy(false);
    }
  };

  const savePassword = async () => {
    if (!currentPassword) {
      setPasswordError('请输入当前密码');
      return;
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      setPasswordError('新密码需为 8–128 位');
      return;
    }
    if (newPassword === currentPassword) {
      setPasswordError('新密码不能与当前密码相同');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('两次输入的新密码不一致');
      return;
    }
    setPasswordError('');
    setPasswordBusy(true);
    try {
      await changeCloudBasePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      Toast.success('密码已修改');
    } catch (error) {
      setPasswordError(friendlyError(error));
    } finally {
      setPasswordBusy(false);
    }
  };

  const scrollToSection = (section: UserSettingsSection, behavior: ScrollBehavior = 'smooth') => {
    const main = contentRef.current;
    if (!main) return;
    const target = main.querySelector<HTMLElement>(`#${sectionAnchorId(section)}`);
    if (!target) return;
    const top =
      target.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop - 12;
    main.scrollTo({ top: Math.max(0, top), behavior });
  };

  const updateActiveSectionFromScroll = () => {
    const main = contentRef.current;
    if (!main || Date.now() < scrollLockRef.current) return;
    const threshold = main.scrollTop + 24;
    let current: UserSettingsSection = SETTINGS_SECTIONS[0].key;
    for (const item of SETTINGS_SECTIONS) {
      const target = main.querySelector<HTMLElement>(`#${sectionAnchorId(item.key)}`);
      if (!target) continue;
      const top =
        target.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop;
      if (top <= threshold) current = item.key;
    }
    if (main.scrollTop + main.clientHeight >= main.scrollHeight - 2) {
      current = SETTINGS_SECTIONS[SETTINGS_SECTIONS.length - 1].key;
    }
    setActiveSection(current);
  };

  const handleSectionClick = (section: UserSettingsSection) => {
    setActiveSection(section);
    scrollLockRef.current = Date.now() + 800;
    if (scrollLockTimerRef.current !== null) window.clearTimeout(scrollLockTimerRef.current);
    scrollLockTimerRef.current = window.setTimeout(() => {
      scrollLockRef.current = 0;
      scrollLockTimerRef.current = null;
    }, 800);
    scrollToSection(section);
  };

  const handleCheckUpdates = async () => {
    if (checkUpdatesInFlightRef.current) return;
    checkUpdatesInFlightRef.current = true;
    setCheckingUpdate(true);
    try {
      await checkForUpdatesManually();
    } finally {
      checkUpdatesInFlightRef.current = false;
      setCheckingUpdate(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setActiveSection(initialSection);
      scrollLockRef.current = Date.now() + 800;
      scrollToSection(initialSection);
      scrollLockTimerRef.current = window.setTimeout(() => {
        scrollLockRef.current = 0;
        scrollLockTimerRef.current = null;
      }, 800);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [initialSection]);

  useEffect(() => {
    const handleResize = () => updateActiveSectionFromScroll();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return (
    <div className="us-settings-page">
      <header className="us-settings-header">
        <Button className="us-settings-back" theme="borderless" type="tertiary" onClick={onClose}>
          ← 返回
        </Button>
        <h1 className="us-settings-title">设置</h1>
      </header>

      <div className="us-settings-body">
        <nav className="us-settings-nav" aria-label="设置分类">
          {SETTINGS_SECTIONS.map((item) => (
            <Button
              key={item.key}
              htmlType="button"
              theme="borderless"
              type="tertiary"
              className={`us-settings-nav-item${activeSection === item.key ? ' is-active' : ''}`}
              aria-current={activeSection === item.key ? 'page' : undefined}
              onClick={() => handleSectionClick(item.key)}
            >
              {item.label}
            </Button>
          ))}
        </nav>

        <main ref={contentRef} className="us-settings-main" onScroll={updateActiveSectionFromScroll}>
          <section id="us-cat-profile" className="us-settings-panel" aria-label="个人资料">
              <h2 className="us-settings-panel-title">个人资料</h2>
              <div className="us-profile">
                <Avatar size="large" src={avatarSrc} className="us-avatar">
                  {initialOf(displayName)}
                </Avatar>
                <div className="us-profile-info">
                  <div className="us-profile-name">{displayName}</div>
                  <div className="us-profile-email">{user.email}</div>
                </div>
              </div>

              <section className="us-section">
                <h3 className="us-section-title">头像</h3>
                <p className="us-desc">支持 JPEG、PNG、GIF、WebP，文件不超过 5 MiB。</p>
                <div className="us-avatar-actions">
                  <input
                    ref={fileRef}
                    className="us-file-input"
                    type="file"
                    accept="image/jpeg,image/png,image/gif,image/webp"
                    onChange={onAvatarFile}
                  />
                  <Button size="small" disabled={avatarBusy} onClick={pickAvatar}>
                    {avatarSrc ? '更换头像' : '上传头像'}
                  </Button>
                  {avatarSrc && (
                    <Button size="small" type="danger" disabled={avatarBusy} onClick={removeAvatar}>
                      删除头像
                    </Button>
                  )}
                </div>
              </section>

              <section className="us-section">
                <h3 className="us-section-title">用户名</h3>
                <div className="us-row">
                  <Input
                    aria-label="用户名"
                    composition
                    value={username}
                    onChange={(value) => setUsername(value)}
                    placeholder="输入新的用户名"
                    maxLength={32}
                    showClear
                    onEnterPress={(e) => {
                      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                      void saveUsername();
                    }}
                  />
                  <Button
                    theme="solid"
                    type="primary"
                    disabled={usernameBusy || username.trim() === (user.username ?? '')}
                    onClick={saveUsername}
                  >
                    保存
                  </Button>
                </div>
                <p className="us-desc">3–32 位，只能包含字母、数字、下划线、点和短横线；用户名仅用于展示，不能用于登录。</p>
                {usernameError && <div className="us-error">{usernameError}</div>}
              </section>

              <section className="us-section">
                <h3 className="us-section-title">邮箱</h3>
                <Input aria-label="邮箱" value={user.email} disabled composition />
                <p className="us-desc">邮箱不可修改。</p>
              </section>
          </section>

          <section id="us-cat-security" className="us-settings-panel" aria-label="账号安全">
              <h2 className="us-settings-panel-title">账号安全</h2>
              <section className="us-section">
                <h3 className="us-section-title">修改密码</h3>
                <div className="us-password-fields">
                  <Input
                    aria-label="当前密码"
                    composition
                    type="password"
                    value={currentPassword}
                    onChange={setCurrentPassword}
                    placeholder="当前密码"
                    autoComplete="current-password"
                  />
                  <Input
                    aria-label="新密码"
                    composition
                    type="password"
                    value={newPassword}
                    onChange={setNewPassword}
                    placeholder="新密码（8–128 位）"
                    autoComplete="new-password"
                  />
                  <Input
                    aria-label="确认新密码"
                    composition
                    type="password"
                    value={confirmPassword}
                    onChange={setConfirmPassword}
                    placeholder="确认新密码"
                    autoComplete="new-password"
                  />
                </div>
                {passwordError && <div className="us-error">{passwordError}</div>}
                <div className="us-password-actions">
                  <Button theme="solid" type="primary" loading={passwordBusy} onClick={savePassword}>
                    修改密码
                  </Button>
                </div>
              </section>
          </section>

          <section id="us-cat-interaction" className="us-settings-panel" aria-label="互动">
              <h2 className="us-settings-panel-title">互动</h2>
              <section className="us-section">
                <h3 className="us-section-title">戳一戳</h3>
                <div className="us-field-row">
                  <label className="us-field-label" htmlFor="us-poke-text">戳一戳消息</label>
                  <Input
                    id="us-poke-text"
                    aria-label="戳一戳消息"
                    value={pokeText}
                    onChange={(value) => {
                      setPokeText(value);
                      savePokeText(value);
                    }}
                    placeholder="戳了你一下"
                    maxLength={POKE_TEXT_MAX}
                    composition
                  />
                </div>
                <p className="us-desc">别人被你戳时看到的内容；留空则显示默认的「戳了你一下」。</p>
              </section>
          </section>

          <section id="us-cat-voice" className="us-settings-panel us-voice-section" aria-label="语音设置">
              <span id="us-voice-section" aria-hidden="true" />
              <h2 className="us-settings-panel-title">语音设置</h2>
              <h3 className="us-voice-heading">麦克风</h3>
              <div className="us-field-row">
                <label className="us-field-label" htmlFor="us-mic-device">捕获设备</label>
                <Select
                  id="us-mic-device"
                  className="us-field-select"
                  aria-label="捕获设备"
                  value={voiceSettings.micDeviceId}
                  onChange={(value) => changeVoiceSettings({ micDeviceId: String(value) })}
                >
                  <Select.Option value="">系统默认设备</Select.Option>
                  {audioInputs.map((device) => (
                    <Select.Option key={device.deviceId || device.label} value={device.deviceId}>
                      {device.label}
                    </Select.Option>
                  ))}
                </Select>
              </div>
              {audioInputs.length === 0 && <p className="us-desc">未检测到音频输入设备，将使用系统默认设备。</p>}
              <Checkbox
                className="us-check-row"
                checked={voiceSettings.pttEnabled}
                onChange={(event) => changeVoiceSettings({ pttEnabled: event.target.checked })}
              >
                按键通话（PTT）
              </Checkbox>
              <div className="us-field-row">
                <label className="us-field-label" htmlFor="us-vad-mode">语音活动检测（VAD）模式</label>
                <Select
                  id="us-vad-mode"
                  className="us-field-select"
                  aria-label="语音活动检测（VAD）模式"
                  value={voiceSettings.vadMode}
                  onChange={(value) =>
                    changeVoiceSettings({ vadMode: value as VoiceSettings['vadMode'] })
                  }
                >
                  <Select.Option value="auto">自动</Select.Option>
                  <Select.Option value="activity">语音活动检测</Select.Option>
                  <Select.Option value="ptt">按键通话</Select.Option>
                </Select>
              </div>
              <Checkbox
                className="us-check-row"
                checked={voiceSettings.autoActivateOnServerSwitch}
                onChange={(event) =>
                  changeVoiceSettings({ autoActivateOnServerSwitch: event.target.checked })
                }
              >
                切换服务器时自动激活麦克风
              </Checkbox>
              <Checkbox
                className="us-check-row"
                checked={voiceSettings.autoReactivate}
                onChange={(event) => changeVoiceSettings({ autoReactivate: event.target.checked })}
              >
                自动在之前服务器或通话中重新激活麦克风
              </Checkbox>
              <Checkbox
                className="us-check-row"
                checked={voiceSettings.aiNoiseSuppressionEnabled}
                onChange={(event) =>
                  changeVoiceSettings({ aiNoiseSuppressionEnabled: event.target.checked })
                }
                extra="使用火山引擎 RTC AI 降噪插件（自动模式）；不支持时回退浏览器内置降噪"
              >
                启用 AI 降噪
              </Checkbox>

              <h3 className="us-voice-heading">扬声器 / 耳机</h3>
              <div className="us-field-row">
                <label className="us-field-label" htmlFor="us-speaker-device">播放设备</label>
                <Select
                  id="us-speaker-device"
                  className="us-field-select"
                  aria-label="播放设备"
                  value={voiceSettings.speakerDeviceId}
                  onChange={(value) => changeVoiceSettings({ speakerDeviceId: String(value) })}
                >
                  <Select.Option value="">系统默认设备</Select.Option>
                  {audioOutputs.map((device) => (
                    <Select.Option key={device.deviceId || device.label} value={device.deviceId}>
                      {device.label}
                    </Select.Option>
                  ))}
                </Select>
              </div>
              {audioOutputs.length === 0 && <p className="us-desc">未检测到音频播放设备，将使用系统默认设备。</p>}
              <div className="us-field-row">
                <label className="us-field-label" htmlFor="us-output-volume">输出音量</label>
                <input
                  id="us-output-volume"
                  className="us-range"
                  type="range"
                  min={0}
                  max={200}
                  step={5}
                  value={Math.round(outputGain * 100)}
                  onChange={(event) => onOutputGainChange?.(Number(event.target.value) / 100)}
                />
                <span className="us-range-value">{Math.round(outputGain * 100)}%</span>
              </div>
              <h3 className="us-voice-heading">说话头像浮窗</h3>
              <Checkbox
                className="us-check-row"
                checked={voiceSettings.speakingOverlayEnabled}
                onChange={(event) =>
                  changeVoiceSettings({ speakingOverlayEnabled: event.target.checked })
                }
              >
                启用说话浮窗
              </Checkbox>
              <div className="us-field-row">
                <label className="us-field-label" htmlFor="us-overlay-side">浮窗位置</label>
                <Select
                  id="us-overlay-side"
                  className="us-field-select"
                  aria-label="浮窗位置"
                  value={voiceSettings.speakingOverlaySide}
                  onChange={(value) =>
                    changeVoiceSettings({
                      speakingOverlaySide: value as VoiceSettings['speakingOverlaySide'],
                    })
                  }
                >
                  <Select.Option value="left">左侧</Select.Option>
                  <Select.Option value="right">右侧</Select.Option>
                </Select>
              </div>
              <p className="us-desc">
                提示：请以窗口化全屏模式运行游戏，该浮窗才能正常显示在游戏上方。
              </p>
          </section>

          <section id="us-cat-version" className="us-settings-panel" aria-label="版本设置">
            <h2 className="us-settings-panel-title">版本设置</h2>
            <div className="us-version-row">
              <div className="us-version-info">
                <span className="us-version-label">当前版本</span>
                <span className="us-version-value">{appVersion ? `v${appVersion}` : '—'}</span>
              </div>
              <Button
                className="us-settings-check-update"
                htmlType="button"
                theme="borderless"
                type="tertiary"
                loading={checkingUpdate}
                disabled={checkingUpdate}
                onClick={() => void handleCheckUpdates()}
              >
                检查更新
              </Button>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}

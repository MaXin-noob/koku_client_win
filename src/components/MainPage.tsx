import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Avatar, Button, Collapse, Dropdown, Empty, List, Modal, Popover, Spin, Toast, Typography } from '@douyinfe/semi-ui';
import {
  IconChevronDown,
  IconChevronRight,
  IconDownload,
  IconEmoji,
  IconExit,
  IconFile,
  IconImage,
  IconMicrophone,
  IconMicrophoneOff,
  IconMoon,
  IconMuteStroked,
  IconPaperclip,
  IconSignal,
  IconVolume2,
} from '@douyinfe/semi-icons';
import './main-page.css';
import {
  friendlyError,
  getRtcToken,
  getServerSettings,
  isTransientConnectionError,
  joinRoom,
  kickRoomMember,
  leaveRoom,
  listRoomMessages,
  listRoomMembers,
  listRooms,
  logout,
  presenceWebSocketUrl,
  sendRoomMessage,
  setAway,
  uploadChatAttachment,
  unmuteRoomMember,
  pokeRoomMember,
  type ChatMessage,
  type KukoUser,
  type RoomListItem,
  type RoomMember,
} from '../api';
import { clearSession, loadRememberToken } from '../sessionStore';
import AdminPage from './AdminPage';
import UserSettingsPage from './UserSettingsPage';
import VolumePopover from './VolumePopover';
import UserCard from './UserCard';
import RoomPermissionDialog, {
  MemberBanDialog,
  MemberMuteDialog,
  MemberRoleDialog,
} from './RoomPermissionDialog';
import MarkdownText from './MarkdownText';
import { RtcVoiceSession, rtcErrorMessage, type RtcVoiceGateMode, type RtcVoiceStats } from '../rtcVoice';
import { readPokeText } from '../pokeSettings';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  getSpeakingOverlayWindow,
  hideSpeakingOverlay,
  initSpeakingOverlay,
  pushSpeakingOverlay,
  type SpeakingOverlayPayload,
  type SpeakingOverlayUser,
} from '../speakingOverlay';
import {
  readLastVoiceChannelState,
  readVoiceSettings,
  VOICE_SETTINGS_EVENT,
  writeLastVoiceChannelState,
  type VoiceSettings,
} from '../voiceSettings';

const AVATAR_BACKGROUNDS = [
  'linear-gradient(135deg, #e6f3ff 0%, #8eb8ef 100%)',
  'linear-gradient(135deg, #e8e4f5 0%, #8c88c7 100%)',
  'linear-gradient(135deg, #fcebd5 0%, #e3b45c 100%)',
  'linear-gradient(135deg, #f7cf9d 0%, #8a6b58 100%)',
  'linear-gradient(135deg, #efe8d8 0%, #d5b48f 100%)',
  'linear-gradient(135deg, #d9f1ff 0%, #70b8e9 100%)',
];

const CHAT_EMOJIS = [
  '😀', '😄', '😂', '🤣', '😊', '😍', '😘', '😎',
  '🤔', '🙃', '😅', '😭', '😡', '👍', '👎', '👏',
  '🙏', '💪', '🎉', '❤️', '🔥', '✨', '✅', '❌',
  '👀', '🤝', '🍻', '🎮', '🐱', '🐶', '🌙', '☀️',
];

const MAX_MESSAGE_LENGTH = 2000;
const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;
const IMAGE_ATTACHMENT_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);

function initialOf(name: string) {
  return Array.from(name)[0]?.toUpperCase() ?? '?';
}

function avatarBackground(index: number) {
  return AVATAR_BACKGROUNDS[index % AVATAR_BACKGROUNDS.length];
}

function readStoredNumber(key: string, fallback: number): number {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    const value = Number(raw);
    return Number.isFinite(value) ? Math.min(2, Math.max(0, value)) : fallback;
  } catch {
    return fallback;
  }
}

function readStoredFlag(key: string, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : raw === '1';
  } catch {
    return fallback;
  }
}

function readMemberVolumes(): Record<string, number> {
  try {
    const raw = localStorage.getItem('kuko.memberVolumes');
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const volumes: Record<string, number> = {};
    for (const [key, value] of Object.entries(parsed)) {
      const numeric = Number(value);
      if (Number.isFinite(numeric)) volumes[key] = Math.min(2, Math.max(0, numeric));
    }
    return volumes;
  } catch {
    return {};
  }
}

function formatMessageTime(createdAt: number) {
  const date = new Date(createdAt * 1000);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function messageDayKey(createdAt: number) {
  const date = new Date(createdAt * 1000);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function formatMessageDate(createdAt: number) {
  const date = new Date(createdAt * 1000);
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
}

function formatFileSize(bytes?: number): string {
  if (bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function isImageRoomIcon(icon: string) {
  return /^https?:\/\//i.test(icon) || /^data:image\//i.test(icon);
}

function RoomIcon({ icon, className }: { icon?: string; className?: string }) {
  const value = icon?.trim();
  if (!value) return null;
  if (isImageRoomIcon(value)) {
    return <img className={className} src={value} alt="" />;
  }
  return <span className={className}>{value}</span>;
}

function SignalBars() {
  return (
    <span className="mp-signal" aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}

interface MainPageProps {
  user: KukoUser;
  sessionToken: string;
  onUserChange: (user: KukoUser) => void;
  onLogout?: () => void;
}

export default function MainPage({ user, sessionToken, onUserChange, onLogout }: MainPageProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsScrollToVoice, setSettingsScrollToVoice] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [away, setAwayState] = useState(user.away ?? false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [permissionOpen, setPermissionOpen] = useState(false);
  const [memberRoleTarget, setMemberRoleTarget] = useState<RoomMember | null>(null);
  const [memberBanTarget, setMemberBanTarget] = useState<RoomMember | null>(null);
  const [memberMuteTarget, setMemberMuteTarget] = useState<{
    member: RoomMember;
    kind: 'audio' | 'video';
  } | null>(null);
  const [rooms, setRooms] = useState<RoomListItem[]>([]);
  const [roomTotal, setRoomTotal] = useState(0);
  const [roomsLoading, setRoomsLoading] = useState(true);
  const [roomsError, setRoomsError] = useState<string | null>(null);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [enteringRoomId, setEnteringRoomId] = useState<string | null>(null);
  const [leavingRoomId, setLeavingRoomId] = useState<string | null>(null);
  const [roomMembers, setRoomMembers] = useState<RoomMember[]>([]);
  const [roomMembersLoading, setRoomMembersLoading] = useState(false);
  const [announcement, setAnnouncement] = useState('游戏同好交流群');
  const [announcementPopup, setAnnouncementPopup] = useState<string | null>(null);
  const [serverName, setServerName] = useState('KUKO');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const [messagesHasMore, setMessagesHasMore] = useState(false);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [newMessageCount, setNewMessageCount] = useState(0);
  const [composerText, setComposerText] = useState('');
  const [sendingMessage, setSendingMessage] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [uploadingAttachment, setUploadingAttachment] = useState<'image' | 'file' | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [micOn, setMicOn] = useState(() => readStoredFlag('kuko.micOn', true));
  const [micGain, setMicGain] = useState(() => readStoredNumber('kuko.micGain', 1));
  const [outputGain, setOutputGain] = useState(() => readStoredNumber('kuko.outputGain', 1));
  const [outputMuted, setOutputMuted] = useState(() => readStoredFlag('kuko.outputMuted', false));
  const [memberVolumes, setMemberVolumes] = useState<Record<string, number>>(() => readMemberVolumes());
  const [voiceSettings, setVoiceSettings] = useState<VoiceSettings>(() => readVoiceSettings());
  const [voiceConnected, setVoiceConnected] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceStats, setVoiceStats] = useState<RtcVoiceStats | null>(null);
  const [vadSpeaking, setVadSpeaking] = useState(false);
  const [pttHeld, setPttHeld] = useState(false);
  const [speakingUserIds, setSpeakingUserIds] = useState<Set<string>>(() => new Set());
  const voiceSessionRef = useRef<RtcVoiceSession | null>(null);
  const messagesRef = useRef<HTMLDivElement | null>(null);
  const scrollAnchorRef = useRef<'bottom' | { height: number; top: number } | null>(null);
  const lastMessageIdRef = useRef(0);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const composerComposingRef = useRef(false);
  const announcementPopupShownRef = useRef(false);
  const roomsLoadSeqRef = useRef(0);
  const activeRoomIdRef = useRef<string | null>(activeRoomId);
  const sessionTokenRef = useRef(sessionToken);
  const roomMembersRef = useRef<RoomMember[]>(roomMembers);
  activeRoomIdRef.current = activeRoomId;
  sessionTokenRef.current = sessionToken;
  roomMembersRef.current = roomMembers;
  const pttMode = voiceSettings.pttEnabled || voiceSettings.vadMode === 'ptt';
  const voiceGateMode: RtcVoiceGateMode = pttMode
    ? 'ptt'
    : voiceSettings.vadMode === 'activity'
      ? 'vad'
      : 'normal';
  const effectiveMicOn =
    micOn && (voiceGateMode === 'ptt' ? pttHeld : voiceGateMode === 'vad' ? vadSpeaking : true);

  useEffect(() => {
    try {
      localStorage.setItem('kuko.micOn', micOn ? '1' : '0');
      localStorage.setItem('kuko.micGain', String(micGain));
      localStorage.setItem('kuko.outputGain', String(outputGain));
      localStorage.setItem('kuko.outputMuted', outputMuted ? '1' : '0');
    } catch {
      // 本地存储不可用时忽略
    }
  }, [micOn, micGain, outputGain, outputMuted]);

  useEffect(() => {
    try {
      localStorage.setItem('kuko.memberVolumes', JSON.stringify(memberVolumes));
    } catch {
      // 本地存储不可用时忽略
    }
  }, [memberVolumes]);

  useEffect(() => {
    const node = composerRef.current;
    if (!node) return;
    const raf = window.requestAnimationFrame(() => {
      node.style.height = 'auto';
      node.style.height = `${Math.min(208, Math.max(73, node.scrollHeight))}px`;
    });
    return () => window.cancelAnimationFrame(raf);
  }, [composerText]);

  useEffect(() => {
    if (!settingsOpen || !settingsScrollToVoice) return;
    const timer = window.setTimeout(() => {
      document.getElementById('us-voice-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setSettingsScrollToVoice(false);
    }, 120);
    return () => window.clearTimeout(timer);
  }, [settingsOpen, settingsScrollToVoice]);

  useEffect(() => {
    const sync = () => setVoiceSettings(readVoiceSettings());
    window.addEventListener(VOICE_SETTINGS_EVENT, sync);
    return () => window.removeEventListener(VOICE_SETTINGS_EVENT, sync);
  }, []);

  useEffect(() => {
    void initSpeakingOverlay();
    const onBeforeUnload = () => {
      void hideSpeakingOverlay();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    let disposed = false;
    let unlistenClose: (() => void) | undefined;
    const isTauriRuntime = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
    if (isTauriRuntime) {
      void getCurrentWindow()
        .onCloseRequested(async (event) => {
          event.preventDefault();
          try {
            await hideSpeakingOverlay();
            const overlay = await getSpeakingOverlayWindow();
            if (overlay) await overlay.destroy();
          } catch (error) {
            console.error('关闭窗口前的清理失败：', error);
          } finally {
            try {
              await getCurrentWindow().destroy();
            } catch (error) {
              console.error('销毁主窗口失败：', error);
              Toast.error('关闭窗口失败，请重试');
            }
          }
        })
        .then((unlisten) => {
          if (disposed) unlisten();
          else unlistenClose = unlisten;
        })
        .catch((error) => {
          console.error('注册窗口关闭事件失败：', error);
        });
    }
    return () => {
      disposed = true;
      unlistenClose?.();
      window.removeEventListener('beforeunload', onBeforeUnload);
      void hideSpeakingOverlay();
    };
  }, []);

  useEffect(() => {
    const users: SpeakingOverlayUser[] = [];
    for (const rtcUserId of speakingUserIds) {
      const rawId = rtcUserId.startsWith('u_') ? rtcUserId.slice(2) : rtcUserId;
      const member = roomMembers.find((item) => String(item.userId) === rawId);
      if (!member || users.some((item) => item.userId === String(member.userId))) continue;
      users.push({
        userId: String(member.userId),
        username: member.username,
        avatar: member.avatar ?? '',
      });
      if (users.length >= 5) break;
    }
    const visible =
      voiceSettings.speakingOverlayEnabled === true && Boolean(activeRoomId) && users.length > 0;
    const payload: SpeakingOverlayPayload = {
      visible,
      side: voiceSettings.speakingOverlaySide,
      users: visible ? users : [],
      roomId: activeRoomId,
    };
    void pushSpeakingOverlay(payload);
  }, [
    speakingUserIds,
    roomMembers,
    activeRoomId,
    voiceSettings.speakingOverlayEnabled,
    voiceSettings.speakingOverlaySide,
  ]);

  useEffect(() => {
    setAwayState(user.away ?? false);
  }, [user.away]);

  useEffect(() => {
    if (!activeRoomId) return;
    writeLastVoiceChannelState({ roomId: activeRoomId, micOn });
  }, [activeRoomId, micOn]);

  useEffect(() => {
    if (!activeRoomId) {
      setVoiceConnected(false);
      setVoiceError(null);
      setVoiceStats(null);
      setVadSpeaking(false);
      setPttHeld(false);
      setSpeakingUserIds(new Set());
      return;
    }
    const session = new RtcVoiceSession(
      (message) => {
        setVoiceError(message);
        Toast.error(message);
      },
      (stats) => setVoiceStats(stats),
    );
    voiceSessionRef.current = session;
    const initialVolumes: Record<string, number> = {};
    for (const [key, gain] of Object.entries(memberVolumes)) initialVolumes[`u_${key}`] = gain;
    for (const member of roomMembers) {
      initialVolumes[`u_${member.userId}`] = memberVolumes[String(member.userId)] ?? 1;
    }
    session.setUserVolumes(initialVolumes);
    let cancelled = false;
    setVoiceConnected(false);
    setVoiceError(null);
    setVoiceStats(null);
    setVadSpeaking(false);
    setSpeakingUserIds(new Set());

    void (async () => {
      try {
        const rtc = await getRtcToken(sessionToken, activeRoomId);
        if (cancelled) return;
        await session.join({
          appId: rtc.appId,
          token: rtc.token,
          roomId: rtc.roomId,
          userId: rtc.userId,
          canPublish: Boolean(rtc.capabilities?.canPublish),
          canSubscribe: Boolean(rtc.capabilities?.canSubscribe),
          micOn,
          micGain,
          outputGain,
          outputMuted,
          micDeviceId: voiceSettings.micDeviceId,
          speakerDeviceId: voiceSettings.speakerDeviceId,
          gateMode: voiceGateMode,
          aiNoiseSuppressionEnabled: voiceSettings.aiNoiseSuppressionEnabled,
          onVadSpeakingChange: setVadSpeaking,
          onSpeakingUsersChange: (ids) => setSpeakingUserIds(new Set(ids)),
        });
        if (cancelled) return;
        setVoiceConnected(true);
      } catch (error) {
        if (cancelled) return;
        void session.leave();
        if (voiceSessionRef.current === session) voiceSessionRef.current = null;
        console.error('语音连接失败：', error);
        setVoiceConnected(false);
        setVoiceStats(null);
        const message = rtcErrorMessage(error);
        setVoiceError(message);
        Toast.error(message);
      }
    })();

    return () => {
      cancelled = true;
      voiceSessionRef.current = null;
      setVoiceConnected(false);
      setVoiceStats(null);
      setSpeakingUserIds(new Set());
      void session.leave();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRoomId, sessionToken]);

  useEffect(() => {
    const session = voiceSessionRef.current;
    if (!session) return;
    void session.setMic(micOn).catch((error) => {
      console.error('切换麦克风失败：', error);
      const message = rtcErrorMessage(error);
      setVoiceConnected(false);
      setVoiceStats(null);
      setVoiceError(message);
      Toast.error(message);
    });
  }, [micOn]);

  useEffect(() => {
    voiceSessionRef.current?.setGateMode(voiceGateMode);
  }, [voiceGateMode]);

  useEffect(() => {
    voiceSessionRef.current?.setAiNoiseSuppression(voiceSettings.aiNoiseSuppressionEnabled);
  }, [voiceSettings.aiNoiseSuppressionEnabled]);

  useEffect(() => {
    voiceSessionRef.current?.setPttHeld(pttHeld);
  }, [pttHeld]);

  useEffect(() => {
    if (!pttMode || !activeRoomId) {
      setPttHeld(false);
      return;
    }
    const isEditable = (target: EventTarget | null) => {
      const element = target as HTMLElement | null;
      return Boolean(
        element && (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA' || element.isContentEditable),
      );
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || isEditable(event.target)) return;
      event.preventDefault();
      if (!event.repeat) setPttHeld(true);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code !== 'Space') return;
      if (!isEditable(event.target)) event.preventDefault();
      setPttHeld(false);
    };
    const release = () => setPttHeld(false);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', release);
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', release);
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
    };
  }, [pttMode, activeRoomId]);

  useEffect(() => {
    voiceSessionRef.current?.setMicGain(micGain);
  }, [micGain]);

  useEffect(() => {
    voiceSessionRef.current?.setOutputGain(outputGain);
    voiceSessionRef.current?.setOutputMuted(outputMuted);
  }, [outputGain, outputMuted]);

  useEffect(() => {
    const session = voiceSessionRef.current;
    if (!session) return;
    const volumes: Record<string, number> = {};
    for (const [key, gain] of Object.entries(memberVolumes)) volumes[`u_${key}`] = gain;
    for (const member of roomMembers) {
      volumes[`u_${member.userId}`] = memberVolumes[String(member.userId)] ?? 1;
    }
    session.setUserVolumes(volumes);
  }, [roomMembers, memberVolumes]);

  useEffect(() => {
    void voiceSessionRef.current?.setDevices(voiceSettings.micDeviceId, voiceSettings.speakerDeviceId);
  }, [voiceSettings.micDeviceId, voiceSettings.speakerDeviceId]);

  const loadRooms = async () => {
    const seq = ++roomsLoadSeqRef.current;
    setRoomsLoading(true);
    setRoomsError(null);
    for (;;) {
      try {
        const data = await listRooms(sessionToken);
        if (roomsLoadSeqRef.current !== seq) return;
        const items = data.items ?? [];
        setRooms(items);
        setRoomTotal(data.total ?? 0);
        setRoomsLoading(false);
        return;
      } catch (error) {
        if (roomsLoadSeqRef.current !== seq) return;
        if (isTransientConnectionError(error)) {
          // 服务器冷启动或网络抖动：保持启动提示，每隔几秒自动重试，直到成功。
          await new Promise<void>((resolve) => window.setTimeout(resolve, 3000));
          if (roomsLoadSeqRef.current !== seq) return;
          continue;
        }
        setRooms([]);
        setRoomTotal(0);
        setRoomsError(friendlyError(error));
        setRoomsLoading(false);
        return;
      }
    }
  };

  const refreshRooms = async () => {
    try {
      const data = await listRooms(sessionToken);
      setRooms(data.items ?? []);
      setRoomTotal(data.total ?? 0);
    } catch (error) {
      // 静默刷新失败不影响当前界面，但留日志方便排查
      console.error('刷新频道列表失败：', error);
    }
  };

  useEffect(() => {
    void loadRooms();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionToken, adminOpen]);

  useEffect(() => {
    let timer: number | null = null;
    const startPolling = () => {
      if (timer !== null) window.clearInterval(timer);
      timer = window.setInterval(() => {
        if (!document.hidden) void refreshRooms();
      }, 15_000);
    };
    const handleVisibilityChange = () => {
      if (document.hidden) {
        if (timer !== null) {
          window.clearInterval(timer);
          timer = null;
        }
        return;
      }
      void refreshRooms();
      startPolling();
    };
    if (!document.hidden) startPolling();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      if (timer !== null) window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionToken]);

  useEffect(() => {
    let disposed = false;
    let socket: WebSocket | null = null;
    let retryTimer: number | null = null;
    let retryDelay = 1000;

    const refreshMembersForPresence = () => {
      const roomId = activeRoomIdRef.current;
      if (!roomId) return;
      void listRoomMembers(sessionTokenRef.current, roomId)
        .then((data) => {
          if (!disposed && activeRoomIdRef.current === roomId) {
            setRoomMembers(data.items ?? []);
          }
        })
        .catch(() => {
          // 刷新失败时保持原列表；下一次 online_update 或重新进入频道时会再刷新。
        });
    };

    const connect = () => {
      if (disposed) return;
      socket = new WebSocket(presenceWebSocketUrl(sessionToken));
      socket.onopen = () => {
        retryDelay = 1000;
      };
      socket.onmessage = (event) => {
        try {
          const message = JSON.parse(String(event.data)) as {
            type?: string;
            userId?: number;
            away?: boolean;
            online?: boolean;
            fromUserId?: number;
            fromUsername?: string;
            targetUserId?: number;
            message?: string;
          };
          if (
            message.type === 'online_update' &&
            typeof message.userId === 'number' &&
            typeof message.online === 'boolean'
          ) {
            const { userId, online: nextOnline } = message;
            const isKnownMember = roomMembersRef.current.some((member) => member.userId === userId);
            setRoomMembers((prev) =>
              prev.map((member) => (member.userId === userId ? { ...member, online: nextOnline } : member)),
            );
            // 新成员刚加入时列表里还没有他：主动拉一次成员列表，及时补上新成员和其在线状态。
            if (!isKnownMember) refreshMembersForPresence();
          } else if (
            message.type === 'away_update' &&
            typeof message.userId === 'number' &&
            typeof message.away === 'boolean'
          ) {
            const { userId, away: nextAway } = message;
            setRoomMembers((prev) =>
              prev.map((member) => (member.userId === userId ? { ...member, away: nextAway } : member)),
            );
            if (userId === user.id) setAwayState(nextAway);
          } else if (
            message.type === 'poke' &&
            typeof message.fromUserId === 'number' &&
            typeof message.targetUserId === 'number'
          ) {
            const { fromUserId, fromUsername, targetUserId } = message;
            if (targetUserId === user.id && fromUserId !== user.id) {
              const pokeMessage = message.message;
              const suffix =
                pokeMessage && pokeMessage !== '戳了你一下' ? `：${pokeMessage}` : '';
              Toast.info(`${fromUsername || '有人'} 戳了戳你${suffix}`);
            }
          }
        } catch {
          // 忽略无法解析的消息
        }
      };
      socket.onerror = () => {
        socket?.close();
      };
      socket.onclose = () => {
        if (disposed) return;
        retryTimer = window.setTimeout(connect, retryDelay);
        retryDelay = Math.min(retryDelay * 2, 5000);
      };
    };

    connect();

    return () => {
      disposed = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      socket?.close();
    };
  }, [sessionToken]);

  useEffect(() => {
    let cancelled = false;
    getServerSettings(sessionToken)
      .then((data) => {
        if (!cancelled) {
          setAnnouncement(data.announcement);
          setServerName(data.serverName ?? 'KUKO');
          if (!announcementPopupShownRef.current) {
            announcementPopupShownRef.current = true;
            const noticeText = String(data.notice ?? '').trim();
            if (noticeText) setAnnouncementPopup(noticeText);
          }
        }
      })
      .catch((error) => {
        console.error('读取服务器设置失败：', error);
      });
    return () => {
      cancelled = true;
    };
  }, [sessionToken, adminOpen]);

  useEffect(() => {
    if (!announcementPopup) return;
    const timer = window.setTimeout(() => setAnnouncementPopup(null), 5_000);
    return () => window.clearTimeout(timer);
  }, [announcementPopup]);

  useEffect(() => {
    if (!activeRoomId) {
      setRoomMembers([]);
      return;
    }
    let cancelled = false;
    setRoomMembersLoading(true);
    listRoomMembers(sessionToken, activeRoomId)
      .then((data) => {
        if (!cancelled) {
          const items = data.items ?? [];
          setRoomMembers(items);
        }
      })
      .catch(() => {
        if (!cancelled) setRoomMembers([]);
      })
      .finally(() => {
        if (!cancelled) setRoomMembersLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeRoomId, sessionToken, user.username, user.avatar, user.tag, adminOpen]);

  useEffect(() => {
    setRoomMembers((prev) =>
      prev.map((member) =>
        member.userId === user.id
          ? { ...member, username: user.username, avatar: user.avatar, tag: user.tag }
          : member,
      ),
    );
  }, [user.id, user.username, user.avatar, user.tag]);

  const activeRoom = rooms.find((room) => room.id === activeRoomId) ?? null;
  const myRoomPermissions = roomMembers.find((member) => member.userId === user.id)?.permissions ?? [];
  const myOnline = roomMembers.find((member) => member.userId === user.id)?.online;
  const canOpenRoomPermissions = user.isAdmin === true;
  const canShowMemberActions =
    myRoomPermissions.includes('role.manage') ||
    myRoomPermissions.includes('voice.mute_others') ||
    myRoomPermissions.includes('room.member.kick') ||
    myRoomPermissions.includes('room.member.ban');

  useEffect(() => {
    setPermissionOpen(false);
    setMemberRoleTarget(null);
    setMemberBanTarget(null);
    setMemberMuteTarget(null);
  }, [activeRoomId]);

  useEffect(() => {
    let cancelled = false;
    let lastPollErrorLogAt = 0;
    setMessages([]);
    setMessagesError(null);
    setMessagesHasMore(false);
    setLoadingEarlier(false);
    setComposerText('');
    setNewMessageCount(0);
    lastMessageIdRef.current = 0;

    if (!activeRoomId) {
      setMessagesLoading(false);
      return;
    }

    setMessagesLoading(true);
    listRoomMessages(sessionToken, activeRoomId)
      .then((data) => {
        if (cancelled) return;
        const items = data.items ?? [];
        scrollAnchorRef.current = 'bottom';
        setMessages(items);
        setMessagesHasMore(Boolean(data.hasMore));
        lastMessageIdRef.current = items.reduce((max, item) => Math.max(max, item.id), 0);
      })
      .catch((error) => {
        if (cancelled) return;
        setMessages([]);
        setMessagesHasMore(false);
        setMessagesError(friendlyError(error));
      })
      .finally(() => {
        if (!cancelled) setMessagesLoading(false);
      });

    const pollNewMessages = () => {
      if (cancelled || document.hidden) return;
      void (async () => {
        try {
          const afterId = lastMessageIdRef.current;
          let page = await listRoomMessages(sessionToken, activeRoomId, { limit: 100 });
          let items = page.items ?? [];
          let hasMore = page.hasMore;
          const fresh: ChatMessage[] = [];
          // 从最新一页向前补页，直到追到已见消息或没有更多，避免 4 秒内超过默认 30 条时永久漏消息。
          for (;;) {
            fresh.push(...items.filter((item) => item.id > afterId));
            if (afterId === 0 || !hasMore || items.length === 0 || items[0].id <= afterId) break;
            page = await listRoomMessages(sessionToken, activeRoomId, {
              before: items[0].id,
              limit: 100,
            });
            items = page.items ?? [];
            hasMore = page.hasMore;
          }
          if (cancelled || fresh.length === 0) return;
          fresh.sort((a, b) => a.id - b.id);
          const node = messagesRef.current;
          const nearBottom = !node || node.scrollHeight - node.scrollTop - node.clientHeight < 80;
          if (nearBottom) {
            scrollAnchorRef.current = 'bottom';
            setNewMessageCount(0);
          } else {
            setNewMessageCount((count) => count + fresh.length);
          }
          setMessages((prev) => {
            const seen = new Set(prev.map((item) => item.id));
            const unique = fresh.filter((item) => !seen.has(item.id));
            if (unique.length === 0) return prev;
            return [...prev, ...unique];
          });
          lastMessageIdRef.current = Math.max(afterId, ...fresh.map((item) => item.id));
        } catch (error) {
          const now = Date.now();
          if (now - lastPollErrorLogAt >= 60_000) {
            lastPollErrorLogAt = now;
            console.error('轮询聊天消息失败：', error);
          }
        }
      })();
    };
    const pollTimer = window.setInterval(pollNewMessages, 4_000);
    document.addEventListener('visibilitychange', pollNewMessages);

    return () => {
      cancelled = true;
      window.clearInterval(pollTimer);
      document.removeEventListener('visibilitychange', pollNewMessages);
    };
  }, [activeRoomId, sessionToken]);

  useLayoutEffect(() => {
    const node = messagesRef.current;
    const anchor = scrollAnchorRef.current;
    if (!node || anchor === null) return;
    if (anchor === 'bottom') {
      node.scrollTop = node.scrollHeight;
    } else {
      node.scrollTop = node.scrollHeight - anchor.height + anchor.top;
    }
    scrollAnchorRef.current = null;
  }, [messages]);

  const loadEarlierMessages = async () => {
    if (!activeRoomId || messagesLoading || loadingEarlier || !messagesHasMore || messages.length === 0) return;
    const node = messagesRef.current;
    if (!node) return;
    scrollAnchorRef.current = { height: node.scrollHeight, top: node.scrollTop };
    setLoadingEarlier(true);
    try {
      const data = await listRoomMessages(sessionToken, activeRoomId, { before: messages[0].id });
      const older = data.items ?? [];
      setMessages((prev) => {
        const seen = new Set(prev.map((item) => item.id));
        return [...older.filter((item) => !seen.has(item.id)), ...prev];
      });
      setMessagesHasMore(Boolean(data.hasMore));
    } catch (error) {
      scrollAnchorRef.current = null;
      Toast.error(friendlyError(error));
    } finally {
      setLoadingEarlier(false);
    }
  };

  const handleMessagesScroll = () => {
    const node = messagesRef.current;
    if (!node) return;
    if (newMessageCount > 0 && node.scrollHeight - node.scrollTop - node.clientHeight < 80) {
      setNewMessageCount(0);
    }
    if (node.scrollTop <= 5 && messagesHasMore && !loadingEarlier && !messagesLoading && messages.length > 0) {
      void loadEarlierMessages();
    }
  };

  const handleSendMessage = async () => {
    const content = composerText.trim();
    if (!content || !activeRoomId || sendingMessage) return;
    if (Array.from(content).length > MAX_MESSAGE_LENGTH) {
      Toast.warning('消息不能超过 2000 字');
      return;
    }
    setSendingMessage(true);
    try {
      const data = await sendRoomMessage(sessionToken, activeRoomId, content);
      scrollAnchorRef.current = 'bottom';
      setMessages((prev) => [...prev, data.message]);
      lastMessageIdRef.current = Math.max(lastMessageIdRef.current, data.message.id);
      setNewMessageCount(0);
      setComposerText('');
    } catch (error) {
      Toast.error(friendlyError(error));
    } finally {
      setSendingMessage(false);
    }
  };

  const handleSelectEmoji = (emoji: string) => {
    setComposerText((prev) => `${prev}${emoji}`);
    setEmojiOpen(false);
  };

  const handleAttachmentChange = async (file: File | undefined, kind: 'image' | 'file') => {
    if (!file || !activeRoomId || uploadingAttachment) return;
    if (file.size > MAX_ATTACHMENT_BYTES) {
      Toast.error('附件不能超过 20 MiB');
      return;
    }
    if (kind === 'image' && !IMAGE_ATTACHMENT_TYPES.has(file.type.toLowerCase())) {
      Toast.error('图片仅支持 JPEG、PNG、GIF、WebP 格式');
      return;
    }
    setUploadingAttachment(kind);
    try {
      const data = await uploadChatAttachment(sessionToken, activeRoomId, file, kind);
      scrollAnchorRef.current = 'bottom';
      setMessages((prev) => [...prev, data.message]);
      lastMessageIdRef.current = Math.max(lastMessageIdRef.current, data.message.id);
      setNewMessageCount(0);
    } catch (error) {
      Toast.error(friendlyError(error));
    } finally {
      setUploadingAttachment(null);
    }
  };

  const handleEnterRoom = async (room: RoomListItem) => {
    if (enteringRoomId) return;
    const previousRoomId = activeRoomId;
    setEnteringRoomId(room.id);
    try {
      await joinRoom(sessionToken, room.id);
      const lastVoiceChannel = readLastVoiceChannelState();
      const switchedFromOtherRoom =
        previousRoomId !== null && previousRoomId !== room.id && voiceSettings.autoActivateOnServerSwitch;
      const shouldReactivate =
        voiceSettings.autoReactivate &&
        lastVoiceChannel?.roomId === room.id &&
        lastVoiceChannel.micOn === true;
      if (switchedFromOtherRoom || shouldReactivate) setMicOn(true);
      setActiveRoomId(room.id);
      const data = await listRooms(sessionToken);
      const items = data.items ?? [];
      setRooms(items);
      setRoomTotal(data.total ?? 0);
    } catch (error) {
      Toast.error(friendlyError(error));
    } finally {
      setEnteringRoomId(null);
    }
  };

  const handleLeaveRoom = async () => {
    if (!activeRoomId || leavingRoomId) return;
    const roomId = activeRoomId;
    setLeavingRoomId(roomId);
    try {
      await leaveRoom(sessionToken, roomId);
      setActiveRoomId(null);
      setRoomMembers([]);
      Toast.success('已离开频道');
      const data = await listRooms(sessionToken);
      setRooms(data.items ?? []);
      setRoomTotal(data.total ?? 0);
    } catch (error) {
      Toast.error(friendlyError(error));
    } finally {
      setLeavingRoomId(null);
    }
  };

  const handleToggleAway = async () => {
    const next = !away;
    setAwayState(next);
    setRoomMembers((prev) =>
      prev.map((member) => (member.userId === user.id ? { ...member, away: next } : member)),
    );
    try {
      await setAway(sessionToken, next);
      onUserChange({ ...user, away: next });
      Toast.success(next ? '已设为暂离' : '已取消暂离');
    } catch (error) {
      setAwayState(!next);
      setRoomMembers((prev) =>
        prev.map((member) => (member.userId === user.id ? { ...member, away: !next } : member)),
      );
      Toast.error(friendlyError(error));
    }
  };

  const handlePoke = async (member: RoomMember) => {
    if (!activeRoomId) return;
    const text = readPokeText().trim();
    try {
      await pokeRoomMember(sessionToken, activeRoomId, member.userId, text);
      Toast.success('戳一戳成功');
    } catch (error) {
      Toast.error(friendlyError(error));
    }
  };

  const refreshRoomMembers = async () => {
    if (!activeRoomId) return;
    try {
      const data = await listRoomMembers(sessionToken, activeRoomId);
      setRoomMembers(data.items ?? []);
    } catch (error) {
      console.error('刷新成员列表失败：', error);
    }
  };

  const handleKickMember = (member: RoomMember) => {
    if (!activeRoomId) return;
    Modal.confirm({
      title: '踢出成员',
      content: `确定要把 ${member.username} 踢出频道吗？`,
      okText: '踢出',
      cancelText: '取消',
      onOk: async () => {
        try {
          await kickRoomMember(sessionToken, activeRoomId, member.userId);
          Toast.success(`已踢出 ${member.username}`);
          await refreshRoomMembers();
        } catch (error) {
          Toast.error(friendlyError(error));
        }
      },
    });
  };

  const handleUnmuteMember = async (member: RoomMember) => {
    if (!activeRoomId) return;
    try {
      await unmuteRoomMember(sessionToken, activeRoomId, member.userId);
      Toast.success(`已解除 ${member.username} 的禁麦`);
      await refreshRoomMembers();
    } catch (error) {
      Toast.error(friendlyError(error));
    }
  };

  if (adminOpen) {
    return (
      <AdminPage
        user={user}
        sessionToken={sessionToken}
        onBack={() => setAdminOpen(false)}
        onAnnouncementChange={setAnnouncement}
        onServerNameChange={setServerName}
        onUserTagChange={(userId, tag) =>
          setRoomMembers((prev) =>
            prev.map((member) => (member.userId === userId ? { ...member, tag } : member)),
          )
        }
      />
    );
  }

  if (settingsOpen) {
    return (
      <div className="mp-shell">
        <UserSettingsPage
          user={user}
          sessionToken={sessionToken}
          onUserChange={onUserChange}
          outputGain={outputGain}
          onOutputGainChange={(value) => {
            setOutputGain(value);
            if (value > 0) setOutputMuted(false);
          }}
          initialSection={settingsScrollToVoice ? 'voice' : 'profile'}
          onClose={() => {
            setSettingsOpen(false);
            setSettingsScrollToVoice(false);
          }}
        />
      </div>
    );
  }

  const handleLogout = async () => {
    const rememberToken = loadRememberToken()?.token;
    clearSession();
    onLogout?.();
    void logout(sessionToken, rememberToken).catch((error) => {
      console.error('退出登录请求失败：', error);
    });
  };

  if (roomsLoading && rooms.length === 0) {
    return (
      <div className="login-shell app-boot-screen" role="status" aria-live="polite">
        <div className="login-panel app-boot-card">
          <div className="app-boot-brand">
            <img className="app-boot-logo" src="/icons/kuko-icon.png" alt="" aria-hidden="true" />
            <span className="app-boot-name">KUKO</span>
          </div>
          <div className="app-boot-spinner" aria-hidden="true" />
          <p className="app-boot-title">服务器正在启动中，请稍候…</p>
          <p className="app-boot-subtitle">正在连接服务器，请稍后</p>
        </div>
      </div>
    );
  }

  const composerCharCount = Array.from(composerText).length;
  const displayName = user.username?.trim() || user.email?.trim() || 'KUKO 用户';
  const avatarInitial = Array.from(displayName)[0]?.toUpperCase() ?? '?';

  return (
    <div className="mp-shell">
      <div className="mp-body">
        <aside className="mp-sidebar">
          <div className="mp-side-head">
            <span className="mp-side-heading">{serverName.trim() || '服务器'}</span>
          </div>

          <div className="mp-connection-card">
            <div className="mp-connection-line">
              <i className="mp-dot" aria-hidden="true" />
              <span>已连接</span>
              {voiceConnected && (
                <span className="mp-voice-connected" role="status">
                  语音已连接
                </span>
              )}
              {voiceError && (
                <span className="mp-voice-error" role="alert" title={voiceError}>
                  {voiceError}
                </span>
              )}
              <span className="mp-connection-latency">
                <SignalBars />
                {voiceStats?.latencyMs != null
                  ? `${voiceStats.latencyMs} ms`
                  : (voiceStats?.networkQualityLabel ?? '—')}
              </span>
            </div>
            <div className="mp-connection-name">
              {announcement.trim() ? <MarkdownText text={announcement.trim()} /> : '暂无公告'}
            </div>
          </div>

          <div className="mp-channel-scroll">
            {roomsLoading ? (
              <div className="mp-channel-state">
                <Spin size="small" />
                <span>服务器正在启动中，请稍候…</span>
              </div>
            ) : roomsError ? (
              <div className="mp-channel-state">
                <Empty title="频道加载失败" description={roomsError} />
                <Button theme="borderless" type="tertiary" onClick={() => void loadRooms()}>
                  重试
                </Button>
              </div>
            ) : rooms.length === 0 ? (
              <div className="mp-channel-state">
                <Empty title="暂无频道" description="还没有可加入的频道" />
              </div>
            ) : (
              <Collapse className="mp-group-collapse" defaultActiveKey={['all']}>
                <Collapse.Panel
                  itemKey="all"
                  showArrow={false}
                  header={
                    <div className="mp-group-title">
                      <IconChevronDown size="small" />
                      <Typography.Text className="mp-group-name">全部频道</Typography.Text>
                      <span className="mp-group-count">({roomTotal})</span>
                    </div>
                  }
                >
                  <List
                    className="mp-channel-list"
                    dataSource={rooms}
                    split={false}
                    renderItem={(room) => {
                      const active = room.id === activeRoomId;
                      const entering = enteringRoomId === room.id;
                      return (
                        <List.Item className="mp-channel-item">
                          <div
                            className={`mp-channel${active ? ' is-active' : ''}${entering ? ' is-entering' : ''}`}
                            role="button"
                            tabIndex={0}
                            onDoubleClick={() => void handleEnterRoom(room)}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter' || event.key === ' ') {
                                event.preventDefault();
                                void handleEnterRoom(room);
                              }
                            }}
                            title="双击进入频道"
                            aria-busy={entering}
                          >
                            <span className="mp-channel-chev" aria-hidden="true">
                              {active ? <IconChevronDown size="small" /> : <IconChevronRight size="small" />}
                            </span>
                            {room.icon?.trim() ? (
                              <RoomIcon icon={room.icon} className="mp-channel-icon mp-channel-room-icon" />
                            ) : (
                              <span className="mp-channel-icon mp-channel-room-icon mp-channel-icon-placeholder" aria-hidden="true">
                                #
                              </span>
                            )}
                            <span className="mp-channel-name">{room.name}</span>
                          </div>
                          {active && (
                            <div className="mp-member-list">
                              {roomMembersLoading ? (
                                <div className="mp-member-state">
                                  <Spin size="small" />
                                </div>
                              ) : roomMembers.length === 0 ? (
                                <div className="mp-member-state">暂无成员</div>
                              ) : (
                                roomMembers.map((member, index) => (
                                  <Popover
                                    key={member.userId}
                                    trigger="hover"
                                    position="right"
                                    showArrow
                                    content={
                                      <UserCard
                                        member={member}
                                        channelName={activeRoom?.name ?? ''}
                                        isMe={member.userId === user.id}
                                        volume={memberVolumes[String(member.userId)] ?? 1}
                                        onPoke={
                                          member.userId === user.id
                                            ? undefined
                                            : () => {
                                                void handlePoke(member);
                                              }
                                        }
                                        onVolume={(v) => {
                                          setMemberVolumes((prev) => ({
                                            ...prev,
                                            [String(member.userId)]: v,
                                          }));
                                          voiceSessionRef.current?.setUserVolume(`u_${member.userId}`, v);
                                        }}
                                      />
                                    }
                                  >
                                    <div
                                      className={`mp-member-row${member.userId === user.id ? ' is-me' : ''}`}
                                    >
                                      <Avatar
                                        size="extra-extra-small"
                                        src={member.avatar || undefined}
                                        style={{ background: avatarBackground(index) }}
                                        className="mp-member-avatar"
                                      >
                                        {initialOf(member.username)}
                                      </Avatar>
                                      <span className="mp-member-name">
                                        {member.username}
                                      </span>
                                      <span
                                        className={`mp-member-online${member.online === false ? ' is-offline' : ''}`}
                                        title={member.online === false ? '离线' : '在线'}
                                        aria-label={member.online === false ? '离线' : '在线'}
                                      >
                                        <i className="mp-member-online-dot" aria-hidden="true" />
                                        {member.online === false ? '离线' : null}
                                      </span>
                                      {(member.userId === user.id ? away : Boolean(member.away)) && (
                                        <span className="mp-member-away" title="暂离中">
                                          离开
                                        </span>
                                      )}
                                      {speakingUserIds.has(`u_${member.userId}`) &&
                                        !(member.userId === user.id ? away : Boolean(member.away)) && (
                                        <span
                                          className="mp-speaking-dot"
                                          title="正在说话"
                                          aria-label="正在说话"
                                        />
                                      )}
                                      {member.userId === user.id && (
                                        <Button
                                          className="mp-member-leave"
                                          aria-label="离开频道"
                                          title="离开频道"
                                          theme="borderless"
                                          type="tertiary"
                                          icon={<IconExit size="small" />}
                                          loading={leavingRoomId === activeRoomId}
                                          disabled={leavingRoomId === activeRoomId}
                                          onClick={() => void handleLeaveRoom()}
                                        />
                                      )}
                                      {member.userId !== user.id && canShowMemberActions && (
                                        <Dropdown
                                          trigger="click"
                                          position="bottomRight"
                                          render={
                                            <Dropdown.Menu className="mp-member-action-menu">
                                              {myRoomPermissions.includes('role.manage') && (
                                                <Dropdown.Item onClick={() => setMemberRoleTarget(member)}>
                                                  修改角色
                                                </Dropdown.Item>
                                              )}
                                              {myRoomPermissions.includes('voice.mute_others') && (
                                                <Dropdown.Item
                                                  onClick={() =>
                                                    setMemberMuteTarget({ member, kind: 'audio' })
                                                  }
                                                >
                                                  禁音
                                                </Dropdown.Item>
                                              )}
                                              {myRoomPermissions.includes('voice.mute_others') && (
                                                <Dropdown.Item
                                                  onClick={() =>
                                                    setMemberMuteTarget({ member, kind: 'video' })
                                                  }
                                                >
                                                  禁视频
                                                </Dropdown.Item>
                                              )}
                                              {myRoomPermissions.includes('voice.mute_others') && (
                                                <Dropdown.Item onClick={() => void handleUnmuteMember(member)}>
                                                  解除禁麦
                                                </Dropdown.Item>
                                              )}
                                              {myRoomPermissions.includes('room.member.kick') && (
                                                <Dropdown.Item onClick={() => handleKickMember(member)}>
                                                  踢出
                                                </Dropdown.Item>
                                              )}
                                              {myRoomPermissions.includes('room.member.ban') && (
                                                <Dropdown.Item onClick={() => setMemberBanTarget(member)}>
                                                  封禁
                                                </Dropdown.Item>
                                              )}
                                            </Dropdown.Menu>
                                          }
                                        >
                                          <Button
                                            className="mp-member-more"
                                            htmlType="button"
                                            theme="borderless"
                                            type="tertiary"
                                            aria-label={`${member.username} 的成员操作`}
                                            title="成员操作"
                                            onClick={(event) => event.stopPropagation()}
                                          >
                                            ⋯
                                          </Button>
                                        </Dropdown>
                                      )}
                                    </div>
                                  </Popover>
                                ))
                              )}
                            </div>
                          )}
                        </List.Item>
                      );
                    }}
                  />
                </Collapse.Panel>
              </Collapse>
            )}
          </div>

          <div className="mp-side-footer">
            <Dropdown
              trigger="click"
              position="topLeft"
              visible={userMenuOpen}
              onVisibleChange={setUserMenuOpen}
              render={
                <Dropdown.Menu className="mp-user-menu">
                  <Dropdown.Item
                    onClick={() => {
                      setUserMenuOpen(false);
                      setSettingsScrollToVoice(false);
                      setSettingsOpen(true);
                    }}
                  >
                    个人设置
                  </Dropdown.Item>
                  <Dropdown.Item
                    onClick={() => {
                      setUserMenuOpen(false);
                      setSettingsScrollToVoice(true);
                      setSettingsOpen(true);
                    }}
                  >
                    语音设置
                  </Dropdown.Item>
                  {user.isAdmin === true && (
                    <Dropdown.Item
                      onClick={() => {
                        setUserMenuOpen(false);
                        if (user.isAdmin === true) setAdminOpen(true);
                        else Toast.warning('没有权限，仅管理员可设置服务器');
                      }}
                    >
                      服务器设置
                    </Dropdown.Item>
                  )}
                  <Dropdown.Item
                    onClick={() => {
                      setUserMenuOpen(false);
                      void handleLogout();
                    }}
                  >
                    退出登录
                  </Dropdown.Item>
                </Dropdown.Menu>
              }
            >
              <Button
                className="mp-side-avatar-trigger"
                htmlType="button"
                theme="borderless"
                type="tertiary"
                aria-label="打开用户菜单"
              >
                <Avatar
                  size="default"
                  src={user.avatar?.trim() || undefined}
                  style={{ background: AVATAR_BACKGROUNDS[0] }}
                  className="mp-side-avatar"
                >
                  {avatarInitial}
                </Avatar>
              </Button>
            </Dropdown>
            <div className="mp-side-user">
              <div className="mp-side-username">{displayName}</div>
              <div className="mp-side-status">
                <i className={`mp-dot${myOnline === false ? ' offline' : away ? ' away' : ''}`} aria-hidden="true" />
                {myOnline === false ? '离线' : away ? '离开中' : '在线'}
              </div>
            </div>
            <div className="mp-side-actions">
              <Button
                className={`mp-side-away${away ? ' is-away' : ''}`}
                theme="borderless"
                type="tertiary"
                icon={<IconMoon />}
                aria-label={away ? '取消暂离' : '暂离'}
                title={away ? '离开中，点击取消暂离' : '点击暂离'}
                aria-pressed={away}
                onClick={() => void handleToggleAway()}
              />
              <VolumePopover
                title="麦克风音量"
                value={micGain}
                onChange={(value) => setMicGain(value)}
                trigger="hover"
              >
                <Button
                  className={`mp-side-voice-btn${effectiveMicOn && micGain > 0 ? ' is-on' : ' is-off'}`}
                  theme="borderless"
                  type="tertiary"
                  icon={effectiveMicOn && micGain > 0 ? <IconMicrophone /> : <IconMicrophoneOff />}
                  aria-label={pttMode ? '按住说话' : '麦克风音量'}
                  title={pttMode ? '按住说话（松开结束）' : '麦克风音量'}
                  aria-pressed={effectiveMicOn && micGain > 0}
                  onPointerDown={(event) => {
                    if (!pttMode || event.button !== 0) return;
                    event.preventDefault();
                    setPttHeld(true);
                  }}
                  onPointerUp={() => {
                    if (pttMode) setPttHeld(false);
                  }}
                  onPointerLeave={() => {
                    if (pttMode) setPttHeld(false);
                  }}
                  onPointerCancel={() => {
                    if (pttMode) setPttHeld(false);
                  }}
                  onClick={() => {
                    if (pttMode) return;
                    if (micOn && micGain > 0) setMicOn(false);
                    else if (micOn) setMicGain(1);
                    else setMicOn(true);
                  }}
                />
              </VolumePopover>
              <VolumePopover
                title="扬声器音量"
                value={outputMuted ? 0 : outputGain}
                onChange={(value) => {
                  setOutputGain(value);
                  if (value > 0) setOutputMuted(false);
                }}
                trigger="hover"
              >
                <Button
                  className={`mp-side-voice-btn${outputMuted || outputGain === 0 ? ' is-off' : ' is-on'}`}
                  theme="borderless"
                  type="tertiary"
                  icon={outputMuted || outputGain === 0 ? <IconMuteStroked /> : <IconVolume2 />}
                  aria-label="扬声器音量"
                  aria-pressed={outputMuted || outputGain === 0}
                  onClick={() => {
                    if (outputMuted || outputGain === 0) {
                      setOutputMuted(false);
                      if (outputGain === 0) setOutputGain(1);
                    } else {
                      setOutputMuted(true);
                    }
                  }}
                />
              </VolumePopover>
            </div>
          </div>
        </aside>

        <main className="mp-center">
          <section className="mp-chat">
            <header className="mp-chat-head">
              <div className="mp-chat-title">
                <div className="mp-chat-title-row">
                  <span className="mp-chat-hash" aria-hidden="true">#</span>
                  <span className="mp-chat-name">{activeRoom ? activeRoom.name : '频道聊天'}</span>
                </div>
                <div className="mp-chat-sub">
                  {activeRoom ? '已进入频道' : '双击左侧频道进入'}
                </div>
              </div>
              {activeRoom && canOpenRoomPermissions && (
                <Button
                  className="mp-permission-entry"
                  size="small"
                  theme="light"
                  type="primary"
                  onClick={() => setPermissionOpen(true)}
                >
                  权限管理
                </Button>
              )}
            </header>
            <div className="mp-messages" ref={messagesRef} onScroll={handleMessagesScroll}>
              {messagesLoading ? (
                <div className="mp-chat-empty">
                  <Spin size="small" />
                </div>
              ) : messagesError ? (
                <div className="mp-chat-empty">{messagesError}</div>
              ) : messages.length === 0 ? (
                <div className="mp-chat-empty">还没有消息，来打个招呼吧。</div>
              ) : (
                <>
                  {loadingEarlier && <div className="mp-messages-loading">正在加载更早的消息...</div>}
                  <div className="mp-message-list" aria-live="polite" aria-relevant="additions">
                    {messages.map((message, index) => {
                      const previous = messages[index - 1];
                      const showDate =
                        !previous ||
                        messageDayKey(previous.createdAt) !== messageDayKey(message.createdAt);
                      return (
                        <Fragment key={message.id}>
                          {showDate && (
                            <div className="mp-day-divider">
                              <span>{formatMessageDate(message.createdAt)}</span>
                            </div>
                          )}
                      <div className="mp-message">
                        <Avatar
                          size="small"
                          src={message.avatar?.trim() || undefined}
                          style={{ background: avatarBackground(message.userId) }}
                          className="mp-message-avatar"
                        >
                          {initialOf(message.username)}
                        </Avatar>
                        <div className="mp-message-body">
                          <div className="mp-message-meta">
                            <span className="mp-message-name">{message.username}</span>
                            <span className="mp-message-time">{formatMessageTime(message.createdAt)}</span>
                          </div>
                          {message.kind === 'image' && message.attachmentUrl ? (
                            <a
                              href={message.attachmentUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="mp-message-image-link"
                            >
                              <img
                                src={message.attachmentUrl}
                                alt={message.attachmentName || '图片'}
                                className="mp-message-image"
                              />
                            </a>
                          ) : message.kind === 'file' && message.attachmentUrl ? (
                            <div className="mp-message-file-row">
                              <a
                                href={message.attachmentUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="mp-message-file-card"
                              >
                                <IconFile size="small" />
                                <span className="mp-message-file-info">
                                  <span className="mp-message-file-name">
                                    {message.attachmentName || '附件'}
                                  </span>
                                  {formatFileSize(message.attachmentSize) && (
                                    <span className="mp-message-file-size">
                                      {formatFileSize(message.attachmentSize)}
                                    </span>
                                  )}
                                </span>
                              </a>
                              <a
                                className="mp-message-download-btn"
                                href={message.attachmentUrl}
                                download={message.attachmentName || '附件'}
                                title="下载附件"
                                aria-label="下载附件"
                                onClick={(event) => event.stopPropagation()}
                              >
                                <IconDownload size="small" />
                              </a>
                            </div>
                          ) : (
                            <div className="mp-message-text">{message.content}</div>
                          )}
                        </div>
                      </div>
                        </Fragment>
                      );
                    })}
                  </div>
                </>
              )}
              {newMessageCount > 0 && (
                <button
                  type="button"
                  className="mp-new-message-hint"
                  onClick={() => {
                    const node = messagesRef.current;
                    if (node) node.scrollTop = node.scrollHeight;
                    setNewMessageCount(0);
                  }}
                >
                  有 {newMessageCount} 条新消息
                </button>
              )}
            </div>
            <div className="mp-composer">
              <div className="mp-composer-box">
                <textarea
                  ref={composerRef}
                  className="mp-composer-input"
                  rows={1}
                  placeholder={activeRoom ? `给 #${activeRoom.name} 发消息…` : '选择频道后即可发消息'}
                  value={composerText}
                  onChange={(event) =>
                    setComposerText(
                      Array.from(event.target.value).slice(0, MAX_MESSAGE_LENGTH).join(''),
                    )
                  }
                  onCompositionStart={() => {
                    composerComposingRef.current = true;
                  }}
                  onCompositionEnd={(event) => {
                    composerComposingRef.current = false;
                    setComposerText(
                      Array.from(event.currentTarget.value).slice(0, MAX_MESSAGE_LENGTH).join(''),
                    );
                  }}
                  onKeyDown={(event) => {
                    if (event.nativeEvent.isComposing || composerComposingRef.current || event.keyCode === 229) return;
                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault();
                      void handleSendMessage();
                    }
                  }}
                  disabled={sendingMessage || !activeRoomId}
                />
                <div className="mp-composer-tools">
                  <Popover
                    trigger="click"
                    position="topLeft"
                    visible={emojiOpen}
                    onVisibleChange={setEmojiOpen}
                    content={
                      <div className="mp-emoji-panel" role="listbox" aria-label="选择表情">
                        {CHAT_EMOJIS.map((emoji) => (
                          <Button
                            htmlType="button"
                            key={emoji}
                            className="mp-emoji-item"
                            theme="borderless"
                            type="tertiary"
                            aria-label={`表情 ${emoji}`}
                            onClick={() => handleSelectEmoji(emoji)}
                          >
                            {emoji}
                          </Button>
                        ))}
                      </div>
                    }
                  >
                    <Button
                      className="mp-composer-icon"
                      theme="borderless"
                      type="tertiary"
                      icon={<IconEmoji />}
                      aria-label="表情"
                      title="表情"
                    />
                  </Popover>
                  <Button
                    className="mp-composer-icon"
                    theme="borderless"
                    type="tertiary"
                    icon={<IconPaperclip />}
                    aria-label="附件"
                    title="附件"
                    loading={uploadingAttachment === 'file'}
                    disabled={!activeRoomId || uploadingAttachment !== null}
                    onClick={() => fileInputRef.current?.click()}
                  />
                  <Button
                    className="mp-composer-icon"
                    theme="borderless"
                    type="tertiary"
                    icon={<IconImage />}
                    aria-label="图片"
                    title="图片"
                    loading={uploadingAttachment === 'image'}
                    disabled={!activeRoomId || uploadingAttachment !== null}
                    onClick={() => imageInputRef.current?.click()}
                  />
                  <input
                    ref={fileInputRef}
                    type="file"
                    style={{ display: 'none' }}
                    aria-label="选择附件"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = '';
                      if (file) void handleAttachmentChange(file, 'file');
                    }}
                  />
                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/gif,image/webp"
                    style={{ display: 'none' }}
                    aria-label="选择图片"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = '';
                      if (file) void handleAttachmentChange(file, 'image');
                    }}
                  />
                  <span className="mp-composer-spacer" />
                  <span className={`mp-composer-count${composerCharCount >= MAX_MESSAGE_LENGTH ? ' is-limit' : ''}`}>
                    {composerCharCount} / {MAX_MESSAGE_LENGTH}
                  </span>
                  <span className="mp-composer-hint">
                    {pttMode
                      ? pttHeld
                        ? '松开结束说话'
                        : '按住空格键说话'
                      : voiceGateMode === 'vad'
                        ? '语音活动检测已开启'
                        : 'Enter 发送'}
                  </span>
                  <Button
                    className="mp-send-button"
                    theme="solid"
                    type="primary"
                    aria-label="发送"
                    loading={sendingMessage}
                    disabled={!activeRoomId || sendingMessage || !composerText.trim()}
                    onClick={() => void handleSendMessage()}
                  >
                    发送
                  </Button>
                </div>
              </div>
            </div>
          </section>

        </main>

        <aside className="mp-info">
          <h2 className="mp-info-title">频道信息</h2>
          <section className="mp-info-card">
            <div className="mp-info-room">
              <span className="mp-info-room-icon">
                {activeRoom?.icon?.trim() ? (
                  <RoomIcon icon={activeRoom.icon} className="mp-info-room-icon-content" />
                ) : (
                  <IconVolume2 />
                )}
              </span>
              <span>{activeRoom ? activeRoom.name : '请选择频道'}</span>
            </div>
            <div className="mp-info-desc">
              {activeRoom ? (
                activeRoom.description?.trim() ? (
                  <MarkdownText text={activeRoom.description.trim()} />
                ) : (
                  '暂无频道介绍'
                )
              ) : (
                '双击左侧频道进入'
              )}
            </div>
            {activeRoom && <p className="mp-info-id">频道 ID：{activeRoom.id}</p>}
          </section>

          <section className="mp-info-section">
            <div className="mp-info-label">
              <IconSignal />
              <span>通话质量</span>
            </div>
            <div className="mp-quality-row">
              <span>网络延迟</span>
              <strong>
                {voiceStats?.latencyMs != null
                  ? `${voiceStats.latencyMs} ms`
                  : (voiceStats?.networkQualityLabel ?? '—')}
              </strong>
            </div>
            <div className="mp-quality-row">
              <span>丢包率</span>
              <strong>
                {voiceStats?.lossRate != null ? `${(voiceStats.lossRate * 100).toFixed(1)}%` : '—'}
              </strong>
            </div>
            <div className="mp-quality-row">
              <span>语音状态</span>
              <strong className={voiceConnected ? 'is-connected' : undefined}>
                {voiceConnected ? '已连接' : activeRoomId ? '未连接' : '—'}
              </strong>
            </div>
          </section>

        </aside>
      </div>

      {permissionOpen && activeRoomId && (
        <RoomPermissionDialog
          visible={permissionOpen}
          sessionToken={sessionToken}
          roomId={activeRoomId}
          roomName={activeRoom?.name}
          permissions={myRoomPermissions}
          onClose={() => setPermissionOpen(false)}
        />
      )}

      {memberRoleTarget && activeRoomId && (
        <MemberRoleDialog
          visible
          sessionToken={sessionToken}
          roomId={activeRoomId}
          member={memberRoleTarget}
          onClose={() => setMemberRoleTarget(null)}
          onSuccess={() => void refreshRoomMembers()}
        />
      )}

      {memberBanTarget && activeRoomId && (
        <MemberBanDialog
          visible
          sessionToken={sessionToken}
          roomId={activeRoomId}
          member={memberBanTarget}
          onClose={() => setMemberBanTarget(null)}
          onSuccess={() => void refreshRoomMembers()}
        />
      )}

      {memberMuteTarget && activeRoomId && (
        <MemberMuteDialog
          visible
          sessionToken={sessionToken}
          roomId={activeRoomId}
          member={memberMuteTarget.member}
          kind={memberMuteTarget.kind}
          onClose={() => setMemberMuteTarget(null)}
          onSuccess={() => void refreshRoomMembers()}
        />
      )}

      {announcementPopup && (
        <div className="mp-announcement-popup" role="dialog" aria-label="服务器公告">
          <div className="mp-announcement-popup-head">
            <span className="mp-announcement-popup-title">服务器公告</span>
            <Button
              htmlType="button"
              className="mp-announcement-close"
              theme="borderless"
              type="tertiary"
              aria-label="关闭公告"
              onClick={() => setAnnouncementPopup(null)}
            >
              ×
            </Button>
          </div>
          <div className="mp-announcement-popup-body">
            <MarkdownText text={announcementPopup} />
          </div>
        </div>
      )}

    </div>
  );
}

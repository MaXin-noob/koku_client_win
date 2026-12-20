/** KUKO 后端（kuko_server）的认证接口。 */

const API_BASE = (import.meta.env.VITE_KUKO_API_BASE as string | undefined) ?? 'http://127.0.0.1:8787';

export interface KukoUser {
  id: number;
  username: string;
  email: string;
  avatar: string;
  status: string;
  createdAt: number;
  isAdmin?: boolean;
  tag?: string;
  away?: boolean;
}

export interface LoginResponse {
  sessionToken: string;
  expiresAt: number;
  rememberToken?: string;
  rememberTokenExpiresAt?: number;
  user: KukoUser;
}

export interface EmailCodeResponse {
  message: string;
  expiresAt: number;
  cooldownSeconds: number;
}

export interface RegisterPayload {
  username: string;
  password: string;
  email: string;
  emailCode?: string;
  avatar?: string;
}

export interface UpdateMePayload {
  username?: string;
  avatar?: string;
}

export interface AdminChannel {
  id: string;
  name: string;
  createdAt: number;
  memberCount?: number;
  isMember?: boolean;
  icon?: string;
  description?: string;
  sortOrder?: number;
}

/** GET /api/rooms 的列表项。 */
export interface RoomListItem {
  id: string;
  name: string;
  createdAt: number;
  memberCount: number;
  onlineCount?: number;
  isMember: boolean;
  icon?: string;
  description?: string;
  sortOrder?: number;
}

export interface AdminChannelUpdatePayload {
  name?: string;
  icon?: string;
  description?: string;
}

export interface StorageFile {
  key: string;
  url: string;
  size: number;
  lastModified: number;
}

export interface StorageOverview {
  items: StorageFile[];
  total: number;
  totalSize: number;
  oldCount: number;
  oldSize: number;
  oldDays: number;
}

export interface StorageCleanupResult {
  deleted: number;
  freedBytes: number;
  scanned: number;
  cutoff: number;
}

/** GET /api/rooms/{roomId}/members 的成员项。 */
export interface RoomMember {
  userId: number;
  username: string;
  avatar?: string;
  joinedAt: number;
  roles?: Array<{ id: number; name: string; priority: number }>;
  permissions?: string[];
  tag?: string;
  away?: boolean;
}

export interface ChatMessage {
  id: number;
  roomId: string;
  userId: number;
  username: string;
  avatar: string;
  content: string;
  createdAt: number;
  kind?: 'text' | 'image' | 'file';
  attachmentUrl?: string;
  attachmentName?: string;
  attachmentSize?: number;
}

export interface RtcTokenCapabilities {
  canSubscribe: boolean;
  canPublish: boolean;
  canPublishVideo: boolean;
}

export interface RtcTokenResponse {
  appId: string;
  roomId: string;
  userId: string;
  token: string;
  issuedAt: number;
  expireAt: number;
  ttlSeconds: number;
  capabilities: RtcTokenCapabilities;
}

export class KukoApiError extends Error {
  code: string;
  status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = 'KukoApiError';
    this.code = code;
    this.status = status;
  }
}

const FRIENDLY: Record<string, string> = {
  INVALID_CREDENTIALS: '邮箱或密码错误',
  USER_DISABLED: '账号已被停用',
  REGISTRATION_DISABLED: '当前未开放注册',
  USERNAME_TAKEN: '用户名已被占用',
  EMAIL_TAKEN: '邮箱已被注册',
  INVALID_CODE: '邮箱验证码错误或已过期',
  CODE_TOO_MANY_ATTEMPTS: '验证码尝试次数过多，请重新获取',
  CODE_TOO_FREQUENT: '验证码发送太频繁，请稍后再试',
  EMAIL_SEND_FAILED: '验证码邮件发送失败，请稍后再试',
  MAIL_NOT_CONFIGURED: '邮件服务未配置，暂时无法发送验证码',
  INVALID_CURRENT_PASSWORD: '当前密码不正确',
  AVATAR_TOO_LARGE: '头像文件不能超过 5 MiB',
  INVALID_AVATAR_TYPE: '仅支持 JPEG、PNG、GIF、WebP 图片',
  AVATAR_STORAGE_ERROR: '头像存储服务出错，请稍后再试',
  AVATAR_STORAGE_NOT_CONFIGURED: '头像存储服务未配置',
  CHAT_ATTACHMENT_TOO_LARGE: '附件不能超过 20 MiB',
  INVALID_CHAT_ATTACHMENT_TYPE: '仅支持 JPEG、PNG、GIF、WebP 图片',
  CHAT_ATTACHMENT_STORAGE_ERROR: '附件存储服务出错，请稍后再试',
  CHAT_ATTACHMENT_STORAGE_NOT_CONFIGURED: '附件存储服务未配置',
  STORAGE_NOT_CONFIGURED: '存储服务未配置',
  STORAGE_FILE_NOT_FOUND: '文件不存在或已被删除',
  STORAGE_CLEANUP_PARTIAL: '部分文件清理失败，请稍后再试',
  VOICE_NOT_ALLOWED: '没有语音权限，无法连接语音',
  RTC_NOT_CONFIGURED: '语音服务未配置，请联系管理员',
  RTC_API_ERROR: '语音服务暂时不可用，请稍后再试',
  VALIDATION_ERROR: '填写的内容不符合要求',
  FORBIDDEN: '没有权限执行该操作',
  NETWORK_ERROR: '无法连接服务器，请确认 KUKO 服务已启动（127.0.0.1:8787）',
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, init);
  } catch {
    throw new KukoApiError('NETWORK_ERROR', FRIENDLY.NETWORK_ERROR, 0);
  }

  let data: unknown = null;
  const text = await response.text();
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    // 服务端返回非 JSON 时走通用错误提示
  }

  if (!response.ok) {
    const error = (data as { error?: { code?: string; message?: string } } | null)?.error;
    throw new KukoApiError(error?.code ?? 'UNKNOWN', error?.message ?? `请求失败（${response.status}）`, response.status);
  }
  return data as T;
}

export function login(email: string, password: string, rememberMe = false): Promise<LoginResponse> {
  return request<LoginResponse>('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, rememberMe }),
  });
}

export function autoLogin(rememberToken: string): Promise<LoginResponse> {
  return request<LoginResponse>('/api/auth/auto-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rememberToken }),
  });
}

export async function logout(sessionToken: string, rememberToken?: string): Promise<void> {
  await request<null>('/api/auth/logout', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${sessionToken}`,
    },
    body: JSON.stringify(rememberToken ? { rememberToken } : {}),
  });
}

export function register(payload: RegisterPayload): Promise<{ user: KukoUser }> {
  return request<{ user: KukoUser }>('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function sendEmailCode(email: string, purpose = 'register'): Promise<EmailCodeResponse> {
  return request<EmailCodeResponse>('/api/auth/email-code', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, purpose }),
  });
}

export function updateMe(sessionToken: string, payload: UpdateMePayload): Promise<{ user: KukoUser }> {
  return request<{ user: KukoUser }>('/api/me', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}` },
    body: JSON.stringify(payload),
  });
}

export function setAway(sessionToken: string, away: boolean): Promise<{ away: boolean }> {
  return request<{ away: boolean }>('/api/me/away', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}` },
    body: JSON.stringify({ away }),
  });
}

export function changePassword(
  sessionToken: string,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  return request<void>('/api/me/password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}` },
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}

export function uploadAvatar(sessionToken: string, file: File): Promise<{ user: KukoUser; avatarUrl: string }> {
  const form = new FormData();
  form.append('file', file);
  return request<{ user: KukoUser; avatarUrl: string }>('/api/me/avatar', {
    method: 'POST',
    headers: { Authorization: `Bearer ${sessionToken}` },
    body: form,
  });
}

export function deleteAvatar(sessionToken: string): Promise<{ user: KukoUser }> {
  return request<{ user: KukoUser }>('/api/me/avatar', {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${sessionToken}` },
  });
}

export function listRooms(sessionToken: string): Promise<{ items: RoomListItem[]; total: number }> {
  return request<{ items: RoomListItem[]; total: number }>('/api/rooms', {
    headers: { Authorization: `Bearer ${sessionToken}` },
  });
}

export function touchRoomPresence(
  sessionToken: string,
  roomId: string,
): Promise<{ roomId: string; onlineCount: number }> {
  return request<{ roomId: string; onlineCount: number }>(`/api/rooms/${encodeURIComponent(roomId)}/presence`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${sessionToken}` },
  });
}

export function leaveRoomPresence(
  sessionToken: string,
  roomId: string,
): Promise<{ roomId: string; onlineCount: number }> {
  return request<{ roomId: string; onlineCount: number }>(`/api/rooms/${encodeURIComponent(roomId)}/presence`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${sessionToken}` },
  });
}

export function leaveRoom(sessionToken: string, roomId: string): Promise<void> {
  return request<void>(`/api/rooms/${encodeURIComponent(roomId)}/leave`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${sessionToken}` },
  });
}

export function presenceWebSocketUrl(sessionToken: string): string {
  const wsBase = API_BASE.replace(/^https:/, 'wss:')
    .replace(/^http:/, 'ws:')
    .replace(/\/+$/, '');
  return `${wsBase}/api/rooms/presence/ws?token=${encodeURIComponent(sessionToken)}`;
}

export function joinRoom(sessionToken: string, roomId: string): Promise<{ member: RoomMember }> {
  return request<{ member: RoomMember }>(`/api/rooms/${encodeURIComponent(roomId)}/join`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${sessionToken}` },
  });
}

export function listRoomMembers(
  sessionToken: string,
  roomId: string,
): Promise<{ items: RoomMember[]; total: number }> {
  return request<{ items: RoomMember[]; total: number }>(`/api/rooms/${encodeURIComponent(roomId)}/members`, {
    headers: { Authorization: `Bearer ${sessionToken}` },
  });
}

export function listRoomMessages(
  sessionToken: string,
  roomId: string,
  opts?: { before?: number; limit?: number },
): Promise<{ items: ChatMessage[]; hasMore: boolean }> {
  const params = new URLSearchParams();
  if (opts?.before !== undefined) params.set('before', String(opts.before));
  if (opts?.limit !== undefined) params.set('limit', String(opts.limit));
  const query = params.toString();
  return request<{ items: ChatMessage[]; hasMore: boolean }>(
    `/api/rooms/${encodeURIComponent(roomId)}/messages${query ? `?${query}` : ''}`,
    { headers: { Authorization: `Bearer ${sessionToken}` } },
  );
}

export function sendRoomMessage(
  sessionToken: string,
  roomId: string,
  content: string,
): Promise<{ message: ChatMessage }> {
  return request<{ message: ChatMessage }>(`/api/rooms/${encodeURIComponent(roomId)}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}` },
    body: JSON.stringify({ content }),
  });
}

export function pokeRoomMember(
  sessionToken: string,
  roomId: string,
  targetUserId: number,
  message: string,
): Promise<{ ok: boolean; message: string }> {
  return request<{ ok: boolean; message: string }>(`/api/rooms/${encodeURIComponent(roomId)}/poke`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}` },
    body: JSON.stringify({ targetUserId, message }),
  });
}

export function uploadChatAttachment(
  sessionToken: string,
  roomId: string,
  file: File,
  kind: 'image' | 'file',
): Promise<{ message: ChatMessage }> {
  const form = new FormData();
  form.append('file', file);
  form.append('kind', kind);
  return request<{ message: ChatMessage }>(
    `/api/rooms/${encodeURIComponent(roomId)}/messages/attachment`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${sessionToken}` },
      body: form,
    },
  );
}

export function getRtcToken(sessionToken: string, roomId: string): Promise<RtcTokenResponse> {
  return request<RtcTokenResponse>(`/api/rooms/${encodeURIComponent(roomId)}/rtc-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}` },
    body: JSON.stringify({}),
  });
}

export function getServerAnnouncement(sessionToken: string): Promise<{ announcement: string }> {
  return request<{ announcement: string }>('/api/server/announcement', {
    headers: { Authorization: `Bearer ${sessionToken}` },
  });
}

export function getServerSettings(
  sessionToken: string,
): Promise<{ serverName: string; announcement: string }> {
  return request<{ serverName: string; announcement: string }>('/api/server/settings', {
    headers: { Authorization: `Bearer ${sessionToken}` },
  });
}

export function updateServerName(
  sessionToken: string,
  serverName: string,
): Promise<{ serverName: string }> {
  return request<{ serverName: string }>('/api/admin/server-name', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}` },
    body: JSON.stringify({ serverName }),
  });
}

export function updateServerAnnouncement(
  sessionToken: string,
  announcement: string,
): Promise<{ announcement: string }> {
  return request<{ announcement: string }>('/api/admin/server-announcement', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}` },
    body: JSON.stringify({ announcement }),
  });
}

export function listAdminUsers(sessionToken: string): Promise<{ items: KukoUser[]; total: number }> {
  return request<{ items: KukoUser[]; total: number }>('/api/admin/users', {
    headers: { Authorization: `Bearer ${sessionToken}` },
  });
}

export function setUserAdmin(sessionToken: string, userId: number, isAdmin: boolean): Promise<{ user: KukoUser }> {
  return request<{ user: KukoUser }>(`/api/admin/users/${userId}/admin`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}` },
    body: JSON.stringify({ isAdmin }),
  });
}

export function setUserTag(sessionToken: string, userId: number, tag: string): Promise<{ user: KukoUser }> {
  return request<{ user: KukoUser }>(`/api/admin/users/${userId}/tag`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}` },
    body: JSON.stringify({ tag }),
  });
}

export function listAdminChannels(sessionToken: string): Promise<{ items: AdminChannel[]; total: number }> {
  return request<{ items: AdminChannel[]; total: number }>('/api/admin/channels', {
    headers: { Authorization: `Bearer ${sessionToken}` },
  });
}

export function createAdminChannel(
  sessionToken: string,
  payload: { id?: string; name: string; icon?: string; description?: string },
): Promise<{ channel: AdminChannel }> {
  return request<{ channel: AdminChannel }>('/api/admin/channels', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}` },
    body: JSON.stringify(payload),
  });
}

export function updateAdminChannel(
  sessionToken: string,
  channelId: string,
  payload: AdminChannelUpdatePayload,
): Promise<{ channel: AdminChannel }> {
  return request<{ channel: AdminChannel }>(`/api/admin/channels/${encodeURIComponent(channelId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}` },
    body: JSON.stringify(payload),
  });
}

export function uploadChannelIcon(
  sessionToken: string,
  channelId: string,
  file: File,
): Promise<{ channel: AdminChannel; iconUrl: string }> {
  const form = new FormData();
  form.append('file', file);
  return request<{ channel: AdminChannel; iconUrl: string }>(
    `/api/admin/channels/${encodeURIComponent(channelId)}/icon`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${sessionToken}` },
      body: form,
    },
  );
}

export function reorderAdminChannels(
  sessionToken: string,
  ids: string[],
): Promise<{ items: AdminChannel[] }> {
  return request<{ items: AdminChannel[] }>('/api/admin/channels/reorder', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}` },
    body: JSON.stringify({ ids }),
  });
}

export function deleteAdminChannel(sessionToken: string, channelId: string): Promise<void> {
  return request<void>(`/api/admin/channels/${encodeURIComponent(channelId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${sessionToken}` },
  });
}

export function listAdminStorageFiles(sessionToken: string): Promise<StorageOverview> {
  return request<StorageOverview>('/api/admin/storage/files', {
    headers: { Authorization: `Bearer ${sessionToken}` },
  });
}

export function cleanupAdminStorage(sessionToken: string): Promise<StorageCleanupResult> {
  return request<StorageCleanupResult>('/api/admin/storage/cleanup', {
    method: 'POST',
    headers: { Authorization: `Bearer ${sessionToken}` },
  });
}

export function deleteAdminStorageFile(
  sessionToken: string,
  key: string,
): Promise<{ deleted: true; key: string }> {
  return request<{ deleted: true; key: string }>(
    `/api/admin/storage/file?key=${encodeURIComponent(key)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${sessionToken}` },
    },
  );
}

/** 把接口错误翻译成页面上的中文提示。 */
export function friendlyError(error: unknown): string {
  if (error instanceof KukoApiError) {
    return FRIENDLY[error.code] ?? error.message;
  }
  if (error instanceof Error) return error.message;
  return '操作失败，请稍后重试';
}

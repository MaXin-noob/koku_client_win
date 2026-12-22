/** KUKO 后端（kuko_server）的认证接口。 */

const API_BASE = (import.meta.env.VITE_KUKO_API_BASE as string | undefined) ?? 'https://kuko.xinmouren.cn';
const REQUEST_TIMEOUT_MS = 60_000;
const UPLOAD_TIMEOUT_MS = 120_000;

/** 任意请求收到 401 时广播，由 App 统一切回登录页。 */
export const UNAUTHORIZED_EVENT = 'kuko:unauthorized';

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

export type OAuthProvider = 'qq' | 'wx' | 'github';

export interface OAuthStartResponse {
  state: string;
  authUrl: string;
  expiresAt: number;
}

export type OAuthPollResponse =
  | { status: 'pending' }
  | { status: 'ready'; sessionToken: string; expiresAt: number; user: KukoUser };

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
  online?: boolean;
}

export interface RoomRole {
  id: number;
  roomId: string;
  name: string;
  priority: number;
  permissions: string[];
  isDefault: boolean;
  memberCount?: number;
}

export interface RoomBan {
  userId: number;
  username?: string;
  avatar?: string;
  expiresAt: number | null;
  reason: string;
  bannedBy: number;
  bannedByName?: string;
  createdAt: number;
}

export interface RoomAuditLog {
  id: number;
  roomId: string;
  actorId: number;
  actorName?: string;
  action: string;
  targetId: number | null;
  targetName?: string;
  detail: unknown;
  createdAt: number;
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

/** 服务器冷启动或网络抖动导致的临时连接错误，可自动重试。 */
export function isTransientConnectionError(error: unknown): boolean {
  return error instanceof KukoApiError && (error.status === 0 || error.status >= 500);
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
  OAUTH_PROVIDER_UNSUPPORTED: '该登录方式暂不支持',
  OAUTH_NOT_CONFIGURED: '该登录方式尚未配置',
  OAUTH_STATE_INVALID: '登录状态已失效，请重新尝试',
  OAUTH_STATE_EXPIRED: '登录已超时，请重新尝试',
  OAUTH_EXCHANGE_FAILED: '第三方登录失败，请稍后再试',
  CLOUDBASE_AUTH_FAILED: 'CloudBase 身份认证失败，请重试',
  CLOUDBASE_NOT_CONFIGURED: 'CloudBase 登录服务未配置',
  VAPTCHA_INVALID: '人机验证未通过，请重试',
  VAPTCHA_EXPIRED: '人机验证已过期，请重新验证',
  VAPTCHA_REPLAYED: '人机验证已使用，请重新验证',
  VAPTCHA_NOT_CONFIGURED: '人机验证未配置，暂时无法继续',
  VAPTCHA_TICKET_REQUIRED: '请先完成人机验证',
  VAPTCHA_TICKET_INVALID: '人机验证已失效，请重新验证',
  VAPTCHA_TICKET_EXPIRED: '人机验证已过期，请重新验证',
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
  ROLE_NOT_FOUND: '角色不存在',
  ROLE_NAME_TAKEN: '角色名称已存在',
  PROTECTED_ROLE: '默认角色不可修改或删除',
  INVALID_ROLE: '角色无效或无法分配',
  CANNOT_KICK_SELF: '不能踢出自己',
  CANNOT_BAN_SELF: '不能封禁自己',
  MEMBER_NOT_FOUND: '成员不存在',
  BAN_NOT_FOUND: '封禁记录不存在',
  NOT_A_MEMBER: '不是该房间的成员',
  ROOM_NOT_FOUND: '房间不存在',
  USER_NOT_FOUND: '用户不存在',
  NOT_FOUND: '资源不存在',
  ALREADY_MEMBER: '已经是房间成员',
  LAST_ADMIN: '不能移除最后一个管理员',
  TARGET_NOT_IN_ROOM: '目标用户不在房间内',
  RATE_LIMITED: '操作太频繁，请稍后再试',
  ROOM_NAME_TAKEN: '房间名称已存在',
  NETWORK_ERROR: '无法连接服务器，请检查网络后重试',
};

function hasAuthorizationHeader(init?: RequestInit): boolean {
  const headers = init?.headers;
  if (!headers) return false;
  if (headers instanceof Headers) return headers.has('Authorization');
  if (Array.isArray(headers)) {
    return headers.some(([key]) => key.toLowerCase() === 'authorization');
  }
  return Object.keys(headers).some((key) => key.toLowerCase() === 'authorization');
}

async function request<T>(path: string, init?: RequestInit, timeoutMs = REQUEST_TIMEOUT_MS): Promise<T> {
  let response: Response;
  let data: unknown = null;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      signal: init?.signal ?? AbortSignal.timeout(timeoutMs),
    });
    const text = await response.text();
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      // 服务端返回非 JSON 时走通用错误提示
    }
  } catch (error) {
    if (error instanceof DOMException && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      throw new KukoApiError('NETWORK_ERROR', '请求超时，请检查网络后重试', 0);
    }
    throw new KukoApiError('NETWORK_ERROR', FRIENDLY.NETWORK_ERROR, 0);
  }

  if (response.status === 401 && hasAuthorizationHeader(init)) {
    window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
  }

  if (!response.ok) {
    const error = (data as { error?: { code?: string; message?: string } } | null)?.error;
    throw new KukoApiError(error?.code ?? 'UNKNOWN', error?.message ?? `请求失败（${response.status}）`, response.status);
  }
  return data as T;
}

export function cloudbaseLogin(
  accessToken: string,
  rememberMe = false,
  vaptchaTicket: string,
): Promise<LoginResponse> {
  return request<LoginResponse>('/api/auth/cloudbase', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ accessToken, rememberMe, vaptchaTicket }),
  });
}

export interface VaptchaVerifyResponse {
  ticket: string;
  expiresIn: number;
}

/** 公开接口：用 VAPTCHA V4 验证结果换取一次性票据。 */
export function verifyVaptcha(
  email: string,
  vid: string,
  token: string,
  knock: string,
  dfu: string,
  ip: string,
): Promise<VaptchaVerifyResponse> {
  return request<VaptchaVerifyResponse>('/api/auth/vaptcha/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, vid, token, knock, dfu, ip }),
  });
}

/** 兑换登录会话时，哪些错误表示票据需要重新进行人机验证。 */
export function isVaptchaTicketError(error: unknown): boolean {
  if (!(error instanceof KukoApiError)) return false;
  return (
    error.code === 'VAPTCHA_TICKET_REQUIRED' ||
    error.code === 'VAPTCHA_TICKET_INVALID' ||
    error.code === 'VAPTCHA_TICKET_EXPIRED' ||
    error.code === 'VAPTCHA_REPLAYED' ||
    error.code === 'VAPTCHA_EXPIRED'
  );
}

export function autoLogin(rememberToken: string): Promise<LoginResponse> {
  return request<LoginResponse>('/api/auth/auto-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rememberToken }),
  });
}

export function logout(sessionToken: string, rememberToken?: string): Promise<void> {
  return request<void>('/api/auth/logout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}` },
    body: JSON.stringify(rememberToken ? { rememberToken } : {}),
  });
}

export function startOAuth(provider: OAuthProvider): Promise<OAuthStartResponse> {
  return request<OAuthStartResponse>('/api/auth/oauth/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider }),
  });
}

export function pollOAuth(state: string): Promise<OAuthPollResponse> {
  return request<OAuthPollResponse>(`/api/auth/oauth/poll?state=${encodeURIComponent(state)}`);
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

export function uploadAvatar(sessionToken: string, file: File): Promise<{ user: KukoUser; avatarUrl: string }> {
  const form = new FormData();
  form.append('file', file);
  return request<{ user: KukoUser; avatarUrl: string }>('/api/me/avatar', {
    method: 'POST',
    headers: { Authorization: `Bearer ${sessionToken}` },
    body: form,
  }, UPLOAD_TIMEOUT_MS);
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

export function listRoomRoles(
  sessionToken: string,
  roomId: string,
): Promise<{ items: RoomRole[]; total?: number }> {
  return request<{ items: RoomRole[]; total?: number }>(`/api/rooms/${encodeURIComponent(roomId)}/roles`, {
    headers: { Authorization: `Bearer ${sessionToken}` },
  });
}

export interface RoomRoleInput {
  name: string;
  priority?: number;
  permissions?: string[];
}

export function createRoomRole(
  sessionToken: string,
  roomId: string,
  input: RoomRoleInput,
): Promise<{ role: RoomRole }> {
  return request<{ role: RoomRole }>(`/api/rooms/${encodeURIComponent(roomId)}/roles`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}` },
    body: JSON.stringify(input),
  });
}

export function updateRoomRole(
  sessionToken: string,
  roomId: string,
  roleId: number,
  patch: Partial<RoomRoleInput>,
): Promise<{ role: RoomRole }> {
  return request<{ role: RoomRole }>(
    `/api/rooms/${encodeURIComponent(roomId)}/roles/${encodeURIComponent(String(roleId))}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}` },
      body: JSON.stringify(patch),
    },
  );
}

export function deleteRoomRole(sessionToken: string, roomId: string, roleId: number): Promise<void> {
  return request<void>(
    `/api/rooms/${encodeURIComponent(roomId)}/roles/${encodeURIComponent(String(roleId))}`,
    { method: 'DELETE', headers: { Authorization: `Bearer ${sessionToken}` } },
  );
}

export function setRoomMemberRoles(
  sessionToken: string,
  roomId: string,
  userId: number,
  roleIds: number[],
): Promise<{ member: RoomMember }> {
  return request<{ member: RoomMember }>(
    `/api/rooms/${encodeURIComponent(roomId)}/members/${encodeURIComponent(String(userId))}/roles`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}` },
      body: JSON.stringify({ roleIds }),
    },
  );
}

export function kickRoomMember(
  sessionToken: string,
  roomId: string,
  userId: number,
): Promise<{ ok: boolean; userId: number }> {
  return request<{ ok: boolean; userId: number }>(
    `/api/rooms/${encodeURIComponent(roomId)}/members/${encodeURIComponent(String(userId))}/kick`,
    { method: 'POST', headers: { Authorization: `Bearer ${sessionToken}` } },
  );
}

export function banRoomMember(
  sessionToken: string,
  roomId: string,
  userId: number,
  input: { seconds: number; reason?: string },
): Promise<{ ok: boolean; ban: RoomBan }> {
  return request<{ ok: boolean; ban: RoomBan }>(
    `/api/rooms/${encodeURIComponent(roomId)}/members/${encodeURIComponent(String(userId))}/ban`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}` },
      body: JSON.stringify(input),
    },
  );
}

export function unbanRoomMember(
  sessionToken: string,
  roomId: string,
  userId: number,
): Promise<{ ok: boolean; userId: number }> {
  return request<{ ok: boolean; userId: number }>(
    `/api/rooms/${encodeURIComponent(roomId)}/members/${encodeURIComponent(String(userId))}/unban`,
    { method: 'POST', headers: { Authorization: `Bearer ${sessionToken}` } },
  );
}

export function muteRoomMember(
  sessionToken: string,
  roomId: string,
  userId: number,
  input: { audio?: boolean; video?: boolean; seconds?: number },
): Promise<{ ok: boolean; userId: number; audio?: boolean; video?: boolean; seconds?: number }> {
  return request<{ ok: boolean; userId: number; audio?: boolean; video?: boolean; seconds?: number }>(
    `/api/rooms/${encodeURIComponent(roomId)}/members/${encodeURIComponent(String(userId))}/mute`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}` },
      body: JSON.stringify(input),
    },
  );
}

export function unmuteRoomMember(
  sessionToken: string,
  roomId: string,
  userId: number,
  input?: { audio?: boolean; video?: boolean },
): Promise<{ ok: boolean; userId: number }> {
  return request<{ ok: boolean; userId: number }>(
    `/api/rooms/${encodeURIComponent(roomId)}/members/${encodeURIComponent(String(userId))}/unmute`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}` },
      body: JSON.stringify(input ?? {}),
    },
  );
}

export function listRoomBans(
  sessionToken: string,
  roomId: string,
): Promise<{ items: RoomBan[]; total: number }> {
  return request<{ items: RoomBan[]; total: number }>(
    `/api/rooms/${encodeURIComponent(roomId)}/bans`,
    { headers: { Authorization: `Bearer ${sessionToken}` } },
  );
}

export function listRoomAuditLogs(
  sessionToken: string,
  roomId: string,
  opts?: { limit?: number; offset?: number },
): Promise<{ items: RoomAuditLog[]; total: number; limit?: number; offset?: number }> {
  const params = new URLSearchParams();
  if (opts?.limit !== undefined) params.set('limit', String(opts.limit));
  if (opts?.offset !== undefined) params.set('offset', String(opts.offset));
  const query = params.toString();
  return request<{ items: RoomAuditLog[]; total: number; limit?: number; offset?: number }>(
    `/api/rooms/${encodeURIComponent(roomId)}/audit-logs${query ? `?${query}` : ''}`,
    { headers: { Authorization: `Bearer ${sessionToken}` } },
  );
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
    UPLOAD_TIMEOUT_MS,
  );
}

export function getRtcToken(sessionToken: string, roomId: string): Promise<RtcTokenResponse> {
  return request<RtcTokenResponse>(`/api/rooms/${encodeURIComponent(roomId)}/rtc-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}` },
    body: JSON.stringify({}),
  });
}

export function getServerSettings(
  sessionToken: string,
): Promise<{ serverName: string; announcement: string; notice: string }> {
  return request<{ serverName: string; announcement: string; notice: string }>('/api/server/settings', {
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

export function updateServerNotice(
  sessionToken: string,
  notice: string,
): Promise<{ notice: string }> {
  return request<{ notice: string }>('/api/admin/server-notice', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}` },
    body: JSON.stringify({ notice }),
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
    UPLOAD_TIMEOUT_MS,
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

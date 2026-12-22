import type { LoginResponse } from './api';

const SESSION_KEY = 'kuko.session';
const REMEMBER_KEY = 'kuko.rememberToken';
const LEGACY_REMEMBER_KEY = 'kuko.rememberedLogin';

export interface StoredRememberToken {
  token: string;
  expiresAt: number;
}

/** 当前窗口内的登录会话（刷新还在，关掉客户端即失效）。 */
export function loadSession(): LoginResponse | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as LoginResponse;
    if (!session?.sessionToken || !session.user) return null;
    if (session.expiresAt && session.expiresAt * 1000 <= Date.now()) {
      sessionStorage.removeItem(SESSION_KEY);
      return null;
    }
    return session;
  } catch {
    return null;
  }
}

export function saveSession(session: LoginResponse): void {
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

/** 「保持登录」长期令牌：本地只存 token 与过期时间（由登录响应 rememberToken/rememberTokenExpiresAt 而来）。 */
export function loadRememberToken(): StoredRememberToken | null {
  try {
    const raw = localStorage.getItem(REMEMBER_KEY);
    if (!raw) return null;
    const stored = JSON.parse(raw) as StoredRememberToken;
    if (!stored?.token || typeof stored.expiresAt !== 'number') return null;
    if (stored.expiresAt * 1000 <= Date.now()) {
      localStorage.removeItem(REMEMBER_KEY);
      return null;
    }
    return stored;
  } catch {
    return null;
  }
}

export function saveRememberToken(session: LoginResponse): void {
  if (session.rememberToken && session.rememberTokenExpiresAt) {
    localStorage.setItem(
      REMEMBER_KEY,
      JSON.stringify({ token: session.rememberToken, expiresAt: session.rememberTokenExpiresAt }),
    );
  } else {
    clearRememberToken();
  }
}

export function clearRememberToken(): void {
  localStorage.removeItem(REMEMBER_KEY);
}

/** 退出登录 / 登录失效：清掉当前会话与「保持登录」长期令牌。 */
export function clearSession(): void {
  sessionStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(SESSION_KEY);
  clearRememberToken();
}

/** 清掉旧版「记住密码」留下的明文账号密码，以及旧版 localStorage 的 session。 */
export function clearLegacyStorage(): void {
  localStorage.removeItem(LEGACY_REMEMBER_KEY);
  localStorage.removeItem(SESSION_KEY);
}

import { useEffect, useRef, useState } from 'react';
import { Button, Checkbox, Input, Tabs, Toast } from '@douyinfe/semi-ui';
import { IconAlertCircle, IconLock, IconMail } from '@douyinfe/semi-icons';
import { openUrl } from '@tauri-apps/plugin-opener';
import PeekGuard from './PeekGuard';
import VaptchaVerification from './VaptchaVerification';
import {
  cloudbaseLogin,
  friendlyError,
  isVaptchaTicketError,
  pollOAuth,
  startOAuth,
  type LoginResponse,
  type OAuthProvider,
} from '../api';
import { signInWithCloudBase, signUpWithCloudBase, type CloudBaseSignUpHandle } from '../cloudbaseAuth';

type Mode = 'login' | 'register';
type VaptchaPurpose = 'login' | 'register-code' | 'register-submit';

interface Props {
  onAuthenticated: (session: LoginResponse) => void;
}

const inputStyle = { height: 48 };
const AGREED_KEY = 'kuko.agreed';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_STRENGTH_MESSAGE = '密码至少需包含大写字母、小写字母、数字、特殊符号中的 3 种';
const OAUTH_POLL_INTERVAL_MS = 1500;
const OAUTH_TIMEOUT_MS = 10 * 60 * 1000;
const OAUTH_MAX_CONSECUTIVE_ERRORS = 3;

function countPasswordCharacterClasses(password: string): number {
  return [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((pattern) => pattern.test(password)).length;
}

/** 密码类输入框右侧的眼睛按钮：睁眼=明文，闭眼（带斜杠）=已遮挡 */
function RevealButton({ shown, onToggle }: { shown: boolean; onToggle: () => void }) {
  return (
    <Button
      htmlType="button"
      className="login-reveal btn-semi"
      aria-label={shown ? '隐藏' : '显示'}
      title={shown ? '隐藏' : '显示'}
      onClick={onToggle}
      onMouseDown={(e) => e.preventDefault()}
    >
      {shown ? (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M2.4 12S6 5.6 12 5.6 21.6 12 21.6 12 18 18.4 12 18.4 2.4 12 2.4 12Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="12" r="3.1" fill="none" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M2.4 12S6 5.6 12 5.6 21.6 12 21.6 12 18 18.4 12 18.4 2.4 12 2.4 12Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M4.4 19.6 19.6 4.4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      )}
    </Button>
  );
}

/** 底部「其他登录方式」的三个入口（同回响登录页的占位样式，点提示开发中）。 */
const SOCIALS = [
  {
    id: 'wechat',
    provider: 'wx' as const,
    label: '微信登录',
    icon: (
      <svg className="login-social-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M9.2 4.4c-3.5 0-6.4 2.3-6.4 5.2 0 1.6.9 3.1 2.4 4.1l-.6 2 2.2-1.1c.8.2 1.6.3 2.4.3h.5a5 5 0 0 1-.2-1.4c0-3 2.9-5.3 6.5-5.3h.4c-.5-2.2-3.1-3.8-6.2-3.8Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <path
          d="M21.2 13.1c0-2.4-2.4-4.3-5.3-4.3s-5.3 1.9-5.3 4.3 2.4 4.3 5.3 4.3c.6 0 1.3-.1 1.9-.3l1.8.9-.5-1.6c1.3-.8 2.1-2 2.1-3.3Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    id: 'qq',
    provider: 'qq' as const,
    label: 'QQ 登录',
    icon: (
      <svg className="login-social-icon" viewBox="0 0 24 24" aria-hidden="true">
        <ellipse cx="12" cy="13.6" rx="5.1" ry="7.5" fill="currentColor" />
        <ellipse cx="12" cy="15.9" rx="3.05" ry="4" fill="#fff" />
        <circle cx="10.1" cy="9.6" r="1.5" fill="#fff" />
        <circle cx="13.9" cy="9.6" r="1.5" fill="#fff" />
        <circle cx="10.1" cy="9.8" r="0.6" fill="currentColor" />
        <circle cx="13.9" cy="9.8" r="0.6" fill="currentColor" />
        <path d="M11.1 12.1h1.8l-.9 1.5z" fill="#fff" />
        <ellipse cx="9.7" cy="21" rx="1.7" ry="0.85" fill="currentColor" />
        <ellipse cx="14.3" cy="21" rx="1.7" ry="0.85" fill="currentColor" />
      </svg>
    ),
  },
  {
    id: 'github',
    provider: 'github' as const,
    label: 'GitHub 登录',
    icon: (
      <svg className="login-social-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M12 .8a11.2 11.2 0 0 0-3.54 21.83c.56.1.77-.24.77-.54v-1.9c-3.12.68-3.78-1.5-3.78-1.5-.51-1.3-1.25-1.64-1.25-1.64-1.02-.7.08-.68.08-.68 1.13.08 1.72 1.16 1.72 1.16 1 1.72 2.63 1.22 3.27.94.1-.73.39-1.22.71-1.5-2.49-.29-5.1-1.25-5.1-5.55 0-1.23.43-2.23 1.15-3.02-.12-.29-.5-1.43.11-2.98 0 0 .94-.3 3.1 1.15a10.7 10.7 0 0 1 5.64 0c2.16-1.45 3.1-1.15 3.1-1.15.61 1.55.23 2.69.11 2.98.72.79 1.15 1.79 1.15 3.02 0 4.31-2.62 5.26-5.12 5.54.4.35.76 1.03.76 2.08v3.09c0 .3.2.65.78.54A11.2 11.2 0 0 0 12 .8Z"
          fill="currentColor"
        />
      </svg>
    ),
  },
];

export default function LoginPage({ onAuthenticated }: Props) {
  const [mode, setMode] = useState<Mode>('login');

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [remember, setRemember] = useState(false);
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginSuccess, setLoginSuccess] = useState(false);

  const [regEmail, setRegEmail] = useState('');
  const [regEmailCode, setRegEmailCode] = useState('');
  const [codeBusy, setCodeBusy] = useState(false);
  const [codeCooldown, setCodeCooldown] = useState(0);
  const [regPassword, setRegPassword] = useState('');
  const [regPassword2, setRegPassword2] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [registerBusy, setRegisterBusy] = useState(false);
  const [registerError, setRegisterError] = useState<string | null>(null);
  const [registerSuccess, setRegisterSuccess] = useState(false);

  const [agreed, setAgreedState] = useState(() => localStorage.getItem(AGREED_KEY) === '1');
  const [hiding, setHiding] = useState(false);
  const [vaptchaOpen, setVaptchaOpen] = useState(false);
  const [vaptchaPurpose, setVaptchaPurpose] = useState<VaptchaPurpose | null>(null);
  const [vaptchaEmail, setVaptchaEmail] = useState('');
  const [vaptchaSession, setVaptchaSession] = useState(0);
  const successTimerRef = useRef<number | null>(null);
  const signUpHandleRef = useRef<CloudBaseSignUpHandle | null>(null);
  const loginPendingRef = useRef<{ accessToken: string; remember: boolean; email: string } | null>(null);
  const loginStartedAtRef = useRef(0);
  const registerPendingRef = useRef<{ accessToken: string; email: string } | null>(null);
  const registerRunRef = useRef(0);
  const regTicketRef = useRef<{ email: string; ticket: string } | null>(null);
  const [oauthPending, setOAuthPending] = useState<OAuthProvider | null>(null);
  const oauthRunRef = useRef(0);
  const oauthTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (codeCooldown <= 0) return;
    const timer = window.setTimeout(() => setCodeCooldown((seconds) => seconds - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [codeCooldown]);

  useEffect(
    () => () => {
      if (successTimerRef.current !== null) window.clearTimeout(successTimerRef.current);
      if (oauthTimerRef.current !== null) window.clearTimeout(oauthTimerRef.current);
      oauthRunRef.current += 1;
      registerRunRef.current += 1;
    },
    [],
  );

  const setAgreed = (next: boolean) => {
    setAgreedState(next);
    localStorage.setItem(AGREED_KEY, next ? '1' : '0');
  };

  const stopOAuthPolling = () => {
    oauthRunRef.current += 1;
    if (oauthTimerRef.current !== null) {
      window.clearTimeout(oauthTimerRef.current);
      oauthTimerRef.current = null;
    }
    setOAuthPending(null);
  };

  const startOAuthLogin = async (provider: OAuthProvider) => {
    stopOAuthPolling();
    const runId = oauthRunRef.current;
    setLoginError(null);
    setLoginSuccess(false);
    setOAuthPending(provider);

    let started: Awaited<ReturnType<typeof startOAuth>>;
    try {
      started = await startOAuth(provider);
      await openUrl(started.authUrl);
    } catch (err) {
      if (runId !== oauthRunRef.current) return;
      setOAuthPending(null);
      const message = friendlyError(err);
      setLoginError(message);
      Toast.error({ content: message, duration: 3 });
      return;
    }

    const deadline = Math.min(
      started.expiresAt > 0 ? started.expiresAt * 1000 : Number.POSITIVE_INFINITY,
      Date.now() + OAUTH_TIMEOUT_MS,
    );
    let consecutiveErrors = 0;

    const fail = (message: string) => {
      if (runId !== oauthRunRef.current) return;
      setOAuthPending(null);
      setLoginError(message);
      Toast.error({ content: message, duration: 3 });
    };

    const schedule = (fn: () => Promise<void>, delay = OAUTH_POLL_INTERVAL_MS) => {
      oauthTimerRef.current = window.setTimeout(() => {
        oauthTimerRef.current = null;
        if (runId === oauthRunRef.current) void fn();
      }, delay);
    };

    const poll = async () => {
      if (Date.now() >= deadline) {
        fail('登录等待超时，请重新尝试');
        return;
      }
      try {
        const result = await pollOAuth(started.state);
        if (runId !== oauthRunRef.current) return;
        if (result.status === 'ready') {
          oauthRunRef.current += 1;
          setOAuthPending(null);
          setLoginSuccess(true);
          onAuthenticated({
            sessionToken: result.sessionToken,
            expiresAt: result.expiresAt,
            user: result.user,
          });
          return;
        }
        consecutiveErrors = 0;
        schedule(poll);
      } catch (err) {
        if (runId !== oauthRunRef.current) return;
        consecutiveErrors += 1;
        if (consecutiveErrors >= OAUTH_MAX_CONSECUTIVE_ERRORS) {
          fail(friendlyError(err));
          return;
        }
        schedule(poll);
      }
    };

    schedule(poll);
  };

  const switchMode = (next: Mode) => {
    stopOAuthPolling();
    signUpHandleRef.current = null;
    loginPendingRef.current = null;
    registerPendingRef.current = null;
    registerRunRef.current += 1;
    regTicketRef.current = null;
    setVaptchaOpen(false);
    setVaptchaPurpose(null);
    setLoginBusy(false);
    setRegisterBusy(false);
    setMode(next);
    setLoginError(null);
    setLoginSuccess(false);
    setRegisterError(null);
    setRegisterSuccess(false);
  };

  const canLogin =
    !!loginEmail.trim() && loginPassword.length > 0 && agreed && !loginBusy && !loginSuccess;
  const canRegister =
    !!regEmail.trim() &&
    !!regEmailCode.trim() &&
    regPassword.length > 0 &&
    regPassword2.length > 0 &&
    countPasswordCharacterClasses(regPassword) >= 3 &&
    agreed &&
    !registerBusy &&
    !registerSuccess;
  const canSendCode =
    EMAIL_RE.test(regEmail.trim()) &&
    !codeBusy &&
    codeCooldown === 0 &&
    !registerBusy &&
    !registerSuccess;

  const openVaptcha = (purpose: VaptchaPurpose, email: string) => {
    setVaptchaPurpose(purpose);
    setVaptchaEmail(email);
    setVaptchaSession((session) => session + 1);
    setVaptchaOpen(true);
  };

  const closeVaptcha = () => {
    setVaptchaOpen(false);
    setVaptchaPurpose(null);
  };

  /** 登录：先提交 VAPTCHA 票据换取会话；票据过期/无效时保留 accessToken 与记住我选项重试。 */
  const exchangeLoginTicket = async (ticket: string) => {
    const pending = loginPendingRef.current;
    if (!pending) return;
    try {
      const result = await cloudbaseLogin(pending.accessToken, pending.remember, ticket);
      // 等待期间用户已取消或切换模式：丢弃结果
      if (loginPendingRef.current !== pending) return;
      loginPendingRef.current = null;
      closeVaptcha();
      setLoginSuccess(true);
      // 从点击登录起算，整段至少 0.5 秒；网络慢时按真实耗时，不额外补偿
      const remaining = Math.max(0, 500 - (performance.now() - loginStartedAtRef.current));
      // 即使网络已超过 0.5 秒，也让「登录成功」提示至少露出 100ms
      await new Promise<void>((resolve) => window.setTimeout(resolve, Math.max(remaining, 100)));
      setLoginSuccess(false);
      setLoginBusy(false);
      onAuthenticated(result);
    } catch (err) {
      if (loginPendingRef.current !== pending) return;
      const message = friendlyError(err);
      if (isVaptchaTicketError(err)) {
        // 保留 accessToken 与记住我选项：重新弹出 VAPTCHA，新 ticket 到达后自动重试
        Toast.warning({ content: `${message}，请重新完成人机验证`, duration: 3 });
        setVaptchaSession((session) => session + 1);
        setVaptchaOpen(true);
      } else {
        loginPendingRef.current = null;
        closeVaptcha();
        setLoginError(message);
        Toast.error({ content: message, duration: 3 });
        setLoginBusy(false);
      }
    }
  };

  const submitLogin = async () => {
    if (!canLogin) return;
    setLoginError(null);
    setLoginBusy(true);
    loginStartedAtRef.current = performance.now();
    try {
      const email = loginEmail.trim();
      const accessToken = await signInWithCloudBase(email, loginPassword);
      loginPendingRef.current = { accessToken, remember, email };
      // 先进行人机验证，拿到 ticket 后才调用 cloudbaseLogin
      openVaptcha('login', email);
    } catch (err) {
      const message = friendlyError(err);
      setLoginError(message);
      Toast.error({ content: message, duration: 3 });
      setLoginBusy(false);
    }
  };

  const validateRegister = (): string | null => {
    if (regPassword.length < 8 || regPassword.length > 128) return '密码长度需为 8–128 位';
    if (countPasswordCharacterClasses(regPassword) < 3) return PASSWORD_STRENGTH_MESSAGE;
    if (regPassword !== regPassword2) return '两次输入的密码不一致';
    if (!EMAIL_RE.test(regEmail.trim())) return '请输入正确的邮箱地址';
    if (!/^\d{6}$/.test(regEmailCode.trim())) return '请输入 6 位邮箱验证码';
    return null;
  };

  const openSendCodeVerification = () => {
    if (!canSendCode) return;
    setRegisterError(null);
    openVaptcha('register-code', regEmail.trim());
  };

  /** 注册发验证码：VAPTCHA ticket 校验通过后才调用 CloudBase 发送邮箱验证码。 */
  const handleSendEmailCode = async (ticket: string) => {
    const email = regEmail.trim();
    closeVaptcha();
    if (!canSendCode) return;
    // 保存当前 email 对应的 ticket，提交注册时用于兑换会话
    regTicketRef.current = { email, ticket };
    setRegisterError(null);
    setCodeBusy(true);
    try {
      const handle = await signUpWithCloudBase(email, regPassword);
      signUpHandleRef.current = handle;
      registerPendingRef.current = null;
      Toast.success({ content: `验证码已发送至 ${email}`, duration: 3 });
      setCodeCooldown(60);
    } catch (err) {
      const message = friendlyError(err);
      setRegisterError(message);
      Toast.error({ content: message, duration: 3 });
    } finally {
      setCodeBusy(false);
    }
  };

  /** 注册提交：用 ticket 兑换 KUKO 会话；票据过期/无效时保留 accessToken 与注册上下文重试。 */
  const exchangeRegisterTicket = async (ticket: string) => {
    const pending = registerPendingRef.current;
    if (!pending) {
      setRegisterBusy(false);
      return;
    }
    const run = ++registerRunRef.current;
    try {
      await cloudbaseLogin(pending.accessToken, false, ticket);
      if (run !== registerRunRef.current || registerPendingRef.current !== pending) return;
      registerPendingRef.current = null;
      regTicketRef.current = null;
      signUpHandleRef.current = null;
      closeVaptcha();
      setRegisterBusy(false);
      setRegisterSuccess(true);
      successTimerRef.current = window.setTimeout(() => {
        successTimerRef.current = null;
        setRegisterSuccess(false);
        setLoginEmail(regEmail.trim());
        setLoginPassword('');
        setRegEmailCode('');
        setCodeCooldown(0);
        setMode('login');
      }, 1000);
    } catch (err) {
      if (run !== registerRunRef.current || registerPendingRef.current !== pending) return;
      const message = friendlyError(err);
      if (isVaptchaTicketError(err)) {
        // 旧 ticket 已不可用，保留 accessToken 与注册上下文，重新弹出 VAPTCHA 后自动重试
        regTicketRef.current = null;
        Toast.warning({ content: `${message}，请重新完成人机验证`, duration: 3 });
        setVaptchaSession((session) => session + 1);
        setVaptchaOpen(true);
      } else {
        closeVaptcha();
        setRegisterError(message);
        Toast.error({ content: message, duration: 3 });
        setRegisterBusy(false);
      }
    }
  };

  const submitRegister = async () => {
    if (!canRegister) return;
    const invalid = validateRegister();
    if (invalid) {
      setRegisterError(invalid);
      return;
    }
    setRegisterError(null);
    setRegisterBusy(true);
    const email = regEmail.trim();
    try {
      const handle = signUpHandleRef.current;
      if (!handle) {
        setRegisterError('请先点击「获取验证码」');
        setRegisterBusy(false);
        return;
      }
      const pending = registerPendingRef.current;
      let accessToken: string;
      if (pending && pending.email === email) {
        // 验证码已兑换过 CloudBase 会话：重试时不重复校验验证码
        accessToken = pending.accessToken;
      } else {
        accessToken = await handle.verifyOtp(regEmailCode.trim());
        registerPendingRef.current = { accessToken, email };
      }
      const stored = regTicketRef.current;
      if (stored && stored.email === email && stored.ticket) {
        await exchangeRegisterTicket(stored.ticket);
      } else {
        // 没有可用 ticket（被清理或 email 变更）：先完成人机验证再兑换
        openVaptcha('register-submit', email);
      }
    } catch (err) {
      const message = friendlyError(err);
      setRegisterError(message);
      Toast.error({ content: message, duration: 3 });
      setRegisterBusy(false);
    }
  };

  const handleVaptchaVerified = (ticket: string) => {
    if (vaptchaPurpose === 'login') {
      void exchangeLoginTicket(ticket);
    } else if (vaptchaPurpose === 'register-code') {
      void handleSendEmailCode(ticket);
    } else if (vaptchaPurpose === 'register-submit') {
      void exchangeRegisterTicket(ticket);
    }
  };

  const handleVaptchaCancel = () => {
    const purpose = vaptchaPurpose;
    closeVaptcha();
    if (purpose === 'login') {
      loginPendingRef.current = null;
      setLoginBusy(false);
      Toast.info({ content: '已取消人机验证，请重新点击登录', duration: 2 });
    } else if (purpose === 'register-code') {
      regTicketRef.current = null;
      Toast.info({ content: '已取消人机验证', duration: 2 });
    } else if (purpose === 'register-submit') {
      registerRunRef.current += 1;
      regTicketRef.current = null;
      setRegisterBusy(false);
      Toast.info({ content: '已取消人机验证，可重新点击注册', duration: 2 });
    }
  };

  const handleRegEmailChange = (value: string) => {
    setRegEmail(value);
    const email = value.trim();
    const storedEmail = regTicketRef.current?.email ?? registerPendingRef.current?.email;
    if (storedEmail && storedEmail !== email) {
      // 修改 email 时清理已存 ticket、验证句柄与待兑换会话
      regTicketRef.current = null;
      registerPendingRef.current = null;
      signUpHandleRef.current = null;
    }
  };

  const activeError = mode === 'login' ? loginError : registerError;

  return (
    <div className="login-shell">
      <div className="login-panel">
        <section className="login-form-side">
          <div className="login-form">
            <div className="login-mobile-brand">
              <img className="brand-mark" src="/icons/kuko-icon.png" alt="" aria-hidden="true" />
              <span className="brand-name">KUKO</span>
            </div>

            <Tabs
              className="login-tabs"
              type="button"
              activeKey={mode}
              onChange={(key) => switchMode(key as Mode)}
              tabList={[
                { itemKey: 'login', tab: '登录' },
                { itemKey: 'register', tab: '注册' },
              ]}
            />

            <h1 className="login-title">{mode === 'login' ? 'KUKO 登录' : '注册 KUKO 账号'}</h1>

            {loginSuccess && (
              <div className="login-success" role="status">
                登录成功，正在跳转主页面…
              </div>
            )}

            {registerSuccess && (
              <div className="login-success" role="status">
                注册成功，正在跳转登录界面…
              </div>
            )}

            {mode === 'login' ? (
              <>
                <div className="login-field">
                  <Input
                    id="login-email"
                    composition
                    size="large"
                    style={inputStyle}
                    prefix={<IconMail />}
                    placeholder="请输入邮箱"
                    value={loginEmail}
                    onChange={setLoginEmail}
                    onEnterPress={(e) => {
                      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                      void submitLogin();
                    }}
                    disabled={loginBusy}
                  />
                </div>
                <div className="login-field">
                  <Input
                    id="login-password"
                    composition
                    size="large"
                    style={inputStyle}
                    prefix={<IconLock />}
                    type={showLoginPassword ? 'text' : 'password'}
                    placeholder="请输入密码"
                    value={loginPassword}
                    onChange={setLoginPassword}
                    onEnterPress={(e) => {
                      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                      void submitLogin();
                    }}
                    onFocus={() => setHiding(true)}
                    onBlur={() => setHiding(false)}
                    disabled={loginBusy}
                    suffix={
                      <RevealButton
                        shown={showLoginPassword}
                        onToggle={() => setShowLoginPassword((v) => !v)}
                      />
                    }
                  />
                </div>

                <div className="login-extras">
                  <Checkbox
                    className="login-remember"
                    checked={remember}
                    onChange={(e) => setRemember(!!e.target.checked)}
                  >
                    保持登录
                  </Checkbox>
                </div>

                <Button
                  htmlType="button"
                  className="login-submit btn-semi"
                  disabled={!canLogin}
                  onClick={submitLogin}
                >
                  {loginBusy ? '正在登录…' : '登录'}
                </Button>
              </>
            ) : (
              <>
                <div className="login-field">
                  <Input
                    id="register-email"
                    composition
                    size="large"
                    style={inputStyle}
                    prefix={<IconMail />}
                    placeholder="请输入邮箱"
                    value={regEmail}
                    onChange={handleRegEmailChange}
                    onEnterPress={(e) => {
                      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                      void submitRegister();
                    }}
                    disabled={registerBusy}
                  />
                </div>
                <div className="login-field">
                  <div className="login-code-row">
                    <Input
                      id="register-email-code"
                      composition
                      size="large"
                      style={inputStyle}
                      prefix={<IconMail />}
                      placeholder="请输入邮箱验证码"
                      value={regEmailCode}
                      onChange={setRegEmailCode}
                      onEnterPress={(e) => {
                      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                      void submitRegister();
                    }}
                      disabled={registerBusy}
                    />
                    <Button
                      htmlType="button"
                      className="login-code-send btn-semi"
                      disabled={!canSendCode}
                      onClick={openSendCodeVerification}
                    >
                      {codeBusy ? '发送中…' : codeCooldown > 0 ? `${codeCooldown}s 后重发` : '获取验证码'}
                    </Button>
                  </div>
                </div>
                <div className="login-field">
                  <Input
                    id="register-password"
                    composition
                    size="large"
                    style={inputStyle}
                    prefix={<IconLock />}
                    type={showRegPassword ? 'text' : 'password'}
                    placeholder="请输入密码（8–128 位，至少含 3 种字符）"
                    value={regPassword}
                    onChange={setRegPassword}
                    onEnterPress={(e) => {
                      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                      void submitRegister();
                    }}
                    onFocus={() => setHiding(true)}
                    onBlur={() => setHiding(false)}
                    disabled={registerBusy}
                    suffix={
                      <RevealButton shown={showRegPassword} onToggle={() => setShowRegPassword((v) => !v)} />
                    }
                  />
                </div>
                {regPassword.length > 0 && countPasswordCharacterClasses(regPassword) < 3 && (
                  <div className="field-error" role="alert">
                    {PASSWORD_STRENGTH_MESSAGE}
                  </div>
                )}
                <div className="login-field">
                  <Input
                    id="register-password2"
                    composition
                    size="large"
                    style={inputStyle}
                    prefix={<IconLock />}
                    type={showRegPassword ? 'text' : 'password'}
                    placeholder="请再次输入密码"
                    value={regPassword2}
                    onChange={setRegPassword2}
                    onEnterPress={(e) => {
                      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                      void submitRegister();
                    }}
                    onFocus={() => setHiding(true)}
                    onBlur={() => setHiding(false)}
                    disabled={registerBusy}
                  />
                </div>

                <Button
                  htmlType="button"
                  className="login-submit btn-semi"
                  disabled={!canRegister}
                  onClick={submitRegister}
                >
                  {registerBusy ? '正在注册…' : '注册'}
                </Button>
              </>
            )}

            {activeError && (
              <div className="login-error" role="alert">
                <IconAlertCircle size="small" />
                <span>{activeError}</span>
              </div>
            )}

            <Checkbox
              className="login-agree"
              checked={agreed}
              onChange={(e) => setAgreed(!!e.target.checked)}
            >
              <span>
                我已阅读并同意 <b>用户服务协议</b> 和 <b>隐私政策</b>
              </span>
            </Checkbox>

            {mode === 'login' && (
              <>
                <div className="login-others">
                  <span className="login-others-line" />
                  <span className="login-others-text">其他登录方式</span>
                  <span className="login-others-line" />
                </div>
                <div className="login-socials">
                  {SOCIALS.map((social) => (
                    <Button
                      key={social.id}
                      htmlType="button"
                      className="login-social btn-semi"
                      disabled={oauthPending === social.provider}
                      onClick={() => {
                        void startOAuthLogin(social.provider);
                      }}
                    >
                      {social.icon}
                      {social.label}
                    </Button>
                  ))}
                </div>
                {oauthPending && (
                  <div className="login-oauth-status" role="status">
                    正在等待浏览器完成登录…
                  </div>
                )}
              </>
            )}
          </div>
        </section>

        <aside className="login-brand-side">
          <PeekGuard guard={hiding} />
          <div className="login-brand">
            <img className="brand-mark" src="/icons/kuko-icon.png" alt="" aria-hidden="true" />
            <div className="brand-text">
              <span className="brand-name">KUKO</span>
              <span className="brand-sub">Windows 客户端 · 开麦就聊</span>
            </div>
          </div>
        </aside>
      </div>
      <VaptchaVerification
        key={vaptchaSession}
        open={vaptchaOpen}
        email={vaptchaEmail}
        onCancel={handleVaptchaCancel}
        onVerified={handleVaptchaVerified}
      />
    </div>
  );
}

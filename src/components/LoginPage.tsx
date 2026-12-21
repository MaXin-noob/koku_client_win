import { useEffect, useRef, useState } from 'react';
import { Button, Checkbox, Input, Tabs, Toast } from '@douyinfe/semi-ui';
import { IconAlertCircle, IconLock, IconMail } from '@douyinfe/semi-icons';
import { openUrl } from '@tauri-apps/plugin-opener';
import PeekGuard from './PeekGuard';
import HumanVerification from './HumanVerification';
import {
  cloudbaseLogin,
  friendlyError,
  pollOAuth,
  startOAuth,
  type LoginResponse,
  type OAuthProvider,
} from '../api';
import { signInWithCloudBase, signUpWithCloudBase, type CloudBaseSignUpHandle } from '../cloudbaseAuth';

type Mode = 'login' | 'register';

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
  const [verifyOpen, setVerifyOpen] = useState(false);
  const successTimerRef = useRef<number | null>(null);
  const signUpHandleRef = useRef<CloudBaseSignUpHandle | null>(null);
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
    setMode(next);
    setLoginError(null);
    setLoginSuccess(false);
    setRegisterError(null);
    setRegisterSuccess(false);
    setVerifyOpen(false);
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
    regPassword.length >= 8 &&
    regPassword.length <= 128 &&
    countPasswordCharacterClasses(regPassword) >= 3 &&
    !codeBusy &&
    codeCooldown === 0 &&
    !registerBusy &&
    !registerSuccess;

  const submitLogin = async () => {
    if (!canLogin) return;
    setLoginError(null);
    setLoginBusy(true);
    const startedAt = performance.now();
    try {
      const email = loginEmail.trim();
      const accessToken = await signInWithCloudBase(email, loginPassword);
      const result = await cloudbaseLogin(accessToken, remember);
      setLoginSuccess(true);
      // 从点击登录起算，整段至少 0.5 秒；网络慢时按真实耗时，不额外补偿
      const remaining = Math.max(0, 500 - (performance.now() - startedAt));
      // 即使网络已超过 0.5 秒，也让「登录成功」提示至少露出 100ms
      await new Promise<void>((resolve) => window.setTimeout(resolve, Math.max(remaining, 100)));
      setLoginSuccess(false);
      onAuthenticated(result);
    } catch (err) {
      const message = friendlyError(err);
      setLoginError(message);
      Toast.error({ content: message, duration: 3 });
    } finally {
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

  const openHumanVerification = () => {
    if (!canSendCode) return;
    setVerifyOpen(true);
  };

  const handleSendEmailCode = async () => {
    setVerifyOpen(false);
    if (!canSendCode) return;
    setRegisterError(null);
    setCodeBusy(true);
    try {
      const handle = await signUpWithCloudBase(regEmail.trim(), regPassword);
      signUpHandleRef.current = handle;
      Toast.success({ content: `验证码已发送至 ${regEmail.trim()}`, duration: 3 });
      setCodeCooldown(60);
    } catch (err) {
      const message = friendlyError(err);
      setRegisterError(message);
      Toast.error({ content: message, duration: 3 });
    } finally {
      setCodeBusy(false);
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
    try {
      const handle = signUpHandleRef.current;
      if (!handle) {
        setRegisterError('请先点击「获取验证码」');
        return;
      }
      const accessToken = await handle.verifyOtp(regEmailCode.trim());
      await cloudbaseLogin(accessToken);
      signUpHandleRef.current = null;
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
      const message = friendlyError(err);
      setRegisterError(message);
      Toast.error({ content: message, duration: 3 });
    } finally {
      setRegisterBusy(false);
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
                  <Button
                    htmlType="button"
                    className="field-link login-otp-link btn-semi"
                    onClick={() => switchMode('register')}
                  >
                    还没有账号？去注册
                  </Button>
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
                    onChange={setRegEmail}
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
                      onClick={openHumanVerification}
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
      <HumanVerification
        open={verifyOpen}
        onCancel={() => setVerifyOpen(false)}
        onVerified={handleSendEmailCode}
      />
    </div>
  );
}

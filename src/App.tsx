import { Component, useEffect, useRef, useState, type ErrorInfo, type ReactNode } from 'react';
import LoginPage from './components/LoginPage';
import MainPage from './components/MainPage';
import {
  autoLogin,
  isTransientConnectionError,
  KukoApiError,
  UNAUTHORIZED_EVENT,
  type KukoUser,
  type LoginResponse,
} from './api';
import {
  clearSession,
  clearLegacyStorage,
  clearRememberToken,
  loadRememberToken,
  loadSession,
  saveRememberToken,
  saveSession,
} from './sessionStore';
import { checkForUpdates } from './updater';

class AppErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean; message: string }> {
  state = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown) {
    return { hasError: true, message: error instanceof Error ? error.message : String(error) };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('界面渲染出错：', error, info);
  }

  handleRetry = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="login-shell app-boot-screen" role="alert">
          <div className="login-panel app-boot-card">
            <div className="app-boot-brand">
              <img className="app-boot-logo" src="/icons/kuko-icon.png" alt="" aria-hidden="true" />
              <span className="app-boot-name">KUKO</span>
            </div>
            <p className="app-boot-title">界面出错了</p>
            <p className="app-boot-subtitle">{this.state.message || '请重试或刷新页面'}</p>
            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              <button type="button" onClick={this.handleRetry}>
                重试
              </button>
              <button type="button" onClick={() => window.location.reload()}>
                刷新页面
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function AppContent() {
  const [session, setSession] = useState<LoginResponse | null>(() => loadSession());
  const [booting, setBooting] = useState(() => loadSession() === null);
  const started = useRef(false);

  useEffect(() => {
    void checkForUpdates();
  }, []);

  useEffect(() => {
    const handleUnauthorized = () => {
      clearSession();
      setSession(null);
    };
    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    clearLegacyStorage();

    if (session) {
      setBooting(false);
      return;
    }

    const stored = loadRememberToken();
    if (!stored) {
      setBooting(false);
      return;
    }

    let retryTimer: number | null = null;
    const attempt = () => {
      autoLogin(stored.token)
        .then((next) => {
          saveSession(next);
          setSession(next);
          setBooting(false);
        })
        .catch((error) => {
          if (error instanceof KukoApiError && (error.status === 401 || error.status === 403)) {
            clearRememberToken();
            setBooting(false);
            return;
          }
          if (isTransientConnectionError(error)) {
            // 后端云托管冷启动期间连接会失败/超时：保持启动提示，稍后自动重试直到服务器就绪。
            retryTimer = window.setTimeout(attempt, 3000);
            return;
          }
          setBooting(false);
        });
    };
    attempt();
    return () => {
      if (retryTimer !== null) window.clearTimeout(retryTimer);
    };
  }, [session]);

  const handleAuthenticated = (next: LoginResponse) => {
    saveSession(next);
    saveRememberToken(next);
    setSession(next);
  };

  const handleUserChange = (nextUser: KukoUser) => {
    if (!session) return;
    const next = { ...session, user: nextUser };
    saveSession(next);
    setSession(next);
  };

  const handleLogout = () => {
    clearSession();
    setSession(null);
  };

  if (booting) {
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

  if (!session) return <LoginPage onAuthenticated={handleAuthenticated} />;

  return (
    <MainPage
      user={session.user}
      sessionToken={session.sessionToken}
      onUserChange={handleUserChange}
      onLogout={handleLogout}
    />
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <AppContent />
    </AppErrorBoundary>
  );
}

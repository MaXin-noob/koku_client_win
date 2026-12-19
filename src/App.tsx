import { useEffect, useRef, useState } from 'react';
import LoginPage from './components/LoginPage';
import MainPage from './components/MainPage';
import { autoLogin, KukoApiError, type KukoUser, type LoginResponse } from './api';
import {
  clearLegacyStorage,
  clearRememberToken,
  loadRememberToken,
  loadSession,
  saveRememberToken,
  saveSession,
} from './sessionStore';
import { checkForUpdates } from './updater';

export default function App() {
  const [session, setSession] = useState<LoginResponse | null>(() => loadSession());
  const [booting, setBooting] = useState(() => loadSession() === null);
  const started = useRef(false);

  useEffect(() => {
    void checkForUpdates();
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

    autoLogin(stored.token)
      .then((next) => {
        saveSession(next);
        setSession(next);
      })
      .catch((error) => {
        if (error instanceof KukoApiError && (error.status === 401 || error.status === 403)) {
          clearRememberToken();
        }
      })
      .finally(() => setBooting(false));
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

  if (booting) {
    return (
      <div className="login-shell">
        <div className="login-panel">
          <p className="login-hint">正在自动登录…</p>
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
    />
  );
}

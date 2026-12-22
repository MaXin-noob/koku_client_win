import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { SPEAKING_OVERLAY_EVENT, type SpeakingOverlayPayload } from './speakingOverlay';
import './speaking-overlay.css';

const EMPTY_PAYLOAD: SpeakingOverlayPayload = {
  visible: false,
  side: 'left',
  users: [],
  roomId: null,
};

function avatarInitial(name: string): string {
  return name.trim().slice(0, 1).toUpperCase() || '?';
}

/** 独立的说话头像浮窗页面（透明、无边框、置顶、不抢焦点）。 */
export default function SpeakingOverlay() {
  const [payload, setPayload] = useState<SpeakingOverlayPayload>(EMPTY_PAYLOAD);

  useEffect(() => {
    document.documentElement.dataset.side = payload.side;
  }, [payload.side]);

  useEffect(() => {
    void getCurrentWindow()
      .setIgnoreCursorEvents(true)
      .catch((error) => console.error('设置说话浮窗鼠标穿透失败：', error));
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void listen<SpeakingOverlayPayload>(SPEAKING_OVERLAY_EVENT, (event) => {
      const next = event.payload;
      if (!next || !Array.isArray(next.users)) return;
      setPayload(next);
    })
      .then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      })
      .catch((error) => console.error('监听说话浮窗事件失败：', error));
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  const users = payload.visible ? payload.users.slice(0, 5) : [];

  return (
    <div className={`so-root so-side-${payload.side}`} aria-hidden={!payload.visible}>
      {users.map((user) => (
        <div className="so-item" key={user.userId}>
          <div className="so-avatar-wrap">
            {user.avatar ? (
              <img className="so-avatar" src={user.avatar} alt={user.username} draggable={false} />
            ) : (
              <span className="so-avatar so-avatar-fallback">{avatarInitial(user.username)}</span>
            )}
          </div>
          <span className="so-name" title={user.username}>
            {user.username}
          </span>
        </div>
      ))}
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <SpeakingOverlay />
  </React.StrictMode>,
);

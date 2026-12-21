import { emit } from '@tauri-apps/api/event';
import {
  currentMonitor,
  getCurrentWindow,
  PhysicalPosition,
  Window as TauriWindow,
} from '@tauri-apps/api/window';
import type { SpeakingOverlaySide } from './voiceSettings';

export const SPEAKING_OVERLAY_EVENT = 'kuko:speaking-overlay';
export const SPEAKING_OVERLAY_LABEL = 'speaking-overlay';

export interface SpeakingOverlayUser {
  userId: string;
  username: string;
  avatar: string;
}

export interface SpeakingOverlayPayload {
  visible: boolean;
  side: SpeakingOverlaySide;
  users: SpeakingOverlayUser[];
  roomId: string | null;
}

export async function getSpeakingOverlayWindow(): Promise<TauriWindow | null> {
  try {
    return await TauriWindow.getByLabel(SPEAKING_OVERLAY_LABEL);
  } catch {
    return null;
  }
}

/** 初始化浮窗：不抢焦点、不接收鼠标事件。 */
export async function initSpeakingOverlay(): Promise<void> {
  const overlay = await getSpeakingOverlayWindow();
  if (!overlay) return;
  try {
    await overlay.setFocusable(false);
    await overlay.setIgnoreCursorEvents(true);
  } catch (error) {
    console.error('初始化说话浮窗失败：', error);
  }
}

interface OverlayPoint {
  x: number;
  y: number;
}

interface OverlaySize {
  width: number;
  height: number;
}

interface OverlayArea {
  position: OverlayPoint;
  size: OverlaySize;
}

/** 选一个 workArea 内贴屏幕边缘的浮窗位置：窗口距边缘 10px（.so-root 左侧 20px 光晕留白后，可见圆环约 30px）。 */
export function pickSpeakingOverlayPosition(
  workArea: OverlayArea,
  overlaySize: OverlaySize,
  _mainPosition: OverlayPoint,
  _mainSize: OverlaySize,
  side: SpeakingOverlaySide,
): OverlayPoint {
  const areaX = workArea.position.x;
  const areaY = workArea.position.y;
  const areaWidth = workArea.size.width;
  const areaHeight = workArea.size.height;
  const overlayWidth = overlaySize.width;
  const overlayHeight = overlaySize.height;
  const centerY = areaY + Math.round((areaHeight - overlayHeight) / 2);
  const edgeX = side === 'right'
    ? areaX + areaWidth - overlayWidth - 10
    : areaX + 10;
  return { x: edgeX, y: centerY };
}

/**
 * 主窗口把当前说话人快照广播给浮窗，并负责浮窗显示、隐藏及屏幕定位。
 * 浮窗只负责展示，不参与任何业务逻辑。
 */
export async function pushSpeakingOverlay(payload: SpeakingOverlayPayload): Promise<void> {
  try {
    await emit(SPEAKING_OVERLAY_EVENT, payload);
    const overlay = await getSpeakingOverlayWindow();
    if (!overlay) return;

    await overlay.setFocusable(false);
    await overlay.setIgnoreCursorEvents(true);

    if (!payload.visible) {
      await overlay.hide();
      return;
    }

    const monitor = await currentMonitor();
    if (monitor) {
      const size = await overlay.outerSize();
      const area = monitor.workArea;
      const mainWindow = getCurrentWindow();
      const [mainPosition, mainSize] = await Promise.all([
        mainWindow.outerPosition(),
        mainWindow.outerSize(),
      ]);
      const position = pickSpeakingOverlayPosition(
        area,
        size,
        mainPosition,
        mainSize,
        payload.side,
      );
      await overlay.setPosition(new PhysicalPosition(position.x, position.y));
    }

    await overlay.show();
  } catch (error) {
    console.error('更新说话浮窗失败：', error);
  }
}

export async function hideSpeakingOverlay(): Promise<void> {
  try {
    const overlay = await getSpeakingOverlayWindow();
    if (overlay) await overlay.hide();
  } catch {
    // 浮窗不可用时忽略
  }
}

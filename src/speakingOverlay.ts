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

function overlapArea(
  x: number,
  y: number,
  width: number,
  height: number,
  mainX: number,
  mainY: number,
  mainWidth: number,
  mainHeight: number,
): number {
  const left = Math.max(x, mainX);
  const right = Math.min(x + width, mainX + mainWidth);
  const top = Math.max(y, mainY);
  const bottom = Math.min(y + height, mainY + mainHeight);
  if (right <= left || bottom <= top) return 0;
  return (right - left) * (bottom - top);
}

/** 选一个 workArea 内且不与主窗口重叠的浮窗位置。 */
export function pickSpeakingOverlayPosition(
  workArea: OverlayArea,
  overlaySize: OverlaySize,
  mainPosition: OverlayPoint,
  mainSize: OverlaySize,
  side: SpeakingOverlaySide,
): OverlayPoint {
  const areaX = workArea.position.x;
  const areaY = workArea.position.y;
  const areaWidth = workArea.size.width;
  const areaHeight = workArea.size.height;
  const overlayWidth = overlaySize.width;
  const overlayHeight = overlaySize.height;
  const centerY = areaY + Math.round((areaHeight - overlayHeight) / 2);

  const leftEdgeX = areaX + 16;
  const rightEdgeX = areaX + areaWidth - overlayWidth - 16;
  const preferredX = side === 'right' ? rightEdgeX : leftEdgeX;
  const oppositeX = side === 'right' ? leftEdgeX : rightEdgeX;
  const mainLeftX = mainPosition.x - overlayWidth - 8;
  const mainRightX = mainPosition.x + mainSize.width + 8;
  const topY = areaY + 16;
  const bottomY = areaY + areaHeight - overlayHeight - 16;

  const candidates: OverlayPoint[] = [
    { x: preferredX, y: centerY },
    { x: oppositeX, y: centerY },
    { x: mainLeftX, y: centerY },
    { x: mainRightX, y: centerY },
    { x: preferredX, y: topY },
    { x: preferredX, y: bottomY },
    { x: leftEdgeX, y: topY },
    { x: rightEdgeX, y: topY },
    { x: leftEdgeX, y: bottomY },
    { x: rightEdgeX, y: bottomY },
  ];

  let fallback: OverlayPoint = { x: preferredX, y: centerY };
  let minOverlap = Number.POSITIVE_INFINITY;
  for (const candidate of candidates) {
    const inside =
      candidate.x >= areaX &&
      candidate.y >= areaY &&
      candidate.x + overlayWidth <= areaX + areaWidth &&
      candidate.y + overlayHeight <= areaY + areaHeight;
    if (!inside) continue;
    const overlap = overlapArea(
      candidate.x,
      candidate.y,
      overlayWidth,
      overlayHeight,
      mainPosition.x,
      mainPosition.y,
      mainSize.width,
      mainSize.height,
    );
    if (overlap === 0) return candidate;
    if (overlap < minOverlap) {
      minOverlap = overlap;
      fallback = candidate;
    }
  }
  return fallback;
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

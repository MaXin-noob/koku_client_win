import { check } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';
import { Modal, Toast } from '@douyinfe/semi-ui';

let autoCheckStarted = false;

function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export async function checkForUpdates(): Promise<void> {
  if (autoCheckStarted) return;
  autoCheckStarted = true;
  if (!isTauriRuntime()) return;

  try {
    const update = await check();
    if (!update) return;

    const notes = update.body?.trim();
    Modal.confirm({
      title: '发现新版本',
      content: `发现新版本 v${update.version}，是否现在更新？\n\n更新公告：\n${notes || '暂无更新公告'}`,
      okText: '更新',
      cancelText: '暂不更新',
      onOk: async () => {
        try {
          await update.downloadAndInstall();
          Toast.success('更新已安装，正在重启应用…');
          await relaunch();
        } catch (error) {
          console.warn('[updater] 检查或安装更新失败:', error);
        }
      },
    });
  } catch (error) {
    console.warn('[updater] 检查或安装更新失败:', error);
  }
}

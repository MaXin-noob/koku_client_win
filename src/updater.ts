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
    const mandatory = update.rawJson?.mandatory === true;

    const installUpdate = async () => {
      try {
        await update.downloadAndInstall();
        Toast.success('更新已安装，正在重启应用…');
        await relaunch();
      } catch (error) {
        console.warn('[updater] 检查或安装更新失败:', error);
        if (mandatory) {
          Toast.error('更新失败，请重试');
          throw error;
        }
      }
    };

    if (mandatory) {
      Modal.confirm({
        title: '发现必须更新',
        content: `此版本为必须更新，请立即更新后继续使用。\n\n发现新版本 v${update.version}\n\n更新公告：\n${notes || '暂无更新公告'}`,
        okText: '立即更新',
        hasCancel: false,
        closable: false,
        maskClosable: false,
        closeOnEsc: false,
        onOk: installUpdate,
      });
      return;
    }

    Modal.confirm({
      title: '发现新版本',
      content: `发现新版本 v${update.version}，是否现在更新？\n\n更新公告：\n${notes || '暂无更新公告'}`,
      okText: '更新',
      cancelText: '暂不更新',
      onOk: installUpdate,
    });
  } catch (error) {
    console.warn('[updater] 检查或安装更新失败:', error);
  }
}

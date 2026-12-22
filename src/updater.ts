import { check } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';
import { Modal, Toast } from '@douyinfe/semi-ui';

let autoCheckStarted = false;
let updateCheckInFlight = false;

function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

async function performUpdateCheck(manual: boolean): Promise<void> {
  if (!isTauriRuntime()) {
    if (manual) Toast.info('当前环境不支持检查更新');
    return;
  }

  try {
    const update = await check();
    if (!update) {
      if (manual) Toast.info('当前已是最新版本');
      return;
    }

    const notes = update.body?.trim();
    const mandatory = update.rawJson?.mandatory === true;

    const installUpdate = async () => {
      try {
        await update.downloadAndInstall();
        Toast.success('更新已安装，正在重启应用…');
        await relaunch();
      } catch (error) {
        console.warn('[updater] 检查或安装更新失败:', error);
        Toast.error('更新失败，请重试');
        // 抛出后 Semi 的 ConfirmModal 保持打开，可再次点击「立即更新」重试
        throw error;
      }
    };

    if (mandatory) {
      await new Promise<void>((resolve) => {
        Modal.confirm({
          title: '发现必须更新',
          content: `此版本为必须更新，请立即更新后继续使用。\n\n发现新版本 v${update.version}\n\n更新公告：\n${notes || '暂无更新公告'}\n\n若更新失败，可再次点击「立即更新」重试。`,
          okText: '立即更新',
          hasCancel: false,
          closable: false,
          maskClosable: false,
          closeOnEsc: false,
          onOk: installUpdate,
          afterClose: resolve,
        });
      });
      return;
    }

    await new Promise<void>((resolve) => {
      Modal.confirm({
        title: '发现新版本',
        content: `发现新版本 v${update.version}，是否现在更新？\n\n更新公告：\n${notes || '暂无更新公告'}`,
        okText: '更新',
        cancelText: '暂不更新',
        onOk: installUpdate,
        afterClose: resolve,
      });
    });
  } catch (error) {
    console.warn('[updater] 检查或安装更新失败:', error);
    if (manual) Toast.error('检查更新失败，请稍后重试');
  }
}

export async function checkForUpdates(): Promise<void> {
  if (autoCheckStarted || updateCheckInFlight) return;
  autoCheckStarted = true;
  updateCheckInFlight = true;
  try {
    await performUpdateCheck(false);
  } finally {
    updateCheckInFlight = false;
  }
}

export async function checkForUpdatesManually(): Promise<void> {
  if (updateCheckInFlight) return;
  updateCheckInFlight = true;
  try {
    await performUpdateCheck(true);
  } finally {
    updateCheckInFlight = false;
  }
}

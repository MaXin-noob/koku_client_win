import { check } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';
import { Modal, Toast } from '@douyinfe/semi-ui';

let autoCheckStarted = false;
const UPDATE_TOAST_ID = 'kuko-updater-progress';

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
      content: `发现新版本 v${update.version}，是否现在更新？${notes ? `\n${notes.slice(0, 200)}` : ''}`,
      okText: '更新',
      cancelText: '暂不更新',
      onOk: async () => {
        try {
          Toast.info({
            id: UPDATE_TOAST_ID,
            content: `正在下载新版本 v${update.version}… 0%`,
            duration: 0,
          });
          let downloaded = 0;
          let total = 0;
          let lastPercent = -1;

          await update.downloadAndInstall((event) => {
            if (event.event === 'Started') {
              total = event.data.contentLength ?? 0;
            } else if (event.event === 'Progress') {
              downloaded += event.data.chunkLength;
              if (total > 0) {
                const percent = Math.min(100, Math.round((downloaded / total) * 100));
                if (percent !== lastPercent) {
                  lastPercent = percent;
                  Toast.info({
                    id: UPDATE_TOAST_ID,
                    content: `正在下载新版本 v${update.version}… ${percent}%`,
                    duration: 0,
                  });
                }
              }
            } else if (event.event === 'Finished') {
              Toast.info({ id: UPDATE_TOAST_ID, content: '更新包下载完成，正在安装…', duration: 0 });
            }
          });

          Toast.success({ id: UPDATE_TOAST_ID, content: '更新已安装，正在重启应用…' });
          await relaunch();
        } catch (error) {
          Toast.close(UPDATE_TOAST_ID);
          console.warn('[updater] 检查或安装更新失败:', error);
        }
      },
    });
  } catch (error) {
    console.warn('[updater] 检查或安装更新失败:', error);
  }
}

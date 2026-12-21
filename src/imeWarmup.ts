/**
 * Tauri v2 + WebView2 的 Windows IME/TSF 已知 bug（tauri-apps/tauri#15436）：
 * 已含文字的输入框首次聚焦时，TSF 初始化与文本/选区同步相撞，中文输入法会卡住
 * （空输入框不受影响）。这里用社区验证过的 workaround：放一个 1×1、opacity 0.01
 * 的空白 textarea，在用户首次交互之前 focus()+blur() 一次来预热 TSF。
 */
const WARMUP_CLASS = 'kuko-ime-warmup';

let installed = false;

export function installImeWarmup(): void {
  if (installed || typeof document === 'undefined' || !document.body) return;
  installed = true;

  const warmup = document.createElement('textarea');
  warmup.className = WARMUP_CLASS;
  warmup.tabIndex = -1;
  warmup.setAttribute('aria-hidden', 'true');
  warmup.setAttribute('autocomplete', 'off');
  warmup.setAttribute('autocorrect', 'off');
  warmup.setAttribute('autocapitalize', 'off');
  warmup.setAttribute('spellcheck', 'false');
  document.body.appendChild(warmup);

  const warm = () => {
    warmup.focus({ preventScroll: true });
    warmup.blur();
  };

  // 页面渲染后先来一轮（不等用户点击）。
  requestAnimationFrame(() => requestAnimationFrame(warm));

  // 首次指针/键盘交互时，在浏览器默认聚焦目标之前再预热一次。
  const onFirstInteraction = () => {
    warm();
    document.removeEventListener('pointerdown', onFirstInteraction, true);
    document.removeEventListener('keydown', onFirstInteraction, true);
  };
  document.addEventListener('pointerdown', onFirstInteraction, true);
  document.addEventListener('keydown', onFirstInteraction, true);
}

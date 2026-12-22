/**
 * VAPTCHA V4 前端封装：动态加载 SDK、初始化验证实例、执行验证与清理。
 * 只使用客户端单元 VID（公开标识）；任何密钥都不能出现在前端。
 */

export const VAPTCHA_VID = ((import.meta.env.VITE_VAPTCHA_VID as string | undefined) ?? '').trim();

export function isVaptchaConfigured(): boolean {
  return VAPTCHA_VID.length > 0;
}

const SCRIPT_URL = 'https://c4.vaptcha.com/src/v4.js';
const SCRIPT_ID = 'kuko-vaptcha-sdk-v4';
const SCRIPT_TIMEOUT_MS = 15_000;

export interface VaptchaChallenge {
  token: string;
  knock: string;
  dfu: string;
  ip: string;
}

interface VaptchaInstance {
  validate(): Promise<Partial<VaptchaChallenge> | null | undefined>;
  reset?: () => void | Promise<unknown>;
  destroy?: () => void | Promise<unknown>;
}

type VaptchaInit = (options: { vid: string; container: string; lang: string }) => Promise<VaptchaInstance>;

declare global {
  interface Window {
    vaptcha?: VaptchaInit;
  }
}

export type VaptchaErrorCode =
  | 'VAPTCHA_NOT_CONFIGURED'
  | 'VAPTCHA_LOAD_FAILED'
  | 'VAPTCHA_INIT_FAILED'
  | 'VAPTCHA_CANCELLED'
  | 'VAPTCHA_FAILED';

export class VaptchaError extends Error {
  code: VaptchaErrorCode;

  constructor(code: VaptchaErrorCode, message: string) {
    super(message);
    this.name = 'VaptchaError';
    this.code = code;
  }
}

let scriptLoadPromise: Promise<void> | null = null;

function removeScriptElement() {
  document.getElementById(SCRIPT_ID)?.remove();
}

/** 动态加载 VAPTCHA V4 SDK：只加载一次，失败后可重试。 */
export function loadVaptchaScript(): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new VaptchaError('VAPTCHA_LOAD_FAILED', '人机验证组件加载失败，请检查网络后重试'));
  }
  if (typeof window.vaptcha === 'function') return Promise.resolve();
  if (scriptLoadPromise) return scriptLoadPromise;

  scriptLoadPromise = new Promise<void>((resolve, reject) => {
    // 清理上次遗留的脚本节点，避免重复挂载/残留状态影响加载
    const existing = document.getElementById(SCRIPT_ID);
    if (existing) existing.remove();

    const script = document.createElement('script');
    script.id = SCRIPT_ID;
    script.src = SCRIPT_URL;
    script.async = true;

    let settled = false;
    const cleanup = () => {
      window.clearTimeout(timer);
      script.removeEventListener('load', onLoad);
      script.removeEventListener('error', onError);
    };
    const fail = () => {
      if (settled) return;
      settled = true;
      cleanup();
      removeScriptElement();
      scriptLoadPromise = null;
      reject(new VaptchaError('VAPTCHA_LOAD_FAILED', '人机验证组件加载失败，请检查网络后重试'));
    };
    const onLoad = () => {
      if (settled) return;
      if (typeof window.vaptcha !== 'function') {
        fail();
        return;
      }
      settled = true;
      cleanup();
      resolve();
    };
    const onError = () => fail();
    // WebView2 / 弱网下脚本可能长时间无响应，超时后按加载失败处理，允许重试
    const timer = window.setTimeout(fail, SCRIPT_TIMEOUT_MS);

    script.addEventListener('load', onLoad);
    script.addEventListener('error', onError);
    document.head.appendChild(script);
  });
  // 失败时 loadVaptchaScript 内部已重置 scriptLoadPromise，这里兜底防止未捕获拒绝影响后续调用
  scriptLoadPromise.catch(() => undefined);
  return scriptLoadPromise;
}

function readField(value: unknown): string {
  return typeof value === 'string' ? value : value == null ? '' : String(value);
}

function normalizeValidateError(error: unknown): VaptchaError {
  if (error instanceof VaptchaError) return error;
  return new VaptchaError('VAPTCHA_CANCELLED', '人机验证未完成或已取消，请重试');
}

async function safeDestroy(instance: VaptchaInstance | null) {
  if (!instance) return;
  try {
    if (typeof instance.destroy === 'function') {
      await instance.destroy();
      return;
    }
    if (typeof instance.reset === 'function') await instance.reset();
  } catch {
    // 清理失败不影响业务错误提示
  }
}

/** 单个弹窗实例的 VAPTCHA 控制器（初始化/验证/重置/销毁）。 */
export class VaptchaController {
  private readonly containerSelector: string;
  private instance: VaptchaInstance | null = null;
  private initPromise: Promise<void> | null = null;
  private disposed = false;

  constructor(containerSelector = '#vaptcha-container') {
    this.containerSelector = containerSelector;
  }

  /** 初始化 SDK（重复调用复用同一实例；关闭后不可再初始化）。 */
  init(): Promise<void> {
    if (!isVaptchaConfigured()) {
      return Promise.reject(new VaptchaError('VAPTCHA_NOT_CONFIGURED', '人机验证未配置，暂时无法继续'));
    }
    if (this.disposed) {
      return Promise.reject(new VaptchaError('VAPTCHA_FAILED', '人机验证已关闭，请重试'));
    }
    if (this.instance) return Promise.resolve();
    if (this.initPromise) return this.initPromise;
    this.initPromise = this.doInit().finally(() => {
      this.initPromise = null;
    });
    return this.initPromise;
  }

  private async doInit(): Promise<void> {
    await loadVaptchaScript();
    if (this.disposed) {
      throw new VaptchaError('VAPTCHA_FAILED', '人机验证已关闭，请重试');
    }
    if (typeof window.vaptcha !== 'function') {
      throw new VaptchaError('VAPTCHA_LOAD_FAILED', '人机验证组件加载失败，请检查网络后重试');
    }
    if (!document.querySelector(this.containerSelector)) {
      throw new VaptchaError('VAPTCHA_INIT_FAILED', '人机验证组件未就绪，请重试');
    }
    let instance: VaptchaInstance;
    try {
      instance = await window.vaptcha({
        vid: VAPTCHA_VID,
        container: this.containerSelector,
        lang: 'zh-CN',
      });
    } catch {
      throw new VaptchaError('VAPTCHA_INIT_FAILED', '人机验证初始化失败，请重试');
    }
    if (this.disposed) {
      await safeDestroy(instance);
      throw new VaptchaError('VAPTCHA_FAILED', '人机验证已关闭，请重试');
    }
    if (!instance || typeof instance.validate !== 'function') {
      await safeDestroy(instance ?? null);
      throw new VaptchaError('VAPTCHA_INIT_FAILED', '人机验证初始化失败，请重试');
    }
    this.instance = instance;
  }

  /** 发起一次人机验证；用户取消或 SDK 拒绝时抛出错误。 */
  async validate(): Promise<VaptchaChallenge> {
    await this.init();
    if (this.disposed || !this.instance) {
      throw new VaptchaError('VAPTCHA_FAILED', '人机验证已关闭，请重试');
    }
    let result: Partial<VaptchaChallenge> | null | undefined;
    // VAPTCHA V4 SDK 默认用 window.open 开新窗口（popup）；Tauri WebView2 里会打不开/像跳转。
    // 临时让 window.open 返回 null，SDK 会自动改走自带的页面内 iframe 浮层（#vaptcha_iframe_overlay）。
    // 只在本次 instance.validate() 期间生效，finally 必须恢复原值。
    const originalWindowOpen = window.open;
    window.open = (() => null) as typeof window.open;
    try {
      result = await this.instance.validate();
    } catch (error) {
      throw normalizeValidateError(error);
    } finally {
      window.open = originalWindowOpen;
    }
    if (this.disposed) {
      throw new VaptchaError('VAPTCHA_FAILED', '人机验证已关闭，请重试');
    }
    const token = readField(result?.token);
    if (!token) {
      throw new VaptchaError('VAPTCHA_CANCELLED', '已取消人机验证，请重新开始验证');
    }
    return {
      token,
      knock: readField(result?.knock),
      dfu: readField(result?.dfu),
      ip: readField(result?.ip),
    };
  }

  /** 重置本次挑战（失败/取消后重试前调用）。 */
  async reset(): Promise<void> {
    if (this.disposed || !this.instance?.reset) return;
    try {
      await this.instance.reset();
    } catch {
      // 忽略重置失败
    }
  }

  /** 关闭弹窗时销毁实例，避免重复挂载残留。 */
  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    const instance = this.instance;
    this.instance = null;
    await safeDestroy(instance);
    // 兜底清理 SDK 自带的页面内 iframe 浮层（用户取消后可能残留，避免重试时叠加）
    document.getElementById('vaptcha_iframe_overlay')?.remove();
    document.getElementById('vaptcha_iframe')?.remove();
  }
}

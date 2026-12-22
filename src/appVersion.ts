import pkg from '../package.json';

/** 应用版本号，来源于 package.json（纯浏览器/非 Tauri 环境作为回退展示） */
export const APP_VERSION: string = pkg.version;

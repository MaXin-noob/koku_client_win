# KUKO Windows 客户端 — 技术实现路径调研

> 调研日期：2026-12-18 ｜ 范围：只做技术路径调研，不写业务代码。

## 0. 结论先行

**推荐首选：Tauri 2 + 火山 Web SDK（`@volcengine/rtc` 4.69.x）。**
可以直接复用 huixiang-web 的 React/TS 页面和 `volcrtc.ts` 封装，安装包小；架构图里也已经把调用方写成「客户端（Tauri）」。前提是先做一个 1–2 天 POC 验证 WebView2 的麦克风权限与 WebRTC 音频。

**备选（最稳）：Electron + 火山 Electron SDK（`@volcengine/vertc-electron-sdk` 3.60.1）。**
官方原生 Electron SDK，桌面音频能力最全，不走 WebView2；代价是包体 100MB+、依赖较老、需要处理 native addon 打包。

**不建议**：原生 C++/Qt（成本最高）；Flutter / .NET（官方没有 Windows SDK）。
**待确认**：是否需要视频 / 屏幕共享 —— 如果要屏幕共享，WebView2 有已知缺陷，倾向直接走 Electron。

---

## 1. 客户端要对接什么（从 kuko_server 倒推）

`kuko_server` 是唯一的业务后端：Go + CloudBase PostgreSQL，Base URL `https://kuko.xinmouren.cn`，接口前缀 `/api`，JSON，时间均为 Unix 秒。

主链路：

1. `POST /api/auth/register` → `POST /api/auth/login` 拿 `sessionToken`，之后所有请求带 `Authorization: Bearer <sessionToken>`。
2. `GET /api/rooms`（`?mine=1` 过滤）→ `GET /api/rooms/{roomId}` → `POST /api/rooms/{roomId}/join`。
3. `POST /api/rooms/{roomId}/rtc-token` 领 RTC AccessToken。
4. 把 `appId + roomId + userId + token` 交给火山 RTC SDK 的 `joinRoom`。

`rtc-token` 响应字段：`appId, roomId, userId, token, issuedAt, expireAt, ttlSeconds, capabilities`；
`capabilities = { canSubscribe, canPublish, canPublishVideo }`。要点：

- 需要房间成员 + `voice.listen` 权限，否则 403 `VOICE_NOT_ALLOWED`；`ttlSeconds` 可传 `[60, 86400]`，默认 3600。
- `userId` 是 `u_<数字id>`（不是业务数字 id）——joinRoom 必须用响应里的这个值。
- 权限位：`voice.listen` → 订阅；`voice.speak` → 可发音频；`voice.video`（且已有 `voice.speak`）→ 可发视频。
- `AppKey` 永不下发；客户端只拿 token。token 到期需重新 `rtc-token`。
- 管理类能力（mute/unmute/kick/ban/online/roles/audit）都是普通 HTTP 接口，客户端不用去直连火山 OpenAPI。
- 现有 CORS 默认只允许 `http://localhost:5173,http://127.0.0.1:5173`（`KUKO_SERVER_CORS_ORIGINS`）——桌面客户端的 origin 不在其中，需改服务端配 CORS，或用 Tauri/Electron 侧（Rust 主进程 / Node）发请求绕开浏览器 CORS。

## 2. 火山 RTC SDK 的 Windows 可用形态（官方，2026-12 时点）

| SDK | 版本 | 形态 | 是否支持 Windows |
|---|---:|---|---|
| `@volcengine/vertc-electron-sdk` | 3.60.1 | 官方 Electron 原生 SDK | ✅ x64 / x86（Win32）prebuilt addon |
| `@volcengine/rtc`（Web SDK） | 4.69.x（huixiang-web 用 ^4.69.6） | 浏览器 Web SDK | ✅ Chrome 70+/Edge 83+ 等 Chromium 内核 |
| 火山 RTC Windows SDK | 3.60.108.2700 | C++ 原生库（Qt 5.15 + VS 2017+ 官方示例） | ✅ 原生 |
| `volc_engine_rtc`（Flutter） | 3.60.11 | Flutter 插件 | ❌ pub.dev 平台仅 Android / iOS |
| .NET / WPF / WinUI | — | 无官方包 | ❌ 未见官方 SDK |

### 2.1 Electron 原生 SDK 的关键细节（已实测 npm 包）

- npm 包 `@volcengine/vertc-electron-sdk@3.60.1`，`main: ./js/index.js`，unpackedSize 1.99MB。
- `npm install` 的 `just install` 默认 `prebuilt=true` → `scripts/preDownload.js` 从 CDN 下 `vertc-electron-addon.zip` 到 `./build`；其中 `PrebuiltElectronVersion = ["11.3.0"]`，**预编译只认 Electron 11.3.0**。
  但它是 `node-addon-api@3.0.1` 的 N-API 模块（ABI 稳定），社区 repro 里 Electron 28/33/39 能加载（`LengJunT/vertc-electron-screen-share-repro`，其读me：Electron 13.6.9 正常，28/33/39 屏幕共享有黑屏问题，macOS 为主）。**新 Electron 是否可用要自己验证**，`prebuilt=false` 可走 node-gyp 重编。
- 用法：渲染进程 `const { RTCEngine } = require('@volcengine/vertc-electron-sdk')`，需要 `nodeIntegration:true, contextIsolation:false`（官方文档要求）；`new RTCEngine()` → `createRTCEngine({ app_id })` → `startAudioCapture()` → `createRTCRoom(roomId)` → `rtcRoom.joinRoom(token, { uid: userId }, true, roomConfig)`。
- 打包要处理：`asarUnpack: "@volcengine/vertc-electron-sdk"`、`native-ext-loader` 的 `.node` rule、`copySdkAddon` 脚本、electron-builder。
- 包依赖偏老（node-gyp 9.3.1 等），有漏洞告警。

### 2.2 Web SDK 的关键细节

- huixiang-web 已有 `client/src/volcrtc.ts`（225 行薄封装，`VolcSession`，`attachContainer`，import `VERTC, { MediaType, StreamIndex, VideoRenderMode, RoomProfileType, type IRTCEngine } from '@volcengine/rtc'`）——走 Web SDK 这条路可以直接搬。
- Web SDK 的浏览器兼容页有大量已知限制（音频路由、设备枚举要先 `enableDevices` 拿权限、`setAudioPlaybackDevice` 只有桌面 Chrome 可用等）。
- **屏幕共享**：官方「Electron 架构下用 Web SDK 做屏幕共享」文档要求 Electron 关掉 contextIsolation + 主进程加 `desktopCapturer` IPC；而在 WebView2 上 `getDisplayMedia` 有已知死锁（WebView2Feedback #5763、#2442，Tauri #11272）→ **Tauri 路线不做屏幕共享**。

### 2.3 Tauri 2 的权限现状（关键风险点）

- Tauri 2.13.1 的 `WebviewBuilder::on_permission_request`（`PermissionKind → PermissionResponse`，Windows 通过 WebView2 的 PermissionRequested 完整支持；该 API 在 `unstable` feature 下；`tauri::Builder::on_permission_request` 也可用）。wry 的 permission handler 已 merged（wry PR #1654 / Tauri #14753，2026-01）。
- 历史坑：Tauri #5042（被拒绝后再拿摄像头/麦克风不恢复）、#12547（v2 的麦克风/摄像头授权）。**必须在代码里挂 permission handler 并实测**，否则 WebView2 会静默拒绝 getUserMedia。
- 本机 WebView2 Runtime 已装 `159.0.4402.55`，Chromium 内核够新。
- Tauri 2 + 自带 dev server 的 origin（默认 `http://localhost:1420`）和打包后 `http://tauri.localhost` 都不在 kuko_server 的 CORS 白名单里（见 §1）。

## 3. 候选路线对比

| 路线 | 技术栈 | 安装包 | 开发成本 | 复用 huixiang-web | 主要风险 |
|---|---|---:|---|---|---|
| **A. Tauri 2 + Web SDK** | Rust 壳 + WebView2 + `@volcengine/rtc` | 小（MB 级） | 低–中 | ✅ React/TS + `volcrtc.ts` 直接搬 | WebView2 权限/WebRTC 音频需 POC；不能屏幕共享 |
| **B. Electron + Electron SDK** | Electron + `vertc-electron-sdk` | 大（100MB+） | 中 | UI 可复用，RTC 封装要重写 | 预编译只认 Electron 11.3.0；旧依赖；addon 打包麻烦 |
| C. Electron + Web SDK | Electron + `@volcengine/rtc` | 大 | 低 | ✅ 完全复用 | 屏幕共享要 desktopCapturer IPC；Electron 权限需 setPermissionRequestHandler |
| D. 原生 C++ / Qt | 火山 Windows SDK 3.60.108.2700 | 中 | 高 | ❌ | 要 VS2017+Qt5.15+C++ 团队 |
| E. Flutter / .NET | — | — | — | — | ❌ 无官方 Windows SDK（Flutter 包只有 Android/iOS） |

## 4. 建议的下一步（POC 清单）

1. `npm create tauri-app@latest`（React + TS 模板，Node 22.17.0 / Rust 1.100.1 本机已有）→ `pnpm add @volcengine/rtc@4.69.6`。
2. 在 Tauri 侧挂 `on_permission_request` 允许 Microphone（必要时 Camera）→ 在 WebView2 里 `getUserMedia` / `enumerateDevices` 实测；确认权限弹窗与「拒绝后重试」。
3. 走通：登录 → 房间列表 → join → `POST /api/rooms/{roomId}/rtc-token` → `joinRoom` → 能听到远端声音、本地麦克风发布。
4. 解决 CORS：改 `KUKO_SERVER_CORS_ORIGINS` 把 dev origin / `tauri.localhost` 加进去，或用 `@tauri-apps/plugin-http` 从 Rust 发请求。
5. 若 POC 中 WebView2 音频/权限不过关，或产品要求屏幕共享 → 转路线 B（Electron + Electron SDK）或 C（Electron + Web SDK）。
6. 待和产品确认：要不要视频、要不要屏幕共享、要不要托盘/全局热键（这些会改选型权重）。

## 5. 参考链接

- 火山 RTC SDK 概览：https://docs.volcengine.com/docs/zh/real-time-communication/rtc-get-sdk.md
- Electron 集成 RTC SDK：https://docs.volcengine.com/docs/zh/real-time-communication/electron-audio-video-calls.md
- Windows 原生集成：https://docs.volcengine.com/docs/zh/real-time-communication/windows-audio-video-calls.md
- Web SDK 兼容性/已知问题：https://docs.volcengine.com/docs/zh/real-time-communication/web-sdk-browser-compatibility-known-issues.md
- Electron + Web SDK 屏幕共享：https://docs.volcengine.com/docs/zh/real-time-communication/electron-web-sdk-screen-sharing.md
- npm `@volcengine/vertc-electron-sdk`：https://www.npmjs.com/package/@volcengine/vertc-electron-sdk
- VolcEngineRTC 示例仓库：https://github.com/volcengine/VolcEngineRTC
- Electron SDK 屏幕共享 repro：https://github.com/LengJunT/vertc-electron-screen-share-repro
- Flutter 包平台：https://pub.dev/packages/volc_engine_rtc
- Tauri WebviewBuilder（on_permission_request）：https://docs.rs/tauri/latest/tauri/webview/struct.WebviewBuilder.html
- Tauri 权限相关 issue：https://github.com/tauri-apps/tauri/issues/5042 、https://github.com/tauri-apps/tauri/issues/12547 、https://github.com/tauri-apps/tauri/issues/14753
- wry permission handler PR：https://github.com/tauri-apps/wry/pull/1654
- WebView2 getDisplayMedia 死锁：https://github.com/MicrosoftEdge/WebView2Feedback/issues/5763 、https://github.com/MicrosoftEdge/WebView2Feedback/issues/2442
- Tauri 屏幕共享 issue：https://github.com/tauri-apps/tauri/issues/11272

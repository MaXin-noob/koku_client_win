<div align="center">

# KUKO Windows 客户端

**轻量原生的 KUKO 语音群聊桌面客户端**

邮箱登录 · 实时文字聊天 · 火山引擎 RTC 语音 · 频道管理

<p>
  <img alt="Tauri 2" src="https://img.shields.io/badge/Tauri-2-24C8DB?style=flat-square&logo=tauri&logoColor=white" />
  <img alt="React 19" src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=white" />
  <img alt="TypeScript 6" src="https://img.shields.io/badge/TypeScript-6-3178C6?style=flat-square&logo=typescript&logoColor=white" />
  <img alt="Vite 8" src="https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white" />
  <img alt="Rust 2024" src="https://img.shields.io/badge/Rust-2024-000000?style=flat-square&logo=rust&logoColor=white" />
  <img alt="Semi Design 2" src="https://img.shields.io/badge/Semi%20Design-2-FF6A00?style=flat-square" />
  <img alt="Volcengine RTC 4.69" src="https://img.shields.io/badge/Volcengine%20RTC-4.69-2D7FF9?style=flat-square" />
</p>

<p>
  <a href="https://github.com/MaXin-noob/koku_client_win/actions/workflows/ci.yml">
    <img alt="Frontend CI" src="https://github.com/MaXin-noob/koku_client_win/actions/workflows/ci.yml/badge.svg" />
  </a>
  <img alt="Platform Windows" src="https://img.shields.io/badge/Platform-Windows-0078D4?style=flat-square&logo=windows11&logoColor=white" />
</p>

[技术调研](./docs/windows-client-tech-research.md) · [CI 配置](./.github/workflows/ci.yml)

</div>

<details>
<summary><kbd>目录</kbd></summary>

- [👋 项目简介](#-项目简介)
- [✨ 功能特性](#-功能特性)
  - [👤 账户与登录](#-账户与登录)
  - [💬 频道与文字聊天](#-频道与文字聊天)
  - [🎙 语音聊天](#-语音聊天)
  - [⚙️ 服务器与频道管理](#️-服务器与频道管理)
  - [🎛 用户设置](#-用户设置)
- [🚀 快速开始](#-快速开始)
  - [环境要求](#环境要求)
  - [启动后端](#启动后端)
  - [本地开发](#本地开发)
  - [构建](#构建)
- [🧰 技术栈](#-技术栈)
- [📁 目录结构](#-目录结构)
- [✅ 质量检查与 CI](#-质量检查与-ci)
- [📖 文档](#-文档)
- [🤝 贡献](#-贡献)

</details>

## 👋 项目简介

KUKO Windows 客户端是 KUKO 语音群聊服务的 Windows 桌面端。它使用 Tauri 2 的 Rust 外壳承载 React 19 + TypeScript 前端，提供从邮箱登录、频道文字聊天到火山引擎 RTC 语音的完整桌面体验。

- 业务数据来自 `kuko_server`（`https://kuko.xinmouren.cn`），客户端通过 REST API 与 WebSocket 交互。
- 应用窗口标题为「KUKO 客户端」，Tauri 配置在 `src-tauri/tauri.conf.json`。
- 支持 Windows 10/11（依赖系统 WebView2 Runtime）。

## ✨ 功能特性

| 模块 | 你能做什么 |
| :--- | :--- |
| 👤 账户 | 邮箱 + 密码登录、邮箱验证码注册、滑块人机验证、保持登录自动登录 |
| 💬 频道聊天 | 真实频道列表、展开成员、双击进入频道、公屏文字聊天、消息分页加载 |
| 🎙 语音 | 火山引擎 RTC 语音房间、麦克风开关、音量调节、设备选择、实时延迟/丢包统计 |
| ⚙️ 管理 | 服务器设置、管理员后台、频道创建/编辑/删除、频道图标上传、频道排序、用户管理员权限 |
| 🎛 设置 | 头像上传/删除、用户名修改、修改密码、邮箱只读、语音设备与 VAD/PTT 设置 |
| 📝 Markdown | 服务器公告与频道介绍支持 Markdown 渲染（GFM 表格、换行、代码块等） |

### 👤 账户与登录

- 登录页（`src/components/LoginPage.tsx`）支持「登录」与「注册」两种模式：登录仅支持「邮箱 + 密码」，用户名仅用于展示，不能用于登录。
- 注册需先点击「获取验证码」：通过滑块人机验证（`src/components/HumanVerification.tsx`）后，调用 CloudBase 的 `signUp` 发送 6 位邮箱验证码（60 秒倒计时），注册时校验 `verifyOtp`；密码长度为 8–128 位。用户名由邮箱前缀自动生成。
- 「保持登录」会把 `rememberToken` 保存到 `localStorage`；下次启动用 `POST /api/auth/auto-login` 换取新的 `sessionToken` 并直接进入主页面。
- 已登录会话保存在本地，刷新后自动恢复；首页启动时显示「正在自动登录…」。

### 💬 频道与文字聊天

- 频道列表来自真实接口 `GET /api/rooms`：显示全部频道总数、频道图标、频道名；展开频道可查看成员列表。
- 双击频道即可加入（`POST /api/rooms/{roomId}/join`），随后加载频道成员与聊天消息。
- 文字聊天通过 `listRoomMessages` 按页加载（默认每页 30 条）；滚动到消息列表顶部（`scrollTop <= 5`）时，用 `before` 参数自动加载更早一页并保持当前滚动位置。
- 输入框支持 Enter 发送、Shift+Enter 换行；发送调用 `sendRoomMessage`，成功后将返回的消息追加到列表、清空输入并滚到底部；空内容不会发送。
- 成员离开状态与戳一戳通知通过 WebSocket presence（`presenceWebSocketUrl`）实时同步；展开频道可查看成员列表和头像。
- 频道信息栏显示频道图标、名称、Markdown 介绍、频道 ID、实时网络质量与语音服务状态。

### 🎙 语音聊天

- 通过 `getRtcToken` 领取火山引擎 RTC 的 Token 后，使用 `@volcengine/rtc` 的 Web SDK 加入语音房间（`src/rtcVoice.ts`）。
- 左下角麦克风/扬声器按钮打开音量弹层（`src/components/VolumePopover.tsx`），可开关麦克风、拖动音量滑块；音量设置保存在 `localStorage`。
- 用户设置中的「语音」区可配置：捕获设备、播放设备、按键通话（PTT）、语音活动检测（VAD）模式（自动 / 语音活动检测 / 按键通话）、切换服务器时自动激活麦克风、自动在之前服务器或通话中重新激活麦克风。
- 右上角频道信息展示来自 RTC `onLocalStreamStats` / `onRemoteStreamStats` 的实时延迟与丢包率；语音权限或设备出错时显示中文提示。
- Tauri 主窗口已配置 WebView2 麦克风权限自动允许（`src-tauri/src/lib.rs`）。

### ⚙️ 服务器与频道管理

- 管理员登录后，点击左下角用户菜单中的「服务器设置」进入管理后台（`src/components/AdminPage.tsx`，仅 `user.isAdmin === true` 可见）。
- 管理后台含「频道管理」「用户权限」「服务器设置」「存储设置」四个 tab：
  - 频道管理：新建频道、修改频道名称、设置频道图标（emoji / 图片 URL / 上传图标）、删除频道、上移/下移调整频道顺序；
  - 用户权限：把其他用户设为或取消管理员；
  - 服务器设置：修改服务器名称与服务器公告（200 字，支持 Markdown）。
  - 存储设置：查看云存储文件占用，清理 60 天前的旧文件。
- 服务器公告在左侧服务器连接卡显示，频道介绍在右侧频道信息栏显示，二者均为 Markdown。

### 🎛 用户设置

- 主页面左下角的「设置」按钮打开用户设置（`src/components/UserSettingsPage.tsx`）：头像上传/删除（JPEG/PNG/GIF/WebP，≤5 MiB）、用户名（3–32 位）、邮箱（只读，不可修改）、修改密码、语音设置。
- 个人头像、用户名分别通过 `POST /api/me/avatar`、`PATCH /api/me` 提交；密码通过 CloudBase 认证修改，不走后端 `/api/me/password`。

## 🚀 快速开始

### 环境要求

- Windows 10/11（WebView2 Runtime）
- [Node.js](https://nodejs.org/) **22+** 与 npm
- Rust stable / Cargo（Tauri 2 前置：Microsoft C++ Build Tools，Windows 还需 WebView2）
- 可访问的 `kuko_server`（`https://kuko.xinmouren.cn`）

### 启动后端

客户端所有 API 请求固定指向 `https://kuko.xinmouren.cn`（无本地回退地址）。启动 kuko_server 时把桌面端来源加入 CORS：

```bash
KUKO_SERVER_CORS_ORIGINS=http://tauri.localhost,http://localhost:1420
```

在 `koku_client_win` 目录准备 API 地址（固定 `https://kuko.xinmouren.cn`），可参考 `.env.example` 创建 `.env.local`：

```bash
VITE_KUKO_API_BASE=https://kuko.xinmouren.cn
```

### 本地开发

```bash
cd koku_client_win
npm install
npm run tauri dev
```

`npm run tauri dev` 会先执行 `npm run dev`（Vite 固定端口 `1420`），再启动 Windows 窗口。

### 构建

```bash
npm run tauri build
```

### 质量检查

```bash
npx tsc --noEmit
npm run build
```

`npm run build` 会先运行 `tsc` 再执行 `vite build`。

## 🧰 技术栈

| 分类 | 技术 | 说明 |
| :--- | :--- | :--- |
| 桌面容器 | Tauri 2 + Rust (edition 2024) | `src-tauri/Cargo.toml`，窗口与麦克风权限配置在 `src-tauri/src/lib.rs` |
| 前端框架 | React 19 + TypeScript 6 | 严格模式（`strict`、`noUnusedLocals`、`noUnusedParameters`，见 `tsconfig.json`） |
| 构建工具 | Vite 8 | `vite.config.ts`，开发端口 1420 |
| UI 组件库 | Semi Design 2（`@douyinfe/semi-ui` + `@douyinfe/semi-icons`） | 按钮、弹层、列表、表单等组件 |
| 实时语音 | `@volcengine/rtc` 4.69（火山引擎 RTC Web SDK） | `src/rtcVoice.ts` 封装加入房间、设备、音量与统计 |
| Markdown | `react-markdown` 10 + `remark-gfm` 4 + `remark-breaks` 4 | `src/components/MarkdownText.tsx`，`skipHtml` 安全渲染 |
| 状态与持久化 | localStorage | 会话 `kuko.session`、`kuko.rememberToken`、语音设置 `kuko.voiceSettings` |
| CI | GitHub Actions | `.github/workflows/ci.yml`：Node 22 TS 检查 + Rust cargo check |

## 📁 目录结构

```text
koku_client_win/
├── .github/workflows/ci.yml        # Frontend CI：TS 检查 + Rust cargo check
├── .env.example                    # VITE_KUKO_API_BASE 示例
├── docs/
│   └── windows-client-tech-research.md  # 技术实现路径调研
├── public/
│   └── icons/kuko-icon.png
├── src/
│   ├── App.tsx                     # 启动：会话恢复 / 自动登录 → LoginPage 或 MainPage
│   ├── main.tsx
│   ├── api.ts                      # REST API 封装与类型
│   ├── rtcVoice.ts                 # 火山引擎 RTC 语音会话
│   ├── voiceSettings.ts            # 语音设置与设备枚举
│   ├── sessionStore.ts             # 本地会话 / rememberToken
│   └── components/
│       ├── LoginPage.tsx           # 邮箱登录 / 注册
│       ├── HumanVerification.tsx   # 滑块人机验证
│       ├── MainPage.tsx            # 主页面：频道、聊天、语音
│       ├── AdminPage.tsx           # 管理员后台
│       ├── UserSettingsPage.tsx    # 用户设置
│       ├── VolumePopover.tsx       # 音量弹层
│       ├── MarkdownText.tsx        # Markdown 渲染
│       ├── PeekGuard.tsx
│       └── *.css                   # main-page / admin-page / user-settings 等样式
├── src-tauri/
│   ├── src/lib.rs                  # Tauri 应用入口与权限处理
│   ├── src/main.rs
│   ├── Cargo.toml
│   ├── tauri.conf.json
│   └── capabilities/default.json
├── index.html
├── package.json
├── vite.config.ts
└── tsconfig.json
```

## ✅ 质量检查与 CI

本地提交前请在 `koku_client_win` 下运行：

```bash
npx tsc --noEmit
npm run build
```

`.github/workflows/ci.yml` 在 `push` 和 `pull_request` 时运行 GitHub Actions：

- **frontend job**（ubuntu-latest）：`actions/checkout@v4` → `actions/setup-node@v4`（Node 22，npm 缓存）→ `npm ci` → `npx tsc --noEmit` → `npm run build`
- **rust job**（ubuntu-latest）：安装 Tauri Linux 依赖（`libwebkit2gtk-4.1-dev`、`libgtk-3-dev`、`libayatana-appindicator3-dev`、`librsvg2-dev`、`patchelf`）→ `dtolnay/rust-toolchain@stable` → `cargo check --manifest-path src-tauri/Cargo.toml --locked`

[![Frontend CI](https://github.com/MaXin-noob/koku_client_win/actions/workflows/ci.yml/badge.svg)](https://github.com/MaXin-noob/koku_client_win/actions/workflows/ci.yml)

## 🔄 更新与发布

客户端更新源已迁移到 CloudBase Storage：`src-tauri/tauri.conf.json` 的 `plugins.updater.endpoints` 指向 CloudBase Storage 的 `updates/latest.json`，`.github/workflows/release.yml` 的「Upload updater files to CloudBase Storage」步骤会把 `latest.json` 和安装包上传到 `kuko-files` 桶。

## 📖 文档

| 文档 | 内容 |
| :--- | :--- |
| [Windows 客户端技术实现路径调研](./docs/windows-client-tech-research.md) | Tauri 2 + 火山引擎 RTC 技术选型、WebView2 权限、备选方案与风险分析 |
| [CI 配置](./.github/workflows/ci.yml) | Frontend CI 的 TypeScript 与 Rust 检查 workflow |

## 🤝 贡献

- 提交前请在 `koku_client_win` 下运行 `npx tsc --noEmit` 与 `npm run build`，确保两项通过。
- 只使用相对路径引用文档；`docs/screenshots/`、`.tmp/`、`node_modules/`、`dist/` 等已列入 `.gitignore`，不要提交。
- 欢迎通过 Issue 反馈问题或提交 Pull Request。

<div align="center">

**Made with ❤️ for KUKO**

</div>

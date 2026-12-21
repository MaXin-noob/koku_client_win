import '@douyinfe/semi-ui/react19-adapter'; // React 19 下 Semi Toast / Modal 静态方法需要注入 createRoot
import React from "react";
import ReactDOM from "react-dom/client";
import "../node_modules/@douyinfe/semi-ui/dist/css/semi.min.css";
import "./styles.css";
import App from "./App";
import "./button-semi-overrides.css";
import { installImeWarmup } from "./imeWarmup";

// 全局禁用客户端右键菜单；capture 阶段处理，不影响左键、拖选和键盘复制粘贴。
window.addEventListener(
  "contextmenu",
  (event) => {
    event.preventDefault();
  },
  true,
);

installImeWarmup();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

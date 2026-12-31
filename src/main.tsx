import React from "react";
import ReactDOM from "react-dom/client";
import dayjs from "dayjs";
import "dayjs/locale/zh-cn";
import "@fontsource-variable/outfit/index.css";
import "@fontsource-variable/noto-sans-sc/index.css";
import "katex/dist/katex.min.css";
import App from "./App";

dayjs.locale("zh-cn");

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

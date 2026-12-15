import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { ThemeProvider } from "./app/theme";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider><App /></ThemeProvider>
  </StrictMode>,
);

// PWA: سرویس‌ورکر برای اجرای آفلاین (فقط در حالت تولید و روی بستر امن)
if ("serviceWorker" in navigator && import.meta.env.PROD && window.isSecureContext) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {
      /* ثبت سرویس‌ورکر اختیاری است؛ برنامه بدون آن هم کار می‌کند */
    });
  });
}

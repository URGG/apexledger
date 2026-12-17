import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/app.css";
import App from "./App";

try {
  const savedTheme = localStorage.getItem("apexledger_theme_v1") === "dark" ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", savedTheme);
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", savedTheme === "dark" ? "#0c0d11" : "#f5f6f8");
} catch {
  // Ignore storage access errors
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => undefined);
}

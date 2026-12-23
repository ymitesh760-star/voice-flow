import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.tsx";
import { FloatingPillWindow } from "./components/FloatingPillWindow.tsx";

const isPillRoute =
  window.location.hash === "#/pill" ||
  window.location.hash === "#pill" ||
  window.location.search.includes("view=pill");

if (isPillRoute) {
  document.documentElement.classList.add("pill-mode");
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>{isPillRoute ? <FloatingPillWindow /> : <App />}</StrictMode>
);

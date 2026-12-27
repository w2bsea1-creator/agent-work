import React from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource-variable/lora";
import "./styles.css";
import "./theme.css";
import App from "./App.jsx";

try {
  document.documentElement.dataset.theme =
    JSON.parse(localStorage.getItem("orbit.theme.v1") || '"light"') === "dark"
      ? "dark"
      : "light";
} catch {
  document.documentElement.dataset.theme = "light";
}
document
  .querySelector('meta[name="theme-color"]')
  ?.setAttribute(
    "content",
    document.documentElement.dataset.theme === "dark" ? "#1d1b19" : "#f8f7f4",
  );

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

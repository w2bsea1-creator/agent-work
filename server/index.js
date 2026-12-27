import "dotenv/config";
import express from "express";
import http from "node:http";
import path from "node:path";
import { getConfig } from "./config.js";
import { ensureWorkspace } from "./workspace.js";
import { createApp } from "./app.js";

const config = getConfig();
await ensureWorkspace(config.workspace);
const app = createApp(config);
const server = http.createServer(app);

if (
  process.argv.includes("--production") ||
  process.env.NODE_ENV === "production"
) {
  app.use(express.static(path.join(config.root, "dist")));
  app.get("*", (_request, response) =>
    response.sendFile(path.join(config.root, "dist", "index.html")),
  );
} else {
  const { createServer } = await import("vite");
  const vite = await createServer({
    root: config.root,
    server: { middlewareMode: true, hmr: { server }, allowedHosts: true },
    appType: "spa",
  });
  app.use(vite.middlewares);
}

server.listen(config.port, "0.0.0.0", () => {
  console.log(
    `Orbit is listening on http://0.0.0.0:${config.port} (${config.live ? "AI model configured" : "local agent ready"})`,
  );
});

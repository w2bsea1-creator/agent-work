import express from "express";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { getConfig, publicConfig } from "./config.js";
import {
  ensureWorkspace,
  listFiles,
  readFile,
  writeFile,
  publicPathError,
} from "./workspace.js";
import { runAgent, validateRequest } from "./agent.js";

function sessionFrom(request) {
  const match = (request.headers.cookie || "").match(
    /(?:^|;\s*)orbit_session=([a-f0-9-]{36})(?:;|$)/i,
  );
  return match?.[1] || null;
}

export function createApp(config = getConfig()) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "256kb" }));

  app.use("/api", async (request, response, next) => {
    response.set("Cache-Control", "no-store");
    if (!config.serverless) {
      request.orbitConfig = config;
      next();
      return;
    }
    const session = sessionFrom(request) || randomUUID();
    if (!sessionFrom(request))
      response.cookie("orbit_session", session, {
        httpOnly: true,
        sameSite: "lax",
        secure: true,
        maxAge: 7 * 24 * 60 * 60 * 1000,
        path: "/",
      });
    request.orbitConfig = {
      ...config,
      workspace: path.join(config.workspace, session),
      workspaceLabel: path.basename(config.workspace) || "workspace",
    };
    try {
      await ensureWorkspace(request.orbitConfig.workspace);
      next();
    } catch (error) {
      response
        .status(500)
        .json({ error: `Could not prepare the workspace: ${error.message}` });
    }
  });

  app.get("/api/health", (_request, response) =>
    response.json({ status: "ok" }),
  );
  app.get("/api/config", (request, response) =>
    response.json(publicConfig(request.orbitConfig)),
  );
  app.get("/api/workspace", async (request, response) => {
    try {
      response.json(await listFiles(request.orbitConfig.workspace, ".", 4));
    } catch (error) {
      response.status(400).json({ error: publicPathError(error).message });
    }
  });
  app.get("/api/workspace/file", async (request, response) => {
    try {
      response.json(
        await readFile(request.orbitConfig.workspace, request.query.path),
      );
    } catch (error) {
      response.status(400).json({ error: publicPathError(error).message });
    }
  });
  app.post("/api/workspace/file", async (request, response) => {
    try {
      const { path: filename, content } = request.body || {};
      if (
        typeof filename !== "string" ||
        !filename.trim() ||
        typeof content !== "string"
      )
        throw new Error("A filename and text content are required.");
      if (Buffer.byteLength(content) > 100_000)
        throw new Error("Attachments must be under 100 KB.");
      const safeName = filename
        .replace(/[/\\]/g, "_")
        .replace(/[^A-Za-z0-9_. -]/g, "_");
      if (!safeName || safeName === "." || safeName === "..")
        throw new Error("Invalid filename.");
      response.json(
        await writeFile(
          request.orbitConfig.workspace,
          `uploads/${safeName}`,
          content,
        ),
      );
    } catch (error) {
      response.status(400).json({ error: publicPathError(error).message });
    }
  });

  app.post("/api/chat", async (request, response) => {
    let input;
    try {
      input = validateRequest(request.body);
    } catch (error) {
      response.status(400).json({ error: error.message });
      return;
    }
    response.status(200);
    response.set({
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    response.flushHeaders();
    const controller = new AbortController();
    let finished = false;
    const emit = (type, data = {}) => {
      if (!finished && !response.destroyed)
        response.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    response.on("close", () => {
      if (!finished) controller.abort();
    });
    const heartbeat = setInterval(() => {
      if (!response.destroyed) response.write(": heartbeat\n\n");
    }, 15_000);
    emit("start", {
      mode: input.mode,
      provider: request.orbitConfig.live ? "model" : "local",
    });
    try {
      await runAgent({
        ...input,
        config: request.orbitConfig,
        signal: controller.signal,
        emit,
      });
      if (!controller.signal.aborted) emit("done");
    } catch (error) {
      if (!controller.signal.aborted)
        emit("error", { message: error.message || "Something went wrong." });
    } finally {
      finished = true;
      clearInterval(heartbeat);
      if (!response.destroyed) response.end();
    }
  });

  app.use("/api", (_request, response) =>
    response.status(404).json({ error: "Not found." }),
  );
  app.use((error, _request, response, next) => {
    if (error instanceof SyntaxError && error.status === 400) {
      response.status(400).json({ error: "Invalid JSON request." });
      return;
    }
    next(error);
  });
  return app;
}

import express from "express";
import path from "node:path";
import fs from "node:fs/promises";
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
import { readGeneratedImage, saveBrowserImage } from "./images.js";
import {
  folderConfig,
  folderPath,
  importFolder,
  exportFolder,
  deleteImportedFolder,
  assertFolderWrite,
} from "./folders.js";

function sessionFrom(request) {
  const match = (request.headers.cookie || "").match(
    /(?:^|;\s*)orbit_session=([a-f0-9-]{36})(?:;|$)/i,
  );
  return match?.[1] || null;
}

export function createApp(config = getConfig()) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "4mb" }));

  app.use("/api", async (request, response, next) => {
    response.set("Cache-Control", "no-store");
    const session = sessionFrom(request) || randomUUID();
    if (!sessionFrom(request))
      response.cookie("orbit_session", session, {
        httpOnly: true,
        sameSite: "lax",
        secure: config.serverless,
        maxAge: 7 * 24 * 60 * 60 * 1000,
        path: "/",
      });
    let base = { ...config, approvalKey: session };
    if (config.serverless) {
      base = {
        ...base,
        workspace: path.join(config.workspace, session),
        workspaceLabel: path.basename(config.workspace) || "workspace",
      };
    }
    base.imageWorkspace = base.workspace;
    const headerId = request.get("X-Orbit-Folder");
    const folderId = headerId || request.body?.folderId;
    try {
      if (
        headerId &&
        request.body?.folderId &&
        headerId !== request.body.folderId
      )
        throw new Error("Conflicting folder sessions.");
      if (folderId) {
        request.orbitConfig = folderConfig(base, folderId);
        request.orbitFolderId = request.orbitConfig.folderId;
        const importRequest =
          request.path === "/workspace/import" &&
          (request.method === "POST" || request.method === "DELETE");
        if (!importRequest) {
          try {
            await fs.access(request.orbitConfig.workspace);
          } catch (error) {
            if (error.code !== "ENOENT") throw error;
            response.status(404).json({
              error:
                "This folder copy is no longer available. Reopen the folder to continue.",
            });
            return;
          }
        }
      } else {
        request.orbitConfig = base;
        await ensureWorkspace(base.workspace);
      }
      next();
    } catch (error) {
      response
        .status(400)
        .json({ error: `Could not prepare the workspace: ${error.message}` });
    }
  });

  app.get("/api/health", (_request, response) =>
    response.json({ status: "ok" }),
  );
  app.get("/api/config", (request, response) =>
    response.json(publicConfig(request.orbitConfig)),
  );
  app.post(
    "/api/images",
    express.raw({ type: "image/png", limit: "8mb" }),
    async (request, response) => {
      try {
        response.json(
          await saveBrowserImage(
            request.orbitConfig,
            request.get("X-Orbit-Image-Id"),
            request.body,
          ),
        );
      } catch (error) {
        response
          .status(400)
          .json({ error: error.message || "Could not save this image." });
      }
    },
  );
  app.get("/api/images/:filename", async (request, response) => {
    try {
      const data = await readGeneratedImage(
        request.orbitConfig,
        request.params.filename,
      );
      response.set({
        "Content-Type": /\.gif$/i.test(request.params.filename)
          ? "image/gif"
          : "image/png",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "X-Content-Type-Options": "nosniff",
      });
      if (request.query.download === "1")
        response.set(
          "Content-Disposition",
          `attachment; filename="orbit-${request.params.filename}"`,
        );
      response.send(data);
    } catch {
      response
        .status(404)
        .json({ error: "This generated image is no longer available." });
    }
  });
  app.get("/api/workspace", async (request, response) => {
    try {
      response.json(
        await listFiles(request.orbitConfig.workspace, ".", 4, {
          folder: Boolean(request.orbitFolderId),
        }),
      );
    } catch (error) {
      response.status(400).json({ error: publicPathError(error).message });
    }
  });
  app.get("/api/workspace/file", async (request, response) => {
    try {
      response.json(
        await readFile(
          request.orbitConfig.workspace,
          request.orbitFolderId
            ? folderPath(request.query.path)
            : request.query.path,
        ),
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
          request.orbitFolderId
            ? (relative, value) =>
                assertFolderWrite(
                  request.orbitConfig.workspace,
                  relative,
                  value,
                )
            : undefined,
        ),
      );
    } catch (error) {
      response.status(400).json({ error: publicPathError(error).message });
    }
  });

  app.get("/api/workspace/import", (request, response) => {
    if (!request.orbitFolderId)
      return response
        .status(400)
        .json({ error: "A folder session is required." });
    response.json({ folderId: request.orbitFolderId, available: true });
  });
  app.get("/api/workspace/export", async (request, response) => {
    try {
      if (!request.orbitFolderId)
        throw new Error("A folder session is required.");
      response.json(await exportFolder(request.orbitConfig.workspace));
    } catch (error) {
      response.status(400).json({ error: publicPathError(error).message });
    }
  });
  app.post("/api/workspace/import", async (request, response) => {
    try {
      if (!request.orbitFolderId)
        throw new Error("Select a folder before importing files.");
      const result = await importFolder(
        request.orbitConfig.workspace,
        request.body?.files,
        request.body?.reset !== false,
      );
      response.json({ folderId: request.orbitFolderId, ...result });
    } catch (error) {
      response.status(400).json({ error: publicPathError(error).message });
    }
  });
  app.delete("/api/workspace/import", async (request, response) => {
    try {
      if (!request.orbitFolderId)
        throw new Error("A folder session is required.");
      await deleteImportedFolder(request.orbitConfig.workspace);
      response.json({ removed: true });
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
    let paused = false;
    const emit = (type, data = {}) => {
      if (type === "paused") paused = true;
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
      if (!controller.signal.aborted && !paused) emit("done");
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

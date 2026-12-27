import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { createApp } from "../server/app.js";
import { getConfig } from "../server/config.js";
import { runCommand } from "../server/tools.js";
import { ensureWorkspace } from "../server/workspace.js";

async function temporary(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "orbit-serverless-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
}

test("serverless configuration uses a temporary workspace and disables unsafe commands", async (t) => {
  const root = await temporary(t);
  const config = getConfig({
    VERCEL: "1",
    AGENT_WORKSPACE: root,
    AGENT_ALLOW_SHELL: "true",
  });
  assert.equal(config.serverless, true);
  assert.equal(config.allowShell, false);
  await assert.rejects(
    runCommand("npm test", config),
    /disabled on serverless/,
  );
});

test("published API isolates each browser workspace", async (t) => {
  const root = await temporary(t);
  const config = getConfig({ VERCEL: "1", AGENT_WORKSPACE: root });
  const server = http.createServer(createApp(config));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;

  const first = await fetch(`${base}/api/config`);
  assert.equal(first.status, 200);
  assert.equal((await first.json()).workspacePersistent, false);
  const cookie = first.headers.get("set-cookie")?.split(";")[0];
  assert.match(cookie || "", /^orbit_session=/);

  const upload = await fetch(`${base}/api/workspace/file`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ path: "private.txt", content: "session one" }),
  });
  assert.equal(upload.status, 200);
  const own = await fetch(`${base}/api/workspace`, {
    headers: { Cookie: cookie },
  });
  assert.ok(
    (await own.json()).entries.some(
      (entry) => entry.path === "uploads/private.txt",
    ),
  );
  const other = await fetch(`${base}/api/workspace`);
  assert.equal(
    (await other.json()).entries.some(
      (entry) => entry.path === "uploads/private.txt",
    ),
    false,
  );
});

function streamEvents(raw) {
  return raw
    .split("\n\n")
    .filter((chunk) => chunk.includes("event:"))
    .map((chunk) => {
      const lines = chunk.split("\n");
      return {
        type: lines
          .find((line) => line.startsWith("event:"))
          ?.slice(6)
          .trim(),
        data: JSON.parse(
          lines
            .find((line) => line.startsWith("data:"))
            ?.slice(5)
            .trim() || "{}",
        ),
      };
    });
}

test("SSE approvals pause without a done event and resume with the same browser session", async (t) => {
  const root = await temporary(t);
  await ensureWorkspace(root);
  await fs.writeFile(path.join(root, "notes.txt"), "old");
  const server = http.createServer(
    createApp(getConfig({ AGENT_WORKSPACE: root })),
  );
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const body = {
    mode: "agent",
    enabledTools: ["files"],
    messages: [
      {
        role: "user",
        content: 'Create a file called notes.txt with content "new"',
      },
    ],
  };
  const response = await fetch(`${base}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  assert.equal(response.status, 200);
  const cookie = response.headers.get("set-cookie")?.split(";")[0];
  assert.match(cookie || "", /^orbit_session=/);
  const first = streamEvents(await response.text());
  assert.ok(first.some((event) => event.type === "plan"));
  assert.ok(first.some((event) => event.type === "paused"));
  assert.equal(
    first.some((event) => event.type === "done"),
    false,
  );
  const action = first.find((event) => event.type === "approval_request").data;
  assert.equal(await fs.readFile(path.join(root, "notes.txt"), "utf8"), "old");
  const headers = { "Content-Type": "application/json", Cookie: cookie };
  const resumed = await fetch(`${base}/api/chat`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      ...body,
      approval: { id: action.id, token: action.token, decision: "approve" },
    }),
  });
  const second = streamEvents(await resumed.text());
  assert.ok(second.some((event) => event.type === "approval_result"));
  assert.ok(second.some((event) => event.type === "done"));
  assert.equal(await fs.readFile(path.join(root, "notes.txt"), "utf8"), "new");
  const invalid = await fetch(`${base}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...body,
      approval: { id: action.id, token: action.token, decision: "approve" },
    }),
  });
  assert.ok(
    streamEvents(await invalid.text()).some((event) => event.type === "error"),
  );
});

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { createApp } from "../server/app.js";
import { getConfig } from "../server/config.js";
import { runCommand } from "../server/tools.js";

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

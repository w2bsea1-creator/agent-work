import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const config = JSON.parse(
  await fs.readFile(new URL("../vercel.json", import.meta.url), "utf8"),
);

function destination(url) {
  const pathname = new URL(url, "http://localhost").pathname;
  const rewrite = config.rewrites.find((route) =>
    new RegExp(`^${route.source}$`).test(pathname),
  );
  return rewrite?.destination;
}

test("Vercel rewrites all API depths to one handler without swallowing SPA routes", () => {
  assert.equal(config.rewrites[0].destination, "/api");
  assert.equal(config.rewrites[1].destination, "/index.html");
  for (const route of [
    "/api",
    "/api/",
    "/api/config",
    "/api/health",
    "/api/workspace",
    "/api/workspace/file?path=notes.txt",
    "/api/workspace/import",
    "/api/workspace/export",
    "/api/chat",
    "/api/unknown/nested/path",
  ])
    assert.equal(destination(route), "/api", route);
  for (const route of ["/", "/chat/123", "/apiary", "/favicon.svg"])
    assert.equal(destination(route), "/index.html", route);
  assert.equal(config.functions["api/**/*.js"].maxDuration, 60);
});

test("the Vercel entrypoint serves nested attachment and folder requests with the original URL", async (t) => {
  const root = await fs.mkdtemp(
    path.join(os.tmpdir(), "orbit-vercel-routing-"),
  );
  const previousWorkspace = process.env.AGENT_WORKSPACE;
  const previousVercel = process.env.VERCEL;
  process.env.AGENT_WORKSPACE = root;
  process.env.VERCEL = "1";
  t.after(async () => {
    if (previousWorkspace === undefined) delete process.env.AGENT_WORKSPACE;
    else process.env.AGENT_WORKSPACE = previousWorkspace;
    if (previousVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previousVercel;
    await fs.rm(root, { recursive: true, force: true });
  });
  const { default: handler } = await import("../api/index.js");
  const server = http.createServer((request, response) => {
    if (destination(request.url) === "/api") return handler(request, response);
    response.end("SPA");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const configResponse = await fetch(`${base}/api/config`);
  assert.equal(configResponse.status, 200);
  assert.equal((await configResponse.json()).workspacePersistent, false);
  const cookie = configResponse.headers.get("set-cookie")?.split(";")[0];
  assert.match(cookie || "", /^orbit_session=/);
  const headers = { Cookie: cookie, "Content-Type": "application/json" };
  const folder = "11111111-1111-4111-8111-111111111111";
  const folderHeaders = { ...headers, "X-Orbit-Folder": folder };

  const attachment = await fetch(`${base}/api/workspace/file`, {
    method: "POST",
    headers,
    body: JSON.stringify({ path: "attachment.txt", content: "attached" }),
  });
  assert.equal(attachment.status, 200);
  assert.equal((await attachment.json()).path, "uploads/attachment.txt");
  const attachmentRead = await fetch(
    `${base}/api/workspace/file?path=uploads%2Fattachment.txt`,
    { headers },
  );
  assert.equal(attachmentRead.status, 200);
  assert.equal((await attachmentRead.json()).content, "attached");

  const imported = await fetch(`${base}/api/workspace/import`, {
    method: "POST",
    headers: folderHeaders,
    body: JSON.stringify({
      files: [{ path: "notes.txt", content: "folder text" }],
      reset: true,
    }),
  });
  assert.equal(imported.status, 200);
  assert.equal((await imported.json()).folderId, folder);
  const listing = await fetch(`${base}/api/workspace`, {
    headers: folderHeaders,
  });
  assert.equal(listing.status, 200);
  assert.ok(
    (await listing.json()).entries.some((entry) => entry.path === "notes.txt"),
  );
  const folderRead = await fetch(`${base}/api/workspace/file?path=notes.txt`, {
    headers: folderHeaders,
  });
  assert.equal(folderRead.status, 200);
  assert.equal((await folderRead.json()).content, "folder text");
  const exported = await fetch(`${base}/api/workspace/export`, {
    headers: folderHeaders,
  });
  assert.equal(exported.status, 200);
  assert.deepEqual((await exported.json()).files, [
    { path: "notes.txt", content: "folder text" },
  ]);
  const chat = await fetch(`${base}/api/chat`, {
    method: "POST",
    headers: folderHeaders,
    body: JSON.stringify({
      mode: "chat",
      messages: [{ role: "user", content: "Hello" }],
    }),
  });
  assert.equal(chat.status, 200);
  assert.match(chat.headers.get("content-type"), /text\/event-stream/);
  assert.match(await chat.text(), /event: done/);
  const removed = await fetch(`${base}/api/workspace/import`, {
    method: "DELETE",
    headers: folderHeaders,
  });
  assert.equal(removed.status, 200);
  assert.equal((await removed.json()).removed, true);
  const expired = await fetch(`${base}/api/workspace/import`, {
    headers: folderHeaders,
  });
  assert.equal(expired.status, 404);
  assert.match(
    (await expired.json()).error,
    /folder copy is no longer available/i,
  );
  const unknown = await fetch(`${base}/api/unknown/nested`, { headers });
  assert.equal(unknown.status, 404);
  assert.deepEqual(await unknown.json(), { error: "Not found." });
  const spa = await fetch(`${base}/chat/123`);
  assert.equal(await spa.text(), "SPA");
});

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { randomUUID } from "node:crypto";
import { createApp } from "../server/app.js";
import { getConfig } from "../server/config.js";
import {
  assertFolderWrite,
  deleteImportedFolder,
  exportFolder,
  folderConfig,
  folderPath,
  importFolder,
  MAX_FOLDER_TOTAL_BYTES,
  validateFolderId,
} from "../server/folders.js";
import {
  folderChunks,
  folderEntries,
  readDirectoryFiles,
  readDirectoryHandle,
  readFolderFile,
  safeFolderPath,
  writeFolderFile,
  zipFiles,
} from "../src/folder.js";

async function temporary(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "orbit-folders-test-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
}

async function apiServer(t) {
  const root = await temporary(t);
  const config = getConfig({ VERCEL: "1", AGENT_WORKSPACE: root });
  const server = http.createServer(createApp(config));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  return { base: `http://127.0.0.1:${server.address().port}`, config };
}

function selectedFile(name, content, type = "text/plain") {
  const file = new File([content], name.split("/").at(-1), { type });
  Object.defineProperty(file, "webkitRelativePath", { value: name });
  return file;
}

function directory(name, children = {}) {
  return {
    kind: "directory",
    name,
    children,
    async *entries() {
      for (const [key, value] of Object.entries(children)) yield [key, value];
    },
    async getDirectoryHandle(key, options = {}) {
      if (!children[key] && options.create) children[key] = directory(key);
      if (!children[key]) throw new DOMException("missing", "NotFoundError");
      return children[key];
    },
    async getFileHandle(key, options = {}) {
      if (!children[key] && options.create) children[key] = fileHandle(key, "");
      if (!children[key]) throw new DOMException("missing", "NotFoundError");
      return children[key];
    },
  };
}

function fileHandle(name, content, type = "text/plain") {
  let value = content;
  return {
    kind: "file",
    name,
    async getFile() {
      return new File([value], name, { type });
    },
    async createWritable() {
      return {
        async write(next) {
          value = next;
        },
        async close() {},
      };
    },
  };
}

function events(raw) {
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

test("folder IDs and relative paths are validated", () => {
  const id = randomUUID();
  assert.equal(validateFolderId(id.toUpperCase()), id);
  assert.throws(() => validateFolderId("../outside"), /Invalid folder session/);
  assert.equal(folderPath("src/index.js"), "src/index.js");
  for (const value of [
    "../outside.txt",
    "/etc/passwd",
    "src/../file.txt",
    "src//file.txt",
    ".env",
    ".env.local",
    ".git/config",
    "node_modules/pkg/index.js",
    "image.png",
  ])
    assert.throws(() => folderPath(value));
  assert.equal(safeFolderPath("src/index.js"), true);
  assert.equal(safeFolderPath(".gitignore"), true);
  assert.equal(safeFolderPath(".env.local"), false);
});

test("selected-folder copies are isolated, chunked, exported and cleared", async (t) => {
  const root = await temporary(t);
  const config = getConfig({ AGENT_WORKSPACE: root });
  const selected = folderConfig(config, randomUUID());
  t.after(() => deleteImportedFolder(selected.workspace));
  assert.notEqual(selected.workspace, root);
  await importFolder(selected.workspace, [
    { path: "README.md", content: "Hello" },
  ]);
  await importFolder(
    selected.workspace,
    [{ path: "src/index.js", content: "console.log('hello')" }],
    false,
  );
  assert.deepEqual(await exportFolder(selected.workspace), {
    files: [
      { path: "README.md", content: "Hello" },
      { path: "src/index.js", content: "console.log('hello')" },
    ],
    truncated: false,
  });
  await assert.rejects(
    importFolder(selected.workspace, [
      { path: "../escape.txt", content: "no" },
    ]),
    /workspace|protected|supported/,
  );
  await assert.rejects(
    importFolder(selected.workspace, [
      { path: "a.txt", content: "1" },
      { path: "a.txt", content: "2" },
    ]),
    /Duplicate/,
  );
  await assert.rejects(
    assertFolderWrite(
      selected.workspace,
      "large.txt",
      "x".repeat(MAX_FOLDER_TOTAL_BYTES + 1),
    ),
    /200 KB/,
  );
  await deleteImportedFolder(selected.workspace);
  await assert.rejects(fs.access(selected.workspace), { code: "ENOENT" });
});

test("folder API scopes file tools and streaming edits to the selected copy", async (t) => {
  const { base, config } = await apiServer(t);
  const initial = await fetch(`${base}/api/config`);
  const cookie = initial.headers.get("set-cookie")?.split(";")[0];
  const id = randomUUID();
  const headers = {
    "Content-Type": "application/json",
    Cookie: cookie,
    "X-Orbit-Folder": id,
  };
  t.after(() =>
    deleteImportedFolder(
      folderConfig(
        {
          ...config,
          workspace: path.join(config.workspace, cookie.split("=")[1]),
        },
        id,
      ).workspace,
    ),
  );
  const imported = await fetch(`${base}/api/workspace/import`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      files: [{ path: "README.md", content: "Hello from folder" }],
    }),
  });
  assert.equal(imported.status, 200);
  assert.deepEqual(await imported.json(), {
    folderId: id,
    files: 1,
    bytes: 17,
  });
  const listing = await fetch(`${base}/api/workspace`, { headers });
  assert.ok(
    (await listing.json()).entries.some((entry) => entry.path === "README.md"),
  );
  const defaultListing = await fetch(`${base}/api/workspace`, {
    headers: { Cookie: cookie },
  });
  assert.deepEqual(
    (await defaultListing.json()).entries.map((entry) => entry.path),
    ["README.md"],
  );
  const defaultRead = await fetch(`${base}/api/workspace/file?path=README.md`, {
    headers: { Cookie: cookie },
  });
  assert.match(
    (await defaultRead.json()).content,
    /Welcome to your Orbit workspace/,
  );
  const other = await fetch(`${base}/api/workspace`, {
    headers: { "X-Orbit-Folder": id },
  });
  assert.equal(other.status, 404);
  const stream = await fetch(`${base}/api/chat`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      mode: "agent",
      enabledTools: ["files"],
      messages: [
        {
          role: "user",
          content: 'Edit README.md: replace "Hello" with "Updated"',
        },
      ],
    }),
  });
  assert.equal(stream.status, 200);
  const parsed = events(await stream.text());
  const edit = parsed.find(
    (event) => event.type === "tool_end" && event.data.name === "edit_file",
  );
  assert.equal(edit.data.result.path, "README.md");
  assert.deepEqual(edit.data.changes, [
    { path: "README.md", content: "Updated from folder" },
  ]);
  const exported = await fetch(`${base}/api/workspace/export`, { headers });
  assert.deepEqual(await exported.json(), {
    files: [{ path: "README.md", content: "Updated from folder" }],
    truncated: false,
  });
  const removed = await fetch(`${base}/api/workspace/import`, {
    method: "DELETE",
    headers,
  });
  assert.equal(removed.status, 200);
  assert.equal((await fetch(`${base}/api/workspace`, { headers })).status, 404);
});

test("browser fallback reads only eligible text and preserves relative paths", async () => {
  const selected = await readDirectoryFiles([
    selectedFile("Project/README.md", "hello", "text/markdown"),
    selectedFile("Project/src/index.js", "console.log(1)", "text/javascript"),
    selectedFile("Project/.env", "secret"),
    selectedFile("Project/node_modules/pkg/index.js", "skip"),
    selectedFile("Project/image.png", "binary", "image/png"),
  ]);
  assert.equal(selected.name, "Project");
  assert.deepEqual(selected.files, [
    { path: "README.md", content: "hello" },
    { path: "src/index.js", content: "console.log(1)" },
  ]);
  assert.equal(selected.skipped, 3);
  assert.deepEqual(
    folderEntries(selected.files).map((entry) => entry.path),
    ["README.md", "src", "src/index.js"],
  );
  assert.equal(
    folderChunks(
      Array.from({ length: 30 }, (_, index) => ({
        path: `${index}.txt`,
        content: "x",
      })),
    ).length,
    1,
  );
  assert.equal(
    folderChunks(
      Array.from({ length: 20 }, (_, index) => ({
        path: `${index}.txt`,
        content: "\n".repeat(100_000),
      })),
    ).length,
    2,
  );
});

test("native directory handles read and write nested text files", async () => {
  const root = directory("Project", {
    "README.md": fileHandle("README.md", "hello"),
    ".env": fileHandle(".env", "secret"),
    src: directory("src", {
      "index.js": fileHandle("index.js", "console.log(1)"),
    }),
  });
  const selected = await readDirectoryHandle(root);
  assert.equal(selected.name, "Project");
  assert.deepEqual(selected.files, [
    { path: "README.md", content: "hello" },
    { path: "src/index.js", content: "console.log(1)" },
  ]);
  assert.equal(selected.skipped, 1);
  assert.equal(await readFolderFile(root, "README.md"), "hello");
  assert.equal(await readFolderFile(root, "missing.txt"), undefined);
  await writeFolderFile(root, "src/new.txt", "created");
  assert.equal(await readFolderFile(root, "src/new.txt"), "created");
  await assert.rejects(
    writeFolderFile(root, "../outside.txt", "bad"),
    /cannot write/,
  );
});

test("folder ZIP contains valid stored entries and UTF-8 names", async () => {
  const blob = zipFiles([
    { path: "hello.txt", content: "hello" },
    { path: "src/é.txt", content: "world" },
  ]);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(bytes.buffer);
  assert.equal(view.getUint32(0, true), 0x04034b50);
  assert.equal(view.getUint32(14, true), 0x3610a686);
  const centralOffset = view.getUint32(bytes.length - 6, true);
  assert.equal(view.getUint32(centralOffset + 16, true), 0x3610a686);
  assert.equal(view.getUint16(26, true), 9);
  assert.equal(
    new TextDecoder().decode(bytes.slice(30 + 9, 30 + 9 + 5)),
    "hello",
  );
  assert.equal(view.getUint32(bytes.length - 22, true), 0x06054b50);
  assert.equal(view.getUint16(bytes.length - 14, true), 2);
  assert.ok(new TextDecoder().decode(bytes).includes("src/é.txt"));
});

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  checkRelative,
  editFile,
  ensureWorkspace,
  listFiles,
  readFile,
  safePath,
  writeFile,
} from "../server/workspace.js";

async function temporary(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "orbit-test-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
}

test("workspace is seeded once and file operations stay in it", async (t) => {
  const root = await temporary(t);
  await ensureWorkspace(root);
  assert.match((await readFile(root, "README.md")).content, /Orbit workspace/);
  await writeFile(root, "folder/note.txt", "hello world");
  assert.equal(
    (await readFile(root, "folder/note.txt")).content,
    "hello world",
  );
  assert.deepEqual(
    (await listFiles(root)).entries.map((entry) => entry.path),
    ["folder", "folder/note.txt", "README.md"],
  );
  await editFile(root, "folder/note.txt", "world", "Orbit");
  assert.equal(
    (await readFile(root, "folder/note.txt")).content,
    "hello Orbit",
  );
  await ensureWorkspace(root);
  assert.equal(
    (await readFile(root, "folder/note.txt")).content,
    "hello Orbit",
  );
});

test("workspace rejects traversal, sensitive paths, and symlinks outside it", async (t) => {
  const parent = await temporary(t);
  const root = path.join(parent, "safe");
  await fs.mkdir(root);
  await fs.writeFile(path.join(parent, "private.txt"), "secret");
  await fs.symlink(parent, path.join(root, "outside"));
  assert.throws(() => checkRelative("../private.txt"), /inside/);
  assert.throws(() => checkRelative("/etc/passwd"), /inside/);
  assert.throws(() => checkRelative(".git/config"), /protected/);
  assert.throws(() => checkRelative(".env.local"), /protected/);
  await assert.rejects(safePath(root, "outside/private.txt"), /Symlinks/);
  await assert.rejects(readFile(root, "missing.txt"), /ENOENT/);
});

test("editing requires a single exact match", async (t) => {
  const root = await temporary(t);
  await writeFile(root, "note.txt", "same same");
  await assert.rejects(
    editFile(root, "note.txt", "same", "new"),
    /more than once/,
  );
  await assert.rejects(
    editFile(root, "note.txt", "missing", "new"),
    /not found/,
  );
});

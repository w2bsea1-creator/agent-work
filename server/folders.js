import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { createHash } from "node:crypto";
import { checkRelative, listFiles, readFile, writeFile } from "./workspace.js";

export const MAX_FOLDER_FILES = 200;
export const MAX_FOLDER_FILE_BYTES = 200_000;
export const MAX_FOLDER_TOTAL_BYTES = 3_000_000;
const FOLDER_ID =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const SKIPPED = new Set([
  ".git",
  ".svn",
  ".hg",
  "node_modules",
  ".next",
  ".nuxt",
  ".venv",
  "venv",
  "dist",
  "build",
  "coverage",
  ".cache",
  ".turbo",
  ".output",
  ".ssh",
  ".aws",
  ".azure",
  "credentials",
  ".orbit-import.json",
]);
const BINARY = new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "avif",
  "ico",
  "bmp",
  "pdf",
  "zip",
  "tar",
  "gz",
  "br",
  "7z",
  "rar",
  "mp3",
  "mp4",
  "wav",
  "ogg",
  "mov",
  "avi",
  "woff",
  "woff2",
  "ttf",
  "otf",
  "eot",
  "exe",
  "dll",
  "so",
  "dylib",
  "sqlite",
  "db",
  "bin",
  "class",
  "pyc",
  "pyo",
  "wasm",
  "dmg",
  "iso",
  "apk",
  "aab",
  "jar",
]);

export function validateFolderId(value) {
  if (typeof value !== "string" || !FOLDER_ID.test(value))
    throw new Error("Invalid folder session.");
  return value.toLowerCase();
}

export function folderConfig(config, folderId) {
  const id = validateFolderId(folderId);
  const scope = createHash("sha256")
    .update(path.resolve(config.workspace))
    .digest("hex")
    .slice(0, 24);
  return {
    ...config,
    folderId: id,
    workspace: path.join(os.tmpdir(), "orbit-folders", scope, id),
    workspaceLabel: "selected folder",
  };
}

export function folderPath(value) {
  const relative = checkRelative(value);
  const parts = relative.split("/");
  if (
    parts.some(
      (part) =>
        !part ||
        part === "." ||
        part === ".." ||
        SKIPPED.has(part.toLowerCase()),
    )
  )
    throw new Error("This folder path is not supported or is protected.");
  if (BINARY.has(parts.at(-1).split(".").at(-1).toLowerCase()))
    throw new Error("Binary files are not supported in folder access.");
  return relative;
}

export async function importFolder(root, files, reset = true) {
  if (!Array.isArray(files) || files.length > MAX_FOLDER_FILES)
    throw new Error(`Choose at most ${MAX_FOLDER_FILES} text files.`);
  const seen = new Set();
  let total = 0;
  const validated = files.map((file) => {
    if (
      !file ||
      typeof file.path !== "string" ||
      typeof file.content !== "string"
    )
      throw new Error("Each folder file needs a path and text content.");
    const relative = folderPath(file.path);
    if (seen.has(relative))
      throw new Error(`Duplicate folder path: ${relative}`);
    seen.add(relative);
    if (file.content.includes("\0"))
      throw new Error(`${relative} is not a UTF-8 text file.`);
    const bytes = Buffer.byteLength(file.content);
    if (bytes > MAX_FOLDER_FILE_BYTES)
      throw new Error(`${relative} is larger than 200 KB.`);
    total += bytes;
    if (total > MAX_FOLDER_TOTAL_BYTES)
      throw new Error("The selected folder exceeds the 3 MB text limit.");
    return { path: relative, content: file.content };
  });
  await fs.mkdir(path.dirname(root), { recursive: true });
  if (reset) {
    const temporary = await fs.mkdtemp(
      path.join(path.dirname(root), ".import-"),
    );
    try {
      for (const file of validated)
        await writeFile(temporary, file.path, file.content);
      await fs.rm(root, { recursive: true, force: true });
      await fs.rename(temporary, root);
    } finally {
      await fs.rm(temporary, { recursive: true, force: true });
    }
  } else {
    await fs.mkdir(root, { recursive: true });
    const existing = await listFiles(root, ".", 6, { folder: true });
    const sizes = new Map();
    for (const entry of existing.entries.filter(
      (entry) => entry.type === "file",
    ))
      sizes.set(entry.path, (await fs.stat(path.join(root, entry.path))).size);
    let combined = [...sizes.values()].reduce((sum, size) => sum + size, 0);
    for (const file of validated) {
      const size = Buffer.byteLength(file.content);
      if (sizes.has(file.path)) combined -= sizes.get(file.path);
      else if (sizes.size >= MAX_FOLDER_FILES)
        throw new Error(`Choose at most ${MAX_FOLDER_FILES} text files.`);
      sizes.set(file.path, size);
      combined += size;
      if (combined > MAX_FOLDER_TOTAL_BYTES)
        throw new Error("The selected folder exceeds the 3 MB text limit.");
    }
    for (const file of validated)
      await writeFile(root, file.path, file.content);
  }
  return { files: validated.length, bytes: total };
}

export async function exportFolder(root) {
  const listing = await listFiles(root, ".", 6, { folder: true });
  const files = [];
  let bytes = 0;
  for (const entry of listing.entries) {
    if (entry.type !== "file") continue;
    if (files.length >= MAX_FOLDER_FILES) return { files, truncated: true };
    let data;
    try {
      data = await readFile(root, entry.path);
    } catch (error) {
      if (/too large/i.test(error.message)) return { files, truncated: true };
      throw error;
    }
    if (data.content.includes("\0")) continue;
    if (bytes + data.size > MAX_FOLDER_TOTAL_BYTES)
      return { files, truncated: true };
    bytes += data.size;
    files.push({ path: data.path, content: data.content });
  }
  files.sort((left, right) => left.path.localeCompare(right.path));
  return { files, truncated: listing.truncated };
}

export async function assertFolderWrite(root, relative, content) {
  folderPath(relative);
  if (content.includes("\0"))
    throw new Error("Folder access supports UTF-8 text only.");
  const size = Buffer.byteLength(content);
  if (size > MAX_FOLDER_FILE_BYTES)
    throw new Error("File content is too large (200 KB limit).");
  const listing = await listFiles(root, ".", 6, { folder: true });
  const entries = listing.entries.filter((entry) => entry.type === "file");
  const existing = entries.find((entry) => entry.path === relative);
  if (!existing && entries.length >= MAX_FOLDER_FILES)
    throw new Error(
      `The folder has reached the ${MAX_FOLDER_FILES}-file limit.`,
    );
  let total = size;
  for (const entry of entries) {
    if (entry.path === relative) continue;
    const stat = await fs.stat(path.join(root, entry.path));
    total += stat.size;
    if (total > MAX_FOLDER_TOTAL_BYTES)
      throw new Error("The selected folder exceeds the 3 MB text limit.");
  }
}

export async function deleteImportedFolder(root) {
  await fs.rm(root, { recursive: true, force: true });
}

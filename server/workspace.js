import fs from "node:fs/promises";
import path from "node:path";

const HIDDEN = new Set([
  ".git",
  ".env",
  ".ssh",
  ".aws",
  ".azure",
  ".config",
  ".npmrc",
  ".netrc",
  "credentials",
  ".orbit-import.json",
  "node_modules",
  ".venv",
  ".next",
  "dist",
  "coverage",
]);
const MAX_FILE = 200_000;
const MAX_ENTRIES = 200;
const FOLDER_SKIPPED = new Set([
  ".svn",
  ".hg",
  ".nuxt",
  "venv",
  "build",
  ".cache",
  ".turbo",
  ".output",
]);

function isSensitive(value) {
  return value
    .split(/[\\/]/)
    .some(
      (part) =>
        HIDDEN.has(part.toLowerCase()) ||
        part.toLowerCase().startsWith(".env.") ||
        /(?:^|[._-])(credentials|private[._-]?key)(?:$|[._-])/i.test(part),
    );
}

export function checkRelative(value) {
  if (typeof value !== "string" || !value.trim())
    throw new Error("A relative workspace path is required.");
  if (
    value.includes("\0") ||
    path.isAbsolute(value) ||
    /^[A-Za-z]:/.test(value) ||
    value.split(/[\\/]/).includes("..")
  )
    throw new Error("Paths must stay inside the workspace.");
  if (isSensitive(value)) throw new Error("This path is protected.");
  return value.replaceAll("\\", "/");
}

export async function ensureWorkspace(root) {
  await fs.mkdir(root, { recursive: true });
  const readme = path.join(root, "README.md");
  try {
    await fs.access(readme);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    try {
      await fs.writeFile(
        readme,
        "# Welcome to your Orbit workspace\n\nThis is a safe place for your agent to read, write and experiment.\n\nTry asking Orbit to list files, create a note, or build a small website.\n",
        { flag: "wx" },
      );
    } catch (writeError) {
      if (writeError.code !== "EEXIST") throw writeError;
    }
  }
}

async function nearestReal(target) {
  let current = target;
  while (true) {
    try {
      return { real: await fs.realpath(current), current };
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      const parent = path.dirname(current);
      if (parent === current) throw error;
      current = parent;
    }
  }
}

export async function safePath(root, value = ".") {
  const relative = checkRelative(value);
  const base = await fs.realpath(root);
  const target = path.resolve(base, relative);
  if (target !== base && !target.startsWith(`${base}${path.sep}`))
    throw new Error("Paths must stay inside the workspace.");
  const { real, current } = await nearestReal(target);
  const resolved = path.resolve(real, path.relative(current, target));
  if (resolved !== base && !resolved.startsWith(`${base}${path.sep}`))
    throw new Error("Symlinks cannot leave the workspace.");
  return { target, relative: path.relative(base, target) || "." };
}

export async function listFiles(
  root,
  requested = ".",
  depth = 2,
  { folder = false } = {},
) {
  const { target, relative } = await safePath(root, requested);
  const maxDepth = Math.min(Math.max(Number(depth) || 1, 1), folder ? 6 : 5);
  const maxEntries = folder ? 1200 : MAX_ENTRIES;
  const results = [];
  async function walk(directory, prefix, level) {
    if (level > maxDepth || results.length >= maxEntries) return;
    const entries = await fs.readdir(directory, { withFileTypes: true });
    entries.sort(
      (a, b) =>
        Number(b.isDirectory()) - Number(a.isDirectory()) ||
        a.name.localeCompare(b.name),
    );
    for (const entry of entries) {
      if (results.length >= maxEntries) break;
      if (
        isSensitive(entry.name) ||
        (folder && FOLDER_SKIPPED.has(entry.name.toLowerCase())) ||
        (entry.name.startsWith(".") &&
          (!folder ||
            ![
              ".gitignore",
              ".editorconfig",
              ".prettierrc",
              ".eslintrc",
              ".github",
            ].includes(entry.name)))
      )
        continue;
      const file = prefix === "." ? entry.name : `${prefix}/${entry.name}`;
      const item = {
        path: file,
        type: entry.isDirectory()
          ? "directory"
          : entry.isSymbolicLink()
            ? "symlink"
            : "file",
      };
      results.push(item);
      if (entry.isDirectory() && level < maxDepth)
        await walk(path.join(directory, entry.name), file, level + 1);
    }
  }
  await walk(target, relative, 1);
  return {
    path: relative,
    entries: results,
    truncated: results.length >= maxEntries,
  };
}

export async function readFile(root, value) {
  const { target, relative } = await safePath(root, value);
  const stat = await fs.stat(target);
  if (!stat.isFile()) throw new Error("This path is not a file.");
  if (stat.size > MAX_FILE)
    throw new Error("File is too large to preview (200 KB limit).");
  return {
    path: relative,
    content: await fs.readFile(target, "utf8"),
    size: stat.size,
  };
}

export async function writeFile(root, value, content, validate) {
  if (typeof content !== "string")
    throw new Error("File content must be text.");
  if (Buffer.byteLength(content) > MAX_FILE)
    throw new Error("File content is too large (200 KB limit).");
  const { target, relative } = await safePath(root, value);
  if (validate) await validate(relative, content);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, content, "utf8");
  return {
    path: relative,
    bytes: Buffer.byteLength(content),
    message: `Saved ${relative}`,
  };
}

export async function editFile(root, value, oldText, newText, validate) {
  if (typeof oldText !== "string" || !oldText || typeof newText !== "string")
    throw new Error("Provide nonempty old_text and replacement new_text.");
  const { target, relative } = await safePath(root, value);
  const file = await readFile(root, value);
  const matches = file.content.split(oldText).length - 1;
  if (matches !== 1)
    throw new Error(
      matches === 0
        ? "The text to replace was not found."
        : "The text to replace appears more than once; provide more context.",
    );
  const updated = file.content.replace(oldText, () => newText);
  if (Buffer.byteLength(updated) > MAX_FILE)
    throw new Error("File content is too large (200 KB limit).");
  if (validate) await validate(relative, updated);
  await fs.writeFile(target, updated, "utf8");
  return { path: relative, message: `Updated ${relative}` };
}

export function publicPathError(error) {
  return error.code === "ENOENT"
    ? new Error("That file or folder does not exist.")
    : error;
}

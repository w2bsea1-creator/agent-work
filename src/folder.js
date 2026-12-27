export const MAX_FOLDER_FILES = 200;
export const MAX_FOLDER_FILE_BYTES = 200_000;
export const MAX_FOLDER_TOTAL_BYTES = 3_000_000;

const skippedDirectories = new Set([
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
const binaryExtensions = new Set([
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
const textExtensions = new Set([
  "txt",
  "md",
  "markdown",
  "json",
  "js",
  "jsx",
  "ts",
  "tsx",
  "css",
  "scss",
  "html",
  "htm",
  "csv",
  "py",
  "yaml",
  "yml",
  "xml",
  "log",
  "svg",
  "sh",
  "bash",
  "toml",
  "ini",
  "conf",
  "sql",
  "go",
  "rs",
  "java",
  "c",
  "cpp",
  "h",
  "hpp",
  "php",
  "rb",
  "swift",
  "kt",
  "vue",
  "svelte",
  "env.example",
]);

export function folderId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(
    /[xy]/g,
    (character) => {
      const value = Math.floor(Math.random() * 16);
      return (character === "x" ? value : (value & 3) | 8).toString(16);
    },
  );
}

export function safeFolderPath(value) {
  if (
    typeof value !== "string" ||
    !value ||
    value.includes("\0") ||
    value.startsWith("/") ||
    /^[A-Za-z]:/.test(value)
  )
    return false;
  const parts = value.replaceAll("\\", "/").split("/");
  return !parts.some(
    (part) =>
      part === ".." ||
      part === "." ||
      !part ||
      skippedDirectories.has(part.toLowerCase()) ||
      part.toLowerCase() === ".env" ||
      part.toLowerCase().startsWith(".env.") ||
      part.toLowerCase() === ".orbit-import.json" ||
      /(?:^|[._-])(credentials|private[._-]?key)(?:$|[._-])/i.test(part),
  );
}

function skipPath(path) {
  return path
    .split("/")
    .some(
      (part) =>
        skippedDirectories.has(part.toLowerCase()) ||
        part.toLowerCase() === ".env" ||
        part.toLowerCase().startsWith(".env.") ||
        /(?:^|[._-])(credentials|private[._-]?key)(?:$|[._-])/i.test(part),
    );
}

function extension(name) {
  return name.split(".").at(-1)?.toLowerCase() || "";
}

async function readText(file) {
  if (binaryExtensions.has(extension(file.name))) return null;
  if (file.size > MAX_FOLDER_FILE_BYTES) return null;
  if (
    !file.type.startsWith("text/") &&
    !textExtensions.has(extension(file.name)) &&
    !["Dockerfile", "Makefile", "LICENSE", "README"].includes(file.name) &&
    file.type &&
    !file.type.includes("json") &&
    !file.type.includes("xml")
  )
    return null;
  try {
    const content = new TextDecoder("utf-8", { fatal: true }).decode(
      await file.arrayBuffer(),
    );
    return content.includes("\0") ? null : content;
  } catch {
    return null;
  }
}

export async function readDirectoryHandle(handle) {
  const files = [];
  let skipped = 0,
    bytes = 0,
    limit = false;
  async function walk(directory, prefix, depth) {
    if (limit) return;
    if (depth > 6) {
      skipped += 1;
      return;
    }
    for await (const [name, entry] of directory.entries()) {
      const relative = prefix ? `${prefix}/${name}` : name;
      if (skipPath(relative)) {
        skipped += 1;
        continue;
      }
      if (entry.kind === "directory") {
        try {
          await walk(entry, relative, depth + 1);
        } catch {
          skipped += 1;
        }
        continue;
      }
      if (entry.kind !== "file") continue;
      let file, content;
      try {
        file = await entry.getFile();
        content = await readText(file);
      } catch {
        skipped += 1;
        continue;
      }
      if (content === null) {
        skipped += 1;
        continue;
      }
      if (files.length >= MAX_FOLDER_FILES) {
        skipped += 1;
        limit = true;
        break;
      }
      const size = new TextEncoder().encode(content).byteLength;
      if (bytes + size > MAX_FOLDER_TOTAL_BYTES) {
        skipped += 1;
        limit = true;
        break;
      }
      files.push({ path: relative, content });
      bytes += size;
    }
  }
  await walk(handle, "", 0);
  return {
    name: handle.name || "Selected folder",
    files,
    skipped,
    bytes,
    limited: limit,
  };
}

export function folderEntries(files) {
  const entries = new Map();
  for (const file of files) {
    const parts = file.path.split("/");
    for (let index = 1; index < parts.length; index += 1) {
      const directory = parts.slice(0, index).join("/");
      entries.set(directory, { path: directory, type: "directory" });
    }
    entries.set(file.path, { path: file.path, type: "file" });
  }
  return Array.from(entries.values()).sort((left, right) =>
    left.path.localeCompare(right.path),
  );
}

export function folderChunks(files) {
  const chunks = [];
  let chunk = [],
    size = 0;
  const encoder = new TextEncoder();
  for (const file of files) {
    const bytes = encoder.encode(JSON.stringify(file)).byteLength + 1;
    if (
      chunk.length &&
      (size + bytes > 3_000_000 || chunk.length >= MAX_FOLDER_FILES)
    ) {
      chunks.push(chunk);
      chunk = [];
      size = 0;
    }
    chunk.push(file);
    size += bytes;
  }
  if (chunk.length || !chunks.length) chunks.push(chunk);
  return chunks;
}

export async function readDirectoryFiles(fileList) {
  const selected = Array.from(fileList || []);
  const first =
    selected.find((file) => file.webkitRelativePath)?.webkitRelativePath ||
    selected[0]?.name ||
    "";
  const name = first.includes("/") ? first.split("/")[0] : "Imported folder";
  const files = [];
  let skipped = 0,
    bytes = 0;
  for (const file of selected) {
    const raw = file.webkitRelativePath || file.name;
    const parts = raw.split("/");
    const relative = parts.length > 1 ? parts.slice(1).join("/") : parts[0];
    if (!safeFolderPath(relative)) {
      skipped += 1;
      continue;
    }
    let content;
    try {
      content = await readText(file);
    } catch {
      skipped += 1;
      continue;
    }
    if (content === null) {
      skipped += 1;
      continue;
    }
    if (files.length >= MAX_FOLDER_FILES) {
      skipped += 1;
      continue;
    }
    const size = new TextEncoder().encode(content).byteLength;
    if (bytes + size > MAX_FOLDER_TOTAL_BYTES) {
      skipped += 1;
      continue;
    }
    files.push({ path: relative, content });
    bytes += size;
  }
  return {
    name,
    files,
    skipped,
    bytes,
    limited:
      files.length >= MAX_FOLDER_FILES || bytes >= MAX_FOLDER_TOTAL_BYTES,
  };
}

export async function readFolderFile(rootHandle, relative) {
  if (!rootHandle || !safeFolderPath(relative))
    throw new Error("The selected folder cannot read this path.");
  const parts = relative.split("/");
  let directory = rootHandle;
  try {
    for (const part of parts.slice(0, -1))
      directory = await directory.getDirectoryHandle(part);
    const handle = await directory.getFileHandle(parts.at(-1));
    const file = await handle.getFile();
    if (file.size > MAX_FOLDER_FILE_BYTES) return null;
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(
        await file.arrayBuffer(),
      );
    } catch {
      return null;
    }
  } catch (error) {
    if (error.name === "NotFoundError") return undefined;
    throw error;
  }
}

export async function writeFolderFile(rootHandle, relative, content) {
  if (
    !rootHandle ||
    !safeFolderPath(relative) ||
    binaryExtensions.has(extension(relative))
  )
    throw new Error("The selected folder cannot write this path.");
  const parts = relative.split("/");
  let directory = rootHandle;
  for (const part of parts.slice(0, -1))
    directory = await directory.getDirectoryHandle(part, { create: true });
  const file = await directory.getFileHandle(parts.at(-1), { create: true });
  const writable = await file.createWritable();
  await writable.write(content);
  await writable.close();
}

export function downloadText(name, content) {
  downloadBlob(
    name.split("/").at(-1) || "file.txt",
    new Blob([content], { type: "text/plain;charset=utf-8" }),
  );
}

function downloadBlob(name, blob) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const crcTable = Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1)
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});
function crc32(bytes) {
  let value = 0xffffffff;
  for (const byte of bytes)
    value = crcTable[(value ^ byte) & 255] ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}

export function zipFiles(files) {
  const encoder = new TextEncoder();
  const chunks = [],
    directory = [];
  let offset = 0,
    directorySize = 0;
  for (const file of files) {
    if (!safeFolderPath(file.path)) continue;
    const name = encoder.encode(file.path),
      content = encoder.encode(file.content),
      checksum = crc32(content);
    const header = new Uint8Array(30 + name.length),
      view = new DataView(header.buffer);
    view.setUint32(0, 0x04034b50, true);
    view.setUint16(4, 20, true);
    view.setUint16(6, 0x0800, true);
    view.setUint16(8, 0, true);
    view.setUint16(12, 0x21, true);
    view.setUint32(14, checksum, true);
    view.setUint32(18, content.length, true);
    view.setUint32(22, content.length, true);
    view.setUint16(26, name.length, true);
    header.set(name, 30);
    chunks.push(header, content);
    const central = new Uint8Array(46 + name.length),
      centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint16(8, 0x0800, true);
    centralView.setUint16(10, 0, true);
    centralView.setUint16(14, 0x21, true);
    centralView.setUint32(16, checksum, true);
    centralView.setUint32(20, content.length, true);
    centralView.setUint32(24, content.length, true);
    centralView.setUint16(28, name.length, true);
    centralView.setUint32(42, offset, true);
    central.set(name, 46);
    directory.push(central);
    directorySize += central.length;
    offset += header.length + content.length;
  }
  const end = new Uint8Array(22),
    endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(8, directory.length, true);
  endView.setUint16(10, directory.length, true);
  endView.setUint32(12, directorySize, true);
  endView.setUint32(16, offset, true);
  return new Blob([...chunks, ...directory, end], { type: "application/zip" });
}

export function downloadFolder(name, files) {
  const safe = name.replace(/[<>:"/\\|?*]/g, "_").trim() || "orbit-folder";
  downloadBlob(`${safe}.zip`, zipFiles(files));
}

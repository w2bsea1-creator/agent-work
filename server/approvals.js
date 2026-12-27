import {
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import fs from "node:fs/promises";
import { gzipSync, gunzipSync } from "node:zlib";
import { folderPath } from "./folders.js";
import { safePath } from "./workspace.js";
import { parseSafeCommand } from "./tools.js";

const fallbackKey = randomBytes(32);
const maxToken = 750_000;
const lifetime = 2 * 60 * 60 * 1000;

function hash(value) {
  return createHash("sha256").update(value).digest("hex");
}

export function approvalContext(config, messages, mode, enabled) {
  const latest = [...messages]
    .reverse()
    .find((message) => message.role === "user");
  return hash(
    JSON.stringify([
      config.folderId || config.workspace,
      latest?.content || "",
      mode,
      [...enabled].sort(),
    ]),
  );
}

function key(config) {
  return config.approvalKey || fallbackKey;
}

function signature(value, config) {
  return createHmac("sha256", key(config)).update(value).digest("base64url");
}

function compactHistory(history, limit) {
  const copy = history.map((message) => ({ ...message }));
  for (const message of copy) {
    if (
      message.role === "tool" &&
      typeof message.content === "string" &&
      message.content.length > limit
    ) {
      message.content = `${message.content.slice(0, limit)}\n[Earlier tool output shortened for continuation.]`;
    }
  }
  return copy;
}

export function issueContinuation(value, config) {
  const data = { ...value, expires: Date.now() + lifetime };
  let encoded;
  for (const limit of [null, 24_000, 8_000, 2_000]) {
    const candidate =
      limit && data.history
        ? { ...data, history: compactHistory(data.history, limit) }
        : data;
    encoded = gzipSync(Buffer.from(JSON.stringify(candidate))).toString(
      "base64url",
    );
    if (encoded.length <= maxToken) break;
  }
  if (encoded.length > maxToken)
    throw new Error(
      "This approval is too large to continue safely. Start a new, smaller task.",
    );
  return `${encoded}.${signature(encoded, config)}`;
}

export function verifyContinuation(value, config) {
  if (
    !value ||
    typeof value.token !== "string" ||
    value.token.length > maxToken + 100 ||
    !["approve", "deny"].includes(value.decision)
  )
    throw new Error("Invalid approval decision.");
  const [encoded, supplied, extra] = value.token.split(".");
  if (!encoded || !supplied || extra)
    throw new Error("Invalid approval token.");
  const expected = Buffer.from(signature(encoded, config));
  const actual = Buffer.from(supplied);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
    throw new Error("This approval is no longer valid. Start the task again.");
  let data;
  try {
    data = JSON.parse(gunzipSync(Buffer.from(encoded, "base64url")).toString());
  } catch {
    throw new Error("This approval is no longer valid. Start the task again.");
  }
  if (data.expires < Date.now())
    throw new Error("This approval expired. Start the task again.");
  if (data.action?.id !== value.id)
    throw new Error("This approval does not match the requested action.");
  return data;
}

function fingerprint(name, args) {
  return hash(JSON.stringify([name, args]));
}

export async function approvalFor(name, args = {}, config) {
  if (name === "write_file") {
    if (typeof args.path !== "string" || typeof args.content !== "string")
      return null;
    const relative = config.folderId ? folderPath(args.path) : args.path;
    const { target, relative: normalized } = await safePath(
      config.workspace,
      relative,
    );
    let stat;
    try {
      stat = await fs.stat(target);
    } catch (error) {
      if (error.code === "ENOENT") return null;
      throw error;
    }
    if (!stat.isFile()) return null;
    let existingHash;
    if (stat.size <= 200_000) existingHash = hash(await fs.readFile(target));
    else existingHash = `${stat.size}:${stat.mtimeMs}`;
    return {
      id: randomUUID(),
      kind: "overwrite",
      name,
      target: normalized,
      title: `Overwrite ${normalized}?`,
      description:
        "This will replace the entire existing file. The previous contents will not be kept automatically.",
      fingerprint: fingerprint(name, args),
      existingHash,
      preview: args.content.slice(0, 240),
      previewTruncated: args.content.length > 240,
    };
  }
  if (
    name === "run_command" &&
    config.allowShell &&
    typeof args.command === "string" &&
    args.command.trim()
  ) {
    try {
      parseSafeCommand(args.command);
      return null;
    } catch {
      /* unrestricted commands require approval */
    }
    return {
      id: randomUUID(),
      kind: "shell",
      name,
      target: args.command,
      title: "Run an unrestricted command?",
      description:
        "Unrestricted shell access is enabled. This command could change files or access other resources; only approve it if you trust it.",
      fingerprint: fingerprint(name, args),
    };
  }
  return null;
}

export function approvalMatches(action, previous) {
  return (
    action &&
    previous &&
    action.kind === previous.kind &&
    action.name === previous.name &&
    action.target === previous.target &&
    action.fingerprint === previous.fingerprint &&
    action.existingHash === previous.existingHash
  );
}

export class ApprovalRequired extends Error {
  constructor(action, changed = false) {
    super("Approval required.");
    this.action = action;
    this.changed = changed;
  }
}

export class ApprovalDenied extends Error {
  constructor(action) {
    super(`Skipped ${action.target}. No changes were made by that action.`);
    this.action = action;
  }
}

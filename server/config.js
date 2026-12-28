import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import "dotenv/config";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function getConfig(env = process.env) {
  const requested = String(env.AI_PROVIDER || "")
    .trim()
    .toLowerCase();
  const claudeKey = env.ANTHROPIC_API_KEY || env.CLAUDE_API_KEY || "";
  const claudeBase = env.ANTHROPIC_BASE_URL || env.CLAUDE_BASE_URL || "";
  const openAIKey = env.AI_API_KEY || env.OPENAI_API_KEY || "";
  const anthropic =
    ["anthropic", "claude"].includes(requested) ||
    (!requested &&
      Boolean(claudeKey || claudeBase) &&
      !env.OPENAI_API_KEY &&
      !env.AI_API_KEY);
  const key = anthropic ? claudeKey || env.AI_API_KEY || "" : openAIKey;
  const customBase = anthropic
    ? claudeBase || env.AI_BASE_URL || ""
    : env.AI_BASE_URL || env.OPENAI_BASE_URL || "";
  const baseURL = (
    customBase ||
    (anthropic ? "https://api.anthropic.com/v1" : "https://api.openai.com/v1")
  ).replace(/\/$/, "");
  const model = anthropic
    ? env.ANTHROPIC_MODEL ||
      env.CLAUDE_MODEL ||
      env.AI_MODEL ||
      "claude-sonnet-5-6"
    : env.AI_MODEL || env.OPENAI_MODEL || "gpt-4o-mini";
  const serverless =
    env.VERCEL === "1" || env.VERCEL === "true" || Boolean(env.VERCEL_ENV);
  const requestedImageProvider = String(env.ORBIT_IMAGE_PROVIDER || "auto")
    .trim()
    .toLowerCase();
  const imageProvider = [
    "auto",
    "offline",
    "pollinations",
    "comfyui",
    "automatic1111",
    "openai",
  ].includes(requestedImageProvider)
    ? requestedImageProvider
    : "auto";
  const imageBaseURL = String(env.ORBIT_IMAGE_BASE_URL || "")
    .trim()
    .replace(/\/$/, "");
  const pollinationsKey = String(
    env.POLLINATIONS_API_KEY || env.POLLINATIONS_KEY || "",
  ).trim();
  const explicitImageKey = String(env.ORBIT_IMAGE_API_KEY || "").trim();
  const imageApiKey =
    (imageProvider === "pollinations"
      ? pollinationsKey || explicitImageKey
      : "") ||
    (imageProvider === "auto" && !imageBaseURL
      ? pollinationsKey || explicitImageKey || env.OPENAI_API_KEY || ""
      : imageProvider === "openai"
        ? explicitImageKey || env.OPENAI_API_KEY || ""
        : explicitImageKey);
  const resolvedImageProvider =
    imageProvider === "auto" && !imageBaseURL && pollinationsKey
      ? "pollinations"
      : imageProvider;
  const imageTimeout = Number(env.ORBIT_IMAGE_TIMEOUT);
  return {
    port: Number(env.PORT || 3000),
    root,
    workspace: env.AGENT_WORKSPACE
      ? path.resolve(env.AGENT_WORKSPACE)
      : serverless
        ? path.join(os.tmpdir(), "orbit-workspace")
        : path.join(root, "data", "workspace"),
    serverless,
    model,
    apiKey: key,
    baseURL,
    provider:
      key || customBase ? (anthropic ? "anthropic" : "openai") : "local",
    anthropicVersion: env.ANTHROPIC_VERSION || "2023-06-01",
    live: Boolean(key || customBase),
    freeChat: !["false", "0", "off", "no"].includes(
      String(env.ORBIT_FREE_CHAT || "true")
        .trim()
        .toLowerCase(),
    ),
    imageProvider: resolvedImageProvider,
    imageBaseURL,
    imageApiKey,
    imageModel: String(env.ORBIT_IMAGE_MODEL || "").trim(),
    imageAnimationModel: String(env.ORBIT_IMAGE_ANIMATION_MODEL || "").trim(),
    imageTimeout:
      Number.isFinite(imageTimeout) && imageTimeout > 0
        ? imageTimeout
        : serverless
          ? 45_000
          : 90_000,
    imageFallback: !["false", "0", "off", "no"].includes(
      String(env.ORBIT_IMAGE_FALLBACK || "true")
        .trim()
        .toLowerCase(),
    ),
    searchKey: env.TAVILY_API_KEY || "",
    githubToken: env.GITHUB_TOKEN || "",
    allowShell: env.AGENT_ALLOW_SHELL === "true" && !serverless,
  };
}

export const toolGroups = [
  {
    id: "files",
    name: "Files",
    description: "Read, write and edit files in your workspace.",
    icon: "files",
  },
  {
    id: "terminal",
    name: "Terminal",
    description: "Run safe commands and check project output.",
    icon: "terminal",
  },
  {
    id: "web",
    name: "Web search",
    description: "Find current information from across the web.",
    icon: "web",
  },
  {
    id: "github",
    name: "GitHub",
    description: "Look up public repositories and issues.",
    icon: "github",
  },
  {
    id: "images",
    name: "Images",
    description: "Generate and download images directly in chat.",
    icon: "images",
  },
];

export function publicConfig(config) {
  return {
    mode: config.live ? "live" : "local",
    provider: config.provider || (config.live ? "openai" : "local"),
    model: config.model,
    freeChat: Boolean(config.freeChat),
    imageProvider: config.imageProvider || "auto",
    imageAvailable: true,
    imageBackendConfigured: Boolean(
      config.imageBaseURL ||
        config.imageApiKey ||
        ["offline", "comfyui", "automatic1111", "openai"].includes(
          config.imageProvider,
        ),
    ),
    imageFallback: config.imageFallback !== false,
    workspace:
      config.workspaceLabel || path.basename(config.workspace) || "workspace",
    workspacePersistent: !config.serverless,
    tools: toolGroups.map((group) => ({
      ...group,
      available: group.id !== "web" || Boolean(config.searchKey),
      setup: group.id === "web" && !config.searchKey ? "TAVILY_API_KEY" : null,
    })),
  };
}

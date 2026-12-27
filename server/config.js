import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import "dotenv/config";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function getConfig(env = process.env) {
  const key = env.AI_API_KEY || env.OPENAI_API_KEY || "";
  const customBase = env.AI_BASE_URL || env.OPENAI_BASE_URL || "";
  const baseURL = (customBase || "https://api.openai.com/v1").replace(
    /\/$/,
    "",
  );
  const model = env.AI_MODEL || env.OPENAI_MODEL || "gpt-4o-mini";
  const serverless =
    env.VERCEL === "1" || env.VERCEL === "true" || Boolean(env.VERCEL_ENV);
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
    live: Boolean(key || customBase),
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
];

export function publicConfig(config) {
  return {
    mode: config.live ? "live" : "local",
    model: config.model,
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

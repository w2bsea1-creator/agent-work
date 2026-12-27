import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { randomUUID } from "node:crypto";
import { getConfig, publicConfig } from "../server/config.js";
import { validateRequest, runAgent } from "../server/agent.js";
import { ensureWorkspace } from "../server/workspace.js";
import {
  deleteImportedFolder,
  folderConfig,
  importFolder,
} from "../server/folders.js";
import { parseSafeCommand, runCommand, modelTools } from "../server/tools.js";

async function temporary(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "orbit-agent-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await ensureWorkspace(root);
  return root;
}

function events() {
  const items = [];
  return { items, emit: (type, data) => items.push({ type, data }) };
}

test("request validation and public configuration never expose secrets", () => {
  assert.throws(
    () =>
      validateRequest({
        mode: "bad",
        messages: [{ role: "user", content: "hello" }],
      }),
    /Mode/,
  );
  assert.throws(
    () => validateRequest({ mode: "agent", messages: [] }),
    /between/,
  );
  assert.throws(
    () =>
      validateRequest({
        mode: "agent",
        messages: [{ role: "assistant", content: "hi" }],
      }),
    /final/,
  );
  const config = getConfig({
    OPENAI_API_KEY: "secret",
    TAVILY_API_KEY: "another-secret",
    GITHUB_TOKEN: "third-secret",
  });
  assert.equal(config.live, true);
  assert.equal(JSON.stringify(publicConfig(config)).includes("secret"), false);
  assert.equal(publicConfig(getConfig({})).mode, "local");
});

test("safe command parser blocks shell and traversal", () => {
  assert.deepEqual(parseSafeCommand("ls -la"), ["ls", ["-la"]]);
  assert.deepEqual(parseSafeCommand("git status --short"), [
    "git",
    ["status", "--short"],
  ]);
  assert.throws(() => parseSafeCommand("ls && pwd"), /Shell operators/);
  assert.throws(() => parseSafeCommand("cat ../secret"), /inside/);
  assert.throws(() => parseSafeCommand("rm -rf ."), /not allowed/);
  assert.throws(() => parseSafeCommand("rg --hidden secret"), /not allowed/);
});

test("terminal runs safely in the configured directory", async (t) => {
  const root = await temporary(t);
  const output = await runCommand("pwd", {
    workspace: root,
    allowShell: false,
  });
  assert.equal(output.stdout, root);
  assert.equal(output.exit_code, 0);
  const list = await runCommand("ls", { workspace: root, allowShell: false });
  assert.match(list.stdout, /README.md/);
});

test("local agent emits real tool events and saves a file", async (t) => {
  const root = await temporary(t);
  const config = getConfig({ AGENT_WORKSPACE: root });
  const log = events();
  await runAgent({
    messages: [
      {
        role: "user",
        content: 'Create a file called notes.txt with content "Hello Orbit"',
      },
    ],
    mode: "agent",
    enabled: ["files"],
    config,
    emit: log.emit,
  });
  assert.deepEqual(
    log.items.map((event) => event.type),
    ["plan", "step", "tool_start", "tool_end", "token", "step"],
  );
  assert.equal(log.items[0].data.steps[0].title, "Create the requested file");
  assert.equal(log.items[2].data.name, "write_file");
  assert.equal(log.items[3].data.result.path, "notes.txt");
  assert.equal(
    await fs.readFile(path.join(root, "notes.txt"), "utf8"),
    "Hello Orbit",
  );
  assert.match(log.items[4].data.text, /Created/);
  assert.equal(log.items[5].data.status, "completed");
});

test("chat mode does not call local agent tools", async (t) => {
  const root = await temporary(t);
  const log = events();
  await runAgent({
    messages: [{ role: "user", content: "List files" }],
    mode: "chat",
    enabled: ["files"],
    config: getConfig({ AGENT_WORKSPACE: root }),
    emit: log.emit,
  });
  assert.equal(
    log.items.some((event) => event.type.startsWith("tool_")),
    false,
  );
});

test("local agent chains English instructions and reports actual results", async (t) => {
  const root = await temporary(t);
  const log = events();
  await runAgent({
    messages: [
      {
        role: "user",
        content:
          'Create a file called notes.txt with content "Hello Orbit" and then read notes.txt',
      },
    ],
    mode: "agent",
    enabled: ["files"],
    config: getConfig({ AGENT_WORKSPACE: root }),
    emit: log.emit,
  });
  assert.deepEqual(
    log.items
      .filter((event) => event.type === "tool_start")
      .map((event) => event.data.name),
    ["write_file", "read_file"],
  );
  assert.equal(
    await fs.readFile(path.join(root, "notes.txt"), "utf8"),
    "Hello Orbit",
  );
  assert.match(
    log.items
      .filter((event) => event.type === "token")
      .map((event) => event.data.text)
      .join(""),
    /Hello Orbit/,
  );
});

test("local agent returns an English plan without creating an unrequested file", async (t) => {
  const root = await temporary(t);
  const log = events();
  await runAgent({
    messages: [{ role: "user", content: "Help me make a project plan" }],
    mode: "agent",
    enabled: ["files"],
    config: getConfig({ AGENT_WORKSPACE: root }),
    emit: log.emit,
  });
  assert.equal(
    log.items.some((event) => event.type.startsWith("tool_")),
    false,
  );
  assert.match(
    log.items.find((event) => event.type === "token").data.text,
    /A simple project plan/,
  );
  assert.equal(log.items.at(-1).data.status, "completed");
  await assert.rejects(fs.access(path.join(root, "plan.md")), /ENOENT/);
});

test("local agent summarizes files and respects disabled tools", async (t) => {
  const root = await temporary(t);
  const log = events();
  await runAgent({
    messages: [{ role: "user", content: "Summarize README.md" }],
    mode: "agent",
    enabled: ["files"],
    config: getConfig({ AGENT_WORKSPACE: root }),
    emit: log.emit,
  });
  assert.equal(
    log.items.find((event) => event.type === "tool_start").data.name,
    "read_file",
  );
  assert.match(
    log.items.find((event) => event.type === "token").data.text,
    /File overview: README.md/,
  );
  const disabled = events();
  await runAgent({
    messages: [{ role: "user", content: "List files" }],
    mode: "agent",
    enabled: [],
    config: getConfig({ AGENT_WORKSPACE: root }),
    emit: disabled.emit,
  });
  assert.equal(
    disabled.items.some((event) => event.type.startsWith("tool_")),
    false,
  );
  assert.match(
    disabled.items.find((event) => event.type === "token").data.text,
    /disabled/,
  );
  assert.equal(disabled.items.at(-1).data.status, "blocked");
});

test("local agent reads selected folder text from Roman Urdu requests and answers in English", async (t) => {
  const root = await temporary(t);
  const config = folderConfig(
    getConfig({ AGENT_WORKSPACE: root }),
    randomUUID(),
  );
  t.after(() => deleteImportedFolder(config.workspace));
  await importFolder(config.workspace, [
    { path: "notes.txt", content: "Folder text from the user" },
    { path: "src/index.js", content: "console.log('selected folder')" },
  ]);
  const log = events();
  await runAgent({
    messages: [
      {
        role: "user",
        content: "yr jo folder add kiya hay na iss ka text yahan likh",
      },
    ],
    mode: "agent",
    enabled: ["files"],
    config,
    emit: log.emit,
  });
  assert.deepEqual(
    log.items
      .filter((event) => event.type === "tool_start")
      .map((event) => event.data.name),
    ["list_files", "read_file", "read_file"],
  );
  const output = log.items
    .filter((event) => event.type === "token")
    .map((event) => event.data.text)
    .join("");
  assert.match(output, /Folder text/);
  assert.match(output, /Folder text from the user/);
  assert.match(output, /selected folder/);
  assert.doesNotMatch(output, /I can carry out workspace tasks/);
});

test("local agent clearly asks for a folder when none is selected", async (t) => {
  const root = await temporary(t);
  const log = events();
  await runAgent({
    messages: [
      {
        role: "user",
        content: "yr jo folder add kiya hay na iss ka text yahan likh",
      },
    ],
    mode: "agent",
    enabled: ["files"],
    config: getConfig({ AGENT_WORKSPACE: root }),
    emit: log.emit,
  });
  assert.equal(
    log.items.some((event) => event.type.startsWith("tool_")),
    false,
  );
  const output = log.items.find((event) => event.type === "token").data.text;
  assert.match(output, /No folder is selected in this tab/);
  assert.match(output, /Open folder/);
  assert.doesNotMatch(output, /I can carry out workspace tasks/);
  assert.equal(
    log.items.findLast((event) => event.type === "step").data.status,
    "blocked",
  );
});

test("folder text previews are bounded and explicit list requests still list only", async (t) => {
  const root = await temporary(t);
  const config = folderConfig(
    getConfig({ AGENT_WORKSPACE: root }),
    randomUUID(),
  );
  t.after(() => deleteImportedFolder(config.workspace));
  await importFolder(config.workspace, [
    { path: "large.txt", content: "x".repeat(25_000) },
  ]);
  const preview = events();
  await runAgent({
    messages: [
      { role: "user", content: "Show the text from the selected folder" },
    ],
    mode: "agent",
    enabled: ["files"],
    config,
    emit: preview.emit,
  });
  const read = preview.items.find(
    (event) => event.type === "tool_end" && event.data.name === "read_file",
  );
  assert.equal(read.data.result.content.length, 18_000);
  assert.equal(read.data.result.truncated, true);
  assert.match(
    preview.items.find((event) => event.type === "token").data.text,
    /Text was shortened/,
  );
  const listing = events();
  await runAgent({
    messages: [{ role: "user", content: "List files in the folder" }],
    mode: "agent",
    enabled: ["files"],
    config,
    emit: listing.emit,
  });
  assert.deepEqual(
    listing.items
      .filter((event) => event.type === "tool_start")
      .map((event) => event.data.name),
    ["list_files"],
  );
});

test("model tool list reflects configuration and toggles", () => {
  const config = getConfig({});
  assert.equal(modelTools(config, ["files"]).length, 4);
  assert.equal(modelTools(config, ["web"]).length, 0);
  assert.equal(
    modelTools(getConfig({ TAVILY_API_KEY: "key" }), ["web"]).length,
    1,
  );
});

test("live agent loop calls a model and executes a requested tool", async (t) => {
  const root = await temporary(t);
  let calls = 0;
  const server = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString());
    assert.equal(body.model, "test-model");
    calls += 1;
    response.setHeader("Content-Type", "application/json");
    if (calls === 1) {
      assert.equal(body.tools[0].function.name, "list_files");
      response.end(
        JSON.stringify({
          choices: [
            {
              message: {
                role: "assistant",
                content: null,
                tool_calls: [
                  {
                    id: "call_1",
                    type: "function",
                    function: { name: "list_files", arguments: "{}" },
                  },
                ],
              },
            },
          ],
        }),
      );
    } else {
      assert.equal(body.messages.at(-1).role, "tool");
      assert.equal(body.messages.at(-1).tool_call_id, "call_1");
      response.end(
        JSON.stringify({
          choices: [
            {
              message: {
                role: "assistant",
                content: "I listed your workspace.",
              },
            },
          ],
        }),
      );
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const config = getConfig({
    AGENT_WORKSPACE: root,
    AI_BASE_URL: `http://127.0.0.1:${server.address().port}/v1`,
    AI_MODEL: "test-model",
  });
  const log = events();
  await runAgent({
    messages: [{ role: "user", content: "List files" }],
    mode: "agent",
    enabled: ["files"],
    config,
    emit: log.emit,
  });
  assert.equal(calls, 2);
  assert.deepEqual(
    log.items.map((event) => event.type),
    ["plan", "step", "tool_start", "tool_end", "token", "step"],
  );
  assert.equal(
    log.items.find((event) => event.type === "token").data.text,
    "I listed your workspace.",
  );
  assert.equal(log.items.at(-1).data.status, "completed");
});

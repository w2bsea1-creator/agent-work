import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { getConfig, publicConfig } from "../server/config.js";
import { anthropicRequest, anthropicResponse } from "../server/model.js";
import { runAgent } from "../server/agent.js";
import { ensureWorkspace } from "../server/workspace.js";

const tools = [
  {
    type: "function",
    function: {
      name: "list_files",
      description: "List files",
      parameters: { type: "object", properties: {} },
    },
  },
];

test("Claude configuration is opt-in and never exposes credentials", () => {
  const local = getConfig({});
  assert.equal(local.provider, "local");
  assert.equal(local.live, false);
  const claude = getConfig({ ANTHROPIC_API_KEY: "private-key" });
  assert.equal(claude.provider, "anthropic");
  assert.equal(claude.model, "claude-sonnet-5-6");
  assert.equal(claude.baseURL, "https://api.anthropic.com/v1");
  assert.equal(publicConfig(claude).provider, "anthropic");
  assert.doesNotMatch(JSON.stringify(publicConfig(claude)), /private-key/);
  assert.equal(
    getConfig({ OPENAI_API_KEY: "openai", ANTHROPIC_API_KEY: "claude" })
      .provider,
    "openai",
  );
  assert.equal(
    getConfig({ AI_PROVIDER: "anthropic", AI_API_KEY: "generic" }).provider,
    "anthropic",
  );
  assert.equal(
    getConfig({ CLAUDE_BASE_URL: "https://claude.example/v1" }).provider,
    "anthropic",
  );
  assert.equal(
    getConfig({ AI_PROVIDER: "openai", ANTHROPIC_API_KEY: "claude" }).live,
    false,
  );
});

test("Anthropic messages translate system, tools and grouped tool results", () => {
  const request = anthropicRequest(
    [
      { role: "system", content: "System" },
      { role: "user", content: "List files" },
      {
        role: "assistant",
        content: null,
        tool_calls: [
          { id: "one", function: { name: "list_files", arguments: "{}" } },
          {
            id: "two",
            function: { name: "list_files", arguments: '{"path":"src"}' },
          },
        ],
      },
      { role: "tool", tool_call_id: "one", content: "first" },
      { role: "tool", tool_call_id: "two", content: "second" },
    ],
    tools,
  );
  assert.equal(request.system, "System");
  assert.equal(request.tools[0].input_schema.type, "object");
  assert.deepEqual(
    request.messages[1].content.map((item) => item.type),
    ["tool_use", "tool_use"],
  );
  assert.deepEqual(request.messages[2], {
    role: "user",
    content: [
      { type: "tool_result", tool_use_id: "one", content: "first" },
      { type: "tool_result", tool_use_id: "two", content: "second" },
    ],
  });
  const response = anthropicResponse({
    content: [
      { type: "text", text: "Working." },
      {
        type: "tool_use",
        id: "three",
        name: "list_files",
        input: { path: "." },
      },
    ],
  });
  assert.equal(response.content, "Working.");
  assert.equal(response.tool_calls[0].function.arguments, '{"path":"."}');
});

test("Claude tool loop uses the Messages API and preserves provider blocks", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "orbit-claude-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await ensureWorkspace(root);
  let calls = 0;
  const server = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString());
    assert.equal(request.url, "/v1/messages");
    assert.equal(request.headers["x-api-key"], "test-key");
    assert.equal(request.headers["anthropic-version"], "2023-06-01");
    assert.equal(body.model, "claude-sonnet-5-6");
    assert.equal(body.max_tokens, 4096);
    calls += 1;
    response.setHeader("Content-Type", "application/json");
    if (calls === 1) {
      assert.equal(body.tools[0].name, "list_files");
      response.end(
        JSON.stringify({
          content: [
            {
              type: "thinking",
              thinking: "Inspect workspace",
              signature: "signature",
            },
            { type: "tool_use", id: "toolu_1", name: "list_files", input: {} },
          ],
        }),
      );
    } else {
      assert.equal(body.messages.at(-2).content[0].type, "thinking");
      assert.equal(body.messages.at(-2).content[0].signature, "signature");
      assert.equal(body.messages.at(-1).content[0].type, "tool_result");
      assert.equal(body.messages.at(-1).content[0].tool_use_id, "toolu_1");
      response.end(
        JSON.stringify({
          content: [{ type: "text", text: "I listed your workspace." }],
        }),
      );
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const config = getConfig({
    AGENT_WORKSPACE: root,
    AI_PROVIDER: "anthropic",
    ANTHROPIC_API_KEY: "test-key",
    ANTHROPIC_BASE_URL: `http://127.0.0.1:${server.address().port}/v1`,
  });
  const events = [];
  await runAgent({
    messages: [{ role: "user", content: "List files" }],
    mode: "agent",
    enabled: ["files"],
    config,
    emit: (type, data) => events.push({ type, data }),
  });
  assert.equal(calls, 2);
  assert.ok(
    events.some(
      (event) => event.type === "tool_end" && event.data.name === "list_files",
    ),
  );
  assert.equal(
    events.find((event) => event.type === "token").data.text,
    "I listed your workspace.",
  );
});

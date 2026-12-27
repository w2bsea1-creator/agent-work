import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { runAgent } from "../server/agent.js";
import { getConfig } from "../server/config.js";
import { ensureWorkspace } from "../server/workspace.js";
import { approvalFor } from "../server/approvals.js";
import {
  livePlan,
  normalizePlan,
  planTasks,
  splitTasks,
} from "../server/planner.js";

async function temporary(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "orbit-cowork-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await ensureWorkspace(root);
  return root;
}

function recorder() {
  const items = [];
  return { items, emit: (type, data) => items.push({ type, data }) };
}

function event(log, type) {
  return log.items.find((item) => item.type === type)?.data;
}
function events(log, type) {
  return log.items
    .filter((item) => item.type === type)
    .map((item) => item.data);
}

function run(config, messages, log, approval) {
  return runAgent({
    messages,
    mode: "agent",
    enabled: ["files", "terminal"],
    config,
    emit: log.emit,
    approval,
  });
}

const messages = (content) => [{ role: "user", content }];

function decision(action, value) {
  return { id: action.id, token: action.token, decision: value };
}

test("planner splits quoted, numbered and chained tasks without breaking content", () => {
  assert.deepEqual(
    splitTasks(
      'Create notes.txt with content "hello and then world"; read notes.txt',
    ),
    ['Create notes.txt with content "hello and then world"', "read notes.txt"],
  );
  assert.deepEqual(
    splitTasks("1. List files\n2. Read README.md\n3. Run tests"),
    ["List files", "Read README.md", "Run tests"],
  );
  assert.deepEqual(
    planTasks(["List files", "Read README.md", "Run tests"]).map(
      (step) => step.title,
    ),
    [
      "Inspect workspace files",
      "Read the requested file",
      "Run the requested check",
    ],
  );
  assert.equal(livePlan("hello").length, 0);
  assert.equal(
    livePlan("Make a project plan")[0].title,
    "Create a project plan",
  );
  assert.equal(
    normalizePlan([{ title: "Inspect", status: "running" }])[0].id,
    "step-1",
  );
  assert.throws(() => normalizePlan([{ title: "" }]), /title/);
});

test("local agent exposes ordered progress and inspects project files without credentials", async (t) => {
  const root = await temporary(t);
  const log = recorder();
  await run(
    getConfig({ AGENT_WORKSPACE: root }),
    messages("Inspect the project"),
    log,
  );
  assert.equal(event(log, "plan").steps[0].title, "Inspect the project");
  assert.deepEqual(
    events(log, "tool_start").map((tool) => tool.name),
    ["list_files", "read_file"],
  );
  assert.equal(events(log, "step").at(-1).status, "completed");
  assert.match(event(log, "token").text, /Project overview/);
  assert.match(event(log, "token").text, /README\.md/);
});

test("overwriting an existing file pauses, then approval resumes without rerunning prior work", async (t) => {
  const root = await temporary(t);
  await fs.writeFile(path.join(root, "notes.txt"), "old");
  const config = getConfig({ AGENT_WORKSPACE: root });
  const input = messages(
    'Create a file called first.txt with content "first"; create a file called notes.txt with content "new" and then read notes.txt',
  );
  const initial = recorder();
  await run(config, input, initial);
  const action = event(initial, "approval_request");
  assert.equal(action.kind, "overwrite");
  assert.equal(action.target, "notes.txt");
  assert.equal(action.preview, "new");
  assert.equal(event(initial, "paused").id, action.id);
  assert.equal(event(initial, "plan").steps.length, 3);
  assert.equal(events(initial, "step").at(-1).status, "waiting");
  assert.deepEqual(
    events(initial, "tool_start").map((tool) => tool.name),
    ["write_file"],
  );
  assert.equal(
    await fs.readFile(path.join(root, "first.txt"), "utf8"),
    "first",
  );
  assert.equal(await fs.readFile(path.join(root, "notes.txt"), "utf8"), "old");
  const resumed = recorder();
  await run(config, input, resumed, decision(action, "approve"));
  assert.deepEqual(
    events(resumed, "tool_start").map((tool) => tool.name),
    ["write_file", "read_file"],
  );
  assert.equal(events(resumed, "tool_start")[0].args.path, "notes.txt");
  assert.equal(event(resumed, "approval_result").decision, "approve");
  assert.equal(events(resumed, "step").at(-1).status, "completed");
  assert.equal(await fs.readFile(path.join(root, "notes.txt"), "utf8"), "new");
  assert.match(
    events(resumed, "token")
      .map((item) => item.text)
      .join(""),
    /new/,
  );
});

test("denying an overwrite never executes it and stops remaining dependent work", async (t) => {
  const root = await temporary(t);
  await fs.writeFile(path.join(root, "notes.txt"), "old");
  const config = getConfig({ AGENT_WORKSPACE: root });
  const input = messages(
    'Create a file called notes.txt with content "new" and then read notes.txt',
  );
  const initial = recorder();
  await run(config, input, initial);
  const action = event(initial, "approval_request");
  const resumed = recorder();
  await run(config, input, resumed, decision(action, "deny"));
  assert.equal(events(resumed, "tool_start").length, 0);
  assert.equal(event(resumed, "approval_result").decision, "deny");
  assert.equal(await fs.readFile(path.join(root, "notes.txt"), "utf8"), "old");
  assert.ok(
    events(resumed, "step").every(
      (step) => step.status === "running" || step.status === "skipped",
    ),
  );
  assert.match(event(resumed, "token").text, /Skipped notes\.txt/);
});

test("approval is bound to its task and rechecks external file changes", async (t) => {
  const root = await temporary(t);
  await fs.writeFile(path.join(root, "notes.txt"), "old");
  const config = getConfig({ AGENT_WORKSPACE: root });
  const input = messages('Create a file called notes.txt with content "new"');
  const initial = recorder();
  await run(config, input, initial);
  const action = event(initial, "approval_request");
  await assert.rejects(
    run(
      config,
      messages("Read README.md"),
      recorder(),
      decision(action, "approve"),
    ),
    /different task/,
  );
  await fs.writeFile(path.join(root, "notes.txt"), "changed externally");
  const resumed = recorder();
  await run(config, input, resumed, decision(action, "approve"));
  const next = event(resumed, "approval_request");
  assert.notEqual(next.id, action.id);
  assert.match(next.description, /changed after approval/);
  assert.equal(events(resumed, "tool_start").length, 0);
  assert.equal(
    await fs.readFile(path.join(root, "notes.txt"), "utf8"),
    "changed externally",
  );
});

test("unrestricted commands require approval, but safe mode still blocks them", async (t) => {
  const root = await temporary(t);
  const config = getConfig({
    AGENT_WORKSPACE: root,
    AGENT_ALLOW_SHELL: "true",
  });
  assert.equal(
    await approvalFor("run_command", { command: "ls" }, config),
    null,
  );
  const action = await approvalFor(
    "run_command",
    { command: "echo hi > notes.txt" },
    config,
  );
  assert.equal(action.kind, "shell");
  assert.equal(action.target, "echo hi > notes.txt");
  const safe = recorder();
  await run(
    getConfig({ AGENT_WORKSPACE: root }),
    messages("Run rm -rf notes.txt"),
    safe,
  );
  assert.equal(event(safe, "approval_request"), undefined);
  assert.match(events(safe, "tool_end")[0].error, /not allowed/);
});

test("live agent resumes a model tool batch after approval without rerunning prior calls", async (t) => {
  const root = await temporary(t);
  await fs.writeFile(path.join(root, "notes.txt"), "old");
  let calls = 0;
  const server = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString());
    calls += 1;
    response.setHeader("Content-Type", "application/json");
    if (calls === 1) {
      assert.ok(
        body.tools.some((tool) => tool.function.name === "update_plan"),
      );
      response.end(
        JSON.stringify({
          choices: [
            {
              message: {
                role: "assistant",
                content: null,
                tool_calls: [
                  {
                    id: "plan",
                    type: "function",
                    function: {
                      name: "update_plan",
                      arguments: JSON.stringify({
                        steps: [
                          { title: "Inspect", status: "completed" },
                          { title: "Update notes", status: "running" },
                        ],
                      }),
                    },
                  },
                  {
                    id: "write",
                    type: "function",
                    function: {
                      name: "write_file",
                      arguments: JSON.stringify({
                        path: "notes.txt",
                        content: "new",
                      }),
                    },
                  },
                ],
              },
            },
          ],
        }),
      );
    } else {
      assert.equal(calls, 2);
      assert.equal(body.messages.at(-1).role, "tool");
      assert.equal(body.messages.at(-1).tool_call_id, "write");
      assert.equal(body.messages.at(-2).tool_call_id, "plan");
      assert.deepEqual(
        body.messages
          .find((message) => message.role === "assistant" && message.tool_calls)
          ?.tool_calls.map((tool) => tool.id),
        ["plan", "write"],
      );
      response.end(
        JSON.stringify({
          choices: [
            { message: { role: "assistant", content: "Updated notes." } },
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
  const input = messages("Update the notes");
  const initial = recorder();
  await run(config, input, initial);
  const action = event(initial, "approval_request");
  assert.equal(action.kind, "overwrite");
  assert.equal(calls, 1);
  assert.equal(events(initial, "tool_start").length, 0);
  assert.equal(await fs.readFile(path.join(root, "notes.txt"), "utf8"), "old");
  const resumed = recorder();
  await run(config, input, resumed, decision(action, "approve"));
  assert.equal(calls, 2);
  assert.deepEqual(
    events(resumed, "tool_start").map((tool) => tool.name),
    ["write_file"],
  );
  assert.equal(await fs.readFile(path.join(root, "notes.txt"), "utf8"), "new");
  assert.match(event(resumed, "token").text, /Updated notes/);
  assert.ok(
    events(resumed, "step").some((step) => step.status === "completed"),
  );
});

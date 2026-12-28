import { test } from "node:test";
import assert from "node:assert/strict";
import { getConfig, publicConfig } from "../server/config.js";
import { runAgent } from "../server/agent.js";
import {
  freeChatAnswer,
  freeChatEligible,
  publicChatText,
} from "../server/free-chat.js";

function response(content) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ choices: [{ message: { content } }] }),
  };
}

async function chat(prompt, options = {}) {
  const events = [];
  await runAgent({
    messages: options.messages || [{ role: "user", content: prompt }],
    mode: options.mode || "chat",
    enabled: options.enabled || [],
    config: { ...getConfig({}), ...options.config },
    emit: (type, data) => events.push({ type, data }),
  });
  return events
    .filter((event) => event.type === "token")
    .map((event) => event.data.text)
    .join("");
}

test("free public AI is automatic, keyless, and can be explicitly disabled", () => {
  const config = getConfig({});
  assert.equal(config.freeChat, true);
  assert.equal(config.live, false);
  assert.equal(publicConfig(config).freeChat, true);
  assert.equal(getConfig({ ORBIT_FREE_CHAT: "false" }).freeChat, false);
  assert.equal(getConfig({ ORBIT_FREE_CHAT: "0" }).freeChat, false);
});

test("free AI answers general public chat without asking for user setup", async () => {
  let calls = 0;
  const answer = await chat("Mujhe aik chhoti si motivational line do", {
    config: {
      freeChatFetch: async (url, options) => {
        calls += 1;
        assert.equal(
          url,
          "https://text.pollinations.ai/openai/chat/completions",
        );
        assert.equal(options.method, "POST");
        assert.equal(options.redirect, "error");
        assert.equal(options.headers.Authorization, undefined);
        const body = JSON.parse(options.body);
        assert.equal(body.model, "openai-fast");
        assert.match(body.messages[0].content, /Roman Urdu/);
        assert.equal(
          body.messages.at(-1).content,
          "Mujhe aik chhoti si motivational line do",
        );
        assert.ok(options.signal);
        return response("Har chhota qadam aapko aagay le jata hai.");
      },
    },
  });
  assert.equal(calls, 1);
  assert.match(answer, /Har chhota qadam/);
  assert.doesNotMatch(answer, /Settings|configure|connect/i);
});

test("free AI never receives workspace requests, credentials or obvious private information", async () => {
  let calls = 0;
  const fetcher = async () => {
    calls += 1;
    return response("unwanted");
  };
  for (const prompt of [
    "Read my private file",
    "Create a website",
    "My password is example123",
    "This is confidential: my account number",
    "Contact person@example.com",
    "my API key is sk-abcdefghijklmnop",
    "mere liye file banao",
    "میری فائل پڑھو",
  ]) {
    assert.equal(publicChatText(prompt), false, prompt);
    assert.equal(
      await freeChatAnswer([{ role: "user", content: prompt }], {
        prompt,
        fetcher,
      }),
      null,
    );
  }
  assert.equal(calls, 0);
  assert.equal(publicChatText("What is a website?"), true);
  assert.equal(publicChatText("Tell me about space"), true);
  assert.equal(
    freeChatEligible([{ role: "user", content: "hello" }], "hello"),
    true,
  );
});

test("free AI drops earlier private context and never forwards it", async () => {
  let sent;
  const messages = [
    { role: "user", content: "my private email is person@example.com" },
    { role: "assistant", content: "I can help locally." },
    { role: "user", content: "What is a rainbow?" },
  ];
  await freeChatAnswer(messages, {
    prompt: messages.at(-1).content,
    fetcher: async (_url, options) => {
      sent = JSON.parse(options.body);
      return response("A rainbow is light split into colors.");
    },
  });
  assert.deepEqual(sent.messages.slice(1), [
    { role: "user", content: "What is a rainbow?" },
  ]);
  assert.doesNotMatch(JSON.stringify(sent), /person@example|private email/);
});

test("rate limits and provider failures are honest, bounded and never ask for setup", async () => {
  const state = { cache: new Map(), cooldownUntil: 0 };
  let calls = 0;
  const fetcher = async () => {
    calls += 1;
    return {
      ok: false,
      status: 429,
      headers: new Headers({ "Retry-After": "45" }),
    };
  };
  const prompt = "Tell me about an unknown subject";
  const answer = await chat(prompt, {
    enabled: ["web"],
    config: {
      freeChatState: state,
      referenceFetch: async () => ({ ok: false }),
      freeChatFetch: fetcher,
    },
  });
  assert.match(answer, /couldn’t verify/i);
  assert.doesNotMatch(answer, /Settings|configure|connect/i);
  assert.equal(calls, 1);
  assert.equal(
    await freeChatAnswer([{ role: "user", content: prompt }], {
      prompt,
      fetcher,
      state,
    }),
    null,
  );
  assert.equal(calls, 1);
  const rejected = await freeChatAnswer(
    [{ role: "user", content: "hello there friend" }],
    {
      prompt: "hello there friend",
      fetcher: async () => response("Connect an AI model in Settings."),
      state: {},
    },
  );
  assert.equal(rejected, null);
});

test("free AI is skipped for Cowork and for known Avengers questions", async () => {
  let calls = 0;
  const config = {
    freeChatFetch: async () => {
      calls += 1;
      return response("not expected");
    },
  };
  const known = await chat("hello mujhe avengers ke bare mai bta", { config });
  assert.match(known, /Nick Fury/);
  assert.equal(calls, 0);
  await chat("hello", { mode: "agent", config });
  assert.equal(calls, 0);
});

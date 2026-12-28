import { test } from "node:test";
import assert from "node:assert/strict";
import { getConfig } from "../server/config.js";
import { runAgent } from "../server/agent.js";
import {
  curatedKnowledge,
  knowledgeQuery,
  lookupReference,
  referenceAnswer,
  responseLanguage,
} from "../server/knowledge.js";

const screenshotPrompt = "yr mujhe na avengers dooms day ke bare main bta";

async function local(prompt, options = {}) {
  const events = [];
  await runAgent({
    messages: options.messages || [{ role: "user", content: prompt }],
    mode: options.mode || "chat",
    enabled: options.enabled || ["files", "terminal", "web", "github"],
    config: { ...getConfig({}), ...options.config },
    emit: (type, data) => events.push({ type, data }),
  });
  return events;
}

function answer(events) {
  return events
    .filter((event) => event.type === "token")
    .map((event) => event.data.text)
    .join("");
}

test("the screenshot prompt gets a Roman Urdu Avengers answer without a model or tools", async () => {
  for (const mode of ["chat", "agent"]) {
    const events = await local(screenshotPrompt, { mode });
    const text = answer(events);
    assert.match(text, /Avengers: Doomsday/);
    assert.match(text, /18 December 2026/);
    assert.match(text, /Robert Downey Jr\./);
    assert.match(text, /Doctor Doom/);
    assert.match(text, /Kahani/);
    assert.match(text, /https:\/\/www\.marvel\.com\/movies\/avengers-doomsday/);
    assert.doesNotMatch(text, /connect a model|configure karein/i);
    assert.equal(
      events.some(
        (event) => event.type.startsWith("tool_") || event.type === "plan",
      ),
      false,
    );
  }
});

test("general Avengers requests with greetings and Roman Urdu spellings answer offline", async () => {
  for (const prompt of [
    "hello mujhe avengers ke bare mai bta",
    "hello mujhe avengers ke bare mai bta?",
    "mujhe avengers ke bare mai bta",
    "avengers ke bare mein batao",
    "avengers",
  ]) {
    let called = false;
    const events = await local(prompt, {
      enabled: [],
      config: {
        freeChatFetch: async () => {
          called = true;
          throw new Error("should not call");
        },
      },
    });
    const text = answer(events);
    assert.match(text, /Avengers/);
    assert.match(text, /Nick Fury/);
    assert.match(text, /Iron Man/);
    assert.match(text, /2012/);
    assert.match(
      text,
      /https:\/\/www\.marvel\.com\/teams-and-groups\/avengers\/on-screen/,
    );
    assert.doesNotMatch(text, /Settings|configure|verify nahi/i);
    assert.equal(called, false);
  }
  const english = curatedKnowledge("Tell me about the Avengers");
  assert.match(english, /are Marvel’s superhero team/);
  const urdu = curatedKnowledge("ایونجرز کے بارے میں بتاؤ");
  assert.match(urdu, /مارول/);
});

test("English and Urdu requests receive matching Avengers responses", () => {
  const english = curatedKnowledge("Tell me about Avengers: Doomsday");
  assert.match(english, /is a Marvel Studios superhero film/);
  assert.match(english, /December 18, 2026/);
  const urdu = curatedKnowledge("ایونجرز ڈومزڈے کے بارے میں بتاؤ");
  assert.match(urdu, /مارول/);
  assert.match(urdu, /18 دسمبر 2026/);
  assert.equal(
    responseLanguage("Tell me about the main characters"),
    "english",
  );
  assert.equal(responseLanguage(screenshotPrompt), "roman");
});

test("Avengers follow-up questions use conversation context", async () => {
  const events = await local("cast batao", {
    messages: [
      { role: "user", content: screenshotPrompt },
      { role: "assistant", content: "Avengers: Doomsday" },
      { role: "user", content: "cast batao" },
    ],
  });
  assert.match(answer(events), /Chris Evans/);
  assert.match(answer(events), /Kahani/);
});

test("Avengers film follow-ups distinguish the team, individual films, and unrelated subjects", () => {
  const history = [
    { role: "user", content: "hello mujhe avengers ke bare mai bta" },
    { role: "assistant", content: "Avengers" },
    { role: "user", content: "cast batao" },
  ];
  assert.match(curatedKnowledge("cast batao", history), /Asli team/);
  assert.match(
    curatedKnowledge("Tell me about Avengers: Endgame"),
    /remaining Avengers/,
  );
  assert.match(
    curatedKnowledge("Avengers Infinity War ke bare mein batao"),
    /Thanos/,
  );
  assert.match(
    curatedKnowledge("Tell me about Avengers: Secret Wars"),
    /December 17, 2027/,
  );
  assert.equal(curatedKnowledge("Tell me about Pakistan", history), null);
  assert.equal(curatedKnowledge("Create a website about Avengers"), null);
});

test("knowledge queries extract public topics without sending the whole prompt", () => {
  assert.equal(knowledgeQuery(screenshotPrompt), "avengers dooms day");
  assert.equal(
    knowledgeQuery("hello mujhe avengers ke bare mai bta"),
    "avengers",
  );
  assert.equal(
    knowledgeQuery("Tell me about Albert Einstein"),
    "Albert Einstein",
  );
  assert.equal(knowledgeQuery("What is the capital of Pakistan?"), "Pakistan");
  assert.equal(knowledgeQuery("Pakistan ka capital kya hai?"), "Pakistan");
  assert.equal(knowledgeQuery("Create a file called notes.txt"), null);
  assert.equal(knowledgeQuery("Tell me about my private project"), null);
  assert.equal(
    knowledgeQuery("Tell me about https://example.com/private"),
    null,
  );
});

test("public reference lookup is bounded and safely formats external text", async () => {
  const calls = [];
  const fetcher = async (url, options) => {
    calls.push({ url, options });
    return {
      ok: true,
      json: async () => ({
        type: "standard",
        title: "Pakistan",
        extract:
          "Pakistan is a country. Islamabad is the nation's capital. *Untrusted formatting* [link](https://example.com).",
      }),
    };
  };
  const text = await referenceAnswer("What is the capital of Pakistan?", {
    fetcher,
  });
  assert.match(text, /Islamabad is the nation's capital/);
  assert.match(text, /https:\/\/en\.wikipedia\.org\/wiki\/Pakistan/);
  assert.equal(calls.length, 1);
  assert.equal(
    calls[0].url,
    "https://en.wikipedia.org/api/rest_v1/page/summary/Pakistan",
  );
  assert.equal(calls[0].options.headers["User-Agent"], "Orbit/1.0");
  const raw = await lookupReference("Albert Einstein", {
    fetcher: async () => ({
      ok: true,
      json: async () => ({
        type: "standard",
        title: "Albert Einstein",
        extract: "A [link](https://example.com) and *text*.",
      }),
    }),
  });
  assert.equal(raw.url, "https://en.wikipedia.org/wiki/Albert_Einstein");
  const formatted = await referenceAnswer("Tell me about Albert Einstein", {
    fetcher: async () => ({
      ok: true,
      json: async () => ({
        type: "standard",
        title: "Albert Einstein",
        extract: "A [link](https://example.com) and *text*.",
      }),
    }),
  });
  assert.match(formatted, /\\\[link\\\]/);
  assert.match(formatted, /\\\*text\\\*/);
});

test("reference failures are honest and respect the Web toggle", async () => {
  const failed = await local("Tell me about an unknown topic", {
    config: { freeChat: false, referenceFetch: async () => ({ ok: false }) },
  });
  assert.match(answer(failed), /couldn’t verify/i);
  assert.equal(
    failed.some((event) => event.type.startsWith("tool_")),
    false,
  );
  let called = false;
  const disabled = await local("Tell me about Albert Einstein", {
    enabled: [],
    config: {
      freeChat: false,
      referenceFetch: async () => {
        called = true;
        return { ok: false };
      },
    },
  });
  assert.equal(called, false);
  assert.match(answer(disabled), /couldn’t verify/i);
});

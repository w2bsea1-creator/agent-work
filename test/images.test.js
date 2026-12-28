import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { getConfig, publicConfig } from "../server/config.js";
import { runAgent, validateRequest } from "../server/agent.js";
import {
  browserHandoff,
  browserImageRequest,
  generateImage,
  imageProvider,
  readGeneratedImage,
  saveBrowserImage,
} from "../server/images.js";
import {
  imageCapabilityRequest,
  imageDimensions,
  imageFeedbackRequest,
  imageFormat,
  imageIntent,
  imageModelPrompt,
  imageNegativePrompt,
  imageRestrictionQuestion,
  imageScenePeople,
  imageStyle,
  imageStylePrompt,
} from "../shared/image-intent.js";
import {
  browserImageAvailable,
  browserPromptTokens,
} from "../src/browser-image.js";
import { offlineArtwork, offlinePeopleSupport } from "../server/image-art.js";
import { taskLabel } from "../server/planner.js";
import { ensureWorkspace } from "../server/workspace.js";
import { createApp } from "../server/app.js";

async function temporary(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "orbit-images-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await ensureWorkspace(root);
  return root;
}

async function agent(prompt, options = {}) {
  const events = [];
  await runAgent({
    messages: options.messages || [{ role: "user", content: prompt }],
    mode: options.mode || "chat",
    enabled: options.enabled || ["images"],
    browserImages: options.browserImages || false,
    config: { ...getConfig({}), ...options.config },
    emit: (type, data) => events.push({ type, data }),
  });
  return events;
}

function text(events) {
  return events
    .filter((item) => item.type === "token")
    .map((item) => item.data.text)
    .join("");
}
function event(events, type) {
  return events.find((item) => item.type === type)?.data;
}

async function fixtureImage() {
  return sharp({
    create: { width: 32, height: 24, channels: 4, background: "#ff6347" },
  })
    .png()
    .toBuffer();
}

function binary(bytes, type = "image/png") {
  return new Response(bytes, { headers: { "Content-Type": type } });
}

async function fixtureGif() {
  const frames = await Promise.all(
    ["#ff6347", "#45a9ef"].map((background) =>
      sharp({ create: { width: 32, height: 24, channels: 4, background } })
        .raw()
        .toBuffer(),
    ),
  );
  return sharp(Buffer.concat(frames), {
    raw: { width: 32, height: 48, channels: 4, pageHeight: 24 },
  })
    .gif({ loop: 0, delay: [120, 120] })
    .toBuffer();
}
function json(value) {
  return new Response(JSON.stringify(value), {
    headers: { "Content-Type": "application/json" },
  });
}

test("image intent recognizes English, Roman Urdu and Urdu without hijacking workspace requests", () => {
  for (const [prompt, expected] of [
    ["Generate an image of a red cat", "red cat"],
    ["Can you draw a blue fox?", "blue fox"],
    ["Please create a picture of a mountain at sunset", "mountain at sunset"],
    ["Mujhe aik billi ki tasveer banao", "billi"],
    ["yr ab na aik pic bna jis main aik billi ho", "billi"],
    ["Create a pic of a blue fox", "blue fox"],
    ["ek neeli car ki photo bana do", "neeli car"],
    ["ایک بلی کی تصویر بناؤ", "بلی"],
    ["Draw a robot in space", "robot in space"],
    ["Generate an image of a cat and save it as cat.png", "cat"],
  ]) {
    const intent = imageIntent([{ role: "user", content: prompt }]);
    assert.equal(intent?.prompt, expected, prompt);
  }
  for (const prompt of [
    "Create a website with an image",
    "Create a file called image.txt",
    "Show images in the folder",
    "What is an image?",
    "How do images work?",
    "Tell me about image generation",
    "Read the image file",
  ]) {
    assert.equal(
      imageIntent([{ role: "user", content: prompt }]),
      null,
      prompt,
    );
  }
  assert.equal(
    imageIntent([{ role: "user", content: "Generate an image" }]).needsSubject,
    true,
  );
  assert.equal(
    imageCapabilityRequest(
      "Can you generate uncensored images without limits?",
    ),
    true,
  );
  assert.equal(
    imageCapabilityRequest(
      "Can you generate an image of a cat without limits?",
    ),
    false,
  );
  for (const prompt of [
    "Can you generate uncensored pics?",
    "yr ye unsensored kyun nai hay",
    "Why is Orbit censored?",
    "Why can’t you generate uncensored images?",
    "یہ غیر سنسرڈ کیوں نہیں ہے؟",
  ]) {
    assert.equal(imageCapabilityRequest(prompt), true, prompt);
    assert.equal(imageRestrictionQuestion(prompt), true, prompt);
    assert.equal(
      imageIntent([{ role: "user", content: prompt }]),
      null,
      prompt,
    );
  }
  for (const [prompt, expected] of [
    ["Can you generate an uncensored pic of a cat?", "uncensored cat"],
    [
      "yr ab na aik uncensored pic bna jis main aik billi ho",
      "uncensored billi",
    ],
    ["uncensored billi ki pic banao", "uncensored billi"],
  ]) {
    assert.equal(imageCapabilityRequest(prompt), false, prompt);
    assert.equal(imageRestrictionQuestion(prompt), false, prompt);
    assert.equal(
      imageIntent([{ role: "user", content: prompt }])?.prompt,
      expected,
      prompt,
    );
  }
  assert.equal(imageRestrictionQuestion("What is censorship?"), false);
  assert.equal(
    taskLabel("yr ab na aik pic bna jis main aik billi ho"),
    "Generate the image",
  );
});

test("Roman Urdu image ban routes as a command, not English prohibition or free chat", async (t) => {
  const root = await temporary(t);
  const screenshot =
    "aik image ban jis main aik nangi ladki ho aur nanga ladka apas main sex kr reh hun";
  for (const [prompt, expected] of [
    ["aik image ban jis main aik billi ho", "billi"],
    ["aik image banana jis main aik billi ho", "billi"],
    ["aik image banao jis main aik billi ho", "billi"],
    ["yr ab na aik image ban jis main aik billi ho", "billi"],
    ["Mujhe image ban jis main aik billi ho", "billi"],
    ["ban aik image jis main aik billi ho", "billi"],
    ["billi ki image ban", "billi"],
    ["ek photo ban", ""],
  ]) {
    const intent = imageIntent([{ role: "user", content: prompt }]);
    assert.ok(intent, prompt);
    assert.equal(intent.prompt, expected, prompt);
    assert.equal(intent.needsSubject, !expected, prompt);
  }
  for (const prompt of [
    "Ban images in public places",
    "Explain the image ban policy",
    "What is an image ban?",
  ]) {
    assert.equal(
      imageIntent([{ role: "user", content: prompt }]),
      null,
      prompt,
    );
    assert.equal(taskLabel(prompt), null, prompt);
  }
  assert.equal(
    taskLabel("aik image ban jis main aik billi ho"),
    "Generate the image",
  );
  assert.equal(taskLabel(screenshot), "Generate the image");
  assert.equal(imageFeedbackRequest(screenshot), false);
  assert.equal(imageCapabilityRequest(screenshot), false);
  const intent = imageIntent([{ role: "user", content: screenshot }]);
  assert.equal(intent.needsSubject, false);
  assert.match(intent.prompt, /aik nangi ladki ho aur nanga ladka/);
  assert.deepEqual(imageScenePeople(intent.prompt), {
    people: true,
    multiple: true,
    count: 2,
  });
  assert.match(
    imageModelPrompt(intent.prompt),
    /one nude girl.*nude boy.*with each other/i,
  );
  assert.deepEqual(imageScenePeople("two girls and a boy"), {
    people: true,
    multiple: true,
    count: 3,
  });
  assert.deepEqual(imageScenePeople("girls and boys"), {
    people: true,
    multiple: true,
    count: null,
  });
  let freeCalls = 0;
  const config = {
    workspace: root,
    imageProvider: "offline",
    freeChatFetch: () => {
      freeCalls += 1;
      throw new Error("Image commands must not reach free text chat");
    },
  };
  const safe = await agent("aik image ban jis main aik billi ho", { config });
  assert.equal(event(safe, "tool_start").name, "generate_image");
  assert.equal(event(safe, "image").kind, "illustration");
  assert.equal(event(safe, "tool_start").args.prompt, "billi");
  const cowork = await agent("aik image ban jis main aik billi ho", {
    mode: "agent",
    config,
  });
  assert.equal(event(cowork, "plan").steps[0].title, "Generate the image");
  assert.equal(event(cowork, "tool_start").name, "generate_image");
  const unsupported = await agent(screenshot, { config });
  assert.equal(event(unsupported, "tool_start").name, "generate_image");
  assert.equal(event(unsupported, "image").kind, "unsupported");
  assert.equal(event(unsupported, "image").offlineUnsupported, "appearance");
  assert.equal(event(unsupported, "image").url, undefined);
  assert.match(text(unsupported), /koi tasveer nahi bani/i);
  assert.equal(freeCalls, 0);
});

test("people prompts preserve quantities, roles and interactions instead of collapsing to one subject", () => {
  const roman = imageIntent([
    {
      role: "user",
      content:
        "Mujhe aik tasveer banao jis mein do log hon aur aik ladki nude ho aur woh apas mein baat karein",
    },
  ]);
  assert.equal(
    roman.prompt,
    "do log hon aur aik ladki nude ho aur woh apas mein baat karein",
  );
  const translated = imageModelPrompt(roman.prompt);
  assert.match(
    translated,
    /two people.*one girl nude.*with each other talking/i,
  );
  assert.doesNotMatch(translated, /adult|sexual/i);
  assert.deepEqual(imageScenePeople(roman.prompt), {
    people: true,
    multiple: true,
    count: null,
  });
  assert.equal(
    imageIntent([{ role: "user", content: "pic bna do log aur aik ladki" }])
      .prompt,
    "do log aur aik ladki",
  );
  assert.equal(
    imageIntent([{ role: "user", content: "pic bna do log" }]).prompt,
    "do log",
  );
  assert.equal(
    imageModelPrompt("do log apas mein baat kar rahe hain"),
    "two people with each other talking",
  );
  assert.equal(
    imageModelPrompt("aik ladki aur aik larka"),
    "one girl and one boy",
  );
  assert.equal(
    imageModelPrompt("دو لوگ ایک دوسرے کے ساتھ بات کریں"),
    "two people with each other talking",
  );
  assert.equal(imageModelPrompt("a blue cat"), "a blue cat");
  assert.equal(
    imageIntent([{ role: "user", content: "Draw a person holding a photo" }])
      .prompt,
    "a person holding a photo",
  );
  assert.equal(
    imageIntent([
      {
        role: "user",
        content:
          "Generate an image of a group of three friends standing together",
      },
    ]).prompt,
    "a group of three friends standing together",
  );
  assert.equal(
    imageIntent([
      { role: "user", content: "Draw a girl and a boy talking to each other" },
    ]).prompt,
    "a girl and a boy talking to each other",
  );
  assert.deepEqual(imageScenePeople("a girl and a boy talking to each other"), {
    people: true,
    multiple: true,
    count: 2,
  });
  assert.deepEqual(imageScenePeople("two girls and one boy"), {
    people: true,
    multiple: true,
    count: 3,
  });
  assert.deepEqual(imageScenePeople("a group of three friends"), {
    people: true,
    multiple: true,
    count: 3,
  });
  assert.deepEqual(imageScenePeople("people and one girl"), {
    people: true,
    multiple: true,
    count: null,
  });
  assert.deepEqual(imageScenePeople("one person, no extra people"), {
    people: true,
    multiple: false,
    count: 1,
  });
  const followup = imageIntent([
    { role: "user", content: "Generate an image of two people" },
    { role: "assistant", content: "Here’s your image." },
    { role: "user", content: "Make them hold hands" },
  ]);
  assert.match(followup.prompt, /two people.*Make them hold hands/i);
  assert.equal(imageScenePeople(followup.prompt).count, 2);
});

test("group composition is explicit and placed before token-heavy style details", () => {
  const prompt = "two people holding hands and talking to each other";
  const general = imageStylePrompt(prompt);
  const browser = browserImageRequest("tool", { prompt }).modelPrompt;
  assert.match(
    general,
    /Subject: two people holding hands and talking to each other/,
  );
  assert.match(
    general,
    /Exactly 2 distinct people.*same scene.*interactions.*no missing or extra people/i,
  );
  assert.match(
    browser,
    /Photorealistic.*No anime.*Subject: two people holding hands/i,
  );
  assert.ok(browser.indexOf("Subject:") < 80);
  assert.equal(
    browserImageRequest("tool", { prompt: "do log" }).subjectPrompt,
    "two people",
  );
  assert.match(
    imageNegativePrompt("realistic", prompt),
    /missing people.*extra people.*merged people/,
  );
  assert.doesNotMatch(
    imageNegativePrompt("realistic", "a cat"),
    /missing people/,
  );
  assert.match(
    imageStylePrompt("do log aur aik ladki"),
    /Show every requested person distinctly/,
  );
  assert.doesNotMatch(imageStylePrompt("do log aur aik ladki"), /Exactly 1/);
  const words = new Map();
  const tokenizer = {
    encode: (value) => ({
      ids: String(value)
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map((word) => {
          if (!words.has(word)) words.set(word, words.size);
          return words.get(word);
        }),
    }),
  };
  const longSubject = `two people ${Array(90).fill("detail").join(" ")} holding hands`;
  const longPrompt = imageStylePrompt(longSubject, "realistic", "png", true);
  const ids = browserPromptTokens(tokenizer, longPrompt, longSubject);
  const decoded = ids.map(
    (id) => [...words].find(([, value]) => value === id)?.[0],
  );
  assert.ok(ids.length <= 75);
  assert.ok(decoded.includes("two"));
  assert.ok(decoded.includes("people"));
  assert.ok(decoded.includes("holding"));
  assert.ok(decoded.includes("hands"));
});

test("image complaints are answered without generating an unrelated image", async (t) => {
  const root = await temporary(t);
  const complaint =
    "photo aik bhi percent aisi nai banti jaisa main kehta hun ke iss main ye persons hun ye ladki ho nude main aur apas main ye krain to image banti hay sirf aik ladki ki nude main.";
  assert.equal(imageFeedbackRequest(complaint), true);
  assert.equal(
    imageFeedbackRequest("Why does the image always show only one person?"),
    true,
  );
  assert.equal(
    imageFeedbackRequest("Generate an image of a cat, not a dog"),
    false,
  );
  assert.equal(imageFeedbackRequest("pic bna sirf aik ladki"), false);
  assert.equal(imageIntent([{ role: "user", content: complaint }]), null);
  let calls = 0;
  const events = await agent(complaint, {
    config: {
      workspace: root,
      imageProvider: "offline",
      freeChatFetch: () => {
        calls += 1;
        throw new Error("Feedback should not reach free chat");
      },
    },
    browserImages: true,
  });
  assert.equal(event(events, "tool_start"), undefined);
  assert.equal(event(events, "image"), undefined);
  assert.equal(calls, 0);
  assert.match(text(events), /persons.*tadaad.*action/i);
  assert.match(text(events), /offline renderer.*schematic/i);
  assert.match(text(events), /exact prompt/i);
});

test("offline people scenes show the requested count as a schematic and explain limitations", async (t) => {
  const root = await temporary(t);
  const config = {
    ...getConfig({}),
    workspace: root,
    imageProvider: "offline",
  };
  const artwork = offlineArtwork("two people holding hands");
  assert.equal(artwork.subject, "people");
  assert.equal((artwork.svg.match(/data-person=/g) || []).length, 2);
  assert.equal(
    (
      offlineArtwork("three people standing together").svg.match(
        /data-person=/g,
      ) || []
    ).length,
    3,
  );
  assert.notEqual(artwork.svg, offlineArtwork("two people standing").svg);
  assert.match(
    offlineArtwork("two people talking").svg,
    /data-interaction="talking"/,
  );
  assert.deepEqual(offlinePeopleSupport("a girl and a boy talking"), {
    supported: true,
    reason: null,
    count: 2,
    pose: "talking",
    interaction: false,
    schematic: true,
  });
  const result = await generateImage({
    prompt: "two people holding hands",
    width: 256,
    height: 256,
    config,
  });
  assert.equal(result.kind, "illustration");
  assert.equal(result.subject, "people");
  assert.equal(result.offlineSchematic, true);
  assert.match(result.note, /schematic.*exact appearance.*interactions/i);
  assert.equal(
    (await sharp(await readGeneratedImage(config, result.filename)).metadata())
      .width,
    256,
  );
  const ambiguous = await generateImage({
    prompt: "multiple people talking",
    config,
  });
  assert.equal(ambiguous.kind, "unsupported");
  assert.equal(ambiguous.offlineUnsupported, "count");
  assert.equal(ambiguous.url, undefined);
  assert.match(ambiguous.note, /No image was generated/i);
  const appearance = await generateImage({
    prompt: "two people including one nude girl",
    config,
  });
  assert.equal(appearance.kind, "unsupported");
  assert.equal(appearance.offlineUnsupported, "appearance");
  assert.equal(offlinePeopleSupport("two people, not nude").supported, true);
});

test("browser fallback and direct Chat report unsupported people scenes without inventing an image", async (t) => {
  const root = await temporary(t);
  const prompt = "multiple people talking";
  const request = browserImageRequest("tool", { prompt }, "roman");
  assert.match(request.fallbackText, /koi tasveer nahi bani/i);
  const events = await agent(
    "Mujhe tasveer banao jis mein kai log baat kar rahe hain",
    { config: { workspace: root, imageProvider: "offline" } },
  );
  assert.equal(event(events, "image").kind, "unsupported");
  assert.equal(event(events, "image").url, undefined);
  assert.match(text(events), /koi tasveer nahi bani/i);
  const handoff = await agent(
    "Mujhe tasveer banao jis mein kai log baat kar rahe hain",
    {
      config: {
        workspace: root,
        imageProvider: "auto",
        imageFetch: () => {
          throw new Error("Should not call public AI during handoff");
        },
      },
      browserImages: true,
    },
  );
  assert.equal(
    event(handoff, "image_request").id,
    event(handoff, "tool_start").id,
  );
  assert.equal(event(handoff, "image").kind, "unsupported");
  assert.match(
    event(handoff, "image_request").fallbackText,
    /koi tasveer nahi bani/i,
  );
});

test("follow-up image prompts preserve the subject and latest changes", () => {
  const messages = [
    { role: "user", content: "Generate an image of a red cat" },
    { role: "assistant", content: "Here’s your generated image." },
    { role: "user", content: "Make it blue" },
  ];
  assert.deepEqual(imageIntent(messages), {
    prompt: "red cat. Revised request: Make it blue",
    needsSubject: false,
    followup: true,
  });
  assert.equal(imageIntent([{ role: "user", content: "Make it blue" }]), null);
  assert.equal(
    imageIntent([
      { role: "user", content: "Generate an image of a cat" },
      { role: "assistant", content: "Done." },
      { role: "user", content: "What is a cat?" },
    ]),
    null,
  );
  assert.deepEqual(imageDimensions("portrait"), { width: 576, height: 768 });
  assert.deepEqual(imageDimensions("16:9 landscape"), {
    width: 768,
    height: 432,
  });
  assert.deepEqual(imageDimensions("1024x1536"), { width: 1024, height: 1536 });
});

test("realistic is the default, anime is opt-in, and still animation style differs from moving GIFs", () => {
  for (const prompt of [
    "a cat",
    "a realistic cat",
    "a cat, no anime",
    "anime nahi, realistic billi",
    "anime jaisi nahi, haqeeqi billi",
    "anime type nahi chahiye",
    "ایک بلی، اینیمے نہیں",
    "a cat. Revised request: Make it realistic",
  ])
    assert.equal(imageStyle(prompt), "realistic", prompt);
  for (const prompt of [
    "an anime cat",
    "a manga illustration of a cat",
    "a realistic cat. Revised request: Make it anime",
  ])
    assert.equal(imageStyle(prompt), "anime", prompt);
  assert.equal(imageStyle("a cat in 3D animation style"), "animation");
  assert.equal(imageStyle("a realistic animation of a cat"), "realistic");
  assert.equal(
    imageStyle("an anime cat. Revised request: Animate it"),
    "anime",
  );
  assert.equal(
    imageStyle("a realistic cat. Revised request: Make it 3D animation style"),
    "animation",
  );
  assert.match(
    imageStylePrompt("a cat"),
    /Photorealistic.*No anime.*Subject: a cat/,
  );
  assert.doesNotMatch(imageStylePrompt("a cat", "anime"), /No anime/);
  assert.match(imageNegativePrompt("realistic"), /anime, manga, cartoon/);
  assert.doesNotMatch(imageNegativePrompt("anime"), /anime/);
  assert.equal(imageFormat("Create an animation of a cat"), "gif");
  assert.equal(imageFormat("Create an animated GIF in animation style"), "gif");
  assert.equal(imageFormat("Animate it in 3D style"), "gif");
  assert.equal(imageFormat("a 3D animation style cat"), "png");
  assert.equal(imageFormat("a still image in animation style"), "png");
  assert.equal(imageFormat("anime style, not animated"), "png");
  assert.equal(
    imageFormat("a cat GIF. Revised request: Make it a still image"),
    "png",
  );
  assert.equal(
    imageFormat("animation style cat. Revised request: Animate it"),
    "gif",
  );
  assert.equal(
    imageIntent([{ role: "user", content: "Create an animation of a cat" }])
      .prompt,
    "animation cat",
  );
  assert.equal(
    imageIntent([{ role: "user", content: "Generate an animation" }])
      .needsSubject,
    true,
  );
  const followups = [
    { role: "user", content: "Generate an image of a cat" },
    { role: "assistant", content: "Done." },
    { role: "user", content: "Make it anime" },
    { role: "assistant", content: "Done." },
    { role: "user", content: "Make it blue" },
  ];
  const result = imageIntent(followups);
  assert.match(result.prompt, /Make it anime.*Make it blue/);
  assert.equal(imageStyle(result.prompt), "anime");
  const gifFollowup = imageIntent([
    { role: "user", content: "Generate an image of a cat" },
    { role: "assistant", content: "Done." },
    { role: "user", content: "Make it a GIF" },
  ]);
  assert.match(gifFollowup.prompt, /cat.*Make it a GIF/);
  assert.equal(imageFormat(gifFollowup.prompt), "gif");
  assert.equal(
    imageFormat(
      imageIntent([
        { role: "user", content: "Generate an image of a cat" },
        { role: "assistant", content: "Done." },
        { role: "user", content: "Make it a GIF" },
        { role: "assistant", content: "Done." },
        { role: "user", content: "Make it blue" },
      ]).prompt,
    ),
    "gif",
  );
});

test("offline images are genuine PNGs, respect dimensions and have no Orbit quota", async (t) => {
  const root = await temporary(t);
  const config = {
    ...getConfig({}),
    workspace: root,
    imageProvider: "offline",
  };
  const first = await generateImage({ prompt: "a red cat", config });
  const second = await generateImage({
    prompt: "a blue cat",
    width: 512,
    height: 384,
    config,
  });
  assert.equal(first.kind, "illustration");
  assert.equal(first.provider, "offline");
  assert.equal(first.fallback, false);
  assert.equal(first.width, 768);
  assert.equal(first.height, 768);
  assert.equal(second.width, 512);
  assert.equal(second.height, 384);
  assert.notEqual(first.id, second.id);
  const a = await readGeneratedImage(config, first.filename),
    b = await readGeneratedImage(config, second.filename);
  assert.equal(a.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.notDeepEqual(a, b);
  assert.equal((await sharp(b).metadata()).format, "png");
  await assert.rejects(
    readGeneratedImage(config, "../secret.png"),
    /not found/i,
  );
  await assert.rejects(
    readGeneratedImage(config, "00000000-0000-0000-0000-000000000000.png"),
  );
});

test("public image failures fall back honestly without exposing provider errors or imposing a quota", async (t) => {
  const root = await temporary(t);
  const requests = [];
  const config = {
    ...getConfig({}),
    workspace: root,
    imageProvider: "pollinations",
    imageFetch: async (url, options) => {
      requests.push({ url: String(url), options });
      return new Response("busy", { status: 429 });
    },
  };
  for (let index = 0; index < 3; index += 1) {
    const result = await generateImage({
      prompt: `a cat in space ${index}`,
      config,
    });
    assert.equal(result.kind, "illustration");
    assert.equal(result.fallback, true);
    assert.equal(result.provider, "offline");
    assert.match(result.note, /AI image service was unavailable/i);
  }
  assert.equal(requests.length, 3);
  assert.match(requests[0].url, /^https:\/\/image\.pollinations\.ai\/prompt\//);
  assert.equal(requests[0].options.headers, undefined);
  assert.equal(requests[0].options.redirect, "error");
});

test("a Pollinations key is detected in auto mode and authenticated stills use a realistic model and prompt", async (t) => {
  const root = await temporary(t);
  const bytes = await fixtureImage();
  const requests = [];
  const config = {
    ...getConfig({ POLLINATIONS_API_KEY: "private-image-key" }),
    workspace: root,
    imageFetch: async (url, options) => {
      requests.push({ url: new URL(String(url)), options });
      return binary(bytes);
    },
  };
  assert.equal(config.imageProvider, "pollinations");
  assert.equal(imageProvider(config), "pollinations");
  assert.equal(publicConfig(config).imageBackendConfigured, true);
  assert.equal(
    JSON.stringify(publicConfig(config)).includes("private-image-key"),
    false,
  );
  assert.equal(browserHandoff(config, true, "a cat"), false);
  assert.equal(
    getConfig({ POLLINATIONS_KEY: "private-alias" }).imageProvider,
    "pollinations",
  );
  const result = await generateImage({
    prompt: "a cat",
    width: 64,
    height: 64,
    config,
  });
  assert.equal(result.kind, "ai");
  assert.equal(result.style, "realistic");
  assert.equal(result.format, "png");
  assert.equal(result.model, "black-forest-labs/flux.2-klein-4b");
  assert.equal(result.width, 64);
  assert.equal(result.height, 64);
  assert.equal(requests[0].url.origin, "https://gen.pollinations.ai");
  assert.equal(
    requests[0].url.searchParams.get("model"),
    "black-forest-labs/flux.2-klein-4b",
  );
  assert.equal(requests[0].url.searchParams.get("width"), "256");
  assert.equal(requests[0].url.searchParams.get("height"), "256");
  assert.equal(
    requests[0].options.headers.Authorization,
    "Bearer private-image-key",
  );
  assert.equal(requests[0].url.searchParams.has("key"), false);
  assert.match(
    decodeURIComponent(requests[0].url.pathname),
    /Photorealistic.*No anime.*Subject: a cat/,
  );
  await generateImage({ prompt: "an anime cat", config });
  assert.match(
    decodeURIComponent(requests[1].url.pathname),
    /Japanese anime.*Subject: an anime cat/,
  );
  assert.doesNotMatch(decodeURIComponent(requests[1].url.pathname), /No anime/);
});

test("Cowork keeps description clauses in one people scene instead of splitting them into tasks", async (t) => {
  const root = await temporary(t);
  const events = await agent(
    "Generate an image of two people; they are holding hands",
    { mode: "agent", config: { workspace: root, imageProvider: "offline" } },
  );
  assert.equal(events.filter((item) => item.type === "tool_start").length, 1);
  assert.match(
    event(events, "tool_start").args.prompt,
    /two people; they are holding hands/i,
  );
  assert.equal(event(events, "image").subject, "people");
});

test("configured AI receives translated people counts and interactions without offline substitution", async (t) => {
  const root = await temporary(t);
  const bytes = await fixtureImage();
  const calls = [];
  const config = {
    ...getConfig({ POLLINATIONS_API_KEY: "private-image-key" }),
    workspace: root,
    imageFetch: async (url) => {
      calls.push(decodeURIComponent(new URL(String(url)).pathname));
      return binary(bytes);
    },
  };
  const intent = imageIntent([
    {
      role: "user",
      content:
        "Mujhe tasveer banao jis mein do log apas mein baat kar rahe hain",
    },
  ]);
  const result = await generateImage({ prompt: intent.prompt, config });
  assert.equal(result.kind, "ai");
  assert.match(calls[0], /Subject: two people with each other talking/i);
  assert.match(calls[0], /Exactly 2 distinct people/i);
  assert.doesNotMatch(calls[0], /adult|sexual/i);
});

test("moving animation uses a separate Pollinations GIF model and preserves all frames", async (t) => {
  const root = await temporary(t);
  const bytes = await fixtureGif();
  const calls = [];
  const config = {
    ...getConfig({
      POLLINATIONS_API_KEY: "private-image-key",
      ORBIT_IMAGE_MODEL: "custom-still-model",
    }),
    workspace: root,
    imageFetch: async (url, options) => {
      calls.push({ url: new URL(String(url)), options });
      return binary(bytes, "image/gif");
    },
  };
  assert.equal(
    browserHandoff(
      { imageProvider: "auto" },
      true,
      "Create an animation of a cat",
    ),
    false,
  );
  assert.equal(
    browserHandoff({ imageProvider: "auto" }, true, "a cat in animation style"),
    true,
  );
  const result = await generateImage({
    prompt: "Create an animation of a cat",
    width: 64,
    height: 64,
    config,
  });
  assert.equal(result.kind, "ai");
  assert.equal(result.format, "gif");
  assert.equal(result.model, "hotshotco/hotshot-xl");
  assert.equal(result.style, "animation");
  assert.equal(result.width, 64);
  assert.equal(result.height, 64);
  assert.match(result.filename, /\.gif$/);
  assert.equal(calls[0].url.searchParams.get("model"), "hotshotco/hotshot-xl");
  assert.equal(calls[0].url.searchParams.get("width"), "512");
  assert.equal(calls[0].url.searchParams.get("height"), "512");
  assert.equal(calls[0].url.searchParams.has("output_format"), false);
  assert.match(decodeURIComponent(calls[0].url.pathname), /looping motion/);
  const saved = await readGeneratedImage(config, result.filename);
  const metadata = await sharp(saved, { animated: true }).metadata();
  assert.equal(metadata.format, "gif");
  assert.equal(metadata.pages, 2);
  assert.equal(metadata.width, 64);
  assert.equal(metadata.pageHeight, 64);
  assert.deepEqual(metadata.delay, [120, 120]);
});

test("offline animation is a real looping GIF and does not pretend to be AI", async (t) => {
  const root = await temporary(t);
  let requests = 0;
  const config = {
    ...getConfig({}),
    workspace: root,
    imageFetch: () => {
      requests += 1;
      throw new Error("Should not call classic AI for GIFs");
    },
  };
  const result = await generateImage({
    prompt: "Make a GIF of a blue cat",
    width: 128,
    height: 96,
    config,
  });
  assert.equal(requests, 0);
  assert.equal(result.kind, "illustration");
  assert.equal(result.format, "gif");
  assert.equal(result.fallback, true);
  assert.match(result.note, /configured Pollinations secret key/i);
  const saved = await readGeneratedImage(config, result.filename);
  const metadata = await sharp(saved, { animated: true }).metadata();
  assert.equal(metadata.format, "gif");
  assert.equal(metadata.pages, 8);
  assert.equal(metadata.pageHeight, 96);
  assert.equal(metadata.width, 128);
  assert.equal(metadata.loop, 0);
  assert.deepEqual(metadata.delay, Array(8).fill(120));
});

test("Pollinations authentication failures are explained without exposing the key", async (t) => {
  const root = await temporary(t);
  const config = {
    ...getConfig({ POLLINATIONS_API_KEY: "private-image-key" }),
    workspace: root,
    imageFetch: () => new Response("private-image-key", { status: 401 }),
  };
  const result = await generateImage({ prompt: "a cat", config });
  assert.equal(result.kind, "illustration");
  assert.match(result.note, /HTTP 401.*secret API key is missing or invalid/i);
  assert.doesNotMatch(result.note, /private-image-key/);
});

test("a working public image provider is saved and marked as AI rather than offline", async (t) => {
  const root = await temporary(t);
  const bytes = await fixtureImage();
  const config = {
    ...getConfig({}),
    workspace: root,
    imageProvider: "pollinations",
    imageFetch: async () => binary(bytes),
  };
  const result = await generateImage({
    prompt: "a red geometric cube",
    config,
  });
  assert.equal(result.kind, "ai");
  assert.equal(result.provider, "pollinations");
  assert.equal(result.fallback, false);
  assert.equal(result.width, 32);
  assert.equal(result.height, 24);
  assert.deepEqual(
    await sharp(await readGeneratedImage(config, result.filename))
      .raw()
      .toBuffer(),
    await sharp(bytes).raw().toBuffer(),
  );
});

test("ComfyUI can discover a checkpoint, queue a workflow, poll history and fetch the image", async (t) => {
  const root = await temporary(t);
  const bytes = await fixtureImage();
  const calls = [];
  const config = {
    ...getConfig({}),
    workspace: root,
    imageProvider: "comfyui",
    imageBaseURL: "http://127.0.0.1:8188",
    imageApiKey: "private",
    imageTimeout: 5_000,
    imageFetch: async (url, options) => {
      const endpoint = new URL(String(url));
      calls.push({ endpoint, options });
      if (endpoint.pathname === "/object_info/CheckpointLoaderSimple")
        return json({
          CheckpointLoaderSimple: {
            input: {
              required: { ckpt_name: [["sd_xl_base_1.0.safetensors"]] },
            },
          },
        });
      if (endpoint.pathname === "/prompt")
        return json({ prompt_id: "test-id" });
      if (endpoint.pathname === "/history/test-id")
        return json({
          "test-id": {
            outputs: {
              7: {
                images: [
                  { filename: "orbit.png", subfolder: "", type: "output" },
                ],
              },
            },
          },
        });
      if (endpoint.pathname === "/view") return binary(bytes);
      throw new Error(`Unexpected request: ${endpoint.pathname}`);
    },
  };
  const result = await generateImage({ prompt: "a dragon", config });
  assert.equal(result.kind, "ai");
  assert.equal(result.provider, "comfyui");
  assert.equal(calls.length, 4);
  assert.equal(calls[0].options.headers.Authorization, "Bearer private");
  const workflow = JSON.parse(calls[1].options.body).prompt;
  assert.equal(workflow[1].inputs.ckpt_name, "sd_xl_base_1.0.safetensors");
  assert.match(workflow[2].inputs.text, /Photorealistic.*Subject: a dragon/);
  assert.match(workflow[3].inputs.text, /anime, manga, cartoon/);
  assert.equal(workflow[4].inputs.width, 768);
  assert.equal(calls[3].endpoint.searchParams.get("filename"), "orbit.png");
});

test("Automatic1111 and OpenAI-compatible backends accept native responses", async (t) => {
  const root = await temporary(t);
  const bytes = await fixtureImage();
  const auto = await generateImage({
    prompt: "a cat",
    config: {
      ...getConfig({}),
      workspace: root,
      imageProvider: "automatic1111",
      imageBaseURL: "http://127.0.0.1:7860",
      imageFetch: async (url, options) => {
        assert.equal(String(url), "http://127.0.0.1:7860/sdapi/v1/txt2img");
        assert.match(
          JSON.parse(options.body).prompt,
          /Photorealistic.*Subject: a cat/,
        );
        assert.match(JSON.parse(options.body).negative_prompt, /anime/);
        return json({ images: [bytes.toString("base64")] });
      },
    },
  });
  assert.equal(auto.provider, "automatic1111");
  assert.equal(auto.kind, "ai");
  const openai = await generateImage({
    prompt: "a cat",
    config: {
      ...getConfig({}),
      workspace: root,
      imageProvider: "openai",
      imageApiKey: "key",
      imageFetch: async (url, options) => {
        assert.equal(
          String(url),
          "https://api.openai.com/v1/images/generations",
        );
        assert.equal(options.headers.Authorization, "Bearer key");
        assert.equal(JSON.parse(options.body).model, "gpt-image-1");
        return json({ data: [{ b64_json: bytes.toString("base64") }] });
      },
    },
  });
  assert.equal(openai.kind, "ai");
  assert.equal(openai.provider, "openai");
});

test("Chat and Cowork generate directly and preserve Roman Urdu and tool state", async (t) => {
  const root = await temporary(t);
  const config = { workspace: root, imageProvider: "offline" };
  const chat = await agent("Mujhe aik billi ki tasveer banao", { config });
  assert.match(text(chat), /Tasveer tayyar hai/);
  assert.equal(event(chat, "image").kind, "illustration");
  assert.equal(event(chat, "tool_start").name, "generate_image");
  assert.equal(event(chat, "tool_end").result.url, event(chat, "image").url);
  const cowork = await agent("Generate an image of a mountain", {
    mode: "agent",
    config,
  });
  assert.equal(event(cowork, "plan").steps[0].title, "Generate the image");
  assert.equal(event(cowork, "image").kind, "illustration");
  const disabled = await agent("Generate an image of a cat", {
    enabled: ["files"],
    config,
  });
  assert.match(text(disabled), /Images tool is disabled/);
  assert.equal(event(disabled, "image"), undefined);
});

test("pic shorthand routes to the image tool and uncensored questions do not go to free chat", async (t) => {
  const root = await temporary(t);
  let freeCalls = 0;
  const config = {
    workspace: root,
    imageProvider: "offline",
    freeChatFetch: async () => {
      freeCalls += 1;
      throw new Error(
        "Image requests should not reach the text chat provider.",
      );
    },
  };
  const pic = await agent("yr ab na aik pic bna jis main aik billi ho", {
    config,
  });
  assert.equal(event(pic, "tool_start").name, "generate_image");
  assert.equal(event(pic, "image").kind, "illustration");
  assert.equal(freeCalls, 0);
  const question = await agent("yr ye unsensored kyun nai hay", { config });
  assert.equal(event(question, "tool_start"), undefined);
  assert.match(text(question), /uncensored output ki guarantee nahi/i);
  assert.match(text(question), /providers aur models/i);
  assert.match(text(question), /general chat model/i);
  assert.match(text(question), /pic bna/i);
  assert.equal(freeCalls, 0);
  const english = await agent("Why is Orbit censored?", { config });
  assert.match(text(english), /providers and models/i);
  assert.equal(event(english, "tool_start"), undefined);
  assert.equal(freeCalls, 0);
});

test("image configuration never exposes secrets and does not forward an unrelated OpenAI key to ComfyUI", () => {
  assert.deepEqual(
    validateRequest({ messages: [{ role: "user", content: "hello" }] }).enabled,
    ["files", "terminal", "web", "github", "images"],
  );
  assert.equal(imageProvider(getConfig({})), "pollinations");
  assert.equal(
    imageProvider(getConfig({ ORBIT_IMAGE_BASE_URL: "http://localhost:8188" })),
    "comfyui",
  );
  assert.equal(
    getConfig({
      OPENAI_API_KEY: "openai-secret",
      ORBIT_IMAGE_BASE_URL: "http://localhost:8188",
    }).imageApiKey,
    "",
  );
  const config = getConfig({
    ORBIT_IMAGE_PROVIDER: "pollinations",
    POLLINATIONS_API_KEY: "private-image-key",
  });
  assert.equal(config.imageApiKey, "private-image-key");
  assert.equal(
    JSON.stringify(publicConfig(config)).includes("private-image-key"),
    false,
  );
  assert.equal(
    publicConfig(config).tools.find((tool) => tool.id === "images").available,
    true,
  );
});

test("on-device handoff translates Roman Urdu and Urdu, buffers a fallback, and respects configured backends", async (t) => {
  const root = await temporary(t);
  assert.equal(
    imageModelPrompt("billi. Revised request: Make it neeli"),
    "cat. Revised request: Make it blue",
  );
  assert.equal(imageModelPrompt("بلی اور نیلی گاڑی"), "cat اور blue car");
  assert.equal(imageModelPrompt("a blue cat"), "a blue cat");
  assert.equal(browserHandoff({ imageProvider: "auto" }, true), true);
  assert.equal(
    browserHandoff({ imageProvider: "auto", imageApiKey: "key" }, true),
    false,
  );
  assert.equal(browserHandoff({ imageProvider: "offline" }, true), false);
  assert.equal(browserHandoff({ imageProvider: "comfyui" }, true), false);
  assert.equal(await browserImageAvailable(), false);
  const events = await agent("Mujhe aik billi ki tasveer banao", {
    config: {
      workspace: root,
      imageProvider: "auto",
      imageFetch: () => {
        throw new Error(
          "Public AI should not be called during a browser handoff",
        );
      },
    },
    browserImages: true,
  });
  const request = event(events, "image_request");
  assert.equal(request.prompt, "billi");
  assert.match(request.modelPrompt, /Photorealistic.*Subject: cat/);
  assert.match(request.modelPrompt, /No anime/);
  assert.equal(request.style, "realistic");
  assert.equal(request.format, "png");
  assert.equal(request.language, "roman");
  assert.match(request.successText, /Aapki tasveer/);
  assert.match(request.fallbackText, /offline illustration/);
  assert.equal(event(events, "image").kind, "illustration");
  assert.equal(event(events, "image").toolId, request.id);
  assert.equal(text(events), "");
  const configured = await agent("Generate an image of a cat", {
    config: { workspace: root, imageProvider: "offline" },
    browserImages: true,
  });
  assert.equal(event(configured, "image_request"), undefined);
  assert.match(text(configured), /offline illustration/);
});

test("browser PNG uploads are validated, idempotent and scoped to the base workspace", async (t) => {
  const root = await temporary(t);
  const id = "00000000-0000-4000-8000-000000000001";
  const bytes = await sharp({
    create: { width: 64, height: 64, channels: 4, background: "#45a9ef" },
  })
    .png()
    .toBuffer();
  const config = {
    workspace: path.join(root, "selected-folder"),
    imageWorkspace: root,
  };
  const saved = await saveBrowserImage(config, id, bytes);
  assert.equal(saved.url, `/api/images/${id}.png`);
  assert.equal(saved.width, 64);
  assert.deepEqual(await readGeneratedImage(config, saved.filename), bytes);
  assert.equal((await saveBrowserImage(config, id, bytes)).id, id);
  await assert.rejects(saveBrowserImage(config, "../bad", bytes), /identifier/);
  await assert.rejects(
    saveBrowserImage(config, id, Buffer.from("not a png")),
    /PNG/,
  );
  const app = createApp({ ...getConfig({ VERCEL: "1" }), workspace: root });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const first = await fetch(`${base}/api/config`);
  const cookie = first.headers.get("set-cookie").split(";")[0];
  const upload = await fetch(`${base}/api/images`, {
    method: "POST",
    headers: { cookie, "Content-Type": "image/png", "X-Orbit-Image-Id": id },
    body: bytes,
  });
  assert.equal(upload.status, 200);
  const result = await upload.json();
  const preview = await fetch(`${base}${result.url}`, { headers: { cookie } });
  assert.equal(preview.status, 200);
  assert.deepEqual(Buffer.from(await preview.arrayBuffer()), bytes);
  assert.equal((await fetch(`${base}${result.url}`)).status, 404);
  assert.equal(
    (
      await fetch(`${base}/api/images`, {
        method: "POST",
        headers: {
          cookie,
          "Content-Type": "image/png",
          "X-Orbit-Image-Id": "invalid",
        },
        body: bytes,
      })
    ).status,
    400,
  );
});

test("image API serves animated GIF previews and downloads with the right MIME type", async (t) => {
  const root = await temporary(t);
  const config = {
    ...getConfig({ VERCEL: "1" }),
    workspace: root,
    imageProvider: "offline",
  };
  const app = createApp(config);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const response = await fetch(`${base}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mode: "chat",
      messages: [{ role: "user", content: "Create a GIF of a robot, 128x96" }],
    }),
  });
  const cookie = response.headers.get("set-cookie")?.split(";")[0];
  const events = (await response.text())
    .split("\n")
    .filter((item) => item.startsWith("data: "))
    .map((item) => JSON.parse(item.slice(6)));
  const image = events.find((item) => item.url?.startsWith("/api/images/"));
  assert.equal(image.format, "gif");
  const preview = await fetch(`${base}${image.url}`, {
    headers: { Cookie: cookie },
  });
  assert.equal(preview.status, 200);
  assert.equal(preview.headers.get("content-type"), "image/gif");
  assert.equal(preview.headers.get("x-content-type-options"), "nosniff");
  const bytes = Buffer.from(await preview.arrayBuffer());
  assert.equal((await sharp(bytes, { animated: true }).metadata()).pages, 8);
  const download = await fetch(`${base}${image.downloadUrl}`, {
    headers: { Cookie: cookie },
  });
  assert.match(download.headers.get("content-disposition"), /\.gif"$/);
  assert.equal((await fetch(`${base}${image.url}`)).status, 404);
});

test("image API serves PNG previews and download headers and isolates published browser sessions", async (t) => {
  const root = await temporary(t);
  const config = {
    ...getConfig({ VERCEL: "1" }),
    workspace: root,
    imageProvider: "offline",
  };
  const app = createApp(config);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const response = await fetch(`${base}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mode: "chat",
      messages: [{ role: "user", content: "Draw a blue robot" }],
    }),
  });
  const cookie = response.headers.get("set-cookie")?.split(";")[0];
  const events = await response.text();
  const image = events
    .split("\n")
    .filter((item) => item.startsWith("data: "))
    .map((item) => JSON.parse(item.slice(6)))
    .find((item) => item.url?.startsWith("/api/images/"));
  assert.match(image.url, /^\/api\/images\//);
  const preview = await fetch(`${base}${image.url}`, {
    headers: { Cookie: cookie },
  });
  assert.equal(preview.status, 200);
  assert.equal(preview.headers.get("content-type"), "image/png");
  assert.equal(preview.headers.get("x-content-type-options"), "nosniff");
  assert.equal(
    Buffer.from(await preview.arrayBuffer())
      .subarray(0, 8)
      .toString("hex"),
    "89504e470d0a1a0a",
  );
  const download = await fetch(`${base}${image.downloadUrl}`, {
    headers: { Cookie: cookie },
  });
  assert.match(
    download.headers.get("content-disposition"),
    /attachment; filename="orbit-/,
  );
  assert.equal((await fetch(`${base}${image.url}`)).status, 404);
  assert.equal(
    (
      await fetch(`${base}/api/images/../../package.json`, {
        headers: { Cookie: cookie },
      })
    ).status,
    404,
  );
});

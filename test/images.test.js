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
  generateImage,
  imageProvider,
  readGeneratedImage,
  saveBrowserImage,
} from "../server/images.js";
import {
  imageCapabilityRequest,
  imageDimensions,
  imageIntent,
  imageModelPrompt,
} from "../shared/image-intent.js";
import { browserImageAvailable } from "../src/browser-image.js";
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

function binary(bytes) {
  return new Response(bytes, { headers: { "Content-Type": "image/png" } });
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
  assert.equal(workflow[2].inputs.text, "a dragon");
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
        assert.equal(JSON.parse(options.body).prompt, "a cat");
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
  assert.equal(request.modelPrompt, "cat");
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

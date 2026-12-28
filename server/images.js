import fs from "node:fs/promises";
import path from "node:path";
import { randomInt, randomUUID } from "node:crypto";
import { httpFetch } from "./http.js";
import { imageDimensions, imageModelPrompt } from "../shared/image-intent.js";
import { rasterize, renderOffline } from "./image-art.js";
import { safePath } from "./workspace.js";
import sharp from "sharp";

const classicEndpoint = "https://image.pollinations.ai/prompt/";
const negative = "blurry, low quality, distorted, watermark, text artifacts";
const MAX_IMAGE_BYTES = 24 * 1024 * 1024;

function url(base, endpoint) {
  return `${String(base || "").replace(/\/+$/, "")}/${String(endpoint || "").replace(/^\/+/, "")}`;
}

function signalFor(signal, timeout) {
  const timer = AbortSignal.timeout(timeout || 45_000);
  return signal ? AbortSignal.any([signal, timer]) : timer;
}

function checkAbort(signal) {
  if (signal?.aborted) throw new Error("Image generation cancelled.");
}

function headers(config) {
  return config.imageApiKey
    ? { Authorization: `Bearer ${config.imageApiKey}` }
    : {};
}

function dimension(prompt, dimensions) {
  return dimensions || imageDimensions(prompt);
}

function providerError(provider, status) {
  return new Error(`${provider} image service returned HTTP ${status}.`);
}

async function jsonResponse(response, provider) {
  if (!response.ok) throw providerError(provider, response.status);
  return response.json();
}

async function imageResponse(response, provider) {
  if (!response.ok) throw providerError(provider, response.status);
  const type = String(
    response.headers?.get?.("content-type") || "",
  ).toLowerCase();
  if (type && !/^image\/(?:png|jpeg|jpg|webp|gif|avif)/.test(type))
    throw new Error(`${provider} did not return an image.`);
  const declared = Number(response.headers?.get?.("content-length") || 0);
  if (declared > MAX_IMAGE_BYTES)
    throw new Error("The image response is too large.");
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!bytes.length || bytes.length > MAX_IMAGE_BYTES)
    throw new Error("The image response is empty or too large.");
  if (
    !/^(?:89504e470d0a1a0a|ffd8ff|52494646|47494638|000000.{2}66747970)/i.test(
      bytes.subarray(0, 12).toString("hex"),
    )
  )
    throw new Error(`${provider} did not return a supported image.`);
  return bytes;
}

function base64Image(value) {
  if (typeof value !== "string" || !value.trim())
    throw new Error("The image service did not return image data.");
  const encoded = value.startsWith("data:")
    ? value.slice(value.indexOf(",") + 1)
    : value;
  if (!/^[A-Za-z0-9+/=\s]+$/.test(encoded))
    throw new Error("The image service returned invalid image data.");
  const bytes = Buffer.from(encoded.replace(/\s/g, ""), "base64");
  if (!bytes.length || bytes.length > MAX_IMAGE_BYTES)
    throw new Error("The image response is empty or too large.");
  if (
    !/^(?:89504e470d0a1a0a|ffd8ff|52494646|47494638|000000.{2}66747970)/i.test(
      bytes.subarray(0, 12).toString("hex"),
    )
  )
    throw new Error("The image service returned unsupported image data.");
  return bytes;
}

async function pollinations(prompt, dimensions, config, signal, fetcher) {
  const width = Math.min(768, dimensions.width),
    height = Math.min(768, dimensions.height);
  const endpoint = new URL(`${classicEndpoint}${encodeURIComponent(prompt)}`);
  endpoint.searchParams.set("width", String(width));
  endpoint.searchParams.set("height", String(height));
  endpoint.searchParams.set("seed", String(randomInt(1, 2_147_483_647)));
  if (config.imageApiKey) {
    const authenticated = new URL(
      `https://gen.pollinations.ai/image/${encodeURIComponent(prompt)}`,
    );
    authenticated.searchParams.set("width", String(dimensions.width));
    authenticated.searchParams.set("height", String(dimensions.height));
    if (config.imageModel)
      authenticated.searchParams.set("model", config.imageModel);
    authenticated.searchParams.set("seed", String(randomInt(1, 2_147_483_647)));
    const response = await fetcher(authenticated, {
      headers: headers(config),
      redirect: "error",
      signal,
    });
    return imageResponse(response, "Pollinations");
  }
  const response = await fetcher(endpoint, { redirect: "error", signal });
  return imageResponse(response, "Pollinations");
}

function workflow(prompt, dimensions, model) {
  return {
    1: { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: model } },
    2: {
      class_type: "CLIPTextEncode",
      inputs: { text: prompt, clip: ["1", 1] },
    },
    3: {
      class_type: "CLIPTextEncode",
      inputs: { text: negative, clip: ["1", 1] },
    },
    4: {
      class_type: "EmptyLatentImage",
      inputs: {
        width: Math.round(dimensions.width / 8) * 8,
        height: Math.round(dimensions.height / 8) * 8,
        batch_size: 1,
      },
    },
    5: {
      class_type: "KSampler",
      inputs: {
        seed: randomInt(1, 2_147_483_647),
        steps: 25,
        cfg: 7,
        sampler_name: "euler",
        scheduler: "normal",
        denoise: 1,
        model: ["1", 0],
        positive: ["2", 0],
        negative: ["3", 0],
        latent_image: ["4", 0],
      },
    },
    6: {
      class_type: "VAEDecode",
      inputs: { samples: ["5", 0], vae: ["1", 2] },
    },
    7: {
      class_type: "SaveImage",
      inputs: { filename_prefix: "orbit", images: ["6", 0] },
    },
  };
}

function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted)
      return reject(new Error("Image generation cancelled."));
    const stop = () => {
      clearTimeout(timer);
      reject(new Error("Image generation cancelled."));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", stop);
      resolve();
    }, ms);
    signal?.addEventListener("abort", stop, { once: true });
  });
}

async function comfy(prompt, dimensions, config, signal, fetcher) {
  const base = config.imageBaseURL;
  let model = config.imageModel;
  if (!model) {
    const data = await jsonResponse(
      await fetcher(url(base, "object_info/CheckpointLoaderSimple"), {
        headers: headers(config),
        redirect: "error",
        signal,
      }),
      "ComfyUI",
    );
    const list = data?.CheckpointLoaderSimple?.input?.required?.ckpt_name?.[0];
    if (!Array.isArray(list) || !list.length)
      throw new Error("ComfyUI did not report an installed checkpoint.");
    model =
      list.find((name) =>
        /sd[_ -]?xl|juggernaut|dreamshaper|realistic|deliberate|pony|illustrious/i.test(
          name,
        ),
      ) ||
      list.find(
        (name) => !/flux|sd3|z[-_]?image|qwen|inpaint|refiner/i.test(name),
      ) ||
      list[0];
  }
  const queued = await jsonResponse(
    await fetcher(url(base, "prompt"), {
      method: "POST",
      headers: { ...headers(config), "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt: workflow(prompt, dimensions, model),
        client_id: randomUUID(),
      }),
      redirect: "error",
      signal,
    }),
    "ComfyUI",
  );
  if (!queued?.prompt_id)
    throw new Error("ComfyUI did not accept the image request.");
  while (true) {
    checkAbort(signal);
    const history = await jsonResponse(
      await fetcher(
        url(base, `history/${encodeURIComponent(queued.prompt_id)}`),
        { headers: headers(config), redirect: "error", signal },
      ),
      "ComfyUI",
    );
    const entry = history?.[queued.prompt_id];
    if (entry?.status?.status_str === "error")
      throw new Error("ComfyUI could not render the image.");
    const outputs = Object.values(entry?.outputs || {}).flatMap(
      (item) => item?.images || [],
    );
    if (outputs.length) {
      const output =
        outputs.find((item) => item.type === "output" && item.filename) ||
        outputs.find((item) => item.filename);
      if (!output) throw new Error("ComfyUI did not return an output image.");
      const endpoint = new URL(url(base, "view"));
      endpoint.searchParams.set("filename", output.filename);
      if (output.subfolder)
        endpoint.searchParams.set("subfolder", output.subfolder);
      endpoint.searchParams.set("type", output.type || "output");
      return imageResponse(
        await fetcher(endpoint, {
          headers: headers(config),
          redirect: "error",
          signal,
        }),
        "ComfyUI",
      );
    }
    if (entry?.status?.completed)
      throw new Error("ComfyUI completed without an output image.");
    await delay(800, signal);
  }
}

async function automatic(prompt, dimensions, config, signal, fetcher) {
  const body = {
    prompt,
    negative_prompt: negative,
    width: dimensions.width,
    height: dimensions.height,
    steps: 25,
    cfg_scale: 7,
    batch_size: 1,
    n_iter: 1,
    seed: -1,
    send_images: true,
    ...(config.imageModel
      ? { override_settings: { sd_model_checkpoint: config.imageModel } }
      : {}),
  };
  const data = await jsonResponse(
    await fetcher(url(config.imageBaseURL, "sdapi/v1/txt2img"), {
      method: "POST",
      headers: { ...headers(config), "Content-Type": "application/json" },
      body: JSON.stringify(body),
      redirect: "error",
      signal,
    }),
    "Stable Diffusion WebUI",
  );
  if (!Array.isArray(data?.images) || !data.images.length)
    throw new Error("Stable Diffusion WebUI did not return an output image.");
  return base64Image(data.images[0]);
}

function openAISize(dimensions) {
  if (dimensions.width / dimensions.height > 1.2) return "1536x1024";
  if (dimensions.height / dimensions.width > 1.2) return "1024x1536";
  return "1024x1024";
}

async function openAI(prompt, dimensions, config, signal, fetcher) {
  const base = config.imageBaseURL || "https://api.openai.com/v1";
  const data = await jsonResponse(
    await fetcher(url(base, "images/generations"), {
      method: "POST",
      headers: { ...headers(config), "Content-Type": "application/json" },
      body: JSON.stringify({
        model: config.imageModel || "gpt-image-1",
        prompt,
        n: 1,
        size: openAISize(dimensions),
      }),
      redirect: "error",
      signal,
    }),
    "OpenAI-compatible",
  );
  const image = data?.data?.[0];
  if (image?.b64_json) return base64Image(image.b64_json);
  if (image?.url) {
    const endpoint = new URL(image.url, base);
    const baseURL = new URL(base);
    if (
      endpoint.protocol !== "https:" ||
      (endpoint.origin !== baseURL.origin &&
        !/^(?:oaidalleapiprodscus|dalleprodsec)\.blob\.core\.windows\.net$/i.test(
          endpoint.hostname,
        ))
    )
      throw new Error("The image service returned an unsupported image URL.");
    return imageResponse(
      await fetcher(endpoint, { redirect: "error", signal }),
      "OpenAI-compatible",
    );
  }
  throw new Error("The image service did not return an output image.");
}

function selectedProvider(config) {
  return config.imageProvider || "auto";
}

export function imageProvider(config) {
  const selected = selectedProvider(config);
  if (selected !== "auto") return selected;
  if (config.imageBaseURL) return "comfyui";
  if (config.imageApiKey) return "openai";
  return "pollinations";
}

export function browserHandoff(config, enabled = false) {
  return Boolean(
    enabled &&
      !config.imageBaseURL &&
      !config.imageApiKey &&
      ["auto", "pollinations"].includes(config.imageProvider || "auto"),
  );
}

export function browserImageRequest(
  id,
  args,
  language = "english",
  stepId = null,
) {
  const dimensions = dimension(
    args.prompt,
    args.width && args.height
      ? { width: args.width, height: args.height }
      : undefined,
  );
  return {
    id,
    imageId: randomUUID(),
    prompt: args.prompt,
    modelPrompt: imageModelPrompt(args.prompt),
    ...dimensions,
    language,
    ...(stepId ? { stepId } : {}),
    successText: imageSuccess({ kind: "ai" }, language),
    fallbackText: imageSuccess({ kind: "illustration" }, language),
  };
}

export function imageProviderLabel(provider) {
  return (
    {
      auto: "Automatic",
      browser: "On-device AI",
      offline: "Offline illustration",
      pollinations: "Pollinations",
      comfyui: "ComfyUI",
      automatic1111: "Stable Diffusion WebUI",
      openai: "OpenAI-compatible",
    }[provider] || "Automatic"
  );
}

export function imageDirectory(config) {
  return path.join(
    config.imageWorkspace || config.workspace,
    "generated-images",
  );
}

export async function readGeneratedImage(config, filename) {
  if (
    typeof filename !== "string" ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.png$/i.test(
      filename,
    )
  )
    throw new Error("Image not found.");
  const { target } = await safePath(
    config.imageWorkspace || config.workspace,
    `generated-images/${filename}`,
  );
  const real = await fs.realpath(target);
  if (real !== target) throw new Error("Image not found.");
  return fs.readFile(real);
}

export async function saveBrowserImage(config, id, bytes) {
  if (
    typeof id !== "string" ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)
  )
    throw new Error("Invalid image identifier.");
  if (
    !Buffer.isBuffer(bytes) ||
    bytes.length < 24 ||
    bytes.length > 8 * 1024 * 1024 ||
    bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a"
  )
    throw new Error("Provide a PNG image under 8 MB.");
  const metadata = await sharp(bytes, {
    limitInputPixels: 4096 * 4096,
  }).metadata();
  if (
    metadata.format !== "png" ||
    !metadata.width ||
    !metadata.height ||
    metadata.width < 64 ||
    metadata.height < 64 ||
    metadata.width > 4096 ||
    metadata.height > 4096
  )
    throw new Error("Image dimensions must be between 64 and 4096 pixels.");
  const filename = `${id.toLowerCase()}.png`;
  const root = config.imageWorkspace || config.workspace;
  const { target } = await safePath(root, `generated-images/${filename}`);
  await fs.mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
  try {
    await fs.writeFile(target, bytes, { flag: "wx", mode: 0o600 });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    if (!(await fs.readFile(target)).equals(bytes))
      throw new Error("This image identifier already exists.");
  }
  return {
    id: id.toLowerCase(),
    filename,
    url: `/api/images/${filename}`,
    downloadUrl: `/api/images/${filename}?download=1`,
    width: metadata.width,
    height: metadata.height,
  };
}

export async function generateImage({ prompt, width, height, config, signal }) {
  if (typeof prompt !== "string" || !prompt.trim())
    throw new Error("Describe the image you want to generate.");
  if (
    (width !== undefined || height !== undefined) &&
    (!Number.isInteger(width) ||
      !Number.isInteger(height) ||
      width < 64 ||
      height < 64 ||
      width > 4096 ||
      height > 4096)
  )
    throw new Error(
      "Image dimensions must be whole pixels between 64 and 4096.",
    );
  const dimensions = dimension(
    prompt,
    width && height ? { width, height } : undefined,
  );
  const provider = imageProvider(config);
  const fetcher = config.imageFetch || httpFetch;
  let output,
    fallback = false,
    kind = "ai",
    used = provider;
  if (provider === "offline") {
    kind = "illustration";
  } else {
    try {
      const timeout =
        provider === "pollinations" && !config.imageApiKey
          ? 10_000
          : config.imageTimeout || 45_000;
      const requestSignal = signalFor(signal, timeout);
      if (provider === "comfyui")
        output = await comfy(
          prompt,
          dimensions,
          config,
          requestSignal,
          fetcher,
        );
      else if (provider === "automatic1111")
        output = await automatic(
          prompt,
          dimensions,
          config,
          requestSignal,
          fetcher,
        );
      else if (provider === "openai")
        output = await openAI(
          prompt,
          dimensions,
          config,
          requestSignal,
          fetcher,
        );
      else if (provider === "pollinations")
        output = await pollinations(
          prompt,
          dimensions,
          config,
          requestSignal,
          fetcher,
        );
      else throw new Error("Unknown image provider.");
      checkAbort(signal);
      output = await rasterize(output);
    } catch (error) {
      if (signal?.aborted) throw new Error("Image generation cancelled.");
      if (config.imageFallback === false) throw error;
      fallback = true;
      kind = "illustration";
      used = "offline";
    }
  }
  if (kind === "illustration") {
    output = await renderOffline(prompt, dimensions);
  }
  const id = randomUUID();
  const filename = `${id}.png`;
  const root = config.imageWorkspace || config.workspace;
  await fs.mkdir(root, { recursive: true });
  const { target } = await safePath(root, `generated-images/${filename}`);
  await fs.mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
  await fs.writeFile(target, output.buffer || output.data, {
    flag: "wx",
    mode: 0o600,
  });
  const actualWidth = output.width || output.info?.width || dimensions.width;
  const actualHeight =
    output.height || output.info?.height || dimensions.height;
  return {
    id,
    filename,
    url: `/api/images/${filename}`,
    downloadUrl: `/api/images/${filename}?download=1`,
    prompt,
    width: actualWidth,
    height: actualHeight,
    provider: used,
    kind,
    fallback,
    note: fallback
      ? "The AI image service was unavailable; an offline illustration was generated instead."
      : kind === "illustration"
        ? "Created locally as a procedural illustration; no AI model was used."
        : "Created with an image model.",
  };
}

export function imageSuccess(result, language = "english") {
  if (language === "urdu")
    return result.kind === "illustration"
      ? "تصویر تیار ہے۔ یہ آف لائن تصویری مثال ہے، AI ماڈل سے نہیں بنی۔"
      : "آپ کی تصویر تیار ہے۔";
  if (language === "roman")
    return result.kind === "illustration"
      ? "Tasveer tayyar hai. Yeh offline illustration hai, AI model se nahi bani."
      : "Aapki tasveer tayyar hai.";
  return result.kind === "illustration"
    ? "Here’s your offline illustration. No AI model was used for this image."
    : "Here’s your generated image.";
}

export function imageCapability(language = "english") {
  if (language === "urdu")
    return "جی ہاں، میں تصویر بنا سکتا ہوں۔ Orbit کی جانب سے امیج کوٹہ یا مواد کا فلٹر نہیں ہے۔ معاون براؤزر میں پہلی بار تقریباً 400 MB ڈاؤن لوڈ کے بعد AI اسی ڈیوائس پر چل سکتا ہے۔ اگر AI دستیاب نہ ہو تو آف لائن تصویری مثال بنتی ہے۔ عوامی خدمات اور ماڈل لائسنس کی اپنی شرائط ہو سکتی ہیں۔";
  if (language === "roman")
    return "Haan, main tasveer bana sakta hoon. Orbit ki taraf se koi image quota ya content filter nahi hai. Supported browser mein pehli baar lagbhag 400 MB download ke baad AI isi device par chal sakta hai. AI available na ho to offline illustration ban jati hai. Public services aur model licenses ki apni shartein ho sakti hain.";
  return "Yes, I can generate images. Orbit adds no image quota or content filter. Supported browsers can run AI on-device after a one-time download of about 400 MB; otherwise Orbit can try a public service or create an offline illustration. Public providers and model licenses can have their own terms.";
}

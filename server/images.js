import fs from "node:fs/promises";
import path from "node:path";
import { randomInt, randomUUID } from "node:crypto";
import { httpFetch } from "./http.js";
import {
  imageDimensions,
  imageFormat,
  imageModelPrompt,
  imageNegativePrompt,
  imageStyle,
  imageStylePrompt,
} from "../shared/image-intent.js";
import {
  gifDimensions,
  offlinePeopleSupport,
  rasterize,
  renderOffline,
  renderOfflineAnimation,
} from "./image-art.js";
import { safePath } from "./workspace.js";
import sharp from "sharp";

const classicEndpoint = "https://image.pollinations.ai/prompt/";
const pollinationsStillModel = "black-forest-labs/flux.2-klein-4b";
const pollinationsAnimationModel = "hotshotco/hotshot-xl";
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

function offlineUnsupportedNote(reason) {
  if (reason === "count")
    return "The offline renderer cannot determine how many people to draw. No image was generated; specify the count or use an available AI image model.";
  if (reason === "limit")
    return "The offline renderer supports schematic scenes of up to 12 people. No image was generated; use an available AI image model for a larger group.";
  if (reason === "appearance")
    return "The offline renderer cannot reproduce the requested nudity or detailed appearance. No image was generated; use an available AI image model for this detail.";
  return "The offline renderer cannot reproduce this people scene. No image was generated; use an available AI image model.";
}

function providerError(provider, status) {
  const reason =
    provider === "Pollinations" && status === 401
      ? " The secret API key is missing or invalid."
      : provider === "Pollinations" && status === 403
        ? " The API key does not have permission for this model."
        : provider === "Pollinations" && status === 402
          ? " The account or key balance cannot cover this request."
          : provider === "Pollinations" && status === 429
            ? " The provider rate limit was reached."
            : "";
  return new Error(
    `${provider} image service returned HTTP ${status}.${reason}`,
  );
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

function pollinationsDimensions(dimensions, model) {
  if (model === pollinationsAnimationModel) return { width: 512, height: 512 };
  const klein =
    /^(?:black-forest-labs\/flux\.2-klein-4b|flux-klein|klein|tongyi-mai\/z-image-turbo|z-image|z-image-turbo|zimage)$/i.test(
      model,
    );
  const microsoft = /^microsoft\/mai-image-/i.test(model);
  if (klein || microsoft) {
    const minimum = microsoft ? 768 : 256;
    const fitScale = Math.sqrt(
      2_359_296 / (dimensions.width * dimensions.height),
    );
    const maximumScale = Math.min(1, fitScale);
    const minimumScale =
      minimum / Math.min(dimensions.width, dimensions.height);
    const scale =
      minimumScale <= fitScale
        ? Math.max(maximumScale, minimumScale)
        : maximumScale;
    const side = (value) =>
      Math.max(
        minimum,
        microsoft
          ? Math.round((value * scale) / 16) * 16
          : Math.round(value * scale),
      );
    return { width: side(dimensions.width), height: side(dimensions.height) };
  }
  return dimensions;
}

async function pollinations(
  prompt,
  dimensions,
  config,
  signal,
  fetcher,
  format,
) {
  if (format === "gif" && !config.imageApiKey)
    throw new Error(
      "Animated AI requires a configured Pollinations secret key.",
    );
  const model =
    format === "gif"
      ? config.imageAnimationModel || pollinationsAnimationModel
      : config.imageModel || pollinationsStillModel;
  if (config.imageApiKey) {
    const endpoint = new URL(
      `https://gen.pollinations.ai/image/${encodeURIComponent(prompt)}`,
    );
    const size = pollinationsDimensions(dimensions, model);
    endpoint.searchParams.set("width", String(size.width));
    endpoint.searchParams.set("height", String(size.height));
    endpoint.searchParams.set("model", model);
    endpoint.searchParams.set("seed", String(randomInt(1, 2_147_483_647)));
    if (format === "gif" && model !== pollinationsAnimationModel) {
      endpoint.searchParams.set("output_format", "gif");
      endpoint.searchParams.set("frame_count", "8");
      endpoint.searchParams.set("frame_duration_ms", "120");
    }
    const response = await fetcher(endpoint, {
      headers: headers(config),
      redirect: "error",
      signal,
    });
    return imageResponse(response, "Pollinations");
  }
  const scale = Math.min(
    1,
    768 / Math.max(dimensions.width, dimensions.height),
  );
  const endpoint = new URL(`${classicEndpoint}${encodeURIComponent(prompt)}`);
  endpoint.searchParams.set(
    "width",
    String(Math.max(64, Math.round(dimensions.width * scale))),
  );
  endpoint.searchParams.set(
    "height",
    String(Math.max(64, Math.round(dimensions.height * scale))),
  );
  endpoint.searchParams.set("seed", String(randomInt(1, 2_147_483_647)));
  const response = await fetcher(endpoint, { redirect: "error", signal });
  return imageResponse(response, "Pollinations");
}

function workflow(prompt, dimensions, model, style) {
  return {
    1: { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: model } },
    2: {
      class_type: "CLIPTextEncode",
      inputs: { text: prompt, clip: ["1", 1] },
    },
    3: {
      class_type: "CLIPTextEncode",
      inputs: { text: imageNegativePrompt(style, prompt), clip: ["1", 1] },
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

async function comfy(prompt, dimensions, config, signal, fetcher, style) {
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
        prompt: workflow(prompt, dimensions, model, style),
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

async function automatic(prompt, dimensions, config, signal, fetcher, style) {
  const body = {
    prompt,
    negative_prompt: imageNegativePrompt(style, prompt),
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
  if (config.imageApiKey)
    return String(config.imageApiKey).startsWith("sk_")
      ? "pollinations"
      : "openai";
  return "pollinations";
}

export function browserHandoff(
  config,
  enabled = false,
  prompt = "",
  format = imageFormat(prompt),
) {
  return Boolean(
    enabled &&
      format === "png" &&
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
  const style = args.style || imageStyle(args.prompt);
  const format = args.format || imageFormat(args.prompt);
  const offlinePeople = offlinePeopleSupport(args.prompt);
  const subjectPrompt = imageModelPrompt(args.prompt);
  return {
    id,
    imageId: randomUUID(),
    prompt: args.prompt,
    subjectPrompt,
    modelPrompt: imageStylePrompt(subjectPrompt, style, format, true),
    style,
    format,
    ...dimensions,
    language,
    ...(stepId ? { stepId } : {}),
    successText: imageSuccess({ kind: "ai", style, format }, language),
    fallbackText: imageSuccess(
      offlinePeople && !offlinePeople.supported
        ? {
            kind: "unsupported",
            offlineUnsupported: offlinePeople.reason,
            style,
            format,
          }
        : {
            kind: "illustration",
            subject: offlinePeople ? "people" : undefined,
            style,
            format,
          },
      language,
    ),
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
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.(?:png|gif)$/i.test(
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

export async function generateImage({
  prompt,
  width,
  height,
  style: requestedStyle,
  format: requestedFormat,
  config,
  signal,
}) {
  if (typeof prompt !== "string" || !prompt.trim())
    throw new Error("Describe the image you want to generate.");
  if (
    requestedStyle !== undefined &&
    !["realistic", "anime", "animation", "illustration"].includes(
      requestedStyle,
    )
  )
    throw new Error(
      "Image style must be realistic, anime, animation or illustration.",
    );
  if (
    requestedFormat !== undefined &&
    !["png", "gif"].includes(requestedFormat)
  )
    throw new Error("Image format must be png or gif.");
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
  const style = requestedStyle || imageStyle(prompt);
  const format = requestedFormat || imageFormat(prompt);
  const modelPrompt = imageStylePrompt(imageModelPrompt(prompt), style, format);
  const explicitSize = Boolean(
    (width && height) ||
      /\b\d{2,4}\s*[x×]\s*\d{2,4}\b|\b\d{1,2}\s*:\s*\d{1,2}\b|\b(?:portrait|vertical|landscape|horizontal|wide|widescreen|banner|desktop|header)\b|عمودی|افقی/i.test(
        prompt,
      ),
  );
  let output,
    fallback = false,
    kind = "ai",
    used = provider,
    fallbackReason = "";
  if (provider === "offline") {
    kind = "illustration";
  } else {
    try {
      if (format === "gif" && provider !== "pollinations")
        throw new Error("This image backend does not support animated GIFs.");
      const timeout =
        provider === "pollinations" && !config.imageApiKey
          ? 10_000
          : config.imageTimeout || 45_000;
      const requestSignal = signalFor(signal, timeout);
      if (provider === "comfyui")
        output = await comfy(
          modelPrompt,
          dimensions,
          config,
          requestSignal,
          fetcher,
          style,
        );
      else if (provider === "automatic1111")
        output = await automatic(
          modelPrompt,
          dimensions,
          config,
          requestSignal,
          fetcher,
          style,
        );
      else if (provider === "openai")
        output = await openAI(
          modelPrompt,
          dimensions,
          config,
          requestSignal,
          fetcher,
        );
      else if (provider === "pollinations")
        output = await pollinations(
          modelPrompt,
          dimensions,
          config,
          requestSignal,
          fetcher,
          format,
        );
      else throw new Error("Unknown image provider.");
      checkAbort(signal);
      output = await rasterize(output, {
        format,
        ...(format === "gif"
          ? gifDimensions(dimensions)
          : explicitSize
            ? dimensions
            : {}),
      });
    } catch (error) {
      if (signal?.aborted) throw new Error("Image generation cancelled.");
      if (config.imageFallback === false) throw error;
      fallback = true;
      kind = "illustration";
      used = "offline";
      if (
        provider === "pollinations" &&
        /HTTP (401|402|403|429)|Animated AI requires|did not return an animated GIF/i.test(
          error.message || "",
        )
      )
        fallbackReason = error.message;
      else if (/does not support animated GIFs/i.test(error.message || ""))
        fallbackReason = error.message;
    }
  }
  const offlinePeople =
    kind === "illustration" ? offlinePeopleSupport(prompt) : null;
  if (offlinePeople && !offlinePeople.supported) {
    return {
      id: randomUUID(),
      prompt,
      width: dimensions.width,
      height: dimensions.height,
      provider: "offline",
      kind: "unsupported",
      style,
      format,
      fallback,
      offlineUnsupported: offlinePeople.reason,
      note: offlineUnsupportedNote(offlinePeople.reason),
    };
  }
  if (kind === "illustration") {
    output =
      format === "gif"
        ? await renderOfflineAnimation(prompt, dimensions)
        : await renderOffline(prompt, dimensions);
  }
  const id = randomUUID();
  const filename = `${id}.${format}`;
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
    ...(used === "pollinations" && kind === "ai"
      ? {
          model: config.imageApiKey
            ? format === "gif"
              ? config.imageAnimationModel || pollinationsAnimationModel
              : config.imageModel || pollinationsStillModel
            : "sana",
        }
      : {}),
    kind,
    style,
    format,
    fallback,
    ...(output?.subject === "people" ? { subject: "people" } : {}),
    ...(output?.people?.supported ? { offlineSchematic: true } : {}),
    note: fallback
      ? fallbackReason
        ? `The AI image service was unavailable. ${fallbackReason} An offline ${format === "gif" ? "animation" : "illustration"} was generated instead.${output?.people?.supported ? " People are shown as a schematic only; exact appearance, clothing and interactions may not match." : ""}`
        : `The AI image service was unavailable; an offline ${format === "gif" ? "animation" : "illustration"} was generated instead.${output?.people?.supported ? " People are shown as a schematic only; exact appearance, clothing and interactions may not match." : ""}`
      : kind === "illustration"
        ? `Created locally as a procedural ${format === "gif" ? "animation" : "illustration"}; no AI model was used.${output?.people?.supported ? " People are shown as a schematic only; exact appearance, clothing and interactions may not match." : ""}`
        : format === "gif"
          ? "Created as an animated GIF with an AI model."
          : "Created with an image model.",
  };
}

export function imageSuccess(result, language = "english") {
  if (result.kind === "unsupported") {
    if (language === "urdu")
      return result.offlineUnsupported === "count"
        ? "آف لائن رینڈرر لوگوں کی واضح تعداد نہیں سمجھ سکا، اس لیے کوئی تصویر نہیں بنی۔ کتنے لوگ ہونے چاہئیں بتائیں یا دستیاب AI امیج ماڈل استعمال کریں۔"
        : result.offlineUnsupported === "limit"
          ? "آف لائن رینڈرر 12 سے زیادہ لوگوں کا خاکہ نہیں بنا سکتا، اس لیے کوئی تصویر نہیں بنی۔ بڑے گروپ کے لیے دستیاب AI امیج ماڈل استعمال کریں۔"
          : "آف لائن رینڈرر مطلوبہ ظاہری تفصیل یا برہنگی درست طریقے سے نہیں بنا سکتا، اس لیے کوئی تصویر نہیں بنی۔ اس تفصیل کے لیے دستیاب AI امیج ماڈل استعمال کریں۔";
    if (language === "roman")
      return result.offlineUnsupported === "count"
        ? "Offline renderer logon ki clear tadaad nahi samajh saka, is liye koi tasveer nahi bani. Kitne log chahiye batayein ya available AI image model use karein."
        : result.offlineUnsupported === "limit"
          ? "Offline renderer 12 se zyada logon ka schematic nahi bana sakta, is liye koi tasveer nahi bani. Bade group ke liye available AI image model use karein."
          : "Offline renderer requested appearance ya nudity ko accurately nahi bana sakta, is liye koi tasveer nahi bani. Is detail ke liye available AI image model use karein.";
    return offlineUnsupportedNote(result.offlineUnsupported);
  }
  if (result.subject === "people" && result.kind === "illustration") {
    if (language === "urdu")
      return "یہ آف لائن خاکہ ہے، AI سے نہیں بنا؛ لوگوں کی تعداد دکھائی گئی ہے، لیکن ظاہری تفصیل، لباس یا تعامل بالکل میل نہیں کھا سکتے۔";
    if (language === "roman")
      return "Yeh offline schematic hai, AI se nahi bana. Logon ki tadaad dikhayi gayi hai, lekin exact appearance, kapde ya interaction match nahi ho sakte.";
    return "This is an offline schematic, not AI or a photograph. The requested person count is shown, but exact appearance, clothing and interactions may not match.";
  }
  if (language === "urdu")
    return result.format === "gif"
      ? result.kind === "illustration"
        ? "اینیمیشن تیار ہے۔ یہ آف لائن GIF ہے؛ AI ماڈل سے نہیں بنی۔"
        : "آپ کی متحرک GIF تیار ہے۔"
      : result.kind === "illustration"
        ? "تصویر تیار ہے۔ یہ آف لائن تصویری مثال ہے، AI ماڈل سے نہیں بنی؛ یہ فوٹو ریلسٹک نہیں ہے۔"
        : "آپ کی تصویر تیار ہے۔";
  if (language === "roman")
    return result.format === "gif"
      ? result.kind === "illustration"
        ? "Animation tayyar hai. Yeh offline GIF hai; AI model se nahi bani."
        : "Aapki animated GIF tayyar hai."
      : result.kind === "illustration"
        ? "Tasveer tayyar hai. Yeh offline illustration hai, AI model se nahi bani; yeh photorealistic nahi hai."
        : "Aapki tasveer tayyar hai.";
  return result.format === "gif"
    ? result.kind === "illustration"
      ? "Here’s your offline animation. No AI model was used for this GIF."
      : "Here’s your animated GIF."
    : result.kind === "illustration"
      ? "Here’s your offline illustration. No AI model was used for this image; it is not photorealistic."
      : "Here’s your generated image.";
}

export function imageFeedback(language = "english") {
  if (language === "urdu")
    return "آپ کی تفصیل کے مطابق افراد، تعداد اور ان کا تعامل ایک ہی منظر میں ہونا چاہیے۔ اگر نتیجہ صرف ایک شخص دکھائے تو وہ درست نہیں ہے۔ Orbit اب تفصیل کو امیج ماڈل تک بھیجتا ہے، لیکن ماڈل ہر تفصیل کی ضمانت نہیں دے سکتا۔ آف لائن رینڈرر صرف خاکہ بنا سکتا ہے؛ واضح تعداد نہ ہو یا مطلوبہ ظاہری تفصیل آف لائن ممکن نہ ہو تو تصویر نہیں بناتا۔ اصل پرامپٹ بھیج دیں تاکہ میں دیکھ سکوں کون سی تفصیل چھوٹ رہی ہے۔";
  if (language === "roman")
    return "Aapki description ke mutabiq persons, unki tadaad aur aapas ka action ek hi scene mein hona chahiye. Agar sirf ek shakhs dikh raha hai, woh sahi nahi hai. Orbit ab ye details image model tak bhejta hai, lekin model har detail ki guarantee nahi de sakta. Offline renderer sirf schematic bana sakta hai; clear count na ho ya requested appearance offline possible na ho to image nahi banata. Exact prompt bhej dein taake main dekh sakoon kaunsi detail chhoot rahi hai.";
  return "The requested people, count and interaction should appear in the same scene; showing only one person is not correct. Orbit now passes those details to the image model, but models cannot guarantee every detail. The offline renderer can only make a schematic, and it will not generate an image when the count or requested appearance cannot be represented. Send the exact prompt so I can check which detail was lost.";
}

export function imageCapability(language = "english", restriction = false) {
  if (restriction) {
    if (language === "urdu")
      return "Orbit کی طرف سے امیج کوٹہ یا مواد کا فلٹر نہیں ہے، لیکن AI فراہم کنندگان اور ماڈلز کی اپنی حفاظتی پالیسیاں ہوتی ہیں؛ Orbit انہیں بائی پاس نہیں کرتا۔ اس لیے غیر سنسرڈ آؤٹ پٹ کی ضمانت نہیں ہے۔ اگر Chat نے براہ راست انکار کیا تو وہ عمومی چیٹ ماڈل کا جواب ہو سکتا ہے، امیج ٹول کا نہیں۔ «pic bna» اب امیج ٹول کو بھیجا جاتا ہے۔";
    if (language === "roman")
      return "Orbit ki taraf se image quota ya content filter nahi hai, lekin AI providers aur models ki apni safety policies hoti hain; Orbit unki policy bypass nahi karta. Is liye uncensored output ki guarantee nahi hai. Agar Chat ne seedha refusal diya, woh general chat model ka jawab ho sakta hai, image tool ka nahi. 'pic bna' ab image tool ko bheja jata hai.";
    return "Orbit adds no image quota or content filter, but AI providers and models can enforce their own safety policies; Orbit does not bypass them. Uncensored output is therefore not guaranteed. A refusal written directly in Chat may come from the general chat model, not the image tool. The 'pic bna' shorthand now routes to the image tool.";
  }
  if (language === "urdu")
    return "جی ہاں، میں تصویر بنا سکتا ہوں۔ عام تصاویر کے لیے حقیقی/فوٹوگرافک انداز پہلے سے منتخب ہے؛ اینیمے، 3D انداز یا متحرک GIF بھی مانگ سکتے ہیں۔ Orbit کی جانب سے امیج کوٹہ یا مواد کا فلٹر نہیں ہے، لیکن کسی بھی AI فراہم کنندہ یا ماڈل کے لیے غیر سنسرڈ آؤٹ پٹ کی ضمانت نہیں ہے؛ وہ اپنی پالیسی کے تحت درخواست روک سکتے ہیں؛ Orbit انہیں بائی پاس نہیں کرتا۔ معاون براؤزر میں AI ڈیوائس پر چل سکتا ہے، ورنہ آف لائن تصویری مثال واضح طور پر نشان زد ہوتی ہے۔";
  if (language === "roman")
    return "Haan, main tasveer bana sakta hoon. Realistic style default hai; anime, 3D style ya animated GIF bhi keh sakte hain. Orbit ki taraf se image quota ya content filter nahi hai, lekin kisi AI provider ya model ke liye uncensored output ki guarantee nahi hai; woh apni policy ke tehat request rok sakte hain; Orbit unki policy bypass nahi karta. Supported browser mein AI device par chal sakta hai; warna offline illustration saaf label hoti hai.";
  return "Yes, I can generate images. Realistic style is the default; you can also request anime, 3D style or an animated GIF. Orbit adds no image quota or content filter, but it cannot guarantee uncensored output: AI providers and models may reject requests under their own policies; Orbit does not bypass them. Supported browsers can run AI on-device; otherwise an offline illustration is clearly labeled.";
}

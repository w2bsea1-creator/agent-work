const modelRevision = "1ddd730293a25d47a4393a372c21c18f00c16dfa";
const modelBase = `https://huggingface.co/utkucoban/NanoDiffuser/resolve/${modelRevision}`;
const cacheName = "orbit-nanodiffuser-v1";
const assetSizes = {
  "manifest.json": 679,
  "tokenizer/tokenizer.json": 3_642_073,
  "tokenizer/tokenizer_config.json": 391,
  "text_encoder_q4.onnx": 165_192,
  "text_encoder_q4.onnx.data": 66_276_792,
  "unet_mixed_q4q8.onnx": 58_597_136,
  "unet_mixed_q4q8.onnx.data": 269_300_480,
  "vae_decoder_fp16.onnx": 29_879,
  "vae_decoder_fp16.onnx.data": 2_441_088,
};
const totalBytes = Object.values(assetSizes).reduce(
  (sum, size) => sum + size,
  0,
);
let capability;
let queue = Promise.resolve();

export function browserPromptTokens(
  tokenizer,
  prompt,
  subject = "",
  limit = 75,
) {
  const encode = (value) =>
    tokenizer.encode(value, { add_special_tokens: false, truncation: false })
      .ids;
  const full = encode(prompt);
  if (full.length <= limit) return full;
  const value = String(subject || "").trim();
  const marker = prompt.indexOf("Subject: ");
  const position = value
    ? marker >= 0 && prompt.slice(marker + 9).startsWith(value)
      ? marker + 9
      : prompt.indexOf(value)
    : -1;
  if (position < 0) return full.slice(0, limit);
  const prefix = prompt.slice(0, position);
  const prefixTokens = encode(prefix);
  const words = value.split(/\s+/);
  const available = limit - prefixTokens.length;
  if (available < 4) return full.slice(0, limit);
  const tailBudget = Math.min(20, Math.max(4, Math.floor(available / 3)));
  const tail = [];
  while (
    tail.length < words.length &&
    encode(words.slice(-tail.length - 1).join(" ")).length <= tailBudget
  )
    tail.unshift(words[words.length - tail.length - 1]);
  const head = [];
  const tailText = tail.join(" ");
  for (const word of words.slice(0, words.length - tail.length)) {
    const candidate = [...head, word].join(" ");
    const combined = tailText ? `${candidate} ... ${tailText}` : candidate;
    if (encode(combined).length > available) break;
    head.push(word);
  }
  const compact = [head.join(" "), tailText].filter(Boolean).join(" ... ");
  const selected = encode(prefix + compact);
  return selected.length <= limit ? selected : selected.slice(0, limit);
}

function abortError() {
  return new DOMException(
    "On-device image generation cancelled.",
    "AbortError",
  );
}

function check(signal) {
  if (signal?.aborted) throw abortError();
}

export async function browserImageAvailable() {
  if (capability) return capability;
  capability = (async () => {
    try {
      if (
        typeof navigator === "undefined" ||
        !navigator.gpu ||
        navigator.connection?.saveData
      )
        return false;
      const adapter = await navigator.gpu.requestAdapter({
        powerPreference: "high-performance",
      });
      return Boolean(adapter?.features?.has("shader-f16"));
    } catch {
      return false;
    }
  })();
  return capability;
}

async function openCache() {
  try {
    return typeof caches !== "undefined" ? await caches.open(cacheName) : null;
  } catch {
    return null;
  }
}

async function asset(
  name,
  { signal, progress, expected = assetSizes[name] || 0 } = {},
) {
  check(signal);
  const url = `${modelBase}/${name}`;
  const cache = await openCache();
  if (cache) {
    try {
      const cached = await cache.match(url);
      if (cached?.ok) {
        const data = await cached.arrayBuffer();
        if (!expected || data.byteLength === expected) {
          progress?.(data.byteLength, data.byteLength, true);
          return data;
        }
        await cache.delete(url);
      }
    } catch {
      /* Cache is optional. */
    }
  }
  const response = await fetch(url, {
    signal,
    credentials: "omit",
    redirect: "follow",
  });
  if (!response.ok)
    throw new Error(
      `The on-device model download failed (${response.status}).`,
    );
  const length = Number(response.headers.get("content-length") || 0);
  let data;
  if (response.body?.getReader) {
    const reader = response.body.getReader();
    const chunks = [];
    const known = length || expected;
    let buffer = known ? new Uint8Array(known) : null;
    let received = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      check(signal);
      if (buffer && received + value.byteLength > buffer.byteLength) {
        const expanded = new Uint8Array(received + value.byteLength);
        expanded.set(buffer);
        buffer = expanded;
      }
      if (buffer) buffer.set(value, received);
      else chunks.push(value);
      received += value.byteLength;
      progress?.(received, known, false);
    }
    if (buffer)
      data =
        received === buffer.byteLength
          ? buffer.buffer
          : buffer.slice(0, received).buffer;
    else {
      const merged = new Uint8Array(received);
      let offset = 0;
      for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
      }
      data = merged.buffer;
    }
  } else data = await response.arrayBuffer();
  if (length && data.byteLength !== length)
    throw new Error("The on-device model download was incomplete.");
  if (expected && data.byteLength !== expected)
    throw new Error("The on-device model download was incomplete.");
  if (cache) {
    try {
      await cache.put(
        url,
        new Response(data, {
          headers: {
            "Content-Type": name.endsWith(".json")
              ? "application/json"
              : "application/octet-stream",
          },
        }),
      );
    } catch {
      /* Browser storage may be full or unavailable. */
    }
  }
  return data;
}

async function modelJson(name, signal, progress) {
  const data = await asset(name, { signal, progress });
  return JSON.parse(new TextDecoder().decode(data));
}

function float16(value) {
  const input = new Float32Array([value]);
  const bits = new Uint32Array(input.buffer)[0];
  const sign = (bits >>> 16) & 0x8000;
  const exponent = (bits >>> 23) & 0xff;
  const fraction = bits & 0x7fffff;
  if (exponent === 255) return sign | (fraction ? 0x7e00 : 0x7c00);
  const adjusted = exponent - 127 + 15;
  if (adjusted >= 31) return sign | 0x7c00;
  if (adjusted <= 0) {
    if (adjusted < -10) return sign;
    const rounded = (fraction | 0x800000) >> (1 - adjusted);
    return sign | ((rounded + 0x1000) >> 13);
  }
  return sign | (adjusted << 10) | ((fraction + 0x1000) >> 13);
}

function fromHalf(value) {
  const sign = value & 0x8000 ? -1 : 1;
  const exponent = (value >>> 10) & 31;
  const fraction = value & 1023;
  if (exponent === 0) return sign * 2 ** -14 * (fraction / 1024);
  if (exponent === 31) return fraction ? NaN : sign * Infinity;
  return sign * 2 ** (exponent - 15) * (1 + fraction / 1024);
}

function half(data) {
  const result = new Uint16Array(data.length);
  for (let index = 0; index < data.length; index += 1)
    result[index] = float16(data[index]);
  return result;
}

async function values(tensor) {
  const data = await tensor.getData();
  if (tensor.type === "float16" && data instanceof Uint16Array)
    return Float32Array.from(data, fromHalf);
  return data;
}

function random(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(value ^ (value >>> 15), 1 | value);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function noise(size, seed) {
  const next = random(seed);
  const values = new Float32Array(size);
  for (let index = 0; index < size; index += 2) {
    const a = Math.max(next(), 2 ** -52),
      b = next();
    const radius = Math.sqrt(-2 * Math.log(a));
    values[index] = radius * Math.cos(2 * Math.PI * b);
    if (index + 1 < size)
      values[index + 1] = radius * Math.sin(2 * Math.PI * b);
  }
  return values;
}

function output(session, result) {
  return result[session.outputNames[0]] || Object.values(result)[0];
}

function dispose(tensor) {
  try {
    tensor?.dispose?.();
  } catch {
    /* already released */
  }
}

async function session(ort, name, signal, progress) {
  const graph = await asset(name, { signal, progress: progress(name) });
  const data = await asset(`${name}.data`, {
    signal,
    progress: progress(`${name}.data`),
  });
  check(signal);
  return ort.InferenceSession.create(new Uint8Array(graph), {
    executionProviders: [{ name: "webgpu", preferredLayout: "NCHW" }],
    graphOptimizationLevel: "all",
    externalData: [{ path: `${name}.data`, data: new Uint8Array(data) }],
  });
}

async function png(tensor, width, height) {
  const dims = tensor.dims || [];
  const w = dims.at(-1),
    h = dims.at(-2);
  if (!w || !h || dims.at(-3) !== 3)
    throw new Error("The on-device model returned no pixels.");
  const data = await values(tensor);
  if (!data?.length) throw new Error("The on-device model returned no pixels.");
  const pixels = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1)
    for (let x = 0; x < w; x += 1) {
      const source = y * w + x,
        target = source * 4;
      for (let channel = 0; channel < 3; channel += 1) {
        const value = data[channel * h * w + source];
        pixels[target + channel] = Math.max(
          0,
          Math.min(255, Math.round(Math.max(0, Math.min(1, value)) * 255)),
        );
      }
      pixels[target + 3] = 255;
    }
  const original = document.createElement("canvas");
  original.width = w;
  original.height = h;
  const context = original.getContext("2d");
  if (!context) throw new Error("The browser could not create the image.");
  context.putImageData(new ImageData(pixels, w, h), 0, 0);
  let canvas = original;
  if (width !== w || height !== h) {
    canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const resized = canvas.getContext("2d");
    if (!resized) throw new Error("The browser could not resize the image.");
    const scale = Math.max(width / w, height / h);
    const scaledWidth = w * scale,
      scaledHeight = h * scale;
    resized.imageSmoothingEnabled = true;
    resized.imageSmoothingQuality = "high";
    resized.drawImage(
      original,
      (width - scaledWidth) / 2,
      (height - scaledHeight) / 2,
      scaledWidth,
      scaledHeight,
    );
  }
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob
          ? resolve(blob)
          : reject(new Error("The browser could not export the image.")),
      "image/png",
    ),
  );
}

async function run(
  prompt,
  { width = 512, height = 512, signal, onProgress, subjectPrompt = "" } = {},
) {
  check(signal);
  const adapter = await navigator.gpu.requestAdapter({
    powerPreference: "high-performance",
  });
  if (!adapter?.features?.has("shader-f16"))
    throw new Error("This device does not support the on-device image model.");
  const progressByAsset = new Map();
  let highest = 0,
    lastLabel = "";
  const report = (value) => {
    const previous = highest;
    highest = Math.max(highest, value.percent || 0);
    if (
      value.phase === "loading" &&
      highest === previous &&
      lastLabel === value.label
    )
      return;
    lastLabel = value.label;
    onProgress?.({ ...value, percent: highest });
  };
  const progress = (name) => (received, length, cached) => {
    const expected = assetSizes[name] || length || 0;
    progressByAsset.set(name, Math.min(received, expected || received));
    const total = [...progressByAsset.values()].reduce(
      (sum, value) => sum + value,
      0,
    );
    const percent = Math.min(85, Math.round((total / totalBytes) * 85));
    report({
      phase: "loading",
      percent,
      label: cached
        ? "Loading cached on-device model"
        : "Downloading on-device AI (~400 MB once)",
    });
  };
  report({
    phase: "loading",
    percent: 0,
    label: "Preparing on-device AI (~400 MB once)",
  });
  const [
    ortModule,
    tokenizerModule,
    wasmModule,
    manifest,
    tokenizerJSON,
    tokenizerConfig,
  ] = await Promise.all([
    import("onnxruntime-web/webgpu"),
    import("@huggingface/tokenizers"),
    import("onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url"),
    modelJson("manifest.json", signal, progress("manifest.json")),
    modelJson(
      "tokenizer/tokenizer.json",
      signal,
      progress("tokenizer/tokenizer.json"),
    ),
    modelJson(
      "tokenizer/tokenizer_config.json",
      signal,
      progress("tokenizer/tokenizer_config.json"),
    ),
  ]);
  check(signal);
  const ort = ortModule.default || ortModule;
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { wasm: wasmModule.default };
  ort.env.webgpu.powerPreference = "high-performance";
  ort.env.webgpu.adapter = adapter;
  const tokenizer = new tokenizerModule.Tokenizer(
    tokenizerJSON,
    tokenizerConfig,
  );
  const encoded = browserPromptTokens(tokenizer, prompt, subjectPrompt);
  const bos = tokenizer.token_to_id(tokenizerConfig.bos_token) ?? 49406;
  const eos = tokenizer.token_to_id(tokenizerConfig.eos_token) ?? 49407;
  const ids = [bos, ...encoded, eos];
  while (ids.length < 77) ids.push(eos);
  const text = await session(
    ort,
    manifest.models.textEncoder,
    signal,
    progress,
  );
  let hidden, textInput;
  try {
    report({
      phase: "encoding",
      percent: 18,
      label: "Encoding your prompt on this device",
    });
    textInput = new ort.Tensor("int32", Int32Array.from(ids), [1, 77]);
    const result = await text.run({ input_ids: textInput });
    const embedding = output(text, result);
    try {
      hidden = new ort.Tensor(
        "float16",
        half(await values(embedding)),
        embedding.dims,
      );
    } finally {
      dispose(embedding);
    }
  } finally {
    dispose(textInput);
    await text.release();
  }
  const unet = await session(ort, manifest.models.unet, signal, progress);
  const latent = noise(
    4 * 64 * 64,
    crypto.getRandomValues(new Uint32Array(1))[0],
  );
  const scheduler = manifest.scheduler;
  for (let index = 0; index < latent.length; index += 1)
    latent[index] *= scheduler.initNoiseSigma;
  const modelInput = Float32Array.from(
    latent,
    (value) => value * scheduler.modelInputScale,
  );
  let denoised, sample, timestep;
  try {
    report({
      phase: "denoising",
      percent: 88,
      label: "Generating on your device",
    });
    sample = new ort.Tensor("float16", half(modelInput), [1, 4, 64, 64]);
    timestep = new ort.Tensor("float32", Float32Array.of(scheduler.timestep), [
      1,
    ]);
    const result = await unet.run({
      sample,
      timestep,
      encoder_hidden_states: hidden,
    });
    const prediction = output(unet, result);
    try {
      const predictionValues = await values(prediction);
      const denoisedValues = new Float32Array(latent.length);
      for (let index = 0; index < denoisedValues.length; index += 1)
        denoisedValues[index] =
          scheduler.sampleCoefficient * latent[index] +
          scheduler.outputCoefficient * predictionValues[index];
      denoised = new ort.Tensor(
        "float16",
        half(denoisedValues),
        [1, 4, 64, 64],
      );
    } finally {
      dispose(prediction);
    }
  } finally {
    dispose(sample);
    dispose(timestep);
    dispose(hidden);
    await unet.release();
  }
  const decoder = await session(ort, manifest.models.decoder, signal, progress);
  try {
    report({
      phase: "decoding",
      percent: 97,
      label: "Rendering your image",
    });
    const result = await decoder.run({ latent: denoised });
    const pixels = output(decoder, result);
    try {
      const blob = await png(pixels, width, height);
      report({
        phase: "complete",
        percent: 100,
        label: "Generated on your device",
      });
      return blob;
    } finally {
      dispose(pixels);
    }
  } finally {
    dispose(denoised);
    await decoder.release();
  }
}

export function generateBrowserImage(prompt, options = {}) {
  const job = queue.catch(() => {}).then(() => run(prompt, options));
  queue = job.catch(() => {});
  return job;
}

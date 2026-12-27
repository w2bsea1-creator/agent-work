const missingServices = {
  "/api/config":
    "Orbit’s API could not be found (404). Open the published app or restart the local server.",
  "/api/chat":
    "The agent service could not be found (404). Refresh Orbit and try again.",
  "/api/workspace":
    "The workspace service could not be found (404). Refresh Orbit and try again.",
  "/api/workspace/file":
    "The file service could not be found (404). Refresh Orbit and try again.",
  "/api/workspace/import":
    "The folder service could not be found (404). Refresh Orbit and try opening the folder again.",
  "/api/workspace/export":
    "The folder download service could not be found (404). Refresh Orbit and try again.",
};

export async function responseError(path, response) {
  let message = `Request failed (${response.status}).`;
  try {
    const data = await response.json();
    if (typeof data?.error === "string" && data.error) message = data.error;
  } catch {
    /* A platform 404 may return HTML rather than JSON. */
  }
  if (
    response.status === 404 &&
    message === `Request failed (${response.status}).`
  ) {
    const endpoint = path.split("?")[0].replace(/\/$/, "");
    message =
      missingServices[endpoint] ||
      "The requested Orbit service could not be found (404). Refresh and try again.";
  }
  const error = new Error(message);
  error.status = response.status;
  return error;
}

export async function api(path, options = {}) {
  const { folderId, ...fetchOptions } = options;
  const response = await fetch(path, {
    ...fetchOptions,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(folderId ? { "X-Orbit-Folder": folderId } : {}),
      ...options.headers,
    },
  });
  if (!response.ok) throw await responseError(path, response);
  return response.json();
}

export async function streamChat(body, { signal, onEvent }) {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(body.folderId ? { "X-Orbit-Folder": body.folderId } : {}),
    },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok) throw await responseError("/api/chat", response);
  if (!response.body)
    throw new Error("This browser does not support streaming responses.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const dispatch = (chunk) => {
    let type = "message",
      data = "";
    for (const line of chunk.split("\n")) {
      if (line.startsWith("event:")) type = line.slice(6).trim();
      if (line.startsWith("data:")) data += `${line.slice(5).trim()}\n`;
    }
    if (!data.trim()) return;
    try {
      onEvent(type, JSON.parse(data.trim()));
    } catch (error) {
      if (error instanceof SyntaxError) return;
      throw error;
    }
  };
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true }).replaceAll("\r\n", "\n");
    let index;
    while ((index = buffer.indexOf("\n\n")) !== -1) {
      dispatch(buffer.slice(0, index));
      buffer = buffer.slice(index + 2);
    }
  }
  if (buffer.trim()) dispatch(buffer);
}

export function readStorage(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}

export function saveStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage is optional */
  }
}

export function uid() {
  return (
    globalThis.crypto?.randomUUID?.() ||
    `${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
}

export function titleFor(text) {
  return text.trim().replace(/\s+/g, " ").slice(0, 34) || "New chat";
}

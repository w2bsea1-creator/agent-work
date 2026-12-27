import { httpFetch } from "./http.js";

function text(content) {
  if (typeof content === "string") return content;
  if (Array.isArray(content))
    return content
      .filter((item) => item.type === "text")
      .map((item) => item.text || "")
      .join("");
  return "";
}

function toolInput(value) {
  if (value && typeof value === "object") return value;
  try {
    return JSON.parse(value || "{}");
  } catch {
    return {};
  }
}

function appendMessage(messages, role, content) {
  if (typeof content === "string" && !content.trim()) return;
  if (Array.isArray(content) && !content.length) return;
  const previous = messages.at(-1);
  if (previous?.role === role) {
    if (typeof previous.content === "string")
      previous.content = [{ type: "text", text: previous.content }];
    if (typeof content === "string")
      content = [{ type: "text", text: content }];
    previous.content.push(...content);
  } else messages.push({ role, content });
}

export function anthropicRequest(messages, tools) {
  const system = messages
    .filter((message) => message.role === "system")
    .map((message) => text(message.content))
    .filter(Boolean)
    .join("\n\n");
  const converted = [];
  for (const message of messages) {
    if (message.role === "system") continue;
    if (message.role === "tool") {
      appendMessage(converted, "user", [
        {
          type: "tool_result",
          tool_use_id: message.tool_call_id,
          content: text(message.content),
        },
      ]);
      continue;
    }
    if (message.role === "assistant" && message.tool_calls?.length) {
      if (Array.isArray(message.providerContent)) {
        appendMessage(converted, "assistant", [...message.providerContent]);
        continue;
      }
      const content = [];
      if (text(message.content))
        content.push({ type: "text", text: text(message.content) });
      for (const call of message.tool_calls)
        content.push({
          type: "tool_use",
          id: call.id,
          name: call.function?.name,
          input: toolInput(call.function?.arguments),
        });
      appendMessage(converted, "assistant", content);
      continue;
    }
    if (message.role === "user" || message.role === "assistant")
      appendMessage(converted, message.role, text(message.content));
  }
  return {
    ...(system ? { system } : {}),
    messages: converted,
    ...(tools.length
      ? {
          tools: tools.map((tool) => ({
            name: tool.function.name,
            description: tool.function.description,
            input_schema: tool.function.parameters,
          })),
          tool_choice: { type: "auto" },
        }
      : {}),
  };
}

export function anthropicResponse(data) {
  if (!Array.isArray(data.content))
    throw new Error("The model returned an empty response.");
  const content = text(data.content);
  const calls = data.content
    .filter((item) => item.type === "tool_use")
    .map((item) => ({
      id: item.id,
      type: "function",
      function: {
        name: item.name,
        arguments: JSON.stringify(item.input || {}),
      },
    }));
  if (!content && !calls.length)
    throw new Error("The model returned an empty response.");
  return {
    role: "assistant",
    content,
    ...(calls.length ? { tool_calls: calls } : {}),
    ...(data.content.some((item) => item.type !== "text")
      ? { providerContent: data.content }
      : {}),
  };
}

export async function callModel(messages, tools, config, signal) {
  const anthropic = config.provider === "anthropic";
  const headers = { "Content-Type": "application/json" };
  if (config.apiKey) {
    if (anthropic) headers["x-api-key"] = config.apiKey;
    else headers.Authorization = `Bearer ${config.apiKey}`;
  }
  let body;
  if (anthropic) {
    headers["anthropic-version"] = config.anthropicVersion || "2023-06-01";
    body = {
      model: config.model,
      max_tokens: 4096,
      ...anthropicRequest(messages, tools),
    };
  } else {
    body = {
      model: config.model,
      messages: messages.map(({ providerContent, ...message }) => message),
      temperature: 0.4,
    };
    if (tools.length) {
      body.tools = tools;
      body.tool_choice = "auto";
    }
  }
  const endpoint = anthropic ? "/messages" : "/chat/completions";
  const response = await httpFetch(`${config.baseURL}${endpoint}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(75_000)])
      : AbortSignal.timeout(75_000),
  });
  if (!response.ok) {
    let detail = "";
    try {
      const data = await response.json();
      detail = data.error?.message || "";
    } catch {
      /* ignore */
    }
    throw new Error(
      `Model returned HTTP ${response.status}${detail ? `: ${detail.slice(0, 300)}` : "."}`,
    );
  }
  const data = await response.json();
  if (anthropic) return anthropicResponse(data);
  const message = data.choices?.[0]?.message;
  if (!message) throw new Error("The model returned an empty response.");
  return message;
}

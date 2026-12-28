import { randomUUID } from "node:crypto";
import { executeTool, workspaceChanges } from "./tools.js";
import { isFolderTextRequest } from "../shared/folder-intent.js";
import { imageIntent } from "../shared/image-intent.js";
import { browserHandoff, browserImageRequest, imageSuccess } from "./images.js";
import {
  curatedKnowledge,
  knowledgeQuery,
  referenceAnswer,
  responseLanguage,
  unavailableKnowledge,
} from "./knowledge.js";
import {
  freeChatAnswer,
  freeChatEligible,
  freeChatUnavailable,
} from "./free-chat.js";
import {
  conversational,
  PlanTracker,
  planTasks,
  splitTasks,
} from "./planner.js";
import {
  approvalFor,
  approvalMatches,
  ApprovalDenied,
  ApprovalRequired,
  issueContinuation,
} from "./approvals.js";

const website = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>My Orbit site</title>
  <style>
    * { box-sizing: border-box; } body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 2rem; font-family: system-ui, sans-serif; background: #111216; color: #f6f6f7; } main { max-width: 680px; } span { color: #ff784f; } h1 { font-size: clamp(3rem, 9vw, 6rem); line-height: .95; letter-spacing: -.07em; margin: 1rem 0; } p { color: #a0a1aa; line-height: 1.7; } a { color: #ff784f; }
  </style>
</head>
<body>
  <main><span>HELLO, WORLD.</span><h1>Make something <span>great.</span></h1><p>This website was created by Orbit. Edit this file and make it yours.</p><a href="mailto:hello@example.com">Say hello &rarr;</a></main>
</body>
</html>
`;

const help = `### What I can do

- **Chat** — answer questions and explain topics in your language; general public chat can use a free AI service without setup.
- **Files** — list, read, create, edit, and summarize workspace files.
- **Terminal** — run safe commands and project checks.
- **GitHub** — look up public repositories, issues, and pull requests.
- **Images** — generate and download realistic images, optional anime or 3D still art, and moving GIFs directly in Chat or Cowork; supported browsers can run still-image AI on-device, and offline output is clearly labeled if AI is unavailable.
- **Web search** — search the web when Tavily is configured.
- **Planning** — break work into steps and show progress as it happens.
- **Approvals** — ask before overwriting an existing file or running an unrestricted command.

Workspace tools run locally. You can also choose an optional dedicated AI model in Settings.`;

const generic = `I can help with questions, explanations, and workspace tasks. Tell me what you’d like to know or do, and I’ll answer directly when I can.`;
const freeChatState = { cache: new Map(), cooldownUntil: 0 };

function attachmentPath(prompt) {
  const match = prompt.match(/Attached files?:\s*`([^`]+)`/i);
  return match?.[1] || null;
}

function explicitPath(prompt) {
  const namedQuoted = prompt.match(
    /(?:file|filename|path|named|called|at|as)\s+(?:(?:named|called|at|as)\s+)?["'`]([^"'`\n]+\.[A-Za-z0-9_-]+)["'`]/i,
  );
  if (namedQuoted) return namedQuoted[1].trim();
  const named = prompt.match(
    /(?:file|filename|path|named|called|at|as)\s+(?:(?:named|called|at|as)\s+)?([\w.-]+(?:\/[\w.-]+)*\.[\w-]+)/i,
  );
  if (named) return named[1];
  const quoted = prompt.match(/["'`]([^"'`\n]+\.[A-Za-z0-9_-]+)["'`]/);
  if (quoted) return quoted[1].trim();
  const generic = prompt.match(
    /(?:^|\s)([\w.-]+(?:\/[\w.-]+)*\.[\w-]+)(?=$|[\s,;])/i,
  );
  if (generic) return generic[1];
  if (/\breadme\b/i.test(prompt)) return "README.md";
  return null;
}

function extractContent(prompt) {
  const quoted = prompt.match(
    /(?:with (?:the )?(?:content|text)|containing|that says|saying|content:)\s*[:=]?\s*["'`]([^"'`]+)["'`]/i,
  );
  if (quoted) return quoted[1].replace(/\\n/g, "\n");
  const plain = prompt.match(
    /(?:with (?:the )?(?:content|text)|containing|that says|saying|content:)\s*[:=]?\s*(.+)$/i,
  );
  if (plain) return plain[1].trim();
  const beforePath = prompt.match(
    /(?:write|save)\s+["'`]([^"'`]+)["'`]\s+(?:to|in)\s+/i,
  );
  return beforePath?.[1] || null;
}

function editRequest(prompt) {
  const quoted = prompt.match(
    /replace\s+["'`]([^"'`]+)["'`]\s+with\s+["'`]([^"'`]*)["'`]/i,
  );
  if (quoted) return { oldText: quoted[1], newText: quoted[2] };
  const plain = prompt.match(
    /replace\s+(.+?)\s+with\s+(.+?)(?:\s+(?:in|on)\s+|$)/i,
  );
  return plain ? { oldText: plain[1].trim(), newText: plain[2].trim() } : null;
}

function commandRequest(prompt) {
  const cleaned = prompt.trim().replace(/[.!?]+$/, "");
  const explicit = cleaned.match(
    /^(?:please\s+)?(?:run|execute|command)\s+(.+)$/i,
  );
  if (explicit) return explicit[1].replace(/^`(.+)`$/, "$1").trim();
  if (
    /^(?:ls|pwd|git\s+(?:status|diff|log|branch)|npm\s+(?:test|run)|node\s+--version|python(?:3)?\s+--version|rg\s+)/i.test(
      cleaned,
    )
  )
    return cleaned;
  if (/\b(run|execute)\s+(?:the\s+)?tests?\b/i.test(cleaned)) return "npm test";
  if (/\b(build|compile)\s+(?:the\s+)?project\b/i.test(cleaned))
    return "npm run build";
  if (/\blint\s+(?:the\s+)?project\b/i.test(cleaned)) return "npm run lint";
  if (/\bcheck\s+(?:the\s+)?project\b/i.test(cleaned)) return "npm run check";
  return null;
}

function folderPath(prompt) {
  const match = prompt.match(
    /(?:in|from|inside)\s+(?:the\s+)?(?:folder\s+)?["'`]([^"'`]+)["'`]|(?:in|from|inside)\s+(?:the\s+)?folder\s+([\w.-]+(?:\/[\w.-]+)*)/i,
  );
  return match?.[1] || match?.[2] || null;
}

function projectPlan(prompt) {
  const topic = prompt
    .replace(
      /^(?:please\s+)?(?:help me\s+)?(?:make|create|write|draft|build)\s+(?:a\s+)?(?:project\s+)?(?:plan|roadmap)(?:\s+for)?\s*/i,
      "",
    )
    .trim();
  const title = topic
    ? `Project plan: ${topic.replace(/[.!?]+$/, "")}`
    : "A simple project plan";
  return `### ${title}\n\n1. **Define the goal** — identify the problem, audience, and success criteria.\n2. **Choose the MVP** — list the two or three features that deliver the core value.\n3. **Set up the project** — choose the stack, repository, and basic folder structure.\n4. **Build and verify** — implement in small steps and run tests after each change.\n5. **Launch and improve** — collect feedback, monitor errors, and iterate.`;
}

function overview(file) {
  const lines = file.content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const headings = lines
    .filter((line) => /^#{1,3}\s/.test(line))
    .map((line) => line.replace(/^#{1,3}\s+/, ""))
    .slice(0, 6);
  const prose = lines
    .filter((line) => !/^(#|```|[-*]\s|\d+\.)/.test(line))
    .slice(0, 3);
  const words = file.content.trim()
    ? file.content.trim().split(/\s+/).length
    : 0;
  return `### File overview: ${file.path}\n\n- **${words} words** across **${file.content.split(/\r?\n/).length} lines**.${headings.length ? `\n- **Sections:** ${headings.join(", ")}.` : ""}${prose.length ? `\n\n${prose.map((line) => `> ${line.slice(0, 240)}`).join("\n")}` : ""}`;
}

const FOLDER_TEXT_LIMIT = 18_000;
const FOLDER_FILE_LIMIT = 20;

function fileText(path, content, truncated = false) {
  const backticks = content.match(/`+/g) || [];
  const fence = "`".repeat(
    Math.max(3, ...backticks.map((value) => value.length + 1)),
  );
  return `### ${path}\n\n${content ? `${fence}text\n${content}${content.endsWith("\n") ? "" : "\n"}${fence}` : "(empty file)"}${truncated ? "\n\nText was shortened to fit the chat preview." : ""}`;
}

function arithmetic(prompt) {
  const match = prompt.match(
    /^(?:what is|calculate|compute|solve)?\s*(-?\d+(?:\.\d+)?\s*[+\-*/]\s*-?\d+(?:\.\d+)?)(?:\s*\?)?$/i,
  );
  if (!match) return null;
  const values = match[1].match(
    /(-?\d+(?:\.\d+)?)\s*([+\-*/])\s*(-?\d+(?:\.\d+)?)/,
  );
  if (!values) return null;
  const left = Number(values[1]);
  const right = Number(values[3]);
  const result =
    values[2] === "+"
      ? left + right
      : values[2] === "-"
        ? left - right
        : values[2] === "*"
          ? left * right
          : right === 0
            ? null
            : left / right;
  return result === null
    ? "Division by zero is undefined."
    : `${left} ${values[2]} ${right} = **${Number(result.toFixed(10))}**`;
}

export async function runLocalAgent({
  messages,
  mode,
  enabled,
  config,
  signal,
  emit,
  continuation,
  approval,
  context,
  browserImages = false,
}) {
  const latest = [...messages]
    .reverse()
    .find((message) => message.role === "user");
  const prompt = latest?.content || "";
  const attached = attachmentPath(prompt);
  const mainPrompt = prompt.replace(/\n\nAttached files?:.*$/is, "").trim();
  const text = (value) => emit("token", { text: value });
  const available = (group) => enabled.includes(group);
  let index = 0;
  let tracker;
  let decisionUsed = false;
  let browserImage = false;
  const call = async (name, args) => {
    let action;
    try {
      action = await approvalFor(name, args, config);
    } catch (error) {
      const id = `local-${randomUUID()}`;
      emit("tool_start", { id, name, args });
      emit("tool_end", { id, name, args, error: error.message });
      throw error;
    }
    if (action) {
      if (
        continuation?.kind === "local" &&
        continuation.index === index &&
        !decisionUsed &&
        approvalMatches(action, continuation.action)
      ) {
        decisionUsed = true;
        emit("approval_result", {
          id: continuation.action.id,
          decision: approval.decision,
        });
        if (approval.decision === "deny") throw new ApprovalDenied(action);
      } else if (
        continuation?.kind === "local" &&
        continuation.index === index &&
        !decisionUsed &&
        continuation.action?.fingerprint === action.fingerprint &&
        continuation.action?.existingHash !== action.existingHash
      ) {
        throw new ApprovalRequired(action, true);
      } else {
        throw new ApprovalRequired(action);
      }
    }
    const id = `local-${randomUUID()}`;
    const handoff =
      name === "generate_image" &&
      browserHandoff(config, browserImages, args.prompt, args.format);
    emit("tool_start", { id, name, args });
    if (handoff)
      emit(
        "image_request",
        browserImageRequest(
          id,
          args,
          responseLanguage(prompt),
          tracker?.steps[index]?.id,
        ),
      );
    try {
      const result = await executeTool(
        name,
        args,
        handoff ? { ...config, imageProvider: "offline" } : config,
        signal,
      );
      emit("tool_end", {
        id,
        name,
        args,
        result,
        ...(result?.[workspaceChanges]?.length
          ? { changes: result[workspaceChanges] }
          : {}),
      });
      if (
        name === "generate_image" &&
        (result?.url || result?.kind === "unsupported")
      )
        emit("image", handoff ? { ...result, toolId: id } : result);
      return result;
    } catch (error) {
      emit("tool_end", { id, name, args, error: error.message });
      throw error;
    }
  };

  if (/^(hi|hello|hey|good morning|good evening)[!.?\s]*$/i.test(mainPrompt)) {
    return text(
      mode === "chat"
        ? "Hello! I’m Orbit. What would you like to talk about or learn?"
        : "Hello! I’m Orbit, your workspace agent. Tell me what you want to build, inspect, or run, and I’ll use the available tools to help.",
    );
  }
  if (/^(?:salam|salaam|assalamualaikum|aoa)[!.?\s]*$/i.test(mainPrompt))
    return text(
      "Walaikum Assalam! Main Orbit hoon. Aap kis cheez ke bare mein baat karna chahte hain?",
    );
  if (/^(thanks|thank you|thankyou|shukriya)[!.?\s]*$/i.test(mainPrompt))
    return text(
      responseLanguage(mainPrompt) === "roman"
        ? "Aapka shukriya! Aur kis cheez mein madad chahiye?"
        : "You’re welcome! Let me know what you’d like to do next.",
    );
  if (
    /^(?:help|features|tools|functions)[!.?\s]*$|\b(what can you do|who are you)\b/i.test(
      mainPrompt,
    )
  )
    return text(help);
  const calculation = arithmetic(mainPrompt);
  if (calculation) return text(calculation);
  const known = curatedKnowledge(mainPrompt, messages);
  if (known) return text(known);
  const query = knowledgeQuery(mainPrompt);
  if (query && available("web")) {
    const reference = await referenceAnswer(mainPrompt, {
      signal,
      fetcher: config.referenceFetch,
    });
    if (reference) return text(reference);
  }
  if (
    mode === "chat" &&
    config.freeChat &&
    freeChatEligible(messages, mainPrompt)
  ) {
    const generated = await freeChatAnswer(messages, {
      prompt: mainPrompt,
      signal,
      fetcher: config.freeChatFetch,
      state: config.freeChatState || freeChatState,
    });
    if (generated) return text(generated);
  }
  if (query) return text(unavailableKnowledge(mainPrompt));

  const tasks = splitTasks(mainPrompt).filter(Boolean);
  if (!tasks.length && attached) tasks.push("read the attached file");
  if (mode === "chat") {
    if (/\b(plan|roadmap|steps|project idea)\b/i.test(mainPrompt))
      return text(projectPlan(mainPrompt));
    if (
      /\b(file|files|folder|workspace|website|command|terminal|search|github|run|build|create|write|edit)\b/i.test(
        mainPrompt,
      )
    )
      return text(
        responseLanguage(mainPrompt) === "roman"
          ? "Workspace tasks aur tools chalane ke liye **Cowork** mode select karein. Chat mein main simple sawalon aur planning mein madad kar sakta hoon."
          : "Switch to **Cowork** mode to run workspace tasks and tools. I can still help with simple questions and planning in Chat mode.",
      );
    if (config.freeChat && freeChatEligible(messages, mainPrompt))
      return text(freeChatUnavailable(responseLanguage(mainPrompt)));
    return text(
      responseLanguage(mainPrompt) === "roman"
        ? "Is sawal ka jawab abhi verify nahi ho saka. Main bina tasdeeq jawab nahi dunga; aap isi sawal ko dobara bhej sakte hain."
        : generic,
    );
  }

  tracker = new PlanTracker(
    emit,
    continuation?.kind === "local"
      ? continuation.plan
      : conversational(mainPrompt)
        ? []
        : planTasks(tasks),
  );
  let completed =
    continuation?.kind === "local" ? continuation.completed || 0 : 0;
  for (
    index = continuation?.kind === "local" ? continuation.index : 0;
    index < tasks.length;
    index += 1
  ) {
    const task = tasks[index];
    browserImage = false;
    if (completed > 0) text("\n\n");
    tracker.start(index);
    const before = completed;
    try {
      if (signal?.aborted) throw new Error("Request cancelled.");
      const image = imageIntent([{ role: "user", content: task }]);
      if (image && !image.needsSubject) {
        if (!available("images")) {
          text(
            "The Images tool is disabled. Enable it in Agent Tools to generate images.",
          );
          continue;
        }
        browserImage = browserHandoff(config, browserImages, image.prompt);
        const result = await call("generate_image", { prompt: image.prompt });
        if (!browserImage) text(imageSuccess(result, responseLanguage(task)));
        completed += 1;
        continue;
      }
      const path =
        explicitPath(task) ||
        (attached && /attached/i.test(task) ? attached : null);
      if (isFolderTextRequest(task) && !path) {
        if (!available("files")) {
          text(
            "The Files tool is disabled. Enable it in Agent Tools to read the folder.",
          );
          continue;
        }
        if (
          !config.folderId &&
          /\b(?:folders?|directories|directory)\b|فولڈر/i.test(task)
        ) {
          text(
            "No folder is selected in this tab. Click **Open folder** in the sidebar or **Import a copy** in Files, choose your folder, then ask me to show its text.",
          );
          tracker.block(index, "Select a folder to continue.");
          completed += 1;
          continue;
        }
        const listing = await call("list_files", {
          path: folderPath(task) || ".",
          depth: config.folderId ? 6 : 5,
        });
        const files = listing.entries
          .filter((entry) => entry.type === "file")
          .sort((left, right) => left.path.localeCompare(right.path));
        if (!files.length) {
          text(
            "The selected folder has no readable text files. It may be empty, or its files were skipped because they are binary, protected, or over the size limit.",
          );
          completed += 1;
          continue;
        }
        let remaining = FOLDER_TEXT_LIMIT;
        const shown = [],
          unread = [];
        const perFile =
          files.length === 1
            ? FOLDER_TEXT_LIMIT
            : Math.max(
                500,
                Math.floor(
                  FOLDER_TEXT_LIMIT / Math.min(files.length, FOLDER_FILE_LIMIT),
                ),
              );
        for (const entry of files) {
          if (shown.length >= FOLDER_FILE_LIMIT || remaining <= 0) {
            unread.push(entry.path);
            continue;
          }
          const limit = Math.min(perFile, remaining);
          try {
            const data = await call("read_file", {
              path: entry.path,
              max_chars: limit,
            });
            shown.push(fileText(data.path, data.content, data.truncated));
            remaining -= data.content.length;
          } catch {
            unread.push(entry.path);
          }
        }
        const note = unread.length
          ? `\n\nShowing ${shown.length} of ${files.length} text files. ${unread
              .slice(0, 8)
              .map((name) => `\`${name}\``)
              .join(
                ", ",
              )}${unread.length > 8 ? ` and ${unread.length - 8} more` : ""} were not shown. Ask me to read a specific file for its full text.`
          : shown.some((item) => item.includes("Text was shortened"))
            ? "\n\nAsk me to read a specific file for its full text."
            : "";
        text(`### Folder text\n\n${shown.join("\n\n")}${note}`);
        completed += 1;
        continue;
      }
      const project =
        /\b(inspect|review|analyze|understand|summarize|summary|overview)\b/i.test(
          task,
        ) &&
        /\b(project|codebase|repository|repo|workspace|folder)\b/i.test(task) &&
        !/\bgithub\b|github\.com/i.test(task);
      if (project) {
        if (!available("files")) {
          text(
            "The Files tool is disabled. Enable it in Agent Tools to inspect the project.",
          );
          continue;
        }
        if (!config.folderId && /\bfolder\b/i.test(task) && !folderPath(task)) {
          text(
            "No folder is selected in this tab. Click **Open folder** in the sidebar or **Import a copy** in Files, then ask me to inspect it.",
          );
          tracker.block(index, "Select a folder to continue.");
          completed += 1;
          continue;
        }
        const listing = await call("list_files", {
          path: folderPath(task) || ".",
          depth: config.folderId ? 5 : 2,
        });
        const files = listing.entries.filter((entry) => entry.type === "file");
        const prioritized = [...files].sort((left, right) => {
          const rank = (item) =>
            /(?:^|\/)readme\.[^/]+$/i.test(item.path)
              ? 0
              : /(?:^|\/)package\.json$/i.test(item.path)
                ? 1
                : 2;
          return (
            rank(left) - rank(right) || left.path.localeCompare(right.path)
          );
        });
        const selected = prioritized.slice(0, 5);
        const summaries = [];
        for (const entry of selected) {
          try {
            const data = await call("read_file", {
              path: entry.path,
              max_chars: 4000,
            });
            summaries.push(overview(data));
          } catch {
            /* Skip files that cannot be read as text. */
          }
        }
        text(
          `### Project overview\n\n${files.length} file${files.length === 1 ? "" : "s"} found${listing.truncated ? " (listing was limited)" : ""}. ${summaries.length ? `I inspected ${summaries.length} file${summaries.length === 1 ? "" : "s"}.` : "No readable text files were found."}${summaries.length ? `\n\n${summaries.join("\n\n")}` : ""}`,
        );
        completed += 1;
        continue;
      }
      const list =
        /\b(list|show|explore|view|display)\b.*\b(files|folders?|workspace)\b|\b(files|folders?|workspace)\b.*\b(list|show|explore)\b|^ls(?:\s|$)/i.test(
          task,
        );
      if (list) {
        if (!available("files")) {
          text(
            "The Files tool is disabled. Enable it in Agent Tools to list the workspace.",
          );
          continue;
        }
        const result = await call("list_files", {
          path: path || folderPath(task) || ".",
          depth: config.folderId ? 5 : 2,
        });
        text(
          result.entries.length
            ? `### Files in your workspace\n\n${result.entries.map((entry) => `- ${entry.type === "directory" ? "📁" : "📄"} \`${entry.path}\``).join("\n")}`
            : "Your workspace is empty.",
        );
        completed += 1;
        continue;
      }

      if (/\b(summarize|summary|overview)\b/i.test(task) && path) {
        if (!available("files")) {
          text(
            "The Files tool is disabled. Enable it in Agent Tools to read files.",
          );
          continue;
        }
        const result = await call("read_file", { path });
        text(overview(result));
        completed += 1;
        continue;
      }

      if (
        /\b(read|open|show|cat)\b/i.test(task) &&
        (path || /attached/i.test(task))
      ) {
        if (!available("files")) {
          text(
            "The Files tool is disabled. Enable it in Agent Tools to read files.",
          );
          continue;
        }
        if (!path) {
          text("Specify the file path you want me to read.");
          continue;
        }
        const result = await call("read_file", { path });
        text(
          `### ${result.path}\n\n${result.content.trim() ? `\`\`\`text\n${result.content.trimEnd()}\n\`\`\`` : "(empty file)"}`,
        );
        completed += 1;
        continue;
      }

      if (/\b(edit|update|replace)\b/i.test(task) && path) {
        if (!available("files")) {
          text(
            "The Files tool is disabled. Enable it in Agent Tools to edit files.",
          );
          continue;
        }
        const edit = editRequest(task);
        if (!edit) {
          text(
            `Tell me what to replace in \`${path}\`, for example: replace "old text" with "new text".`,
          );
          continue;
        }
        const result = await call("edit_file", {
          path,
          old_text: edit.oldText,
          new_text: edit.newText,
        });
        text(`Updated \`${result.path}\`.`);
        completed += 1;
        continue;
      }

      if (
        /\b(create|make|build|write|generate)\b.*\b(website|web site|landing page)\b/i.test(
          task,
        ) &&
        !(/\bfile\b/i.test(task) && path)
      ) {
        if (!available("files")) {
          text(
            "The Files tool is disabled. Enable it in Agent Tools to create a website.",
          );
          continue;
        }
        const title =
          task.match(/(?:called|named|for)\s+["']([^"']+)["']/i)?.[1] ||
          "My Orbit site";
        const safeTitle = title.replace(
          /[&<>"']/g,
          (character) =>
            ({
              "&": "&amp;",
              "<": "&lt;",
              ">": "&gt;",
              '"': "&quot;",
              "'": "&#39;",
            })[character],
        );
        const result = await call("write_file", {
          path: "index.html",
          content: website.replace("My Orbit site", safeTitle),
        });
        text(
          `### Your website is ready!\n\nI created \`${result.path}\` with a responsive layout and a dark theme. Open it from the Files panel to inspect the code.`,
        );
        completed += 1;
        continue;
      }

      if (
        /\b(create|make|write|save)\b.*\b(file|notes?)\b|\b(file|notes?)\b.*\b(create|make|write|save)\b/i.test(
          task,
        ) ||
        (/\b(plan|roadmap)\b/i.test(task) &&
          (/\b(save|file)\b/i.test(task) || path))
      ) {
        if (!available("files")) {
          text(
            "The Files tool is disabled. Enable it in Agent Tools to create files.",
          );
          continue;
        }
        const isPlan = /\b(plan|roadmap)\b/i.test(task);
        const file =
          path ||
          (isPlan
            ? "plan.md"
            : /\b(notes?|note)\b/i.test(task)
              ? "notes.txt"
              : "untitled.txt");
        const content =
          extractContent(task) ||
          (isPlan
            ? projectPlan(task)
            : /\b(notes?|note)\b/i.test(task)
              ? "# My notes\n\nCreated with Orbit.\n"
              : "Created with Orbit.\n");
        const result = await call("write_file", { path: file, content });
        text(
          `Created \`${result.path}\` (${result.bytes} bytes). You can open it in the Files panel.`,
        );
        completed += 1;
        continue;
      }

      const command = commandRequest(task);
      if (command) {
        if (!available("terminal")) {
          text(
            "The Terminal tool is disabled. Enable it in Agent Tools to run commands.",
          );
          continue;
        }
        const result = await call("run_command", { command });
        text(
          `### Command output\n\n\`\`\`text\n$ ${result.command}\n${result.stdout || result.stderr || "(no output)"}\n\`\`\`\nExit code: **${result.exit_code}**`,
        );
        if (result.exit_code !== 0)
          tracker.fail(index, `Command exited with code ${result.exit_code}.`);
        completed += 1;
        continue;
      }

      const github =
        task.match(
          /https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\/(?:issues|pull)\/\d+)?/i,
        )?.[0] ||
        (/github|repository|repo/i.test(task)
          ? task.match(/\b([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\b/i)?.[1]
          : null);
      if (github) {
        if (!available("github")) {
          text(
            "The GitHub tool is disabled. Enable it in Agent Tools to look up repositories.",
          );
          continue;
        }
        const result = await call("github_get", { url: github });
        text(
          `### ${result.full_name || result.title || "GitHub result"}\n\n${result.description || result.body || ""}\n\n${result.html_url ? `[Open on GitHub](${result.html_url})` : ""}`,
        );
        completed += 1;
        continue;
      }

      if (
        /\b(search|find|look up|research)\b/i.test(task) &&
        !/\b(file|files|folder|workspace)\b/i.test(task)
      ) {
        if (!available("web")) {
          text(
            "Web search is disabled. Enable it in Agent Tools to search the web.",
          );
          continue;
        }
        if (!config.searchKey) {
          text(
            "Web search is not configured. Set `TAVILY_API_KEY` on the server to enable it.",
          );
          continue;
        }
        const query = task
          .replace(
            /^(?:please\s+)?(?:search(?: the web)?(?: for)?|find|look up|research|web search)\s*/i,
            "",
          )
          .trim();
        if (!query) {
          text("Tell me what you want to search for.");
          continue;
        }
        const result = await call("web_search", { query, max_results: 5 });
        text(
          result.results.length
            ? result.results
                .map(
                  (item) =>
                    `- [${item.title}](${item.url}) — ${item.content || ""}`,
                )
                .join("\n")
            : "No web results were returned.",
        );
        completed += 1;
        continue;
      }

      if (/\b(plan|roadmap|project idea|steps)\b/i.test(task)) {
        text(projectPlan(task));
        completed += 1;
        continue;
      }
      text(generic);
    } catch (error) {
      if (error instanceof ApprovalRequired) {
        if (error.changed)
          error.action.description =
            "The file changed after approval was requested. Review it again before replacing it.";
        tracker.wait(index, "Waiting for your approval.");
        const token = issueContinuation(
          {
            kind: "local",
            index,
            plan: tracker.snapshot(),
            completed,
            action: error.action,
            context,
          },
          config,
        );
        emit("approval_request", { ...error.action, token });
        emit("paused", { id: error.action.id });
        return;
      }
      if (error instanceof ApprovalDenied) {
        tracker.skip(index, "Skipped by you.");
        tracker.skipRemaining(
          index + 1,
          "The task stopped after an action was skipped.",
        );
        text(error.message);
        return;
      }
      tracker.fail(index, error.message);
      tracker.skipRemaining(
        index + 1,
        "The task stopped after an earlier step failed.",
      );
      text(`I couldn’t complete that task: ${error.message}`);
      return;
    } finally {
      if (
        completed > before &&
        tracker.snapshot()[index]?.status === "running" &&
        !browserImage
      )
        tracker.complete(index);
      if (tracker.snapshot()[index]?.status === "running" && !browserImage)
        tracker.block(index, "This step could not be completed.");
    }
  }
  if (!tasks.length) text(generic);
}

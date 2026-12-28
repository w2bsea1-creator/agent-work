import { isFolderTextRequest } from "../shared/folder-intent.js";
import { imageFormat, imageIntent } from "../shared/image-intent.js";

export function splitTasks(prompt) {
  const parts = [];
  let current = "";
  let quote = "";
  for (let index = 0; index < prompt.length; index += 1) {
    const character = prompt[index];
    if (quote) {
      current += character;
      if (character === quote && prompt[index - 1] !== "\\") quote = "";
      continue;
    }
    if (["'", '"', "`"].includes(character)) {
      quote = character;
      current += character;
      continue;
    }
    if (character === ";") {
      if (current.trim()) parts.push(current.trim());
      current = "";
      continue;
    }
    if (
      character === "\n" &&
      /^\s*(?:[-*]|\d+[.)])\s+/.test(prompt.slice(index + 1))
    ) {
      if (current.trim()) parts.push(current.trim());
      current = "";
      continue;
    }
    const rest = prompt.slice(index);
    const separator = rest.match(
      /^(?:\band\s+then\b|\bthen\b|\bafter that\b|\band\s+(?=(?:list|show|read|open|write|create|build|run|execute|search|look up|summarize|verify|test|check)\b))/i,
    );
    if (separator && (index === 0 || /\s/.test(prompt[index - 1]))) {
      if (current.trim()) parts.push(current.trim());
      current = "";
      index += separator[0].length - 1;
      continue;
    }
    current += character;
  }
  if (current.trim()) parts.push(current.trim());
  return parts
    .map((part) => part.replace(/^\s*(?:[-*]|\d+[.)])\s+/, "").trim())
    .filter(Boolean);
}

export function taskLabel(task) {
  if (
    /\b(?:generate|create|make|draw|paint|design|render|illustrate|animate)\b.*\b(?:image|picture|pic|photo|illustration|artwork|poster|logo|wallpaper|animation|gif)\b|\b(?:image|picture|tasveer|tasvir|pic|photo|animation|gif)\b.*\b(?:banao|bana|bna|bnao|banado|banana|banwana)\b|^\s*animate\s+\S/i.test(
      task,
    ) ||
    (/\bban\b/i.test(task) && imageIntent([{ role: "user", content: task }]))
  )
    return imageFormat(task) === "gif"
      ? "Generate the animation"
      : "Generate the image";
  if (
    /\b(summarize|summary|overview)\b/i.test(task) &&
    /\b(folder|workspace|project|codebase)\b/i.test(task)
  )
    return "Summarize the folder";
  if (
    isFolderTextRequest(task) &&
    !/[\w.-]+\/[\w.-]+\.[\w-]+|\b[\w.-]+\.[\w-]+\b/.test(task)
  )
    return "Read the selected folder";
  if (/\b(summarize|summary|overview)\b/i.test(task))
    return "Summarize the file";
  if (
    /\b(inspect|review|analyze|understand)\b.*\b(project|codebase|repository|repo|workspace)\b/i.test(
      task,
    )
  )
    return "Inspect the project";
  if (
    /\b(list|explore|view|display)\b.*\b(files|folders?|workspace)\b|\b(files|folders?|workspace)\b.*\b(list|show|explore)\b|^ls(?:\s|$)/i.test(
      task,
    )
  )
    return "Inspect workspace files";
  if (
    /\b(read|open|show|cat)\b/i.test(task) &&
    /\b(file|readme|attached)\b|[\w.-]+\.[\w-]+/i.test(task)
  )
    return "Read the requested file";
  if (
    /\b(edit|update|replace)\b/i.test(task) &&
    /\b(file|readme)\b|[\w.-]+\.[\w-]+/i.test(task)
  )
    return "Edit the requested file";
  if (
    /\b(create|make|build|write|generate)\b.*\b(website|web site|landing page)\b/i.test(
      task,
    )
  )
    return "Create the website";
  if (
    /\b(create|make|write|save)\b.*\b(file|notes?)\b|\b(file|notes?)\b.*\b(create|make|write|save)\b/i.test(
      task,
    )
  )
    return "Create the requested file";
  if (
    /\b(run|execute|test|build|lint|check)\b/i.test(task) &&
    /\b(command|tests?|project|npm|git|ls|pwd|rg)\b/i.test(task)
  )
    return "Run the requested check";
  if (/github\.com|\bgithub\b|\brepository\b|\brepo\b/i.test(task))
    return "Look up GitHub";
  if (/\b(search|find|look up|research)\b/i.test(task))
    return "Search for information";
  if (/\b(plan|roadmap|project idea|steps)\b/i.test(task))
    return "Create a project plan";
  return null;
}

export function planTasks(tasks) {
  return tasks.map((task, index) => ({
    id: `step-${index + 1}`,
    title: taskLabel(task) || "Review the request",
    status: "pending",
  }));
}

export function conversational(prompt) {
  return (
    /^(?:(?:hi|hello|hey|good morning|good evening|thanks|thank you|thankyou|help|features|tools|functions)[!.?\s]*|(?:what can you do|who are you)[!.?\s]*)$/i.test(
      prompt.trim(),
    ) ||
    /^(?:what is|calculate|compute|solve)?\s*-?\d+(?:\.\d+)?\s*[+\-*/]\s*-?\d+(?:\.\d+)?\s*\??$/i.test(
      prompt.trim(),
    )
  );
}

export function livePlan(prompt) {
  if (conversational(prompt)) return [];
  const tasks = splitTasks(prompt).filter(Boolean);
  const steps = planTasks(tasks);
  if (steps.some((step) => step.title !== "Review the request")) return steps;
  if (!tasks.length) return [];
  return [
    { id: "step-1", title: "Understand the request", status: "pending" },
    { id: "step-2", title: "Work on the request", status: "pending" },
    { id: "step-3", title: "Review the result", status: "pending" },
  ];
}

const statuses = new Set([
  "pending",
  "running",
  "completed",
  "failed",
  "blocked",
  "skipped",
]);

export function normalizePlan(value) {
  if (!Array.isArray(value) || !value.length || value.length > 15)
    throw new Error("A plan must contain between 1 and 15 steps.");
  return value.map((item, index) => {
    if (
      !item ||
      typeof item.title !== "string" ||
      !item.title.trim() ||
      item.title.length > 160
    )
      throw new Error("Each plan step needs a title under 160 characters.");
    return {
      id: `step-${index + 1}`,
      title: item.title.trim(),
      status: statuses.has(item.status) ? item.status : "pending",
      ...(typeof item.detail === "string" && item.detail.trim()
        ? { detail: item.detail.trim().slice(0, 240) }
        : {}),
    };
  });
}

export class PlanTracker {
  constructor(emit, steps = [], { announce = true } = {}) {
    this.emit = emit;
    this.steps = steps.map((step) => ({ ...step }));
    if (announce && this.steps.length)
      this.emit("plan", { steps: this.snapshot() });
  }

  snapshot() {
    return this.steps.map((step) => ({ ...step }));
  }

  replace(steps) {
    this.steps = normalizePlan(steps);
    this.emit("plan", { steps: this.snapshot() });
  }

  set(index, status, detail) {
    const step = this.steps[index];
    if (!step) return;
    const next = { ...step, status, ...(detail ? { detail } : {}) };
    if (!detail) delete next.detail;
    if (next.status === step.status && next.detail === step.detail) return;
    this.steps[index] = next;
    this.emit("step", { id: step.id, status, ...(detail ? { detail } : {}) });
  }

  start(index) {
    if (this.steps[index]) this.set(index, "running");
  }
  complete(index) {
    if (this.steps[index]) this.set(index, "completed");
  }
  wait(index, detail) {
    if (this.steps[index]) this.set(index, "waiting", detail);
  }
  block(index, detail) {
    if (this.steps[index]) this.set(index, "blocked", detail);
  }
  fail(index, detail) {
    if (this.steps[index]) this.set(index, "failed", detail);
  }
  skip(index, detail) {
    if (this.steps[index]) this.set(index, "skipped", detail);
  }

  skipRemaining(from = 0, detail) {
    this.steps.forEach((step, index) => {
      if (
        index >= from &&
        ["pending", "running", "waiting"].includes(step.status)
      )
        this.skip(index, detail);
    });
  }

  finish({ failed = false, stopped = false } = {}) {
    const running = this.steps.findIndex((step) => step.status === "running");
    if (running >= 0) this.set(running, failed ? "failed" : "completed");
    this.steps.forEach((step, index) => {
      if (step.status === "pending")
        this.set(index, stopped || failed ? "skipped" : "completed");
    });
  }
}

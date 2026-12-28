import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { chatMenuPosition } from "./chat-history.js";
import {
  Activity,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Circle,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Folder,
  FolderOpen,
  Github,
  Globe2,
  ImagePlus,
  ListChecks,
  LoaderCircle,
  Moon,
  Pause,
  RefreshCw,
  Settings2,
  ShieldAlert,
  Sun,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { imageBlob } from "./image-cache.js";

export function LogoMark({ size = 29, className = "" }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
    >
      <g stroke="currentColor" strokeWidth="4" strokeLinecap="round">
        {Array.from({ length: 12 }, (_, index) => (
          <path
            key={index}
            d={index % 3 === 0 ? "M32 8v13" : "M32 11v10"}
            transform={`rotate(${index * 30} 32 32)`}
          />
        ))}
      </g>
      <circle cx="32" cy="32" r="6" fill="currentColor" />
    </svg>
  );
}

export function IconButton({ children, label, className = "", ...props }) {
  return (
    <button
      type="button"
      className={`icon-button ${className}`}
      title={label}
      aria-label={label}
      {...props}
    >
      {children}
    </button>
  );
}

export function RecentChatMenu({ anchor, onClose, onDelete }) {
  const ref = useRef(null);
  const [position, setPosition] = useState(null);

  useLayoutEffect(() => {
    if (!anchor) return;
    const update = () => {
      if (!anchor.isConnected || !ref.current) return onClose();
      const rect = anchor.getBoundingClientRect();
      const list = anchor.closest(".recent-list")?.getBoundingClientRect();
      if (
        rect.bottom <= 0 ||
        rect.top >= window.innerHeight ||
        (list && (rect.bottom <= list.top || rect.top >= list.bottom))
      )
        return onClose();
      setPosition(
        chatMenuPosition(
          rect,
          { width: ref.current.offsetWidth, height: ref.current.offsetHeight },
          { width: window.innerWidth, height: window.innerHeight },
        ),
      );
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [anchor, onClose]);

  useEffect(() => {
    ref.current?.querySelector("button")?.focus();
    const pointer = (event) => {
      if (
        !ref.current?.contains(event.target) &&
        !anchor?.contains(event.target)
      )
        onClose();
    };
    const keyboard = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        anchor?.focus();
        onClose();
      }
    };
    document.addEventListener("pointerdown", pointer);
    document.addEventListener("keydown", keyboard, true);
    return () => {
      document.removeEventListener("pointerdown", pointer);
      document.removeEventListener("keydown", keyboard, true);
    };
  }, [anchor, onClose]);

  return createPortal(
    <div
      className="recent-chat-menu"
      id="recent-chat-menu"
      ref={ref}
      role="menu"
      aria-label="Chat options"
      style={
        position
          ? { left: position.left, top: position.top }
          : { left: 0, top: 0, visibility: "hidden" }
      }
    >
      <button type="button" role="menuitem" onClick={onDelete}>
        <Trash2 size={16} />
        <span>Delete chat</span>
      </button>
    </div>,
    document.body,
  );
}

export function Modal({ title, children, onClose, className = "" }) {
  const ref = useRef(null);
  useEffect(() => {
    const previouslyFocused = document.activeElement;
    ref.current?.focus();
    const handler = (event) => {
      if (event.key === "Escape") onClose();
      if (event.key === "Tab" && ref.current) {
        const focusable = [
          ...ref.current.querySelectorAll(
            'button:not([disabled]), a[href], input, textarea, [tabindex="0"]',
          ),
        ];
        if (!focusable.length) return;
        if (event.shiftKey && document.activeElement === focusable[0]) {
          event.preventDefault();
          focusable[focusable.length - 1].focus();
        }
        if (
          !event.shiftKey &&
          document.activeElement === focusable[focusable.length - 1]
        ) {
          event.preventDefault();
          focusable[0].focus();
        }
      }
    };
    document.addEventListener("keydown", handler);
    return () => {
      document.removeEventListener("keydown", handler);
      previouslyFocused?.focus?.();
    };
  }, [onClose]);
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className={`modal ${className}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        ref={ref}
      >
        <div className="modal-header">
          <div>
            <span className="eyebrow">
              <span /> ORBIT / SETUP
            </span>
            <h2>{title}</h2>
          </div>
          <IconButton label="Close dialog" onClick={onClose}>
            <X size={20} />
          </IconButton>
        </div>
        {children}
      </section>
    </div>
  );
}

const toolIcons = {
  files: FolderOpen,
  terminal: Terminal,
  web: Globe2,
  github: Github,
  images: ImagePlus,
};
export const toolIcon = (id) => toolIcons[id] || Activity;

export function ToolRow({ tool, enabled, onToggle, inModal = false }) {
  const Icon = toolIcon(tool.id);
  return (
    <div className={`tool-row ${inModal ? "tool-row-modal" : ""}`}>
      <div className={`tool-icon tool-${tool.id}`}>
        <Icon size={17} />
      </div>
      <div className="tool-copy">
        <span>{tool.name}</span>
        {inModal && <small>{tool.description}</small>}
      </div>
      {!tool.available ? (
        <button
          className="tool-setup"
          type="button"
          onClick={() => onToggle(tool.id, true)}
        >
          Setup <ChevronRight size={13} />
        </button>
      ) : inModal ? (
        <span className="tool-available">
          <span /> Available
        </span>
      ) : (
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label={`Enable ${tool.name}`}
          className={`switch ${enabled ? "on" : ""}`}
          onClick={() => onToggle(tool.id)}
        >
          <span />
        </button>
      )}
    </div>
  );
}

export function ConfigModal({
  config,
  onClose,
  onCopy,
  theme = "light",
  onTheme,
}) {
  const [copied, setCopied] = useState(false);
  const [provider, setProvider] = useState(
    config?.provider === "openai" ? "openai" : "anthropic",
  );
  const example =
    provider === "anthropic"
      ? "ANTHROPIC_API_KEY=your_key_here\nANTHROPIC_MODEL=claude-sonnet-5-6"
      : "OPENAI_API_KEY=your_key_here\nAI_MODEL=gpt-4o-mini";
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(example);
      setCopied(true);
      onCopy?.("Example copied");
    } catch {
      onCopy?.("Could not copy to clipboard.");
    }
  };
  return (
    <Modal title="Make Orbit yours." onClose={onClose}>
      <p className="modal-intro">
        Orbit can answer chat questions without setup. General public chat can
        use Pollinations’ free AI service; workspace tools run locally and ask
        before risky changes. A dedicated Claude or OpenAI-compatible model is
        optional.
      </p>
      <div className="model-card">
        <div className="model-card-heading">
          <div>
            <span className="model-icon">
              <Settings2 size={19} />
            </span>
            <div>
              <strong>AI model</strong>
              <small>
                {config?.mode === "live"
                  ? config.model
                  : config?.freeChat
                    ? "Optional — free public chat is enabled"
                    : "Optional — local agent is active"}
              </small>
            </div>
          </div>
          <span
            className={`status-pill ${config?.mode === "live" ? "live" : "local"}`}
          >
            <i />
            {config?.mode === "live"
              ? "Configured"
              : config?.freeChat
                ? "Free AI"
                : "Local agent"}
          </span>
        </div>
        <p>
          No setup is needed for free public chat. For a dedicated provider, an
          administrator can add a key on the server and restart Orbit. Keys stay
          on the server and are never sent to the browser.
        </p>
        <div className="provider-options" aria-label="Model provider">
          <button
            type="button"
            aria-pressed={provider === "anthropic"}
            onClick={() => {
              setProvider("anthropic");
              setCopied(false);
            }}
          >
            Claude (Anthropic)
          </button>
          <button
            type="button"
            aria-pressed={provider === "openai"}
            onClick={() => {
              setProvider("openai");
              setCopied(false);
            }}
          >
            OpenAI-compatible
          </button>
        </div>
        <div className="code-box">
          <pre>{example}</pre>
          <IconButton label="Copy configuration example" onClick={copy}>
            {copied ? <Check size={16} /> : <Copy size={16} />}
          </IconButton>
        </div>
        <p className="config-note">
          {provider === "anthropic" ? (
            <>
              Use your own Anthropic API key. Set <code>ANTHROPIC_MODEL</code>{" "}
              to change the Claude model.
            </>
          ) : (
            <>
              Using a local or other OpenAI-compatible model? Set{" "}
              <code>AI_BASE_URL</code> and <code>AI_MODEL</code> instead.
            </>
          )}
        </p>
      </div>
      <div className="modal-section appearance-section">
        <h3>Appearance</h3>
        <div className="appearance-options" aria-label="Appearance">
          <button
            type="button"
            aria-pressed={theme === "light"}
            onClick={() => onTheme?.("light")}
          >
            <Sun size={15} /> Light
          </button>
          <button
            type="button"
            aria-pressed={theme === "dark"}
            onClick={() => onTheme?.("dark")}
          >
            <Moon size={15} /> Dark
          </button>
        </div>
      </div>
      <div className="modal-section">
        <h3>Optional tools</h3>
        {(config?.tools || []).map((tool) => (
          <ToolRow
            key={tool.id}
            tool={tool}
            enabled
            inModal
            onToggle={() =>
              onCopy?.(
                tool.setup
                  ? `Set ${tool.setup} on the server and restart Orbit.`
                  : "This tool is ready to use.",
              )
            }
          />
        ))}
        <p className="config-note">
          Web search uses Tavily. Set <code>TAVILY_API_KEY</code> on the server
          to enable it; public GitHub access works without a token.
        </p>
        <p className="config-note">
          Free chat sends only public conversational text to Pollinations; it
          excludes workspace requests, attachments, credentials and obvious
          private details. The service is rate-limited and may be unavailable.
          Opening a folder sends eligible files only to this Orbit server; a
          configured AI model may receive file contents when requested.
        </p>
        <p className="config-note">
          Images are available in Chat and Cowork. Realistic photography is the
          default; ask for anime or 3D animation style for still art, or request
          an animated GIF for motion. Orbit adds no image quota or content
          filter. Supported browsers can generate still AI images on-device
          after a one-time model download of about 400 MB; otherwise Orbit can
          try a public service or show a clearly labeled offline illustration.
          AI animation needs a configured Pollinations secret key. For a key
          obtained separately, set <code>POLLINATIONS_API_KEY</code> in the
          server environment (Vercel Production) and redeploy; do not put it in
          the browser. Providers and model licenses may have their own safety
          rules; Orbit cannot guarantee uncensored output or bypass them.
        </p>
        {config?.workspacePersistent === false && (
          <p className="config-note">
            This published workspace is isolated per browser and temporary.
            Files may reset when the serverless instance restarts; project
            scripts are disabled here.
          </p>
        )}
      </div>
      <div className="modal-footer">
        <span>
          <CircleHelp size={16} /> Folder access requires your permission.
        </span>
        <button className="primary-button" type="button" onClick={onClose}>
          Got it <ArrowRight size={16} />
        </button>
      </div>
    </Modal>
  );
}

function summarizeTool(tool) {
  if (tool.args?.prompt) return tool.args.prompt;
  if (tool.args?.path) return tool.args.path;
  if (tool.args?.command) return tool.args.command;
  if (tool.args?.query) return tool.args.query;
  if (tool.args?.url) return tool.args.url;
  return "Workspace";
}

function ToolCard({ tool, compact = false }) {
  const [open, setOpen] = useState(false);
  const icon =
    tool.name === "generate_image"
      ? ImagePlus
      : tool.name?.includes("file")
        ? FileText
        : tool.name === "run_command"
          ? Terminal
          : tool.name === "github_get"
            ? Github
            : Globe2;
  const Icon = icon;
  return (
    <div className={`tool-card ${tool.error ? "tool-error" : ""}`}>
      <button
        type="button"
        className="tool-card-toggle"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        <span className="tool-card-icon">
          <Icon size={16} />
        </span>
        <span className="tool-card-copy">
          <strong>{tool.name?.replaceAll("_", " ") || "Tool"}</strong>
          <small>{summarizeTool(tool)}</small>
        </span>
        <span
          className={`tool-card-state ${tool.result ? "finished" : tool.error ? "failed" : "running"}`}
        >
          {tool.error ? (
            "Failed"
          ) : tool.result ? (
            <>
              <Check size={13} />
              {!compact && "Done"}
            </>
          ) : (
            <LoaderCircle size={15} className="spin" />
          )}
        </span>
        <ChevronDown size={15} className={open ? "rotated" : ""} />
      </button>
      {open && (
        <pre className="tool-output">
          {JSON.stringify(
            tool.error ? { error: tool.error } : tool.result || tool.args,
            null,
            2,
          )}
        </pre>
      )}
    </div>
  );
}

const stepLabels = {
  pending: "Pending",
  running: "In progress",
  completed: "Completed",
  failed: "Failed",
  blocked: "Needs attention",
  skipped: "Skipped",
  waiting: "Waiting for approval",
};

function TaskPlan({ steps, title = "Task plan" }) {
  const [open, setOpen] = useState(true);
  const complete = steps.filter((step) => step.status === "completed").length;
  const active = steps.find(
    (step) => step.status === "running" || step.status === "waiting",
  );
  return (
    <section className="task-plan" aria-label="Task plan">
      <button
        type="button"
        className="task-plan-toggle"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        <span className="task-plan-icon">
          <ListChecks size={17} />
        </span>
        <span className="task-plan-copy">
          {title === "Progress" ? <h3>{title}</h3> : <strong>{title}</strong>}
          <small aria-live="polite">
            {complete} of {steps.length} complete
            {active ? ` · ${stepLabels[active.status]}` : ""}
          </small>
        </span>
        <ChevronDown size={15} className={open ? "rotated" : ""} />
      </button>
      {open && (
        <ol className="task-plan-steps">
          {steps.map((step) => {
            const Icon =
              step.status === "completed"
                ? Check
                : step.status === "running"
                  ? LoaderCircle
                  : step.status === "waiting"
                    ? Pause
                    : ["failed", "blocked"].includes(step.status)
                      ? CircleHelp
                      : step.status === "skipped"
                        ? X
                        : Circle;
            return (
              <li
                key={step.id}
                className={`task-step task-step-${step.status}`}
              >
                <span className="task-step-icon">
                  <Icon
                    size={14}
                    className={step.status === "running" ? "spin" : ""}
                  />
                </span>
                <span>
                  <strong>{step.title}</strong>
                  {step.detail && <small>{step.detail}</small>}
                </span>
                <span className="task-step-status">
                  {stepLabels[step.status] || step.status}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

function ApprovalCard({ approval, onDecision, disabled }) {
  const [preview, setPreview] = useState(false);
  const resolved = Boolean(approval.decision);
  return (
    <section
      className={`approval-card ${resolved ? "approval-resolved" : ""}`}
      aria-label={resolved ? "Approval decision" : "Approval needed"}
    >
      <div className="approval-heading">
        <span>
          <ShieldAlert size={17} />
        </span>
        <div>
          <strong>{approval.title}</strong>
          <small>{approval.description}</small>
        </div>
      </div>
      {approval.kind === "shell" && (
        <pre className="approval-target">{approval.target}</pre>
      )}
      {approval.kind === "overwrite" && approval.preview && (
        <>
          <button
            type="button"
            className="approval-preview"
            onClick={() => setPreview(!preview)}
            aria-expanded={preview}
          >
            {preview ? "Hide proposed content" : "Preview proposed content"}{" "}
            <ChevronDown size={13} className={preview ? "rotated" : ""} />
          </button>
          {preview && (
            <pre className="approval-target">
              {approval.preview}
              {approval.previewTruncated ? "\n…" : ""}
            </pre>
          )}
        </>
      )}
      {resolved ? (
        <p className="approval-decision">
          {approval.decision === "approve"
            ? "Approved by you."
            : approval.decision === "deny"
              ? "Skipped by you. The action was not run."
              : "Stopped. The action was not run."}
        </p>
      ) : (
        <div className="approval-actions">
          <button
            type="button"
            className="approval-approve"
            disabled={disabled || approval.submitting}
            onClick={() => onDecision(approval, "approve")}
          >
            <Check size={15} />{" "}
            {approval.submitting === "approve" ? "Approving…" : "Approve"}
          </button>
          <button
            type="button"
            className="approval-deny"
            disabled={disabled || approval.submitting}
            onClick={() => onDecision(approval, "deny")}
          >
            <X size={15} />{" "}
            {approval.submitting === "deny" ? "Skipping…" : "Skip & stop"}
          </button>
          <small>Nothing changes until you decide.</small>
        </div>
      )}
    </section>
  );
}

function GeneratedImage({ image }) {
  const [source, setSource] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    let objectURL;
    setSource("");
    setError("");
    imageBlob(image, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;
        objectURL = URL.createObjectURL(blob);
        setSource(objectURL);
      })
      .catch((failure) => {
        if (!controller.signal.aborted)
          setError(failure.message || "The image could not be loaded.");
      });
    return () => {
      controller.abort();
      if (objectURL) URL.revokeObjectURL(objectURL);
    };
  }, [image.id, image.url]);
  const format =
    image.format || (image.filename?.endsWith(".gif") ? "gif" : "png");
  const name = image.filename || `orbit-${image.id}.${format}`;
  const style = {
    realistic: "Realistic style",
    anime: "Anime style",
    animation: "3D animation style",
    illustration: "Illustration style",
  }[image.style];
  return (
    <figure
      className="generated-image"
      aria-label={format === "gif" ? "Generated animation" : "Generated image"}
      style={{ maxWidth: image.width < image.height ? 390 : 520 }}
    >
      <div
        className="generated-image-frame"
        style={{ aspectRatio: `${image.width || 1} / ${image.height || 1}` }}
      >
        {source ? (
          <a
            href={source}
            target="_blank"
            rel="noreferrer noopener"
            aria-label={
              format === "gif"
                ? "Open generated animation"
                : "Open generated image"
            }
          >
            <img
              src={source}
              alt={
                image.prompt ||
                (format === "gif" ? "Generated animation" : "Generated image")
              }
              width={image.width}
              height={image.height}
            />
          </a>
        ) : error ? (
          <div className="generated-image-state">
            <CircleHelp size={22} />
            <span>{error}</span>
          </div>
        ) : (
          <div className="generated-image-state" role="status">
            <LoaderCircle size={22} className="spin" />
            <span>Loading image…</span>
          </div>
        )}
      </div>
      <figcaption>
        <div>
          <strong>
            {image.kind === "illustration"
              ? image.subject === "people"
                ? format === "gif"
                  ? "Offline people animation"
                  : "Offline people schematic"
                : format === "gif"
                  ? "Offline animation"
                  : "Offline illustration"
              : format === "gif"
                ? "AI animation"
                : "AI image"}
          </strong>
          <small title={image.note || undefined}>
            {image.width} × {image.height} · {format.toUpperCase()}
            {image.provider === "browser"
              ? " · On-device AI"
              : image.fallback
                ? image.note?.startsWith("On-device")
                  ? " · On-device AI unavailable"
                  : image.note?.includes(
                        "requires a configured Pollinations secret key",
                      )
                    ? " · AI key not configured"
                    : image.note?.includes("HTTP 401")
                      ? " · API key needs attention"
                      : image.note?.includes("HTTP 402")
                        ? " · Provider balance required"
                        : image.note?.includes("HTTP 403")
                          ? " · Model access unavailable"
                          : image.note?.includes("HTTP 429")
                            ? " · Provider rate limit"
                            : " · AI service unavailable"
                : ""}
            {image.kind !== "illustration" && style ? ` · ${style}` : ""}
            {image.kind === "illustration" &&
            image.style === "realistic" &&
            format === "png"
              ? " · Not photorealistic"
              : ""}
            {image.offlineSchematic
              ? " · Appearance and interaction may differ"
              : ""}
          </small>
        </div>
        <a
          href={source || image.downloadUrl || image.url}
          download={name}
          aria-label={
            format === "gif"
              ? "Download generated animation"
              : "Download generated image"
          }
          title={format === "gif" ? "Download animation" : "Download image"}
        >
          <Download size={18} />
          <span>Download</span>
        </a>
      </figcaption>
    </figure>
  );
}

export function Message({
  message,
  onCopy,
  onRetry,
  onApproval,
  approvalDisabled,
}) {
  const [copied, setCopied] = useState(false);
  const user = message.role === "user";
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      onCopy?.("Copied to clipboard");
    } catch {
      onCopy?.("Could not copy to clipboard.");
    }
  };
  return (
    <article
      className={`message ${user ? "user-message" : "assistant-message"}`}
      aria-label={user ? "Your message" : "Orbit response"}
    >
      {!user && (
        <span className="message-avatar">
          <LogoMark size={29} />
        </span>
      )}
      <div className="message-body">
        {!user && (
          <div className="message-heading">
            <strong>Orbit</strong>
            <span>{message.mode === "chat" ? "Chat" : "Cowork"}</span>
            {message.status === "streaming" && (
              <span className="thinking-dots">
                <i />
                <i />
                <i />
              </span>
            )}
          </div>
        )}
        {message.plan?.length > 0 && <TaskPlan steps={message.plan} />}
        {message.approvals?.length > 0 && (
          <div className="message-approvals">
            {message.approvals.map((approval) => (
              <ApprovalCard
                key={approval.id}
                approval={approval}
                onDecision={(action, decision) =>
                  onApproval?.(message, action, decision)
                }
                disabled={approvalDisabled}
              />
            ))}
          </div>
        )}
        {message.tools?.some((tool) => tool.name !== "generate_image") && (
          <div className="message-tools">
            {message.tools
              .filter((tool) => tool.name !== "generate_image")
              .map((tool) => (
                <ToolCard key={tool.id} tool={tool} compact />
              ))}
          </div>
        )}
        {user ? (
          <div className="user-text">{message.content}</div>
        ) : message.content ? (
          <div className="markdown">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                a: ({ node, ...props }) => (
                  <a {...props} target="_blank" rel="noreferrer noopener" />
                ),
              }}
            >
              {message.content}
            </ReactMarkdown>
          </div>
        ) : message.status === "streaming" ? (
          <div className="thinking-text">
            {message.tools?.some(
              (tool) =>
                tool.name === "generate_image" && !tool.result && !tool.error,
            )
              ? "Creating your image"
              : "Thinking"}
            <span>…</span>
          </div>
        ) : null}
        {!user && message.status === "streaming" && message.imageProgress && (
          <div className="image-progress" role="status" aria-live="polite">
            <div>
              <LoaderCircle size={17} className="spin" />
              <span>{message.imageProgress.label}</span>
              <small>{message.imageProgress.percent}%</small>
            </div>
            <progress
              max="100"
              value={message.imageProgress.percent || 0}
              aria-label="On-device image generation progress"
            />
          </div>
        )}
        {!user && message.images?.length > 0 && (
          <div className="message-images">
            {message.images.map((image) => (
              <GeneratedImage key={image.id} image={image} />
            ))}
          </div>
        )}
        {!user && ["done", "error"].includes(message.status) && (
          <div className="message-actions">
            <IconButton
              label={copied ? "Copied" : "Copy response"}
              onClick={copy}
            >
              {copied ? <Check size={15} /> : <Copy size={15} />}
            </IconButton>
            <IconButton label="Regenerate response" onClick={onRetry}>
              <RefreshCw size={15} />
            </IconButton>
          </div>
        )}
        {!user && message.status === "error" && (
          <div className="message-error">
            Something went wrong. You can try again.
          </div>
        )}
      </div>
    </article>
  );
}

export function Drawer({
  panel,
  onClose,
  files,
  filesLoading,
  file,
  fileError,
  onFile,
  onBack,
  onRefresh,
  onDownloadFile,
  folder,
  plan = [],
  artifacts = [],
  tools = [],
  enabledTools = [],
  onArtifact,
  folderBusy,
  folderSyncing,
  folderLocked,
  onOpenFolder,
  onImportFolder,
  onCloseFolder,
  onDownloadFolder,
  onReadFolder,
  onRetryFolder,
  activity,
}) {
  return (
    <aside
      className="drawer"
      aria-label={
        panel === "files"
          ? "Workspace files"
          : panel === "work"
            ? "Task details"
            : "Agent activity"
      }
    >
      <div className="drawer-header">
        <div>
          <span className="drawer-icon">
            {panel === "files" ? (
              <FolderOpen size={19} />
            ) : panel === "work" ? (
              <ListChecks size={19} />
            ) : (
              <Activity size={19} />
            )}
          </span>
          <div>
            <h2>
              {panel === "files"
                ? "Workspace files"
                : panel === "work"
                  ? "Task details"
                  : "Agent activity"}
            </h2>
            <p>
              {panel === "files"
                ? "A safe place to build."
                : panel === "work"
                  ? "Follow the work, files, and context."
                  : "See what Orbit is doing."}
            </p>
          </div>
        </div>
        <IconButton label="Close panel" onClick={onClose}>
          <X size={19} />
        </IconButton>
      </div>
      {panel === "work" ? (
        <div className="work-panel">
          <section className="work-section">
            {plan.length ? (
              <TaskPlan steps={plan} title="Progress" />
            ) : (
              <>
                <div className="work-section-heading">
                  <h3>Progress</h3>
                  <span>0/0</span>
                </div>
                <p className="work-empty">
                  Steps will appear when a task starts.
                </p>
              </>
            )}
          </section>
          <section className="work-section">
            <div className="work-section-heading">
              <h3>Artifacts</h3>
              <span>{artifacts.length}</span>
            </div>
            {artifacts.length ? (
              <div className="work-items">
                {artifacts.map((artifact) => (
                  <button
                    type="button"
                    key={artifact.path}
                    onClick={() => onArtifact?.(artifact.path)}
                  >
                    {artifact.image ? (
                      <ImagePlus size={17} />
                    ) : (
                      <FileText size={17} />
                    )}
                    <span>
                      {artifact.image ? artifact.image.filename : artifact.path}
                    </span>
                    <ChevronRight size={14} />
                  </button>
                ))}
              </div>
            ) : (
              <p className="work-empty">
                Files created by Orbit will appear here.
              </p>
            )}
          </section>
          <section className="work-section">
            <div className="work-section-heading">
              <h3>Context</h3>
              <span>{folder ? "1 folder" : "No folder"}</span>
            </div>
            {folder ? (
              <div className="work-context">
                <FolderOpen size={17} />
                <div>
                  <strong>{folder.name}</strong>
                  <small>
                    {folder.kind === "direct"
                      ? "Direct access"
                      : "Imported copy"}
                  </small>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="work-add-folder"
                onClick={onOpenFolder}
                disabled={folderBusy || folderLocked}
              >
                <FolderOpen size={16} /> Add folder <ChevronRight size={14} />
              </button>
            )}
            <div className="work-connectors">
              {tools.map((tool) => {
                const Icon = toolIcon(tool.id);
                return (
                  <div key={tool.id}>
                    <Icon size={15} />
                    <span>{tool.name}</span>
                    <small>
                      {!tool.available
                        ? "Setup needed"
                        : enabledTools.includes(tool.id)
                          ? "Ready"
                          : "Off"}
                    </small>
                  </div>
                );
              })}
            </div>
          </section>
          <section className="work-section work-files">
            <div className="work-section-heading">
              <h3>Working files</h3>
              <span>
                {files.filter((entry) => entry.type === "file").length}
              </span>
            </div>
            {files.filter((entry) => entry.type === "file").length ? (
              <div className="work-items">
                {files
                  .filter((entry) => entry.type === "file")
                  .slice(0, 5)
                  .map((entry) => (
                    <button
                      type="button"
                      key={entry.path}
                      onClick={() => onArtifact?.(entry.path)}
                    >
                      <FileText size={17} />
                      <span>{entry.path}</span>
                      <ChevronRight size={14} />
                    </button>
                  ))}
              </div>
            ) : (
              <p className="work-empty">Workspace files will appear here.</p>
            )}
          </section>
          {activity.length > 0 && (
            <section className="work-section">
              <div className="work-section-heading">
                <h3>Activity</h3>
                <span>{activity.length}</span>
              </div>
              <div className="activity-list">
                {activity.map((tool) => (
                  <ToolCard key={tool.id} tool={tool} />
                ))}
              </div>
            </section>
          )}
        </div>
      ) : panel === "files" ? (
        <>
          <div className="folder-panel">
            <div className="folder-panel-heading">
              <FolderOpen size={18} />
              <div>
                <strong>{folder?.name || "Work with your own folder"}</strong>
                <small>
                  {folder
                    ? folder.kind === "direct"
                      ? "Direct access · Agent edits save back"
                      : "Imported copy · Download to keep changes"
                    : "No folder selected · Choose one to continue."}
                </small>
              </div>
            </div>
            <div className="folder-actions">
              <button
                type="button"
                onClick={onOpenFolder}
                disabled={folderBusy || folderSyncing || folderLocked}
              >
                <FolderOpen size={14} />
                {folderBusy
                  ? "Opening…"
                  : folder
                    ? "Change folder"
                    : "Open folder"}
              </button>
              {folder ? (
                <>
                  <button
                    type="button"
                    onClick={onReadFolder}
                    disabled={folderBusy || folderSyncing || folderLocked}
                  >
                    <FileText size={14} />
                    Read folder text
                  </button>
                  <button
                    type="button"
                    onClick={onDownloadFolder}
                    disabled={folderBusy || folderSyncing || folderLocked}
                  >
                    <Download size={14} />
                    Download folder
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={onImportFolder}
                  disabled={folderBusy || folderLocked}
                >
                  <Download size={14} />
                  Import a copy
                </button>
              )}
            </div>
            {folder ? (
              <>
                <p>
                  {folder.kind === "direct"
                    ? "Orbit uses a working copy on this server; agent text edits sync to your selected folder. Reopen it after a page reload."
                    : "Orbit can edit this working copy, not your original folder. Download individual files or a ZIP to save changes. Reimport after a page reload."}
                </p>
                {folder.skipped > 0 && (
                  <p className="folder-warning">
                    {folder.skipped} item
                    {folder.skipped === 1 ? " was" : "s were"} skipped (binary,
                    protected, or over the text limit).
                    {folder.limited ? " The folder limit was reached." : ""}
                  </p>
                )}
                {folder.error && (
                  <p className="folder-warning">{folder.error}</p>
                )}
                {folder.kind === "direct" &&
                  (folder.conflicts.size > 0 || folder.error) && (
                    <div className="folder-actions">
                      <button
                        type="button"
                        onClick={() => onRetryFolder(false)}
                        disabled={folderSyncing}
                      >
                        Retry sync
                      </button>
                      {folder.conflicts.size > 0 && (
                        <button
                          type="button"
                          onClick={() => onRetryFolder(true)}
                          disabled={folderSyncing}
                        >
                          Overwrite conflicts
                        </button>
                      )}
                    </div>
                  )}
                {folder.kind === "import" && folder.dirty.size > 0 && (
                  <p className="folder-warning">
                    {folder.dirty.size} file
                    {folder.dirty.size === 1 ? " has" : "s have"} changes to
                    download.
                  </p>
                )}
                <button
                  type="button"
                  className="disconnect-folder"
                  onClick={onCloseFolder}
                  disabled={folderBusy || folderSyncing || folderLocked}
                >
                  Disconnect folder
                </button>
              </>
            ) : (
              <p>
                Supported browsers can grant direct read/write access.
                Otherwise, import a copy and download your changes. Up to 200
                text files, 200 KB each (3 MB total); protected files are
                excluded.
              </p>
            )}
          </div>
          <div className="drawer-toolbar">
            <button type="button" onClick={file ? onBack : onRefresh}>
              {file ? (
                <>
                  <ChevronRight size={15} className="back-chevron" /> Workspace
                </>
              ) : (
                <>
                  <Folder size={15} /> {folder?.name || "workspace"}
                </>
              )}
            </button>
            <IconButton label="Refresh files" onClick={onRefresh}>
              <RefreshCw size={16} className={filesLoading ? "spin" : ""} />
            </IconButton>
          </div>
          {file ? (
            <div className="file-preview">
              <div>
                {file.image ? <ImagePlus size={16} /> : <FileText size={16} />}
                <strong>{file.path}</strong>
                {!file.image && (
                  <IconButton
                    label="Download file"
                    onClick={() => onDownloadFile(file)}
                  >
                    <Download size={16} />
                  </IconButton>
                )}
              </div>
              {file.image ? (
                <GeneratedImage image={file.image} />
              ) : (
                <pre>{file.content || "(empty file)"}</pre>
              )}
            </div>
          ) : fileError ? (
            <div className="drawer-empty">
              <CircleHelp size={28} />
              <h3>Couldn’t open that file.</h3>
              <p>{fileError}</p>
              <button type="button" onClick={onBack}>
                Go back <ArrowRight size={15} />
              </button>
            </div>
          ) : (
            <div className="file-list">
              {files.length ? (
                files.map((entry) => (
                  <button
                    type="button"
                    key={entry.path}
                    className={`file-entry ${entry.type === "directory" ? "directory" : ""}`}
                    onClick={() =>
                      entry.type !== "directory" && onFile(entry.path)
                    }
                    disabled={entry.type === "directory"}
                  >
                    <span
                      style={{
                        paddingLeft: `${Math.max(0, entry.path.split("/").length - 1) * 13}px`,
                      }}
                    >
                      {entry.type === "directory" ? (
                        <Folder size={17} />
                      ) : (
                        <FileText size={17} />
                      )}
                      <span>{entry.path.split("/").at(-1)}</span>
                    </span>
                    {entry.type !== "directory" && <ChevronRight size={14} />}
                  </button>
                ))
              ) : (
                <div className="drawer-empty">
                  <FolderOpen size={29} />
                  <h3>No files yet.</h3>
                  <p>Ask the agent to create something to get started.</p>
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        <div className="activity-list">
          {activity.length ? (
            activity.map((tool) => <ToolCard key={tool.id} tool={tool} />)
          ) : (
            <div className="drawer-empty">
              <Activity size={30} />
              <h3>No activity yet.</h3>
              <p>
                Run a task in Cowork mode and its tool calls will show up here.
              </p>
            </div>
          )}
        </div>
      )}
      <div className="drawer-footer">
        <span className="tiny-dot" />{" "}
        {panel === "files"
          ? folder
            ? folder.kind === "direct"
              ? "Only this folder is connected to your device."
              : "This is an imported copy; download to keep changes."
            : "Files stay in your Orbit workspace."
          : panel === "work"
            ? "Only the folders and tools you choose are available."
            : "Tool results are shown as they happen."}
      </div>
    </aside>
  );
}

export function ExternalIcon() {
  return <ExternalLink size={14} />;
}

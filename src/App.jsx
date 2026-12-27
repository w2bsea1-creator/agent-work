import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Code2,
  Command,
  FolderOpen,
  Github,
  Menu,
  MessageSquare,
  Paperclip,
  PenLine,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Square,
  WandSparkles,
  X,
} from "lucide-react";
import {
  api,
  readStorage,
  saveStorage,
  streamChat,
  titleFor,
  uid,
} from "./api.js";
import {
  ConfigModal,
  Drawer,
  IconButton,
  LogoMark,
  Message,
  ToolRow,
} from "./components.jsx";

const defaultTools = [
  {
    id: "files",
    name: "Files",
    description: "Read, write and edit files in your workspace.",
    available: true,
  },
  {
    id: "terminal",
    name: "Terminal",
    description: "Run safe commands and check project output.",
    available: true,
  },
  {
    id: "web",
    name: "Web search",
    description: "Find current information from across the web.",
    available: false,
    setup: "TAVILY_API_KEY",
  },
  {
    id: "github",
    name: "GitHub",
    description: "Look up public repositories and issues.",
    available: true,
  },
];

const suggestions = [
  {
    icon: FolderOpen,
    title: "Explore my workspace",
    description: "See what’s already here",
    prompt: "List files in my workspace",
    tone: "blue",
  },
  {
    icon: Code2,
    title: "Build something new",
    description: "Create a simple website",
    prompt: "Build a simple website",
    tone: "orange",
  },
  {
    icon: PenLine,
    title: "Make a plan",
    description: "Turn an idea into next steps",
    prompt: "Help me make a project plan",
    tone: "purple",
  },
  {
    icon: Github,
    title: "Explore GitHub",
    description: "Look up an open-source project",
    prompt: "Look up https://github.com/facebook/react",
    tone: "green",
  },
];

export default function App() {
  const [config, setConfig] = useState({
    mode: "local",
    model: "gpt-4o-mini",
    tools: defaultTools,
    workspace: "workspace",
    workspacePersistent: true,
  });
  const [configError, setConfigError] = useState("");
  const [conversations, setConversations] = useState(() => {
    const stored = readStorage("orbit.chats.v1", []);
    return Array.isArray(stored)
      ? stored
          .filter(
            (chat) =>
              chat &&
              typeof chat.id === "string" &&
              Array.isArray(chat.messages),
          )
          .slice(0, 25)
          .map((chat) => ({
            ...chat,
            messages: chat.messages.map((message) =>
              message.status === "streaming"
                ? {
                    ...message,
                    status: "stopped",
                    content: message.content || "Stopped.",
                  }
                : message,
            ),
          }))
      : [];
  });
  const [activeId, setActiveId] = useState(null);
  const [mode, setMode] = useState(() =>
    readStorage("orbit.mode.v2", "agent") === "chat" ? "chat" : "agent",
  );
  const [enabled, setEnabled] = useState(() => {
    const saved = readStorage("orbit.tools.v1", [
      "files",
      "terminal",
      "web",
      "github",
    ]);
    return Array.isArray(saved)
      ? saved
      : ["files", "terminal", "web", "github"];
  });
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [panel, setPanel] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [configOpen, setConfigOpen] = useState(false);
  const [plusOpen, setPlusOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [files, setFiles] = useState([]);
  const [filesLoading, setFilesLoading] = useState(false);
  const [file, setFile] = useState(null);
  const [fileError, setFileError] = useState("");
  const [scrollAway, setScrollAway] = useState(false);
  const request = useRef(null);
  const inputRef = useRef(null);
  const fileRef = useRef(null);
  const searchRef = useRef(null);
  const messagesRef = useRef(null);
  const plusRef = useRef(null);
  const toastTimer = useRef(null);
  const active = conversations.find((chat) => chat.id === activeId);
  const messages = active?.messages || [];
  const activity = messages.flatMap((message) => message.tools || []);

  const notify = useCallback((message) => {
    setToast(message);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 3200);
  }, []);
  const closeConfig = useCallback(() => setConfigOpen(false), []);

  useEffect(() => {
    api("/api/config")
      .then((value) => {
        setConfig(value);
        setConfigError("");
      })
      .catch((error) => setConfigError(error.message));
  }, []);
  useEffect(() => {
    saveStorage("orbit.chats.v1", conversations);
  }, [conversations]);
  useEffect(() => {
    saveStorage("orbit.mode.v2", mode);
  }, [mode]);
  useEffect(() => {
    saveStorage("orbit.tools.v1", enabled);
  }, [enabled]);
  useEffect(() => {
    if (searchOpen) searchRef.current?.focus();
  }, [searchOpen]);
  useEffect(() => {
    if (!input && inputRef.current) inputRef.current.style.height = "auto";
  }, [input]);
  useEffect(() => {
    if (!plusOpen) return;
    const handle = (event) => {
      if (!plusRef.current?.contains(event.target)) setPlusOpen(false);
    };
    document.addEventListener("mousedown", handle);
    return () => document.removeEventListener("mousedown", handle);
  }, [plusOpen]);
  useEffect(() => {
    const handle = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSidebarOpen(true);
        setSearchOpen(true);
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "n") {
        event.preventDefault();
        document.querySelector(".new-chat")?.click();
      }
      if (event.key === "Escape") {
        setPlusOpen(false);
        setSidebarOpen(false);
      }
    };
    document.addEventListener("keydown", handle);
    return () => document.removeEventListener("keydown", handle);
  }, []);
  useEffect(() => {
    if (!scrollAway)
      messagesRef.current?.scrollTo({
        top: messagesRef.current.scrollHeight,
        behavior: "smooth",
      });
  }, [messages, scrollAway]);
  useEffect(
    () => () => {
      request.current?.abort();
      clearTimeout(toastTimer.current);
    },
    [],
  );

  const refreshFiles = useCallback(async () => {
    setFilesLoading(true);
    try {
      const data = await api("/api/workspace");
      setFiles(data.entries || []);
      setFileError("");
    } catch (error) {
      setFileError(error.message);
    } finally {
      setFilesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (panel === "files") refreshFiles();
  }, [panel, refreshFiles]);

  function stop() {
    if (request.current) {
      request.current.abort();
      request.current = null;
    }
    setStreaming(false);
    setConversations((old) =>
      old.map((chat) => ({
        ...chat,
        messages: chat.messages.map((message) =>
          message.status === "streaming"
            ? {
                ...message,
                status: "stopped",
                content: message.content || "Stopped.",
                tools: (message.tools || []).map((tool) =>
                  tool.result || tool.error
                    ? tool
                    : { ...tool, error: "Stopped." },
                ),
              }
            : message,
        ),
      })),
    );
  }

  function newChat() {
    stop();
    setActiveId(null);
    setInput("");
    setAttachments([]);
    setPanel(null);
    setSidebarOpen(false);
    setScrollAway(false);
    setPlusOpen(false);
    setTimeout(() => inputRef.current?.focus(), 0);
  }

  function selectChat(id) {
    stop();
    setActiveId(id);
    setInput("");
    setAttachments([]);
    setPanel(null);
    setSidebarOpen(false);
    setScrollAway(false);
  }

  function changeMode(value) {
    if (streaming) {
      notify("Stop the current task before changing modes.");
      return;
    }
    setMode(value);
  }

  function toggleTool(id, setup = false) {
    const tool = config.tools.find((item) => item.id === id);
    if (setup || !tool?.available) {
      setConfigOpen(true);
      return;
    }
    setEnabled((old) =>
      old.includes(id) ? old.filter((item) => item !== id) : [...old, id],
    );
  }

  function updateMessage(chatId, messageId, updater) {
    setConversations((old) =>
      old.map((chat) =>
        chat.id === chatId
          ? {
              ...chat,
              messages: chat.messages.map((message) =>
                message.id === messageId ? updater(message) : message,
              ),
            }
          : chat,
      ),
    );
  }

  async function send(text = input, regenerate = false, requestedMode = mode) {
    const value =
      text.trim() || (attachments.length ? "Read the attached file(s)." : "");
    if (!value || streaming || uploading) return;
    const current = active;
    let history = current?.messages || [];
    if (regenerate) {
      const lastUser = [...history]
        .reverse()
        .find((message) => message.role === "user");
      if (!lastUser) return;
      history = history.slice(0, history.indexOf(lastUser) + 1);
    }
    const chatId = current?.id || uid();
    const userMessage = {
      id: uid(),
      role: "user",
      content:
        value +
        (attachments.length
          ? `\n\nAttached file${attachments.length > 1 ? "s" : ""}: ${attachments.map((item) => `\`${item.path}\``).join(", ")}`
          : ""),
      mode: requestedMode,
    };
    const assistantMessage = {
      id: uid(),
      role: "assistant",
      content: "",
      tools: [],
      mode: requestedMode,
      status: "streaming",
    };
    const nextMessages = regenerate
      ? [...history, assistantMessage]
      : [...history, userMessage, assistantMessage];
    if (!current)
      setConversations((old) =>
        [
          { id: chatId, title: titleFor(value), messages: nextMessages },
          ...old,
        ].slice(0, 25),
      );
    else
      setConversations((old) =>
        old.map((chat) =>
          chat.id === chatId ? { ...chat, messages: nextMessages } : chat,
        ),
      );
    setActiveId(chatId);
    setInput("");
    setAttachments([]);
    setSidebarOpen(false);
    setPlusOpen(false);
    setStreaming(true);
    setScrollAway(false);
    setMode(requestedMode);
    const controller = new AbortController();
    request.current = controller;
    const body = {
      mode: requestedMode,
      enabledTools: enabled,
      messages: nextMessages
        .filter(
          (message) =>
            message.role === "user" ||
            (message.role === "assistant" &&
              message.content &&
              message.status !== "error"),
        )
        .map(({ role, content }) => ({ role, content })),
    };
    let finished = false;
    try {
      await streamChat(body, {
        signal: controller.signal,
        onEvent: (type, data) => {
          if (type === "token" && data.text)
            updateMessage(chatId, assistantMessage.id, (message) => ({
              ...message,
              content: message.content + data.text,
            }));
          if (type === "tool_start")
            updateMessage(chatId, assistantMessage.id, (message) => ({
              ...message,
              tools: [
                ...(message.tools || []),
                { ...data, result: null, error: null },
              ],
            }));
          if (type === "tool_end")
            updateMessage(chatId, assistantMessage.id, (message) => ({
              ...message,
              tools: (message.tools || []).map((tool) =>
                tool.id === data.id ? { ...tool, ...data } : tool,
              ),
            }));
          if (type === "error") {
            updateMessage(chatId, assistantMessage.id, (message) => ({
              ...message,
              status: "error",
              content: message.content
                ? `${message.content}\n\n${data.message}`
                : data.message,
            }));
            finished = true;
          }
          if (type === "done") {
            updateMessage(chatId, assistantMessage.id, (message) => ({
              ...message,
              status: "done",
            }));
            finished = true;
          }
        },
      });
      if (!finished && !controller.signal.aborted)
        updateMessage(chatId, assistantMessage.id, (message) => ({
          ...message,
          status: "done",
        }));
    } catch (error) {
      if (error.name !== "AbortError")
        updateMessage(chatId, assistantMessage.id, (message) => ({
          ...message,
          status: "error",
          content: error.message,
        }));
    } finally {
      if (request.current === controller) {
        request.current = null;
        setStreaming(false);
      }
      if (panel === "files" || requestedMode === "agent") refreshFiles();
    }
  }

  function retry() {
    const last = [...messages]
      .reverse()
      .find((message) => message.role === "user");
    if (last) send(last.content, true);
  }

  async function openFile(path) {
    setFileError("");
    setFile(null);
    try {
      const data = await api(
        `/api/workspace/file?path=${encodeURIComponent(path)}`,
      );
      setFile(data);
    } catch (error) {
      setFileError(error.message);
    }
  }

  async function attach(event) {
    const selected = Array.from(event.target.files || []);
    event.target.value = "";
    setPlusOpen(false);
    if (!selected.length) return;
    setUploading(true);
    try {
      for (const item of selected) {
        if (item.size > 100_000)
          throw new Error(`${item.name} is too large (100 KB maximum).`);
        if (
          !/\.(txt|md|markdown|json|js|jsx|ts|tsx|css|html|csv|py|yaml|yml|xml|log|svg)$/i.test(
            item.name,
          ) &&
          !item.type.startsWith("text/")
        )
          throw new Error(
            "Choose a text file, such as .txt, .md, .json, .js, or .csv.",
          );
        const content = await item.text();
        const data = await api("/api/workspace/file", {
          method: "POST",
          body: JSON.stringify({ path: item.name, content }),
        });
        setAttachments((old) => [
          ...old.filter((file) => file.path !== data.path),
          { name: item.name, path: data.path },
        ]);
      }
      notify(
        `${selected.length === 1 ? "File attached" : "Files attached"} to your workspace.`,
      );
      if (panel === "files") refreshFiles();
    } catch (error) {
      notify(error.message);
    } finally {
      setUploading(false);
    }
  }

  const filteredChats = conversations.filter((chat) =>
    chat.title.toLowerCase().includes(query.toLowerCase()),
  );
  const hasMessages = messages.length > 0;

  return (
    <div className="app-shell">
      {sidebarOpen && (
        <button
          className="sidebar-backdrop"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <aside className={`sidebar ${sidebarOpen ? "sidebar-open" : ""}`}>
        <div className="sidebar-brand">
          <button
            className="brand"
            type="button"
            onClick={newChat}
            aria-label="Orbit home"
          >
            <LogoMark size={33} />
            <span>
              orbit<span>.</span>
            </span>
          </button>
          <span className="beta">BETA</span>
          <IconButton
            label="Close navigation"
            className="mobile-close"
            onClick={() => setSidebarOpen(false)}
          >
            <X size={19} />
          </IconButton>
        </div>
        <button className="new-chat" type="button" onClick={newChat}>
          <Plus size={19} />
          <span>New chat</span>
          <span className="new-shortcut">
            <Command size={12} /> N
          </span>
        </button>
        <div className="search-area">
          {searchOpen ? (
            <div className="search-box">
              <Search size={17} />
              <input
                ref={searchRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search chats…"
                aria-label="Search chats"
              />
              <IconButton
                label="Close search"
                onClick={() => {
                  setSearchOpen(false);
                  setQuery("");
                }}
              >
                <X size={15} />
              </IconButton>
            </div>
          ) : (
            <button
              className="search-trigger"
              type="button"
              onClick={() => setSearchOpen(true)}
            >
              <Search size={18} />
              <span>Search chats</span>
              <kbd>⌘ K</kbd>
            </button>
          )}
        </div>
        <div className="nav-group">
          <div className="nav-label">WORKSPACE</div>
          <button
            className={`nav-item ${!panel ? "nav-active" : ""}`}
            type="button"
            onClick={() => {
              setPanel(null);
              setSidebarOpen(false);
            }}
          >
            <MessageSquare size={19} />
            <span>Chat</span>
            <span className="active-indicator" />
          </button>
          <button
            className={`nav-item ${panel === "files" ? "nav-active" : ""}`}
            type="button"
            onClick={() => {
              setPanel("files");
              setFile(null);
              setFileError("");
              setSidebarOpen(false);
            }}
          >
            <FolderOpen size={19} />
            <span>Files</span>
            <ChevronRight size={15} />
          </button>
          <button
            className={`nav-item ${panel === "activity" ? "nav-active" : ""}`}
            type="button"
            onClick={() => {
              setPanel("activity");
              setSidebarOpen(false);
            }}
          >
            <Activity size={19} />
            <span>Activity</span>
            {activity.length > 0 && (
              <span className="count-pill">{activity.length}</span>
            )}
          </button>
        </div>
        <div className="nav-group recent-group">
          <div className="nav-label">RECENT CHATS</div>
          {filteredChats.length ? (
            <div className="recent-list">
              {filteredChats.map((chat) => (
                <button
                  className={`recent-item ${activeId === chat.id ? "selected" : ""}`}
                  key={chat.id}
                  type="button"
                  onClick={() => selectChat(chat.id)}
                  title={chat.title}
                >
                  <MessageSquare size={16} />
                  <span>{chat.title}</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="no-chats">
              {query
                ? "No matching chats."
                : "No chats yet. Start something good."}
            </div>
          )}
        </div>
        <div className="nav-group tools-group">
          <div className="nav-label">
            AGENT TOOLS{" "}
            <span title="Manage tools">
              <Settings2 size={13} />
            </span>
          </div>
          {config.tools.map((tool) => (
            <ToolRow
              key={tool.id}
              tool={tool}
              enabled={enabled.includes(tool.id)}
              onToggle={toggleTool}
            />
          ))}
        </div>
        <div className="sidebar-bottom">
          <div className="connect-card">
            <div className="connect-card-icon">
              <Sparkles size={18} />
            </div>
            <div>
              <strong>
                {config.mode === "live"
                  ? "AI model configured."
                  : "Your agent is ready."}
              </strong>
              <p>
                {config.mode === "live"
                  ? "Open-ended AI is available."
                  : "Add a model for open-ended AI."}
              </p>
            </div>
            <button type="button" onClick={() => setConfigOpen(true)}>
              {config.mode === "live" ? "Manage model" : "Connect model"}{" "}
              <ArrowUpRight size={15} />
            </button>
          </div>
          <button
            className="workspace-profile"
            type="button"
            onClick={() => setConfigOpen(true)}
          >
            <span className="profile-avatar">Y</span>
            <span>
              <strong>Your workspace</strong>
              <small>Local & personal</small>
            </span>
            <Settings2 size={18} />
          </button>
        </div>
      </aside>

      <main className="main-shell">
        <header className="topbar">
          <div className="breadcrumbs">
            <IconButton
              label="Open navigation"
              className="mobile-menu"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu size={22} />
            </IconButton>
            <span className="breadcrumb-icon">
              <FolderOpen size={19} />
            </span>
            <span className="breadcrumb-workspace">Workspace</span>
            <ChevronRight size={15} />
            <strong>{active?.title || "New chat"}</strong>
          </div>
          <div className="mode-switch" aria-label="Assistant mode">
            <button
              type="button"
              className={mode === "chat" ? "selected" : ""}
              onClick={() => changeMode("chat")}
              aria-pressed={mode === "chat"}
            >
              <MessageSquare size={16} /> Chat
            </button>
            <button
              type="button"
              className={mode === "agent" ? "selected" : ""}
              onClick={() => changeMode("agent")}
              aria-pressed={mode === "agent"}
            >
              <WandSparkles size={16} /> Agent
            </button>
          </div>
          <div className="top-actions">
            <button
              type="button"
              className={`status-pill top-status ${config.mode === "live" ? "live" : "local"}`}
              onClick={() => setConfigOpen(true)}
            >
              <i />
              {config.mode === "live" ? "AI model" : "Agent ready"}
              <ChevronDown size={13} />
            </button>
            <IconButton
              label="Open settings"
              onClick={() => setConfigOpen(true)}
            >
              <Settings2 size={20} />
            </IconButton>
          </div>
        </header>
        {configError && (
          <div className="connection-error">
            <CircleHelp size={15} /> {configError}{" "}
            <button type="button" onClick={() => window.location.reload()}>
              Retry
            </button>
          </div>
        )}
        <div className="workspace-layout">
          <section
            className={`chat-workspace ${panel ? "with-panel" : ""}`}
            aria-label="Chat workspace"
          >
            <div
              className={`conversation-scroll ${hasMessages ? "has-messages" : ""}`}
              ref={messagesRef}
              onScroll={(event) => {
                const element = event.currentTarget;
                setScrollAway(
                  element.scrollHeight -
                    element.scrollTop -
                    element.clientHeight >
                    120,
                );
              }}
            >
              {!hasMessages ? (
                <div className="welcome">
                  <div className="hero-mark">
                    <span className="hero-mark-ring" />
                    <LogoMark size={55} />
                    <span className="hero-spark hero-spark-one">✦</span>
                    <span className="hero-spark hero-spark-two">✦</span>
                  </div>
                  <div className="welcome-badge">
                    <span /> YOUR AGENT WORKSPACE
                  </div>
                  <h1>
                    What should we <span>build?</span>
                  </h1>
                  <p>
                    Your ideas, in motion.
                    <br className="mobile-break" /> Chat, code, and get things
                    done — all in one place.
                  </p>
                  <div className="suggestions">
                    <div className="suggestions-label">
                      <span>NOT SURE WHERE TO START?</span>
                      <span>
                        Try a little something <ArrowDown size={13} />
                      </span>
                    </div>
                    <div className="suggestion-grid">
                      {suggestions.map(
                        ({ icon: Icon, title, description, prompt, tone }) => (
                          <button
                            className="suggestion"
                            key={title}
                            type="button"
                            onClick={() =>
                              send(
                                prompt,
                                false,
                                title === "Make a plan" ? mode : "agent",
                              )
                            }
                            disabled={streaming}
                          >
                            <span className={`suggestion-icon ${tone}`}>
                              <Icon size={20} />
                            </span>
                            <span>
                              <strong>{title}</strong>
                              <small>{description}</small>
                            </span>
                            <ArrowUpRight
                              size={17}
                              className="suggestion-arrow"
                            />
                          </button>
                        ),
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="messages">
                  {messages.map((message) => (
                    <Message
                      key={message.id}
                      message={message}
                      onCopy={notify}
                      onRetry={retry}
                    />
                  ))}
                </div>
              )}
            </div>
            <div className="composer-area">
              <div className="composer-wrap">
                {scrollAway && hasMessages && (
                  <button
                    className="scroll-latest"
                    type="button"
                    onClick={() => {
                      setScrollAway(false);
                      messagesRef.current?.scrollTo({
                        top: messagesRef.current.scrollHeight,
                        behavior: "smooth",
                      });
                    }}
                  >
                    <ArrowDown size={15} /> Latest
                  </button>
                )}
                <form
                  className={`composer ${streaming ? "composer-streaming" : ""}`}
                  onSubmit={(event) => {
                    event.preventDefault();
                    send();
                  }}
                >
                  {attachments.length > 0 && (
                    <div className="attachments">
                      {attachments.map((attachment) => (
                        <span key={attachment.path}>
                          <Paperclip size={14} />
                          {attachment.name}
                          <button
                            type="button"
                            aria-label={`Remove ${attachment.name}`}
                            onClick={() =>
                              setAttachments((old) =>
                                old.filter(
                                  (item) => item.path !== attachment.path,
                                ),
                              )
                            }
                          >
                            <X size={13} />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  <textarea
                    ref={inputRef}
                    aria-label="Message Orbit"
                    placeholder={
                      mode === "chat"
                        ? "Ask anything. I’m here to chat…"
                        : "Ask anything, or tell Orbit what to do…"
                    }
                    value={input}
                    rows={1}
                    onChange={(event) => {
                      setInput(event.target.value);
                      event.target.style.height = "auto";
                      event.target.style.height = `${Math.min(event.target.scrollHeight, 140)}px`;
                    }}
                    onKeyDown={(event) => {
                      if (
                        event.key === "Enter" &&
                        !event.shiftKey &&
                        !event.nativeEvent.isComposing
                      ) {
                        event.preventDefault();
                        send();
                      }
                    }}
                  />
                  <div className="composer-bottom">
                    <div className="composer-tools">
                      <div className="plus-container" ref={plusRef}>
                        <IconButton
                          label="Add attachment or tools"
                          className={plusOpen ? "active" : ""}
                          onClick={() => setPlusOpen(!plusOpen)}
                        >
                          <Plus size={21} />
                        </IconButton>
                        {plusOpen && (
                          <div className="plus-menu">
                            <button
                              type="button"
                              onClick={() => fileRef.current?.click()}
                            >
                              <Paperclip size={17} />
                              <span>
                                Attach a text file<small>Up to 100 KB</small>
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setPanel("files");
                                setPlusOpen(false);
                                setFile(null);
                              }}
                            >
                              <FolderOpen size={17} />
                              <span>Browse workspace</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setConfigOpen(true);
                                setPlusOpen(false);
                              }}
                            >
                              <Settings2 size={17} />
                              <span>Connect a model</span>
                            </button>
                          </div>
                        )}
                      </div>
                      <span className="composer-divider" />
                      <button
                        type="button"
                        className="composer-mode"
                        onClick={() =>
                          changeMode(mode === "agent" ? "chat" : "agent")
                        }
                        title="Switch between Chat and Agent"
                      >
                        <WandSparkles size={16} />
                        <span>
                          {mode === "agent" ? "Agent mode" : "Chat mode"}
                        </span>
                        <ChevronDown size={13} />
                      </button>
                    </div>
                    <div className="composer-send">
                      <span className="enter-hint">
                        {streaming ? "Working…" : "Enter to send"}
                      </span>
                      {streaming ? (
                        <button
                          type="button"
                          className="send-button stop-button"
                          aria-label="Stop generating"
                          title="Stop generating"
                          onClick={stop}
                        >
                          <Square size={17} fill="currentColor" />
                        </button>
                      ) : (
                        <button
                          type="submit"
                          className="send-button"
                          aria-label="Send message"
                          title="Send message"
                          disabled={
                            (!input.trim() && !attachments.length) || uploading
                          }
                        >
                          {uploading ? (
                            <span className="upload-dot" />
                          ) : (
                            <ArrowUp size={22} />
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                </form>
                <div className="composer-footer">
                  <span>
                    <span className="tiny-dot" />{" "}
                    {config.mode === "live"
                      ? "AI model configured."
                      : "Local agent · Real tools, ready to work."}
                  </span>
                  <span>
                    Orbit can make mistakes.{" "}
                    <button type="button" onClick={() => setConfigOpen(true)}>
                      Learn more <ArrowUpRight size={11} />
                    </button>
                  </span>
                </div>
              </div>
            </div>
          </section>
          {panel && (
            <>
              <button
                className="drawer-backdrop"
                type="button"
                aria-label="Close panel"
                onClick={() => setPanel(null)}
              />
              <Drawer
                panel={panel}
                onClose={() => setPanel(null)}
                files={files}
                filesLoading={filesLoading}
                file={file}
                fileError={fileError}
                onFile={openFile}
                onBack={() => {
                  setFile(null);
                  setFileError("");
                }}
                onRefresh={refreshFiles}
                activity={activity}
              />
            </>
          )}
        </div>
      </main>
      <input
        ref={fileRef}
        type="file"
        multiple
        accept=".txt,.md,.markdown,.json,.js,.jsx,.ts,.tsx,.css,.html,.csv,.py,.yaml,.yml,.xml,.log,.svg,text/*"
        className="hidden-input"
        onChange={attach}
      />
      {configOpen && (
        <ConfigModal config={config} onClose={closeConfig} onCopy={notify} />
      )}
      {toast && (
        <div className="toast" role="status">
          <Check size={17} />
          <span>{toast}</span>
          <IconButton label="Dismiss notification" onClick={() => setToast("")}>
            <X size={16} />
          </IconButton>
        </div>
      )}
    </div>
  );
}

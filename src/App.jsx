import { useCallback, useEffect, useRef, useState } from "react";
import { isFolderTextRequest } from "../shared/folder-intent.js";
import {
  imageFeedbackRequest,
  imageFormat,
  imageIntent,
} from "../shared/image-intent.js";
import {
  browserImageAvailable,
  generateBrowserImage,
} from "./browser-image.js";
import { saveImage } from "./image-cache.js";
import { nextConversation, removeConversation } from "./chat-history.js";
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
  ImagePlus,
  ListChecks,
  Menu,
  MessageSquare,
  Moon,
  MoreHorizontal,
  PanelRight,
  Paperclip,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Square,
  Sun,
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
  downloadFolder,
  downloadText,
  folderChunks,
  folderEntries,
  folderId,
  readDirectoryFiles,
  readDirectoryHandle,
  readFolderFile,
  writeFolderFile,
} from "./folder.js";
import {
  ConfigModal,
  Drawer,
  IconButton,
  LogoMark,
  Message,
  RecentChatMenu,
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
  {
    id: "images",
    name: "Images",
    description: "Generate and download images directly in chat.",
    available: true,
  },
];

function progressLabel(progress, language) {
  if (language === "roman")
    return (
      {
        loading: progress.label?.includes("cached")
          ? "On-device model cache se load ho raha hai"
          : "On-device AI download ho raha hai (pehli baar lagbhag 400 MB)",
        encoding: "Aapka prompt is device par samjha ja raha hai",
        denoising: "Tasveer aapke device par ban rahi hai",
        decoding: "Tasveer tayyar ki ja rahi hai",
        complete: "Tasveer aapke device par tayyar hai",
      }[progress.phase] || progress.label
    );
  if (language === "urdu")
    return (
      {
        loading: progress.label?.includes("cached")
          ? "ڈیوائس کا ماڈل کیش سے لوڈ ہو رہا ہے"
          : "ڈیوائس پر AI ڈاؤن لوڈ ہو رہا ہے (پہلی بار تقریباً 400 MB)",
        encoding: "آپ کا پیغام اسی ڈیوائس پر سمجھا جا رہا ہے",
        denoising: "تصویر آپ کے ڈیوائس پر بن رہی ہے",
        decoding: "تصویر تیار کی جا رہی ہے",
        complete: "تصویر آپ کے ڈیوائس پر تیار ہے",
      }[progress.phase] || progress.label
    );
  return progress.label;
}

const suggestions = [
  {
    icon: FolderOpen,
    title: "Work with my files",
    description: "Read, organize, or create",
    prompt: "List files in my workspace",
    tone: "blue",
  },
  {
    icon: Code2,
    title: "Create something",
    description: "Turn an idea into a website",
    prompt: "Build a simple website",
    tone: "orange",
  },
  {
    icon: ListChecks,
    title: "Make a plan",
    description: "Break a big goal into steps",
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
    provider: "local",
    model: "gpt-4o-mini",
    freeChat: true,
    imageProvider: "auto",
    imageAvailable: true,
    imageBackendConfigured: false,
    imageFallback: true,
    tools: defaultTools,
    workspace: "workspace",
    workspacePersistent: true,
  });
  const [theme, setTheme] = useState(() =>
    readStorage("orbit.theme.v1", "light") === "dark" ? "dark" : "light",
  );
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
              message.status === "streaming" ||
              (message.status === "paused" && message.folderId)
                ? {
                    ...message,
                    status: "stopped",
                    content: message.content || "Stopped.",
                    plan: (message.plan || []).map((step) =>
                      ["running", "waiting", "pending"].includes(step.status)
                        ? { ...step, status: "skipped", detail: "Stopped." }
                        : step,
                    ),
                    approvals: (message.approvals || []).map((approval) =>
                      approval.decision
                        ? approval
                        : { ...approval, token: null, decision: "stopped" },
                    ),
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
    const current = readStorage("orbit.tools.v2", null);
    if (Array.isArray(current)) return current;
    const saved = readStorage("orbit.tools.v1", [
      "files",
      "terminal",
      "web",
      "github",
    ]);
    return Array.isArray(saved)
      ? [...new Set([...saved, "images"])]
      : ["files", "terminal", "web", "github", "images"];
  });
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [panel, setPanel] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [chatMenu, setChatMenu] = useState(null);
  const [configOpen, setConfigOpen] = useState(false);
  const [plusOpen, setPlusOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [files, setFiles] = useState([]);
  const [filesLoading, setFilesLoading] = useState(false);
  const [file, setFile] = useState(null);
  const [fileError, setFileError] = useState("");
  const [folder, setFolder] = useState(null);
  const [folderBusy, setFolderBusy] = useState(false);
  const [folderSyncing, setFolderSyncing] = useState(false);
  const [scrollAway, setScrollAway] = useState(false);
  const request = useRef(null);
  const configRequest = useRef(null);
  const folderRef = useRef(null);
  const syncQueue = useRef(Promise.resolve());
  const syncCount = useRef(0);
  const inputRef = useRef(null);
  const fileRef = useRef(null);
  const folderInputRef = useRef(null);
  const searchRef = useRef(null);
  const messagesRef = useRef(null);
  const plusRef = useRef(null);
  const toastTimer = useRef(null);
  const active = conversations.find((chat) => chat.id === activeId);
  const messages = active?.messages || [];
  const activity = messages.flatMap((message) => message.tools || []);
  const latestPlan =
    [...messages]
      .reverse()
      .find((message) => message.role === "assistant" && message.plan?.length)
      ?.plan || [];
  const artifacts = Array.from(
    new Map([
      ...activity
        .filter((tool) => tool.result && !tool.error)
        .flatMap((tool) => {
          const paths = [
            ...(["write_file", "edit_file"].includes(tool.name) &&
            tool.result.path
              ? [tool.result.path]
              : []),
            ...(tool.artifactPaths || []),
          ];
          return paths.map((path) => [path, { path, name: tool.name }]);
        }),
      ...messages.flatMap((message) =>
        (message.images || []).map((image) => [
          image.url,
          { path: image.url, name: "generate_image", image },
        ]),
      ),
    ]).values(),
  ).reverse();
  const modelLabel =
    config.provider === "anthropic"
      ? config.model
          .replace(/^claude-/, "Claude ")
          .replace(
            /\b(sonnet|opus|haiku|fable)\b/i,
            (name) => name[0].toUpperCase() + name.slice(1),
          )
          .replace(
            /-(\d+)-?(\d+)?$/,
            (_, major, minor) => ` ${major}${minor ? `.${minor}` : ""}`,
          )
      : config.mode === "live"
        ? config.model
        : mode === "chat" && config.freeChat
          ? "Free AI"
          : "Local agent";
  const pendingApproval = messages
    .findLast((message) => message.status === "paused")
    ?.approvals?.find((approval) => !approval.decision && approval.token);

  const notify = useCallback((message) => {
    setToast(message);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 3200);
  }, []);
  const closeConfig = useCallback(() => setConfigOpen(false), []);
  const closeChatMenu = useCallback(() => setChatMenu(null), []);

  useEffect(() => {
    configRequest.current = api("/api/config");
    configRequest.current
      .then((value) => {
        setConfig(value);
        setConfigError("");
      })
      .catch((error) => setConfigError(error.message));
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", theme === "dark" ? "#1d1b19" : "#f8f7f4");
    saveStorage("orbit.theme.v1", theme);
  }, [theme]);
  useEffect(() => {
    saveStorage("orbit.chats.v1", conversations);
  }, [conversations]);
  useEffect(() => {
    saveStorage("orbit.mode.v2", mode);
    setChatMenu(null);
  }, [mode]);
  useEffect(() => {
    setChatMenu(null);
  }, [query]);
  useEffect(() => {
    saveStorage("orbit.tools.v2", enabled);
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
    const id = folderRef.current?.id;
    setFilesLoading(true);
    try {
      const data = await api("/api/workspace", { folderId: id });
      if (folderRef.current?.id === id) {
        const entries = new Map(
          (data.entries || []).map((entry) => [entry.path, entry]),
        );
        if (id && folderRef.current.working)
          for (const entry of folderEntries(
            Array.from(folderRef.current.working, ([path, content]) => ({
              path,
              content,
            })),
          ))
            if (!entries.has(entry.path)) entries.set(entry.path, entry);
        setFiles(Array.from(entries.values()));
        setFileError("");
      }
    } catch (error) {
      if (folderRef.current?.id === id) {
        if (
          id &&
          folderRef.current.working &&
          /folder copy is no longer available/i.test(error.message)
        ) {
          setFiles(
            folderEntries(
              Array.from(folderRef.current.working, ([path, content]) => ({
                path,
                content,
              })),
            ),
          );
          setFileError("");
        } else setFileError(error.message);
      }
    } finally {
      if (folderRef.current?.id === id) setFilesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (["files", "work", "activity"].includes(panel)) refreshFiles();
  }, [panel, refreshFiles, folder?.id]);

  useEffect(() => {
    const cleanup = (event) => {
      if (event.persisted || !folderRef.current) return;
      const id = folderRef.current.id;
      fetch("/api/workspace/import", {
        method: "DELETE",
        headers: { "X-Orbit-Folder": id },
        keepalive: true,
      }).catch(() => {});
    };
    window.addEventListener("pagehide", cleanup);
    return () => window.removeEventListener("pagehide", cleanup);
  }, []);

  function updateFolder(id, update) {
    const current = folderRef.current;
    if (!current || current.id !== id) return;
    const next = { ...current, ...update };
    folderRef.current = next;
    setFolder(next);
  }

  function clearFolderCopy(id) {
    if (id)
      api("/api/workspace/import", { method: "DELETE", folderId: id }).catch(
        () => {},
      );
  }

  async function uploadFolderFiles(id, files) {
    const chunks = folderChunks(files);
    for (const [index, chunk] of chunks.entries())
      await api("/api/workspace/import", {
        method: "POST",
        folderId: id,
        body: JSON.stringify({ files: chunk, reset: index === 0 }),
      });
  }

  async function activateFolder(selected, handle = null) {
    const id = folderId();
    setFolderBusy(true);
    try {
      if (configRequest.current) await configRequest.current.catch(() => {});
      await uploadFolderFiles(id, selected.files);
      const previous = folderRef.current;
      const next = {
        id,
        name: selected.name,
        kind: handle ? "direct" : "import",
        handle,
        baseline: new Map(
          selected.files.map((item) => [item.path, item.content]),
        ),
        working: new Map(
          selected.files.map((item) => [item.path, item.content]),
        ),
        dirty: new Set(),
        conflicts: new Set(),
        error: "",
        skipped: selected.skipped,
        limited: selected.limited,
      };
      folderRef.current = next;
      setFolder(next);
      setAttachments([]);
      setFiles([]);
      setFile(null);
      setFileError("");
      setPanel("files");
      setSidebarOpen(false);
      if (previous) clearFolderCopy(previous.id);
      notify(
        `${selected.name} ${handle ? "opened" : "imported"}: ${selected.files.length} text file${selected.files.length === 1 ? "" : "s"}.`,
      );
    } catch (error) {
      clearFolderCopy(id);
      notify(error.message || "Could not open that folder.");
    } finally {
      setFolderBusy(false);
    }
  }

  function importFolderPicker() {
    if (streaming || pendingApproval || uploading || folderSyncing) return;
    setPlusOpen(false);
    folderInputRef.current?.click();
  }

  async function openFolder() {
    if (
      streaming ||
      pendingApproval ||
      uploading ||
      folderBusy ||
      folderSyncing
    )
      return;
    setPlusOpen(false);
    if (typeof window.showDirectoryPicker !== "function") {
      notify("This browser imports a copy. Download changes to save them.");
      importFolderPicker();
      return;
    }
    setFolderBusy(true);
    try {
      const handle = await window.showDirectoryPicker({ mode: "readwrite" });
      const selected = await readDirectoryHandle(handle);
      await activateFolder(selected, handle);
    } catch (error) {
      if (error.name === "AbortError") return;
      if (error.name === "NotAllowedError" || error.name === "SecurityError") {
        notify(
          "Direct access is unavailable here. Choose a folder to import a copy instead.",
        );
        importFolderPicker();
      } else notify(error.message || "Could not open that folder.");
    } finally {
      setFolderBusy(false);
    }
  }

  async function importSelectedFolder(event) {
    const selected = Array.from(event.target.files || []);
    event.target.value = "";
    if (!selected.length) return;
    setFolderBusy(true);
    try {
      await activateFolder(await readDirectoryFiles(selected));
    } catch (error) {
      notify(error.message || "Could not import that folder.");
    } finally {
      setFolderBusy(false);
    }
  }

  function closeFolder() {
    if (streaming || pendingApproval || folderBusy || folderSyncing) return;
    const current = folderRef.current;
    if (!current) return;
    clearFolderCopy(current.id);
    folderRef.current = null;
    setFolder(null);
    setFiles([]);
    setFile(null);
    setFileError("");
    setAttachments([]);
    notify("Folder disconnected. Your original files were not deleted.");
  }

  async function syncFolderPaths(
    paths,
    id,
    overwrite = false,
    contents = new Map(),
  ) {
    const selection = folderRef.current;
    if (!selection || selection.id !== id) return;
    let targets = paths;
    if (!targets) {
      const snapshot = new Map(selection.working);
      try {
        const remote = await api("/api/workspace/export", { folderId: id });
        if (remote.truncated)
          throw new Error(
            "The folder is too large to sync completely. Download files individually.",
          );
        for (const item of remote.files)
          if (!snapshot.has(item.path)) snapshot.set(item.path, item.content);
      } catch (error) {
        if (!/folder copy is no longer available/i.test(error.message))
          throw error;
      }
      for (const [path, content] of snapshot) contents.set(path, content);
      targets = Array.from(snapshot)
        .filter(
          ([path, content]) =>
            !selection.baseline.has(path) ||
            selection.baseline.get(path) !== content,
        )
        .map(([path]) => path);
    }
    const dirty = new Set(selection.dirty),
      conflicts = new Set(selection.conflicts);
    const baseline = new Map(selection.baseline),
      working = new Map(selection.working);
    let failure = "";
    for (const target of targets) {
      if (folderRef.current?.id !== id) return;
      try {
        const item = contents.has(target)
          ? { path: target, content: contents.get(target) }
          : await api(
              `/api/workspace/file?path=${encodeURIComponent(target)}`,
              { folderId: id },
            );
        working.set(target, item.content);
        dirty.add(target);
        if (selection.kind === "direct") {
          const onDisk = await readFolderFile(selection.handle, target);
          if (
            onDisk === null ||
            (typeof onDisk === "string" && onDisk.includes("\0"))
          )
            throw new Error(
              "This path contains a binary or oversized file and will not be overwritten.",
            );
          const initial = baseline.has(target)
            ? baseline.get(target)
            : undefined;
          if (onDisk !== item.content && onDisk !== initial && !overwrite) {
            conflicts.add(target);
            failure =
              "A file changed on disk. Review the conflict before overwriting it.";
            continue;
          }
          if (onDisk !== item.content)
            await writeFolderFile(selection.handle, target, item.content);
          baseline.set(target, item.content);
          dirty.delete(target);
          conflicts.delete(target);
        }
      } catch (error) {
        failure =
          error.name === "NotAllowedError"
            ? "Folder permission was denied. Use Retry sync to grant access again."
            : error.message || "Could not save a file to the selected folder.";
      }
    }
    updateFolder(id, { baseline, working, dirty, conflicts, error: failure });
    if (failure) notify(failure);
  }

  function queueFolderSync(paths, id, overwrite = false, contents = new Map()) {
    if (!id || folderRef.current?.id !== id) return;
    syncCount.current += 1;
    setFolderSyncing(true);
    syncQueue.current = syncQueue.current
      .catch(() => {})
      .then(() => syncFolderPaths(paths, id, overwrite, contents))
      .catch((error) => {
        if (folderRef.current?.id === id) {
          updateFolder(id, { error: error.message });
          notify(error.message);
        }
      })
      .finally(() => {
        syncCount.current -= 1;
        if (folderRef.current?.id === id)
          setFolderSyncing(syncCount.current > 0);
      });
  }

  async function retryFolderSync(overwrite = false) {
    const selection = folderRef.current;
    if (!selection || folderSyncing) return;
    if (selection.kind === "direct" && selection.handle?.requestPermission) {
      try {
        const permission = await selection.handle.requestPermission({
          mode: "readwrite",
        });
        if (permission !== "granted") {
          notify("Folder write permission was not granted.");
          return;
        }
      } catch (error) {
        notify(error.message || "Could not grant folder permission.");
        return;
      }
    }
    if (
      overwrite &&
      !window.confirm(
        "Overwrite the conflicting files in your selected folder with Orbit’s working copies?",
      )
    )
      return;
    const paths = Array.from(
      new Set([...selection.dirty, ...selection.conflicts]),
    );
    if (paths.length)
      queueFolderSync(paths, selection.id, overwrite, selection.working);
    else queueFolderSync(null, selection.id, overwrite);
  }

  async function downloadSelectedFolder() {
    const selection = folderRef.current;
    if (!selection || folderBusy) return;
    setFolderBusy(true);
    try {
      let result;
      try {
        result = await api("/api/workspace/export", { folderId: selection.id });
      } catch (error) {
        if (!/folder copy is no longer available/i.test(error.message))
          throw error;
      }
      if (result?.truncated)
        throw new Error(
          "The folder is too large to download in one archive. Download files individually.",
        );
      const merged = new Map(
        result?.files?.map((item) => [item.path, item.content]) || [],
      );
      for (const [name, content] of selection.working)
        merged.set(name, content);
      if (!merged.size)
        throw new Error("There are no text files to download yet.");
      downloadFolder(
        selection.name,
        Array.from(merged, ([path, content]) => ({ path, content })),
      );
      notify("Folder download started.");
    } catch (error) {
      notify(error.message || "Could not download this folder.");
    } finally {
      setFolderBusy(false);
    }
  }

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
          ["streaming", "paused"].includes(message.status)
            ? {
                ...message,
                status: "stopped",
                content: message.content || "Stopped.",
                tools: (message.tools || []).map((tool) =>
                  tool.result || tool.error
                    ? tool
                    : { ...tool, error: "Stopped." },
                ),
                plan: (message.plan || []).map((step) =>
                  ["running", "waiting", "pending"].includes(step.status)
                    ? { ...step, status: "skipped", detail: "Stopped." }
                    : step,
                ),
                approvals: (message.approvals || []).map((approval) =>
                  approval.decision
                    ? approval
                    : { ...approval, token: null, decision: "stopped" },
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
    closeChatMenu();
    setTimeout(() => inputRef.current?.focus(), 0);
  }

  function selectChat(id) {
    stop();
    closeChatMenu();
    const previousMode = conversations
      .find((chat) => chat.id === id)
      ?.messages.findLast((message) => message.mode)?.mode;
    if (previousMode) setMode(previousMode);
    setActiveId(id);
    setInput("");
    setAttachments([]);
    setPanel(null);
    setSidebarOpen(false);
    setScrollAway(false);
  }

  function deleteChat(id) {
    if (!conversations.some((chat) => chat.id === id)) return closeChatMenu();
    const next = nextConversation(filteredChats, id);
    if (activeId === id) {
      stop();
      setActiveId(null);
      setInput("");
      setAttachments([]);
      setPanel(null);
      setScrollAway(false);
      setPlusOpen(false);
    }
    setConversations((old) => removeConversation(old, id));
    closeChatMenu();
    notify("Chat deleted.");
    requestAnimationFrame(() => {
      const row = [...document.querySelectorAll(".recent-row")].find(
        (item) => item.dataset.chatId === next?.id,
      );
      (
        row?.querySelector(".recent-menu-trigger") ||
        document.querySelector(".new-chat")
      )?.focus();
    });
  }

  function changeMode(value) {
    if (streaming || pendingApproval) {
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
    if (!value || streaming || uploading || folderBusy) return;
    if (pendingApproval) {
      notify(
        "Approve or skip the current action before starting another task.",
      );
      return;
    }
    if (configRequest.current) await configRequest.current.catch(() => {});
    const current = active;
    const selectedFolder = folderRef.current;
    const missingFolder = !selectedFolder && isFolderTextRequest(value);
    if (missingFolder) setPanel("files");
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
      images: [],
      plan: [],
      approvals: [],
      folderId: selectedFolder?.id || null,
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
    if (
      requestedMode === "agent" &&
      !missingFolder &&
      (!panel || panel === "files") &&
      window.matchMedia("(min-width: 1100px)").matches
    )
      setPanel("work");
    const controller = new AbortController();
    request.current = controller;
    const intent = imageIntent([
      ...history.filter(
        (message) => message.role === "user" || message.content,
      ),
      ...(regenerate ? [] : [userMessage]),
    ]);
    const mayGenerate =
      enabled.includes("images") &&
      !imageFeedbackRequest(value) &&
      !config.imageBackendConfigured &&
      (intent ||
        /\b(?:images?|pictures?|pics?|photos?|illustrations?|artworks?|posters?|logos?|wallpapers?|animations?|gifs?|animate|tasveer|tasvir)\b|تصویر|تصاویر|فوٹو|اینیمیشن|انیمیشن/i.test(
          value,
        )) &&
      imageFormat(intent?.prompt || value) === "png";
    const browserImages = mayGenerate ? await browserImageAvailable() : false;
    if (controller.signal.aborted) return;
    const body = {
      mode: requestedMode,
      enabledTools: enabled,
      ...(browserImages ? { browserImages: true } : {}),
      ...(selectedFolder ? { folderId: selectedFolder.id } : {}),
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
    await streamResponse(
      chatId,
      assistantMessage,
      body,
      selectedFolder,
      requestedMode,
      controller,
    );
  }

  async function streamResponse(
    chatId,
    assistantMessage,
    body,
    selectedFolder,
    requestedMode,
    controller,
  ) {
    const assistantId = assistantMessage.id;
    let finished = false;
    let serverError = null;
    const browserJobs = new Map();
    const applyTool = (data) =>
      updateMessage(chatId, assistantId, (message) => ({
        ...message,
        tools: (message.tools || []).map((tool) =>
          tool.id === data.id ? { ...tool, ...data } : tool,
        ),
      }));
    const applyImage = (data) =>
      updateMessage(chatId, assistantId, (message) => ({
        ...message,
        images: [
          ...(message.images || []).filter((image) => image.id !== data.id),
          data,
        ],
      }));
    const applyText = (text) =>
      updateMessage(chatId, assistantId, (message) => ({
        ...message,
        content: message.content ? `${message.content}\n\n${text}` : text,
      }));
    const onEvent = (type, data) => {
      if (type === "plan")
        updateMessage(chatId, assistantId, (message) => ({
          ...message,
          plan: data.steps || [],
        }));
      if (type === "step")
        updateMessage(chatId, assistantId, (message) => ({
          ...message,
          plan: (message.plan || []).map((step) =>
            step.id === data.id
              ? {
                  ...step,
                  status: data.status,
                  ...(data.detail
                    ? { detail: data.detail }
                    : { detail: undefined }),
                }
              : step,
          ),
        }));
      if (type === "approval_request") {
        updateMessage(chatId, assistantId, (message) => ({
          ...message,
          status: "paused",
          approvals: [
            ...(message.approvals || []).filter(
              (approval) => approval.id !== data.id,
            ),
            data,
          ],
        }));
        finished = true;
      }
      if (type === "approval_result")
        updateMessage(chatId, assistantId, (message) => ({
          ...message,
          approvals: (message.approvals || []).map((approval) =>
            approval.id === data.id
              ? {
                  ...approval,
                  decision: data.decision,
                  token: null,
                  submitting: false,
                }
              : approval,
          ),
        }));
      if (type === "paused") finished = true;
      if (type === "token" && data.text)
        updateMessage(chatId, assistantMessage.id, (message) => ({
          ...message,
          content: message.content + data.text,
        }));
      if (type === "image_request" && data.id && data.imageId) {
        const job = { request: data, fallback: null, tool: null };
        job.promise = generateBrowserImage(data.modelPrompt || data.prompt, {
          width: data.width,
          height: data.height,
          subjectPrompt: data.subjectPrompt,
          signal: controller.signal,
          onProgress: (progress) => {
            if (!controller.signal.aborted)
              updateMessage(chatId, assistantId, (message) => ({
                ...message,
                imageProgress: {
                  ...progress,
                  label: progressLabel(progress, data.language),
                },
              }));
          },
        }).then(
          (blob) => ({ blob }),
          (error) => ({ error }),
        );
        browserJobs.set(data.id, job);
      }
      if (type === "image" && (data.url || data.kind === "unsupported")) {
        const job =
          browserJobs.get(data.toolId) ||
          [...browserJobs.values()].find(
            (item) => item.tool?.result?.id === data.id,
          );
        if (job) {
          job.fallback = data;
          return;
        }
        if (data.url) applyImage(data);
      }
      if (type === "tool_start")
        updateMessage(chatId, assistantMessage.id, (message) => ({
          ...message,
          tools: [
            ...(message.tools || []),
            { ...data, result: null, error: null },
          ],
        }));
      if (type === "tool_end") {
        const job = browserJobs.get(data.id);
        if (job) {
          job.tool = data;
          return;
        }
        const { changes, ...toolData } = data;
        updateMessage(chatId, assistantMessage.id, (message) => ({
          ...message,
          tools: (message.tools || []).map((tool) =>
            tool.id === data.id
              ? {
                  ...tool,
                  ...toolData,
                  ...(changes?.length
                    ? { artifactPaths: changes.map((item) => item.path) }
                    : {}),
                }
              : tool,
          ),
        }));
        if (selectedFolder && data.result && !data.error) {
          if (changes?.length) {
            const working = new Map(
              folderRef.current?.working || selectedFolder.working,
            );
            for (const item of changes) working.set(item.path, item.content);
            updateFolder(selectedFolder.id, { working });
            queueFolderSync(
              changes.map((item) => item.path),
              selectedFolder.id,
              false,
              new Map(changes.map((item) => [item.path, item.content])),
            );
          } else if (
            ["write_file", "edit_file"].includes(data.name) &&
            data.result.path
          )
            queueFolderSync([data.result.path], selectedFolder.id);
        }
      }
      if (type === "error") {
        if (browserJobs.size && /image|cancelled/i.test(data.message || "")) {
          serverError = data.message;
          finished = true;
          return;
        }
        updateMessage(chatId, assistantMessage.id, (message) => ({
          ...message,
          status: "error",
          content: message.content
            ? `${message.content}\n\n${data.message}`
            : data.message,
          approvals: (message.approvals || []).map((approval) =>
            !approval.decision && body.approval?.id === approval.id
              ? {
                  ...approval,
                  token: null,
                  decision: "stopped",
                  submitting: false,
                }
              : approval,
          ),
        }));
        finished = true;
      }
      if (type === "done") {
        if (!browserJobs.size)
          updateMessage(chatId, assistantMessage.id, (message) => ({
            ...message,
            status: "done",
          }));
        finished = true;
      }
    };
    async function settleBrowserImages() {
      if (!browserJobs.size) return;
      let failed = false;
      for (const job of browserJobs.values()) {
        const outcome = await job.promise;
        if (controller.signal.aborted) return;
        const request = job.request;
        if (outcome.blob instanceof Blob && outcome.blob.type === "image/png") {
          const filename = `${request.imageId}.png`;
          const image = {
            id: request.imageId,
            filename,
            url: `/api/images/${filename}`,
            downloadUrl: `/api/images/${filename}?download=1`,
            prompt: request.prompt,
            width: request.width,
            height: request.height,
            provider: "browser",
            kind: "ai",
            style: request.style || "realistic",
            format: "png",
            fallback: false,
            note: "Generated on your device with an AI model.",
          };
          await saveImage(image.id, outcome.blob);
          void fetch("/api/images", {
            method: "POST",
            headers: {
              "Content-Type": "image/png",
              "X-Orbit-Image-Id": image.id,
            },
            body: outcome.blob,
            signal: controller.signal,
          }).catch(() => {});
          applyTool({
            id: request.id,
            name: "generate_image",
            args: { prompt: request.prompt },
            result: image,
          });
          applyImage(image);
          applyText(request.successText || "Here’s your generated image.");
        } else if (job.fallback && job.tool?.result) {
          const fallback = {
            ...job.fallback,
            fallback: true,
            note:
              job.fallback.kind === "unsupported"
                ? job.fallback.note
                : `On-device AI was unavailable. ${job.fallback.note || "An offline illustration was generated instead."}`,
          };
          delete fallback.toolId;
          applyTool({
            ...job.tool,
            result: { ...job.tool.result, fallback: true, note: fallback.note },
          });
          if (fallback.url) applyImage(fallback);
          applyText(
            request.fallbackText ||
              "Here’s your offline illustration. No AI model was used for this image.",
          );
        } else {
          failed = true;
          const message =
            job.tool?.error ||
            serverError ||
            outcome.error?.message ||
            "On-device image generation failed.";
          applyTool({
            id: request.id,
            name: "generate_image",
            args: { prompt: request.prompt },
            error: message,
          });
          applyText(message);
        }
        if (request.stepId)
          updateMessage(chatId, assistantId, (message) => ({
            ...message,
            plan: (message.plan || []).map((step) =>
              step.id === request.stepId &&
              ["running", "pending"].includes(step.status)
                ? { ...step, status: failed ? "failed" : "completed" }
                : step,
            ),
          }));
      }
      if (!controller.signal.aborted)
        updateMessage(chatId, assistantId, (message) => ({
          ...message,
          status: failed ? "error" : "done",
          imageProgress: null,
        }));
    }
    try {
      try {
        await streamChat(body, { signal: controller.signal, onEvent });
      } catch (error) {
        if (
          !selectedFolder ||
          folderRef.current?.id !== selectedFolder.id ||
          controller.signal.aborted ||
          !/folder copy is no longer available/i.test(error.message)
        )
          throw error;
        const current = folderRef.current;
        await uploadFolderFiles(
          current.id,
          Array.from(current.working, ([path, content]) => ({ path, content })),
        );
        await streamChat(body, { signal: controller.signal, onEvent });
      }
      await settleBrowserImages();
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
          content: message.content
            ? `${message.content}\n\n${error.message}`
            : error.message,
          approvals: (message.approvals || []).map((approval) =>
            !approval.decision && body.approval?.id === approval.id
              ? {
                  ...approval,
                  token: null,
                  decision: "stopped",
                  submitting: false,
                }
              : approval,
          ),
        }));
    } finally {
      if (request.current === controller) {
        request.current = null;
        setStreaming(false);
      }
      if (panel === "files" || requestedMode === "agent") refreshFiles();
    }
  }

  async function respondApproval(message, approval, decision) {
    if (
      streaming ||
      uploading ||
      folderBusy ||
      !approval?.token ||
      approval.submitting
    )
      return;
    const selectedFolder = folderRef.current;
    if (message.folderId && selectedFolder?.id !== message.folderId) {
      notify("Reopen the same folder before responding to this approval.");
      return;
    }
    const chat = conversations.find((item) =>
      item.messages.some((entry) => entry.id === message.id),
    );
    if (!chat) return;
    const index = chat.messages.findIndex((entry) => entry.id === message.id);
    const history = chat.messages
      .slice(0, index)
      .filter(
        (entry) =>
          entry.role === "user" ||
          (entry.role === "assistant" &&
            entry.content &&
            entry.status !== "error"),
      )
      .map(({ role, content }) => ({ role, content }));
    if (!history.length || history.at(-1).role !== "user") {
      notify("Could not resume this task. Start it again.");
      return;
    }
    if (configRequest.current) await configRequest.current.catch(() => {});
    const browserImages =
      enabled.includes("images") &&
      !config.imageBackendConfigured &&
      /\b(?:images?|pictures?|pics?|photos?|illustrations?|artworks?|posters?|logos?|wallpapers?|animations?|gifs?|animate|tasveer|tasvir)\b|تصویر|تصاویر|فوٹو|اینیمیشن|انیمیشن/i.test(
        history.at(-1)?.content || "",
      ) &&
      imageFormat(history.at(-1)?.content || "") === "png"
        ? await browserImageAvailable()
        : false;
    const controller = new AbortController();
    request.current = controller;
    setStreaming(true);
    setScrollAway(false);
    updateMessage(chat.id, message.id, (entry) => ({
      ...entry,
      status: "streaming",
      approvals: (entry.approvals || []).map((item) =>
        item.id === approval.id ? { ...item, submitting: decision } : item,
      ),
    }));
    const body = {
      mode: message.mode || "agent",
      enabledTools: enabled,
      ...(browserImages ? { browserImages: true } : {}),
      messages: history,
      approval: { id: approval.id, token: approval.token, decision },
      ...(selectedFolder ? { folderId: selectedFolder.id } : {}),
    };
    await streamResponse(
      chat.id,
      message,
      body,
      selectedFolder,
      message.mode || "agent",
      controller,
    );
  }

  function retry() {
    const last = [...messages]
      .reverse()
      .find((message) => message.role === "user");
    if (last) send(last.content, true);
  }

  async function openFile(path) {
    const id = folderRef.current?.id;
    setFileError("");
    setFile(null);
    if (id && folderRef.current?.working?.has(path)) {
      setFile({ path, content: folderRef.current.working.get(path) });
      return;
    }
    try {
      const data = await api(
        `/api/workspace/file?path=${encodeURIComponent(path)}`,
        { folderId: id },
      );
      if (folderRef.current?.id === id) setFile(data);
    } catch (error) {
      if (folderRef.current?.id === id) {
        if (id && folderRef.current.working?.has(path))
          setFile({ path, content: folderRef.current.working.get(path) });
        else setFileError(error.message);
      }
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
          folderId: folderRef.current?.id,
          body: JSON.stringify({ path: item.name, content }),
        });
        const selection = folderRef.current;
        if (selection)
          updateFolder(selection.id, {
            working: new Map(selection.working).set(data.path, content),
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

  function openArtifact(path) {
    setPanel("files");
    if (path.startsWith("/api/images/")) {
      const image = artifacts.find((item) => item.path === path)?.image;
      if (image) {
        setFile({ path: image.filename, image });
        setFileError("");
        return;
      }
    }
    openFile(path);
  }

  const filteredChats = conversations.filter((chat) =>
    String(chat.title || "")
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  const hasMessages = messages.length > 0;
  const toastIsError =
    /could not|failed|error|not found|unavailable|denied|too large|cannot/i.test(
      toast,
    );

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
          <span>{mode === "agent" ? "New task" : "New chat"}</span>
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
            className={`nav-item ${mode === "chat" && !panel ? "nav-active" : ""}`}
            type="button"
            onClick={() => {
              changeMode("chat");
              setPanel(null);
              setSidebarOpen(false);
            }}
          >
            <MessageSquare size={19} />
            <span>Chat</span>
            {mode === "chat" && !panel && <span className="active-indicator" />}
          </button>
          <button
            className={`nav-item ${mode === "agent" && (!panel || panel === "work") ? "nav-active" : ""}`}
            type="button"
            onClick={() => {
              changeMode("agent");
              setPanel(null);
              setSidebarOpen(false);
            }}
          >
            <WandSparkles size={19} />
            <span>Cowork</span>
            {mode === "agent" && (!panel || panel === "work") && (
              <span className="active-indicator" />
            )}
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
            className="nav-item"
            type="button"
            onClick={openFolder}
            disabled={
              streaming ||
              Boolean(pendingApproval) ||
              uploading ||
              folderBusy ||
              folderSyncing
            }
          >
            <FolderOpen size={19} />
            <span>{folderBusy ? "Opening folder…" : "Open folder"}</span>
            <Plus size={15} />
          </button>
          <button
            className={`nav-item mobile-task-nav ${panel === "work" ? "nav-active" : ""}`}
            type="button"
            onClick={() => {
              setPanel("work");
              setSidebarOpen(false);
            }}
          >
            <PanelRight size={19} />
            <span>Task details</span>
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
          <div className="nav-label">
            {mode === "agent" ? "RECENT TASKS" : "RECENT CHATS"}
          </div>
          {filteredChats.length ? (
            <div className="recent-list">
              {filteredChats.map((chat) => (
                <div
                  className={`recent-row ${chatMenu?.id === chat.id ? "menu-open" : ""}`}
                  data-chat-id={chat.id}
                  key={chat.id}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    const anchor = event.currentTarget.querySelector(
                      ".recent-menu-trigger",
                    );
                    if (anchor) setChatMenu({ id: chat.id, anchor });
                  }}
                >
                  <button
                    className={`recent-item ${activeId === chat.id ? "selected" : ""}`}
                    type="button"
                    onClick={() => selectChat(chat.id)}
                    title={chat.title || "New chat"}
                  >
                    <MessageSquare size={16} />
                    <span>{chat.title || "New chat"}</span>
                  </button>
                  <button
                    className="recent-menu-trigger"
                    type="button"
                    aria-label={`Options for ${chat.title || "New chat"}`}
                    aria-haspopup="menu"
                    aria-expanded={chatMenu?.id === chat.id}
                    aria-controls={
                      chatMenu?.id === chat.id ? "recent-chat-menu" : undefined
                    }
                    title="Chat options"
                    onClick={(event) => {
                      const anchor = event.currentTarget;
                      setChatMenu((current) =>
                        current?.id === chat.id
                          ? null
                          : { id: chat.id, anchor },
                      );
                    }}
                  >
                    <MoreHorizontal size={17} />
                  </button>
                </div>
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
                  : config.freeChat
                    ? "Chat works without setup."
                    : "Workspace tools are ready."}
              </p>
            </div>
            <button type="button" onClick={() => setConfigOpen(true)}>
              {config.mode === "live" ? "Manage model" : "Model options"}{" "}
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
      {chatMenu && (
        <RecentChatMenu
          anchor={chatMenu.anchor}
          onClose={closeChatMenu}
          onDelete={() => deleteChat(chatMenu.id)}
        />
      )}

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
            <span
              className="breadcrumb-workspace"
              title={folder?.name || "Workspace"}
            >
              {folder?.name || "Workspace"}
            </span>
            <ChevronRight size={15} />
            <strong>
              {active?.title || (mode === "agent" ? "New task" : "New chat")}
            </strong>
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
              <WandSparkles size={16} /> Cowork
            </button>
          </div>
          <div className="top-actions">
            <IconButton
              label={
                panel === "work" ? "Close task details" : "Open task details"
              }
              className="task-details-toggle"
              onClick={() => setPanel(panel === "work" ? null : "work")}
            >
              <PanelRight size={19} />
            </IconButton>
            <IconButton
              label={
                theme === "dark"
                  ? "Switch to light theme"
                  : "Switch to dark theme"
              }
              className="theme-toggle"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            >
              {theme === "dark" ? <Sun size={19} /> : <Moon size={19} />}
            </IconButton>
            <button
              type="button"
              className={`status-pill top-status ${config.mode === "live" ? "live" : "local"}`}
              onClick={() => setConfigOpen(true)}
            >
              <i />
              {config.provider === "anthropic"
                ? "Claude"
                : config.mode === "live"
                  ? "AI model"
                  : mode === "chat" && config.freeChat
                    ? "Free AI"
                    : "Local agent"}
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
                    <LogoMark size={58} />
                  </div>
                  <h1>What can I help you with?</h1>
                  <p>
                    Ask a question, work with your files, or hand off a task.
                  </p>
                  <div className="suggestions">
                    <div className="suggestions-label">
                      <span>TRY SOMETHING</span>
                      <span>
                        A little help getting started <ArrowDown size={13} />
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
                            disabled={streaming || Boolean(pendingApproval)}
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
                      onApproval={respondApproval}
                      approvalDisabled={streaming || uploading || folderBusy}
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
                  {folder && (
                    <div
                      className="folder-chip"
                      title={
                        folder.kind === "direct"
                          ? "Agent edits save back to this folder."
                          : "Imported copy. Download changes to save them."
                      }
                    >
                      <FolderOpen size={14} />
                      <span>{folder.name}</span>
                      <small>
                        {folder.kind === "direct"
                          ? folderSyncing
                            ? "Syncing…"
                            : folder.conflicts.size
                              ? "Needs attention"
                              : "Direct access"
                          : "Imported copy"}
                      </small>
                      <button
                        type="button"
                        aria-label="Disconnect folder"
                        onClick={closeFolder}
                        disabled={
                          streaming ||
                          Boolean(pendingApproval) ||
                          folderBusy ||
                          folderSyncing
                        }
                      >
                        <X size={13} />
                      </button>
                    </div>
                  )}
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
                        ? "Write a message…"
                        : "What would you like to work on?"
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
                              onClick={() => {
                                setInput("Generate an image of ");
                                setPlusOpen(false);
                                setTimeout(() => inputRef.current?.focus(), 0);
                              }}
                            >
                              <ImagePlus size={17} />
                              <span>
                                Generate an image
                                <small>Describe what you want to see</small>
                              </span>
                            </button>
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
                              onClick={openFolder}
                              disabled={
                                streaming ||
                                Boolean(pendingApproval) ||
                                uploading ||
                                folderBusy ||
                                folderSyncing
                              }
                            >
                              <FolderOpen size={17} />
                              <span>
                                Open folder
                                <small>Choose a folder on your device</small>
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
                        title="Switch between Chat and Cowork"
                      >
                        <WandSparkles size={16} />
                        <span>{mode === "agent" ? "Cowork" : "Chat"}</span>
                        <ChevronDown size={13} />
                      </button>
                      {!folder && (
                        <button
                          type="button"
                          className="folder-add"
                          onClick={openFolder}
                          disabled={
                            streaming ||
                            Boolean(pendingApproval) ||
                            uploading ||
                            folderBusy ||
                            folderSyncing
                          }
                        >
                          <FolderOpen size={15} /> <span>Add folder</span>
                        </button>
                      )}
                    </div>
                    <div className="composer-send">
                      <button
                        type="button"
                        className="permission-pill"
                        onClick={() => setConfigOpen(true)}
                        title="Orbit asks before overwriting files or running unrestricted commands."
                      >
                        <ShieldCheck size={14} /> <span>Manual</span>
                      </button>
                      <button
                        type="button"
                        className="model-picker"
                        onClick={() => setConfigOpen(true)}
                        title="Choose or connect a model"
                      >
                        <span>{modelLabel}</span>
                        <ChevronDown size={13} />
                      </button>
                      <span className="enter-hint">
                        {pendingApproval
                          ? "Waiting for approval"
                          : streaming
                            ? "Working…"
                            : "Enter to send"}
                      </span>
                      {streaming || pendingApproval ? (
                        <button
                          type="button"
                          className="send-button stop-button"
                          aria-label={
                            pendingApproval ? "Stop task" : "Stop generating"
                          }
                          title={
                            pendingApproval ? "Stop task" : "Stop generating"
                          }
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
                      : mode === "chat" && config.freeChat
                        ? "Free AI · No setup needed."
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
                onDownloadFile={(item) => downloadText(item.path, item.content)}
                folder={folder}
                plan={latestPlan}
                artifacts={artifacts}
                tools={config.tools}
                enabledTools={enabled}
                onArtifact={openArtifact}
                folderBusy={folderBusy}
                folderSyncing={folderSyncing}
                folderLocked={
                  streaming || Boolean(pendingApproval) || uploading
                }
                onOpenFolder={openFolder}
                onImportFolder={importFolderPicker}
                onCloseFolder={closeFolder}
                onDownloadFolder={downloadSelectedFolder}
                onReadFolder={() => {
                  setPanel(null);
                  send(
                    "Read the text from all files in the selected folder",
                    false,
                    "agent",
                  );
                }}
                onRetryFolder={retryFolderSync}
                activity={activity}
              />
            </>
          )}
        </div>
      </main>
      <input
        ref={folderInputRef}
        type="file"
        multiple
        webkitdirectory=""
        directory=""
        className="hidden-input"
        onChange={importSelectedFolder}
        aria-label="Import folder copy"
      />
      <input
        ref={fileRef}
        type="file"
        multiple
        accept=".txt,.md,.markdown,.json,.js,.jsx,.ts,.tsx,.css,.html,.csv,.py,.yaml,.yml,.xml,.log,.svg,text/*"
        className="hidden-input"
        onChange={attach}
      />
      {configOpen && (
        <ConfigModal
          config={config}
          onClose={closeConfig}
          onCopy={notify}
          theme={theme}
          onTheme={setTheme}
        />
      )}
      {toast && (
        <div
          className={`toast ${toastIsError ? "toast-error" : ""}`}
          role="status"
        >
          {toastIsError ? <CircleHelp size={17} /> : <Check size={17} />}
          <span>{toast}</span>
          <IconButton label="Dismiss notification" onClick={() => setToast("")}>
            <X size={16} />
          </IconButton>
        </div>
      )}
    </div>
  );
}

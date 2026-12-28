# Orbit — Chat & Agent

An English-language, Claude/Cowork-inspired chat and agent workspace. It has a React interface, a Node/Express API, a local task agent, and optional Claude (Anthropic) or OpenAI-compatible model support. Chat and Cowork are separate modes: Chat talks; Cowork can actually read/write files, run safe commands, and call configured tools.

## Run locally

Requires Node.js 22.

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. The UI and API share a single port. `PORT` can override 3000. To build and serve production assets:

```bash
npm run build
npm start
```

## Local agent and optional AI model

No credentials are required for the local agent. It runs real file, terminal, and GitHub tools, supports multi-step English instructions, and can inspect a project or create a starter website or project plan. It shows an ordered plan and live step progress in chat and asks for approval before overwriting an existing file or running an unrestricted shell command. Chat answers source-backed Avengers topics offline and can look up public factual questions on Wikipedia when Web search is enabled; only the extracted topic, not the full prompt, is sent. General public Chat also falls back to Pollinations’ keyless AI service automatically; it is rate-limited and may be unavailable. It receives only public conversational text, not workspace requests, attachments, credentials, or obvious private details. Set `ORBIT_FREE_CHAT=false` to disable that service. A dedicated Claude or OpenAI-compatible model is optional. Orbit is independently built and is not affiliated with Anthropic.

```bash
cp .env.example .env
```

Edit `.env` locally, then restart Orbit:

```dotenv
ANTHROPIC_API_KEY=your_own_key
ANTHROPIC_MODEL=claude-sonnet-5-6
```

For an OpenAI-compatible provider, use `OPENAI_API_KEY` and `AI_MODEL=gpt-4o-mini` instead. You can also set `AI_API_KEY`, `AI_BASE_URL`, and `AI_MODEL` for another OpenAI-compatible provider. A custom `AI_BASE_URL` can work without a key for a local provider such as Ollama; point it at its OpenAI-compatible `/v1` endpoint and set `AI_MODEL` to an installed model. The default OpenAI-compatible URL is `https://api.openai.com/v1`; the default Anthropic URL is `https://api.anthropic.com/v1`. Set `AI_PROVIDER=anthropic` to explicitly select Claude, or `AI_PROVIDER=openai` to select an OpenAI-compatible provider. Credentials are read only on the server; never prefix secrets with `VITE_` or put them in the browser.

## Images

Ask in Chat or Cowork: `Generate an image of a blue cat in space`, `Mujhe aik billi ki tasveer banao`, `aik image ban jis main aik billi ho`, or `ایک بلی کی تصویر بناؤ`. For people, include the count and what they are doing, for example `Generate an image of two people holding hands` or `do log apas mein baat kar rahe hain`. Orbit preserves the people, counts and interactions in the prompt; AI models can still miss details and exact composition is not guaranteed. Realistic/photographic style is the default, not anime. Ask explicitly for `anime style` or `3D animation style` for a still PNG; say `Create an animation of a cat`, `Animate it`, or `Make a GIF` for moving output. Follow-ups such as `Make it blue` reuse the last image subject and style. Images and GIFs appear inline and can be opened or downloaded; the Images tool is enabled by default and can be switched off in Agent Tools. Orbit applies no image quota or content filter and does not require a key for its offline fallback. It cannot guarantee uncensored output: providers and model licenses can impose their own safety rules, and Orbit does not bypass them.

By default, a supported browser can run [NanoDiffuser](https://huggingface.co/utkucoban/NanoDiffuser) directly on its GPU through WebGPU (Chrome/Edge with hardware acceleration and `shader-f16` support). The model downloads about 400 MB only when you first request an image; subsequent requests can use the browser cache. It generates 512×512 AI images in one step, and Orbit can resize or crop to your requested dimensions. The model is English-oriented and has a 75-token text limit; Orbit translates common Roman Urdu and Urdu image terms locally, puts the subject before long style instructions, and prioritizes the beginning and end of unusually long descriptions so counts and interactions are less likely to be truncated. Model files come from Hugging Face, but the prompt is processed on your device and is not sent to Hugging Face; the generated PNG is cached in your browser and optionally saved to this Orbit workspace. The model retains its OpenRAIL++ license and use-based terms; Orbit does not add a content filter or promise that a third-party model is unrestricted.

If on-device AI is unsupported, Orbit can try Pollinations’ keyless classic image endpoint (one image per 45 seconds per IP, 768×768 maximum), then creates a clearly labeled, locally rendered procedural illustration if the public service is unavailable. If a supported browser’s on-device model fails, Orbit shows the offline illustration instead. The offline illustration is not a neural model or a photorealistic replacement. For people scenes, it can show a schematic for a clear count (up to 12), but exact appearance, clothing and interactions may differ. It does not generate an unrelated placeholder when the group count is ambiguous, the group is too large, or the requested nudity/appearance cannot be rendered offline; it explains that no image was generated instead. For moving GIFs, Orbit uses Pollinations’ authenticated Hotshot-XL model by default (native 512×512, paid-only); without a configured key or if that service fails, it can create a clearly labeled procedural offline GIF, not an AI animation. GIF output is capped at 1024 pixels per side. For a self-hosted alternative for still images, use ComfyUI or AUTOMATIC1111 below; hardware, hosting, model licenses and local laws still apply. Orbit does not claim a model or GPU is connected unless it is configured or the browser confirms support.

Optional server-side backends (not required for offline images):

```dotenv
# Automatic by default: on-device AI when supported, public AI, then offline illustration
# ORBIT_IMAGE_PROVIDER=auto

# Self-hosted ComfyUI; standard SD 1.5 / SDXL checkpoint workflow
# ORBIT_IMAGE_PROVIDER=comfyui
# ORBIT_IMAGE_BASE_URL=http://localhost:8188
# ORBIT_IMAGE_MODEL=sd_xl_base_1.0.safetensors

# AUTOMATIC1111 / Forge WebUI with --api
# ORBIT_IMAGE_PROVIDER=automatic1111
# ORBIT_IMAGE_BASE_URL=http://localhost:7860

# OpenAI-compatible image API (requires a key for OpenAI itself)
# ORBIT_IMAGE_PROVIDER=openai
# ORBIT_IMAGE_BASE_URL=https://api.openai.com/v1
# ORBIT_IMAGE_MODEL=gpt-image-1
# ORBIT_IMAGE_API_KEY=

# Pollinations' authenticated API (optional; the classic endpoint needs no key)
# Set the secret sk_ key; auto detects it and prefers it to browser/public AI.
# POLLINATIONS_API_KEY=
# POLLINATIONS_KEY=  # optional alias
# ORBIT_IMAGE_PROVIDER=pollinations  # optional when the key is present
# ORBIT_IMAGE_MODEL=black-forest-labs/flux.2-klein-4b  # optional still-image override
# ORBIT_IMAGE_ANIMATION_MODEL=hotshotco/hotshot-xl  # optional GIF override; paid-only by default

# Offline procedural illustrations only; no external image service
# ORBIT_IMAGE_PROVIDER=offline
```

For Pollinations, add `POLLINATIONS_API_KEY` to the Vercel project’s Production environment (or `.env` locally) and redeploy; never put it in a `VITE_` variable or share it in chat. Use a secret `sk_` key, not a publishable `pk_` app key. Orbit automatically detects the key and selects Pollinations even if `ORBIT_IMAGE_PROVIDER` is unset. Still images default to FLUX.2 Klein 4B with explicit photorealistic prompts; `ORBIT_IMAGE_MODEL` overrides that choice. Moving GIFs use a separate model so a still-image override does not accidentally break animation. Provider prices, balance and key permissions still apply. For a custom backend, use `ORBIT_IMAGE_API_KEY` if it needs authentication; unrelated OpenAI credentials are not forwarded to ComfyUI. The optional `ORBIT_IMAGE_TIMEOUT` is in milliseconds; `ORBIT_IMAGE_FALLBACK=false` disables the offline fallback when an explicitly configured AI backend fails. Generated files are stored outside selected-folder copies under `generated-images/`; on Vercel they are temporary and isolated per browser, and the UI also caches images in browser IndexedDB when available. Only the current image description (plus an earlier image prompt for a follow-up) is sent to a public image service, never the general chat history or workspace attachments.

## What works

- English interface, with Cowork selected by default; Chat remains available for conversation. Warm light and dark themes are available.
- Local task planning without credentials, plus up to 10 model/tool iterations when Claude or another AI model is configured. Multi-step prompts can use “and then”, semicolons, or numbered lines.
- Streaming chat UI with a visible task plan, step progress, live tool calls, results, and cancellation. The task details panel shows progress, generated artifacts, selected-folder context, and working files.
- Inline approvals for overwriting existing files and for unrestricted shell commands when explicitly enabled. Approving resumes the same task without rerunning completed steps; skipping stops it. Approval tokens are tied to the browser session and task and expire after two hours.
- File tools: list, read, create/overwrite, and edit exact text.
- Terminal: `ls`, `pwd`, `git status/diff/log/branch`, `rg`, `npm test`, `npm run build/lint/check`, and `node`/`python` version checks. Commands have a 15-second timeout and no shell operators by default.
- GitHub: public repository, issue, and pull request lookups. Optional `GITHUB_TOKEN` for higher limits/private access when permitted.
- Web search: optional Tavily integration. Set `TAVILY_API_KEY` to enable it; it is clearly marked unconfigured otherwise.
- Images: native Chat/Cowork generation, realistic-by-default stills, optional anime/3D styles, animated GIFs, inline previews, downloads, contextual follow-ups, and honest offline fallbacks without an Orbit quota.
- Text attachments up to 100 KB; they are saved to `uploads/` in the workspace.
- Open a local folder from the browser: supported browsers grant read/write access to the selected folder, and agent text edits sync back. Other browsers can import a copy; download edited files or a ZIP to save them.
- Local browser chat history, tool toggles, workspace file viewer, and activity panel.

Try in Cowork mode: `List files in my workspace`, `Inspect the project`, `Read README.md`, `Create a file called notes.txt with content "Hello from Orbit"`, `Create notes.txt and then read notes.txt`, `Build a simple website`, or `Look up https://github.com/facebook/react`.

## Publish to Vercel

The repository includes a Vite frontend and a single Vercel API function. The project builds with `npm run build`; `vercel.json` explicitly rewrites `/api` and all nested paths to `api/index.js`, so chat, attachments, and folder operations share the same Express handler. On Vercel, each browser gets an isolated temporary workspace under `/tmp`; files can reset when the function instance is recycled. Project scripts (`npm test`, `npm run build`, etc.) and unrestricted shell access are disabled in the public serverless deployment for safety. Use the local app for persistent files and full project checks.

## Workspace and safety

By default files live in `data/workspace/` (ignored by Git), and a starter `README.md` is created there. To point Orbit at another project, set an **absolute** path:

```dotenv
AGENT_WORKSPACE=/absolute/path/to/your/project
```

Paths are restricted to the configured workspace, including symlink traversal checks. Sensitive names such as `.git`, `.env`, and credential files are protected. The built-in command allowlist is not a security sandbox: for example, `npm test` executes scripts from the project, so only use trusted projects. For intentionally unrestricted shell commands, set `AGENT_ALLOW_SHELL=true`; do not enable it on an untrusted or public instance. This starter has no authentication, so run it locally or add authentication before exposing it publicly. Chat history is stored in the browser, not in a database. No Supabase or Vercel setup is required to run locally.

### User-selected folders

Use **Open folder** in the sidebar, composer, or Files panel. In browsers that support the File System Access API (such as desktop Chrome/Edge), the browser asks for explicit permission; Orbit can then save agent text edits back to that folder. If direct access is unavailable, use **Import a copy** and download individual files or the whole folder as a ZIP. Imported copies cannot modify the original folder. The selection lasts for the current page; reopen it after a reload, and disconnect it to clear the server copy. The published server copy is temporary and isolated per browser; if it expires, Orbit can restore it from the current page’s copy. Once connected, use **Read folder text** in Files or ask the agent to show the text from the selected folder; large previews are clearly marked as shortened.

Orbit only imports UTF-8 text files (up to 200 files, 200 KB each, 3 MB total); binaries, dependency/build folders, and protected names are skipped. The eligible file contents are sent to the Orbit server so its tools can work on them; if you configure an AI model, file contents may also be sent to that model when requested. Direct sync protects files changed outside Orbit: review conflicts and explicitly choose whether to overwrite them. The agent does not delete original files.

## Tests

```bash
npm test
npm run check
npm run build
```

## API

- `GET /api/health` — server health.
- `GET /api/config` — public provider/tool state; never returns secrets.
- `GET /api/images/:filename` — preview a generated PNG; append `?download=1` to download it. The filename is opaque and scoped to the browser workspace on Vercel.
- `POST /api/images` — save an on-device PNG to the Orbit workspace; send `Content-Type: image/png` and `X-Orbit-Image-Id` (a UUID). The PNG is limited to 8 MB and 64–4096 pixels per side; browser caching still works when the upload is unavailable.
- `GET /api/workspace` — workspace file listing.
- `GET /api/workspace/file?path=README.md` — read a workspace file.
- `POST /api/workspace/file` — save a text attachment (`{ "path": "name.txt", "content": "..." }`).
- `POST /api/workspace/import` — create or replace a selected-folder working copy. Send `X-Orbit-Folder` (a UUID) and `{ "files": [{ "path": "src/index.js", "content": "..." }], "reset": true }`; subsequent chunks can use `reset: false`.
- `GET /api/workspace/import` — check whether a selected-folder copy is available; `DELETE /api/workspace/import` clears it.
- `GET /api/workspace/export` — export the selected working copy as text files; requires `X-Orbit-Folder`.
- `POST /api/chat` — SSE response with `start`, `plan`, `step`, `token`, `tool_start`, `tool_end`, `image_request`, `image`, `approval_request`, `approval_result`, `paused`, `done`, and `error` events. Send `{ "mode": "agent", "enabledTools": ["files", "terminal"], "messages": [{ "role": "user", "content": "List files" }] }`. The optional `browserImages: true` flag offers on-device image generation when supported; `image_request` hands the prompt to the browser, which can render locally and fall back to the bundled offline illustration. The optional `X-Orbit-Folder` header (or `folderId` body field) scopes workspace tools to the selected copy. A paused request closes without `done`; to resume, send the same messages and scope plus `{ "approval": { "id": "…", "token": "…", "decision": "approve" } }` (or `deny`) with the same browser cookie.

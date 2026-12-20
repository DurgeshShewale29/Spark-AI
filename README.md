# Spark AI

**Spark AI** is a browser-based IDE for building software with AI agents.  
You prompt in chat; Spark plans, writes project files, opens them in Monaco, runs a terminal, and (for supported JS stacks) boots a live preview inside [WebContainers](https://webcontainers.io/).

It is built as a **Next.js** app with **Clerk** auth, **MongoDB** history, and a multi-agent generate pipeline.

For **what we use, for what, and why not the alternatives**, see the living decision log: [`Spark.md`](./Spark.md).

---

## Table of contents

1. [Highlights](#highlights)
2. [Who it is for](#who-it-is-for)
3. [Product flow](#product-flow)
4. [Agent modes](#agent-modes)
5. [Workspace layout](#workspace-layout)
6. [Stack support](#stack-support)
7. [Architecture](#architecture)
8. [Generate pipeline](#generate-pipeline)
9. [Preview / WebContainer](#preview--webcontainer)
10. [API surface](#api-surface)
11. [Getting started](#getting-started)
12. [Scripts and tests](#scripts-and-tests)
13. [Project structure](#project-structure)
14. [Safety and constraints](#safety-and-constraints)

---

## Highlights

- **Chat-to-app:** describe a product; agents emit file XML that Spark applies into the workspace.
- **IDE shell:** explorer + Monaco editor + preview + xterm terminal + right chat rail.
- **Modes:** Auto, Plan, Ask, Agent, Multitask, Debug / Fix.
- **Closed loop:** runtime errors can feed **Fix with AI**; pasted reviews drive **Debug**.
- **History:** save, pin, trash, share, and invite collaborators.
- **Admin:** Hive rules and admin tooling for operators.

---

## Who it is for

| Audience | Why Spark helps |
| --- | --- |
| Indie builders | Scaffold a SaaS landing page or dashboard in one session |
| Students | Learn full-stack file layout with an editable preview |
| Teams | Share a project link; iterate in the same browser IDE |

Spark stays a **browser IDE shell**. It does not replace a full desktop IDE or a remote cloud agent host.

---

## Product flow

End-to-end path from prompt to preview:

```mermaid
flowchart TD
  startNode["Home or chat prompt"] --> modeNode{"Pick agent mode"}
  modeNode -->|"Ask"| askNode["Read-only answer"]
  modeNode -->|"Plan"| planNode["Architecture plot"]
  planNode -->|"Accept and build"| buildNode["Build pipeline"]
  modeNode -->|"Agent Auto Multitask"| buildNode
  modeNode -->|"Debug or Fix"| patchNode["Surgical patches"]
  buildNode --> filesNode["Sanitize and write files"]
  patchNode --> filesNode
  filesNode --> editorNode["Explorer and Monaco"]
  filesNode --> mountNode["WebContainer mount"]
  mountNode --> installNode["npm install"]
  installNode --> devNode["npm run dev"]
  devNode --> previewNode["Preview iframe"]
  mountNode --> termNode["xterm terminal"]
  previewNode -->|"Runtime errors"| patchNode
```

### Step-by-step journey

1. **Sign in** with Clerk (or continue as guest where enabled).
2. **Compose a prompt** on the home screen — pick stack (Auto / preset / custom) and mode.
3. **Generate** — chat shows a step timeline (Thinking → Router → Planner → specialists).
4. **Workspace opens** when files exist: explorer, editor/preview, terminal, chat.
5. **Sandbox boots** for WebContainer stacks: install → dev server → preview URL.
6. **Iterate** with follow-ups, Continue after stop, Fix with AI, or Debug from a review.
7. **Share / export** via invite, public link, or GitHub export when configured.

### Stop / empty project behavior

If you stop a run **before any files** are written and close chat, Spark returns to the **home** screen instead of a blank “Workspace ready” pane.

---

## Agent modes

| Mode | Writes files? | Behavior |
| --- | --- | --- |
| **Auto** | Depends | Infers Ask vs Plan vs Agent from the prompt text |
| **Plan** | No | Emits an architecture plot; **Accept & build** runs the implement path |
| **Ask** | No | Explains the codebase / idea in Markdown only |
| **Agent** | Yes | Full create or update pipeline |
| **Multitask** | Yes | Backend specialist, then frontend (ordered for API contracts) |
| **Debug** | Yes | Surgical patches from structured/review findings |
| **Fix** | Yes | Patches from runtime / compile errors |

---

## Workspace layout

```text
+------------------+---------------------------+------------------+
| Explorer         | Editor  |  Preview        | Chat             |
| file tree        | Monaco  |  iframe         | timeline         |
|                  |---------+-----------------| Continue / Fix   |
|                  | Terminal (xterm)          | composer         |
+------------------+---------------------------+------------------+
```

**Chrome / menus**

- IDE menu bar: File → Help (new file, save, share, explorer, terminal, about, …)
- Toolbar: Editor / Preview, Share, Export, Review, Restart sandbox, panel toggles
- Chat: history, trash, settings, mode + stack chips, attachments, voice affordances

---

## Stack support

### WebContainer presets (in-browser preview)

| Preset | Typical boot |
| --- | --- |
| Next.js | `next dev --hostname 0.0.0.0` + Babel fallback |
| React (Vite) | Vite on `0.0.0.0:5173` |
| Vue (Vite) | Vite + Vue plugin |
| Angular | `ng serve` on `0.0.0.0` |
| Vanilla (Vite) | Vite static/TS app |

### Custom / Auto non-JS

Profiles for Python, Go, Rust, Java, PHP, etc. open in the **editor** with **run guidance** in the terminal panel. Spark does **not** fake them as Next.js inside WebContainer.

**Auto** detects stack from the prompt and from loaded files when they disagree with the dropdown.

---

## Architecture

```mermaid
flowchart TB
  subgraph browserLayer ["Browser"]
    pageNode["page.tsx IDE state chat Monaco xterm"]
    compsNode["components SparkIdeMenuBar run timeline"]
    pageNode --> compsNode
  end

  subgraph apiLayer ["Next.js API"]
    genNode["api generate multi-agent pipeline"]
    histNode["api history save load share invite"]
    rulesNode["api rules Hive rules"]
    adminNode["api admin operator tools"]
  end

  subgraph servicesLayer ["Services"]
    mongoNode["MongoDB ChatHistory GlobalRule"]
    clerkNode["Clerk auth"]
    pusherNode["Pusher live share"]
    aiNode["AI providers Gemini OpenAI"]
  end

  subgraph wcLayer ["WebContainer client"]
    mountNode["mount file tree"]
    installNode["npm install"]
    devNode["npm run dev"]
    previewNode["preview URL"]
    mountNode --> installNode --> devNode --> previewNode
  end

  pageNode -->|"fetch stream"| genNode
  pageNode --> histNode
  pageNode --> rulesNode
  pageNode --> adminNode
  genNode --> aiNode
  histNode --> mongoNode
  rulesNode --> mongoNode
  adminNode --> clerkNode
  histNode --> pusherNode
  pageNode --> mountNode
```

---

## Generate pipeline

Typical **Agent / create** path inside `src/lib/agents/pipeline.ts`:

1. **Thinking** preamble (intent, stack, risks, steps)
2. **Auto route** (if mode is Auto) → Ask / Plan / Agent
3. **Ask** short-circuit → Markdown only  
   **or Plan** → plot Markdown, stop  
   **or continue**
4. **Router** — conversation / frontend / backend / fullstack
5. **Planner** — architecture plot (stack, files, run commands)
6. **Specialists** — backend and/or frontend code as file XML  
   (updates may use the **tool orchestrator** for smaller edits)
7. **Reviewer** — checklist / quality pass when applicable
8. Client **parses** `<FILE_START>` / `<DELETE>`, **sanitizes**, applies to state + WC

**Fix / Debug** skip big rebuilds: findings or runtime errors drive minimal patches.

---

## Preview / WebContainer

1. Resolve **project profile** (preset / custom / files on disk).
2. If `webcontainer`, rebuild a safe `package.json` and mount the tree.
3. `npm install --no-audit --no-fund` (skipped when package.json unchanged).
4. `npm run dev` via `spawn` (does not depend on xterm being ready).
5. Listen for `server-ready` / `port` → set iframe `src`.
6. Status UI: Booting → Installing → Starting → Ready (or error + Restart).

**Reliability notes**

- Native SWC cannot load in WC → Spark injects `.babelrc` with `next/babel`.
- Dev servers bind **0.0.0.0** so the preview bridge can attach.
- Packages that need native addons (`mongodb`, `sharp`, …) are stripped for the sandbox.

---

## API surface

| Route | Purpose |
| --- | --- |
| `POST /api/generate` | Streaming agent run (modes, fix, debug, plot seed) |
| `POST /api/enhance` | Rewrite / expand the user prompt |
| `POST /api/copilot` | Lightweight inline assistance |
| `POST /api/history/save` | Persist owned session fields (incl. stackMode) |
| `GET /api/history/load` | Load user / shared history |
| `POST /api/history/share` | Sharing flags |
| `POST /api/history/invite` | Collaborator invite |
| `POST /api/rules` / `add` | List / propose Hive rules |
| `/api/admin/*` | Admin auth + operator chat |
| `/api/share/*` | Shared project check / typing presence |
| `POST /api/export/github` | Push export when token configured |

Rate limiting applies on generate-related routes.

---

## Getting started

```bash
git clone https://github.com/DurgeshShewale29/Spark-AI.git
cd Spark-AI
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Configure local secrets from **[`.env.example`](./.env.example)** → `.env.local` (Clerk, `MONGODB_URI`, AI keys, optional Pusher).  
For Atlas: whitelist your IP under **Network Access** or signed-in cloud history/admin will fail (Spark shows a cloud banner when Mongo is unreachable).  
Never commit `.env` — it is gitignored.

---

## Scripts and tests

| Command | Description |
| --- | --- |
| `npm run dev` | Next.js development server |
| `npm run build` | Production build |
| `npm start` | Serve production build |
| `npm test` | Vitest unit tests |
| `npm run test:e2e` | Playwright guest → starter → Ship/Preview |
| `npm run lint` | ESLint |
| `npm run bridge` | Local runtime bridge for non-JS preview |

Additional smoke scripts under `scripts/` (`smoke:phase1112`, `smoke:phase1316`, `smoke:phase1720`, `smoke:deep`, …).

### Local runtime bridge (non-JS preview)

WebContainer only runs JS stacks in the browser. For Python/Go/etc.:

1. Keep Spark IDE open on the generated project.
2. In a **separate terminal** at the **Spark repo root**, run `npm run bridge` (listens on `http://127.0.0.1:8765`).
3. In Preview → **Connect** — Spark syncs files into `.spark-bridge-work/` (gitignored).
4. In that folder, run the app’s own commands (shown in the panel).
5. Optional live iframe: restart with  
   `SPARK_BRIDGE_PREVIEW=http://127.0.0.1:8000 npm run bridge`  
   or paste the local URL in the panel.
6. The bridge only accepts browser requests from `localhost` origins. To use it from a deployed Spark, allow that origin:  
   `SPARK_BRIDGE_ORIGINS=https://your-spark.example.com npm run bridge`

Fallbacks without a bridge: **Download ZIP**, StackBlitz (needs `package.json`), or Codesandbox.

---

## Production deploy

### Hosting Spark itself (this Next.js app)

1. Set production env from [`.env.example`](./.env.example) (Clerk, `MONGODB_URI`, AI keys, optional Pusher).
2. `npm run build` then `npm start`, or deploy to **Vercel** with the same env vars.
3. Ensure Mongo Atlas network access allows your host; signed-in users see a cloud banner if Mongo is unreachable.

### Shipping a *user* app built inside Spark

1. Prefer **JS presets** (Next/React/Vite/…) for in-browser preview via WebContainer.
2. Open **Ship** in the IDE toolbar — advisory checklist (build script, env hygiene, secrets).
3. Fix fails/warns, then **Export** (GitHub) or **Download ZIP** / StackBlitz / Codesandbox (non-JS: also **bridge**).
4. Run the exported app’s own `build` / host docs — Spark does not claim one-click prod deploy for every stack.
5. Chat “prepare for production” injects the same checklist into the agent (without inventing a database).

---

## Project structure

```text
Spark-AI/
├── README.md
├── package.json
├── vitest.config.ts
├── next.config.ts          # COOP/COEP for WebContainer
├── scripts/                # smoke and deep tests
└── src/
    ├── app/
    │   ├── page.tsx        # main IDE
    │   ├── layout.tsx
    │   ├── globals.css
    │   ├── admin/          # admin UI
    │   └── api/            # generate, history, rules, share, …
    ├── components/
    │   ├── SparkIdeMenuBar.tsx
    │   └── sparkRunUi.tsx
    ├── lib/
    │   ├── agents/         # pipeline, router, planner, tools, …
    │   ├── projectProfile.ts
    │   ├── sanitizeFiles.ts
    │   ├── streamParser.ts
    │   ├── webcontainerFs.ts
    │   ├── rateLimit.ts
    │   ├── requireAdmin.ts
    │   └── clerkAppearance.ts
    └── models/             # ChatHistory, GlobalRule
```

---

## Safety and constraints

- **Browser sandbox:** WebContainer is JS/Node-centric; not every language runs in-preview.
- **Surgical edits:** Debug/Fix prefer small diffs over full regenerations.
- **History whitelist:** save API only accepts owned fields (no client-controlled collaborators overwrite).
- **Admin:** privileged chat routes require admin checks.
- **Branding:** product UI uses Spark naming; avoid third-party IDE brand names in user-facing copy.

### Bugbot (GitHub PR review)

[Cursor Bugbot](https://cursor.com/bugbot) reviews **this repository’s pull requests** (bugs, security, quality). It is **not** the in-app pipeline Reviewer or Debug/Fix UI.

1. Connect GitHub under [Integrations](https://cursor.com/dashboard/integrations), then open **Bugbot** in [Automations](https://cursor.com/dashboard/automations) and turn on `DurgeshShewale29/Spark-AI`.
2. Project-specific review rules are kept locally and are not committed; Bugbot uses its default review rules on this repo.
3. Manual trigger on a PR: comment `bugbot run` or `cursor review` (add `verbose=true` for rule/debug logs).

---

## License

Private project — [DurgeshShewale29/Spark-AI](https://github.com/DurgeshShewale29/Spark-AI).

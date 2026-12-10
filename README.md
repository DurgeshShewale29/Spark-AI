# Spark AI

Browser IDE for building full apps with **chat**, **Monaco editor**, **terminal**, and **WebContainer preview** — without leaving the tab.

---

## What it does

Spark turns a prompt into a runnable project:

1. You describe an app (or paste a review / error).
2. Agents plan and write files.
3. The sandbox installs deps and starts a preview.
4. You edit, iterate, Fix with AI, or Debug from findings.

Supports stack presets (**Next.js**, **React Vite**, **Vue**, **Angular**, **Vanilla**) plus **Auto** detect and **custom** stacks (Python/Go/etc. as code + run guidance).

---

## Product flow

```mermaid
flowchart TD
  A[Home prompt / chat] --> B{Agent mode}
  B -->|Ask| C[Read-only answer]
  B -->|Plan| D[Architecture plot]
  D -->|Accept and build| E[Build pipeline]
  B -->|Agent / Auto / Multitask| E
  B -->|Debug / Fix| F[Surgical patches]
  E --> G[Sanitize + write files]
  F --> G
  G --> H[WebContainer mount]
  H --> I[npm install + npm run dev]
  I --> J[Preview iframe]
  J -->|Runtime errors| F
  G --> K[Monaco editor + explorer]
  H --> L[xterm terminal]
```

### User journey

| Step | What you see | What happens |
| --- | --- | --- |
| 1. Sign in | Clerk auth | Session + cloud history |
| 2. Prompt | Home composer | Mode: Auto / Plan / Ask / Agent · stack picker |
| 3. Generate | Chat timeline + “Building…” | Router → Planner → specialists → file XML |
| 4. Workspace | Explorer \| Editor/Preview \| Chat | Files mount; terminal boots WC |
| 5. Preview | iframe | `server-ready` → live URL |
| 6. Iterate | Follow-ups, Fix with AI, Debug | Diffs applied; optional remount |
| 7. Share / Export | Share modal · GitHub export | Collaborators / public link |

### Agent modes

| Mode | Behavior |
| --- | --- |
| **Auto** | Routes to Ask, Plan, or Agent from the prompt |
| **Plan** | Architecture only — no files until Accept & build |
| **Ask** | Read-only Q&A over the project |
| **Agent** | Full build / update pipeline |
| **Multitask** | Backend then frontend specialists |
| **Debug / Fix** | Targeted patches from review text or runtime errors |

---

## Architecture

```
src/
  app/                 Next.js App Router (IDE page, APIs, admin)
  components/          SparkIdeMenuBar, run timeline UI
  lib/
    agents/            Router, planner, BE/FE, orchestrator, pipeline
    projectProfile.ts  Auto / preset / custom stack profiles
    sanitizeFiles.ts   Make LLM output bootable in WebContainer
    webcontainerFs.ts  Mount / snapshot / diff helpers
    rateLimit.ts       API rate limits
    requireAdmin.ts    Admin guards
  models/              Mongo ChatHistory, GlobalRule
scripts/               Smoke tests for generate + phases
```

**Runtime**

- **Host app:** Next.js + Clerk + MongoDB + Pusher  
- **Preview sandbox:** `@webcontainer/api` (Node/JS stacks)  
- **Editor / terminal:** Monaco + xterm  

**Non-JS stacks** stay in the editor with local run commands (no fake WC boot as Next.js).

---

## Getting started

```bash
git clone https://github.com/DurgeshShewale29/Spark-AI.git
cd Spark-AI
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Environment

Create a local `.env` (never commit it):

```env
# Clerk
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=
CLERK_SECRET_KEY=

# MongoDB
MONGODB_URI=

# AI providers (as used by your deployment)
GOOGLE_GENERATIVE_AI_API_KEY=
# OPENAI_API_KEY=

# Pusher (optional live share)
PUSHER_APP_ID=
PUSHER_KEY=
PUSHER_SECRET=
PUSHER_CLUSTER=
NEXT_PUBLIC_PUSHER_KEY=
NEXT_PUBLIC_PUSHER_CLUSTER=
```

WebContainer needs COOP/COEP headers (already set in `next.config`).

---

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Local Next.js |
| `npm run build` | Production build |
| `npm start` | Serve production build |
| `npm test` | Vitest unit tests |
| `npm run lint` | ESLint |

Smoke helpers live under `scripts/` (`smoke-phase12.mjs`, `smoke-phase34.mjs`, `smoke-generate.mjs`).

---

## Key API routes

| Route | Role |
| --- | --- |
| `POST /api/generate` | Main agent stream (create / fix / debug / modes) |
| `POST /api/enhance` | Prompt enhancement |
| `POST /api/copilot` | Inline copilot |
| `/api/history/*` | Load / save / share / invite |
| `/api/rules/*` | Hive / global rules |
| `/api/admin/*` | Admin chat + auth |

---

## Preview notes (WebContainer)

- Next.js boots with Babel (`.babelrc`) because native SWC is blocked in WC.
- Dev server binds `0.0.0.0` so `server-ready` can fire.
- Native-only packages (`mongodb`, `sharp`, …) are stripped for the sandbox.

---

## License

Private project — [DurgeshShewale29/Spark-AI](https://github.com/DurgeshShewale29/Spark-AI).

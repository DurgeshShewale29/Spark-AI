# Spark AI — project decision log

Living document: **what we use, for what, and why not the alternatives.**  
Update this file whenever a phase ships or a major stack choice changes.  
Roadmap checklists live in `plan.md` (local); this file is the **why** companion for the whole product.

**Last updated:** 2026-12-20 (Phases **1–20** — remote-runtime spike recommends bridge, not fleet)

---

## 1. What Spark is

Spark is a **browser IDE shell** (chat + explorer + Monaco + terminal + preview) that turns prompts into project files via a multi-agent pipeline.

| Is | Is not |
|----|--------|
| In-browser agent IDE | Desktop IDE replacement |
| Closed-loop fix/debug on a file map | External cloud Agent SDK / MCP host |
| WebContainer preview for JS stacks | Hosted multi-lang fleet (local bridge + ZIP/CSB/StackBlitz cover non-JS) |

**Naming rule:** never put third-party IDE brand names in Spark UI, prompts, or user-facing docs — describe behavior in Spark’s own words.

---

## 2. Core stack — what / why / why not

| Piece | We use | For | Why this | Why not others |
|-------|--------|-----|----------|----------------|
| App framework | **Next.js 16** (App Router) | Host UI + API routes | One deployable app; RSC/route handlers; Vercel-friendly | Separate SPA + API server (more ops); Remix (team already on Next) |
| UI | **React 19** + Tailwind | IDE chrome | Fast iteration; existing components | Heavy design systems early |
| Auth | **Clerk** | Sign-in, sessions, admin gates | Drop-in Next integration | Custom auth (time sink); Auth0 (heavier for this stage) |
| History DB | **MongoDB + Mongoose** | Chats, rules, projects | Flexible docs for chat/history | Postgres (fine later; not required yet) |
| Editor | **Monaco** (`@monaco-editor/react`) | Code editing | IDE-familiar; path-based files | CodeMirror (also fine; Monaco already wired) |
| Terminal | **xterm.js** + fit addon | Shell / boot logs | Standard WC pairing | Custom log pane only (weaker UX) |
| Preview (JS) | **WebContainers** | `npm install` + `npm run dev` in-browser | Real Node without a server VM | Iframe-only mocks (not a real runtime); always-on remote VM (cost) |
| Realtime collab | **Pusher** | Share / typing signals | Simple pub/sub | Socket.io self-host (ops) |
| LLM (primary) | **Gemini** (`AIza…`) via `@google/generative-ai` | Generate / plan / tools | Strong multimodal path; model fallbacks in `aiClient` | Single locked vendor |
| LLM (fallback) | **Groq** (`gsk_…`) OpenAI-compatible | When Gemini unavailable / user key | Fast text; same wrapper | Embedding-quality RAG (we don’t use Groq for embeds) |
| Tests | **Vitest** | Unit/agent tests | Fast, ESM-friendly | Jest (heavier for this layout) |
| Deploy | **Vercel** | Production | Matches Next; GitHub status checks | Self-host only (optional later) |

---

## 3. Agent architecture

### Pipeline (high level)

```
Prompt + mode → Router → Planner (plot)
  → (optional) Backend / Frontend / Stack implementer
  → Reviewer
  → FILE_START XML → sanitize → workspace
  → WebContainer (JS) OR code + run guidance (non-JS)
```

**Update / Fix / Debug** often use the **tool orchestrator** (`list_files` / `read_file` / `search_code` / `apply_patch` / `get_runtime_errors` / `finish`) instead of a full rebuild.

| Piece | Path | Role |
|-------|------|------|
| Generate API | `src/app/api/generate/route.ts` | Auth keys, Hive inject, RAG context, stream pipeline |
| Pipeline | `src/lib/agents/pipeline.ts` | Modes, orchestrator, specialists, AbortSignal |
| Tools | `src/lib/agents/tools.ts` | In-memory file-map tools |
| Orchestrator | `src/lib/agents/orchestrator.ts` | Multi-step JSON tool loop + verify |
| Restraint | `src/lib/agents/restraint.ts` | Strip unsolicited `db.ts` / API routes |
| Code RAG | `src/lib/codebaseRag.ts` | Chunk → local embed → top-k |
| Terminal errors | `src/lib/terminalErrors.ts` | Compile tails → `.spark_error.log` |
| Sanitize | `src/lib/sanitizeFiles.ts` | WC boot configs + runtime error bridge |
| Profiles | `src/lib/projectProfile.ts` | Stack / previewKind / Auto detect |

### Modes

| Mode | Writes files? | Used for | Why not only one mode |
|------|---------------|----------|------------------------|
| **Auto** | Depends | Infer Ask vs Plan vs Agent | One button for newcomers |
| **Ask** | No | Explain codebase / ideas | Avoid accidental file writes |
| **Plan** | No | Architecture plot → Accept & build | Separate design from implement |
| **Agent** | Yes | Create / update | Default builder |
| **Multitask** | Yes | Parallel BE+FE when both needed | Faster fullstack; still restraint-gated |
| **Debug / Fix** | Yes | Surgical patches from review / runtime errors | Don’t regenerate the whole app |

---

## 4. Major decisions (cross-cutting)

### 4.1 Preview runtime — WebContainer

| | |
|--|--|
| **Used for** | Live Next/Vite/etc. preview in the browser |
| **Why** | No server to provision; real `npm` + Node |
| **Why not only iframe HTML** | Can’t run a real Next/Vite app |
| **Why not remote VM for everything** | Cost/latency/abuse; Phase **15/19** bridge; Phase **20** spike keeps fleet out of scope |

### 4.2 File protocol — `<FILE_START>` XML

| | |
|--|--|
| **Used for** | Streaming file writes from models into the workspace |
| **Why** | Works with stream parsers; WC remount/diff friendly |
| **Why not pure tool-only patches always** | Create mode still needs bulk emit; tools win on surgical update/fix |

### 4.3 Hive Mind — filter rules, not vectors

| | |
|--|--|
| **Used for** | Global / project directives + optional auto-learned tips |
| **How** | Cap + keyword relevance; **suggestion** vs **strict**; user Accept before save |
| **Why not embeddings for rules** | Rules are short; empty `embedding: []` was theater (Phase 7) |
| **Why not silent auto-learn** | Poisoned every generate; now confirm banner |

### 4.4 Code RAG — local embed (Phase 8), not Hive

| | |
|--|--|
| **Used for** | **Project source files** → relevant snippets for Ask/Agent/Fix/Debug |
| **Chunking** | Fixed **80-line** windows, **12-line** overlap; skip `node_modules` / binaries |
| **Embed** | Local hashed bag-of-tokens → **256-dim** vector + cosine (`method: local-embed`) |
| **Why local** | Free, instant, works with Groq-only keys; enough for IDE-sized trees |
| **Why not remote Gemini/OpenAI embed (yet)** | Extra latency/cost; optional later when trees are huge |
| **Why not Atlas vector DB (yet)** | Overkill; in-memory per request is honest and simple |
| **Fallback** | `search_code` + `read_file` / `list_files` (Phase 4 tools) |

### 4.5 Restraint (Phase 7)

| | |
|--|--|
| **Used for** | Stop inventing DB/API on “landing page” prompts |
| **How** | `needsDatabase` / `needsApi` (default false); Backend skipped; strip unsolicited XML |
| **Deps** | Missing package → **Install** click (not zero-click) |

---

## 5. Phases — status & decisions

### Done

| Phase | Status | What shipped | Key “why not” |
|-------|--------|--------------|---------------|
| **1** Verify / Fix | Done | Runtime + terminal compile tails → Fix with AI; surgical patches; one-shot auto-fix | Don’t force full rebuild prompts |
| **2** Debug | Done | Review/findings → allow-listed patches + checklist | Don’t regenerate whole app |
| **3** Modes | Done | Plan / Ask / Agent / Multitask / Debug / Auto in composer | Single generate path was too blunt |
| **4** Tools + orchestrator | Done | Tool loop on file map; verify rounds | Dumping entire tree every turn doesn’t scale |
| **5** UX + cancel | Done | Stop aborts provider work; thinking/timeline UX | Fake cancel that leaves servers burning |
| **6A/6B** Stack + thinking | Done | Profiles, stack implementer, live thinking, static HTML preview | Pretending Python boots in WC |
| **6C** Remote run | Done (Phase 15) | Local bridge + ZIP/StackBlitz/CSB fallbacks | Always-on hosted multi-lang VMs (cost) |
| **7** Restraint + Hive hygiene | Done | needsApi/DB, confirm rules/deps, suggestion vs strict | Forced fullstack + silent Hive |
| **8** Codebase RAG | Done | Chunk → local-embed → top-k; `[Agent: RAG]` | Fake Hive vectors; dumping all files |
| **9** Reliability / cost / speed | Done | Plot LRU cache; skip tiny Reviewer; lite vs agent models; stream cancel abort | Always paying full Reviewer + same model for Ask |
| **10** Cloud hardiness | Done | Mongo health API + banner; revision conflicts; editor saves; Pusher singleton | Silent cloud failures; editors couldn’t persist |
| **11** Tests & CI gates | Done | Router/planner normalizers + vitest; streamParser edges; CI workflow; smoke scripts | Manual-only regression catching |
| **12** IDE UX depth | Done | Diff-before-apply; editor tabs; Go to File; preview devices; Problems→Fix; FileExplorer extract | Blind apply; monolith explorer |
| **13** Templates / memory / checkpoints | Done | Static starters (no DB); named checkpoints; `prefs` ≠ Hive | Prompt chips only; rewind-only restores |
| **14** Security & abuse | Done | Rate limits + auth; secret scan share/export; Hive sanitize; redactSecrets | Open generate/export; raw key echo |
| **15** Remote runtimes (+6C) | Done | `spark-bridge` + NonWcPreviewPanel; ZIP / StackBlitz / Codesandbox | Guidance-only non-JS preview |
| **16** Vision & media | Done | Gemini design extraction; Groq degrade notice; preferVisionKey | Partial image attach only |
| **17** Production JS polish | Done | Ship checklist + generate nudge + README + E2E | Fake “production ready” without checks |
| **18** Domain starters | Done | SaaS marketing + storefront shells; shared `viteReactBase` | Forced auth/DB/payments in starters |
| **19** Non-JS bridge UX | Done | First-run steps, status/sync feedback, `npm run bridge` docs | Opaque connect errors; node-script-only copy |
| **20** Remote runtime spike | Done (notes) | `docs/spikes/remote-runtime.md` — keep bridge; no hosted fleet | Always-on multi-lang VM fleet (cost/ops/abuse) |

### 4.6 Phase 9 — cost / cancel

| | |
|--|--|
| **Plot cache** | In-memory LRU by prompt+stack hash — reuse plan without another LLM call |
| **Reviewer skip** | Tiny frontend-only XML skips Reviewer |
| **Model tiers** | `ask-lite` / `agent-json` → Gemini lite list; `agent-main` → stronger list |
| **Cancel** | Owned `AbortController` on generate stream; parallel Multitask wait aborts on Stop |

### 4.7 Phase 10 — cloud

| | |
|--|--|
| **Health** | `GET /api/health/mongo` + amber banner when signed-in cloud is down |
| **Conflict-safe save** | `revision` field; HTTP 409 when stale; local backup key per chat |
| **Editors** | Collaborator `editor` role can save without stealing ownership |
| **Pusher** | Singleton client + connection state + presence auth (`presence-project-*`) |

### 4.8 Phase 11 — tests / CI

| | |
|--|--|
| **Normalizers** | `normalizeRouterResult` / `normalizePlannerPlot` unit-tested without LLM |
| **Stream parser** | Truncated `FILE_START`, incomplete markers covered |
| **CI** | `.github/workflows/ci.yml` — lint + `test:ci` + smokes + build + Playwright E2E |
| **Smoke** | `smoke:phase1112` / `smoke:phase1316` / `smoke:deep` |
| **E2E** | `npm run test:e2e` — guest → Landing starter → file tree (`e2e/guest-starter.spec.ts`) |

### 4.9 Phase 12 — IDE UX

| | |
|--|--|
| **Patch review** | Update/Fix/Debug → diff modal before workspace apply |
| **Tabs + Go to File** | Multi-tab editor; Ctrl+P fuzzy picker |
| **Preview devices** | Full / tablet / mobile width presets |
| **Problems → Fix** | Fix with AI from the Problems panel |
| **Extract** | `FileExplorer`, `PatchReviewModal`, `GoToFileModal`, `patchReview.ts` |

### 4.9b Phase 13 — starters / memory / checkpoints

| | |
|--|--|
| **Starters** | `src/lib/starters` — landing / dashboard / CRUD / saas / storefront; instant apply, no LLM, no `/lib/db.ts` |
| **Checkpoints** | Named `files` snapshots on `ChatHistory`; restore keeps messages (Rewind still truncates) |
| **Prefs** | `noDbUnlessAsked`, design tokens, notes — injected as PROJECT MEMORY in generate; never Hive |

### 4.10 Code review layers (not duplicates)

| Layer | Role | Not the same as |
|-------|------|-----------------|
| **Bugbot** (Cursor → GitHub PRs) | Reviews *Spark repo* diffs; rules in `.cursor/BUGBOT.md` | In-app Debug / pipeline Reviewer |
| **Pipeline Reviewer** | Dedupes agent file XML for *user apps* | Bugbot / IDE PatchReviewModal |
| **Debug / Fix + Problems** | Surgical patches from findings / runtime errors | GitHub PR review |
| **PatchReviewModal** | Diff-before-apply in the IDE workspace | Bugbot comments |

Enable Bugbot for this repo: connect GitHub in [Integrations](https://cursor.com/dashboard/integrations), then turn the repo on under [Automations → Bugbot](https://cursor.com/dashboard/automations). Manual trigger on a PR: comment `bugbot run` or `cursor review`.

### Upcoming (priority queue)

| Priority | Phase | Intent |
|----------|-------|--------|
| ✓ | **17** Production JS polish | Ship checklist UI + generate nudge + E2E + README |
| ✓ | **18** Domain starters | SaaS marketing + storefront shells (local state only) |
| ✓ | **19** Non-JS bridge UX | First-run bridge steps + sync feedback + README |
| ✓ | **20** Remote runtime spike | Research only — **no fleet**; promote criteria in spike doc |

---

## 6. Important file map

```
src/app/page.tsx              IDE shell (chat, WC boot, Fix/Hive/dep UI)
src/components/ide/           FileExplorer, PatchReviewModal, GoToFileModal
src/lib/patchReview.ts        Diff-before-apply patch set helpers
src/lib/starters/             Instant templates (landing/dashboard/CRUD/saas/storefront; no forced DB)
src/lib/projectMemory.ts      Phase 13 prefs + checkpoint helpers
src/lib/secretScan.ts         Phase 14 share/export secret gate
src/lib/sanitizeHiveRule.ts   Phase 14 Hive rule sanitize
src/lib/redactSecrets.ts      Phase 14 error redaction
src/lib/runtimeBridge.ts      Phase 15 local runtime bridge client
scripts/spark-bridge.mjs      Phase 15 local bridge server (`npm run bridge`)
src/lib/agents/vision.ts      Phase 16 screenshot → design brief
src/app/api/generate/         Main agent entry
src/app/api/rules/            Hive CRUD
src/app/admin/                Hive admin UI
src/lib/agents/               Pipeline, tools, orchestrator, specialists
.github/workflows/ci.yml      Lint + vitest + build
.cursor/BUGBOT.md             Bugbot PR-review rules (not editor *.mdc rules)
.cursor/rules/*.mdc           Cursor Project Rules (domain guidance for editing Spark)
src/lib/codebaseRag.ts        Phase 8 RAG
src/lib/terminalErrors.ts     Phase 1 compile capture
src/lib/projectProfile.ts     Stack profiles
src/models/                   Mongo schemas (ChatHistory, GlobalRule, …)
scripts/smoke-*.mjs           Manual smokes (restraint, RAG, phase1316, …)
e2e/                          Playwright guest → starter E2E
playwright.config.ts          E2E config (system Edge/Chrome locally; Chromium in CI)
plan.md                       Phase checklists (gitignored locally)
Spark.md                      This decision log (keep in git)
```

---

## 7. How to update this file

When you finish a phase or change a stack choice:

1. Update **Last updated** + phase table in §5.
2. Add/adjust a **what / why / why not** row in §2 or §4.
3. Keep `plan.md` exit criteria in sync (Done vs deferred).
4. Prefer short decision tables over long prose.
5. Never document fake capabilities (e.g. “neural Hive vectors” without a real index).

### Template for a new decision

```markdown
### N.x Title
| | |
|--|--|
| **Used for** | … |
| **We use** | … |
| **Why** | … |
| **Why not** | … |
```

---

## 8. Related docs

| Doc | Role |
|-----|------|
| `README.md` | User/dev onboarding, flow diagrams |
| `plan.md` | Phase exit criteria (local planning) |
| `docs/spikes/remote-runtime.md` | Phase 20 — hosted fleet vs bridge (research) |
| `SECURITY.md` | Security policy |
| `Spark.md` | **This file** — architecture & decision log |

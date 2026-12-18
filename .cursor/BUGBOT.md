# Bugbot rules — Spark AI

Bugbot reviews **GitHub pull requests** for this repository. It is **not** the in-app pipeline Reviewer agent, Debug/Fix UI, or PatchReviewModal.

## Product boundaries (do not confuse)

| System | Where | Job |
|--------|--------|-----|
| **Bugbot (this)** | GitHub PR comments | Catch bugs/security/quality in *Spark’s own codebase* |
| **Pipeline Reviewer** (`src/lib/agents/reviewer.ts`) | Generate stream | Compile/dedupe agent `FILE_START` XML for *user projects* |
| **Debug / Fix** | Spark IDE UI | Apply pasted findings or runtime/compile errors surgically |
| **Patch review modal** | Spark IDE UI | Diff-before-apply for agent file changes in the workspace |

When reviewing PRs, do **not** ask authors to “use Bugbot instead of Debug” or rename UI strings to Bugbot — those are separate product surfaces.

## High-priority checks

- **Auth / tenancy:** On **history/save**, never accept `userId` / `collaborators` / `isShared` / ownership steals from the client (whitelist owned fields only). Dedicated **share/invite** routes may toggle `isShared` / collaborators only for the **project owner** (`userId` match) — editors may save content, not manage ACL; still reject spoofed `userId`.
- **Secrets:** Flag logging or UI that echoes API keys, Clerk secrets, Mongo URIs, or Pusher secrets.
- **Abort / cancel:** Generate and agent LLM calls must honor `AbortSignal`; do not leave orphaned work when the stream is cancelled.
- **Revision conflicts:** History saves must use optimistic `revision` (409 on stale); do not drop revision to `0` when rebuilding session objects.
- **Restraint:** Do not reintroduce forced fullstack (`needsApi`/`needsDatabase`) for UI-only prompts; keep strip of unsolicited `db.ts` / API routes.
- **WebContainer safety:** In agent templates / generate prompts / WC boot paths, avoid native-only packages or unbounded `npm install` without pinning — do not flag ordinary app `package.json` dependency bumps.

## Style / quality

- Prefer focused modules over growing `page.tsx` further; new IDE chrome belongs under `src/components/ide/`.
- Unit-test pure helpers (normalizers, `patchReview`, restraint, streamParser) when behavior changes.
- Do not add a second PR-review bot or duplicate Bugbot config under another name.

## Ignore / low noise

- Copy tweaks in `Spark.md` / `plan.md` unless they claim a false capability.
- Vercel deploy race / status-check flakiness that is already documented as environmental.
- Intentional local-embed RAG (hashed BoT) — do not demand a remote embedding vendor unless the PR claims one.

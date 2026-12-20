# Spike: hosted multi-runtime vs local bridge

**Phase 20 · research only · 2026-12-20**  
**Decision:** do **not** build a hosted multi-language VM fleet. Keep WebContainer (JS) + local bridge + ZIP/StackBlitz/Codesandbox. Promote a fleet only if the criteria at the bottom are met.

Prices below are **list / public ballparks** as of late 2026; re-check vendor pages before budgeting.

---

## 1. What Spark already ships

| Path | Stacks | Who pays compute | Live preview |
|------|--------|------------------|--------------|
| **WebContainer** | Node/JS presets | User’s browser | Yes (in IDE) |
| **Local bridge** (`npm run bridge`) | Any (Python/Go/…) | User’s machine | Yes, if `SPARK_BRIDGE_PREVIEW` or pasted URL |
| **ZIP / StackBlitz / Codesandbox** | Mostly Node-ish | External vendor / user | Outside Spark iframe |

Goal of this spike: whether Spark should also operate a **hosted** sandbox fleet so non-JS gets one-click preview without installing a bridge.

---

## 2. Options compared

### A — Status quo (recommended)

**Pros:** ~$0 infra for runtimes; no abuse surface on Spark’s cloud; matches “not a hosted multi-lang fleet” product boundary; bridge UX (Phase 19) is the first-run path.  
**Cons:** Non-JS live preview needs a local Node helper + user-run app; guests on locked-down machines rely on ZIP/external sandboxes.

### B — Buy agent sandboxes (e.g. E2B-class)

Ephemeral VMs billed per second while running.

| Signal | Ballpark (public list) |
|--------|-------------------------|
| Default ~2 vCPU / 0.5 GiB | ≈ **$0.11 / hour** running |
| Pro plan floor | ≈ **$150 / mo** + usage |
| Hobby | Free + one-time credits; short sessions / low concurrency |

**Pros:** Fast to prototype; multi-lang templates; pause stops compute.  
**Cons:** Seat/usage cost scales with concurrent Spark users; session limits; Spark becomes reseller of another cloud; secrets & egress need a product design; still not “always-on IDE VM” without more spend.

**Rough product math:** 50 signed-in users × 2 h preview/day × ~$0.11/h ≈ **$330 / mo** usage alone (before plan floor / concurrency packs). Easy to underestimate idle iframes left open.

### C — DIY fleet (e.g. Fly Machines)

Spark-owned machines that sync files and expose a preview URL.

| Signal | Ballpark (public list, `iad`) |
|--------|-------------------------------|
| Small always-on `shared-cpu-1x` 256MB | ≈ **$2.19 / mo** *per machine* |
| Useful preview box ~1–2 GB | ≈ **$7–13 / mo** always-on |
| Stopped machine | Rootfs storage only (~$0.15/GB-mo) — need scale-to-zero orchestration |

**Pros:** Full control of images (Python/Go/Rust toolchains).  
**Cons:** Orchestration (create/sync/idle/kill), networking (HTTPS to iframe, CORS, cookies), multi-tenant isolation, abuse (crypto miners), support, and regional cost multipliers. Building this *is* a product line, not a spike.

### D — Deeper external-only (no Spark-hosted compute)

Improve ZIP / deep-links; never host VMs. Already partially shipped.

**Pros:** Lowest ops. **Cons:** Leaves Spark for preview; weaker “closed-loop IDE” story for non-JS.

---

## 3. Ops & security (why fleet is expensive beyond $/h)

- **Isolation:** one sandbox per user/project; no shared filesystem between tenants.
- **Abuse:** unbounded `pip install` / compilers / network; need CPU/net quotas, short TTLs, kill-on-idle.
- **Secrets:** user `.env` must not land in Spark logs or shared images; bridge keeps secrets on the user’s disk by default.
- **Preview URLs:** public HTTPS vs localhost iframe; CSP / COOP already matter for WC — remote iframes add auth cookies and phishing-adjacent URL posting.
- **Support:** “my Python preview is blank” becomes Spark’s incident, not “run `npm run bridge`”.

Local bridge pushes almost all of the above onto the developer’s laptop — intentional.

---

## 4. Fit to Spark “is / is not”

| Claim | Fleet | Bridge |
|-------|-------|--------|
| Browser IDE shell | Yes | Yes |
| Closed-loop Fix/Debug on file map | Harder (remote FS lag) | Local sync is enough |
| Not a hosted multi-lang fleet | **Conflicts** | Aligns |
| Fake capabilities | Risk of overselling | Honest: JS in WC, else bridge |

---

## 5. Recommendation

1. **Do not promote** a hosted multi-runtime fleet now.
2. Keep investing in: WC JS path, bridge UX, ZIP/external fallbacks, generate quality for non-JS.
3. Revisit **only** if promotion criteria below trip — then prefer a **buy** (B) MVP over DIY (C) for a time-boxed experiment.

### Promote-to-build criteria (all should be true)

- [ ] Measurable demand: non-JS sessions where users abandon for lack of preview (instrument or support signal), not anecdote alone
- [ ] Budget: willingness to fund ≥ Pro-tier sandbox plan **or** Fly orchestration + on-call
- [ ] Abuse plan: TTL, concurrency caps, billing pass-through or hard free-tier limits
- [ ] Explicit product decision to change “is not: hosted multi-lang fleet” in `Spark.md`

Until then, Phase 15/19 bridge remains the remote-run story.

---

## 6. References (re-check before spend)

- E2B pricing / billing docs — per-second vCPU + RAM; Pro ~$150/mo + usage
- Fly.io Machines pricing — per-second while started; stopped rootfs fee
- Spark: `scripts/spark-bridge.mjs`, `src/lib/runtimeBridge.ts`, `NonWcPreviewPanel`, README “Local runtime bridge”

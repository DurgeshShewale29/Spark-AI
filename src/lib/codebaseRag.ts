/**
 * Phase 8 — real codebase RAG.
 * Chunk → local dense embed → cosine top-k (+ path/tag boosts).
 * Honest in-memory index — not empty embedding: [] theater. Atlas optional later.
 */

/** Fixed embedding dimension for local hashed bag-of-tokens vectors. */
export const EMBED_DIM = 256;

export type CodeChunk = {
  id: string;
  path: string;
  startLine: number;
  endLine: number;
  text: string;
};

export type RankedChunk = CodeChunk & { score: number };

export type RetrieveOptions = {
  query: string;
  files: Record<string, string>;
  /** @-mentioned paths — always preferred */
  taggedFiles?: string[];
  /** Surgical allow-list / must-include paths */
  boostPaths?: string[];
  /** Config / contract files always kept when present */
  alwaysInclude?: string[];
  /** Max ranked chunks in the context block */
  k?: number;
  /** Soft character budget for contextBlock */
  maxChars?: number;
  /** Lines per chunk */
  chunkLines?: number;
  /** Overlap between consecutive chunks */
  overlapLines?: number;
};

export type RetrieveResult = {
  chunks: RankedChunk[];
  /** Path → full file body for selected paths (tool fallback / specialist merge) */
  files: Record<string, string>;
  contextBlock: string;
  meta: {
    method: "local-embed";
    indexedChunks: number;
    selectedChunks: number;
    selectedPaths: string[];
    embedDim: number;
  };
};

const DEFAULT_ALWAYS = [
  "/package.json",
  "package.json",
  "/tsconfig.json",
  "tsconfig.json",
  "/next.config.js",
  "next.config.js",
  "/tailwind.config.js",
  "tailwind.config.js",
  "/postcss.config.js",
  "postcss.config.js",
];

const SKIP_PATH =
  /(^|\/)(node_modules|\.git|\.next|dist|build|coverage)(\/|$)/i;
const BINARY_HINT =
  /\.(png|jpe?g|gif|webp|ico|svg|woff2?|ttf|eot|mp4|mp3|zip|pdf|lock)$/i;

export function normalizeProjectPath(path: string): string {
  const p = path.trim().replace(/\\/g, "/");
  if (!p) return "/";
  return p.startsWith("/") ? p : `/${p}`;
}

function shouldIndexPath(path: string): boolean {
  const p = normalizeProjectPath(path);
  if (SKIP_PATH.test(p)) return false;
  if (BINARY_HINT.test(p)) return false;
  return true;
}

/** Simple code tokenizer — identifiers, paths, keywords. */
export function tokenize(text: string): string[] {
  const raw = text.toLowerCase().match(/[a-z0-9_./@-]{2,}/g) || [];
  return raw.filter((t) => t.length < 64);
}

function hashToken(token: string): number {
  let h = 2166136261;
  for (let i = 0; i < token.length; i++) {
    h ^= token.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Local dense embedding: hashed TF into a unit-ish vector.
 * Deterministic, no network — used for cosine retrieval.
 */
export function embedText(text: string, dim = EMBED_DIM): number[] {
  const vec = new Array<number>(dim).fill(0);
  const tokens = tokenize(text);
  if (!tokens.length) return vec;
  for (const t of tokens) {
    const h = hashToken(t);
    const idx = h % dim;
    const sign = (h & 1) === 0 ? 1 : -1;
    vec[idx]! += sign;
    // Bigrams for a bit more structure
    // (handled by consecutive pairing below)
  }
  for (let i = 0; i < tokens.length - 1; i++) {
    const bigram = `${tokens[i]}_${tokens[i + 1]}`;
    const h = hashToken(bigram);
    const idx = h % dim;
    const sign = (h & 1) === 0 ? 1 : -1;
    vec[idx]! += sign * 0.5;
  }
  // L2 normalize
  let norm = 0;
  for (const v of vec) norm += v * v;
  norm = Math.sqrt(norm) || 1;
  for (let i = 0; i < dim; i++) vec[i]! /= norm;
  return vec;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  if (!n) return 0;
  let dot = 0;
  for (let i = 0; i < n; i++) dot += (a[i] || 0) * (b[i] || 0);
  return dot;
}

export function chunkProject(
  files: Record<string, string>,
  options?: { chunkLines?: number; overlapLines?: number }
): CodeChunk[] {
  const chunkLines = Math.max(20, options?.chunkLines ?? 80);
  const overlap = Math.max(0, Math.min(chunkLines - 1, options?.overlapLines ?? 12));
  const out: CodeChunk[] = [];

  for (const [rawPath, content] of Object.entries(files)) {
    if (!shouldIndexPath(rawPath)) continue;
    const path = normalizeProjectPath(rawPath);
    const body = String(content ?? "");
    if (!body.trim()) continue;
    // Cap huge files so index stays bounded
    const lines = body.split("\n").slice(0, 4000);
    if (lines.length <= chunkLines) {
      out.push({
        id: `${path}:1-${lines.length}`,
        path,
        startLine: 1,
        endLine: lines.length,
        text: lines.join("\n"),
      });
      continue;
    }
    let start = 0;
    while (start < lines.length) {
      const end = Math.min(lines.length, start + chunkLines);
      const slice = lines.slice(start, end);
      out.push({
        id: `${path}:${start + 1}-${end}`,
        path,
        startLine: start + 1,
        endLine: end,
        text: slice.join("\n"),
      });
      if (end >= lines.length) break;
      start = end - overlap;
    }
  }
  return out;
}

function pathBoost(
  path: string,
  queryTokens: Set<string>,
  tagged: Set<string>,
  boost: Set<string>
): number {
  const p = normalizeProjectPath(path).toLowerCase();
  let score = 0;
  if (tagged.has(p) || [...tagged].some((t) => p.includes(t) || t.includes(p))) {
    score += 8;
  }
  if (boost.has(p) || [...boost].some((b) => p.includes(b) || b.includes(p))) {
    score += 6;
  }
  const pathTokens = tokenize(p.replace(/\//g, " "));
  for (const t of pathTokens) {
    if (queryTokens.has(t)) score += 1.5;
  }
  // Prefer source over configs slightly when query looks like code
  if (/\.(tsx?|jsx?|vue|svelte|css)$/.test(p)) score += 0.25;
  return score;
}

function lexicalOverlap(
  chunkText: string,
  queryTokens: string[]
): { overlap: number; weighted: number } {
  if (!queryTokens.length) return { overlap: 0, weighted: 0 };
  const docTokens = tokenize(chunkText);
  const tf = new Map<string, number>();
  for (const t of docTokens) tf.set(t, (tf.get(t) || 0) + 1);
  let overlap = 0;
  let weighted = 0;
  for (const t of queryTokens) {
    const c = tf.get(t) || 0;
    if (c > 0) {
      overlap += 1;
      weighted += 1 + Math.log(1 + c);
    }
  }
  return { overlap, weighted };
}

function chunkScore(
  chunk: CodeChunk,
  queryTokens: string[],
  querySet: Set<string>,
  queryEmbed: number[],
  tagged: Set<string>,
  boost: Set<string>
): number {
  const boostScore = pathBoost(chunk.path, querySet, tagged, boost);
  const doc = `${chunk.path}\n${chunk.text}`;
  const { overlap, weighted } = lexicalOverlap(doc, queryTokens);
  const embedScore = cosineSimilarity(queryEmbed, embedText(doc));

  if (
    overlap === 0 &&
    embedScore < 0.08 &&
    boostScore < 4
  ) {
    return 0;
  }

  const coverage = queryTokens.length
    ? overlap / queryTokens.length
    : embedScore;
  // Dense cosine is primary; lexical + path boosts refine IDE-like hits.
  return (
    embedScore * 12 +
    weighted * (0.45 + coverage) +
    boostScore
  );
}

function normalizeTagList(list?: string[]): Set<string> {
  const s = new Set<string>();
  for (const raw of list || []) {
    const cleaned = String(raw)
      .replace(/^@/, "")
      .trim()
      .replace(/\\/g, "/");
    if (!cleaned) continue;
    s.add(normalizeProjectPath(cleaned).toLowerCase());
    s.add(cleaned.replace(/^\//, "").toLowerCase());
  }
  return s;
}

function resolveAlwaysPaths(
  files: Record<string, string>,
  alwaysInclude?: string[]
): string[] {
  const wanted = new Set(
    [...DEFAULT_ALWAYS, ...(alwaysInclude || [])].map((p) =>
      normalizeProjectPath(p).toLowerCase()
    )
  );
  const hits: string[] = [];
  for (const path of Object.keys(files)) {
    const n = normalizeProjectPath(path);
    if (wanted.has(n.toLowerCase()) || wanted.has(n.replace(/^\//, "").toLowerCase())) {
      hits.push(path);
    }
  }
  return hits;
}

/** Format ranked chunks for LLM prompts (path + line range + body). */
export function formatChunksForPrompt(chunks: RankedChunk[]): string {
  if (!chunks.length) return "(no retrieved code)";
  return chunks
    .map((c) => {
      const header = `--- ${c.path} (lines ${c.startLine}-${c.endLine}, score=${c.score.toFixed(2)}) ---`;
      const body = c.text
        .split("\n")
        .map((line, i) => `${c.startLine + i}: ${line}`)
        .join("\n");
      return `${header}\n${body}`;
    })
    .join("\n\n");
}

/**
 * Retrieve top-k code chunks: embed query + chunks, cosine rank, merge boosts.
 */
export function retrieveCodeContext(options: RetrieveOptions): RetrieveResult {
  const {
    query,
    files,
    taggedFiles,
    boostPaths,
    alwaysInclude,
    k = 12,
    maxChars = 28_000,
    chunkLines = 80,
    overlapLines = 12,
  } = options;

  const fileMap: Record<string, string> = {};
  for (const [p, c] of Object.entries(files || {})) {
    fileMap[normalizeProjectPath(p)] = String(c ?? "");
  }

  const chunks = chunkProject(fileMap, { chunkLines, overlapLines });
  const queryTokens = tokenize(query || "");
  const querySet = new Set(queryTokens);
  const queryEmbed = embedText(query || "project overview");
  const tagged = normalizeTagList(taggedFiles);
  const boost = normalizeTagList(boostPaths);

  const ranked: RankedChunk[] = chunks
    .map((ch) => ({
      ...ch,
      score: chunkScore(ch, queryTokens, querySet, queryEmbed, tagged, boost),
    }))
    .filter((ch) => ch.score > 0)
    .sort((a, b) => b.score - a.score);

  // Always-include whole small config files as synthetic high-score chunks
  const alwaysPaths = resolveAlwaysPaths(fileMap, alwaysInclude);
  const selected: RankedChunk[] = [];
  const seenIds = new Set<string>();
  const selectedPaths = new Set<string>();

  const pushChunk = (ch: RankedChunk) => {
    if (seenIds.has(ch.id)) return;
    seenIds.add(ch.id);
    selected.push(ch);
    selectedPaths.add(ch.path);
  };

  for (const path of alwaysPaths) {
    const n = normalizeProjectPath(path);
    const body = fileMap[n];
    if (!body) continue;
    const lines = body.split("\n");
    pushChunk({
      id: `${n}:always`,
      path: n,
      startLine: 1,
      endLine: lines.length,
      text: lines.slice(0, 200).join("\n"),
      score: 100,
    });
  }

  // Prefer at least one chunk from each tagged/boost path
  for (const ch of ranked) {
    const p = ch.path.toLowerCase();
    const want =
      [...tagged, ...boost].some((t) => p.includes(t) || t.includes(p));
    if (want && ![...selectedPaths].some((s) => s.toLowerCase() === p)) {
      pushChunk(ch);
    }
  }

  for (const ch of ranked) {
    if (selected.length >= k) break;
    pushChunk(ch);
  }

  // Enforce char budget (keep highest score first)
  selected.sort((a, b) => b.score - a.score);
  const budgeted: RankedChunk[] = [];
  let used = 0;
  for (const ch of selected) {
    const cost = ch.text.length + ch.path.length + 48;
    if (budgeted.length > 0 && used + cost > maxChars) continue;
    budgeted.push(ch);
    used += cost;
    if (budgeted.length >= k) break;
  }

  const outFiles: Record<string, string> = {};
  for (const ch of budgeted) {
    if (fileMap[ch.path] !== undefined) outFiles[ch.path] = fileMap[ch.path];
  }

  return {
    chunks: budgeted,
    files: outFiles,
    contextBlock: formatChunksForPrompt(budgeted),
    meta: {
      method: "local-embed",
      indexedChunks: chunks.length,
      selectedChunks: budgeted.length,
      selectedPaths: [...selectedPaths].sort(),
      embedDim: EMBED_DIM,
    },
  };
}

/** Compact listing for tool results / progress lines. */
export function summarizeRetrieval(result: RetrieveResult): string {
  const { meta, chunks } = result;
  const top = chunks
    .slice(0, 6)
    .map((c) => `${c.path}:${c.startLine}-${c.endLine}`)
    .join(", ");
  return `RAG ${meta.method}(dim=${meta.embedDim}): indexed ${meta.indexedChunks} chunks → ${meta.selectedChunks} selected (${top || "none"})`;
}

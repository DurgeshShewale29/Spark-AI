import { describe, it, expect } from "vitest";
import {
  chunkProject,
  retrieveCodeContext,
  tokenize,
  embedText,
  cosineSimilarity,
  formatChunksForPrompt,
  summarizeRetrieval,
  EMBED_DIM,
} from "./codebaseRag";

const files = {
  "/package.json": `{ "name": "demo", "dependencies": { "next": "14.0.0" } }`,
  "/app/page.tsx": `export default function Page() {\n  return <main>Hello landing</main>;\n}\n`,
  "/app/notes/page.tsx": `export default function Notes() {\n  return <div>Notes list with save API</div>;\n}\n`,
  "/lib/db.ts": `const notes = [];\nexport function saveNote(n) { notes.push(n); }\nexport default { saveNote };\n`,
  "/app/api/notes/route.ts": `import db from '@/lib/db';\nexport async function POST() { return Response.json(db); }\n`,
  "/components/Button.tsx": `export function Button({ children }) { return <button>{children}</button>; }\n`,
};

describe("embedText / cosine", () => {
  it("builds fixed-dim unit-ish vectors with self-similarity", () => {
    const a = embedText("saveNote database mongodb persist crud");
    const b = embedText("saveNote database mongodb persist crud");
    const c = embedText("flexbox gradient keyframes animation stylesheet");
    expect(a).toHaveLength(EMBED_DIM);
    expect(cosineSimilarity(a, b)).toBeGreaterThan(0.99);
    expect(cosineSimilarity(a, a)).toBeGreaterThan(cosineSimilarity(a, c));
  });
});

describe("tokenize / chunkProject", () => {
  it("tokenizes identifiers", () => {
    const tokens = tokenize("saveNote /lib/db.ts");
    expect(tokens).toEqual(expect.arrayContaining(["savenote"]));
    expect(tokens.some((t) => t.includes("db"))).toBe(true);
  });

  it("chunks files and skips node_modules", () => {
    const chunks = chunkProject({
      ...files,
      "/node_modules/x/index.js": "secret",
    });
    expect(chunks.every((c) => !c.path.includes("node_modules"))).toBe(true);
    expect(chunks.some((c) => c.path === "/lib/db.ts")).toBe(true);
  });

  it("splits long files with overlap", () => {
    const long = Array.from({ length: 200 }, (_, i) => `line ${i} foo`).join("\n");
    const chunks = chunkProject(
      { "/big.ts": long },
      { chunkLines: 50, overlapLines: 10 }
    );
    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks[0]!.startLine).toBe(1);
  });
});

describe("retrieveCodeContext", () => {
  it("ranks db/api chunks for a persistence query", () => {
    const result = retrieveCodeContext({
      query: "fix the notes save API and database",
      files,
      k: 6,
    });
    expect(result.meta.method).toBe("local-embed");
    expect(result.meta.embedDim).toBe(EMBED_DIM);
    expect(result.meta.indexedChunks).toBeGreaterThan(0);
    const paths = result.chunks.map((c) => c.path).join(" ");
    expect(paths).toMatch(/db\.ts|notes\/route|notes\/page/);
    expect(result.contextBlock).toContain("---");
    expect(summarizeRetrieval(result)).toMatch(/RAG local-embed/);
  });

  it("always includes package.json and tagged files", () => {
    const result = retrieveCodeContext({
      query: "button styling",
      files,
      taggedFiles: ["@/components/Button.tsx"],
      k: 8,
    });
    expect(result.files["/package.json"]).toBeTruthy();
    expect(result.chunks.some((c) => c.path.includes("Button"))).toBe(true);
  });

  it("boostPaths include surgical targets", () => {
    const result = retrieveCodeContext({
      query: "syntax error",
      files,
      boostPaths: ["/app/page.tsx"],
      k: 5,
    });
    expect(result.chunks.some((c) => c.path === "/app/page.tsx")).toBe(true);
    expect(result.files["/app/page.tsx"]).toBeTruthy();
  });

  it("formats line-numbered prompt blocks", () => {
    const result = retrieveCodeContext({
      query: "landing page hero",
      files,
      k: 3,
    });
    const block = formatChunksForPrompt(result.chunks);
    expect(block).toMatch(/\d+:/);
  });
});

import type { ProjectFiles } from "@/lib/sanitizeFiles";

export const crudFiles: ProjectFiles = {
  "/package.json": JSON.stringify(
    {
      name: "spark-crud",
      private: true,
      version: "0.0.1",
      type: "module",
      scripts: {
        dev: "vite",
        build: "vite build",
        preview: "vite preview",
      },
      dependencies: {
        react: "18.3.1",
        "react-dom": "18.3.1",
      },
      devDependencies: {
        "@types/react": "18.3.12",
        "@types/react-dom": "18.3.1",
        "@vitejs/plugin-react": "4.3.4",
        autoprefixer: "10.4.20",
        postcss: "8.4.49",
        tailwindcss: "3.4.15",
        typescript: "5.6.3",
        vite: "5.4.11",
      },
    },
    null,
    2
  ),
  "/index.html": `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Spark CRUD</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`,
  "/src/main.tsx": `import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
`,
  "/src/index.css": `@tailwind base;
@tailwind components;
@tailwind utilities;

body {
  margin: 0;
  min-height: 100vh;
  background: #101218;
  color: #eceff4;
  font-family: "Segoe UI", system-ui, sans-serif;
}
`,
  "/src/App.tsx": `import { useState } from "react";

type Item = { id: string; title: string; done: boolean };

const seed: Item[] = [
  { id: "1", title: "Sketch the list UI", done: true },
  { id: "2", title: "Add create / edit / delete", done: false },
];

export default function App() {
  const [items, setItems] = useState<Item[]>(seed);
  const [draft, setDraft] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");

  const addItem = () => {
    const title = draft.trim();
    if (!title) return;
    setItems((prev) => [
      { id: String(Date.now()), title, done: false },
      ...prev,
    ]);
    setDraft("");
  };

  const saveEdit = () => {
    if (!editingId) return;
    const title = editText.trim();
    if (!title) return;
    setItems((prev) =>
      prev.map((it) => (it.id === editingId ? { ...it, title } : it))
    );
    setEditingId(null);
    setEditText("");
  };

  return (
    <div className="mx-auto min-h-screen max-w-lg px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight text-white">Task list</h1>
      <p className="mt-1 text-sm text-zinc-500">
        In-memory CRUD starter — no <code className="text-zinc-400">/lib/db.ts</code> and no API routes.
      </p>

      <div className="mt-6 flex gap-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && addItem()}
          placeholder="New item…"
          className="flex-1 rounded-lg border border-zinc-700 bg-black/30 px-3 py-2 text-sm outline-none focus:border-violet-400"
        />
        <button
          type="button"
          onClick={addItem}
          className="rounded-lg bg-violet-500 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-400"
        >
          Add
        </button>
      </div>

      <ul className="mt-6 space-y-2">
        {items.map((it) => (
          <li
            key={it.id}
            className="flex items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900/50 px-3 py-2"
          >
            <input
              type="checkbox"
              checked={it.done}
              onChange={() =>
                setItems((prev) =>
                  prev.map((x) =>
                    x.id === it.id ? { ...x, done: !x.done } : x
                  )
                )
              }
            />
            {editingId === it.id ? (
              <input
                autoFocus
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && saveEdit()}
                className="flex-1 rounded border border-zinc-600 bg-black/40 px-2 py-1 text-sm outline-none"
              />
            ) : (
              <span
                className={\`flex-1 text-sm \${
                  it.done ? "text-zinc-500 line-through" : "text-zinc-100"
                }\`}
              >
                {it.title}
              </span>
            )}
            {editingId === it.id ? (
              <button
                type="button"
                onClick={saveEdit}
                className="text-xs text-emerald-400 hover:underline"
              >
                Save
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setEditingId(it.id);
                  setEditText(it.title);
                }}
                className="text-xs text-zinc-400 hover:text-white"
              >
                Edit
              </button>
            )}
            <button
              type="button"
              onClick={() => setItems((prev) => prev.filter((x) => x.id !== it.id))}
              className="text-xs text-rose-400 hover:underline"
            >
              Delete
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
`,
};

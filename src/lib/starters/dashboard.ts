import type { ProjectFiles } from "@/lib/sanitizeFiles";

export const dashboardFiles: ProjectFiles = {
  "/package.json": JSON.stringify(
    {
      name: "spark-dashboard",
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
    <title>Spark Dashboard</title>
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
  background: #0f1218;
  color: #e8eaed;
  font-family: "Segoe UI", system-ui, sans-serif;
}
`,
  "/src/App.tsx": `import { useMemo, useState } from "react";

const nav = ["Overview", "Activity", "Settings"] as const;

const metrics = [
  { label: "Active users", value: "1,284", delta: "+12%" },
  { label: "Sessions", value: "8,902", delta: "+4%" },
  { label: "Conversion", value: "3.1%", delta: "+0.4%" },
];

const rows = [
  { id: "A-104", name: "North launch", status: "Live" },
  { id: "A-211", name: "Billing polish", status: "Draft" },
  { id: "A-330", name: "Onboarding", status: "Review" },
];

export default function App() {
  const [page, setPage] = useState<(typeof nav)[number]>("Overview");
  const [query, setQuery] = useState("");

  const filtered = useMemo(
    () =>
      rows.filter(
        (r) =>
          r.name.toLowerCase().includes(query.toLowerCase()) ||
          r.id.toLowerCase().includes(query.toLowerCase())
      ),
    [query]
  );

  return (
    <div className="flex min-h-screen">
      <aside className="hidden w-56 shrink-0 border-r border-zinc-800 bg-zinc-950/80 p-4 sm:block">
        <p className="mb-6 text-xs font-semibold uppercase tracking-[0.2em] text-sky-400">
          Console
        </p>
        <nav className="space-y-1">
          {nav.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setPage(item)}
              className={\`block w-full rounded-lg px-3 py-2 text-left text-sm \${
                page === item
                  ? "bg-sky-500/15 text-sky-300"
                  : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
              }\`}
            >
              {item}
            </button>
          ))}
        </nav>
      </aside>

      <main className="flex-1 p-6">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-white">{page}</h1>
            <p className="mt-1 text-sm text-zinc-500">
              Local-only dashboard starter — no API or database files.
            </p>
          </div>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter…"
            className="rounded-lg border border-zinc-700 bg-black/30 px-3 py-2 text-sm outline-none focus:border-sky-400"
          />
        </div>

        {page === "Overview" && (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              {metrics.map((m) => (
                <div
                  key={m.label}
                  className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4"
                >
                  <p className="text-xs uppercase tracking-wide text-zinc-500">{m.label}</p>
                  <p className="mt-2 text-2xl font-semibold text-white">{m.value}</p>
                  <p className="mt-1 text-xs text-emerald-400">{m.delta}</p>
                </div>
              ))}
            </div>
            <div className="mt-6 overflow-hidden rounded-xl border border-zinc-800">
              <table className="w-full text-left text-sm">
                <thead className="bg-zinc-900/80 text-zinc-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">ID</th>
                    <th className="px-4 py-3 font-medium">Name</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((r) => (
                    <tr key={r.id} className="border-t border-zinc-800">
                      <td className="px-4 py-3 text-zinc-400">{r.id}</td>
                      <td className="px-4 py-3 text-white">{r.name}</td>
                      <td className="px-4 py-3 text-zinc-300">{r.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {page !== "Overview" && (
          <div className="rounded-xl border border-dashed border-zinc-700 p-8 text-sm text-zinc-400">
            {page} panel is a placeholder — extend with Spark without adding a database unless asked.
          </div>
        )}
      </main>
    </div>
  );
}
`,
};

import type { ProjectFiles } from "@/lib/sanitizeFiles";

export const landingFiles: ProjectFiles = {
  "/package.json": JSON.stringify(
    {
      name: "spark-landing",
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
    <title>Spark Landing</title>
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
  background: #0b0d10;
  color: #f4f1ea;
  font-family: "Segoe UI", system-ui, sans-serif;
}
`,
  "/src/App.tsx": `import { useState } from "react";

const features = [
  { title: "Fast", body: "Ship a polished first screen without scaffolding a backend." },
  { title: "Focused", body: "One hero, one story, one clear call to action." },
  { title: "Editable", body: "Ask Spark to restyle or extend — still no forced database." },
];

export default function App() {
  const [email, setEmail] = useState("");
  const [joined, setJoined] = useState(false);

  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-6 py-5">
        <span className="text-sm font-semibold tracking-[0.2em] uppercase text-amber-400">
          Nova
        </span>
        <a href="#waitlist" className="text-sm text-zinc-300 hover:text-white">
          Join waitlist
        </a>
      </header>

      <main className="mx-auto max-w-5xl px-6 pb-20 pt-10">
        <p className="mb-4 text-xs font-medium uppercase tracking-[0.25em] text-amber-400/80">
          Product launch
        </p>
        <h1 className="max-w-3xl text-4xl font-semibold leading-tight tracking-tight text-white sm:text-5xl">
          Build the landing page first.
          <span className="block text-zinc-400">Backend later — only if you ask.</span>
        </h1>
        <p className="mt-5 max-w-xl text-base leading-relaxed text-zinc-400">
          A minimal starter with local state only. No API routes, no database files.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <a
            href="#waitlist"
            className="rounded-lg bg-amber-400 px-5 py-2.5 text-sm font-semibold text-black hover:bg-amber-300"
          >
            Get early access
          </a>
          <button
            type="button"
            className="rounded-lg border border-zinc-700 px-5 py-2.5 text-sm text-zinc-200 hover:border-zinc-500"
            onClick={() => window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" })}
          >
            See features
          </button>
        </div>

        <section className="mt-16 grid gap-4 sm:grid-cols-3">
          {features.map((f) => (
            <article
              key={f.title}
              className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5"
            >
              <h2 className="text-sm font-semibold text-white">{f.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-zinc-400">{f.body}</p>
            </article>
          ))}
        </section>

        <section id="waitlist" className="mt-16 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6">
          <h2 className="text-lg font-semibold text-white">Join the waitlist</h2>
          <p className="mt-1 text-sm text-zinc-400">Stored in React state only for this demo.</p>
          {joined ? (
            <p className="mt-4 text-sm text-emerald-400">You are on the list: {email}</p>
          ) : (
            <form
              className="mt-4 flex flex-col gap-3 sm:flex-row"
              onSubmit={(e) => {
                e.preventDefault();
                if (email.trim()) setJoined(true);
              }}
            >
              <input
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                type="email"
                required
                placeholder="you@company.com"
                className="flex-1 rounded-lg border border-zinc-700 bg-black/40 px-3 py-2 text-sm text-white outline-none focus:border-amber-400"
              />
              <button
                type="submit"
                className="rounded-lg bg-white px-4 py-2 text-sm font-semibold text-black hover:bg-zinc-200"
              >
                Notify me
              </button>
            </form>
          )}
        </section>
      </main>
    </div>
  );
}
`,
};

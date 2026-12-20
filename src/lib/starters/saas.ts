import { viteReactBase } from "./viteReactBase";

/**
 * Auth-ready SaaS marketing shell — UI only.
 * Sign-in / sign-up panels use local React state (no Clerk/DB/API).
 */
export const saasFiles = viteReactBase({
  packageName: "spark-saas-marketing",
  title: "Spark SaaS",
  appSource: `import { useState } from "react";

type Panel = "marketing" | "signin" | "signup";

export default function App() {
  const [panel, setPanel] = useState<Panel>("marketing");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  if (panel === "signin" || panel === "signup") {
    const isSignIn = panel === "signin";
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/60 p-8">
          <button
            type="button"
            className="mb-6 text-xs text-zinc-500 hover:text-zinc-300"
            onClick={() => {
              setPanel("marketing");
              setNotice(null);
            }}
          >
            ← Back to marketing
          </button>
          <h1 className="text-2xl font-semibold text-white">
            {isSignIn ? "Sign in" : "Create account"}
          </h1>
          <p className="mt-2 text-sm text-zinc-400">
            Demo UI only — credentials stay in React state. Wire real auth when you ask.
          </p>
          <form
            className="mt-6 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              setNotice(
                isSignIn
                  ? \`Signed in as \${email} (local demo)\`
                  : \`Account created for \${email} (local demo)\`
              );
            }}
          >
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              className="w-full rounded-lg border border-zinc-700 bg-black/40 px-3 py-2 text-sm text-white outline-none focus:border-sky-400"
            />
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              className="w-full rounded-lg border border-zinc-700 bg-black/40 px-3 py-2 text-sm text-white outline-none focus:border-sky-400"
            />
            <button
              type="submit"
              className="w-full rounded-lg bg-sky-400 py-2.5 text-sm font-semibold text-black hover:bg-sky-300"
            >
              {isSignIn ? "Sign in" : "Sign up"}
            </button>
          </form>
          {notice && <p className="mt-4 text-sm text-emerald-400">{notice}</p>}
          <p className="mt-6 text-center text-xs text-zinc-500">
            {isSignIn ? (
              <>
                No account?{" "}
                <button type="button" className="text-sky-400" onClick={() => setPanel("signup")}>
                  Sign up
                </button>
              </>
            ) : (
              <>
                Have an account?{" "}
                <button type="button" className="text-sky-400" onClick={() => setPanel("signin")}>
                  Sign in
                </button>
              </>
            )}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-6 py-5">
        <span className="text-sm font-semibold tracking-[0.18em] uppercase text-sky-400">
          Atlas
        </span>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setPanel("signin")}
            className="rounded-lg px-3 py-1.5 text-sm text-zinc-300 hover:text-white"
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => setPanel("signup")}
            className="rounded-lg bg-sky-400 px-3 py-1.5 text-sm font-semibold text-black hover:bg-sky-300"
          >
            Start free
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-6 pb-20 pt-12">
        <h1 className="max-w-2xl text-4xl font-semibold tracking-tight text-white sm:text-5xl">
          SaaS marketing with auth screens ready.
        </h1>
        <p className="mt-4 max-w-xl text-base text-zinc-400">
          Pricing and sign-in UI in local state. No database, no API routes until you ask.
        </p>
        <div className="mt-10 grid gap-4 sm:grid-cols-3">
          {[
            { name: "Starter", price: "$0", blurb: "For trying the product" },
            { name: "Pro", price: "$29", blurb: "For growing teams" },
            { name: "Business", price: "$99", blurb: "For serious volume" },
          ].map((tier) => (
            <article
              key={tier.name}
              className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5"
            >
              <h2 className="text-sm font-semibold text-white">{tier.name}</h2>
              <p className="mt-2 text-2xl font-semibold text-sky-300">{tier.price}</p>
              <p className="mt-2 text-sm text-zinc-400">{tier.blurb}</p>
              <button
                type="button"
                onClick={() => setPanel("signup")}
                className="mt-4 w-full rounded-lg border border-zinc-700 py-2 text-sm text-zinc-200 hover:border-sky-400"
              >
                Choose {tier.name}
              </button>
            </article>
          ))}
        </div>
      </main>
    </div>
  );
}
`,
});

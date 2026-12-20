import { viteReactBase } from "./viteReactBase";

/**
 * Storefront shell — cart in memory only (no payments/DB/API).
 */
export const storefrontFiles = viteReactBase({
  packageName: "spark-storefront",
  title: "Spark Store",
  appSource: `import { useMemo, useState } from "react";

type Product = { id: string; name: string; price: number; blurb: string };

const CATALOG: Product[] = [
  { id: "1", name: "Studio Lamp", price: 48, blurb: "Warm desk light" },
  { id: "2", name: "Canvas Tote", price: 32, blurb: "Everyday carry" },
  { id: "3", name: "Notebook Set", price: 24, blurb: "Ruled · 3 pack" },
  { id: "4", name: "Ceramic Mug", price: 18, blurb: "Matte charcoal" },
];

export default function App() {
  const [cart, setCart] = useState<Record<string, number>>({});

  const lines = useMemo(() => {
    return CATALOG.filter((p) => (cart[p.id] || 0) > 0).map((p) => ({
      ...p,
      qty: cart[p.id] || 0,
      line: (cart[p.id] || 0) * p.price,
    }));
  }, [cart]);

  const total = lines.reduce((sum, l) => sum + l.line, 0);
  const count = lines.reduce((sum, l) => sum + l.qty, 0);

  const add = (id: string) =>
    setCart((c) => ({ ...c, [id]: (c[id] || 0) + 1 }));
  const dec = (id: string) =>
    setCart((c) => {
      const next = { ...c };
      const q = (next[id] || 0) - 1;
      if (q <= 0) delete next[id];
      else next[id] = q;
      return next;
    });

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-10 border-b border-zinc-800 bg-[#0b0d10]/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <span className="text-sm font-semibold tracking-[0.18em] uppercase text-rose-300">
            Market
          </span>
          <span className="rounded-full border border-zinc-700 px-3 py-1 text-xs text-zinc-300">
            Cart · {count} · \${total}
          </span>
        </div>
      </header>

      <main className="mx-auto grid max-w-5xl gap-8 px-6 py-10 lg:grid-cols-[1fr_280px]">
        <section>
          <h1 className="text-3xl font-semibold text-white">Storefront shell</h1>
          <p className="mt-2 text-sm text-zinc-400">
            In-memory cart only — no checkout API, payments, or database.
          </p>
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            {CATALOG.map((p) => (
              <article
                key={p.id}
                className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5"
              >
                <h2 className="text-base font-semibold text-white">{p.name}</h2>
                <p className="mt-1 text-sm text-zinc-400">{p.blurb}</p>
                <div className="mt-4 flex items-center justify-between">
                  <span className="text-sm font-medium text-rose-200">\${p.price}</span>
                  <button
                    type="button"
                    onClick={() => add(p.id)}
                    className="rounded-lg bg-rose-300 px-3 py-1.5 text-xs font-semibold text-black hover:bg-rose-200"
                  >
                    Add to cart
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>

        <aside className="h-fit rounded-xl border border-zinc-800 bg-zinc-900/50 p-5">
          <h2 className="text-sm font-semibold text-white">Cart</h2>
          {lines.length === 0 ? (
            <p className="mt-3 text-sm text-zinc-500">Empty — add a product.</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {lines.map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-2 text-sm">
                  <div>
                    <p className="text-zinc-200">{l.name}</p>
                    <p className="text-xs text-zinc-500">
                      \${l.price} × {l.qty}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      className="h-7 w-7 rounded border border-zinc-700 text-zinc-300"
                      onClick={() => dec(l.id)}
                    >
                      −
                    </button>
                    <button
                      type="button"
                      className="h-7 w-7 rounded border border-zinc-700 text-zinc-300"
                      onClick={() => add(l.id)}
                    >
                      +
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 border-t border-zinc-800 pt-3 text-sm font-medium text-white">
            Total \${total}
          </p>
          <button
            type="button"
            disabled={lines.length === 0}
            className="mt-3 w-full rounded-lg bg-white py-2 text-sm font-semibold text-black disabled:opacity-40"
            onClick={() =>
              alert("Checkout is a UI stub — ask Spark to add payments when ready.")
            }
          >
            Checkout (demo)
          </button>
        </aside>
      </main>
    </div>
  );
}
`,
});
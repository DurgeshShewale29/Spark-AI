"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";

function scorePath(query: string, path: string): number {
  const q = query.toLowerCase().trim();
  if (!q) return 1;
  const p = path.toLowerCase();
  if (p === q || p.endsWith("/" + q) || p.endsWith(q)) return 100;
  if (p.includes(q)) return 50 + Math.max(0, 20 - (p.length - q.length));
  // subsequence fuzzy
  let qi = 0;
  for (let i = 0; i < p.length && qi < q.length; i++) {
    if (p[i] === q[qi]) qi++;
  }
  return qi === q.length ? 10 + q.length : 0;
}

export function GoToFileModal({
  files,
  onPick,
  onClose,
}: {
  files: string[];
  onPick: (path: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const ranked = useMemo(() => {
    return files
      .map((path) => ({ path, score: scorePath(query, path) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || a.path.localeCompare(b.path))
      .slice(0, 40);
  }, [files, query]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  return (
    <div className="absolute inset-0 z-[110] flex items-start justify-center pt-[12vh] bg-black/55 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-xl border border-[var(--spark-border)] bg-[var(--spark-bg-elevated)] shadow-2xl overflow-hidden">
        <div className="flex items-center gap-2 px-3 py-2 border-b border-[var(--spark-border-soft)]">
          <Search className="w-4 h-4 text-[var(--spark-text-faint)] shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                onClose();
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((i) => Math.min(i + 1, ranked.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((i) => Math.max(i - 1, 0));
              } else if (e.key === "Enter" && ranked[active]) {
                e.preventDefault();
                onPick(ranked[active].path);
              }
            }}
            placeholder="Go to file…"
            className="flex-1 bg-transparent outline-none text-sm text-[var(--spark-text)] placeholder:text-[var(--spark-text-faint)]"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-[var(--spark-text-muted)] hover:text-[var(--spark-text)]"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <ul className="max-h-[50vh] overflow-y-auto custom-scrollbar py-1">
          {ranked.length === 0 ? (
            <li className="px-3 py-4 text-xs text-[var(--spark-text-faint)]">
              No matching files
            </li>
          ) : (
            ranked.map((item, i) => (
              <li key={item.path}>
                <button
                  type="button"
                  onMouseEnter={() => setActive(i)}
                  onClick={() => onPick(item.path)}
                  className={`w-full text-left px-3 py-1.5 text-[12px] spark-mono truncate ${
                    i === active
                      ? "bg-[var(--spark-accent)]/20 text-[var(--spark-text)]"
                      : "text-[var(--spark-text-muted)]"
                  }`}
                >
                  {item.path}
                </button>
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  );
}

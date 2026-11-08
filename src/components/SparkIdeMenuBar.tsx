"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, PanelLeft } from "lucide-react";

export type SparkMenuAction =
  | "newTextFile"
  | "newProject"
  | "openZip"
  | "openRecent"
  | "save"
  | "saveAll"
  | "preferences"
  | "closeEditor"
  | "closeProject"
  | "undo"
  | "redo"
  | "cut"
  | "copy"
  | "paste"
  | "find"
  | "replace"
  | "findInFiles"
  | "selectAll"
  | "commandPalette"
  | "explorer"
  | "problems"
  | "output"
  | "debugConsole"
  | "terminal"
  | "preview"
  | "editor"
  | "fullscreen"
  | "chat"
  | "goToFile"
  | "goToLine"
  | "back"
  | "forward"
  | "runPreview"
  | "restart"
  | "stop"
  | "review"
  | "newTerminal"
  | "splitTerminal"
  | "killTerminal"
  | "welcome"
  | "about"
  | "shortcuts"
  | "share"
  | "export"
  | "agentMode"
  | "askMode"
  | "planMode";

type MenuItem = {
  id: string;
  label: string;
  shortcut?: string;
  action?: SparkMenuAction;
  disabled?: boolean;
  separator?: boolean;
};

type MenuDef = {
  id: string;
  label: string;
  items: MenuItem[];
};

type Props = {
  onAction: (action: SparkMenuAction) => void;
  canBack?: boolean;
  canForward?: boolean;
  explorerOpen?: boolean;
  onToggleExplorer?: () => void;
};

const MENUS: MenuDef[] = [
  {
    id: "file",
    label: "File",
    items: [
      { id: "new-text", label: "New Text File", shortcut: "Ctrl+N", action: "newTextFile" },
      { id: "new-project", label: "New Project", shortcut: "Ctrl+Shift+N", action: "newProject" },
      { id: "sep1", label: "", separator: true },
      { id: "open-zip", label: "Open Folder…", shortcut: "Ctrl+K Ctrl+O", action: "openZip" },
      { id: "open-recent", label: "Open Recent", shortcut: "Ctrl+R", action: "openRecent" },
      { id: "sep2", label: "", separator: true },
      { id: "save", label: "Save", shortcut: "Ctrl+S", action: "save" },
      { id: "save-all", label: "Save All", shortcut: "Ctrl+K S", action: "saveAll" },
      { id: "sep3", label: "", separator: true },
      { id: "share", label: "Share…", action: "share" },
      { id: "export", label: "Export to GitHub…", action: "export" },
      { id: "sep4", label: "", separator: true },
      { id: "prefs", label: "Preferences", shortcut: "Ctrl+,", action: "preferences" },
      { id: "close-ed", label: "Close Editor", shortcut: "Ctrl+F4", action: "closeEditor" },
      { id: "close-proj", label: "Close Folder", shortcut: "Ctrl+K F", action: "closeProject" },
    ],
  },
  {
    id: "edit",
    label: "Edit",
    items: [
      { id: "undo", label: "Undo", shortcut: "Ctrl+Z", action: "undo" },
      { id: "redo", label: "Redo", shortcut: "Ctrl+Y", action: "redo" },
      { id: "sep1", label: "", separator: true },
      { id: "cut", label: "Cut", shortcut: "Ctrl+X", action: "cut" },
      { id: "copy", label: "Copy", shortcut: "Ctrl+C", action: "copy" },
      { id: "paste", label: "Paste", shortcut: "Ctrl+V", action: "paste" },
      { id: "sep2", label: "", separator: true },
      { id: "find", label: "Find", shortcut: "Ctrl+F", action: "find" },
      { id: "replace", label: "Replace", shortcut: "Ctrl+H", action: "replace" },
      { id: "find-files", label: "Find in Files", shortcut: "Ctrl+Shift+F", action: "findInFiles" },
    ],
  },
  {
    id: "selection",
    label: "Selection",
    items: [
      { id: "select-all", label: "Select All", shortcut: "Ctrl+A", action: "selectAll" },
      { id: "dup", label: "Duplicate Selection", disabled: true },
      { id: "sep1", label: "", separator: true },
      { id: "add-cursor", label: "Add Cursor Above / Below", shortcut: "Ctrl+Alt+↑/↓", disabled: true },
      { id: "multi", label: "Select All Occurrences", shortcut: "Ctrl+Shift+L", disabled: true },
      { id: "column", label: "Column Selection Mode", disabled: true },
    ],
  },
  {
    id: "view",
    label: "View",
    items: [
      { id: "palette", label: "Command Palette…", shortcut: "Ctrl+Shift+P", action: "commandPalette" },
      { id: "sep1", label: "", separator: true },
      { id: "explorer", label: "Explorer", shortcut: "Ctrl+Shift+E", action: "explorer" },
      { id: "search", label: "Search", shortcut: "Ctrl+Shift+F", action: "findInFiles" },
      { id: "chat", label: "Chat", action: "chat" },
      { id: "sep2", label: "", separator: true },
      { id: "problems", label: "Problems", shortcut: "Ctrl+Shift+M", action: "problems" },
      { id: "output", label: "Output", shortcut: "Ctrl+Shift+U", action: "output" },
      { id: "debug", label: "Debug Console", shortcut: "Ctrl+Shift+Y", action: "debugConsole" },
      { id: "terminal", label: "Terminal", shortcut: "Ctrl+`", action: "terminal" },
      { id: "sep3", label: "", separator: true },
      { id: "editor", label: "Editor", action: "editor" },
      { id: "preview", label: "Preview", action: "preview" },
      { id: "fullscreen", label: "Toggle Full Screen", action: "fullscreen" },
    ],
  },
  {
    id: "go",
    label: "Go",
    items: [
      { id: "back", label: "Back", shortcut: "Alt+←", action: "back" },
      { id: "forward", label: "Forward", shortcut: "Alt+→", action: "forward" },
      { id: "sep1", label: "", separator: true },
      { id: "goto-file", label: "Go to File…", shortcut: "Ctrl+P", action: "goToFile" },
      { id: "goto-line", label: "Go to Line/Column…", shortcut: "Ctrl+G", action: "goToLine" },
      { id: "sep2", label: "", separator: true },
      { id: "def", label: "Go to Definition", shortcut: "F12", disabled: true },
      { id: "refs", label: "Go to References", shortcut: "Shift+F12", disabled: true },
      { id: "next-prob", label: "Next Problem", shortcut: "F8", action: "problems" },
    ],
  },
  {
    id: "run",
    label: "Run",
    items: [
      { id: "run", label: "Run Without Debugging", shortcut: "Ctrl+F5", action: "runPreview" },
      { id: "restart", label: "Restart", shortcut: "Ctrl+Shift+F5", action: "restart" },
      { id: "stop", label: "Stop", shortcut: "Shift+F5", action: "stop" },
      { id: "sep1", label: "", separator: true },
      { id: "review", label: "Review / Debug…", action: "review" },
      { id: "sep2", label: "", separator: true },
      { id: "step", label: "Step Over / Into / Out", disabled: true },
      { id: "bp", label: "Toggle Breakpoint", shortcut: "F9", disabled: true },
    ],
  },
  {
    id: "terminal",
    label: "Terminal",
    items: [
      { id: "new-term", label: "New Terminal", shortcut: "Ctrl+Shift+`", action: "newTerminal" },
      { id: "split", label: "Split Terminal", shortcut: "Ctrl+Shift+5", action: "splitTerminal" },
      { id: "kill", label: "Kill Terminal", action: "killTerminal" },
      { id: "sep1", label: "", separator: true },
      { id: "show", label: "Show Terminal", shortcut: "Ctrl+`", action: "terminal" },
      { id: "build", label: "Run Build Task", shortcut: "Ctrl+Shift+B", disabled: true },
    ],
  },
  {
    id: "help",
    label: "Help",
    items: [
      { id: "welcome", label: "Welcome", action: "welcome" },
      { id: "palette", label: "Show All Commands", action: "commandPalette" },
      { id: "shortcuts", label: "Keyboard Shortcuts Reference", action: "shortcuts" },
      { id: "sep1", label: "", separator: true },
      { id: "agent", label: "Agent Mode", action: "agentMode" },
      { id: "ask", label: "Ask Mode", action: "askMode" },
      { id: "plan", label: "Plan Mode", action: "planMode" },
      { id: "sep2", label: "", separator: true },
      { id: "about", label: "About Spark AI", action: "about" },
    ],
  },
];

function MenuDropdown({
  open,
  items,
  onPick,
}: {
  open: boolean;
  items: MenuItem[];
  onPick: (action: SparkMenuAction) => void;
}) {
  if (!open) return null;
  return (
    <div
      role="menu"
      className="absolute left-0 top-full z-[80] mt-0.5 min-w-[260px] py-1 rounded-md border border-[var(--spark-border)] bg-[var(--spark-bg-elevated)] shadow-[0_12px_40px_-8px_rgba(0,0,0,0.65)]"
    >
      {items.map((item) =>
        item.separator ? (
          <div key={item.id} className="my-1 h-px bg-[var(--spark-border-soft)]" />
        ) : (
          <button
            key={item.id}
            type="button"
            role="menuitem"
            disabled={item.disabled || !item.action}
            onClick={() => item.action && onPick(item.action)}
            className="w-full flex items-center justify-between gap-6 px-3 py-1.5 text-left text-[12px] text-[var(--spark-text)] hover:bg-white/[0.06] disabled:opacity-35 disabled:hover:bg-transparent disabled:cursor-default"
          >
            <span>{item.label}</span>
            {item.shortcut && (
              <span className="text-[10px] text-[var(--spark-text-faint)] whitespace-nowrap">
                {item.shortcut}
              </span>
            )}
          </button>
        )
      )}
    </div>
  );
}

export default function SparkIdeMenuBar({
  onAction,
  canBack = false,
  canForward = false,
  explorerOpen = true,
  onToggleExplorer,
}: Props) {
  const [openId, setOpenId] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openId) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpenId(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenId(null);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [openId]);

  const pick = (action: SparkMenuAction) => {
    setOpenId(null);
    onAction(action);
  };

  return (
    <div
      ref={rootRef}
      className="relative z-[80] flex items-center justify-between gap-2 h-8 px-2 shrink-0 border-b border-[var(--spark-border-soft)] bg-[#0c0e12] select-none"
    >
      <div className="flex items-center min-w-0 overflow-visible">
        {MENUS.map((menu) => (
          <div key={menu.id} className="relative">
            <button
              type="button"
              className={`px-2.5 h-7 text-[12px] rounded-sm transition-colors ${
                openId === menu.id
                  ? "bg-white/[0.08] text-[var(--spark-text)]"
                  : "text-[var(--spark-text-muted)] hover:text-[var(--spark-text)] hover:bg-white/[0.04]"
              }`}
              onClick={() => setOpenId((id) => (id === menu.id ? null : menu.id))}
              onMouseEnter={() => {
                if (openId) setOpenId(menu.id);
              }}
              aria-haspopup="menu"
              aria-expanded={openId === menu.id}
            >
              {menu.label}
            </button>
            <MenuDropdown
              open={openId === menu.id}
              items={menu.items}
              onPick={pick}
            />
          </div>
        ))}
      </div>

      <div className="flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          onClick={onToggleExplorer}
          className={`h-7 w-7 inline-flex items-center justify-center rounded-sm transition-colors ${
            explorerOpen
              ? "text-[var(--spark-text)] bg-white/[0.06]"
              : "text-[var(--spark-text-muted)] hover:text-[var(--spark-text)] hover:bg-white/[0.04]"
          }`}
          title={explorerOpen ? "Hide Explorer" : "Show Explorer"}
        >
          <PanelLeft className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onAction("back")}
          disabled={!canBack}
          className="h-7 w-7 inline-flex items-center justify-center rounded-sm text-[var(--spark-text-muted)] hover:text-[var(--spark-text)] hover:bg-white/[0.04] disabled:opacity-30"
          title="Go Back"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onAction("forward")}
          disabled={!canForward}
          className="h-7 w-7 inline-flex items-center justify-center rounded-sm text-[var(--spark-text-muted)] hover:text-[var(--spark-text)] hover:bg-white/[0.04] disabled:opacity-30"
          title="Go Forward"
        >
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

export function SparkAboutDialog({
  open,
  onClose,
  children,
}: {
  open: boolean;
  onClose: () => void;
  children?: ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="absolute inset-0 z-[90] flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-sm rounded-xl border border-[var(--spark-border)] bg-[var(--spark-bg-elevated)] p-5 shadow-xl">
        <h2 className="spark-display text-lg font-semibold text-[var(--spark-text)] mb-2">Spark AI</h2>
        <p className="text-sm text-[var(--spark-text-muted)] mb-4">
          Browser IDE: chat, editor, terminal, and preview in one workspace.
        </p>
        {children}
        <button
          type="button"
          onClick={onClose}
          className="mt-2 w-full h-9 rounded-lg bg-white/[0.08] text-sm text-[var(--spark-text)] hover:bg-white/[0.12]"
        >
          Close
        </button>
      </div>
    </div>
  );
}

"use client";

import { useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  FileCode2,
  Folder,
  FolderOpen,
  PanelLeftClose,
} from "lucide-react";

type UIFileNode = { type: "file"; name: string; originalPath: string };
type UIDirNode = {
  type: "directory";
  name: string;
  children: Record<string, UINode>;
};
type UINode = UIFileNode | UIDirNode;

export function buildUITree(files: Record<string, string>) {
  const root: Record<string, UINode> = {};
  for (const path of Object.keys(files)) {
    const parts = path.replace(/^\//, "").split("/");
    let current = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i];
      if (!current[part]) {
        current[part] = { type: "directory", name: part, children: {} };
      }
      current = (current[part] as UIDirNode).children;
    }
    const fileName = parts[parts.length - 1];
    current[fileName] = { type: "file", name: fileName, originalPath: path };
  }
  return root;
}

function FileTreeNode({
  node,
  level,
  selectedFile,
  onSelect,
  defaultExpanded = false,
}: {
  node: UINode;
  level: number;
  selectedFile: string | null;
  onSelect: (path: string) => void;
  defaultExpanded?: boolean;
}) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded || level === 0);

  if (node.type === "file") {
    const isSelected = selectedFile === node.originalPath;
    return (
      <button
        onClick={() => onSelect(node.originalPath)}
        title={node.originalPath}
        style={{ paddingLeft: `${level * 12 + 8}px` }}
        className={`flex items-center gap-1.5 w-full py-1 pr-3 text-[13px] text-left truncate transition-colors ${
          isSelected
            ? "bg-blue-500/10 text-blue-400 font-medium"
            : "text-gray-400 hover:bg-gray-800 hover:text-gray-200"
        }`}
      >
        <span className="w-4 h-4 shrink-0" />
        <FileCode2 className="w-3.5 h-3.5 shrink-0 opacity-70" />
        <span className="truncate">{node.name}</span>
      </button>
    );
  }

  const children = Object.values(node.children).sort((a, b) => {
    if (a.type === "directory" && b.type === "file") return -1;
    if (a.type === "file" && b.type === "directory") return 1;
    return a.name.localeCompare(b.name);
  });

  return (
    <div className="flex flex-col w-full">
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        style={{ paddingLeft: `${level * 12 + 8}px` }}
        className="flex items-center gap-1.5 w-full py-1 pr-3 text-[13px] text-left truncate transition-colors text-gray-300 hover:bg-gray-800 hover:text-white group"
      >
        <span className="w-4 h-4 flex items-center justify-center opacity-70 group-hover:opacity-100 shrink-0">
          {isExpanded ? (
            <ChevronDown className="w-3.5 h-3.5" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5" />
          )}
        </span>
        {isExpanded ? (
          <FolderOpen className="w-3.5 h-3.5 shrink-0 text-blue-400" />
        ) : (
          <Folder className="w-3.5 h-3.5 shrink-0 text-blue-400 opacity-80" />
        )}
        <span className="truncate font-medium">{node.name}</span>
      </button>
      {isExpanded && (
        <div className="flex flex-col w-full">
          {children.map((child) => (
            <FileTreeNode
              key={child.name}
              node={child}
              level={level + 1}
              selectedFile={selectedFile}
              onSelect={onSelect}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function FileTree({
  files,
  selectedFile,
  onSelect,
}: {
  files: Record<string, string>;
  selectedFile: string | null;
  onSelect: (path: string) => void;
}) {
  const tree = buildUITree(files);
  const rootNodes = Object.values(tree).sort((a, b) => {
    if (a.type === "directory" && b.type === "file") return -1;
    if (a.type === "file" && b.type === "directory") return 1;
    return a.name.localeCompare(b.name);
  });

  return (
    <div className="flex flex-col w-full pb-4">
      {rootNodes.map((node) => (
        <FileTreeNode
          key={node.name}
          node={node}
          level={0}
          selectedFile={selectedFile}
          onSelect={onSelect}
          defaultExpanded={true}
        />
      ))}
    </div>
  );
}

/** Explorer chrome + tree (Phase 12 extract from page.tsx). */
export function FileExplorer({
  files,
  selectedFile,
  onSelect,
  onClose,
}: {
  files: Record<string, string>;
  selectedFile: string | null;
  onSelect: (path: string) => void;
  onClose: () => void;
}) {
  return (
    <>
      <button
        type="button"
        className="md:hidden absolute inset-0 z-30 bg-black/50"
        aria-label="Close explorer"
        onClick={onClose}
      />
      <div className="absolute md:relative z-40 md:z-auto inset-y-0 left-0 w-[min(80vw,220px)] md:w-[220px] shrink-0 flex flex-col border-r border-[var(--spark-border-soft)] bg-[var(--spark-bg-panel)] h-full shadow-xl md:shadow-none">
        <div className="px-3 py-2 border-b border-[var(--spark-border-soft)] flex items-center justify-between gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--spark-text-faint)]">
            Explorer
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[var(--spark-text-faint)] hover:text-[var(--spark-text)] hover:bg-white/[0.06] rounded transition-colors"
            title="Hide explorer"
            aria-label="Hide explorer"
          >
            <PanelLeftClose className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto custom-scrollbar py-1">
          <FileTree files={files} selectedFile={selectedFile} onSelect={onSelect} />
        </div>
      </div>
    </>
  );
}

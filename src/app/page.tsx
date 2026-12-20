/* eslint-disable @next/next/no-img-element */
"use client";

import { useState, useEffect, useRef, Suspense } from "react";
import { WebContainer } from "@webcontainer/api";
import 'xterm/css/xterm.css';
import type { Terminal } from 'xterm';
import type { FitAddon } from 'xterm-addon-fit';
import Editor from "@monaco-editor/react";
import { useRouter } from "next/navigation";
import {
  Loader2, Wand2, Box, Code, Eye,
  RefreshCw, Maximize, Minimize, Settings, X, History, MoreVertical,
  Edit2, Pin, Trash2, Check, ChevronLeft, ChevronUp, ArrowUp, Plus, Upload, Bot, ChevronDown, FileArchive, AlertTriangle, Github, Mic, Image as ImageIcon, FileCode2, Square, RotateCcw,
  Share2, Copy, CheckCheck, Inbox, ShieldAlert, Terminal as TerminalIcon, Bug, Paperclip,
  SquareSplitVertical, MoreHorizontal, ExternalLink, PanelRightClose, PanelRightOpen, Files,
  PanelLeftClose, PanelLeft, Monitor, Smartphone, Tablet, Rocket
} from "lucide-react";
import { useAuth, SignInButton, SignUpButton, UserButton, useUser } from "@clerk/nextjs";
import type Pusher from "pusher-js";
import type { Channel } from "pusher-js";
import SparkIdeMenuBar, {
  SparkAboutDialog,
  type SparkMenuAction,
} from "@/components/SparkIdeMenuBar";
import { sanitizeAndPrepareFiles } from "@/lib/sanitizeFiles";
import { parseGenerateStream, visibleStreamText } from "@/lib/streamParser";
import {
  convertToFileSystemTree,
  getFsSnapshot,
  applyFsDiff,
} from "@/lib/webcontainerFs";
import {
  createTerminalErrorCapture,
  looksLikeCompileError,
} from "@/lib/terminalErrors";
import {
  parseReviewText,
  isChatDebugFixIntent,
  extractReviewFromChat,
} from "@/lib/agents/debugFindings";
import { extractPlotFromText } from "@/lib/agents/plotFormat";
import { extractThinking } from "@/lib/agents/thinking";
import type { AgentMode, ArchitecturePlot } from "@/lib/agents/types";
import {
  JS_PRESETS,
  resolveProjectProfile,
  detectProfileFromFiles,
  formatRunGuidance,
  bootFrameworkId,
  type StackSelectionMode,
  type ProjectProfile,
} from "@/lib/projectProfile";
import {
  AgentStepTimeline,
  ContinueBanner,
  DebugChecklist,
  PlanCard,
  parseDebugChecklist,
  renderProse,
  splitAgentAndProse,
  stripDebugChecklist,
} from "@/components/sparkRunUi";
import { FileExplorer } from "@/components/ide/FileExplorer";
import { PatchReviewModal } from "@/components/ide/PatchReviewModal";
import { GoToFileModal } from "@/components/ide/GoToFileModal";
import { NonWcPreviewPanel } from "@/components/ide/NonWcPreviewPanel";
import { computePatchSet, type PatchSet } from "@/lib/patchReview";
import {
  DEFAULT_PROJECT_PREFS,
  makeCheckpointId,
  normalizeCheckpoints,
  normalizeProjectPrefs,
  pushCheckpoint,
  type ProjectCheckpoint,
  type ProjectPrefs,
} from "@/lib/projectMemory";
import { getStarter, listStarters } from "@/lib/starters";
import {
  DEFAULT_BRIDGE_URL,
  type RuntimeBridgeSession,
} from "@/lib/runtimeBridge";
import { buildProjectZip, downloadBlob } from "@/lib/exportZip";
import {
  guessStackBlitzTemplate,
  projectHasPackageJson,
  toStackBlitzFiles,
  openInCodesandbox,
} from "@/lib/openExternalSandbox";
import {
  buildProductionChecklist,
  type ProductionChecklistResult,
} from "@/lib/productionChecklist";
import { messageFromApiFailure } from "@/lib/apiErrorMessage";

interface ISpeechRecognitionEvent {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      length: number;
      [index: number]: {
        transcript: string;
      };
    };
  };
}

interface ISpeechRecognitionErrorEvent {
  error: string;
}

interface ISpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  onstart: (() => void) | null;
  onresult: ((event: ISpeechRecognitionEvent) => void) | null;
  onerror: ((event: ISpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
}

interface IWindow extends Window {
  SpeechRecognition?: new () => ISpeechRecognition;
  webkitSpeechRecognition?: new () => ISpeechRecognition;
}

type ProjectFiles = Record<string, string>;

type Message = {
  id?: string;
  role: "user" | "assistant";
  content: string;
  image?: string;
  images?: string[];
  fileSnapshot?: ProjectFiles;
  thinking?: string;
};

type ChatSession = {
  id: string;
  title: string;
  messages: Message[];
  framework: string;
  /** Stack picker mode when the project was saved (auto / preset / custom). */
  stackMode?: StackSelectionMode;
  /** Free-form custom stack string when stackMode === "custom". */
  customStack?: string;
  files: ProjectFiles;
  isPinned: boolean;
  isDeleted?: boolean;
  isShared?: boolean;
  collaborators?: { email: string; role: string }[];
  userId?: string;
  timestamp: number;
  prompt?: string;
  /** Phase 10 — cloud optimistic concurrency */
  revision?: number;
  /** Phase 13 — per-project memory (not Hive) */
  prefs?: ProjectPrefs;
  /** Phase 13 — named restores (beyond rewind) */
  checkpoints?: ProjectCheckpoint[];
};

const generateUniqueId = () => {
  return `chat_${Date.now()}_${Math.random().toString(36).substring(2, 11)}`;
};

const ThinkingBlock = ({
  thinking,
  expanded,
  onToggle,
}: {
  thinking: string;
  expanded: boolean;
  onToggle: () => void;
}) => {
  if (!thinking.trim()) return null;
  const secs = Math.max(1, Math.round(thinking.length / 180));
  return (
    <div className="mb-3 rounded-xl border border-violet-500/20 bg-violet-500/5 overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        className="w-full flex items-center justify-between px-3 py-2 text-left text-[11px] font-semibold text-violet-300/90 hover:bg-violet-500/10"
      >
        <span>{expanded ? `Thinking · ~${secs}s` : "Thinking"}</span>
        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${expanded ? "rotate-180" : ""}`} />
      </button>
      {expanded && (
        <div className="px-3 pb-3 text-[12px] text-violet-100/70 whitespace-pre-wrap border-t border-violet-500/10 pt-2">
          {thinking.replace(/<<<SPARK_THINKING>>>|<<<END_SPARK_THINKING>>>/g, "").trim()}
        </div>
      )}
    </div>
  );
};

const renderMessage = (content: string, opts?: { live?: boolean }) => {
  const { thinking, rest } = extractThinking(content);
  const body = rest || content;
  const live = !!opts?.live || /▍\s*$/.test(body);
  const cleanedBody = body.replace(/\s*▍\s*$/, "");
  const { agentText, prose } = splitAgentAndProse(cleanedBody);
  const checklist = parseDebugChecklist(prose);
  const proseNoChecklist = stripDebugChecklist(prose);
  const parts = proseNoChecklist.split(/```([\s\S]*?)```/g);

  const nodes = parts.map((part, index) => {
    if (index % 2 === 1) {
      const lines = part.split("\n");
      const code = lines.slice(1).join("\n").trim() || part;
      return (
        <div
          key={index}
          className="my-4 bg-[#0a0a0a] border border-gray-700/60 rounded-xl p-4 font-mono text-[13px] leading-relaxed overflow-x-auto text-emerald-400 shadow-[inset_0_2px_10px_rgba(0,0,0,0.2)]"
        >
          <pre>{code}</pre>
        </div>
      );
    }
    return renderProse(part, `p${index}`);
  });

  return (
    <>
      {thinking ? (
        <div className="mb-3 rounded-xl border border-violet-500/20 bg-violet-500/5 px-3 py-2 text-[12px] text-violet-100/70 whitespace-pre-wrap">
          <div className="text-[11px] font-semibold text-violet-300/90 mb-1">Thinking</div>
          {thinking}
        </div>
      ) : null}
      {agentText ? (
        <AgentStepTimeline text={agentText} live={live} keyPrefix="msg-steps" />
      ) : null}
      {nodes}
      {live ? <span className="text-blue-400 animate-pulse"> ▍</span> : null}
      <DebugChecklist items={checklist} />
    </>
  );
};

/* File explorer extracted to @/components/ide/FileExplorer */

function HomeContent() {
  const { userId, isLoaded } = useAuth();
  const { user } = useUser();
  const router = useRouter();
  const [isGuest, setIsGuest] = useState(false);
  /** Phase 10 — cloud Mongo / sync status for signed-in users */
  const [cloudSync, setCloudSync] = useState<
    "unknown" | "ok" | "offline" | "error" | "conflict"
  >("unknown");
  const [cloudSyncMessage, setCloudSyncMessage] = useState<string>("");
  const [pusherStatus, setPusherStatus] = useState<
    "idle" | "connected" | "disconnected" | "failed"
  >("idle");
  const [presenceCount, setPresenceCount] = useState(0);

  const [messages, setMessages] = useState<Message[]>([]);
  const [inputPrompt, setInputPrompt] = useState("");

  const [attachedImages, setAttachedImages] = useState<string[]>([]);

  const [loading, setLoading] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [isEnhancing, setIsEnhancing] = useState(false);
  /** Compile/runtime errors collected from preview + terminal for Fix with AI */
  const [runtimeErrors, setRuntimeErrors] = useState<string[]>([]);
  const runtimeErrorsRef = useRef<string[]>([]);
  runtimeErrorsRef.current = runtimeErrors;

  const [isGeneratingRemote, setIsGeneratingRemote] = useState(false);
  const [isArchitectingRemote, setIsArchitectingRemote] = useState(false);
  const [isRefactoringRemote, setIsRefactoringRemote] = useState(false);

  const [files, setFiles] = useState<ProjectFiles | null>(null);
  const [activeView, setActiveView] = useState<'code' | 'preview'>('code');
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [openTabs, setOpenTabs] = useState<string[]>([]);
  const [goToFileOpen, setGoToFileOpen] = useState(false);
  const [previewDevice, setPreviewDevice] = useState<"full" | "tablet" | "mobile">("full");
  const [pendingPatchReview, setPendingPatchReview] = useState<{
    patchSet: PatchSet;
    cleanData: ProjectFiles;
    destroyPaths: string[];
    isUpdateMode: boolean;
  } | null>(null);
  const [autoApplyPatches, setAutoApplyPatches] = useState(false);
  const [navHistory, setNavHistory] = useState<string[]>([]);
  const [navIndex, setNavIndex] = useState(-1);
  const navSilentRef = useRef(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  useEffect(() => {
    if (files && !selectedFile) {
      const defaultFile = Object.keys(files).find(f => f.includes('page.tsx') || f.includes('App.tsx') || f.includes('index.tsx') || f.includes('index.html')) || Object.keys(files)[0];
      setSelectedFile(defaultFile || null);
    }
  }, [files, selectedFile]);

  useEffect(() => {
    if (!selectedFile) return;
    setOpenTabs((tabs) =>
      tabs.includes(selectedFile) ? tabs : [...tabs, selectedFile].slice(-12)
    );
  }, [selectedFile]);

  useEffect(() => {
    if (!files) {
      setOpenTabs([]);
      return;
    }
    setOpenTabs((tabs) => tabs.filter((t) => Object.prototype.hasOwnProperty.call(files, t)));
  }, [files]);

  useEffect(() => {
    if (!selectedFile || navSilentRef.current) {
      navSilentRef.current = false;
      return;
    }
    setNavHistory((prev) => {
      const trimmed = prev.slice(0, navIndex + 1);
      if (trimmed[trimmed.length - 1] === selectedFile) return trimmed;
      const next = [...trimmed, selectedFile].slice(-40);
      setNavIndex(next.length - 1);
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFile]);

  const pendingEdits = useRef<Record<string, string>>({});
  const editorSyncTimer = useRef<NodeJS.Timeout | null>(null);
  const isCopilotRegistered = useRef(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const monacoEditorRef = useRef<any>(null);

  // Monaco editor typings are intentionally loose here (inline completions API).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const handleEditorDidMount = (editor: any, monaco: any) => {
    monacoEditorRef.current = editor;
    monaco.languages.typescript.typescriptDefaults.setCompilerOptions({
      ...monaco.languages.typescript.typescriptDefaults.getCompilerOptions(),
      jsx: monaco.languages.typescript.JsxEmit?.React || 2,
      allowNonTsExtensions: true,
      target: monaco.languages.typescript.ScriptTarget?.ESNext || 99,
      moduleResolution: monaco.languages.typescript.ModuleResolutionKind?.NodeJs || 2
    });

    monaco.languages.typescript.typescriptDefaults.setDiagnosticsOptions({
      noSemanticValidation: true,
      noSyntaxValidation: false,
    });

    if (isCopilotRegistered.current) return;
    isCopilotRegistered.current = true;

    let debounceTimer: NodeJS.Timeout;

    monaco.languages.registerInlineCompletionsProvider('*', {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      provideInlineCompletions: async (model: any, position: any, context: any, token: any) => {
        if (context.triggerKind === 0 /* Invoke */ || context.triggerKind === 1 /* Automatic */) {
          
          return new Promise<{ items: unknown[] }>((resolve) => {
            if (debounceTimer) clearTimeout(debounceTimer);
            
            debounceTimer = setTimeout(async () => {
              if (token.isCancellationRequested) {
                return resolve({ items: [] });
              }

              const prefix = model.getValueInRange({
                startLineNumber: 1,
                startColumn: 1,
                endLineNumber: position.lineNumber,
                endColumn: position.column
              });

              const suffix = model.getValueInRange({
                startLineNumber: position.lineNumber,
                startColumn: position.column,
                endLineNumber: model.getLineCount(),
                endColumn: model.getLineMaxColumn(model.getLineCount())
              });

              if (prefix.trim().length < 5) return resolve({ items: [] });

              try {
                const res = await fetch('/api/copilot', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ prefix, suffix })
                });
                
                if (!res.ok) return resolve({ items: [] });
                
                const data = await res.json();
                if (data.completion) {
                  resolve({
                    items: [{
                      insertText: data.completion,
                      range: new monaco.Range(
                        position.lineNumber,
                        position.column,
                        position.lineNumber,
                        position.column
                      )
                    }]
                  });
                } else {
                  resolve({ items: [] });
                }
              } catch {
                resolve({ items: [] });
              }
            }, 300);
          });
        }
        return { items: [] };
      },
      freeInlineCompletions: () => {}
    });
  };

  const handleEditorChange = (path: string, content: string) => {
    setFiles(prev => prev ? { ...prev, [path]: content } : null);
    
    pendingEdits.current[path] = content;
    if (editorSyncTimer.current) clearTimeout(editorSyncTimer.current);
    
    editorSyncTimer.current = setTimeout(async () => {
      if (vmRef.current && Object.keys(pendingEdits.current).length > 0) {
        await applyFsDiff(vmRef.current, {
          create: pendingEdits.current,
          destroy: []
        });
        pendingEdits.current = {};
      }
    }, 1000);
  };
  const [error, setError] = useState<string | null>(null);

  const [previewKey, setPreviewKey] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [chatCollapsed, setChatCollapsed] = useState(false);
  const [explorerOpen, setExplorerOpen] = useState(true);
  const [chatFilesMenuOpen, setChatFilesMenuOpen] = useState(false);
  const chatFilesMenuRef = useRef<HTMLDivElement>(null);
  const [framework, setFramework] = useState("nextjs");
  const [frameworkMenuOpen, setFrameworkMenuOpen] = useState(false);
  const [stackMode, setStackMode] = useState<StackSelectionMode>("preset");
  const [customStack, setCustomStack] = useState("");
  const [agentMode, setAgentMode] = useState<AgentMode>("auto");
  const [agentModeMenuOpen, setAgentModeMenuOpen] = useState(false);
  const [pendingPlot, setPendingPlot] = useState<ArchitecturePlot | null>(null);
  const [planCardExpanded, setPlanCardExpanded] = useState(true);
  const [thinkingExpanded, setThinkingExpanded] = useState<Record<string, boolean>>({});
  const [continueState, setContinueState] = useState<{
    prompt: string;
    agentMode: AgentMode;
    mode?: "fix" | "debug";
    reviewText?: string;
    runtimeErrors?: string[];
    seedPlot?: ArchitecturePlot | null;
  } | null>(null);

  const activeProfile: ProjectProfile = resolveProjectProfile({
    mode: stackMode,
    presetId: framework,
    customStack,
    prompt: inputPrompt,
    files,
  });
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isCheckpointOpen, setIsCheckpointOpen] = useState(false);
  const [checkpointName, setCheckpointName] = useState("");
  const [isShipOpen, setIsShipOpen] = useState(false);
  const [shipChecklist, setShipChecklist] =
    useState<ProductionChecklistResult | null>(null);
  const [prefsDraft, setPrefsDraft] = useState<ProjectPrefs>({ ...DEFAULT_PROJECT_PREFS });
  const [runtimeBridge, setRuntimeBridge] = useState<RuntimeBridgeSession>({
    status: "disconnected",
    baseUrl: DEFAULT_BRIDGE_URL,
    previewUrl: null,
  });
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [attachmentMenuOpen, setAttachmentMenuOpen] = useState(false);
  const [overwriteWarningOpen, setOverwriteWarningOpen] = useState(false);
  const [pendingGenerateOptions, setPendingGenerateOptions] = useState<{ overrideMessages?: Message[], overridePrompt?: string, overrideFramework?: string } | null>(null);
  const [customApiKey, setCustomApiKey] = useState("");

  const [history, setHistory] = useState<ChatSession[]>([]);
  const [currentChatId, setCurrentChatId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'workspace' | 'history' | 'trash' | 'shared'>('workspace');
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [editingChatId, setEditingChatId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [selectedChatIds, setSelectedChatIds] = useState<Set<string>>(new Set());

  const [abortController, setAbortController] = useState<AbortController | null>(null);
  const [editingMsgIndex, setEditingMsgIndex] = useState<number | null>(null);
  const [editMsgContent, setEditMsgContent] = useState("");

  const [isGithubModalOpen, setIsGithubModalOpen] = useState(false);
  const [githubToken, setGithubToken] = useState("");
  const [githubRepoName, setGithubRepoName] = useState("");
  const [isExporting, setIsExporting] = useState(false);

  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);

  const [inviteEmail, setInviteEmail] = useState("");
  const [isInviting, setIsInviting] = useState(false);
  const [updatingCollab, setUpdatingCollab] = useState<string | null>(null);

  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<ISpeechRecognition | null>(null);

  const [mentionOpen, setMentionOpen] = useState(false);
  const [mentionQuery, setMentionQuery] = useState("");
  const [mentionIndex, setMentionIndex] = useState(0);

  const [mismatchData, setMismatchData] = useState<{ target: string, prompt: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ type: 'single' | 'all', id?: string } | null>(null);

  const [isDebugOpen, setIsDebugOpen] = useState(false);
  const [debugReviewText, setDebugReviewText] = useState("");
  /** After a successful Fix apply, arm one automatic re-fix if errors return. */
  const autoFixArmedRef = useRef(false);
  const handleGenerateRef = useRef<
    ((options?: Record<string, unknown>) => void | Promise<void>) | null
  >(null);
  /** Phase 7: confirm before saving auto-learned Hive rules */
  const [pendingHiveRules, setPendingHiveRules] = useState<string[]>([]);
  /** Phase 7: confirm before auto-installing a missing npm package */
  const [pendingDepInstall, setPendingDepInstall] = useState<string | null>(null);

  const activeChat = history.find(h => h.id === currentChatId);
  const userEmail = user?.emailAddresses[0]?.emailAddress?.toLowerCase();
  const isOwner = !activeChat?.userId || activeChat.userId === userId;
  const isEditor = activeChat?.collaborators?.some(c => c.email === userEmail && c.role === 'editor');
  const isReadOnly = Boolean(currentChatId && !isOwner && !isEditor);



  // WebContainer FS poller — terminal errors + missing-dep prompts (Phase 7: no zero-click install)
  useEffect(() => {
    const interval = setInterval(async () => {
      if (!vmRef.current) return;
      try {
        const fsSnapshot = await getFsSnapshot(vmRef.current);
        
        if (fsSnapshot && fsSnapshot['.spark_error.log']) {
          const errContent = fsSnapshot['.spark_error.log'];
          if (errContent) {
            // Phase 7: detect missing deps — prompt user (no zero-click install)
            let missingPackage: string | null = null;
            const webpackMatch = errContent.match(/Module not found: Can't resolve '([^']+)'/i);
            const viteMatch = errContent.match(/Failed to resolve import "([^"]+)"/i);
            const nodeMatch = errContent.match(/Cannot find module '([^']+)'/i);
            const pkgMatch = errContent.match(/Cannot find package '([^']+)'/i);

            if (webpackMatch) missingPackage = webpackMatch[1]!.split('/')[0]!;
            else if (viteMatch) missingPackage = viteMatch[1]!.split('/')[0]!;
            else if (nodeMatch) missingPackage = nodeMatch[1]!.split('/')[0]!;
            else if (pkgMatch) missingPackage = pkgMatch[1]!.split('/')[0]!;

            if (
              missingPackage &&
              !missingPackage.startsWith('.') &&
              !missingPackage.startsWith('/')
            ) {
              const currentPkgStr =
                filesRef.current?.['/package.json'] || filesRef.current?.['package.json'];
              if (currentPkgStr) {
                try {
                  const pkg = JSON.parse(currentPkgStr);
                  pkg.dependencies = pkg.dependencies || {};
                  if (!pkg.dependencies[missingPackage]) {
                    setPendingDepInstall(missingPackage);
                  }
                } catch {
                  /* ignore */
                }
              }
            }

            // Capture for Fix with AI (Phase 1)
            const trimmed = errContent.trim().slice(-4000);
            if (trimmed) {
              setRuntimeErrors((prev) => {
                if (prev.some((p) => p === trimmed || p.includes(trimmed.slice(0, 120)))) {
                  return prev;
                }
                return [...prev.slice(-4), trimmed];
              });
            }

            // 🚀 2. FALLBACK: If not an import error, or 15s have passed and it's still broken
            console.error("TERMINAL COMPILATION ERROR:\n" + errContent);
            await applyFsDiff(vmRef.current, { create: {}, destroy: ['.spark_error.log'] });
          }
        }
      } catch {
        // Silently ignore SDK sync errors
      }
    }, 1500);

    return () => clearInterval(interval);
  }, []);

  // Preview iframe runtime errors (injected by sanitize layout script)
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      // Only accept errors from same-origin or WebContainer preview frames
      const origin = String(event.origin || "");
      const okOrigin =
        origin === window.location.origin ||
        /\.webcontainer-api\.io$/i.test(origin) ||
        /\.webcontainer\.io$/i.test(origin) ||
        origin === "null"; // sandboxed blob/srcdoc frames
      if (!okOrigin) return;

      const data = event.data;
      if (!data || data.type !== "SPARK_RUNTIME_ERROR") return;
      const msg = String(data.message || "Unknown runtime error").trim();
      if (!msg || msg.length < 3) return;
      setRuntimeErrors((prev) => {
        if (prev.some((p) => p.includes(msg) || msg.includes(p.slice(0, 80)))) return prev;
        return [...prev.slice(-4), msg.slice(0, 2000)];
      });
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [wcError, setWcError] = useState<string | null>(null);
  const [previewStatus, setPreviewStatus] = useState<
    "idle" | "booting" | "installing" | "starting" | "ready" | "error"
  >("idle");
  const [isTerminalOpen, setIsTerminalOpen] = useState(true);
  const [terminalHeight, setTerminalHeight] = useState(256);
  const [terminalMaximized, setTerminalMaximized] = useState(false);
  const [terminalMenuOpen, setTerminalMenuOpen] = useState(false);
  const [shellMenuOpen, setShellMenuOpen] = useState(false);
  const [newTermMenuOpen, setNewTermMenuOpen] = useState(false);
  const [shellLabel, setShellLabel] = useState("node");
  const [panelTab, setPanelTab] = useState<
    "problems" | "output" | "debug" | "terminal" | "ports"
  >("terminal");
  const [outputLogs, setOutputLogs] = useState<string[]>([]);
  const terminalRef = useRef<Terminal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const terminalContainerRef = useRef<HTMLDivElement>(null);
  const terminalInputRef = useRef<{ dispose: () => void } | null>(null);
  const shellProcessRef = useRef<{ kill: () => void } | null>(null);
  const shellWriterRef = useRef<WritableStreamDefaultWriter<string> | null>(null);
  const devProcessRef = useRef<{ kill: () => void } | null>(null);
  const bootGenerationRef = useRef(0);
  const previewRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  previewUrlRef.current = previewUrl;
  const installedPkgHashRef = useRef<string | null>(null);
  /** Captures npm run dev compile tails → `.spark_error.log` for the Phase 1 poller. */
  const terminalErrorCaptureRef = useRef<ReturnType<
    typeof createTerminalErrorCapture
  > | null>(null);

  const pushOutputLog = (line: string) => {
    const stamp = new Date().toLocaleTimeString();
    setOutputLogs((prev) => [...prev.slice(-200), `[${stamp}] ${line}`]);
  };

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const vmRef = useRef<WebContainer | null>(null);
  const serverReadyBoundRef = useRef(false);
  const filesRef = useRef<ProjectFiles | null>(null);
  filesRef.current = files;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageAttachRef = useRef<HTMLInputElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleSecretKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        router.push('/admin');
      }
    };
    window.addEventListener('keydown', handleSecretKey);
    return () => window.removeEventListener('keydown', handleSecretKey);
  }, [router]);

  const fetchHistory = async (syncChatId?: string) => {
    if (!userId) {
      const savedHistory = localStorage.getItem("spark_chat_history");
      if (savedHistory) {
        try {
          let parsedHistory = JSON.parse(savedHistory) as ChatSession[];
          let hasDuplicates = false;
          const seenIds = new Set<string>();

          parsedHistory = parsedHistory.map(chat => {
            if (seenIds.has(chat.id)) {
              hasDuplicates = true;
              return { ...chat, id: generateUniqueId() };
            }
            seenIds.add(chat.id);
            return chat;
          });

          setHistory(parsedHistory);
          if (hasDuplicates) localStorage.setItem("spark_chat_history", JSON.stringify(parsedHistory));

          if (syncChatId) {
            const current = parsedHistory.find(h => h.id === syncChatId);
            if (current) {
              setMessages(current.messages);
              setFramework(current.framework);
              if (current.stackMode === "auto" || current.stackMode === "preset" || current.stackMode === "custom") {
                setStackMode(current.stackMode);
              }
              if (typeof current.customStack === "string") setCustomStack(current.customStack);
              setPrefsDraft(normalizeProjectPrefs(current.prefs));
              const prevFilesStr = JSON.stringify(filesRef.current || {});
              const newFilesStr = JSON.stringify(current.files || {});

              setFiles(current.files);

              if (prevFilesStr !== newFilesStr) {
                setPreviewKey(prev => prev + 1);
              }
            }
          }
        } catch {
          // Ignored
        }
      }
      return;
    }

    try {
      const res = await fetch("/api/history/load", { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      if (Array.isArray(data)) {
        setHistory(data);
        if (syncChatId) {
          const current = data.find((h: ChatSession) => h.id === syncChatId);
          if (current) {
            setMessages(current.messages);
            setFramework(current.framework);
            if (current.stackMode === "auto" || current.stackMode === "preset" || current.stackMode === "custom") {
              setStackMode(current.stackMode);
            }
            if (typeof current.customStack === "string") setCustomStack(current.customStack);
            setPrefsDraft(normalizeProjectPrefs(current.prefs));

            // Only reboot the container if the code files ACTUALLY changed
            const prevFilesStr = JSON.stringify(filesRef.current || {});
            const newFilesStr = JSON.stringify(current.files || {});

            setFiles(current.files);

            if (prevFilesStr !== newFilesStr) {
              setPreviewKey(prev => prev + 1);
            }
          }
        }
      }
    } catch {
      console.warn("Background sync paused: Could not load history right now.");
      if (userId) {
        setCloudSync("offline");
        setCloudSyncMessage(
          "Could not load cloud history. Check Mongo Atlas connectivity."
        );
        // Restore last offline snapshot or per-chat backups
        try {
          const snap = localStorage.getItem("spark_signed_in_offline_history");
          if (snap) {
            const parsed = JSON.parse(snap) as ChatSession[];
            if (Array.isArray(parsed) && parsed.length) {
              setHistory(parsed);
              if (syncChatId) {
                const current = parsed.find((h) => h.id === syncChatId);
                if (current) {
                  setMessages(current.messages);
                  setFiles(current.files);
                }
              }
              return;
            }
          }
        } catch {
          /* ignore */
        }
      }
    }
  };

  useEffect(() => {
    const savedKey = localStorage.getItem("spark_custom_api_key");
    if (savedKey) setCustomApiKey(savedKey);

    const savedGithubToken = localStorage.getItem("spark_github_token");
    if (savedGithubToken) setGithubToken(savedGithubToken);

    fetchHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  useEffect(() => {
    if (!chatFilesMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (chatFilesMenuRef.current && !chatFilesMenuRef.current.contains(target)) {
        setChatFilesMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [chatFilesMenuOpen]);

  useEffect(() => {
    if (!files) return;
    const onKey = (e: KeyboardEvent) => {
      const meta = e.ctrlKey || e.metaKey;
      if (meta && e.shiftKey && e.key.toLowerCase() === "p") {
        e.preventDefault();
        setCommandPaletteOpen(true);
        return;
      }
      if (meta && !e.shiftKey && e.key.toLowerCase() === "p") {
        e.preventDefault();
        setGoToFileOpen(true);
        return;
      }
      if (meta && e.shiftKey && e.key.toLowerCase() === "e") {
        e.preventDefault();
        setExplorerOpen(true);
        setActiveView("code");
        return;
      }
      if (meta && e.key === "`") {
        e.preventDefault();
        setIsTerminalOpen((v) => !v);
        setPanelTab("terminal");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [files]);

  useEffect(() => {
    if (!currentChatId || !userId) return;

    let pusherClient: Pusher | null = null;
    let pusherChannel: Channel | null = null;
    let onStateChange: ((states: { current: string }) => void) | null = null;
    let unsubPresence: (() => void) | null = null;

    import("@/lib/pusher").then(({ getPusherClient, subscribeProjectPresence }) => {
      pusherClient = getPusherClient();
      onStateChange = (states: { current: string }) => {
        const s = states.current;
        if (s === "connected") setPusherStatus("connected");
        else if (s === "unavailable" || s === "failed") setPusherStatus("failed");
        else if (s === "disconnected") setPusherStatus("disconnected");
      };
      pusherClient.connection.bind("state_change", onStateChange);
      if (pusherClient.connection.state === "connected") setPusherStatus("connected");

      pusherChannel = pusherClient.subscribe(`project-${currentChatId}`);
      pusherChannel.bind("pusher:subscription_error", () => {
        setPusherStatus("failed");
      });

      pusherChannel.bind('typing', (data: { mode?: string } | null | undefined) => {
        const mode = data?.mode || 'chat';
        if (mode === 'architect') setIsArchitectingRemote(true);
        else if (mode === 'refactor') setIsRefactoringRemote(true);
        else setIsGeneratingRemote(true);
      });

      pusherChannel.bind('update', () => {
        setIsGeneratingRemote(false);
        setIsArchitectingRemote(false);
        setIsRefactoringRemote(false);
        fetchHistory(currentChatId);
      });

      // Presence: who’s online on this project (requires Pusher presence enabled)
      try {
        unsubPresence = subscribeProjectPresence(currentChatId, (n) =>
          setPresenceCount(n)
        );
      } catch {
        /* presence optional if auth/cluster not configured */
      }
    });

    return () => {
      unsubPresence?.();
      setPresenceCount(0);
      if (pusherClient && onStateChange) {
        try {
          pusherClient.connection.unbind("state_change", onStateChange);
        } catch {
          /* ignore */
        }
      }
      if (pusherClient && pusherChannel) {
        pusherChannel.unbind_all();
        pusherClient.unsubscribe(`project-${currentChatId}`);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentChatId, userId]);

  // Phase 10 — Mongo health for signed-in users
  useEffect(() => {
    if (!userId) {
      setCloudSync("unknown");
      setCloudSyncMessage("");
      return;
    }
    let cancelled = false;
    const probe = async () => {
      try {
        const res = await fetch("/api/health/mongo", { cache: "no-store" });
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (res.ok && data.ok) {
          setCloudSync((prev) => {
            if (prev === "conflict") return prev;
            setCloudSyncMessage("");
            return "ok";
          });
        } else {
          setCloudSync("offline");
          setCloudSyncMessage(
            typeof data.message === "string"
              ? data.message
              : "Cloud database unreachable. Working with local backups."
          );
        }
      } catch {
        if (!cancelled) {
          setCloudSync("offline");
          setCloudSyncMessage(
            "Cloud database unreachable. Check network / Atlas IP whitelist."
          );
        }
      }
    };
    void probe();
    const t = setInterval(probe, 60_000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [userId]);

  useEffect(() => {
    if (chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, loading, isUpdating, isStreaming]);

  const saveApiKey = (key: string) => {
    setCustomApiKey(key);
    localStorage.setItem("spark_custom_api_key", key);
  };

  const saveGithubToken = (key: string) => {
    setGithubToken(key);
    localStorage.setItem("spark_github_token", key);
  };

  const saveHistory = (newHistory: ChatSession[], chatToSave?: ChatSession) => {
    setHistory(newHistory);

    if (!userId) {
      try {
        localStorage.setItem("spark_chat_history", JSON.stringify(newHistory));
      } catch {
        console.warn("Storage Quota Exceeded.");
      }
      return;
    }

    if (!chatToSave) return;

    // Optimistic local backup while cloud sync runs
    try {
      localStorage.setItem(
        `spark_cloud_backup_${chatToSave.id}`,
        JSON.stringify(chatToSave)
      );
    } catch {
      /* ignore quota */
    }

    // Prefer explicit revision on the payload; else the pre-update history entry.
    // Do not read from newHistory — callers often overwrite the session without revision,
    // which would fall back to 0 and 409 against the real cloud revision.
    const revision =
      typeof chatToSave.revision === "number"
        ? chatToSave.revision
        : history.find((h) => h.id === chatToSave.id)?.revision ?? 0;
    // Plain JSON only — strip Mongoose lean leftovers that can break serialization
    const payload = {
      id: chatToSave.id,
      title: chatToSave.title,
      timestamp: chatToSave.timestamp,
      messages: chatToSave.messages,
      framework: chatToSave.framework,
      stackMode: chatToSave.stackMode,
      customStack: chatToSave.customStack,
      files: chatToSave.files,
      isPinned: chatToSave.isPinned,
      isDeleted: chatToSave.isDeleted,
      revision,
      prefs: chatToSave.prefs ?? DEFAULT_PROJECT_PREFS,
      checkpoints: chatToSave.checkpoints ?? [],
    };

    const postSave = (attempt: number): Promise<Response> =>
      fetch("/api/history/save", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }).then(async (res) => {
        // Clerk session can briefly 401 after a long generate — one retry
        if (res.status === 401 && attempt < 1) {
          await new Promise((r) => setTimeout(r, 400));
          return postSave(attempt + 1);
        }
        return res;
      });

    postSave(0)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (res.status === 409) {
          setCloudSync("conflict");
          setCloudSyncMessage(
            typeof data.error === "string"
              ? data.error
              : "Conflict: project updated elsewhere. Reload to continue."
          );
          // Adopt remote revision/session so the next save is conflict-safe
          if (data.session && typeof data.session === "object") {
            const remote = data.session as ChatSession;
            setHistory((prev) =>
              prev.map((h) =>
                h.id === chatToSave.id
                  ? {
                      ...h,
                      ...remote,
                      id: chatToSave.id,
                      revision:
                        typeof data.revision === "number"
                          ? data.revision
                          : remote.revision,
                    }
                  : h
              )
            );
            if (currentChatId === chatToSave.id) {
              if (Array.isArray(remote.messages)) setMessages(remote.messages);
              if (remote.files) setFiles(remote.files);
              setPrefsDraft(normalizeProjectPrefs(remote.prefs));
            }
          }
          return;
        }
        if (!res.ok) {
          setCloudSync("error");
          setCloudSyncMessage(
            typeof data.error === "string"
              ? data.error
              : "Cloud save failed — kept a local backup."
          );
          return;
        }
        setCloudSync("ok");
        setCloudSyncMessage("");
        const nextRev =
          typeof data.revision === "number"
            ? data.revision
            : typeof data.session?.revision === "number"
              ? data.session.revision
              : (chatToSave.revision || 0) + 1;
        setHistory((prev) =>
          prev.map((h) =>
            h.id === chatToSave.id ? { ...h, revision: nextRev } : h
          )
        );
        try {
          localStorage.removeItem(`spark_cloud_backup_${chatToSave.id}`);
        } catch {
          /* ignore */
        }
      })
      .catch(() => {
        setCloudSync("offline");
        setCloudSyncMessage(
          "Cloud unreachable — edits kept locally. Check Mongo Atlas IP whitelist / network."
        );
        // Full local snapshot for signed-in offline resilience
        try {
          localStorage.setItem(
            "spark_signed_in_offline_history",
            JSON.stringify(newHistory)
          );
        } catch {
          /* ignore */
        }
      });
  };

  const toggleShare = async (chatId: string, currentSharedState: boolean) => {
    const chatToUpdate = history.find(h => h.id === chatId);
    if (!chatToUpdate) return;

    const updatedChat = { ...chatToUpdate, isShared: !currentSharedState };
    const updated = history.map(h => h.id === chatId ? updatedChat : h);
    saveHistory(updated, updatedChat);

    if (userId) {
      fetch("/api/history/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: chatId, isShared: !currentSharedState })
      }).catch(() => console.warn("Failed to update remote share status"));
    }
  };

  const handleManageCollaborator = async (email: string, action: 'add' | 'update' | 'remove', role: string = 'viewer') => {
    if (!email.trim() || !currentChatId || !userId) return;

    if (action === 'add') setIsInviting(true);
    else setUpdatingCollab(email);

    try {
      const res = await fetch("/api/history/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: currentChatId, email: email.toLowerCase(), role, action })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to manage collaborator");

      const chatToUpdate = history.find(h => h.id === currentChatId);
      if (chatToUpdate) {
        let updatedCollaborators = [...(chatToUpdate.collaborators || [])];

        if (action === 'remove') {
          updatedCollaborators = updatedCollaborators.filter(c => c.email !== email.toLowerCase());
        } else {
          const existingIdx = updatedCollaborators.findIndex(c => c.email === email.toLowerCase());
          if (existingIdx > -1) {
            updatedCollaborators[existingIdx].role = role;
          } else {
            updatedCollaborators.push({ email: email.toLowerCase(), role });
          }
        }

        const updatedChat = { ...chatToUpdate, collaborators: updatedCollaborators };
        setHistory(history.map(h => h.id === currentChatId ? updatedChat : h));
      }

      if (action === 'add') setInviteEmail("");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to update user");
    } finally {
      setIsInviting(false);
      setUpdatingCollab(null);
    }
  };

  useEffect(() => {
    if (filesRef.current && previewKey > 0) {
      const timer = setTimeout(() => {
        mountStackBlitz(filesRef.current!);
      }, 50);
      return () => clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewKey, isReadOnly]);

  // 🚀 TERMINAL UI INITIALIZATION
  useEffect(() => {
    let term: Terminal;
    let fitAddon: FitAddon;

    const initTerminal = async () => {
      if (terminalContainerRef.current && !terminalRef.current) {
        const { Terminal } = await import('xterm');
        const { FitAddon } = await import('xterm-addon-fit');

        term = new Terminal({
          theme: { background: '#0B0D11', foreground: '#e5e7eb', cursor: '#3b82f6' },
          fontFamily: 'Menlo, Monaco, "Courier New", monospace',
          fontSize: 12,
          cursorBlink: true,
          convertEol: true
        });

        fitAddon = new FitAddon();
        term.loadAddon(fitAddon);
        term.open(terminalContainerRef.current);
        fitAddon.fit();
        
        term.writeln('\x1b[38;2;59;130;246m[Spark AI]\x1b[0m Terminal UI ready.');

        terminalRef.current = term;
        fitAddonRef.current = fitAddon;

        const resizeObserver = new ResizeObserver(() => fitAddon.fit());
        resizeObserver.observe(terminalContainerRef.current);
      }
    };
    initTerminal();
  }, [files]);

  // 🚀 THE ULTIMATE PAYLOAD SANITIZER: This guarantees StackBlitz never 400 crashes again.
  const mountStackBlitz = async (projectFiles: ProjectFiles) => {
    const profile = resolveProjectProfile({
      mode: stackMode,
      presetId: framework,
      customStack,
      files: projectFiles,
    });

    if (!profile.webcontainer || profile.previewKind !== "webcontainer") {
      setPreviewUrl(null);
      if (terminalRef.current) {
        terminalRef.current.writeln("\r\n\x1b[36m[Spark]\x1b[0m Non-browser stack detected.");
        formatRunGuidance(profile)
          .split("\n")
          .forEach((line) => terminalRef.current?.writeln(line));
      }
      return;
    }

    const cleanFiles: Record<string, string> = {};

    Object.entries(projectFiles).forEach(([path, content]) => {
      // 1. Forcefully remove illegal leading slashes or dots that cause StackBlitz to crash
      let cleanPath = path.replace(/^[\/\.\\]+/, "").trim();
      // 2. Prevent double slashes in paths
      cleanPath = cleanPath.replace(/\/\//g, "/");

      // 3. Filter out hallucinated binary files that corrupt the JSON payload
      const isBinary = ['.png', '.jpg', '.jpeg', '.gif', '.ico', '.webp', '.mp4', '.mp3', '.woff', '.woff2', '.ttf', '.eot', '.pdf', '.zip'].some(ext => cleanPath.toLowerCase().endsWith(ext));

      if (cleanPath && cleanPath.length > 0 && !isBinary && typeof content === 'string') {
        cleanFiles[cleanPath] = content;
      }
    });

    // 🚀 4. REBUILD PACKAGE.JSON FROM SCRATCH. 
    // We strip out whatever the AI generated and rebuild a perfect, guaranteed-to-work file.
    let aiDependencies: Record<string, string> = {};
    if (cleanFiles["package.json"]) {
      try {
        const parsed = JSON.parse(cleanFiles["package.json"]);
        if (parsed && typeof parsed === 'object' && parsed.dependencies) {
          aiDependencies = parsed.dependencies;
        }
      } catch {
        console.warn("⚠️ AI generated invalid package.json. Auto-repairing.");
      }
    }

    const bootFw = bootFrameworkId(profile);
    const basePkg = {
      name: "spark-project", // Forced to perfectly valid NPM name
      version: "1.0.0",
      type: bootFw === "nextjs" ? "commonjs" : "module",
      scripts: {} as Record<string, string>,
      dependencies: { ...aiDependencies } as Record<string, string>,
      devDependencies: {} as Record<string, string>
    };

    // Native / Node-only packages cannot run inside WebContainer — strip them so
    // npm install + next/vite actually start instead of hanging or crashing.
    const WC_BLOCKED_DEPS = new Set([
      "mongodb", "mongoose", "pg", "mysql", "mysql2", "better-sqlite3", "sqlite3",
      "sharp", "bcrypt", "bcryptjs", "argon2", "canvas", "puppeteer", "playwright",
      "electron", "prisma", "@prisma/client", "ioredis", "redis", "aws-sdk",
      "@aws-sdk/client-s3", "ffmpeg-static", "node-gyp", "cpu-features",
    ]);
    const filterWcDeps = (deps: Record<string, string>) => {
      const out: Record<string, string> = {};
      for (const [name, ver] of Object.entries(deps)) {
        const base = name.startsWith("@") ? name : name.split("/")[0];
        if (WC_BLOCKED_DEPS.has(name) || WC_BLOCKED_DEPS.has(base)) continue;
        out[name] = ver;
      }
      return out;
    };
    aiDependencies = filterWcDeps(aiDependencies);

    // Pull common imports into dependencies when the AI forgot package.json entries.
    const importHints: Record<string, string> = {
      "framer-motion": "11.11.9",
      "lucide-react": "0.454.0",
      "clsx": "2.1.1",
      "tailwind-merge": "2.5.4",
      "zustand": "5.0.0",
      "date-fns": "4.1.0",
      "zod": "3.23.8",
    };
    const allSource = Object.values(cleanFiles).join("\n");
    for (const [pkg, ver] of Object.entries(importHints)) {
      if (allSource.includes(`from "${pkg}"`) || allSource.includes(`from '${pkg}'`)) {
        if (!aiDependencies[pkg]) aiDependencies[pkg] = ver;
      }
    }

    if (bootFw === "nextjs") {
      // Bind 0.0.0.0 so WebContainer can detect the server and emit server-ready.
      basePkg.scripts = {
        dev: "next dev --hostname 0.0.0.0 --port 3000",
        build: "next build",
        start: "next start --hostname 0.0.0.0 --port 3000",
      };
      basePkg.dependencies = filterWcDeps({
        ...aiDependencies,
        next: "14.2.15",
        react: "18.2.0",
        "react-dom": "18.2.0",
        "lucide-react": aiDependencies["lucide-react"] || "0.454.0",
        clsx: aiDependencies.clsx || "2.1.1",
        "tailwind-merge": aiDependencies["tailwind-merge"] || "2.5.4",
      });
      basePkg.devDependencies = {
        tailwindcss: "3.4.4",
        postcss: "8.4.38",
        autoprefixer: "10.4.19",
        typescript: "5.6.3",
        "@types/node": "20.16.11",
        "@types/react": "18.2.79",
        "@types/react-dom": "18.2.25",
      };
      // Native SWC addons are disabled in WebContainer — force Babel transform.
      cleanFiles[".babelrc"] = JSON.stringify({ presets: ["next/babel"] }, null, 2);
      if (!cleanFiles["next-env.d.ts"]) {
        cleanFiles["next-env.d.ts"] =
          `/// <reference types="next" />\n/// <reference types="next/image-types/global" />\n`;
      }
      if (!cleanFiles["next.config.js"] && !cleanFiles["next.config.mjs"]) {
        cleanFiles["next.config.js"] =
          `/** @type {import('next').NextConfig} */\nconst nextConfig = { swcMinify: false, eslint: { ignoreDuringBuilds: true }, typescript: { ignoreBuildErrors: true }, images: { remotePatterns: [{ protocol: 'https', hostname: '**' }, { protocol: 'http', hostname: '**' }] } };\nmodule.exports = nextConfig;`;
      }
    } else if (bootFw === "react-vite") {
      basePkg.scripts = { dev: "vite --host 0.0.0.0 --port 5173", build: "vite build", preview: "vite preview --host 0.0.0.0" };
      basePkg.dependencies = filterWcDeps({ ...aiDependencies, react: "18.2.0", "react-dom": "18.2.0", "lucide-react": "0.454.0" });
      basePkg.devDependencies = { vite: "5.4.8", "@vitejs/plugin-react": "4.3.2", tailwindcss: "3.4.4", postcss: "8.4.38", autoprefixer: "10.4.19" };
    } else if (bootFw === "vue-vite") {
      basePkg.scripts = { dev: "vite --host 0.0.0.0 --port 5173", build: "vite build", preview: "vite preview --host 0.0.0.0" };
      basePkg.dependencies = filterWcDeps({ ...aiDependencies, vue: "3.5.11", "lucide-vue-next": "0.454.0" });
      basePkg.devDependencies = { vite: "5.4.8", "@vitejs/plugin-vue": "5.1.4", tailwindcss: "3.4.4", postcss: "8.4.38", autoprefixer: "10.4.19" };
    } else if (bootFw === "angular") {
      basePkg.scripts = { dev: "ng serve --host 0.0.0.0 --port 4200", start: "ng serve --host 0.0.0.0 --port 4200", build: "ng build" };
      basePkg.dependencies = filterWcDeps({ ...aiDependencies, "@angular/core": "^17.0.0", "@angular/common": "^17.0.0", rxjs: "~7.8.0", "zone.js": "~2.0.0" });
      basePkg.devDependencies = { "@angular/cli": "^17.0.0", typescript: "~5.2.2" };
    } else if (bootFw === "vanilla-vite") {
      basePkg.scripts = { dev: "vite --host 0.0.0.0 --port 5173", build: "vite build", preview: "vite preview --host 0.0.0.0" };
      basePkg.dependencies = filterWcDeps({ ...aiDependencies });
      basePkg.devDependencies = { vite: "5.4.8", tailwindcss: "3.4.4", postcss: "8.4.38", autoprefixer: "10.4.19" };
    }

    cleanFiles["package.json"] = JSON.stringify(basePkg, null, 2);

    const writeTerm = (chunk: string) => {
      terminalRef.current?.write(chunk);
    };
    const writeTermLine = (line: string) => {
      terminalRef.current?.writeln(line);
    };

    const bootId = ++bootGenerationRef.current;
    const isStale = () => bootId !== bootGenerationRef.current;

    const clearPreviewRetry = () => {
      if (previewRetryTimerRef.current) {
        clearTimeout(previewRetryTimerRef.current);
        previewRetryTimerRef.current = null;
      }
    };

    const markPreviewReady = (port: number, url: string) => {
      if (isStale()) return;
      clearPreviewRetry();
      setPreviewUrl(url);
      setWcError(null);
      setPreviewStatus("ready");
      pushOutputLog(`Dev server ready on port ${port} → ${url}`);
      writeTermLine(`\r\n\x1b[32m[Spark]\x1b[0m Preview ready → ${url}`);
      // Interactive shell after preview is up (avoids fighting the boot process).
      void startInteractiveShell({ bootDev: false, clear: false });
    };

    const startDevServer = async (vm: WebContainer, attempt: number) => {
      if (isStale()) return;
      if (attempt > 3) {
        const msg =
          "Dev server failed to become ready. Check Terminal for compile/SWC errors, then click Restart.";
        setWcError(msg);
        setPreviewStatus("error");
        pushOutputLog(msg);
        writeTermLine(`\r\n\x1b[31m[Spark]\x1b[0m ${msg}`);
        return;
      }

      setPreviewStatus("starting");
      writeTermLine(`\r\n\x1b[36m[Spark]\x1b[0m npm run dev${attempt > 1 ? ` (retry ${attempt})` : ""}…`);
      pushOutputLog(attempt > 1 ? `Retrying npm run dev (attempt ${attempt})` : "Running: npm run dev");

      try {
        terminalErrorCaptureRef.current?.dispose();
      } catch {
        /* ignore */
      }
      terminalErrorCaptureRef.current = createTerminalErrorCapture({
        writeErrorLog: async (content) => {
          if (isStale()) return;
          try {
            await vm.fs.writeFile(".spark_error.log", content);
          } catch {
            /* FS not ready — poller will miss this tick */
          }
        },
        clearErrorLog: async () => {
          if (isStale()) return;
          try {
            await vm.fs.rm(".spark_error.log");
          } catch {
            /* ignore */
          }
          // Drop terminal-sourced compile tails once the bundler reports success.
          setRuntimeErrors((prev) =>
            prev.filter((e) => !looksLikeCompileError(e))
          );
        },
      });

      try {
        devProcessRef.current?.kill();
      } catch {
        /* ignore */
      }

      const dev = await vm.spawn("npm", ["run", "dev"], {
        env: {
          NEXT_TELEMETRY_DISABLED: "1",
          FORCE_COLOR: "0",
        },
      });
      devProcessRef.current = dev;
      void dev.output.pipeTo(
        new WritableStream({
          write(data) {
            writeTerm(data);
            terminalErrorCaptureRef.current?.push(data);
          },
        })
      );
      void dev.exit.then((code) => {
        terminalErrorCaptureRef.current?.dispose();
        terminalErrorCaptureRef.current = null;
        if (isStale() || previewUrlRef.current) return;
        if (code !== 0) {
          writeTermLine(`\r\n\x1b[33m[Spark]\x1b[0m Dev server exited (code ${code}). Retrying…`);
          pushOutputLog(`Dev server exited (${code}); retrying`);
          clearPreviewRetry();
          previewRetryTimerRef.current = setTimeout(() => {
            void startDevServer(vm, attempt + 1);
          }, 1500);
        }
      });
    };

    try {
      setWcError(null);
      setPreviewUrl(null);
      setPreviewStatus("booting");
      setIsTerminalOpen(true);
      setPanelTab("terminal");
      clearPreviewRetry();

      try {
        devProcessRef.current?.kill();
      } catch {
        /* ignore */
      }
      devProcessRef.current = null;

      if (!vmRef.current) {
        writeTermLine("\x1b[38;2;59;130;246m[Spark AI]\x1b[0m Booting WebContainer…");
        pushOutputLog("Booting WebContainer…");
        vmRef.current = await WebContainer.boot();
        serverReadyBoundRef.current = false;
        installedPkgHashRef.current = null;
      }
      if (isStale()) return;
      const vm = vmRef.current;

      const fileSystemTree = convertToFileSystemTree(cleanFiles);
      await vm.mount(fileSystemTree);
      if (isStale()) return;

      if (!serverReadyBoundRef.current) {
        serverReadyBoundRef.current = true;
        vm.on("server-ready", (port, url) => {
          markPreviewReady(port, url);
        });
        vm.on("port", (port, type, url) => {
          if (type === "open" && url) markPreviewReady(port, url);
        });
      }

      // Install + start via spawn (independent of xterm/jsh readiness).
      const pkgHash = cleanFiles["package.json"] || "";
      const needsInstall = installedPkgHashRef.current !== pkgHash;
      if (needsInstall) {
        setPreviewStatus("installing");
        writeTermLine("\x1b[36m[Spark]\x1b[0m npm install --no-audit --no-fund…");
        pushOutputLog("Running: npm install");

        const install = await vm.spawn("npm", ["install", "--no-audit", "--no-fund"]);
        install.output.pipeTo(
          new WritableStream({
            write(data) {
              writeTerm(data);
            },
          })
        );
        const installCode = await install.exit;
        if (isStale()) return;
        if (installCode !== 0) {
          const msg = `npm install failed (exit ${installCode}). Check the terminal, then Restart.`;
          setWcError(msg);
          setPreviewStatus("error");
          pushOutputLog(msg);
          writeTermLine(`\r\n\x1b[31m[Spark]\x1b[0m ${msg}`);
          return;
        }
        installedPkgHashRef.current = pkgHash;
      } else {
        writeTermLine("\x1b[36m[Spark]\x1b[0m Dependencies unchanged — skipping npm install.");
        pushOutputLog("Skipping npm install (package.json unchanged)");
      }

      await startDevServer(vm, 1);
    } catch (sdkError) {
      if (isStale()) return;
      const msg =
        sdkError instanceof Error
          ? sdkError.message
          : "WebContainer failed to boot. Check COOP/COEP headers and try Restart.";
      console.warn("WebContainer boot failed:", sdkError);
      setWcError(msg);
      setPreviewUrl(null);
      setPreviewStatus("error");
      pushOutputLog(`WebContainer error: ${msg}`);
      writeTermLine(`\r\n\x1b[31m[Spark]\x1b[0m ${msg}`);
      setIsTerminalOpen(true);
      setPanelTab("terminal");
    }
  };

  const killInteractiveShell = () => {
    try {
      shellProcessRef.current?.kill();
    } catch {
      /* ignore */
    }
    shellProcessRef.current = null;
    try {
      shellWriterRef.current?.releaseLock();
    } catch {
      /* ignore */
    }
    shellWriterRef.current = null;
    if (terminalInputRef.current) {
      terminalInputRef.current.dispose();
      terminalInputRef.current = null;
    }
  };

  const startInteractiveShell = async (options?: {
    bootDev?: boolean;
    clear?: boolean;
  }) => {
    const vm = vmRef.current;
    const term = terminalRef.current;
    if (!vm || !term) {
      term?.writeln("\r\n\x1b[33m[Spark]\x1b[0m No WebContainer yet. Generate or load a project first.");
      return;
    }

    killInteractiveShell();
    if (options?.clear !== false) {
      term.clear();
    }
    term.writeln("\x1b[36m[Spark]\x1b[0m Starting interactive shell…");
    setShellLabel("node");
    setIsTerminalOpen(true);
    setPanelTab("terminal");
    pushOutputLog("Starting interactive shell (node / jsh)…");

    try {
      const jshProcess = await vm.spawn("jsh", {
        terminal: {
          cols: term.cols || 80,
          rows: term.rows || 24,
        },
      });
      shellProcessRef.current = jshProcess;

      jshProcess.output.pipeTo(
        new WritableStream({
          write(data) {
            terminalRef.current?.write(data);
          },
        })
      );

      const jshWriter = jshProcess.input.getWriter();
      shellWriterRef.current = jshWriter;
      terminalInputRef.current = term.onData((data) => {
        jshWriter.write(data);
      });

      term.writeln("\x1b[32m[Spark]\x1b[0m Shell connected.");
      pushOutputLog("Shell connected.");
      if (options?.bootDev) {
        pushOutputLog("Running: npm install && npm run dev");
        jshWriter.write("npm install && npm run dev\r");
      }

      setTimeout(() => fitAddonRef.current?.fit(), 50);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to start shell.";
      console.warn("Failed to start shell:", err);
      term.writeln(`\r\n\x1b[31m[Spark]\x1b[0m ${msg}`);
      pushOutputLog(`Shell error: ${msg}`);
      setWcError(msg);
    }
  };

  const handleNewTerminal = () => {
    void startInteractiveShell({ bootDev: false, clear: true });
  };

  const handleKillTerminal = () => {
    killInteractiveShell();
    terminalRef.current?.writeln("\r\n\x1b[33m[Spark]\x1b[0m Terminal session killed.");
    pushOutputLog("Terminal session killed.");
  };

  const handleClearTerminal = () => {
    terminalRef.current?.clear();
    setTerminalMenuOpen(false);
  };

  const handleSplitTerminal = () => {
    // Single xterm host: open a fresh session (practical split equivalent for WC)
    void startInteractiveShell({ bootDev: false, clear: false });
    terminalRef.current?.writeln(
      "\r\n\x1b[36m──────── split session ────────\x1b[0m\r\n"
    );
  };

  const handleEnhance = async () => {
    if (!inputPrompt) return;
    setIsEnhancing(true);
    try {
      const res = await fetch("/api/enhance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: inputPrompt, customApiKey }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setInputPrompt(data.enhancedPrompt);
    } catch (err) {
      console.error(err);
    } finally {
      setIsEnhancing(false);
    }
  };

  const handleImageAttach = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    const maxAllowed = 5 - attachedImages.length;
    if (maxAllowed <= 0) {
      setError("You can only attach up to 5 images at once.");
      return;
    }

    const filesToProcess = files.slice(0, maxAllowed);
    if (files.length > maxAllowed) {
      setError(`You can only attach up to 5 images. Showing first ${maxAllowed}.`);
    }

    const newImages: string[] = [];
    let processed = 0;

    filesToProcess.forEach(file => {
      if (!file.type.startsWith('image/')) {
        processed++;
        return;
      }
      const reader = new FileReader();
      reader.onload = (event) => {
        newImages.push(event.target?.result as string);
        processed++;
        if (processed === filesToProcess.length) {
          setAttachedImages(prev => [...prev, ...newImages]);
        }
      };
      reader.readAsDataURL(file);
    });

    e.target.value = "";
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData.items;
    const pastedImages: File[] = [];

    for (let i = 0; i < items.length; i++) {
      if (items[i].type.indexOf('image') !== -1) {
        const blob = items[i].getAsFile();
        if (blob) pastedImages.push(blob);
      }
    }

    if (pastedImages.length > 0) {
      e.preventDefault();
      const maxAllowed = 5 - attachedImages.length;

      if (maxAllowed <= 0) {
        setError("You can only attach up to 5 images at once.");
        return;
      }

      const filesToProcess = pastedImages.slice(0, maxAllowed);
      if (pastedImages.length > maxAllowed) {
        setError(`You can only attach up to 5 images. Added ${maxAllowed} from clipboard.`);
      }

      const newImages: string[] = [];
      let processed = 0;

      filesToProcess.forEach(blob => {
        const reader = new FileReader();
        reader.onload = (event) => {
          newImages.push(event.target?.result as string);
          processed++;
          if (processed === filesToProcess.length) {
            setAttachedImages(prev => [...prev, ...newImages]);
          }
        };
        reader.readAsDataURL(blob);
      });
    }
  };

  const toggleListening = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const win = window as unknown as IWindow;
    const SpeechRecognitionConstructor = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRecognitionConstructor) {
      setError("Speech recognition is not supported in this browser. Please use Chrome or Edge.");
      return;
    }

    const recognition = new SpeechRecognitionConstructor();
    recognitionRef.current = recognition;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';

    const startingText = inputPrompt;

    recognition.onstart = () => {
      setIsListening(true);
    };

    recognition.onresult = (event: ISpeechRecognitionEvent) => {
      let currentTranscript = "";
      for (let i = event.resultIndex; i < event.results.length; ++i) {
        currentTranscript += event.results[i][0].transcript;
      }

      const newPrompt = startingText ? `${startingText} ${currentTranscript}` : currentTranscript;
      setInputPrompt(newPrompt);
    };

    recognition.onerror = (event: ISpeechRecognitionErrorEvent) => {
      console.error("Speech recognition error:", event.error);
      setIsListening(false);
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognition.start();
  };

  const handleGithubExport = async () => {
    if (!githubToken || !githubRepoName || !files) return;
    setIsExporting(true);
    setError(null);

    let currentFilesToPush = files;
    if (vmRef.current) {
      try {
        const fsSnapshot = await getFsSnapshot(vmRef.current);
        if (fsSnapshot && Object.keys(fsSnapshot).length > 0) {
          const syncedFiles: ProjectFiles = {};
          Object.entries(fsSnapshot).forEach(([path, content]) => {
            if (path.includes('node_modules') || path.includes('.next') || path.includes('dist') || path.includes('.git') || path.includes('package-lock.json')) return;
            const cleanPath = path.startsWith('/') ? path : `/${path}`;
            syncedFiles[cleanPath] = content;
          });
          currentFilesToPush = syncedFiles;
        }
      } catch {
        // Ignored
      }
    }

    try {
      const res = await fetch("/api/export/github", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ files: currentFilesToPush, repoName: githubRepoName, githubToken }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      window.open(data.url, '_blank');
      setIsGithubModalOpen(false);
      setMessages([...messages, { id: generateUniqueId(), role: "assistant", content: `✅ **Success!** Your project has been pushed to GitHub:\n[${data.url}](${data.url})` }]);

    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : "Failed to push to GitHub.";
      setError(errorMessage);
    } finally {
      setIsExporting(false);
    }
  };

  const handleZipUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploadModalOpen(false);
    setLoading(true);
    setError(null);

    try {
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();
      const zipContent = await zip.loadAsync(file);
      const extractedFiles: ProjectFiles = {};
      let detectedFramework = "react-vite";
      const promises: Promise<void>[] = [];
      const binaryExts = ['png', 'jpg', 'jpeg', 'gif', 'svg', 'ico', 'webp', 'mp4', 'webm', 'ogg', 'mp3', 'zip', 'tar'];

      zipContent.forEach((relativePath, zipEntry) => {
        if (zipEntry.dir) return;
        if (relativePath.includes('node_modules/') || relativePath.includes('.git/') || relativePath.includes('.next/') || relativePath.includes('dist/') || relativePath.includes('build/') || relativePath.includes('package-lock.json') || relativePath.includes('yarn.lock') || relativePath.includes('pnpm-lock.yaml')) return;
        const ext = relativePath.split('.').pop()?.toLowerCase();
        if (ext && binaryExts.includes(ext)) return;

        promises.push(
          zipEntry.async("string").then((content) => {
            const cleanPath = relativePath.startsWith('/') ? relativePath : `/${relativePath}`;
            extractedFiles[cleanPath] = content;
          })
        );
      });

      await Promise.all(promises);

      let finalFiles = { ...extractedFiles };
      const paths = Object.keys(finalFiles);
      const packageJsonPath = paths.find(p => p.endsWith('/package.json') || p === '/package.json');

      if (packageJsonPath && packageJsonPath !== '/package.json') {
        const rootPrefix = packageJsonPath.replace('package.json', '');
        const unnestedFiles: ProjectFiles = {};
        for (const [key, content] of Object.entries(finalFiles)) {
          if (key.startsWith(rootPrefix)) {
            unnestedFiles[key.replace(rootPrefix, '/')] = content;
          }
        }
        finalFiles = unnestedFiles;
      }

      const detected = detectProfileFromFiles(finalFiles);
      detectedFramework = bootFrameworkId(detected) || detected.id || "nextjs";
      if (detected.webcontainer) {
        setStackMode("preset");
      } else {
        setStackMode("custom");
        setCustomStack(detected.label || detected.stack);
      }

      if (finalFiles["/package.json"] && detected.id === "nextjs") {
        try {
          const pkg = JSON.parse(finalFiles["/package.json"]);
          if (pkg.scripts && typeof pkg.scripts.dev === "string") {
            pkg.scripts.dev = "next dev -H 0.0.0.0 -p 3000";
          }
          if (pkg.dependencies?.next) pkg.dependencies.next = "14.2.15";
          if (pkg.devDependencies?.next) pkg.devDependencies.next = "14.2.15";
          if (finalFiles["/next.config.ts"]) delete finalFiles["/next.config.ts"];
          finalFiles["/next.config.js"] = `/** @type {import('next').NextConfig} */\nconst nextConfig = { swcMinify: false, eslint: { ignoreDuringBuilds: true }, typescript: { ignoreBuildErrors: true }, images: { remotePatterns: [{ protocol: 'https', hostname: '**' }, { protocol: 'http', hostname: '**' }] } };\nmodule.exports = nextConfig;`;
          finalFiles["/package.json"] = JSON.stringify(pkg, null, 2);
        } catch {
          // Ignored
        }
      }

      setFramework(detectedFramework);
      setFiles(finalFiles);

      const importBootMsg = detected.webcontainer
        ? `Successfully imported **${file.name}**. The project is booting in the browser sandbox (WebContainer). What would you like to modify?`
        : `Successfully imported **${file.name}** as **${detected.label}** (${detected.language}). Browser preview is not available for this stack — use Code + Terminal, or run locally:\n\n${formatRunGuidance(detected)}`;

      const initialMessages: Message[] = [
        { id: generateUniqueId(), role: "user", content: `Uploaded ${file.name}` },
        { id: generateUniqueId(), role: "assistant", content: importBootMsg }
      ];
      setMessages(initialMessages);

      const importStackMode: StackSelectionMode = detected.webcontainer ? "preset" : "custom";
      const importPrefs = { ...DEFAULT_PROJECT_PREFS };
      const newChat: ChatSession = {
        id: generateUniqueId(),
        title: `Import: ${file.name}`,
        messages: initialMessages,
        framework: detectedFramework,
        stackMode: importStackMode,
        customStack: importStackMode === "custom" ? (detected.label || detected.stack) : undefined,
        files: finalFiles,
        isPinned: false,
        isDeleted: false,
        userId: userId || undefined,
        timestamp: Date.now(),
        prefs: importPrefs,
        checkpoints: [],
      };

      setPrefsDraft(importPrefs);
      setCurrentChatId(newChat.id);
      saveHistory([newChat, ...history], newChat);
      setPreviewKey(prev => prev + 1);

    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to extract ZIP.";
      setError(msg);
    } finally {
      setLoading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleRewind = async (index: number) => {
    const targetMessage = messages[index];
    if (!targetMessage || !targetMessage.fileSnapshot) return;

    const confirmed = window.confirm("🕰️ Are you sure you want to rewind to this version? All subsequent messages and code changes will be permanently deleted.");
    if (!confirmed) return;

    setIsUpdating(true);

    const newMessages = messages.slice(0, index + 1);
    const newFiles = targetMessage.fileSnapshot;

    setMessages(newMessages);
    setFiles(newFiles);

    if (currentChatId) {
      const chatToUpdate = history.find(h => h.id === currentChatId);
      if (chatToUpdate) {
        const updatedChat = { ...chatToUpdate, messages: newMessages, files: newFiles };
        const updatedHistory = history.map(h => h.id === currentChatId ? updatedChat : h);
        saveHistory(updatedHistory, updatedChat);

        fetch('/api/share/typing', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: currentChatId, mode: 'refactor' })
        }).catch(() => { });
      }
    }

    setPreviewKey(prev => prev + 1);
    setIsUpdating(false);
  };

  /** Phase 13 — apply static starter (no LLM, no forced DB). */
  const applyStarter = (starterId: string) => {
    const pack = getStarter(starterId);
    if (!pack) return;

    if (abortController) {
      abortController.abort();
      setAbortController(null);
    }
    setLoading(false);
    setIsStreaming(false);
    setIsUpdating(false);
    setError(null);
    setContinueState(null);

    const prepared = sanitizeAndPrepareFiles(
      { ...pack.files },
      pack.framework,
      false,
      { webcontainer: true }
    );
    const prefs = { ...DEFAULT_PROJECT_PREFS };
    const initialMessages: Message[] = [
      {
        id: generateUniqueId(),
        role: "user",
        content: `Start from template: ${pack.label}`,
      },
      {
        id: generateUniqueId(),
        role: "assistant",
        content: `Applied **${pack.label}** (${pack.description}). Local state only — no database or API files. Ask me to extend it anytime.`,
        fileSnapshot: prepared,
      },
    ];

    const newChat: ChatSession = {
      id: generateUniqueId(),
      title: pack.label,
      messages: initialMessages,
      framework: pack.framework,
      stackMode: "preset",
      files: prepared,
      isPinned: false,
      isDeleted: false,
      userId: userId || undefined,
      timestamp: Date.now(),
      prefs,
      checkpoints: [],
    };

    setFramework(pack.framework);
    setStackMode("preset");
    setCustomStack("");
    setFiles(prepared);
    setMessages(initialMessages);
    setCurrentChatId(newChat.id);
    setPrefsDraft(prefs);
    setActiveTab("workspace");
    setActiveView("preview");
    setChatCollapsed(false);
    setExplorerOpen(true);
    saveHistory([newChat, ...history.filter((h) => !h.isDeleted || h.id !== newChat.id)], newChat);
    setPreviewKey((prev) => prev + 1);
  };

  const currentSessionPrefs = (): ProjectPrefs => {
    if (currentChatId) {
      const chat = history.find((h) => h.id === currentChatId);
      if (chat?.prefs) return normalizeProjectPrefs(chat.prefs);
      return { ...DEFAULT_PROJECT_PREFS };
    }
    return normalizeProjectPrefs(prefsDraft);
  };

  const persistSessionPatch = (patch: Partial<ChatSession>) => {
    if (!currentChatId) return;
    const chat = history.find((h) => h.id === currentChatId);
    if (!chat) return;
    const updatedChat = { ...chat, ...patch, timestamp: Date.now() };
    const updated = history.map((h) => (h.id === currentChatId ? updatedChat : h));
    saveHistory(updated, updatedChat);
  };

  const saveNamedCheckpoint = async () => {
    if (!files || !currentChatId) {
      setError("Open a project before saving a checkpoint.");
      return;
    }
    const name = checkpointName.trim() || `Checkpoint ${new Date().toLocaleString()}`;
    let snap: ProjectFiles = { ...files };
    if (vmRef.current) {
      try {
        const fsSnapshot = await getFsSnapshot(vmRef.current);
        if (fsSnapshot && Object.keys(fsSnapshot).length > 0) {
          const synced: ProjectFiles = {};
          Object.entries(fsSnapshot).forEach(([path, content]) => {
            if (
              path.includes("node_modules") ||
              path.includes(".next") ||
              path.includes("dist") ||
              path.includes(".git") ||
              path.includes("package-lock.json")
            ) {
              return;
            }
            const cleanPath = path.startsWith("/") ? path : `/${path}`;
            synced[cleanPath] = content;
          });
          if (Object.keys(synced).length > 0) snap = synced;
        }
      } catch {
        /* use React files */
      }
    }
    const chat = history.find((h) => h.id === currentChatId);
    const existing = normalizeCheckpoints(chat?.checkpoints);
    const next = pushCheckpoint(existing, {
      id: makeCheckpointId(),
      name,
      createdAt: Date.now(),
      files: snap,
      messageIndex: messages.length - 1,
    });
    setFiles(snap);
    persistSessionPatch({ files: snap, checkpoints: next });
    setCheckpointName("");
    setIsCheckpointOpen(false);
  };

  const restoreNamedCheckpoint = async (cp: ProjectCheckpoint) => {
    const confirmed = window.confirm(
      `Restore checkpoint “${cp.name}”? Chat history is kept; only project files change.`
    );
    if (!confirmed) return;
    setIsUpdating(true);
    setFiles(cp.files);
    persistSessionPatch({ files: cp.files });
    if (vmRef.current) {
      try {
        const create: Record<string, string> = {};
        Object.entries(cp.files).forEach(([path, content]) => {
          create[path.replace(/^\//, "")] = content;
        });
        const destroy: string[] = [];
        if (files) {
          Object.keys(files).forEach((path) => {
            if (!cp.files[path] && !cp.files[`/${path.replace(/^\//, "")}`]) {
              destroy.push(path.replace(/^\//, ""));
            }
          });
        }
        await applyFsDiff(vmRef.current, { create, destroy });
      } catch {
        setPreviewKey((prev) => prev + 1);
      }
    } else {
      setPreviewKey((prev) => prev + 1);
    }
    setIsUpdating(false);
    setIsCheckpointOpen(false);
  };

  const saveProjectPrefs = () => {
    const next = normalizeProjectPrefs(prefsDraft);
    setPrefsDraft(next);
    if (currentChatId) {
      persistSessionPatch({ prefs: next });
    }
    setIsSettingsOpen(false);
  };

  /** Phase 15 — local ZIP fallback (secret-scan gated). */
  const handleDownloadZip = async () => {
    if (!files) {
      setError("No project files to download.");
      return;
    }
    const result = await buildProjectZip(
      files,
      `${(history.find((h) => h.id === currentChatId)?.title || "spark-project")
        .replace(/[^\w\-]+/g, "-")
        .slice(0, 40)}.zip`
    );
    if (!result.ok) {
      setError(result.error);
      return;
    }
    downloadBlob(result.blob, result.filename);
  };

  /** Phase 15 — StackBlitz fallback for Node-ish trees. */
  const handleOpenStackBlitz = async () => {
    if (!files || !projectHasPackageJson(files)) {
      setError("StackBlitz needs a package.json project.");
      return;
    }
    try {
      const sdk = (await import("@stackblitz/sdk")).default;
      sdk.openProject(
        {
          title:
            history.find((h) => h.id === currentChatId)?.title || "Spark project",
          description: "Opened from Spark AI",
          template: guessStackBlitzTemplate(files),
          files: toStackBlitzFiles(files),
        },
        { newWindow: true }
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Failed to open StackBlitz"
      );
    }
  };

  const handleStopGeneration = () => {
    if (abortController) {
      abortController.abort();
      setAbortController(null);
      setLoading(false);
      setIsStreaming(false);
      setIsUpdating(false);
      setIsGeneratingRemote(false);
      setIsArchitectingRemote(false);
      setIsRefactoringRemote(false);
    }
  };

  const handleContinueGeneration = () => {
    if (!continueState) return;
    const draft = continueState;
    setContinueState(null);
    const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant");
    const partial =
      (lastAssistant?.content || "")
        .replace(/\*\[Run (?:stopped|interrupted)[^\]]*\]\*/g, "")
        .replace(/\s*▍\s*$/, "")
        .trim()
        .slice(-3500);
    handleGenerate({
      skipWarning: true,
      agentMode: draft.agentMode,
      mode: draft.mode,
      reviewText: draft.reviewText,
      runtimeErrors: draft.runtimeErrors,
      seedPlot: draft.seedPlot,
      overridePrompt: `${draft.prompt}\n\nContinue from where you stopped. Prefer the smallest next steps; do not rebuild unrelated work.${
        partial
          ? `\n\nPARTIAL OUTPUT SO FAR (resume; do not repeat completed work):\n${partial}`
          : ""
      }`,
    });
  };

  const handleEditSubmit = (index: number) => {
    if (!editMsgContent.trim()) return;

    const historyToKeep = messages.slice(0, index);
    const promptToSubmit = editMsgContent;

    setEditingMsgIndex(null);
    setEditMsgContent("");

    handleGenerate({ overrideMessages: historyToKeep, overridePrompt: promptToSubmit });
  };

  const handleGenerate = async (options: {
    skipWarning?: boolean;
    forceCreate?: boolean;
    overrideMessages?: Message[];
    overridePrompt?: string;
    overrideFramework?: string;
    mode?: "fix" | "create" | "update" | "debug";
    agentMode?: AgentMode;
    seedPlot?: ArchitecturePlot | null;
    runtimeErrors?: string[];
    reviewText?: string;
    findings?: { file?: string; line?: number; message: string; severity?: string }[];
  } = {}) => {
    const activeAgentMode: AgentMode = options.agentMode || agentMode;
    let isFixMode = options.mode === "fix";
    let isDebugMode = options.mode === "debug" || activeAgentMode === "debug";
    const errorsForFix =
      options.runtimeErrors && options.runtimeErrors.length > 0
        ? options.runtimeErrors
        : runtimeErrorsRef.current;
    let reviewForDebug = (options.reviewText ?? debugReviewText).trim();

    const rawComposerPrompt =
      options.overridePrompt !== undefined ? options.overridePrompt : inputPrompt;
    const historyForReview = options.overrideMessages ?? messages;

    // Composer Debug mode → pull latest review from chat if not pasted
    if (
      isDebugMode &&
      !isFixMode &&
      !reviewForDebug &&
      !(options.findings && options.findings.length) &&
      files
    ) {
      const fromChat = extractReviewFromChat(historyForReview);
      if (fromChat) {
        reviewForDebug = fromChat;
        options.reviewText = fromChat;
      }
    }

    // Chat-driven debug: "fix all bugs" after a review — no Bug-panel paste required
    if (!isFixMode && !isDebugMode && files && isChatDebugFixIntent(rawComposerPrompt)) {
      const fromChat = extractReviewFromChat(historyForReview);
      if (fromChat) {
        isDebugMode = true;
        reviewForDebug = fromChat;
        options.mode = "debug";
        options.reviewText = fromChat;
        options.skipWarning = true;
      } else if (errorsForFix.length > 0) {
        isFixMode = true;
        options.mode = "fix";
        options.skipWarning = true;
      } else {
        setError(
          "No code review found in this chat yet. Ask for a review first, paste findings via the Bug panel, or wait for a preview error to use Fix."
        );
        return;
      }
    }

    if (activeAgentMode === "plan" || activeAgentMode === "ask") {
      options.skipWarning = true;
    }

    const promptToUse = options.overridePrompt !== undefined
      ? options.overridePrompt
      : isFixMode
        ? inputPrompt.trim() ||
          "Fix the runtime/compile errors shown below. Make the smallest surgical changes needed."
        : isDebugMode
          ? inputPrompt.trim() ||
            "Apply the code-review findings below with the smallest surgical patches. Do not rebuild unrelated features."
          : inputPrompt;

    if (!promptToUse.trim() && attachedImages.length === 0 && !isFixMode && !isDebugMode) return;
    if (isFixMode && errorsForFix.length === 0) {
      setError("No runtime errors captured yet. Wait for the preview/terminal to report an error.");
      return;
    }
    if (isDebugMode && !reviewForDebug && !(options.findings && options.findings.length)) {
      setError(
        "Debug mode needs a code review in this chat (or paste findings in the Bug panel)."
      );
      return;
    }
    if ((isFixMode || isDebugMode) && !files) {
      setError("Open or generate a project first so debug/fix can patch files.");
      return;
    }

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
    }

    let isUpdateMode = files !== null && !options.forceCreate;
    if (isFixMode || isDebugMode) {
      isUpdateMode = true;
      options.skipWarning = true;
    }

    if (isUpdateMode && !options.skipWarning && !isFixMode && !isDebugMode) {
      const promptLower = promptToUse.toLowerCase().trim();

      const isErrorLog = /(error|failed|fail|compile|exception|traceback|syntax|expected|caused by|dismissed|not working|cannot|can not|can't|cant|dont|don't|doesnt|doesn't|wont|won't|bug|broken|issue|missing)/i.test(promptLower) || promptLower.includes('```');

      const explicitNewProject = /(build|create|generate|develop|start)\s+(?:a\s+|an\s+|the\s+|new\s+|a\s+new\s+|brand\s+new\s+|fresh\s+)?(?:[a-zA-Z0-9_-]+\s+){0,3}(app|project|website|site|platform|dashboard|application|clone|game|portfolio|portal|system)\b/i.test(promptLower);

      if (explicitNewProject && !isErrorLog) {
        setPendingGenerateOptions(options);
        setOverwriteWarningOpen(true);
        return;
      }
    }

    setOverwriteWarningOpen(false);

    let currentMessages = options.overrideMessages !== undefined ? options.overrideMessages : messages;
    let currentFilesState = files;
    // Locals — React state setters do not update closed-over values mid-async
    let sessionChatId: string | null = currentChatId;
    let sessionPrefs: ProjectPrefs = currentSessionPrefs();

    if (options.forceCreate) {
      currentMessages = [];
      currentFilesState = null;
      setFiles(null);
      setMessages([]);
      setCurrentChatId(null);
      setPrefsDraft({ ...DEFAULT_PROJECT_PREFS });
      sessionChatId = null;
      sessionPrefs = { ...DEFAULT_PROJECT_PREFS };
      isUpdateMode = false;
    }

    if (vmRef.current && isUpdateMode) {
      try {
        const fsSnapshot = await getFsSnapshot(vmRef.current);
        if (fsSnapshot && Object.keys(fsSnapshot).length > 0) {
          const syncedFiles: ProjectFiles = {};
          Object.entries(fsSnapshot).forEach(([path, content]) => {
            if (
              path.includes('node_modules') ||
              path.includes('.next') ||
              path.includes('dist') ||
              path.includes('.git') ||
              path.includes('package-lock.json')
            ) return;

            const cleanPath = path.startsWith('/') ? path : `/${path}`;
            syncedFiles[cleanPath] = content;
          });
          currentFilesState = syncedFiles;
          setFiles(syncedFiles);
        }
      } catch (syncErr) {
        console.warn("Failed to sync StackBlitz FS:", syncErr);
      }
    }

    const activeTags: string[] = [];
    if (currentFilesState) {
      Object.keys(currentFilesState).forEach(key => {
        if (promptToUse.includes(`@${key}`)) {
          activeTags.push(key);
        }
      });
    }

    const imagesToSend = attachedImages.length > 0 ? attachedImages : undefined;

    let userContent = promptToUse || "Please implement the attached design.";
    if (isFixMode && errorsForFix.length > 0) {
      userContent +=
        `\n\n--- Runtime/compile errors ---\n` +
        errorsForFix
          .slice(0, 5)
          .map((e, i) => `${i + 1}. ${e.slice(0, 1500)}`)
          .join("\n\n");
    }
    if (isDebugMode && reviewForDebug) {
      userContent += `\n\n--- Code review / findings ---\n${reviewForDebug.slice(0, 6000)}`;
    }

    const newMessagesToSend: Message[] = [
      ...currentMessages,
      {
        id: generateUniqueId(),
        role: "user",
        content: userContent,
        images: imagesToSend,
      },
    ];
    setMessages(newMessagesToSend);

    if (options.overridePrompt === undefined) setInputPrompt("");
    setAttachedImages([]);
    setMentionOpen(false);

    if (isUpdateMode) setIsUpdating(true);
    else setLoading(true);

    setError(null);
    setContinueState(null);

    const continueSnapshot = {
      prompt: promptToUse,
      agentMode: isFixMode
        ? ("agent" as AgentMode)
        : isDebugMode
          ? ("debug" as AgentMode)
          : activeAgentMode,
      mode: isFixMode ? ("fix" as const) : isDebugMode ? ("debug" as const) : undefined,
      reviewText: isDebugMode ? reviewForDebug : undefined,
      runtimeErrors: isFixMode ? errorsForFix : undefined,
      seedPlot: options.seedPlot || null,
    };

    const controller = new AbortController();
    setAbortController(controller);

    const activeFramework = options.overrideFramework || framework;
    let streamedVisible = "";

    if (sessionChatId) {
      const syncMode = isUpdateMode ? 'refactor' : (!currentFilesState ? 'architect' : 'chat');
      const typingId = sessionChatId;
      setTimeout(() => {
        fetch('/api/share/typing', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: typingId, mode: syncMode })
        }).catch(() => { });
      }, 0);
    }

    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: newMessagesToSend,
          attachedImages: imagesToSend,
          currentFiles: currentFilesState,
          customApiKey,
          framework: bootFrameworkId(
            resolveProjectProfile({
              mode: stackMode,
              presetId: framework,
              customStack,
              prompt: promptToUse,
              files: currentFilesState,
            })
          ) || activeFramework,
          stackMode,
          customStack: stackMode === "custom" ? customStack : undefined,
          projectProfile: resolveProjectProfile({
            mode: stackMode,
            presetId: framework,
            customStack,
            prompt: promptToUse,
            files: currentFilesState,
          }),
          taggedFiles: activeTags,
          agentMode: isFixMode
            ? "agent"
            : isDebugMode
              ? "debug"
              : activeAgentMode,
          seedPlot: options.seedPlot || undefined,
          mode: isFixMode ? "fix" : isDebugMode ? "debug" : undefined,
          runtimeErrors: isFixMode ? errorsForFix : undefined,
          reviewText: isDebugMode ? reviewForDebug : undefined,
          findings: isDebugMode ? options.findings : undefined,
          prefs: sessionPrefs,
        }),
        signal: controller.signal
      });

      if (!res.ok) {
        throw new Error(
          messageFromApiFailure(
            await res.text(),
            "Failed to process request"
          )
        );
      }

      if (isDebugMode) {
        setIsDebugOpen(false);
        setDebugReviewText("");
      }

      setLoading(false);
      setIsStreaming(true);

      const streamingAssistantId = generateUniqueId();
      let liveThinkingExpanded = false;
      setMessages(prev => [
        ...prev,
        { id: streamingAssistantId, role: "assistant", content: "" },
      ]);

      const reader = res.body?.getReader();
      const decoder = new TextDecoder();
      let rawText = "";
      let visibleText = "";

      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          const chunk = decoder.decode(value, { stream: true });
          rawText += chunk;
          visibleText = visibleStreamText(rawText);
          streamedVisible = visibleText;
          const { thinking: liveThinking } = extractThinking(rawText);

          setMessages(prev => {
            const updated = [...prev];
            updated[updated.length - 1] = {
              ...updated[updated.length - 1],
              content: visibleText + " ▍",
              thinking: liveThinking || updated[updated.length - 1].thinking,
            };
            return updated;
          });
          if (liveThinking && !liveThinkingExpanded) {
            liveThinkingExpanded = true;
            setThinkingExpanded((prev) => ({
              ...prev,
              [streamingAssistantId]: true,
            }));
          }
        }
      }

      setIsStreaming(false);

      const parsed = parseGenerateStream(rawText, currentFilesState || {});
      let isConversational = false;
      let assistantMessage =
        parsed.assistantVisibleText.trim() ||
        (isUpdateMode
          ? "I have updated the files as requested."
          : "Project generated successfully! What should we build next?");

      if (parsed.mismatchTarget) {
        const targetFramework = parsed.mismatchTarget;
        if (targetFramework === activeFramework) {
          assistantMessage =
            "I encountered a minor generation error parsing the framework. Please click 'Generate' again to retry.";
          isConversational = true;
        } else {
          setMismatchData({ target: targetFramework, prompt: promptToUse });
          setMessages(newMessagesToSend);
          setIsUpdating(false);
          setAbortController(null);
          return;
        }
      }

      if (parsed.appliedChanges === 0) {
        isConversational = true;
      }

      // Plan / Ask never mutate the workspace
      if (activeAgentMode === "plan" || activeAgentMode === "ask") {
        isConversational = true;
      }

      const pipelineFailed = /\[Agent:\s*Pipeline\]\s*Failed:/i.test(rawText);
      // Fix/debug must apply patches; plain agent chat during update can be conversational
      const patchMiss =
        (isFixMode || isDebugMode) && parsed.appliedChanges === 0;
      // Create/build run returned prose but no parseable files — offer Continue
      const noFilesOnCreate =
        !isUpdateMode &&
        activeAgentMode !== "plan" &&
        activeAgentMode !== "ask" &&
        parsed.appliedChanges === 0 &&
        (!currentFilesState || Object.keys(currentFilesState).length === 0);

      if (activeAgentMode === "plan") {
        const plot = extractPlotFromText(rawText) || extractPlotFromText(assistantMessage);
        if (plot) setPendingPlot(plot);
      } else if (options.seedPlot) {
        setPendingPlot(null);
      }

      // Phase 7: propose Hive rules — user must Accept (never silent save)
      const newRuleMatches = [...rawText.matchAll(/<NEW_RULE>([\s\S]*?)<\/NEW_RULE>/gi)];
      if (newRuleMatches.length > 0 && userId) {
        const proposed = newRuleMatches
          .map((m) => m[1]?.trim() || "")
          .filter(Boolean);
        if (proposed.length) {
          setPendingHiveRules((prev) => [...prev, ...proposed].slice(0, 8));
        }
      }

      const profileForApply = resolveProjectProfile({
        mode: stackMode,
        presetId: framework,
        customStack,
        prompt: promptToUse,
        files: currentFilesState,
      });

      const bootId =
        bootFrameworkId(profileForApply) ||
        (profileForApply.webcontainer ? activeFramework : "");

      const cleanData = isConversational
        ? currentFilesState || {}
        : sanitizeAndPrepareFiles(
            parsed.files,
            bootId || "custom",
            isUpdateMode,
            {
              webcontainer: profileForApply.webcontainer,
            }
          );
      const patchSet = computePatchSet(
        currentFilesState || {},
        cleanData,
        parsed.destroyPaths
      );
      const shouldReviewPatches =
        !isConversational &&
        !autoApplyPatches &&
        patchSet.changes.length > 0 &&
        (isUpdateMode || isFixMode || isDebugMode);

      if (!isConversational) {
        if (shouldReviewPatches) {
          setPendingPatchReview({
            patchSet,
            cleanData,
            destroyPaths: parsed.destroyPaths,
            isUpdateMode,
          });
          setActiveView("code");
        } else {
          setFiles(cleanData);
          setActiveView("code");
          if (typeof window !== "undefined") {
            (window as Window & { _pendingDestroys?: string[] })._pendingDestroys =
              parsed.destroyPaths;
          }
        }
      } else if (typeof window !== "undefined") {
        (window as Window & { _pendingDestroys?: string[] })._pendingDestroys =
          parsed.destroyPaths;
      }

      const { thinking: thinkingFromRaw } = extractThinking(rawText);
      const finalMessages: Message[] = [
        ...newMessagesToSend,
        {
          id: streamingAssistantId,
          role: "assistant",
          content: assistantMessage,
          fileSnapshot: cleanData,
          thinking: thinkingFromRaw || parsed.thinkingText || undefined,
        },
      ];
      setMessages(finalMessages);

      if (pipelineFailed || patchMiss || noFilesOnCreate) {
        setContinueState(continueSnapshot);
        setError(
          pipelineFailed
            ? "Agent pipeline failed partway through. Click Continue to retry."
            : "No code changes were applied. Click Continue to retry with more context."
        );
      }

      const chatId = sessionChatId || generateUniqueId();
      const existingChat = sessionChatId ? history.find(h => h.id === sessionChatId) : null;
      let chatTitle = existingChat?.title;

      if (!chatTitle) {
        const chatTitleText = newMessagesToSend[newMessagesToSend.length - 1].content || "New Project";
        chatTitle = chatTitleText.split('\n')[0].slice(0, 30) + (chatTitleText.length > 30 ? "..." : "");
      }

      const historyMessages = finalMessages.map(msg => {
        if (msg.images || msg.image) {
          const imgCount = msg.images ? msg.images.length : 1;
          return { ...msg, image: undefined, images: undefined, content: `[${imgCount} Image(s) Provided] ${msg.content}` };
        }
        return msg;
      });

      const newChat: ChatSession = {
        id: chatId,
        title: chatTitle,
        messages: historyMessages,
        framework: activeFramework,
        stackMode,
        customStack: stackMode === "custom" ? customStack : undefined,
        files: shouldReviewPatches ? currentFilesState || {} : cleanData,
        isPinned: existingChat?.isPinned || false,
        isShared: existingChat?.isShared || false,
        isDeleted: false,
        collaborators: existingChat?.collaborators || [],
        userId: userId || undefined,
        timestamp: Date.now(),
        revision: existingChat?.revision,
        prefs: existingChat?.prefs ?? sessionPrefs,
        checkpoints: existingChat?.checkpoints ?? [],
      };

      if (sessionChatId && !options.forceCreate) {
        saveHistory(history.map(h => h.id === chatId ? newChat : h), newChat);
      } else {
        setCurrentChatId(chatId);
        saveHistory([newChat, ...history], newChat);
      }

      if (isConversational) return;

      // Clear captured errors after a successful code update (fix or generate)
      if (!isConversational && parsed.appliedChanges > 0 && !shouldReviewPatches) {
        setRuntimeErrors([]);
        // Phase 1: one-shot auto-fix if preview errors return after this fix
        if (isFixMode) autoFixArmedRef.current = true;
      }

      if (vmRef.current && isUpdateMode && !shouldReviewPatches) {
        try {
          const diffFiles: Record<string, string> = {};
          Object.entries(cleanData).forEach(([path, content]) => {
            // ONLY add the file to the update queue if the content actually changed
            if (!currentFilesState || currentFilesState[path] !== content) {
              const cleanPath = path.replace(/^\//, "");
              diffFiles[cleanPath] = content;
            }
          });

          // 🚀 Execute the File Deletions inside the WebContainer OS
          const customWindow = window as Window & { _pendingDestroys?: string[] };
          const pendingDestroys = customWindow._pendingDestroys || [];

          if (Object.keys(diffFiles).length > 0 || pendingDestroys.length > 0) {
            await applyFsDiff(vmRef.current, {
              create: diffFiles,
              destroy: pendingDestroys
            });
            customWindow._pendingDestroys = []; // Clear queue
          }
        } catch {
          setPreviewKey(prev => prev + 1);
        }
      } else if (!shouldReviewPatches) {
        setPreviewKey(prev => prev + 1);
      }

    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        console.log("Generation stopped by user.");
        setContinueState(continueSnapshot);

        let persistedMessages: Message[] = [];
        setMessages((prev) => {
          if (!prev.length) {
            persistedMessages = newMessagesToSend;
            return prev;
          }
          const updated = [...prev];
          const last = updated[updated.length - 1];
          if (last?.role === "assistant") {
            updated[updated.length - 1] = {
              ...last,
              content: `${(last.content || "").replace(/\s*⏳\s*$/, "").trim()}\n\n*[Run stopped — click Continue to resume]*`,
            };
          }
          persistedMessages = updated;
          return updated;
        });

        // Persist aborted runs so History / cloud sync / Continue survive refresh
        const chatId = sessionChatId || generateUniqueId();
        const existingChat = sessionChatId
          ? history.find((h) => h.id === sessionChatId)
          : null;
        const titleSource =
          newMessagesToSend[newMessagesToSend.length - 1]?.content ||
          "Stopped run";
        const historyMessages = (
          persistedMessages.length ? persistedMessages : newMessagesToSend
        ).map((msg) => {
          if (msg.images || msg.image) {
            const imgCount = msg.images ? msg.images.length : 1;
            return {
              ...msg,
              image: undefined,
              images: undefined,
              content: `[${imgCount} Image(s) Provided] ${msg.content}`,
            };
          }
          return msg;
        });
        const draft: ChatSession = {
          id: chatId,
          title:
            existingChat?.title ||
            titleSource.split("\n")[0].slice(0, 30) +
              (titleSource.length > 30 ? "..." : ""),
          messages: historyMessages,
          framework: activeFramework,
          stackMode,
          customStack: stackMode === "custom" ? customStack : undefined,
          files: filesRef.current || files || {},
          isPinned: existingChat?.isPinned || false,
          isShared: existingChat?.isShared || false,
          isDeleted: false,
          collaborators: existingChat?.collaborators || [],
          userId: userId || undefined,
          timestamp: Date.now(),
          revision: existingChat?.revision,
          prefs: existingChat?.prefs ?? sessionPrefs,
          checkpoints: existingChat?.checkpoints ?? [],
        };
        if (!sessionChatId) setCurrentChatId(chatId);
        if (sessionChatId && existingChat) {
          saveHistory(
            history.map((h) => (h.id === chatId ? draft : h)),
            draft
          );
        } else {
          saveHistory([draft, ...history], draft);
        }
      } else {
        const rawError =
          err instanceof Error ? err.message : "An unexpected error occurred";
        const parsedError = messageFromApiFailure(rawError, rawError);
        const errorMessage =
          parsedError.includes("429") || parsedError.includes("Quota")
            ? "⚠️ High Traffic Alert: The daily free-tier AI limit has been reached. Please check back tomorrow, or enter your own API Key in settings."
            : parsedError;

        // Preserve streamed partial assistant output and offer Continue when useful
        const cleanedStream = streamedVisible.replace(/\s*▍\s*$/, "").trim();
        const hadPartial =
          /\[Agent:/.test(cleanedStream) || cleanedStream.length > 40;
        if (hadPartial) {
          setContinueState(continueSnapshot);
          setMessages((prev) => {
            if (!prev.length) {
              return [
                ...newMessagesToSend,
                {
                  id: generateUniqueId(),
                  role: "assistant",
                  content: `${cleanedStream}\n\n*[Run interrupted — click Continue to resume]*`,
                },
              ];
            }
            const updated = [...prev];
            const last = updated[updated.length - 1];
            if (last?.role === "assistant") {
              updated[updated.length - 1] = {
                ...last,
                content: `${cleanedStream}\n\n*[Run interrupted — click Continue to resume]*`,
              };
              return updated;
            }
            return [
              ...updated,
              {
                id: generateUniqueId(),
                role: "assistant",
                content: `${cleanedStream}\n\n*[Run interrupted — click Continue to resume]*`,
              },
            ];
          });
        } else {
          setMessages(newMessagesToSend);
        }
        setError(errorMessage);
      }
    } finally {
      setAbortController(null);
      setLoading(false);
      setIsUpdating(false);
      setIsStreaming(false);
      setIsGeneratingRemote(false);
      setIsArchitectingRemote(false);
      setIsRefactoringRemote(false);
    }
  };

  handleGenerateRef.current = handleGenerate;

  // Phase 1 optional one-shot auto-fix when errors return after a successful Fix apply
  useEffect(() => {
    if (!autoFixArmedRef.current) return;
    if (!runtimeErrors.length || !files || loading || isUpdating || isStreaming || isReadOnly) {
      return;
    }
    autoFixArmedRef.current = false;
    const errs = [...runtimeErrors];
    void handleGenerateRef.current?.({
      mode: "fix",
      skipWarning: true,
      runtimeErrors: errs,
      overridePrompt:
        "Auto-fix follow-up: previous patch did not clear these runtime/compile errors. Apply the smallest remaining surgical patches only.",
    });
  }, [runtimeErrors, files, loading, isUpdating, isStreaming, isReadOnly]);

  const loadChat = async (chat: ChatSession) => {
    if (currentChatId === chat.id) {
      setActiveTab('workspace');
      setChatCollapsed(false);
      return;
    }

    const previousFramework = framework;
    setChatCollapsed(false);
    setExplorerOpen(true);
    setWcError(null);

    if (chat.messages) {
      setMessages(chat.messages);
    } else if (chat.prompt) {
      setMessages([{ id: generateUniqueId(), role: "user", content: chat.prompt }, { id: generateUniqueId(), role: "assistant", content: "Project loaded from legacy history." }]);
    }

    setFramework(chat.framework);
    if (chat.stackMode === "auto" || chat.stackMode === "preset" || chat.stackMode === "custom") {
      setStackMode(chat.stackMode);
    } else {
      setStackMode("preset");
    }
    setCustomStack(typeof chat.customStack === "string" ? chat.customStack : "");
    setPrefsDraft(normalizeProjectPrefs(chat.prefs));
    setCurrentChatId(chat.id);
    setActiveTab('workspace');

    const hasFiles = chat.files && Object.keys(chat.files).length > 0;

    if (hasFiles) {
      if (vmRef.current && previousFramework === chat.framework && filesRef.current && Object.keys(filesRef.current).length > 0) {
        const diffFiles: Record<string, string> = {};
        Object.entries(chat.files).forEach(([path, content]) => {
          diffFiles[path.replace(/^\//, "")] = content;
        });

        const destroyFiles: string[] = [];
        Object.keys(filesRef.current).forEach(path => {
          if (!chat.files[path]) {
            destroyFiles.push(path.replace(/^\//, ""));
          }
        });

        setFiles(chat.files);
        setActiveView("code");

        try {
          await applyFsDiff(vmRef.current, { create: diffFiles, destroy: destroyFiles });
          return;
        } catch {
          setPreviewKey(prev => prev + 1);
        }
      } else {
        setFiles(chat.files);
        setActiveView("code");
        setPreviewKey(prev => prev + 1);
      }
    } else {
      setFiles(null);
    }
  };

  const togglePin = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const chatToUpdate = history.find(h => h.id === id);
    if (!chatToUpdate) return;

    const updatedChat = { ...chatToUpdate, isPinned: !chatToUpdate.isPinned };
    const updated = history.map(h => h.id === id ? updatedChat : h);
    saveHistory(updated, updatedChat);
    setMenuOpenId(null);
  };

  const softDeleteChat = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const chatToUpdate = history.find(h => h.id === id);
    if (!chatToUpdate) return;

    const updatedChat = { ...chatToUpdate, isDeleted: true, isPinned: false };
    const updated = history.map(h => h.id === id ? updatedChat : h);
    saveHistory(updated, updatedChat);

    if (currentChatId === id) {
      setFiles(null);
      setMessages([]);
      setInputPrompt("");
      setCurrentChatId(null);
      setActiveTab('history');
    }
    setMenuOpenId(null);
  };

  const restoreChat = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const chatToUpdate = history.find(h => h.id === id);
    if (!chatToUpdate) return;

    const updatedChat = { ...chatToUpdate, isDeleted: false };
    const updated = history.map(h => h.id === id ? updatedChat : h);
    saveHistory(updated, updatedChat);
    setMenuOpenId(null);
  };

  const permanentDeleteChat = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setConfirmDelete({ type: 'single', id });
    setMenuOpenId(null);
  };

  const emptyTrash = () => {
    setConfirmDelete({ type: 'all' });
  };

  const executeDelete = async () => {
    if (!confirmDelete) return;

    if (confirmDelete.type === 'single' && confirmDelete.id) {
      const updated = history.filter(h => h.id !== confirmDelete.id);
      if (userId) {
        fetch(`/api/history/delete`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: confirmDelete.id })
        }).catch(() => console.warn("Could not delete from remote DB"));
      }
      saveHistory(updated);
    }
    else if (confirmDelete.type === 'all') {
      const deletedItems = history.filter(h => h.isDeleted);
      const remainingItems = history.filter(h => !h.isDeleted);

      setHistory(remainingItems);

      if (userId) {
        try {
          await Promise.all(deletedItems.map(item =>
            fetch(`/api/history/delete`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: item.id })
            })
          ));
        } catch {
          console.warn("Could not empty all items from remote DB");
        }
      } else {
        try {
          localStorage.setItem("spark_chat_history", JSON.stringify(remainingItems));
        } catch {
          // Ignored
        }
      }
    }

    setConfirmDelete(null);
  };

  const saveRename = (id: string, e: React.MouseEvent | React.KeyboardEvent) => {
    e.stopPropagation();
    const chatToUpdate = history.find(h => h.id === id);
    if (!chatToUpdate) return;

    const updatedChat = { ...chatToUpdate, title: editTitle };
    const updated = history.map(h => h.id === id ? updatedChat : h);
    saveHistory(updated, updatedChat);
    setEditingChatId(null);
  };

  const startRename = (chat: ChatSession, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingChatId(chat.id);
    setEditTitle(chat.title);
    setMenuOpenId(null);
  };

  const batchMoveToTrash = async () => {
    if (selectedChatIds.size === 0) return;

    const updatedHistory = history.map(h =>
      selectedChatIds.has(h.id) ? { ...h, isDeleted: true, isPinned: false } : h
    );

    saveHistory(updatedHistory);

    // 🚀 NEW: Wait for ALL database updates to finish before letting the function complete!
    if (userId) {
      const syncPromises = Array.from(selectedChatIds).map(id => {
        const chatToUpdate = updatedHistory.find(h => h.id === id);
        if (chatToUpdate) {
          return fetch("/api/history/save", {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(chatToUpdate),
          }).catch(() => console.warn("Failed to sync batch trash to DB"));
        }
        return Promise.resolve();
      });

      await Promise.all(syncPromises);
    }

    if (currentChatId && selectedChatIds.has(currentChatId)) {
      setFiles(null);
      setMessages([]);
      setInputPrompt("");
      setCurrentChatId(null);
      setActiveTab('history');
    }

    setIsSelectionMode(false);
    setSelectedChatIds(new Set());
  };

  const handleRebootSandbox = () => {
    bootGenerationRef.current += 1;
    if (previewRetryTimerRef.current) {
      clearTimeout(previewRetryTimerRef.current);
      previewRetryTimerRef.current = null;
    }
    try {
      devProcessRef.current?.kill();
    } catch {
      /* ignore */
    }
    devProcessRef.current = null;
    installedPkgHashRef.current = null;
    setWcError(null);
    setPreviewUrl(null);
    setPreviewStatus("booting");
    setPreviewKey((prev) => prev + 1);
  };

  const handleDevelopNew = () => {
    // Cancel any in-flight generation so we don't resurrect a half-started workspace.
    if (abortController) {
      abortController.abort();
      setAbortController(null);
    }
    setLoading(false);
    setIsStreaming(false);
    setIsUpdating(false);
    setIsGeneratingRemote(false);
    setIsArchitectingRemote(false);
    setIsRefactoringRemote(false);
    setContinueState(null);
    setError(null);
    setFiles(null);
    setMessages([]);
    setInputPrompt("");
    setCurrentChatId(null);
    setPrefsDraft({ ...DEFAULT_PROJECT_PREFS });
    setActiveTab("workspace");
    setChatCollapsed(false);
    setExplorerOpen(true);
    setWcError(null);
    setPreviewUrl(null);
    setPreviewStatus("idle");
    setPreviewKey(0);
    setNavHistory([]);
    setNavIndex(-1);
  };

  /** Close chat rail — if no project files exist, return to home instead of an empty workspace. */
  const handleCloseChatPanel = () => {
    if (!files) {
      handleDevelopNew();
      return;
    }
    setChatCollapsed(true);
  };

  const openEditorFile = (path: string) => {
    setSelectedFile(path);
    setOpenTabs((tabs) => (tabs.includes(path) ? tabs : [...tabs, path].slice(-12)));
    setActiveView("code");
  };

  const applyPendingPatches = async (selectedPaths: string[]) => {
    const pending = pendingPatchReview;
    if (!pending) return;
    const selected = new Set(selectedPaths.map((p) => (p.startsWith("/") ? p : `/${p}`)));
    const next: ProjectFiles = { ...(files || {}) };
    const destroy: string[] = [];

    for (const change of pending.patchSet.changes) {
      if (!selected.has(change.path)) continue;
      if (change.kind === "delete") {
        delete next[change.path];
        destroy.push(change.path.replace(/^\//, ""));
      } else if (change.after !== null) {
        next[change.path] = change.after;
      }
    }

    // Include unselected paths from current workspace; merge full cleanData for selected creates/updates already done
    setFiles(next);
    setPendingPatchReview(null);
    setRuntimeErrors([]);
    if (typeof window !== "undefined") {
      (window as Window & { _pendingDestroys?: string[] })._pendingDestroys = destroy;
    }

    if (currentChatId) {
      const existing = history.find((h) => h.id === currentChatId);
      if (existing) {
        const updated = { ...existing, files: next, timestamp: Date.now() };
        saveHistory(
          history.map((h) => (h.id === currentChatId ? updated : h)),
          updated
        );
      }
    }

    if (vmRef.current && pending.isUpdateMode) {
      try {
        const create: Record<string, string> = {};
        for (const change of pending.patchSet.changes) {
          if (!selected.has(change.path) || change.kind === "delete" || change.after === null) {
            continue;
          }
          create[change.path.replace(/^\//, "")] = change.after;
        }
        if (Object.keys(create).length > 0 || destroy.length > 0) {
          await applyFsDiff(vmRef.current, { create, destroy });
        }
      } catch {
        setPreviewKey((prev) => prev + 1);
      }
    } else {
      setPreviewKey((prev) => prev + 1);
    }

    const first = selectedPaths[0];
    if (first) openEditorFile(first.startsWith("/") ? first : `/${first}`);
  };

  const rejectPendingPatches = () => {
    setPendingPatchReview(null);
  };

  const runMonacoAction = (id: string) => {
    try {
      const ed = monacoEditorRef.current;
      if (!ed) return;
      const action = ed.getAction?.(id);
      if (action?.run) {
        void action.run();
        return;
      }
      ed.trigger?.("spark-menu", id, null);
    } catch {
      /* ignore */
    }
  };

  const handleIdeMenuAction = (action: SparkMenuAction) => {
    switch (action) {
      case "newTextFile": {
        if (!files) return;
        const base = "/untitled";
        let path = `${base}.txt`;
        let i = 1;
        while (files[path] != null || files[path.replace(/^\//, "")] != null) {
          path = `${base}-${i}.txt`;
          i += 1;
        }
        setFiles((prev) => (prev ? { ...prev, [path]: "" } : { [path]: "" }));
        setSelectedFile(path);
        setActiveView("code");
        setExplorerOpen(true);
        break;
      }
      case "newProject":
        handleDevelopNew();
        break;
      case "openZip":
        fileInputRef.current?.click();
        break;
      case "openRecent":
        setActiveTab("history");
        setChatCollapsed(false);
        break;
      case "save":
      case "saveAll":
        // Autosync already persists editor edits to the sandbox / history.
        pushOutputLog(action === "save" ? "Saved current file." : "Saved all files.");
        break;
      case "preferences":
        setIsSettingsOpen(true);
        break;
      case "closeEditor":
        setSelectedFile(null);
        break;
      case "closeProject":
        handleDevelopNew();
        break;
      case "undo":
        monacoEditorRef.current?.trigger?.("spark-menu", "undo", null);
        break;
      case "redo":
        monacoEditorRef.current?.trigger?.("spark-menu", "redo", null);
        break;
      case "cut":
        monacoEditorRef.current?.trigger?.("spark-menu", "cut", null);
        break;
      case "copy":
        monacoEditorRef.current?.trigger?.("spark-menu", "copy", null);
        break;
      case "paste":
        monacoEditorRef.current?.trigger?.("spark-menu", "paste", null);
        break;
      case "find":
        setActiveView("code");
        runMonacoAction("actions.find");
        break;
      case "replace":
        setActiveView("code");
        runMonacoAction("editor.action.startFindReplaceAction");
        break;
      case "findInFiles":
        setExplorerOpen(true);
        setActiveView("code");
        break;
      case "goToFile":
        setGoToFileOpen(true);
        setActiveView("code");
        break;
      case "selectAll":
        monacoEditorRef.current?.trigger?.("spark-menu", "selectAll", null);
        break;
      case "commandPalette":
        setCommandPaletteOpen(true);
        break;
      case "explorer":
        setExplorerOpen(true);
        setActiveView("code");
        break;
      case "problems":
        setIsTerminalOpen(true);
        setPanelTab("problems");
        break;
      case "output":
        setIsTerminalOpen(true);
        setPanelTab("output");
        break;
      case "debugConsole":
        setIsTerminalOpen(true);
        setPanelTab("debug");
        break;
      case "terminal":
        setIsTerminalOpen(true);
        setPanelTab("terminal");
        setTimeout(() => fitAddonRef.current?.fit(), 50);
        break;
      case "preview":
        setActiveView("preview");
        break;
      case "editor":
        setActiveView("code");
        break;
      case "fullscreen":
        setIsFullscreen((v) => !v);
        break;
      case "chat":
        setChatCollapsed(false);
        break;
      case "goToLine": {
        const raw = window.prompt("Go to line:", "1");
        const line = Number(raw);
        if (!Number.isFinite(line) || line < 1) break;
        setActiveView("code");
        try {
          monacoEditorRef.current?.revealLineInCenter?.(line);
          monacoEditorRef.current?.setPosition?.({ lineNumber: line, column: 1 });
          monacoEditorRef.current?.focus?.();
        } catch {
          /* ignore */
        }
        break;
      }
      case "back": {
        if (navIndex <= 0) break;
        const nextIdx = navIndex - 1;
        const path = navHistory[nextIdx];
        if (!path) break;
        navSilentRef.current = true;
        setNavIndex(nextIdx);
        setSelectedFile(path);
        setActiveView("code");
        break;
      }
      case "forward": {
        if (navIndex < 0 || navIndex >= navHistory.length - 1) break;
        const nextIdx = navIndex + 1;
        const path = navHistory[nextIdx];
        if (!path) break;
        navSilentRef.current = true;
        setNavIndex(nextIdx);
        setSelectedFile(path);
        setActiveView("code");
        break;
      }
      case "runPreview":
        setActiveView("preview");
        handleRebootSandbox();
        break;
      case "restart":
        handleRebootSandbox();
        break;
      case "stop":
        handleStopGeneration();
        break;
      case "review":
        setIsDebugOpen(true);
        break;
      case "newTerminal":
        handleNewTerminal();
        break;
      case "splitTerminal":
        handleSplitTerminal();
        break;
      case "killTerminal":
        handleKillTerminal();
        break;
      case "welcome":
        handleDevelopNew();
        break;
      case "about":
        setAboutOpen(true);
        break;
      case "shortcuts":
        setShortcutsOpen(true);
        break;
      case "share":
        if (isOwner) setIsShareModalOpen(true);
        break;
      case "export":
        if (!isReadOnly) setIsGithubModalOpen(true);
        break;
      case "agentMode":
        setAgentMode("agent");
        setChatCollapsed(false);
        break;
      case "askMode":
        setAgentMode("ask");
        setChatCollapsed(false);
        break;
      case "planMode":
        setAgentMode("plan");
        setChatCollapsed(false);
        break;
      default:
        break;
    }
  };

  const sortedHistory = [...history].sort((a, b) => {
    if (a.isPinned === b.isPinned) return b.timestamp - a.timestamp;
    return a.isPinned ? -1 : 1;
  });

  const availableFiles = files ? Object.keys(files).filter(k => !k.startsWith('/node_modules') && !k.startsWith('/.next')) : [];
  const filteredFiles = availableFiles.filter(f => f.toLowerCase().includes(mentionQuery.toLowerCase()));

  const openProjectFile = (path: string) => {
    setSelectedFile(path);
    setActiveView("code");
    setExplorerOpen(true);
    setIsFullscreen(false);
    setChatFilesMenuOpen(false);
  };

  const toggleFilesMenu = () => {
    if (!files) return;
    setActiveView("code");
    // If explorer is hidden, reopen it first (don't leave users stuck with no file tree).
    if (!explorerOpen) {
      setExplorerOpen(true);
      setChatFilesMenuOpen(false);
      return;
    }
    setExplorerOpen(true);
    setChatFilesMenuOpen((v) => !v);
  };

  const renderFilesMenu = (paths: string[], placement: "below" | "above" = "below") => (
    <div
      className={`absolute z-50 w-72 max-h-72 overflow-y-auto rounded-lg border border-[var(--spark-border)] bg-[var(--spark-bg-elevated)] shadow-[0_16px_40px_-12px_rgba(0,0,0,0.65)] custom-scrollbar ${
        placement === "above" ? "bottom-full left-0 mb-1" : "top-full left-0 mt-1"
      }`}
    >
      <div className="sticky top-0 px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--spark-text-faint)] bg-[var(--spark-bg-elevated)] border-b border-[var(--spark-border-soft)]">
        Project files · {paths.length}
      </div>
      {paths.length === 0 ? (
        <p className="px-3 py-4 text-xs text-[var(--spark-text-muted)]">No files yet</p>
      ) : (
        paths.map((path) => (
          <button
            key={path}
            type="button"
            onClick={() => openProjectFile(path)}
            className={`w-full text-left px-3 py-2 text-[12px] font-mono truncate transition-colors ${
              selectedFile === path
                ? "bg-white/[0.08] text-[var(--spark-text)]"
                : "text-[var(--spark-text-muted)] hover:bg-white/[0.05] hover:text-[var(--spark-text)]"
            }`}
            title={path}
          >
            {path.replace(/^\//, "")}
          </button>
        ))
      )}
    </div>
  );

  const handlePromptChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setInputPrompt(val);

    if (!files) return;

    const cursorPos = e.target.selectionStart || 0;
    const textBeforeCursor = val.slice(0, cursorPos);
    const lastAtSymbol = textBeforeCursor.lastIndexOf('@');

    if (lastAtSymbol !== -1) {
      const textAfterAt = textBeforeCursor.slice(lastAtSymbol + 1);
      if (!/\s/.test(textAfterAt)) {
        setMentionQuery(textAfterAt);
        setMentionOpen(true);
        setMentionIndex(0);
        return;
      }
    }
    setMentionOpen(false);
  };

  const insertMention = (filePath: string) => {
    const cursorPos = textareaRef.current?.selectionStart || 0;
    const textBeforeCursor = inputPrompt.slice(0, cursorPos);
    const textAfterCursor = inputPrompt.slice(cursorPos);

    const lastAtSymbol = textBeforeCursor.lastIndexOf('@');
    if (lastAtSymbol !== -1) {
      const newTextBefore = textBeforeCursor.slice(0, lastAtSymbol) + `@${filePath} `;
      setInputPrompt(newTextBefore + textAfterCursor);
      setMentionOpen(false);

      setTimeout(() => {
        if (textareaRef.current) {
          textareaRef.current.focus();
          const newPos = newTextBefore.length;
          textareaRef.current.setSelectionRange(newPos, newPos);
        }
      }, 0);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (mentionOpen && filteredFiles.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setMentionIndex((prev) => (prev + 1) % filteredFiles.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setMentionIndex((prev) => (prev - 1 + filteredFiles.length) % filteredFiles.length);
      } else if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        insertMention(filteredFiles[mentionIndex]);
      } else if (e.key === 'Escape') {
        setMentionOpen(false);
      }
      return;
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleGenerate();
    }
  };

  if (!isLoaded) {
    return (
      <div className="spark-shell flex h-screen w-full items-center justify-center">
        <Loader2 className="w-7 h-7 text-[var(--spark-accent)] animate-spin" />
      </div>
    );
  }

  const renderedList = (() => {
    if (activeTab === 'trash') return sortedHistory.filter(h => h.isDeleted && (!h.userId || h.userId === user?.id));
    if (activeTab === 'shared') return sortedHistory.filter(h => !h.isDeleted && h.userId && h.userId !== user?.id);
    return sortedHistory.filter(h => !h.isDeleted && (!h.userId || h.userId === user?.id));
  })();

  const STARTER_CHIPS = listStarters();

  const isEmptyHome =
    !files &&
    messages.length === 0 &&
    activeTab === "workspace" &&
    !loading &&
    !isUpdating &&
    !isStreaming &&
    !isArchitectingRemote &&
    !isRefactoringRemote;

  return (
    <div className="spark-shell flex flex-col lg:flex-row h-screen w-full overflow-hidden relative selection:bg-[rgba(212,160,23,0.25)] lg:items-stretch">

      {!userId && !isGuest && (
        <div className="absolute inset-0 z-[100] flex items-center justify-center bg-[rgba(14,16,20,0.92)] backdrop-blur-sm p-4">
          <div className="bg-[var(--spark-bg-elevated)] border border-[var(--spark-border)] p-10 rounded-2xl w-full max-w-md relative text-center spark-anim-rise">
            <p className="spark-display text-[11px] font-semibold uppercase tracking-[0.22em] text-[var(--spark-accent)] mb-4">
              Spark AI
            </p>
            <h1 className="spark-display text-4xl font-bold text-[var(--spark-text)] mb-3 tracking-tight">
              Sign in to continue
            </h1>
            <p className="text-[var(--spark-text-muted)] mb-8 text-sm leading-relaxed max-w-sm mx-auto">
              <strong className="text-[var(--spark-text)]">Signed in:</strong> cloud history, share, and collab.
              <br />
              <strong className="text-[var(--spark-text)]">Guest:</strong> local-only session (browser storage) — no Mongo sync.
            </p>

            <div className="space-y-3">
              <SignInButton mode="modal">
                <button className="w-full bg-[var(--spark-accent)] hover:bg-[var(--spark-accent-strong)] text-[#1a1408] font-semibold py-3.5 rounded-xl transition-colors active:scale-[0.98]">
                  Sign In
                </button>
              </SignInButton>

              <SignUpButton mode="modal">
                <button className="w-full bg-transparent hover:bg-[var(--spark-bg-soft)] text-[var(--spark-text)] font-semibold py-3.5 rounded-xl border border-[var(--spark-border)] transition-colors active:scale-[0.98]">
                  Create Account
                </button>
              </SignUpButton>

              <div className="pt-5 border-t border-[var(--spark-border-soft)] mt-2">
                <button
                  onClick={() => setIsGuest(true)}
                  className="w-full text-[var(--spark-text-muted)] hover:text-[var(--spark-text)] font-medium py-2 transition-colors text-sm"
                >
                  Continue as Guest
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {userId && presenceCount > 1 && cloudSync === "ok" && (
        <div className="absolute top-3 right-3 z-[80] px-2.5 py-1 rounded-lg border border-emerald-500/25 bg-emerald-500/10 text-[11px] font-medium text-emerald-200/90">
          {presenceCount} online
        </div>
      )}

      {userId &&
        (cloudSync === "offline" ||
          cloudSync === "error" ||
          cloudSync === "conflict" ||
          pusherStatus === "failed") && (
          <div className="absolute top-3 left-1/2 z-[90] -translate-x-1/2 max-w-xl w-[min(92vw,36rem)] px-4 py-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-100/90 text-xs shadow-lg flex items-start gap-2">
            <AlertTriangle size={14} className="shrink-0 text-amber-400 mt-0.5" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-amber-300">
                {cloudSync === "conflict"
                  ? "Cloud conflict"
                  : cloudSync === "offline" || cloudSync === "error"
                    ? "Cloud sync paused"
                    : "Live collab disconnected"}
              </p>
              <p className="text-[11px] text-amber-100/70 mt-0.5">
                {cloudSyncMessage ||
                  (pusherStatus === "failed"
                    ? "Realtime updates unavailable — edits still save when cloud is up."
                    : "Working locally until Mongo is reachable (check Atlas IP whitelist).")}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setCloudSync("unknown");
                setCloudSyncMessage("");
                void fetch("/api/health/mongo", { cache: "no-store" })
                  .then(async (res) => {
                    const data = await res.json().catch(() => ({}));
                    if (res.ok && data.ok) {
                      setCloudSync("ok");
                    } else {
                      setCloudSync("offline");
                      setCloudSyncMessage(
                        typeof data.message === "string"
                          ? data.message
                          : "Still offline"
                      );
                    }
                  })
                  .catch(() => setCloudSync("offline"));
                if (userId) void fetchHistory(currentChatId || undefined);
              }}
              className="shrink-0 text-[11px] font-semibold text-amber-200 hover:text-white px-2 py-1 rounded-lg hover:bg-amber-500/20"
            >
              {cloudSync === "conflict" ? "Reload" : "Retry"}
            </button>
          </div>
        )}

      {isShareModalOpen && currentChatId && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md p-4 animate-in fade-in duration-300">
          <div className="bg-gray-900 border border-gray-800 p-6 rounded-2xl w-full max-w-md shadow-[0_20px_60px_-15px_rgba(0,0,0,0.5)] relative animate-in slide-in-from-top-8 zoom-in-95 duration-300 ease-out">
            <button onClick={() => { setIsShareModalOpen(false); setShareCopied(false); setError(null); }} className="absolute top-4 right-4 text-gray-500 hover:text-white transition-colors">
              <X className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 bg-blue-500/10 rounded-lg"><Share2 className="w-5 h-5 text-blue-500" /></div>
              <h2 className="text-xl font-bold text-white tracking-tight">Share Project</h2>
            </div>

            {error && <div className="mb-4 p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-xs animate-in slide-in-from-top-2">{error}</div>}

            <div className="mb-6">
              <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Invite Collaborator</label>
              <div className="flex gap-2">
                <input
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="developer@gmail.com"
                  className="flex-1 bg-gray-950 border border-gray-800 rounded-xl px-4 py-2.5 text-sm text-gray-300 outline-none focus:border-blue-500 transition-colors"
                />
                <button
                  onClick={() => handleManageCollaborator(inviteEmail, 'add', 'viewer')}
                  disabled={!inviteEmail || isInviting}
                  className="bg-blue-600 hover:bg-blue-500 text-white font-semibold px-4 py-2.5 rounded-xl transition-all shadow-md active:scale-95 disabled:opacity-50 disabled:active:scale-100 flex items-center justify-center min-w-[70px]"
                >
                  {isInviting && inviteEmail ? <Loader2 className="w-4 h-4 animate-spin" /> : "Add"}
                </button>
              </div>
            </div>

            {history.find(h => h.id === currentChatId)?.collaborators && history.find(h => h.id === currentChatId)!.collaborators!.length > 0 && (
              <div className="mb-6 border border-gray-800 rounded-xl bg-gray-950/50 overflow-hidden">
                <div className="px-4 py-2 border-b border-gray-800 bg-gray-900/50 text-xs font-bold text-gray-500 uppercase tracking-wider">Team Members</div>
                <div className="max-h-40 overflow-y-auto custom-scrollbar divide-y divide-gray-800/60">
                  {history.find(h => h.id === currentChatId)!.collaborators!.map((collab, idx) => (
                    <div key={idx} className="flex items-center justify-between px-4 py-3 group">
                      <div className="flex items-center gap-3 truncate pr-2">
                        <div className="w-6 h-6 rounded-full bg-blue-900/40 border border-blue-500/30 flex items-center justify-center text-blue-400 text-[10px] font-bold uppercase shrink-0">
                          {collab.email.substring(0, 2)}
                        </div>
                        <span className="text-sm text-gray-300 truncate">{collab.email}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {updatingCollab === collab.email ? (
                          <Loader2 className="w-4 h-4 animate-spin text-gray-500 mr-2" />
                        ) : (
                          <>
                            <select
                              value={collab.role}
                              onChange={(e) => handleManageCollaborator(collab.email, 'update', e.target.value)}
                              className={`text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-md outline-none cursor-pointer appearance-none text-center ${collab.role === 'editor'
                                ? 'bg-green-500/10 text-green-400 border border-green-500/20 focus:ring-1 focus:ring-green-500'
                                : 'bg-gray-800 text-gray-400 border border-gray-700 focus:ring-1 focus:ring-gray-500'
                                }`}
                            >
                              <option value="viewer">Viewer</option>
                              <option value="editor">Editor</option>
                            </select>
                            <button
                              onClick={() => handleManageCollaborator(collab.email, 'remove')}
                              className="p-1 text-gray-500 hover:text-red-400 hover:bg-red-500/10 rounded transition-colors opacity-0 group-hover:opacity-100"
                              title="Remove user"
                            >
                              <X size={14} />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="bg-gray-950 border border-gray-800 rounded-xl p-4 mb-6 flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold text-white">Public Link</p>
                <p className="text-xs text-gray-500 mt-0.5">Allow anyone with the link to view</p>
              </div>
              <button
                onClick={() => toggleShare(currentChatId, history.find(h => h.id === currentChatId)?.isShared || false)}
                className={`w-11 h-6 rounded-full transition-colors relative ${history.find(h => h.id === currentChatId)?.isShared ? 'bg-blue-600' : 'bg-gray-700'}`}
              >
                <div className={`w-4 h-4 bg-white rounded-full absolute top-1 transition-transform ${history.find(h => h.id === currentChatId)?.isShared ? 'translate-x-6' : 'translate-x-1'}`}></div>
              </button>
            </div>

            {history.find(h => h.id === currentChatId)?.isShared && (
              <div className="animate-in slide-in-from-top-2 fade-in duration-300">
                <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Read-Only Link</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    readOnly
                    value={`${typeof window !== 'undefined' ? window.location.origin : ''}/share/${currentChatId}`}
                    className="w-full bg-gray-950 border border-gray-800 rounded-xl px-4 py-2.5 text-sm text-gray-300 outline-none"
                  />
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(`${window.location.origin}/share/${currentChatId}`);
                      setShareCopied(true);
                      setTimeout(() => setShareCopied(false), 2000);
                    }}
                    className="bg-gray-800 hover:bg-gray-700 text-white p-2.5 rounded-xl transition-all shadow-md active:scale-95 flex items-center justify-center min-w-[44px]"
                  >
                    {shareCopied ? <CheckCheck className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {confirmDelete && (
        <div className="absolute inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-md p-4 animate-in fade-in duration-300">
          <div className="bg-gray-900 border border-red-500/30 p-6 rounded-2xl w-full max-w-md shadow-[0_20px_60px_-15px_rgba(239,68,68,0.2)] relative animate-in slide-in-from-top-8 zoom-in-95 duration-300 ease-out">
            <button onClick={() => setConfirmDelete(null)} className="absolute top-4 right-4 text-gray-500 hover:text-white transition-colors">
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-3">
              <div className="p-2 bg-red-500/10 rounded-lg border border-red-500/20">
                <AlertTriangle className="w-5 h-5 text-red-500" />
              </div>
              <h2 className="text-xl font-bold text-white tracking-tight">Delete Permanently?</h2>
            </div>

            <div className="bg-gray-950 border border-gray-800 rounded-xl p-4 mb-6">
              <p className="text-sm text-gray-300 leading-relaxed">
                {confirmDelete.type === 'all'
                  ? "Are you sure you want to permanently delete ALL projects in the trash?"
                  : "Are you sure you want to permanently delete this project?"}
              </p>
              <p className="text-sm text-red-400 font-semibold mt-3">
                This action cannot be undone.
              </p>
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={() => setConfirmDelete(null)}
                className="w-full bg-gray-800 hover:bg-gray-700 text-gray-300 hover:text-white font-semibold py-3 rounded-xl flex items-center justify-center gap-2 transition-all active:scale-[0.98] border border-gray-700"
              >
                Cancel
              </button>
              <button
                onClick={executeDelete}
                className="w-full bg-red-600 hover:bg-red-500 text-white font-semibold py-3 rounded-xl flex items-center justify-center gap-2 transition-all shadow-md hover:shadow-red-500/20 active:scale-[0.98]"
              >
                <Trash2 className="w-4 h-4" /> {confirmDelete.type === 'all' ? "Empty Trash" : "Delete Forever"}
              </button>
            </div>
          </div>
        </div>
      )}

      {mismatchData && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md p-4 animate-in fade-in duration-300">
          <div className="bg-gray-900 border border-red-500/30 p-6 rounded-2xl w-full max-w-md shadow-[0_20px_60px_-15px_rgba(239,68,68,0.2)] relative animate-in slide-in-from-top-8 zoom-in-95 duration-300 ease-out">
            <button
              onClick={() => {
                setInputPrompt(mismatchData.prompt);
                setMismatchData(null);
              }}
              className="absolute top-4 right-4 text-gray-500 hover:text-white transition-colors"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-3">
              <div className="p-2 bg-red-500/10 rounded-lg border border-red-500/20">
                <AlertTriangle className="w-5 h-5 text-red-500" />
              </div>
              <h2 className="text-xl font-bold text-white tracking-tight">Framework Mismatch!</h2>
            </div>

            <div className="bg-gray-950 border border-gray-800 rounded-xl p-4 mb-6">
              <p className="text-sm text-gray-300 leading-relaxed">
                You asked to build a project using <span className="font-semibold text-blue-400 capitalize">{mismatchData.target.replace('-', ' ')}</span>, but your dropdown is currently set to <span className="font-semibold text-gray-400 capitalize">{framework.replace('-', ' ')}</span>.
              </p>
              <p className="text-sm text-gray-400 mt-3">
                Do you want to automatically switch your workspace and continue?
              </p>
            </div>

            <div className="space-y-3">
              <button
                onClick={() => {
                  const targetFw = mismatchData.target;
                  const promptToRetry = mismatchData.prompt;
                  setFramework(targetFw);
                  setMismatchData(null);

                  handleGenerate({ overridePrompt: promptToRetry, skipWarning: true, overrideFramework: targetFw });
                }}
                className="w-full bg-blue-600 hover:bg-blue-500 text-white font-semibold py-3 rounded-xl flex items-center justify-center gap-2 transition-all shadow-md active:scale-[0.98] hover:shadow-blue-500/20"
              >
                <RefreshCw className="w-4 h-4" /> Switch to {mismatchData.target.replace('-', ' ')} & Continue
              </button>
              <button
                onClick={() => {
                  setInputPrompt(mismatchData.prompt);
                  setMismatchData(null);
                }}
                className="w-full bg-gray-800 hover:bg-gray-700 text-gray-300 hover:text-white font-semibold py-3 rounded-xl flex items-center justify-center gap-2 transition-all active:scale-[0.98] border border-gray-700"
              >
                Cancel & Edit Prompt
              </button>
            </div>
          </div>
        </div>
      )}

      {isGithubModalOpen && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md p-4 animate-in fade-in duration-300">
          <div className="bg-gray-900 border border-gray-800 p-6 rounded-2xl w-full max-w-md shadow-[0_20px_60px_-15px_rgba(0,0,0,0.5)] relative animate-in slide-in-from-top-8 zoom-in-95 duration-300 ease-out">
            <button onClick={() => setIsGithubModalOpen(false)} className="absolute top-4 right-4 text-gray-500 hover:text-white transition-colors disabled:opacity-50">
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 bg-white rounded-lg shadow-sm">
                <Github className="w-5 h-5 text-black" />
              </div>
              <h2 className="text-xl font-bold text-white tracking-tight">Push to GitHub</h2>
            </div>

            {error && <div className="mb-4 p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-xs animate-in slide-in-from-top-2">{error}</div>}

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Repository Name</label>
                <input
                  type="text"
                  value={githubRepoName}
                  onChange={(e) => setGithubRepoName(e.target.value.replace(/[^a-zA-Z0-9-_]/g, '-'))}
                  placeholder="my-awesome-app"
                  className="w-full bg-gray-950 border border-gray-800 rounded-xl px-4 py-3 text-sm text-white focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Personal Access Token</label>
                <input
                  type="password"
                  value={githubToken}
                  onChange={(e) => saveGithubToken(e.target.value)}
                  placeholder="ghp_..."
                  className="w-full bg-gray-950 border border-gray-800 rounded-xl px-4 py-3 text-sm text-white focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                />
                <p className="text-[10px] text-gray-500 mt-2 leading-relaxed">
                  Needs <strong className="text-gray-300">repo</strong> permissions. Get one from your <a href="[https://github.com/settings/tokens/new](https://github.com/settings/tokens/new)" target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline">GitHub Developer Settings</a>. Saved locally.
                </p>
              </div>

              <button
                onClick={handleGithubExport}
                disabled={isExporting || !githubToken || !githubRepoName}
                className="w-full bg-white text-black hover:bg-gray-200 font-semibold py-3 rounded-xl flex items-center justify-center gap-2 transition-all shadow-md active:scale-[0.98] hover:shadow-lg disabled:opacity-50 mt-2"
              >
                {isExporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Github className="w-4 h-4" />}
                {isExporting ? "Pushing to GitHub..." : "Create & Push Repository"}
              </button>
            </div>
          </div>
        </div>
      )}

      {isDebugOpen && (
        <div className="absolute inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-md p-4 animate-in fade-in duration-300">
          <div className="bg-gray-900 border border-amber-500/20 p-6 rounded-2xl w-full max-w-lg shadow-[0_20px_60px_-15px_rgba(0,0,0,0.5)] relative animate-in slide-in-from-top-8 zoom-in-95 duration-300 ease-out">
            <button
              onClick={() => setIsDebugOpen(false)}
              className="absolute top-4 right-4 text-gray-500 hover:text-white transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 bg-amber-500/10 rounded-lg border border-amber-500/20">
                <Bug className="w-5 h-5 text-amber-400" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-white tracking-tight">Debug from review</h2>
                <p className="text-xs text-gray-400 mt-0.5">
                  Paste review notes, or after a review in chat just type{" "}
              <span className="text-amber-200/90">fix all bugs</span> in the composer.
                </p>
              </div>
            </div>
            <textarea
              value={debugReviewText}
              onChange={(e) => setDebugReviewText(e.target.value)}
              placeholder={"Examples:\n- /app/page.tsx:42: Add loading state on submit\n- /lib/db.ts: Ensure unique ids\n- Validate email before create"}
              className="w-full min-h-[180px] bg-gray-950 border border-gray-800 rounded-xl px-4 py-3 text-sm text-gray-200 focus:ring-2 focus:ring-amber-500/40 outline-none resize-y custom-scrollbar mb-2"
            />
            {(() => {
              const n = debugReviewText.trim()
                ? parseReviewText(debugReviewText).length
                : 0;
              return n > 0 ? (
                <p className="text-[11px] text-amber-200/70 mb-4">
                  Parsed {n} {n === 1 ? "finding" : "findings"} ready to apply
                </p>
              ) : (
                <div className="mb-4" />
              );
            })()}
            <div className="flex gap-3">
              <button
                onClick={() => setIsDebugOpen(false)}
                className="w-full bg-gray-800 hover:bg-gray-700 text-gray-300 font-semibold py-3 rounded-xl transition-all border border-gray-700"
              >
                Cancel
              </button>
              <button
                onClick={() =>
                  handleGenerate({
                    mode: "debug",
                    skipWarning: true,
                    reviewText: debugReviewText,
                    overridePrompt:
                      "Apply the pasted code-review findings with the smallest surgical patches. Include a Debug checklist in your reply.",
                  })
                }
                disabled={!debugReviewText.trim() || !files || loading || isUpdating || isStreaming}
                className="w-full bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-semibold py-3 rounded-xl transition-all flex items-center justify-center gap-2 shadow-lg shadow-amber-900/20"
              >
                <Wand2 size={16} /> Apply fixes
              </button>
            </div>
          </div>
        </div>
      )}

      <SparkAboutDialog open={aboutOpen} onClose={() => setAboutOpen(false)} />

      {shortcutsOpen && (
        <div className="absolute inset-0 z-[90] flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-[var(--spark-border)] bg-[var(--spark-bg-elevated)] p-5 shadow-xl">
            <div className="flex items-center justify-between mb-3">
              <h2 className="spark-display text-lg font-semibold text-[var(--spark-text)]">Keyboard shortcuts</h2>
              <button type="button" onClick={() => setShortcutsOpen(false)} className="text-[var(--spark-text-muted)] hover:text-[var(--spark-text)]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <ul className="space-y-2 text-[12px] text-[var(--spark-text-muted)]">
              <li className="flex justify-between gap-4"><span>Command Palette</span><span className="text-[var(--spark-text-faint)]">Ctrl+Shift+P</span></li>
              <li className="flex justify-between gap-4"><span>Explorer</span><span className="text-[var(--spark-text-faint)]">Ctrl+Shift+E / View → Explorer</span></li>
              <li className="flex justify-between gap-4"><span>Terminal</span><span className="text-[var(--spark-text-faint)]">Ctrl+`</span></li>
              <li className="flex justify-between gap-4"><span>Go to File</span><span className="text-[var(--spark-text-faint)]">Ctrl+P</span></li>
              <li className="flex justify-between gap-4"><span>Find</span><span className="text-[var(--spark-text-faint)]">Ctrl+F</span></li>
              <li className="flex justify-between gap-4"><span>Save</span><span className="text-[var(--spark-text-faint)]">Ctrl+S</span></li>
            </ul>
          </div>
        </div>
      )}

      {goToFileOpen && files && (
        <GoToFileModal
          files={Object.keys(files).filter(
            (k) => !k.startsWith("/node_modules") && !k.startsWith("/.next")
          )}
          onClose={() => setGoToFileOpen(false)}
          onPick={(path) => {
            openEditorFile(path);
            setGoToFileOpen(false);
            setExplorerOpen(true);
          }}
        />
      )}

      {pendingPatchReview && (
        <PatchReviewModal
          patchSet={pendingPatchReview.patchSet}
          onReject={rejectPendingPatches}
          onApply={(paths) => {
            void applyPendingPatches(paths);
          }}
        />
      )}

      {commandPaletteOpen && (
        <div className="absolute inset-0 z-[90] flex items-start justify-center bg-black/50 p-4 pt-[12vh]">
          <div className="w-full max-w-lg rounded-xl border border-[var(--spark-border)] bg-[var(--spark-bg-elevated)] shadow-xl overflow-hidden">
            <div className="px-3 py-2 border-b border-[var(--spark-border-soft)] text-[11px] text-[var(--spark-text-faint)] uppercase tracking-wider">
              Command Palette
            </div>
            <div className="max-h-72 overflow-y-auto custom-scrollbar py-1">
              {(
                [
                  ["explorer", "View: Show Explorer"],
                  ["terminal", "View: Toggle Terminal"],
                  ["chat", "View: Show Chat"],
                  ["preview", "View: Open Preview"],
                  ["editor", "View: Open Editor"],
                  ["goToFile", "Go: Go to File"],
                  ["find", "Edit: Find"],
                  ["restart", "Run: Restart"],
                  ["review", "Run: Review / Debug"],
                  ["preferences", "File: Preferences"],
                  ["about", "Help: About"],
                ] as Array<[SparkMenuAction, string]>
              ).map(([action, label]) => (
                <button
                  key={action}
                  type="button"
                  onClick={() => {
                    setCommandPaletteOpen(false);
                    handleIdeMenuAction(action);
                  }}
                  className="w-full text-left px-3 py-2 text-[13px] text-[var(--spark-text)] hover:bg-white/[0.06]"
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(false)}
              className="w-full border-t border-[var(--spark-border-soft)] py-2 text-[12px] text-[var(--spark-text-muted)] hover:text-[var(--spark-text)]"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {isSettingsOpen && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md p-4 animate-in fade-in duration-300">
          <div className="bg-gray-900 border border-gray-800 p-6 rounded-2xl w-full max-w-md shadow-[0_20px_60px_-15px_rgba(0,0,0,0.5)] relative animate-in slide-in-from-top-8 zoom-in-95 duration-300 ease-out max-h-[90vh] overflow-y-auto">
            <button onClick={() => setIsSettingsOpen(false)} className="absolute top-4 right-4 text-gray-500 hover:text-white transition-colors">
              <X className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-3 mb-2">
              <div className="p-2 bg-blue-500/10 rounded-lg"><Settings className="w-5 h-5 text-blue-500" /></div>
              <h2 className="text-xl font-bold text-white">Settings</h2>
            </div>
            <p className="text-sm text-gray-400 mb-6">API keys, patches, and per-project memory.</p>
            <div className="space-y-4">
              <input type="password" value={customApiKey} onChange={(e) => saveApiKey(e.target.value)} placeholder="API..." className="w-full bg-gray-950 border border-gray-800 rounded-xl px-4 py-3 text-sm text-white focus:ring-2 focus:ring-blue-500 transition-all outline-none" />
              <label className="flex items-start gap-3 p-3 rounded-xl border border-gray-800 bg-gray-950/50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoApplyPatches}
                  onChange={(e) => setAutoApplyPatches(e.target.checked)}
                  className="mt-1"
                />
                <span className="text-sm text-gray-300">
                  <span className="font-medium text-white">Auto-apply agent patches</span>
                  <span className="block text-[11px] text-gray-500 mt-0.5">Skip the diff review modal on update/fix runs.</span>
                </span>
              </label>

              <div className="rounded-xl border border-gray-800 bg-gray-950/50 p-3 space-y-3">
                <p className="text-sm font-medium text-white">Project memory</p>
                <p className="text-[11px] text-gray-500">This chat only — not Hive global rules.</p>
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prefsDraft.noDbUnlessAsked !== false}
                    onChange={(e) =>
                      setPrefsDraft((p) => ({ ...p, noDbUnlessAsked: e.target.checked }))
                    }
                    className="mt-1"
                  />
                  <span className="text-sm text-gray-300">
                    No database unless asked
                    <span className="block text-[11px] text-gray-500 mt-0.5">
                      Bias agents away from /lib/db.ts and API routes.
                    </span>
                  </span>
                </label>
                <input
                  value={prefsDraft.designTokens?.primary || ""}
                  onChange={(e) =>
                    setPrefsDraft((p) => ({
                      ...p,
                      designTokens: { ...p.designTokens, primary: e.target.value },
                    }))
                  }
                  placeholder="Primary color (e.g. #D4A017)"
                  className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3 py-2 text-sm text-white outline-none focus:ring-1 focus:ring-blue-500"
                />
                <input
                  value={prefsDraft.designTokens?.font || ""}
                  onChange={(e) =>
                    setPrefsDraft((p) => ({
                      ...p,
                      designTokens: { ...p.designTokens, font: e.target.value },
                    }))
                  }
                  placeholder="Font (e.g. Fraunces)"
                  className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3 py-2 text-sm text-white outline-none focus:ring-1 focus:ring-blue-500"
                />
                <textarea
                  value={prefsDraft.notes || ""}
                  onChange={(e) => setPrefsDraft((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="Project notes for the agent…"
                  rows={3}
                  className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3 py-2 text-sm text-white outline-none focus:ring-1 focus:ring-blue-500 resize-y"
                />
              </div>

              <button onClick={saveProjectPrefs} className="w-full bg-white text-black font-semibold py-3 rounded-xl hover:bg-gray-200 transition-all active:scale-[0.98] hover:shadow-lg">Save & Close</button>
            </div>
          </div>
        </div>
      )}

      {isShipOpen && shipChecklist && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md p-4 animate-in fade-in duration-300">
          <div className="bg-gray-900 border border-gray-800 p-6 rounded-2xl w-full max-w-md shadow-[0_20px_60px_-15px_rgba(0,0,0,0.5)] relative max-h-[90vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setIsShipOpen(false)}
              className="absolute top-4 right-4 text-gray-500 hover:text-white transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
            <h2 className="text-xl font-bold text-white mb-1">Ship checklist</h2>
            <p className="text-sm text-gray-400 mb-1">
              Advisory production hygiene for this project — does not invent a backend.
            </p>
            <p className="text-xs text-gray-500 mb-4">
              Status:{" "}
              <span className="text-gray-200 font-medium">{shipChecklist.scoreLabel}</span>
              {" — "}
              {shipChecklist.summary}
            </p>
            <ul className="space-y-2">
              {shipChecklist.items.map((item) => (
                <li
                  key={item.id}
                  className="rounded-xl border border-gray-800 bg-gray-950/50 px-3 py-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm text-white">{item.label}</p>
                    <span
                      className={`shrink-0 text-[10px] uppercase tracking-wider font-bold px-2 py-0.5 rounded border ${
                        item.severity === "pass"
                          ? "border-emerald-500/30 text-emerald-300 bg-emerald-500/10"
                          : item.severity === "fail"
                            ? "border-red-500/30 text-red-300 bg-red-500/10"
                            : item.severity === "warn"
                              ? "border-amber-500/30 text-amber-200 bg-amber-500/10"
                              : "border-gray-600 text-gray-400 bg-gray-800/50"
                      }`}
                    >
                      {item.severity}
                    </span>
                  </div>
                  {item.detail && (
                    <p className="text-[11px] text-gray-500 mt-1 leading-relaxed">
                      {item.detail}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {isCheckpointOpen && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md p-4 animate-in fade-in duration-300">
          <div className="bg-gray-900 border border-gray-800 p-6 rounded-2xl w-full max-w-md shadow-[0_20px_60px_-15px_rgba(0,0,0,0.5)] relative max-h-[90vh] overflow-y-auto">
            <button onClick={() => setIsCheckpointOpen(false)} className="absolute top-4 right-4 text-gray-500 hover:text-white transition-colors">
              <X className="w-5 h-5" />
            </button>
            <h2 className="text-xl font-bold text-white mb-1">Checkpoints</h2>
            <p className="text-sm text-gray-400 mb-4">Named file restores — chat history is kept (unlike Rewind).</p>
            <div className="flex gap-2 mb-4">
              <input
                value={checkpointName}
                onChange={(e) => setCheckpointName(e.target.value)}
                placeholder="Name (optional)"
                className="flex-1 bg-gray-950 border border-gray-800 rounded-xl px-3 py-2 text-sm text-white outline-none focus:ring-1 focus:ring-blue-500"
              />
              <button
                type="button"
                onClick={() => void saveNamedCheckpoint()}
                disabled={!files}
                className="rounded-xl bg-white px-4 py-2 text-sm font-semibold text-black disabled:opacity-40"
              >
                Save
              </button>
            </div>
            <ul className="space-y-2">
              {normalizeCheckpoints(
                history.find((h) => h.id === currentChatId)?.checkpoints
              ).map((cp) => (
                <li
                  key={cp.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-gray-800 bg-gray-950/50 px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm text-white">{cp.name}</p>
                    <p className="text-[11px] text-gray-500">
                      {new Date(cp.createdAt).toLocaleString()} · {Object.keys(cp.files).length} files
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void restoreNamedCheckpoint(cp)}
                    className="shrink-0 rounded-lg border border-gray-700 px-2.5 py-1 text-xs text-gray-200 hover:border-blue-500 hover:text-white"
                  >
                    Restore
                  </button>
                </li>
              ))}
              {normalizeCheckpoints(
                history.find((h) => h.id === currentChatId)?.checkpoints
              ).length === 0 && (
                <li className="text-sm text-gray-500 py-4 text-center">No checkpoints yet.</li>
              )}
            </ul>
          </div>
        </div>
      )}

      {isUploadModalOpen && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md p-4 animate-in fade-in duration-300">
          <div className="bg-gray-900 border border-gray-800 p-6 rounded-2xl w-full max-w-md shadow-[0_20px_60px_-15px_rgba(0,0,0,0.5)] relative animate-in slide-in-from-top-8 zoom-in-95 duration-300 ease-out">
            <button onClick={() => setIsUploadModalOpen(false)} className="absolute top-4 right-4 text-gray-500 hover:text-white transition-colors">
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-3">
              <div className="p-2 bg-indigo-500/10 rounded-lg border border-indigo-500/20">
                <FileArchive className="w-5 h-5 text-indigo-400" />
              </div>
              <h2 className="text-xl font-bold text-white tracking-tight">Import Project</h2>
            </div>

            <div className="bg-gray-950 border border-gray-800 rounded-xl p-4 mb-6">
              <p className="text-sm text-gray-300 leading-relaxed mb-3">
                Import any stack. JS projects (with <code className="bg-gray-800 px-1 py-0.5 rounded text-gray-300">package.json</code>) can boot in-browser; Python/Go/Rust/etc. open in the editor with local bridge / ZIP run guidance.
              </p>
              <div className="flex flex-col gap-2 text-xs text-gray-400">
                <div className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-green-500" /> <span className="font-medium text-gray-200">In-browser preview:</span> Next.js, React (Vite), Vue, Angular, Vanilla.</div>
                <div className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-green-500" /> <span className="font-medium text-gray-200">Other languages:</span> detected from <code className="bg-gray-800 px-1 py-0.5 rounded text-gray-300">requirements.txt</code>, <code className="bg-gray-800 px-1 py-0.5 rounded text-gray-300">go.mod</code>, <code className="bg-gray-800 px-1 py-0.5 rounded text-gray-300">Cargo.toml</code>, etc.</div>
              </div>
            </div>

            <div className="space-y-3">
              <button
                onClick={() => {
                  setIsUploadModalOpen(false);
                  fileInputRef.current?.click();
                }}
                className="w-full bg-indigo-600 hover:bg-indigo-500 text-white font-semibold py-3 rounded-xl flex items-center justify-center gap-2 transition-all shadow-md hover:shadow-indigo-500/20 active:scale-[0.98]"
              >
                <Upload className="w-4 h-4" /> Choose from files (.zip)
              </button>
              <input type="file" ref={fileInputRef} onChange={handleZipUpload} accept=".zip" className="hidden" />
            </div>
          </div>
        </div>
      )}

      {overwriteWarningOpen && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md p-4 animate-in fade-in duration-300">
          <div className="bg-gray-900 border border-yellow-500/30 p-6 rounded-2xl w-full max-w-md shadow-[0_20px_60px_-15px_rgba(234,179,8,0.2)] relative animate-in slide-in-from-top-8 zoom-in-95 duration-300 ease-out">
            <button onClick={() => setOverwriteWarningOpen(false)} className="absolute top-4 right-4 text-gray-500 hover:text-white transition-colors">
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-3">
              <div className="p-2 bg-yellow-500/10 rounded-lg border border-yellow-500/20">
                <AlertTriangle className="w-5 h-5 text-yellow-500" />
              </div>
              <h2 className="text-xl font-bold text-white tracking-tight">Overwrite Warning</h2>
            </div>

            <div className="bg-gray-950 border border-gray-800 rounded-xl p-4 mb-6">
              <p className="text-sm text-gray-300 leading-relaxed">
                It looks like you want to build a completely new application. Continuing will <span className="text-red-400 font-semibold">overwrite</span> your current project code.
              </p>
              <p className="text-sm text-gray-400 mt-3">
                How would you like to proceed?
              </p>
            </div>

            <div className="space-y-3">
              <button
                onClick={() => {
                  setOverwriteWarningOpen(false);
                  handleGenerate({ ...(pendingGenerateOptions || {}), skipWarning: true, forceCreate: true });
                }}
                className="w-full bg-blue-600 hover:bg-blue-500 text-white font-semibold py-3 rounded-xl flex items-center justify-center gap-2 transition-all shadow-md hover:shadow-blue-500/20 active:scale-[0.98]"
              >
                <Plus className="w-4 h-4" /> Start Fresh Project (Recommended)
              </button>
              <button
                onClick={() => {
                  setOverwriteWarningOpen(false);
                  handleGenerate({ ...(pendingGenerateOptions || {}), skipWarning: true, forceCreate: false });
                }}
                className="w-full bg-gray-800 hover:bg-gray-700 text-gray-300 hover:text-white font-semibold py-3 rounded-xl flex items-center justify-center gap-2 transition-all active:scale-[0.98] border border-gray-700"
              >
                <RefreshCw className="w-4 h-4" /> Overwrite Current Code
              </button>
            </div>
          </div>
        </div>
      )}

      {!isFullscreen && !(chatCollapsed && !isEmptyHome) && (
        <div
          className={`flex flex-col relative isolate z-30 bg-[var(--spark-bg-panel)] transition-[width,height] duration-300 ease-in-out ${
            isEmptyHome
              ? "w-full h-full border-0 bg-transparent"
              : "spark-chat-rail order-2 w-full h-[42vh] shrink-0 border-t lg:border-t-0 lg:border-l border-[var(--spark-border-soft)]"
          }`}
        >

          <div
            className={`flex items-center justify-between sticky top-0 z-10 shrink-0 ${
              isEmptyHome
                ? "px-5 py-3.5 bg-transparent border-b border-transparent"
                : "px-3 py-2 border-b border-[var(--spark-border-soft)] bg-[var(--spark-bg-panel)]"
            }`}
          >
            {activeTab === 'workspace' ? (
              <div className="flex items-center gap-2.5 min-w-0">
                {!isEmptyHome && (
                  <div className="w-6 h-6 shrink-0 rounded overflow-hidden border border-[var(--spark-border)]">
                    <img src="/logo.jpg?v=hq" alt="" className="w-full h-full object-cover" />
                  </div>
                )}
                <h1 className={`spark-display tracking-tight truncate ${isEmptyHome ? "text-sm font-semibold uppercase tracking-[0.18em] text-[var(--spark-text-muted)]" : "text-[13px] font-semibold text-[var(--spark-text)]"}`}>
                  {isEmptyHome ? "Spark AI" : "Chat"}
                </h1>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <button onClick={() => setActiveTab('workspace')} className="p-1.5 text-[var(--spark-text-muted)] hover:text-[var(--spark-text)] hover:bg-[var(--spark-bg-soft)] rounded-lg transition-colors active:scale-95">
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <h1 className="spark-display text-base font-bold tracking-tight">
                  {activeTab === 'trash' ? 'Trash' : activeTab === 'shared' ? 'Shared' : 'History'}
                </h1>
              </div>
            )}

            <div className="flex items-center gap-0.5">
              {activeTab !== 'history' && (
                <button onClick={() => setActiveTab('history')} className="p-2 text-[var(--spark-text-muted)] hover:text-[var(--spark-text)] hover:bg-[var(--spark-bg-soft)] rounded-lg transition-colors" title="History">
                  <History className="w-[18px] h-[18px]" />
                </button>
              )}
              {activeTab !== 'shared' && userId && (
                <button onClick={() => setActiveTab('shared')} className="p-2 text-[var(--spark-text-muted)] hover:text-[var(--spark-text)] hover:bg-[var(--spark-bg-soft)] rounded-lg transition-colors" title="Shared with me">
                  <Inbox className="w-[18px] h-[18px]" />
                </button>
              )}
              {activeTab !== 'trash' && (
                <button onClick={() => setActiveTab('trash')} className="p-2 text-[var(--spark-text-muted)] hover:text-[var(--spark-text)] hover:bg-[var(--spark-bg-soft)] rounded-lg transition-colors" title="Trash">
                  <Trash2 className="w-[18px] h-[18px]" />
                </button>
              )}

              <button
                onClick={() => setIsDebugOpen(true)}
                disabled={!files || isReadOnly || loading || isUpdating || isStreaming}
                className="p-2 text-[var(--spark-text-muted)] hover:text-[var(--spark-accent)] hover:bg-[var(--spark-bg-soft)] rounded-lg transition-colors disabled:opacity-35"
                title="Review / Debug"
              >
                <Bug className="w-[18px] h-[18px]" />
              </button>
              <button onClick={() => setIsSettingsOpen(true)} className="p-2 text-[var(--spark-text-muted)] hover:text-[var(--spark-text)] hover:bg-[var(--spark-bg-soft)] rounded-lg transition-colors" title="Settings">
                <Settings className="w-[18px] h-[18px]" />
              </button>
              {!isEmptyHome && (
                <button
                  type="button"
                  onClick={handleCloseChatPanel}
                  className="p-2 text-[var(--spark-text-muted)] hover:text-[var(--spark-text)] hover:bg-[var(--spark-bg-soft)] rounded-lg transition-colors"
                  title={files ? "Close chat panel" : "Back to home"}
                >
                  <PanelRightClose className="w-[18px] h-[18px]" />
                </button>
              )}
              {userId && (
                <div className="ml-2 pl-2 border-l border-[var(--spark-border)] flex items-center">
                  <UserButton />
                </div>
              )}
            </div>
          </div>

          {(activeTab === 'history' || activeTab === 'trash' || activeTab === 'shared') ? (
            <div className="p-4 space-y-2 overflow-y-auto flex-1 custom-scrollbar">

              {activeTab === 'history' && (
                isSelectionMode ? (
                  <div className="flex gap-2 mb-4 animate-in fade-in slide-in-from-top-2 duration-300">
                    <button
                      onClick={() => { setIsSelectionMode(false); setSelectedChatIds(new Set()); }}
                      className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-300 font-semibold py-3 rounded-xl transition-all"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={batchMoveToTrash}
                      disabled={selectedChatIds.size === 0}
                      className="flex-1 bg-red-600/20 hover:bg-red-600/30 text-red-400 border border-red-500/30 disabled:opacity-50 disabled:active:scale-100 active:scale-[0.98] font-semibold py-3 rounded-xl transition-all flex items-center justify-center gap-2"
                    >
                      <Trash2 size={16} /> Trash ({selectedChatIds.size})
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={handleDevelopNew}
                    className="w-full bg-gradient-to-r from-blue-600/10 to-blue-500/5 text-blue-400 hover:from-blue-600 hover:to-blue-500 hover:text-white border border-blue-900/50 hover:border-blue-500 font-semibold py-3 rounded-xl flex items-center justify-center gap-2 transition-all duration-300 mb-4 hover:shadow-[0_0_20px_rgba(37,99,235,0.2)] active:scale-[0.98]"
                  >
                    <Plus size={16} /> Develop New Project
                  </button>
                )
              )}

              {activeTab === 'trash' && renderedList.length > 0 && (
                <button
                  onClick={emptyTrash}
                  className="w-full bg-gradient-to-r from-red-600/10 to-red-500/5 text-red-400 hover:from-red-600 hover:to-red-500 hover:text-white border border-red-900/50 hover:border-red-500 font-semibold py-3 rounded-xl flex items-center justify-center gap-2 transition-all duration-300 mb-4 hover:shadow-[0_0_20px_rgba(239,68,68,0.2)] active:scale-[0.98]"
                >
                  <Trash2 size={16} /> Empty Trash
                </button>
              )}

              {renderedList.length === 0 ? (
                <div className="text-center p-8 text-gray-500 text-sm animate-in fade-in duration-500">
                  {activeTab === 'trash' ? 'Trash is empty.' : activeTab === 'shared' ? 'No projects shared with you yet.' : 'No active projects found.'}
                </div>
              ) : (
                renderedList.map((chat, index) => (
                  <div
                    key={chat.id}
                    onClick={() => {
                      if (isSelectionMode) {
                        const newSet = new Set(selectedChatIds);
                        if (newSet.has(chat.id)) newSet.delete(chat.id);
                        else newSet.add(chat.id);
                        setSelectedChatIds(newSet);
                      } else if (activeTab !== 'trash') {
                        loadChat(chat);
                      }
                    }}
                    className={`group relative flex items-center justify-between p-3.5 rounded-xl transition-all duration-300 ${activeTab !== 'trash' ? 'cursor-pointer' : ''} animate-in slide-in-from-left-4 fade-in fill-mode-backwards ${currentChatId === chat.id && !isSelectionMode ? 'bg-blue-900/10 border-l-4 border-y border-r border-blue-500 shadow-[inset_0_0_20px_rgba(59,130,246,0.05)]' : 'bg-[#13151A] border-l-4 border-l-transparent border-y border-r border-gray-800/80 hover:bg-gray-800/50 hover:border-gray-700/80'} ${isSelectionMode && selectedChatIds.has(chat.id) ? 'bg-blue-900/10 border-blue-500/50' : ''}`}
                    style={{ animationDelay: `${index * 50}ms` }}
                  >

                    <div className="flex items-center gap-3 overflow-hidden flex-1 pl-1">
                      {isSelectionMode ? (
                        <div className={`w-4 h-4 shrink-0 rounded-[4px] border flex items-center justify-center transition-colors ${selectedChatIds.has(chat.id) ? 'bg-blue-500 border-blue-500' : 'border-gray-600 bg-gray-900 group-hover:border-gray-500'}`}>
                          {selectedChatIds.has(chat.id) && <Check size={12} className="text-white" strokeWidth={3} />}
                        </div>
                      ) : chat.isPinned && activeTab !== 'trash' ? (
                        <Pin className="w-4 h-4 text-yellow-500 shrink-0 fill-yellow-500/20" />
                      ) : (
                        <Box className={`w-4 h-4 shrink-0 transition-colors ${currentChatId === chat.id ? 'text-blue-400' : 'text-gray-500 group-hover:text-blue-400/70'}`} />
                      )}

                      {editingChatId === chat.id && activeTab !== 'trash' && !isSelectionMode ? (
                        <div className="flex items-center gap-2 w-full pr-2">
                          <input
                            autoFocus
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            onClick={(e) => e.stopPropagation()}
                            onKeyDown={(e) => e.key === 'Enter' && saveRename(chat.id, e)}
                            className="bg-gray-950 border border-gray-700 text-sm text-white px-2 py-1 rounded w-full focus:outline-none focus:border-blue-500 transition-colors"
                          />
                          <button onClick={(e) => saveRename(chat.id, e)} className="text-green-400 hover:text-green-300 transition-colors"><Check size={16} /></button>
                        </div>
                      ) : (
                        <div className="truncate">
                          <h3 className={`text-sm font-semibold truncate transition-colors ${currentChatId === chat.id ? 'text-white' : 'text-gray-300 group-hover:text-white'}`}>{chat.title}</h3>
                          <p className="text-xs text-gray-500 mt-0.5 capitalize flex items-center gap-1.5">
                            {chat.framework.replace('-', ' ')}
                            <span className="w-1 h-1 rounded-full bg-gray-600 inline-block"></span>
                            {new Date(chat.timestamp).toLocaleDateString()}
                          </p>
                        </div>
                      )}
                    </div>

                    {!editingChatId && activeTab !== 'shared' && (
                      <div className="relative">
                        <button
                          onClick={(e) => { e.stopPropagation(); setMenuOpenId(menuOpenId === chat.id ? null : chat.id); }}
                          className={`p-1.5 text-gray-500 hover:text-white hover:bg-gray-700 rounded-md transition-all duration-200 ${menuOpenId === chat.id ? 'opacity-100 bg-gray-800 text-white' : 'opacity-0 group-hover:opacity-100'}`}
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>

                        {menuOpenId === chat.id && (
                          <>
                            <div className="fixed inset-0 z-40 cursor-default" onClick={(e) => { e.stopPropagation(); setMenuOpenId(null); }} />
                            <div className="absolute right-0 top-8 w-36 bg-gray-800 border border-gray-700 rounded-xl shadow-2xl z-50 py-1 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
                              {activeTab === 'trash' ? (
                                <>
                                  <button onClick={(e) => restoreChat(chat.id, e)} className="flex items-center gap-2 w-full px-4 py-2.5 text-xs font-medium text-gray-300 hover:bg-gray-700 hover:text-blue-400 transition-colors">
                                    <RotateCcw size={14} /> Restore
                                  </button>
                                  <div className="h-px bg-gray-700 my-1 w-full"></div>
                                  <button onClick={(e) => permanentDeleteChat(chat.id, e)} className="flex items-center gap-2 w-full px-4 py-2.5 text-xs font-medium text-red-400 hover:bg-gray-700 hover:text-red-300 transition-colors">
                                    <Trash2 size={14} /> Delete Forever
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button onClick={(e) => startRename(chat, e)} className="flex items-center gap-2 w-full px-4 py-2.5 text-xs font-medium text-gray-300 hover:bg-gray-700 hover:text-white transition-colors">
                                    <Edit2 size={14} /> Rename
                                  </button>
                                  <button onClick={(e) => togglePin(chat.id, e)} className="flex items-center gap-2 w-full px-4 py-2.5 text-xs font-medium text-gray-300 hover:bg-gray-700 hover:text-white transition-colors">
                                    <Pin size={14} /> {chat.isPinned ? "Unpin Project" : "Pin Project"}
                                  </button>
                                  <button onClick={(e) => { e.stopPropagation(); setIsSelectionMode(true); setSelectedChatIds(new Set([chat.id])); setMenuOpenId(null); }} className="flex items-center gap-2 w-full px-4 py-2.5 text-xs font-medium text-gray-300 hover:bg-gray-700 hover:text-white transition-colors">
                                    <Check size={14} /> Select Multiple
                                  </button>
                                  <div className="h-px bg-gray-700/50 my-1 w-full"></div>
                                  <button onClick={(e) => softDeleteChat(chat.id, e)} className="flex items-center gap-2 w-full px-4 py-2.5 text-xs font-medium text-red-400 hover:bg-gray-700 hover:text-red-300 transition-colors">
                                    <Trash2 size={14} /> Move to Trash
                                  </button>
                                </>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="flex-1 flex flex-col h-full overflow-hidden relative">
              {isEmptyHome && <div className="spark-atmosphere absolute inset-0 pointer-events-none" />}

              <div
                className={`flex-1 custom-scrollbar scroll-smooth relative z-[1] ${
                  isEmptyHome
                    ? "overflow-visible flex flex-col justify-center px-6 pt-2 pb-2 min-h-0"
                    : "overflow-y-auto p-4 space-y-6"
                }`}
              >
                {messages.length === 0 ? (
                  <div className={`flex flex-col items-center text-center w-full ${isEmptyHome ? "max-w-2xl mx-auto shrink-0" : "h-full justify-center px-4"}`}>
                    {isEmptyHome ? (
                      <div className="w-full flex flex-col items-center mb-4">
                        <h2 className="spark-display spark-anim-brand text-[2.5rem] sm:text-5xl font-extrabold text-[var(--spark-text)] mb-2 leading-none">
                          Spark
                        </h2>
                        <p className="spark-anim-rise text-[14px] text-[var(--spark-text-muted)] leading-relaxed max-w-md" style={{ animationDelay: "0.12s" }}>
                          Describe an app. We scaffold, preview, and iterate in one workspace.
                        </p>
                      </div>
                    ) : (
                      <div>
                        <h2 className="spark-display text-xl font-bold text-[var(--spark-text)] mb-1.5 tracking-tight">Start a new project</h2>
                        <p className="text-sm text-[var(--spark-text-muted)] leading-relaxed max-w-sm">
                          Describe what to build, or import an existing project.
                        </p>
                      </div>
                    )}
                  </div>
                ) : (
                  messages.map((msg, i) => (
                    <div key={msg.id || i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'} animate-in slide-in-from-bottom-4 fade-in duration-300`}>

                      {msg.role === 'assistant' && (
                        <div className="w-7 h-7 rounded-md bg-[var(--spark-bg-soft)] flex items-center justify-center border border-[var(--spark-border)] shrink-0 mr-3 mt-1">
                          <Bot size={14} className="text-[var(--spark-accent)]" />
                        </div>
                      )}

                      {editingMsgIndex === i && msg.role === 'user' ? (
                        <div className="w-[85%] flex flex-col gap-2 items-end animate-in fade-in zoom-in-95 duration-200">
                          <textarea
                            autoFocus
                            value={editMsgContent}
                            onChange={(e) => setEditMsgContent(e.target.value)}
                            className="w-full bg-gray-900 border border-blue-500/50 rounded-2xl p-4 text-sm text-white focus:ring-2 focus:ring-blue-500/50 outline-none resize-y min-h-[100px] shadow-lg transition-all"
                          />
                          <div className="flex gap-2 mt-1">
                            <button onClick={() => setEditingMsgIndex(null)} className="px-4 py-1.5 text-xs font-semibold text-gray-400 hover:text-white hover:bg-gray-800 rounded-lg transition-colors active:scale-95">
                              Cancel
                            </button>
                            <button onClick={() => handleEditSubmit(i)} className="px-4 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-500 shadow-md transition-all active:scale-95">
                              Save & Resubmit
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className={`relative group p-4 max-w-[85%] text-[14px] leading-relaxed whitespace-pre-wrap flex flex-col gap-3 ${msg.role === 'user'
                          ? 'bg-[var(--spark-accent-dim)] text-[var(--spark-text)] rounded-2xl rounded-tr-md border border-[rgba(212,160,23,0.28)]'
                          : 'bg-[var(--spark-bg-elevated)] text-[var(--spark-text)] border border-[var(--spark-border-soft)] rounded-2xl rounded-tl-md'
                          }`}>
                          {msg.role === 'user' && !loading && !isUpdating && !isStreaming && !isReadOnly && (
                            <button
                              onClick={() => { setEditingMsgIndex(i); setEditMsgContent(msg.content); }}
                              className="absolute -left-10 top-1 opacity-0 -translate-x-2 group-hover:translate-x-0 group-hover:opacity-100 p-2 text-gray-400 hover:text-white hover:bg-gray-800 rounded-xl transition-all duration-200"
                              title="Edit Message"
                            >
                              <Edit2 size={14} />
                            </button>
                          )}

                          {(msg.images && msg.images.length > 0) ? (
                            <div className="flex gap-2 flex-wrap justify-end mb-2">
                              {msg.images.map((img, imgIdx) => (
                                <img key={imgIdx} src={img} alt="User attachment" className="max-w-[200px] rounded-xl border border-white/10 object-contain shadow-sm" />
                              ))}
                            </div>
                          ) : msg.image ? (
                            <img src={msg.image} alt="User attachment" className="max-w-[240px] rounded-xl border border-white/10 object-contain self-end shadow-sm mb-2" />
                          ) : null}

                          {msg.role === 'assistant' ? (
                            <>
                              {msg.thinking ? (
                                <ThinkingBlock
                                  thinking={msg.thinking}
                                  expanded={!!thinkingExpanded[msg.id || String(i)]}
                                  onToggle={() =>
                                    setThinkingExpanded((prev) => ({
                                      ...prev,
                                      [msg.id || String(i)]: !prev[msg.id || String(i)],
                                    }))
                                  }
                                />
                              ) : null}
                              {renderMessage(msg.content, {
                                live:
                                  isStreaming &&
                                  i === messages.length - 1 &&
                                  msg.role === "assistant",
                              })}
                              {msg.fileSnapshot && Object.keys(msg.fileSnapshot).length > 0 && !isReadOnly && i < messages.length - 1 && (
                                <div className="mt-4 pt-3 border-t border-gray-800/50 flex justify-end">
                                  <button
                                    onClick={() => handleRewind(i)}
                                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-gray-400 bg-[#0a0a0a] hover:bg-blue-600 hover:text-white border border-gray-700 hover:border-blue-500 rounded-xl transition-all active:scale-95 shadow-sm group"
                                    title="Restore project to this exact state"
                                  >
                                    <History size={14} className="group-hover:-rotate-45 transition-transform duration-300" /> Rewind to Version
                                  </button>
                                </div>
                              )}
                            </>
                          ) : msg.content}
                        </div>
                      )}

                    </div>
                  ))
                )}

                {((loading || isUpdating || isGeneratingRemote || isArchitectingRemote || isRefactoringRemote) && !isStreaming) && (
                  <div className="flex justify-start items-center gap-3 px-1 py-2">
                    <Loader2 className="w-4 h-4 text-[var(--spark-accent)] animate-spin" />
                    <span className="text-sm text-[var(--spark-text-muted)]">Working…</span>
                  </div>
                )}
                <div ref={chatEndRef} className="h-2" />
              </div>

              <div className={`relative z-[1] w-full flex-shrink-0 ${isEmptyHome ? "max-w-2xl mx-auto px-6 pt-2 pb-8 bg-transparent" : "px-3 pt-2 pb-3 bg-[var(--spark-bg-panel)]"}`}>
                {!isEmptyHome && files && (
                  <div className="mb-2 flex items-center justify-between gap-2 px-0.5">
                    <div className="flex items-center gap-1">
                    <div className="relative" ref={chatFilesMenuRef}>
                      <button
                        type="button"
                        onClick={() => toggleFilesMenu()}
                        className={`inline-flex items-center gap-1.5 px-2 h-6 rounded-md text-[11px] font-medium transition-colors ${
                          chatFilesMenuOpen
                            ? "text-[var(--spark-text)] bg-white/[0.08]"
                            : "text-[var(--spark-text-muted)] hover:text-[var(--spark-text)] hover:bg-white/[0.06]"
                        }`}
                        title="Browse project files"
                        aria-expanded={chatFilesMenuOpen}
                      >
                        <Files className="w-3.5 h-3.5" />
                        {availableFiles.length} Files
                        <ChevronDown className={`w-3 h-3 transition-transform ${chatFilesMenuOpen ? "rotate-180" : ""}`} />
                      </button>
                      {chatFilesMenuOpen && renderFilesMenu(availableFiles, "above")}
                    </div>
                    {!isReadOnly && (
                      <button
                        type="button"
                        onClick={() => setIsCheckpointOpen(true)}
                        className="inline-flex items-center gap-1.5 px-2 h-6 rounded-md text-[11px] font-medium text-[var(--spark-text-muted)] hover:text-[var(--spark-text)] hover:bg-white/[0.06]"
                        title="Named checkpoints (keeps chat history)"
                      >
                        <Pin className="w-3.5 h-3.5" />
                        Checkpoints
                      </button>
                    )}
                    </div>
                    <div className="flex items-center gap-1">
                      {(loading || isUpdating || isStreaming) && (
                        <button
                          type="button"
                          onClick={handleStopGeneration}
                          className="inline-flex items-center gap-1 px-2.5 h-6 rounded-md text-[11px] font-medium text-[var(--spark-text)] bg-white/[0.08] hover:bg-white/[0.12] transition-colors"
                        >
                          <Square className="w-3 h-3 fill-current" /> Stop
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setIsDebugOpen(true)}
                        disabled={isReadOnly || loading || isUpdating || isStreaming}
                        className="px-2.5 h-6 rounded-md text-[11px] font-medium text-[var(--spark-text-muted)] hover:text-[var(--spark-text)] hover:bg-white/[0.06] transition-colors disabled:opacity-35"
                      >
                        Review
                      </button>
                    </div>
                  </div>
                )}
                {error && <div className="mb-3 p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-xs flex items-center gap-2 shadow-lg animate-in slide-in-from-bottom-2"><AlertTriangle size={14} className="shrink-0" /> {error}</div>}

                {continueState && !loading && !isUpdating && !isStreaming && !isReadOnly && (
                  <ContinueBanner
                    onContinue={handleContinueGeneration}
                    onDismiss={() => {
                      setContinueState(null);
                      // Stopped before any files were created — dismiss returns home.
                      if (!files) handleDevelopNew();
                    }}
                  />
                )}

                {pendingPlot && !loading && !isUpdating && !isStreaming && !isReadOnly && (
                  <PlanCard
                    plot={pendingPlot}
                    expanded={planCardExpanded}
                    onToggleExpand={() => setPlanCardExpanded((v) => !v)}
                    onDismiss={() => setPendingPlot(null)}
                    onAccept={() => {
                      setAgentMode("agent");
                      setPendingPlot(null);
                      handleGenerate({
                        agentMode: "agent",
                        seedPlot: pendingPlot,
                        overridePrompt: `Implement the accepted architecture plot: ${pendingPlot.title}. ${pendingPlot.summary}`,
                        skipWarning: true,
                      });
                    }}
                  />
                )}

                {pendingHiveRules.length > 0 && !isReadOnly && (
                  <div className="mb-3 p-3 bg-violet-500/10 border border-violet-500/25 rounded-xl text-violet-100/90 text-xs shadow-lg flex flex-col gap-2">
                    <p className="font-semibold text-violet-300">Save as Hive rule?</p>
                    <p className="text-[11px] text-violet-100/70 whitespace-pre-wrap">
                      {pendingHiveRules[0]}
                    </p>
                    <div className="flex items-center gap-2 justify-end">
                      <button
                        type="button"
                        onClick={() =>
                          setPendingHiveRules((prev) => prev.slice(1))
                        }
                        className="px-3 py-1.5 rounded-lg text-[11px] font-semibold text-gray-400 hover:text-white hover:bg-gray-800"
                      >
                        Dismiss
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const content = pendingHiveRules[0];
                          if (!content) return;
                          try {
                            const res = await fetch("/api/rules/add", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                content,
                                category: "auto-learned",
                              }),
                            });
                            if (!res.ok) {
                              const data = await res.json().catch(() => ({}));
                              setError(
                                typeof data?.error === "string"
                                  ? data.error
                                  : "Could not save Hive rule."
                              );
                              return;
                            }
                            const data = await res.json().catch(() => ({}));
                            if (data?.pendingReview) {
                              setError(
                                "Hive rule submitted for admin review (inactive until approved)."
                              );
                            }
                          } catch {
                            setError("Could not save Hive rule.");
                            return;
                          }
                          setPendingHiveRules((prev) => prev.slice(1));
                        }}
                        className="px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-violet-500/20 border border-violet-500/40 text-violet-200 hover:bg-violet-500/30"
                      >
                        Accept
                      </button>
                    </div>
                  </div>
                )}

                {pendingDepInstall && files && !isReadOnly && (
                  <div className="mb-3 p-3 bg-sky-500/10 border border-sky-500/25 rounded-xl text-sky-100/90 text-xs shadow-lg flex flex-col gap-2">
                    <p className="font-semibold text-sky-300">
                      Missing package: <code>{pendingDepInstall}</code>
                    </p>
                    <p className="text-[11px] text-sky-100/70">
                      Install into package.json and remount? (not automatic)
                    </p>
                    <div className="flex items-center gap-2 justify-end">
                      <button
                        type="button"
                        onClick={() => setPendingDepInstall(null)}
                        className="px-3 py-1.5 rounded-lg text-[11px] font-semibold text-gray-400 hover:text-white hover:bg-gray-800"
                      >
                        Dismiss
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const pkgName = pendingDepInstall;
                          if (!pkgName || !vmRef.current) return;
                          const currentPkgStr =
                            filesRef.current?.["/package.json"] ||
                            filesRef.current?.["package.json"];
                          if (!currentPkgStr) return;
                          try {
                            const pkg = JSON.parse(currentPkgStr);
                            pkg.dependencies = pkg.dependencies || {};
                            pkg.dependencies[pkgName] = "latest";
                            const newPkgStr = JSON.stringify(pkg, null, 2);
                            setFiles((prev) =>
                              prev ? { ...prev, "/package.json": newPkgStr } : null
                            );
                            await applyFsDiff(vmRef.current, {
                              create: { "package.json": newPkgStr },
                              destroy: [".spark_error.log"],
                            });
                          } catch {
                            /* ignore */
                          }
                          setPendingDepInstall(null);
                        }}
                        className="px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-sky-500/20 border border-sky-500/40 text-sky-200 hover:bg-sky-500/30"
                      >
                        Install
                      </button>
                    </div>
                  </div>
                )}

                {runtimeErrors.length > 0 && files && !loading && !isUpdating && !isStreaming && !isReadOnly && (
                  <div className="mb-3 p-3 bg-amber-500/10 border border-amber-500/25 rounded-xl text-amber-100/90 text-xs shadow-lg animate-in slide-in-from-bottom-2 flex flex-col gap-2">
                    <div className="flex items-start gap-2">
                      <AlertTriangle size={14} className="shrink-0 text-amber-400 mt-0.5" />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-amber-300 mb-1">Preview / compile issues detected</p>
                        <pre className="max-h-20 overflow-y-auto whitespace-pre-wrap break-words text-[11px] text-amber-100/70 custom-scrollbar">
                          {runtimeErrors[runtimeErrors.length - 1].slice(0, 500)}
                          {runtimeErrors[runtimeErrors.length - 1].length > 500 ? "…" : ""}
                        </pre>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 justify-end">
                      <button
                        type="button"
                        onClick={() => setRuntimeErrors([])}
                        className="px-3 py-1.5 rounded-lg text-[11px] font-semibold text-gray-400 hover:text-white hover:bg-gray-800 transition-colors"
                      >
                        Dismiss
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleGenerate({
                            mode: "fix",
                            skipWarning: true,
                            runtimeErrors,
                            overridePrompt:
                              "Fix the runtime/compile errors below with the smallest surgical patches. Do not rebuild unrelated features.",
                          })
                        }
                        className="px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-amber-500/20 border border-amber-500/40 text-amber-200 hover:bg-amber-500/30 transition-colors flex items-center gap-1.5"
                      >
                        <Wand2 size={12} /> Fix with AI
                      </button>
                    </div>
                  </div>
                )}

                <div className="relative w-full">

                  {mentionOpen && filteredFiles.length > 0 && (
                    <div className="absolute bottom-full mb-3 left-4 w-[85%] max-h-56 overflow-y-auto bg-[#1A1D24] border border-gray-700 rounded-xl shadow-2xl z-[100] flex flex-col py-1.5 custom-scrollbar animate-in slide-in-from-bottom-2 fade-in duration-200">
                      {filteredFiles.map((file, idx) => (
                        <button
                          key={file}
                          onClick={(e) => { e.preventDefault(); insertMention(file); }}
                          className={`text-left px-4 py-2.5 text-[13px] font-mono truncate flex items-center gap-3 transition-colors ${idx === mentionIndex ? 'bg-blue-600/20 text-blue-400' : 'text-gray-300 hover:bg-gray-800/50 hover:text-white'}`}
                        >
                          <FileCode2 size={14} className={idx === mentionIndex ? 'text-blue-400' : 'text-gray-500'} />
                          {file}
                        </button>
                      ))}
                    </div>
                  )}

                  {attachmentMenuOpen && (
                    <>
                      <div className="fixed inset-0 z-40 cursor-default" onClick={(e) => { e.stopPropagation(); setAttachmentMenuOpen(false); }} />
                      <div className="absolute bottom-full mb-3 right-4 w-48 bg-[#1A1D24] border border-gray-700 rounded-xl shadow-2xl z-[100] py-1.5 flex flex-col animate-in fade-in zoom-in-95 slide-in-from-bottom-2 duration-200">
                        <button
                          onClick={() => { imageAttachRef.current?.click(); setAttachmentMenuOpen(false); }}
                          className="flex items-center gap-3 w-full px-4 py-2.5 text-sm font-medium text-gray-300 hover:bg-gray-800 hover:text-white transition-colors"
                        >
                          <ImageIcon size={16} className="text-blue-400" /> Upload Images
                        </button>
                        <div className="h-[1px] bg-gray-800 my-1 w-full"></div>
                        <button
                          onClick={() => { setIsUploadModalOpen(true); setAttachmentMenuOpen(false); }}
                          className="flex items-center gap-3 w-full px-4 py-2.5 text-sm font-medium text-gray-300 hover:bg-gray-800 hover:text-white transition-colors"
                        >
                          <FileArchive size={16} className="text-indigo-400" /> Import (.zip)
                        </button>
                      </div>
                    </>
                  )}

                  {attachedImages.length > 0 && (
                    <div className="flex gap-3 flex-wrap mb-3 px-2 animate-in slide-in-from-bottom-2 fade-in">
                      {attachedImages.map((img, idx) => (
                        <div key={idx} className="relative inline-block group">
                          <img src={img} alt="Attachment preview" className="h-20 w-auto rounded-xl border border-gray-700 object-cover shadow-[0_8px_30px_rgba(0,0,0,0.4)] transition-transform group-hover:scale-[1.02]" />
                          <button onClick={() => setAttachedImages(prev => prev.filter((_, i) => i !== idx))} className="absolute -top-2.5 -right-2.5 bg-gray-800 hover:bg-gray-700 rounded-full p-1.5 text-gray-400 hover:text-white border border-gray-600 transition-all shadow-xl hover:scale-110 active:scale-95">
                            <X size={12} strokeWidth={3} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {isReadOnly ? (
                    <div className="flex items-center justify-center p-5 bg-[#13151A] border border-gray-800/80 rounded-[20px] text-gray-500 shadow-inner">
                      <ShieldAlert className="w-5 h-5 mr-3 text-gray-600" />
                      <span className="text-sm font-medium tracking-wide">You have Viewer access. Editing is disabled.</span>
                    </div>
                  ) : (
                    <div className={`spark-composer relative flex flex-col ${isEmptyHome ? "spark-anim-rise shadow-none" : ""}`} style={isEmptyHome ? { animationDelay: "0.18s" } : undefined}>
                      <input type="file" ref={imageAttachRef} onChange={handleImageAttach} accept="image/*" multiple className="hidden" />

                      <textarea
                        ref={textareaRef}
                        value={inputPrompt}
                        onChange={handlePromptChange}
                        onKeyDown={handleKeyDown}
                        onPaste={handlePaste}
                        placeholder={
                          files
                            ? "Add a follow-up…"
                            : "Describe the app you want to build…"
                        }
                        className="w-full bg-transparent px-3.5 pt-3 pb-1.5 text-[13px] leading-relaxed text-[var(--spark-text)] focus:outline-none resize-none min-h-[56px] max-h-[180px] custom-scrollbar placeholder:text-[var(--spark-text-faint)]"
                      />

                      {/* Cursor-like bar: mode left · actions right */}
                      <div className="flex items-center justify-between gap-2 px-2 pb-2 pt-0.5">
                        <div className="flex items-center gap-0.5 min-w-0">
                          <div className="relative z-50">
                            <button
                              type="button"
                              onClick={() => {
                                setAgentModeMenuOpen(!agentModeMenuOpen);
                                setFrameworkMenuOpen(false);
                              }}
                              className={`spark-composer-btn gap-1 pl-1.5 pr-1 text-[12px] font-medium ${
                                agentModeMenuOpen ? "bg-white/[0.08] text-[var(--spark-text)]" : ""
                              }`}
                              title="Mode"
                            >
                              {agentMode === "auto" ? (
                                <span className="text-[14px] leading-none" aria-hidden>
                                  ∞
                                </span>
                              ) : null}
                              <span className="truncate">
                                {{
                                  auto: "Auto",
                                  plan: "Plan",
                                  agent: "Agent",
                                  multitask: "Multitask",
                                  debug: "Debug",
                                  ask: "Ask",
                                }[agentMode]}
                              </span>
                              <ChevronDown
                                className={`w-3 h-3 opacity-50 transition-transform ${
                                  agentModeMenuOpen ? "rotate-180" : ""
                                }`}
                              />
                            </button>
                            {agentModeMenuOpen && (
                              <>
                                <div
                                  className="fixed inset-0 z-40"
                                  onClick={() => setAgentModeMenuOpen(false)}
                                />
                                <div className="absolute bottom-full mb-1.5 left-0 w-[220px] rounded-lg border border-white/10 bg-[#1c1c1c] shadow-[0_8px_30px_rgba(0,0,0,0.45)] z-50 py-1 overflow-hidden">
                                  {(
                                    [
                                      { id: "auto" as const, label: "Auto", hint: "Pick the best path", glyph: "∞" },
                                      { id: "agent" as const, label: "Agent", hint: "Plan + build" },
                                      { id: "plan" as const, label: "Plan", hint: "Architecture only" },
                                      { id: "multitask" as const, label: "Multitask", hint: "Backend + frontend in parallel" },
                                      { id: "debug" as const, label: "Debug", hint: "Fix from review" },
                                      { id: "ask" as const, label: "Ask", hint: "Read-only Q&A" },
                                    ] as const
                                  ).map((m) => {
                                    const selected = agentMode === m.id;
                                    return (
                                      <button
                                        key={m.id}
                                        type="button"
                                        onClick={() => {
                                          setAgentMode(m.id);
                                          setAgentModeMenuOpen(false);
                                        }}
                                        className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 text-left transition-colors ${
                                          selected ? "bg-white/[0.08]" : "hover:bg-white/[0.05]"
                                        }`}
                                      >
                                        <span
                                          className={`w-5 text-center shrink-0 text-[14px] leading-none ${
                                            selected ? "text-[var(--spark-text)]" : "text-[var(--spark-text-faint)]"
                                          }`}
                                          aria-hidden
                                        >
                                          {"glyph" in m && m.glyph ? m.glyph : ""}
                                        </span>
                                        <span className="min-w-0 flex-1">
                                          <span className={`block text-[13px] font-medium ${selected ? "text-[var(--spark-text)]" : "text-zinc-300"}`}>
                                            {m.label}
                                          </span>
                                          <span className="block text-[11px] text-zinc-500 leading-tight">
                                            {m.hint}
                                          </span>
                                        </span>
                                        {selected ? (
                                          <Check className="w-3.5 h-3.5 text-[var(--spark-text)] shrink-0 opacity-80" />
                                        ) : (
                                          <span className="w-3.5 shrink-0" />
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>
                              </>
                            )}
                          </div>

                          {!files && (
                            <div className="relative z-50">
                              <button
                                type="button"
                                onClick={() => {
                                  setFrameworkMenuOpen(!frameworkMenuOpen);
                                  setAgentModeMenuOpen(false);
                                }}
                                className={`spark-composer-btn gap-1 pl-1.5 pr-1 text-[12px] font-medium max-w-[120px] ${
                                  frameworkMenuOpen ? "bg-white/[0.08] text-[var(--spark-text)]" : ""
                                }`}
                                title="Project stack"
                              >
                                <span className="truncate">
                                  {stackMode === "auto"
                                    ? "Stack"
                                    : stackMode === "custom"
                                      ? customStack.trim() || "Custom"
                                      : activeProfile.label}
                                </span>
                                <ChevronDown
                                  className={`w-3 h-3 opacity-50 shrink-0 transition-transform ${
                                    frameworkMenuOpen ? "rotate-180" : ""
                                  }`}
                                />
                              </button>
                              {frameworkMenuOpen && (
                                <>
                                  <div
                                    className="fixed inset-0 z-40"
                                    onClick={() => setFrameworkMenuOpen(false)}
                                  />
                                  <div className="absolute bottom-full mb-1.5 left-0 w-56 rounded-lg border border-white/10 bg-[#1c1c1c] shadow-[0_8px_30px_rgba(0,0,0,0.45)] z-50 py-1 overflow-hidden">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setStackMode("auto");
                                        setFrameworkMenuOpen(false);
                                      }}
                                      className={`w-full text-left px-3 py-1.5 text-[13px] transition-colors ${
                                        stackMode === "auto"
                                          ? "bg-white/[0.08] text-[var(--spark-text)]"
                                          : "text-zinc-300 hover:bg-white/[0.05]"
                                      }`}
                                    >
                                      Auto
                                      <div className="text-[11px] text-zinc-500">Infer from prompt</div>
                                    </button>
                                    {JS_PRESETS.map((fw) => (
                                      <button
                                        key={fw.id}
                                        type="button"
                                        onClick={() => {
                                          setStackMode("preset");
                                          setFramework(fw.id);
                                          setFrameworkMenuOpen(false);
                                        }}
                                        className={`w-full text-left px-3 py-1.5 text-[13px] transition-colors ${
                                          stackMode === "preset" && framework === fw.id
                                            ? "bg-white/[0.08] text-[var(--spark-text)]"
                                            : "text-zinc-300 hover:bg-white/[0.05]"
                                        }`}
                                      >
                                        {fw.label}
                                      </button>
                                    ))}
                                    <div className="h-px bg-white/10 my-1" />
                                    <div className="px-3 py-2">
                                      <div className="text-[11px] text-zinc-500 mb-1">Custom stack</div>
                                      <input
                                        value={customStack}
                                        onChange={(e) => {
                                          setCustomStack(e.target.value);
                                          setStackMode("custom");
                                        }}
                                        onKeyDown={(e) => e.stopPropagation()}
                                        placeholder="e.g. python-fastapi"
                                        className="w-full bg-black/40 border border-white/10 rounded-md px-2 py-1.5 text-[12px] text-zinc-200 outline-none focus:border-white/25"
                                      />
                                      <button
                                        type="button"
                                        className="mt-1.5 w-full text-[11px] font-medium text-zinc-400 hover:text-[var(--spark-text)]"
                                        onClick={() => {
                                          if (customStack.trim()) setStackMode("custom");
                                          setFrameworkMenuOpen(false);
                                        }}
                                      >
                                        Use custom
                                      </button>
                                    </div>
                                  </div>
                                </>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-0.5 shrink-0">
                          {!files && (
                            <button
                              type="button"
                              onClick={handleEnhance}
                              disabled={isEnhancing || !inputPrompt.trim() || loading || isUpdating || isStreaming}
                              className="spark-composer-btn w-7"
                              title="Enhance Prompt"
                            >
                              {isEnhancing ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Wand2 className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setAttachmentMenuOpen(!attachmentMenuOpen)}
                            disabled={loading || isUpdating || isStreaming}
                            className={`spark-composer-btn w-7 ${attachmentMenuOpen ? "bg-white/[0.08] text-[var(--spark-text)]" : ""}`}
                            title="Attach"
                          >
                            <Paperclip className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={toggleListening}
                            className={`spark-composer-btn w-7 ${
                              isListening ? "bg-white/[0.08] text-[var(--spark-text)]" : ""
                            }`}
                            title="Voice Typing"
                          >
                            <Mic className="w-3.5 h-3.5" />
                          </button>

                          {(loading || isUpdating || isStreaming) ? (
                            <button
                              type="button"
                              onClick={handleStopGeneration}
                              className="spark-composer-stop inline-flex items-center justify-center shrink-0"
                              title="Stop"
                            >
                              <Square className="w-2.5 h-2.5 fill-current" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleGenerate()}
                              disabled={!inputPrompt.trim() && attachedImages.length === 0}
                              className="spark-composer-send inline-flex items-center justify-center shrink-0"
                              title="Send"
                            >
                              <ArrowUp className="w-3.5 h-3.5" strokeWidth={2.5} />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                </div>

                {!isReadOnly && isEmptyHome && (
                  <div className="text-center mt-2.5 pb-1">
                    <span className="spark-mono text-[11px] text-[var(--spark-text-faint)] tracking-wide">Enter to send · Shift+Enter for newline</span>
                  </div>
                )}

                {isEmptyHome && (
                  <div className="spark-anim-rise flex flex-col items-center gap-3 mt-5" style={{ animationDelay: "0.28s" }}>
                    <p className="spark-mono text-[11px] text-[var(--spark-text-faint)] tracking-wide">
                      Instant starters · no database
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
                      {STARTER_CHIPS.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => applyStarter(item.id)}
                          title={item.description}
                          className="spark-starter spark-mono text-[12px] pb-0.5"
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setInputPrompt("");
                        handleGenerate({
                          overridePrompt: "Build a polished SaaS marketing landing page",
                          forceCreate: true,
                          skipWarning: true,
                        });
                      }}
                      className="spark-mono text-[11px] text-[var(--spark-text-muted)] hover:text-[var(--spark-text)] underline-offset-2 hover:underline"
                    >
                      Or ask AI to build from scratch…
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {!isEmptyHome && (
      <div className="spark-workspace-pane order-1 relative z-0 flex flex-1 flex-col h-[58vh] min-w-0 overflow-hidden bg-[var(--spark-bg)]">

        {((loading && !files && agentMode !== "ask" && agentMode !== "plan") ||
          isArchitectingRemote) && (
          <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[rgba(14,16,20,0.88)] backdrop-blur-sm spark-anim-fade">
            <Loader2 className="w-8 h-8 text-[var(--spark-accent)] animate-spin mb-6" />
            <h2 className="spark-display text-xl font-bold text-[var(--spark-text)] mb-2 tracking-tight">Building project</h2>
            <p className="text-[var(--spark-text-muted)] text-sm mb-8">Agents are planning and writing files…</p>
            {abortController && (
              <button onClick={handleStopGeneration} className="px-5 py-2 bg-[var(--spark-bg-elevated)] border border-[var(--spark-border)] text-[var(--spark-text-muted)] hover:text-[var(--spark-danger)] hover:border-[var(--spark-danger)] rounded-lg text-sm font-medium transition-colors flex items-center gap-2">
                <Square size={14} className="fill-current" /> Cancel
              </button>
            )}
          </div>
        )}

        {(isUpdating || isRefactoringRemote) && (
          <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[rgba(14,16,20,0.88)] backdrop-blur-sm spark-anim-fade">
            <Loader2 className="w-8 h-8 text-[var(--spark-accent)] animate-spin mb-6" />
            <h2 className="spark-display text-xl font-bold text-[var(--spark-text)] mb-2 tracking-tight">Updating project</h2>
            <p className="text-[var(--spark-text-muted)] text-sm mb-8">Applying targeted changes…</p>
            {abortController && (
              <button onClick={handleStopGeneration} className="px-5 py-2 bg-[var(--spark-bg-elevated)] border border-[var(--spark-border)] text-[var(--spark-text-muted)] hover:text-[var(--spark-danger)] hover:border-[var(--spark-danger)] rounded-lg text-sm font-medium transition-colors flex items-center gap-2">
                <Square size={14} className="fill-current" /> Cancel
              </button>
            )}
          </div>
        )}

        {files && previewKey > 0 ? (
          <>
            <SparkIdeMenuBar
              onAction={handleIdeMenuAction}
              canBack={navIndex > 0}
              canForward={navIndex >= 0 && navIndex < navHistory.length - 1}
              explorerOpen={explorerOpen}
              onToggleExplorer={() => setExplorerOpen((v) => !v)}
            />

            <div className="flex items-center bg-[var(--spark-bg-panel)] border-b border-[var(--spark-border-soft)] px-3 py-2 shrink-0 justify-between z-10">
              <div className="flex items-center rounded-md p-0.5 border border-[var(--spark-border-soft)] bg-black/20">
                <button 
                  onClick={() => setActiveView('code')}
                  className={`flex items-center gap-1.5 px-3 py-1 text-[12px] font-medium rounded transition-colors ${activeView === 'code' ? 'bg-white/[0.08] text-[var(--spark-text)]' : 'text-[var(--spark-text-muted)] hover:text-[var(--spark-text)]'}`}
                >
                  <Code className="w-3.5 h-3.5" /> Editor
                </button>
                <button 
                  onClick={() => setActiveView('preview')}
                  className={`flex items-center gap-1.5 px-3 py-1 text-[12px] font-medium rounded transition-colors ${activeView === 'preview' ? 'bg-white/[0.08] text-[var(--spark-text)]' : 'text-[var(--spark-text-muted)] hover:text-[var(--spark-text)]'}`}
                >
                  <Eye className="w-3.5 h-3.5" /> Preview
                </button>
              </div>

              <div className="flex items-center gap-1">
                {isOwner && (
                  <button
                    onClick={() => setIsShareModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 h-7 text-[11px] font-medium text-[var(--spark-text-muted)] hover:text-[var(--spark-text)] hover:bg-white/[0.06] rounded-md transition-colors"
                    title="Share"
                  >
                    <Share2 className="w-3.5 h-3.5" /> Share
                  </button>
                )}

                {!isReadOnly && (
                  <button
                    onClick={() => setIsGithubModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 h-7 text-[11px] font-medium text-[var(--spark-text-muted)] hover:text-[var(--spark-text)] hover:bg-white/[0.06] rounded-md transition-colors"
                    title="Export to GitHub"
                  >
                    <Github className="w-3.5 h-3.5" /> Export
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setShipChecklist(buildProductionChecklist(files));
                    setIsShipOpen(true);
                  }}
                  disabled={!files}
                  className="inline-flex items-center gap-1.5 px-2.5 h-7 text-[11px] font-medium text-[var(--spark-text-muted)] hover:text-[var(--spark-text)] hover:bg-white/[0.06] rounded-md transition-colors disabled:opacity-35"
                  title="Production / ship checklist"
                >
                  <Rocket className="w-3.5 h-3.5" /> Ship
                </button>

                <button
                  type="button"
                  onClick={() => setIsDebugOpen(true)}
                  disabled={!files || isReadOnly || loading || isUpdating || isStreaming}
                  className="inline-flex items-center gap-1.5 px-2.5 h-7 text-[11px] font-medium text-[var(--spark-text-muted)] hover:text-[var(--spark-text)] hover:bg-white/[0.06] rounded-md transition-colors disabled:opacity-35"
                  title="Review / Debug from findings"
                >
                  <Bug className="w-3.5 h-3.5" /> Review
                </button>

                {(loading || isUpdating || isStreaming) && (
                  <button
                    type="button"
                    onClick={handleStopGeneration}
                    className="inline-flex items-center gap-1.5 px-2.5 h-7 text-[11px] font-medium text-[var(--spark-text)] bg-white/[0.08] hover:bg-white/[0.12] rounded-md transition-colors"
                    title="Stop generation"
                  >
                    <Square className="w-3 h-3 fill-current" /> Stop
                  </button>
                )}

                <div className="h-4 w-px bg-[var(--spark-border)] mx-0.5" />

                <button
                  type="button"
                  onClick={() => setExplorerOpen((v) => !v)}
                  className={`inline-flex items-center gap-1.5 h-7 rounded-md text-[11px] font-medium transition-colors ${
                    explorerOpen
                      ? "px-1.5 w-7 justify-center text-[var(--spark-text-muted)] hover:text-[var(--spark-text)] hover:bg-white/[0.06]"
                      : "px-2.5 text-[var(--spark-text)] bg-[var(--spark-accent)]/15 hover:bg-[var(--spark-accent)]/25 border border-[var(--spark-accent)]/30"
                  }`}
                  title={explorerOpen ? "Hide explorer" : "Show explorer"}
                  aria-pressed={explorerOpen}
                >
                  {explorerOpen ? (
                    <PanelLeftClose className="w-3.5 h-3.5" />
                  ) : (
                    <>
                      <PanelLeft className="w-3.5 h-3.5" />
                      Explorer
                    </>
                  )}
                </button>

                {activeView === "preview" && (
                  <button
                    type="button"
                    onClick={() => {
                      if (previewUrl) {
                        setPreviewUrl(`${previewUrl.split("?")[0]}?t=${Date.now()}`);
                      } else {
                        handleRebootSandbox();
                      }
                    }}
                    className="inline-flex items-center justify-center h-7 w-7 text-[var(--spark-text-muted)] hover:text-[var(--spark-text)] hover:bg-white/[0.06] rounded-md transition-colors"
                    title="Refresh preview"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    if (previewUrl) window.open(previewUrl, "_blank", "noopener,noreferrer");
                    else setActiveView("preview");
                  }}
                  className="inline-flex items-center justify-center h-7 w-7 text-[var(--spark-text-muted)] hover:text-[var(--spark-text)] hover:bg-white/[0.06] rounded-md transition-colors"
                  title="Open preview in new window"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => setIsTerminalOpen((v) => !v)}
                  className={`inline-flex items-center gap-1.5 h-7 rounded-md text-[11px] font-medium transition-colors ${
                    isTerminalOpen
                      ? "px-1.5 w-7 justify-center text-[var(--spark-text-muted)] hover:text-[var(--spark-text)] hover:bg-white/[0.06]"
                      : "px-2.5 text-[var(--spark-text)] bg-white/[0.08] hover:bg-white/[0.12]"
                  }`}
                  title={isTerminalOpen ? "Hide terminal" : "Show terminal"}
                  aria-pressed={isTerminalOpen}
                >
                  <SquareSplitVertical className="w-3.5 h-3.5" />
                  {!isTerminalOpen && "Terminal"}
                </button>

                <button
                  onClick={() => setIsFullscreen(!isFullscreen)}
                  className="inline-flex items-center justify-center h-7 w-7 text-[var(--spark-text-muted)] hover:text-[var(--spark-text)] hover:bg-white/[0.06] rounded-md transition-colors"
                  title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
                >
                  {isFullscreen ? <Minimize className="w-3.5 h-3.5" /> : <Maximize className="w-3.5 h-3.5" />}
                </button>

                <button
                  onClick={handleRebootSandbox}
                  className="inline-flex items-center gap-1.5 px-2.5 h-7 text-[11px] font-medium text-[var(--spark-text-muted)] hover:text-[var(--spark-text)] hover:bg-white/[0.06] rounded-md transition-colors"
                  title="Restart sandbox"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Restart
                </button>

                {chatCollapsed ? (
                  <button
                    type="button"
                    onClick={() => setChatCollapsed(false)}
                    className="inline-flex items-center gap-1.5 px-2.5 h-7 text-[11px] font-medium text-[var(--spark-text)] bg-white/[0.08] hover:bg-white/[0.12] rounded-md transition-colors"
                    title="Open chat"
                  >
                    <PanelRightOpen className="w-3.5 h-3.5" /> Chat
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleCloseChatPanel}
                    className="inline-flex items-center justify-center h-7 w-7 text-[var(--spark-text-muted)] hover:text-[var(--spark-text)] hover:bg-white/[0.06] rounded-md transition-colors"
                    title={files ? "Close chat panel" : "Back to home"}
                  >
                    <PanelRightClose className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 w-full min-h-0 flex overflow-hidden relative animate-in fade-in duration-700">
              {/* Explorer — desktop column; mobile overlay drawer */}
              {explorerOpen && files && (
                <FileExplorer
                  files={files}
                  selectedFile={selectedFile}
                  onClose={() => setExplorerOpen(false)}
                  onSelect={(path) => {
                    setSelectedFile(path);
                    setOpenTabs((tabs) =>
                      tabs.includes(path) ? tabs : [...tabs, path].slice(-12)
                    );
                    setActiveView("code");
                    if (
                      typeof window !== "undefined" &&
                      window.matchMedia("(max-width: 767px)").matches
                    ) {
                      setExplorerOpen(false);
                    }
                  }}
                />
              )}

              {/* Editor / Preview + Terminal column */}
              <div className="flex-1 min-w-0 h-full flex flex-col overflow-hidden">
                <div className="flex-1 min-h-[140px] relative bg-[#1e1e1e]">
                  {activeView === "code" ? (
                    <div className="w-full h-full bg-[#1e1e1e] flex flex-col">
                      {openTabs.length > 0 && (
                        <div className="flex items-center gap-0.5 px-1 h-8 shrink-0 border-b border-white/10 bg-[#181818] overflow-x-auto custom-scrollbar">
                          {openTabs.map((tab) => {
                            const name = tab.split("/").pop() || tab;
                            const active = tab === selectedFile;
                            return (
                              <div
                                key={tab}
                                className={`group flex items-center gap-1 max-w-[160px] h-7 px-2 rounded-t text-[11px] ${
                                  active
                                    ? "bg-[#1e1e1e] text-white"
                                    : "text-gray-400 hover:bg-white/[0.04] hover:text-gray-200"
                                }`}
                              >
                                <button
                                  type="button"
                                  title={tab}
                                  onClick={() => openEditorFile(tab)}
                                  className="truncate"
                                >
                                  {name}
                                </button>
                                <button
                                  type="button"
                                  title="Close tab"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setOpenTabs((tabs) => {
                                      const next = tabs.filter((t) => t !== tab);
                                      if (selectedFile === tab) {
                                        const idx = tabs.indexOf(tab);
                                        const fallback =
                                          next[Math.max(0, idx - 1)] || next[0] || null;
                                        setSelectedFile(fallback);
                                      }
                                      return next;
                                    });
                                  }}
                                  className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-white/10"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                      <div className="flex-1 min-h-0">
                      {selectedFile ? (
                        <Editor
                          height="100%"
                          theme="vs-dark"
                          path={selectedFile}
                          defaultLanguage={selectedFile.endsWith('.tsx') || selectedFile.endsWith('.ts') ? 'typescript' : selectedFile.endsWith('.css') ? 'css' : selectedFile.endsWith('.html') ? 'html' : 'json'}
                          value={files[selectedFile]}
                          onChange={(value) => handleEditorChange(selectedFile, value || '')}
                          onMount={handleEditorDidMount}
                          options={{
                            minimap: { enabled: false },
                            fontSize: 14,
                            wordWrap: 'on',
                            padding: { top: 16 },
                            scrollBeyondLastLine: false,
                            smoothScrolling: true,
                            cursorBlinking: 'smooth',
                            cursorSmoothCaretAnimation: 'on',
                            formatOnPaste: true,
                            inlineSuggest: { enabled: true },
                          }}
                        />
                      ) : (
                        <div className="h-full flex items-center justify-center text-sm text-[var(--spark-text-faint)]">
                          Select a file to edit
                        </div>
                      )}
                      </div>
                    </div>
                  ) : (
                    <div className="w-full h-full min-h-0 relative bg-[#0A0C10] flex flex-col">
                      <div className="flex items-center gap-1 px-2 h-8 shrink-0 border-b border-white/10 bg-[#12141a]">
                        <span className="text-[10px] uppercase tracking-wider text-[var(--spark-text-faint)] mr-1">
                          Device
                        </span>
                        {(
                          [
                            { id: "full" as const, icon: Monitor, label: "Full" },
                            { id: "tablet" as const, icon: Tablet, label: "Tablet" },
                            { id: "mobile" as const, icon: Smartphone, label: "Mobile" },
                          ]
                        ).map((d) => {
                          const Icon = d.icon;
                          return (
                          <button
                            key={d.id}
                            type="button"
                            title={d.label}
                            onClick={() => setPreviewDevice(d.id)}
                            className={`inline-flex items-center gap-1 px-2 h-6 rounded text-[11px] ${
                              previewDevice === d.id
                                ? "bg-white/10 text-white"
                                : "text-gray-500 hover:text-gray-300"
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            {d.label}
                          </button>
                          );
                        })}
                      </div>
                      <div className="flex-1 min-h-0 relative flex items-stretch justify-center bg-[#0A0C10]">
                      <div
                        className="relative h-full bg-white transition-[width] duration-200"
                        style={{
                          width:
                            previewDevice === "mobile"
                              ? "390px"
                              : previewDevice === "tablet"
                                ? "768px"
                                : "100%",
                          maxWidth: "100%",
                        }}
                      >
                      {!activeProfile.webcontainer && files ? (
                        activeProfile.previewKind === "static" &&
                        (files["/index.html"] || files["index.html"]) &&
                        runtimeBridge.status !== "connected" ? (
                          <iframe
                            title="Spark Static Preview"
                            className="absolute inset-0 w-full h-full border-none bg-white"
                            sandbox="allow-scripts"
                            srcDoc={files["/index.html"] || files["index.html"]}
                          />
                        ) : (
                        <NonWcPreviewPanel
                          profile={activeProfile}
                          files={files}
                          bridge={runtimeBridge}
                          onBridgeChange={setRuntimeBridge}
                          onDownloadZip={() => void handleDownloadZip()}
                          onOpenStackBlitz={() => void handleOpenStackBlitz()}
                          onOpenCodesandbox={() => {
                            void openInCodesandbox(files).catch((e) =>
                              setError(
                                e instanceof Error
                                  ? e.message
                                  : "Codesandbox open failed — try Download ZIP"
                              )
                            );
                          }}
                          canOpenStackBlitz={projectHasPackageJson(files)}
                        />
                        )
                      ) : previewUrl ? (
                        <iframe
                          key={`${previewKey}-${previewUrl}`}
                          src={previewUrl}
                          title="Spark Preview"
                          className="absolute inset-0 w-full h-full border-none bg-white"
                          allow="cross-origin-isolated"
                        />
                      ) : (
                        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
                          {wcError ? (
                            <>
                              <p className="text-sm text-[var(--spark-danger)] font-medium max-w-md">
                                {wcError}
                              </p>
                              <button
                                type="button"
                                onClick={handleRebootSandbox}
                                className="inline-flex items-center gap-1.5 px-3 h-8 rounded-md text-xs font-medium text-[var(--spark-text)] bg-white/[0.08] hover:bg-white/[0.12] transition-colors"
                              >
                                <RefreshCw className="w-3.5 h-3.5" /> Restart sandbox
                              </button>
                            </>
                          ) : (
                            <>
                              <Loader2 className="w-5 h-5 text-[var(--spark-accent)] animate-spin" />
                              <p className="text-gray-400 text-sm font-medium">
                                {previewStatus === "booting"
                                  ? "Booting WebContainer…"
                                  : previewStatus === "installing"
                                    ? "Installing dependencies (npm install)…"
                                    : previewStatus === "starting"
                                      ? "Starting dev server…"
                                      : "Waiting for WebContainer dev server…"}
                              </p>
                              <p className="text-[11px] text-gray-600 max-w-sm">
                                First boot installs packages then starts the dev server. Watch Terminal for progress — Preview opens automatically when ready.
                              </p>
                            </>
                          )}
                        </div>
                      )}
                      </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Terminal — only under editor/preview.
                    Cap with vh (not % of indefinite parent) so short viewports keep preview room. */}
                <div
                  style={{
                    height: !isTerminalOpen
                      ? 35
                      : terminalMaximized
                        ? "55%"
                        : terminalHeight,
                    maxHeight: !isTerminalOpen
                      ? 35
                      : terminalMaximized
                        ? "55%"
                        : "28vh",
                  }}
                  className="border-t border-[var(--spark-border-soft)] bg-[#0B0D11] flex flex-col relative shrink-0 transition-[height] duration-200 ease-out overflow-hidden"
                >
                  {isTerminalOpen && !terminalMaximized && (
                    <div
                      className="absolute top-0 left-0 right-0 h-1.5 cursor-row-resize z-50 hover:bg-white/20"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        const startY = e.clientY;
                        const startHeight = terminalHeight;

                        const handleMouseMove = (moveEvent: MouseEvent) => {
                          const deltaY = startY - moveEvent.clientY;
                          // Keep ≥160px for the editor/preview pane above the terminal.
                          const workspace = (
                            moveEvent.target as HTMLElement | null
                          )?.closest?.(".spark-workspace-pane") as HTMLElement | null;
                          const workspaceH =
                            workspace?.clientHeight || Math.floor(window.innerHeight * 0.58);
                          const maxAllowed = Math.max(
                            100,
                            Math.min(
                              Math.floor(window.innerHeight * 0.45),
                              workspaceH - 160
                            )
                          );
                          setTerminalHeight(Math.max(100, Math.min(maxAllowed, startHeight + deltaY)));
                        };

                        const handleMouseUp = () => {
                          document.removeEventListener('mousemove', handleMouseMove);
                          document.removeEventListener('mouseup', handleMouseUp);
                          setTimeout(() => fitAddonRef.current?.fit(), 50);
                        };

                        document.addEventListener('mousemove', handleMouseMove);
                        document.addEventListener('mouseup', handleMouseUp);
                      }}
                    />
                  )}
                  <div className="flex items-center justify-between gap-2 px-1.5 h-[35px] shrink-0 border-b border-[var(--spark-border-soft)] bg-[#0a0a0a]">
                    <div className="flex items-center gap-0.5 min-w-0 overflow-x-auto custom-scrollbar">
                      {(
                        [
                          { id: "problems" as const, label: "Problems" },
                          { id: "output" as const, label: "Output" },
                          { id: "debug" as const, label: "Debug Console" },
                          { id: "terminal" as const, label: "Terminal" },
                          { id: "ports" as const, label: "Ports" },
                        ]
                      ).map((tab) => {
                        const badge =
                          tab.id === "problems" && runtimeErrors.length > 0
                            ? runtimeErrors.length
                            : tab.id === "ports" && previewUrl
                              ? 1
                              : 0;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => {
                              setIsTerminalOpen(true);
                              setPanelTab(tab.id);
                              if (tab.id === "terminal") {
                                setTimeout(() => fitAddonRef.current?.fit(), 50);
                              }
                            }}
                            className={`px-2.5 py-1 text-[11px] rounded-md whitespace-nowrap transition-colors inline-flex items-center gap-1.5 ${
                              panelTab === tab.id
                                ? "bg-white/[0.08] text-[var(--spark-text)]"
                                : "text-[var(--spark-text-muted)] hover:text-[var(--spark-text)]"
                            }`}
                          >
                            {tab.label}
                            {badge > 0 && (
                              <span className="min-w-[14px] h-[14px] px-1 rounded-full bg-white/10 text-[9px] leading-[14px] text-center">
                                {badge}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <div className="relative">
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 h-6 px-1.5 rounded text-[11px] text-[var(--spark-text-muted)] hover:bg-white/[0.06] hover:text-[var(--spark-text)]"
                          title="Shell"
                          onClick={() => {
                            setShellMenuOpen((v) => !v);
                            setNewTermMenuOpen(false);
                            setTerminalMenuOpen(false);
                          }}
                        >
                          <TerminalIcon className="w-3 h-3" />
                          <span className="spark-mono">{shellLabel}</span>
                          <ChevronDown className="w-3 h-3 opacity-50" />
                        </button>
                        {shellMenuOpen && (
                          <>
                            <div className="fixed inset-0 z-40" onClick={() => setShellMenuOpen(false)} />
                            <div className="absolute right-0 bottom-full mb-1 z-50 w-40 rounded-md border border-white/10 bg-[#1c1c1c] shadow-xl py-1">
                              <button
                                type="button"
                                className="w-full text-left px-3 py-1.5 text-[12px] text-zinc-300 hover:bg-white/[0.06]"
                                onClick={() => {
                                  setShellLabel("node");
                                  setShellMenuOpen(false);
                                  setPanelTab("terminal");
                                  void startInteractiveShell({ bootDev: false, clear: true });
                                }}
                              >
                                node (jsh)
                              </button>
                            </div>
                          </>
                        )}
                      </div>

                      <div className="relative inline-flex">
                        <button
                          type="button"
                          onClick={handleNewTerminal}
                          className="h-6 w-6 inline-flex items-center justify-center rounded-l text-[var(--spark-text-muted)] hover:bg-white/[0.06] hover:text-[var(--spark-text)]"
                          title="New Terminal"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setNewTermMenuOpen((v) => !v);
                            setShellMenuOpen(false);
                            setTerminalMenuOpen(false);
                          }}
                          className="h-6 w-4 inline-flex items-center justify-center rounded-r text-[var(--spark-text-muted)] hover:bg-white/[0.06] hover:text-[var(--spark-text)] border-l border-white/5"
                          title="New Terminal options"
                        >
                          <ChevronDown className="w-3 h-3" />
                        </button>
                        {newTermMenuOpen && (
                          <>
                            <div className="fixed inset-0 z-40" onClick={() => setNewTermMenuOpen(false)} />
                            <div className="absolute right-0 bottom-full mb-1 z-50 w-44 rounded-md border border-white/10 bg-[#1c1c1c] shadow-xl py-1">
                              <button
                                type="button"
                                className="w-full text-left px-3 py-1.5 text-[12px] text-zinc-300 hover:bg-white/[0.06]"
                                onClick={() => {
                                  setNewTermMenuOpen(false);
                                  handleNewTerminal();
                                }}
                              >
                                New Terminal
                              </button>
                              <button
                                type="button"
                                className="w-full text-left px-3 py-1.5 text-[12px] text-zinc-300 hover:bg-white/[0.06]"
                                onClick={() => {
                                  setNewTermMenuOpen(false);
                                  void startInteractiveShell({ bootDev: true, clear: true });
                                }}
                              >
                                New + npm run dev
                              </button>
                            </div>
                          </>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={handleSplitTerminal}
                        className="h-6 w-6 inline-flex items-center justify-center rounded text-[var(--spark-text-muted)] hover:bg-white/[0.06] hover:text-[var(--spark-text)]"
                        title="Split Terminal"
                      >
                        <SquareSplitVertical className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={handleKillTerminal}
                        className="h-6 w-6 inline-flex items-center justify-center rounded text-[var(--spark-text-muted)] hover:bg-white/[0.06] hover:text-[var(--spark-text)]"
                        title="Kill Terminal"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>

                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => {
                            setTerminalMenuOpen((v) => !v);
                            setShellMenuOpen(false);
                            setNewTermMenuOpen(false);
                          }}
                          className="h-6 w-6 inline-flex items-center justify-center rounded text-[var(--spark-text-muted)] hover:bg-white/[0.06] hover:text-[var(--spark-text)]"
                          title="More"
                        >
                          <MoreHorizontal className="w-3.5 h-3.5" />
                        </button>
                        {terminalMenuOpen && (
                          <>
                            <div
                              className="fixed inset-0 z-40"
                              onClick={() => setTerminalMenuOpen(false)}
                            />
                            <div className="absolute right-0 bottom-full mb-1 z-50 w-44 rounded-md border border-white/10 bg-[#1c1c1c] shadow-xl py-1">
                              <button
                                type="button"
                                onClick={handleClearTerminal}
                                className="w-full text-left px-3 py-1.5 text-[12px] text-zinc-300 hover:bg-white/[0.06]"
                              >
                                Clear Terminal
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setTerminalMenuOpen(false);
                                  setOutputLogs([]);
                                }}
                                className="w-full text-left px-3 py-1.5 text-[12px] text-zinc-300 hover:bg-white/[0.06]"
                              >
                                Clear Output
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setTerminalMenuOpen(false);
                                  void startInteractiveShell({ bootDev: true, clear: true });
                                }}
                                className="w-full text-left px-3 py-1.5 text-[12px] text-zinc-300 hover:bg-white/[0.06]"
                              >
                                Restart + npm run dev
                              </button>
                            </div>
                          </>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setIsTerminalOpen(true);
                          setTerminalMaximized((v) => !v);
                          setTimeout(() => fitAddonRef.current?.fit(), 100);
                        }}
                        className="h-6 w-6 inline-flex items-center justify-center rounded text-[var(--spark-text-muted)] hover:bg-white/[0.06] hover:text-[var(--spark-text)]"
                        title={terminalMaximized ? "Restore" : "Maximize"}
                      >
                        {terminalMaximized ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronUp className="w-3.5 h-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setIsTerminalOpen(false);
                          setTerminalMaximized(false);
                        }}
                        className="h-6 w-6 inline-flex items-center justify-center rounded text-[var(--spark-text-muted)] hover:bg-white/[0.06] hover:text-[var(--spark-text)]"
                        title="Close Panel"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className={`flex-1 overflow-hidden relative ${!isTerminalOpen ? "hidden" : ""}`}>
                    {/* Keep xterm mounted so sessions survive tab switches */}
                    <div
                      className={`w-full h-full ${panelTab === "terminal" ? "block" : "hidden"}`}
                    >
                      <div ref={terminalContainerRef} className="w-full h-full p-2" />
                    </div>

                    {panelTab === "problems" && (
                      <div className="h-full overflow-y-auto p-3 custom-scrollbar spark-mono text-[12px]">
                        {runtimeErrors.length === 0 ? (
                          <p className="text-[var(--spark-text-faint)]">No problems detected.</p>
                        ) : (
                          <>
                            <div className="mb-2 flex items-center justify-between gap-2">
                              <span className="text-[11px] text-[var(--spark-text-muted)]">
                                {runtimeErrors.length} problem
                                {runtimeErrors.length === 1 ? "" : "s"}
                              </span>
                              <button
                                type="button"
                                disabled={loading || isUpdating || isStreaming || isReadOnly || !files}
                                onClick={() =>
                                  void handleGenerate({
                                    mode: "fix",
                                    skipWarning: true,
                                    runtimeErrors: [...runtimeErrors],
                                  })
                                }
                                className="inline-flex items-center gap-1.5 px-2.5 h-7 rounded-md text-[11px] font-semibold bg-amber-500/20 text-amber-100 hover:bg-amber-500/30 disabled:opacity-40"
                              >
                                <Wand2 className="w-3.5 h-3.5" /> Fix with AI
                              </button>
                            </div>
                            <ul className="space-y-2">
                              {runtimeErrors.map((err, i) => (
                                <li
                                  key={i}
                                  className="rounded-md border border-white/10 bg-black/20 px-3 py-2 text-amber-200/90 whitespace-pre-wrap"
                                >
                                  {err}
                                </li>
                              ))}
                            </ul>
                          </>
                        )}
                      </div>
                    )}

                    {panelTab === "output" && (
                      <div className="h-full overflow-y-auto p-3 custom-scrollbar spark-mono text-[12px] text-[var(--spark-text-muted)]">
                        {outputLogs.length === 0 ? (
                          <p className="text-[var(--spark-text-faint)]">No output yet.</p>
                        ) : (
                          outputLogs.map((line, i) => (
                            <div key={i} className="leading-5">
                              {line}
                            </div>
                          ))
                        )}
                      </div>
                    )}

                    {panelTab === "debug" && (
                      <div className="h-full overflow-y-auto p-3 custom-scrollbar text-[12px] text-[var(--spark-text-muted)]">
                        <p className="mb-2 text-[var(--spark-text-faint)]">
                          Debug Console shows runtime/compile issues captured from preview.
                        </p>
                        {runtimeErrors.length === 0 ? (
                          <p className="spark-mono text-[var(--spark-text-faint)]">No debug events.</p>
                        ) : (
                          <pre className="spark-mono whitespace-pre-wrap text-amber-100/80">
                            {runtimeErrors[runtimeErrors.length - 1]}
                          </pre>
                        )}
                      </div>
                    )}

                    {panelTab === "ports" && (
                      <div className="h-full overflow-y-auto p-3 custom-scrollbar text-[12px]">
                        {!previewUrl ? (
                          <p className="text-[var(--spark-text-faint)]">No forwarded ports yet.</p>
                        ) : (
                          <div className="rounded-md border border-white/10 bg-black/20 px-3 py-2 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-[var(--spark-text)] font-medium">Preview</div>
                              <div className="spark-mono text-[var(--spark-text-muted)] truncate">
                                {previewUrl}
                              </div>
                            </div>
                            <button
                              type="button"
                              className="shrink-0 px-2.5 py-1 rounded-md bg-white/[0.08] text-[var(--spark-text)] hover:bg-white/[0.12] text-[11px]"
                              onClick={() => {
                                setActiveView("preview");
                              }}
                            >
                              Open
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </>
        ) : (
          <div className="h-full flex flex-col items-center justify-center relative gap-4 px-6 text-center">
            <div className="spark-atmosphere absolute inset-0" />
            {(loading || isStreaming || isArchitectingRemote) && !files ? (
              <>
                <Loader2 className="relative z-10 w-7 h-7 text-[var(--spark-accent)] animate-spin" />
                <p className="relative z-10 text-sm text-[var(--spark-text-muted)]">
                  Building project…
                </p>
              </>
            ) : (
              <>
                <p className="relative z-10 text-sm text-[var(--spark-text-muted)] max-w-sm">
                  {messages.length > 0
                    ? "No project files yet. Continue the run from chat, or go back home."
                    : "Start a prompt in chat to build a project."}
                </p>
                <div className="relative z-10 flex items-center gap-2">
                  {continueState && (
                    <button
                      type="button"
                      onClick={handleContinueGeneration}
                      className="inline-flex items-center gap-1.5 px-3 h-8 rounded-md text-xs font-medium text-[var(--spark-bg)] bg-[var(--spark-accent)] hover:opacity-90 transition-opacity"
                    >
                      Continue
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleDevelopNew}
                    className="inline-flex items-center gap-1.5 px-3 h-8 rounded-md text-xs font-medium text-[var(--spark-text)] bg-white/[0.08] hover:bg-white/[0.12] transition-colors"
                  >
                    Back to home
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
      )}

    </div>
  );
}

export default function Home() {
  return (
    <Suspense fallback={<div className="spark-shell flex h-screen items-center justify-center"><Loader2 className="w-7 h-7 text-[var(--spark-accent)] animate-spin" /></div>}>
      <HomeContent />
    </Suspense>
  );
}
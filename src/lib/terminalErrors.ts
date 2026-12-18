/** Strip CSI / OSC ANSI sequences from terminal output. */
export function stripAnsi(input: string): string {
  return input
    .replace(/\u001b\][^\u0007]*(?:\u0007|\u001b\\)/g, "")
    .replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, "")
    .replace(/\u001b[@-Z\\-_]/g, "")
    .replace(/\r/g, "");
}

const COMPILE_ERROR_MARKERS = [
  /Failed to compile/i,
  /Failed to build/i,
  /Compilation failed/i,
  /Module not found:/i,
  /Can't resolve ['"]/i,
  /Cannot find module ['"]/i,
  /Cannot find package ['"]/i,
  /Failed to resolve import/i,
  /SyntaxError:/i,
  /TypeError: .+ is not (a function|defined|iterable)/i,
  /ReferenceError:/i,
  /ERROR in\s/i,
  /\[vite\].*error/i,
  /Internal server error/i,
  /Transform failed/i,
  /SWC (?:minify |parse )?error/i,
  /×\s+Failed/i,
  /error\s+Command failed/i,
  /Build failed/i,
  /Parsing ecmascript source code failed/i,
  /Unexpected token/i,
  /is not defined/i,
  /Export .+ doesn't exist/i,
];

const COMPILE_SUCCESS_MARKERS = [
  /Compiled successfully/i,
  /✓\s*Compiled/i,
  /compiled client and server successfully/i,
  /✓\s*Ready in/i,
  /ready in \d+/i,
  /No issues found/i,
];

export function looksLikeCompileError(text: string): boolean {
  const plain = stripAnsi(text);
  return COMPILE_ERROR_MARKERS.some((re) => re.test(plain));
}

export function isCompileSuccess(text: string): boolean {
  const plain = stripAnsi(text);
  if (!plain.trim()) return false;
  // Prefer recent success over older errors still in the ring buffer.
  const tail = plain.slice(-2500);
  return COMPILE_SUCCESS_MARKERS.some((re) => re.test(tail));
}

/**
 * Extract a useful error tail from a rolling terminal buffer.
 * Returns null when no compile/build failure markers are present.
 */
export function extractCompileErrorTail(
  text: string,
  maxLen = 4000
): string | null {
  const plain = stripAnsi(text);
  if (!plain.trim() || !looksLikeCompileError(plain)) return null;

  // Prefer the last error block when the buffer has multiple compiles.
  const startCandidates = [
    plain.lastIndexOf("Failed to compile"),
    plain.lastIndexOf("Failed to build"),
    plain.lastIndexOf("Module not found:"),
    plain.lastIndexOf("ERROR in "),
    plain.lastIndexOf("[vite]"),
    plain.lastIndexOf("SyntaxError:"),
    plain.lastIndexOf("Transform failed"),
    plain.lastIndexOf("Build failed"),
  ].filter((i) => i >= 0);

  const start = startCandidates.length
    ? Math.min(...startCandidates)
    : Math.max(0, plain.length - maxLen);

  let slice = plain.slice(start).trim();
  if (slice.length > maxLen) slice = slice.slice(-maxLen);
  return slice.length >= 12 ? slice : null;
}

export type TerminalErrorCapture = {
  /** Feed a raw stdout/stderr chunk (may include ANSI). */
  push: (chunk: string) => void;
  /** Cancel pending flush timers. */
  dispose: () => void;
  /** Reset the ring buffer (e.g. on retry). */
  reset: () => void;
};

export type TerminalErrorCaptureOptions = {
  /** Persist error text for the FS poller (e.g. write `.spark_error.log`). */
  writeErrorLog: (content: string) => void | Promise<void>;
  /** Remove the error log after a successful compile. */
  clearErrorLog?: () => void | Promise<void>;
  /** Debounce flush so multi-chunk errors assemble. */
  debounceMs?: number;
  /** Max ring buffer size (chars). */
  bufferMax?: number;
};

/**
 * Rolling capture of `npm run dev` output → `.spark_error.log` on compile failure.
 */
export function createTerminalErrorCapture(
  options: TerminalErrorCaptureOptions
): TerminalErrorCapture {
  const debounceMs = options.debounceMs ?? 450;
  const bufferMax = options.bufferMax ?? 24000;
  let buffer = "";
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastWritten = "";
  let disposed = false;

  const flush = () => {
    if (disposed) return;
    const plain = stripAnsi(buffer);
    if (isCompileSuccess(plain)) {
      lastWritten = "";
      void options.clearErrorLog?.();
      return;
    }
    const tail = extractCompileErrorTail(plain);
    if (!tail || tail === lastWritten) return;
    lastWritten = tail;
    void options.writeErrorLog(tail);
  };

  return {
    push(chunk: string) {
      if (disposed || !chunk) return;
      buffer = (buffer + chunk).slice(-bufferMax);
      if (timer) clearTimeout(timer);
      timer = setTimeout(flush, debounceMs);
    },
    reset() {
      buffer = "";
      lastWritten = "";
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    },
    dispose() {
      if (timer) {
        clearTimeout(timer);
        timer = null;
        // Flush once so a crashing `npm run dev` still lands in `.spark_error.log`.
        flush();
      }
      disposed = true;
    },
  };
}

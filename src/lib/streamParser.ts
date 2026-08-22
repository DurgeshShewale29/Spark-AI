export type ParseGenerateResult = {
  files: Record<string, string>;
  destroyPaths: string[];
  appliedChanges: number;
  mismatchTarget: string | null;
  assistantVisibleText: string;
  thinkingText: string;
};

function normalizeFramework(raw: string): string {
  const target = raw.toLowerCase().trim();
  if (target.includes("vue")) return "vue-vite";
  if (target.includes("react") && !target.includes("next")) return "react-vite";
  if (target.includes("next")) return "nextjs";
  if (target.includes("angular")) return "angular";
  if (target.includes("vanilla") || target.includes("html")) return "vanilla-vite";
  return target;
}

/** Parse streamed generate XML into file map / deletes / mismatch. */
export function parseGenerateStream(
  rawText: string,
  currentFiles: Record<string, string> = {}
): ParseGenerateResult {
  let thinkingText = "";
  const thinkMatch = /<<<SPARK_THINKING>>>([\s\S]*?)<<<END_SPARK_THINKING>>>/g.exec(
    rawText
  );
  if (thinkMatch?.[1]) thinkingText = thinkMatch[1].trim();

  const assistantVisibleText = stripHiddenStreamMarkers(rawText);

  const mismatchMatch = /<MISMATCH\s+requested=["']([^"']+)["']\s*\/>/i.exec(rawText);
  const mismatchTarget = mismatchMatch ? normalizeFramework(mismatchMatch[1]) : null;

  const files: Record<string, string> = { ...currentFiles };
  let appliedChanges = 0;

  // Require a closing FILE_END so truncated streams do not swallow later content
  const fileRegex =
    /<FILE_START\s+path=["']?([^"'>]+)["']?\s*>([\s\S]*?)<\/FILE_END>/gi;
  let match: RegExpExecArray | null;
  while ((match = fileRegex.exec(rawText)) !== null) {
    let path = match[1].trim();
    if (!path.startsWith("/")) path = "/" + path;
    let newContent = match[2]
      .replace(/^```[a-z]*\n?/mi, "")
      .replace(/\n?```$/i, "")
      .trim();
    newContent = newContent
      .replace(/<\/?FILE_START[^>]*>/gi, "")
      .replace(/<\/?FILE_END>/gi, "")
      .trim();
    files[path] = newContent;
    appliedChanges++;
  }

  const updateRegex =
    /<UPDATE\s+path=["']?([^"'>]+)["']?\s*>([\s\S]*?)(?:<\/UPDATE>|$)/gi;
  const replaceRegex =
    /<REPLACE\s+start=["']?(\d+)["']?\s+end=["']?(\d+)["']?\s*>([\s\S]*?)<\/REPLACE>/gi;

  let updateMatch: RegExpExecArray | null;
  while ((updateMatch = updateRegex.exec(rawText)) !== null) {
    let path = updateMatch[1].trim();
    if (!path.startsWith("/")) path = "/" + path;

    const lines = (files[path] || "").split("\n");
    const replaceBlocks: { start: number; end: number; content: string }[] = [];
    let replaceMatch: RegExpExecArray | null;
    replaceRegex.lastIndex = 0;
    while ((replaceMatch = replaceRegex.exec(updateMatch[2])) !== null) {
      replaceBlocks.push({
        start: parseInt(replaceMatch[1], 10),
        end: parseInt(replaceMatch[2], 10),
        content: replaceMatch[3]
          .replace(/^```[a-z]*\n?/mi, "")
          .replace(/\n?```$/i, "")
          .trim(),
      });
    }

    replaceBlocks
      .sort((a, b) => b.start - a.start)
      .forEach((block) => {
        const startIndex = Math.max(0, block.start - 1);
        const deleteCount = Math.max(0, block.end - block.start + 1);
        lines.splice(startIndex, deleteCount, block.content);
      });

    files[path] = lines.join("\n");
    appliedChanges++;
  }

  const destroyPaths: string[] = [];
  const deleteRegex = /<DELETE\s+path=["']?([^"'>]+)["']?\s*\/>/gi;
  let deleteMatch: RegExpExecArray | null;
  while ((deleteMatch = deleteRegex.exec(rawText)) !== null) {
    let path = deleteMatch[1].trim();
    if (!path.startsWith("/")) path = "/" + path;
    delete files[path];
    destroyPaths.push(path.replace(/^\//, ""));
    appliedChanges++;
  }

  return {
    files,
    destroyPaths,
    appliedChanges,
    mismatchTarget,
    assistantVisibleText,
    thinkingText,
  };
}

/** Hide thinking/plot/file payloads while keeping trailing chat text. */
export function stripHiddenStreamMarkers(rawText: string): string {
  let text = rawText
    .replace(/<<<SPARK_THINKING>>>[\s\S]*?<<<END_SPARK_THINKING>>>/g, "")
    .replace(/<<<SPARK_PLOT_JSON>>>[\s\S]*?<<<END_SPARK_PLOT_JSON>>>/g, "");

  // Incomplete markers still streaming — hide from open tag to end
  const incompleteCuts = [
    text.indexOf("<<<SPARK_THINKING>>>"),
    text.indexOf("<<<SPARK_PLOT_JSON>>>"),
    text.indexOf("<FILE_START"),
    text.indexOf("<MISMATCH"),
    text.indexOf("<NEW_RULE"),
    text.indexOf("<UPDATE"),
    text.indexOf("<DELETE"),
  ].filter((i) => i !== -1);
  if (incompleteCuts.length) {
    text = text.substring(0, Math.min(...incompleteCuts));
  }

  return text.replace(/\n{3,}/g, "\n\n").trim();
}

export function visibleStreamText(rawText: string): string {
  return stripHiddenStreamMarkers(rawText);
}

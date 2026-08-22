type DirentLike = {
  name: string;
  isDirectory: () => boolean;
};

/** Minimal FS surface used by Spark (compatible with WebContainer.fs). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type WcFs = any;

type FileNode = { file: { contents: string } };
type DirectoryNode = { directory: FileSystemTree };
type FileSystemTree = Record<string, FileNode | DirectoryNode>;

/** Flat path map → WebContainer nested file tree */
export function convertToFileSystemTree(files: Record<string, string>): FileSystemTree {
  const tree: FileSystemTree = {};
  for (const [path, contents] of Object.entries(files)) {
    const parts = path.replace(/^\//, "").split("/");
    let current: FileSystemTree = tree;
    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i];
      const existing = current[part];
      if (!existing || !("directory" in existing)) {
        current[part] = { directory: {} };
      }
      current = (current[part] as DirectoryNode).directory;
    }
    current[parts[parts.length - 1]] = { file: { contents } };
  }
  return tree;
}

export async function getFsSnapshot(
  vm: { fs: WcFs },
  dir = ""
): Promise<Record<string, string>> {
  const snapshot: Record<string, string> = {};
  let entries: DirentLike[];
  try {
    entries = await vm.fs.readdir(dir || "/", { withFileTypes: true });
  } catch {
    return snapshot;
  }
  for (const entry of entries) {
    if (["node_modules", ".git", ".next"].includes(entry.name)) continue;
    const fullPath = dir ? `${dir}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      Object.assign(snapshot, await getFsSnapshot(vm, fullPath));
    } else {
      try {
        snapshot[fullPath] = await vm.fs.readFile(fullPath, "utf-8");
      } catch {
        /* skip unreadable */
      }
    }
  }
  return snapshot;
}

export async function applyFsDiff(
  vm: { fs: WcFs },
  diff: { create: Record<string, string>; destroy: string[] }
) {
  for (const file of diff.destroy) {
    try {
      await vm.fs.rm(file, { recursive: true });
    } catch {
      /* ignore */
    }
  }
  for (const [file, content] of Object.entries(diff.create)) {
    const parts = file.split("/");
    parts.pop();
    if (parts.length > 0) {
      try {
        await vm.fs.mkdir(parts.join("/"), { recursive: true });
      } catch {
        /* ignore */
      }
    }
    await vm.fs.writeFile(file, content);
  }
}

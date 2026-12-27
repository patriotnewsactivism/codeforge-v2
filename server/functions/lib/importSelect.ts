/**
 * Which repo files to import, and how to read and write their text.
 *
 * GitHub sends file contents as base64 UTF-8. `atob` alone turns every
 * non-ASCII character into garbage, so decode through Buffer.
 */
export const MAX_IMPORT_FILES = 500;
export const MAX_IMPORT_FILE_BYTES = 100_000;

export const decodeBase64 = (data: string): string =>
  Buffer.from(data, "base64").toString("utf8");
export const encodeBase64 = (text: string): string =>
  Buffer.from(text, "utf8").toString("base64");

/** Folders holding tool state or build output, not the project's own source. */
const SKIP_DIRS = new Set([
  "node_modules",
  "dist",
  "dist-server",
  "build",
  "coverage",
  "vendor",
  ".git",
  ".next",
  ".cache",
  ".local",
  ".codex",
  ".kilo",
  ".claude",
  ".cursor",
  ".agents",
  ".replit-cache",
  ".repo-finisher",
  ".migration-backup",
]);
const LOCK_FILES = new Set([
  "package-lock.json",
  "yarn.lock",
  "bun.lock",
  "pnpm-lock.yaml",
]);
const EXTENSIONS =
  /\.(ts|tsx|js|jsx|mjs|cjs|css|scss|html|json|md|mdx|py|go|rs|toml|yaml|yml|sh|prisma|graphql|sql|swift|kt|rb|php|c|cpp|h|vue|svelte|astro)$/i;
const DOTFILES = new Set([".env.example", ".gitignore", ".nvmrc"]);

/** Lower is imported first: project config, then source, tests, docs. */
function priority(path: string): number {
  const parts = path.split("/");
  const name = parts.at(-1)!;
  if (/\.(md|mdx)$/i.test(name) || parts[0] === "docs") return 3;
  if (parts.length === 1) return 0;
  if (parts.some(p => p === "test" || p === "tests" || p === "__tests__"))
    return 2;
  return 1;
}

export function selectImportFiles<T extends { path: string; size?: number }>(
  files: T[],
  max = MAX_IMPORT_FILES,
): {
  selected: T[];
  toolFiles: number;
  tooLarge: string[];
  overLimit: string[];
} {
  let toolFiles = 0;
  const tooLarge: string[] = [];
  const wanted = files.filter(f => {
    const parts = f.path.split("/");
    const name = parts.at(-1)!;
    if (parts.slice(0, -1).some(p => SKIP_DIRS.has(p))) {
      toolFiles++;
      return false;
    }
    if (LOCK_FILES.has(name)) return false;
    if (!EXTENSIONS.test(name) && !DOTFILES.has(name)) return false;
    if ((f.size ?? 0) >= MAX_IMPORT_FILE_BYTES) {
      tooLarge.push(f.path);
      return false;
    }
    return true;
  });
  wanted.sort(
    (a, b) =>
      priority(a.path) - priority(b.path) || a.path.localeCompare(b.path),
  );
  return {
    selected: wanted.slice(0, max),
    toolFiles,
    tooLarge,
    overLimit: wanted.slice(max).map(f => f.path),
  };
}

/** One sentence per thing left out, or "" when nothing was. */
export function describeOmissions(r: {
  toolFiles: number;
  tooLarge: string[];
  overLimit: string[];
}): string {
  const some = (paths: string[]) =>
    paths.slice(0, 5).join(", ") + (paths.length > 5 ? ", …" : "");
  const notes: string[] = [];
  if (r.overLimit.length)
    notes.push(
      `${r.overLimit.length} files left out by the ${MAX_IMPORT_FILES}-file limit (${some(r.overLimit)}).`,
    );
  if (r.tooLarge.length)
    notes.push(
      `${r.tooLarge.length} files over 100 KB left out (${some(r.tooLarge)}).`,
    );
  if (r.toolFiles)
    notes.push(`${r.toolFiles} files in tool or build folders skipped.`);
  return notes.join(" ");
}

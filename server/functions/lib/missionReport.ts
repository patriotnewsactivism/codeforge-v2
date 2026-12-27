/**
 * Builds the chat summary for an agent mission from what was actually saved.
 * The agent's own reply is not proof: it can name files it never changed.
 */
/** How the engine starts the result of an agent that never finished. */
export const UNFINISHED_MARK = "⛔";
export const DID_NOT_FINISH = "⚠️ **Mission did not finish.**";

export interface MissionToolCall {
  tool: string;
  args: string;
  status: string;
  result?: string;
}

const CODE_EXT =
  /\.(m?[jt]sx?|cjs|html?|s?css|less|json|md|py|go|rs|java|rb|php|sql|sh|ya?ml|toml|vue|svelte|txt)$/i;

const baseName = (p: string): string => p.split("/").pop() ?? p;
const clean = (p: string): string => p.replace(/^\.?\//, "");

function writtenFiles(toolCalls: MissionToolCall[]) {
  const created = new Set<string>();
  const modified = new Set<string>();
  const deleted = new Set<string>();
  for (const call of toolCalls) {
    if (call.status !== "done") continue;
    let path = "";
    try {
      path = String(JSON.parse(call.args).path ?? "");
    } catch {
      continue;
    }
    if (!path) continue;
    if (call.tool === "create_file") created.add(path);
    if (call.tool === "edit_file" || call.tool === "replace_in_file") {
      modified.add(path);
    }
    // A refused or no-op delete still finishes as "done".
    if (call.tool === "delete_file" && call.result?.startsWith("Deleted ")) {
      deleted.add(path);
    }
  }
  return { created, modified, deleted };
}

/** File names the reply mentions that this run did not write. */
function unchangedMentions(
  reply: string,
  changed: string[],
  projectPaths: string[],
): string[] {
  const touched = new Set(changed.flatMap(p => [clean(p), baseName(p)]));
  const existing = new Set(projectPaths.flatMap(p => [clean(p), baseName(p)]));
  const found = new Set<string>();
  for (const match of reply.matchAll(
    /(`?)([\w./-]*[\w-]\.[A-Za-z0-9]{1,8})\b/g,
  )) {
    const [, tick, raw] = match;
    const name = clean(raw!);
    if (touched.has(name)) continue;
    // Plain words such as "Node.js" only count when such a file exists.
    if (existing.has(name) || (tick && CODE_EXT.test(name))) found.add(name);
  }
  return [...found];
}

export function buildMissionSummary(input: {
  result: string;
  toolCalls: MissionToolCall[];
  projectPaths: string[];
}): string {
  const { created, modified, deleted } = writtenFiles(input.toolCalls);
  const changed = [...created, ...modified, ...deleted];
  const missed = unchangedMentions(input.result, changed, input.projectPaths);
  const unread = input.toolCalls.filter(
    c => c.tool === "unreadable_reply",
  ).length;
  const list = (files: Iterable<string>) =>
    [...files].map(f => `\`${f}\``).join(", ");

  let headline = "✅ **Mission complete!**";
  if (input.result.startsWith(UNFINISHED_MARK)) {
    headline = DID_NOT_FINISH;
  } else if (changed.length === 0) {
    headline = "⚠️ **Mission finished, but no files were changed.**";
  } else if (missed.length > 0 || unread > 0) {
    headline = "⚠️ **Mission finished. Check the result before relying on it.**";
  }

  let summary = `${headline}\n\n${input.result}`;
  if (created.size > 0) summary += `\n\n**Files created:** ${list(created)}`;
  if (modified.size > 0) summary += `\n\n**Files modified:** ${list(modified)}`;
  if (deleted.size > 0) summary += `\n\n**Files deleted:** ${list(deleted)}`;
  if (unread > 0) {
    summary += `\n\n**Warning:** ${unread === 1 ? "1 reply" : `${unread} replies`} could not be read, so anything in ${unread === 1 ? "it" : "them"} was not applied.`;
  }
  if (missed.length > 0) {
    summary += `\n\n**Warning:** this run did not change ${list(missed)}, although the reply above mentions ${missed.length === 1 ? "it" : "them"}.`;
  }
  return summary;
}

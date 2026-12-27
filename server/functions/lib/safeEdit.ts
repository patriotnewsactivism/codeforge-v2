/**
 * Agents send whole files, and models often send back only the part they
 * changed. Saving that destroys the rest, so refuse it.
 */
const EXPORT =
  /^export\s+(?:declare\s+)?(?:default\s+)?(?:async\s+)?(?:function\*?|const|let|var|class|type|interface|enum)\s+([A-Za-z_$][\w$]*)/gm;

const exportsOf = (text: string) =>
  new Set([...text.matchAll(EXPORT)].map(m => m[1]!));

/** Why this overwrite must not be saved, or null when it looks complete. */
export function destructiveEdit(before: string, after: string): string | null {
  const kept = exportsOf(after);
  const lost = [...exportsOf(before)].filter(name => !kept.has(name));
  const was = before.split("\n").length;
  const now = after.split("\n").length;
  const gutted = was >= 40 && now < was / 2;
  if (!lost.length && !gutted) return null;
  const why = [
    gutted ? `it shrinks the file from ${was} lines to ${now}` : "",
    lost.length
      ? `it removes these exports: ${lost.slice(0, 8).join(", ")}`
      : "",
  ]
    .filter(Boolean)
    .join(" and ");
  return `Edit refused: ${why}. Send the COMPLETE file with only your change applied.`;
}

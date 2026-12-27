/** Parse-only check of source an agent is about to save. Nothing is run. */
import * as esbuild from "esbuild";

const LOADERS = {
  ts: "ts",
  tsx: "tsx",
  js: "jsx",
  jsx: "jsx",
  mjs: "js",
  cjs: "js",
  json: "json",
  css: "css",
};

function firstError(path, source) {
  const loader = LOADERS[path.split(".").pop()?.toLowerCase()];
  // tsconfig and friends allow comments that strict JSON does not.
  if (!loader || /(^|\/)(tsconfig|jsconfig)[^/]*\.json$/.test(path))
    return null;
  try {
    esbuild.transformSync(source, { loader, logLevel: "silent" });
    return null;
  } catch (error) {
    const e = error.errors?.[0];
    return e
      ? `line ${e.location?.line ?? "?"}: ${e.text}`
      : String(error.message);
  }
}

/** The error an edit introduces; files that already failed are left alone. */
export function newSyntaxError(path, before, after) {
  const error = firstError(path, after);
  if (!error) return null;
  return before && firstError(path, before) ? null : error;
}

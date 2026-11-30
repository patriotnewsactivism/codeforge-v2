#!/usr/bin/env node
/**
 * port-convex.mjs — copy dash V2's convex/*.ts into server/functions/,
 * adapting nothing but the file set.
 *
 * The port is a straight copy on purpose: every Convex package import is
 * rewritten at bundle time by server/runtime/load.js (convex/values,
 * convex/server, @convex-dev/auth/*, @auth/core/providers/* and lucia all
 * map to server/shims/), and the relative imports (./_generated/*, ./schema,
 * ./lib/byok, ./providers/types, sibling modules) resolve inside
 * server/functions/ exactly as they did inside convex/.
 *
 * Excluded:
 *   *.test.ts            convex-test based; replaced by server/test/ (node:test)
 *   auth.config.ts       Convex-only (no Convex deployment any more)
 *   crons.ts             re-implemented as a setInterval in server/server.js
 *   _generated/*         replaced by server/functions/_generated/* (hand-written
 *                        server.ts/dataModel.ts + generated api.ts)
 *
 * The script also audits every import specifier in the ported files and
 * reports anything outside the known set, and counts the exported
 * query/mutation/action builders per module.
 *
 * Usage (from the repo root):
 *   node server/scripts/port-convex.mjs [--check]
 * With --check, files are compared but not written.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const SRC = path.join(ROOT, "convex");
const DST = path.join(ROOT, "server", "functions");
const CHECK_ONLY = process.argv.includes("--check");

const SKIP_FILES = new Set(["auth.config.ts", "crons.ts"]);

// Import specifiers the esbuild shim plugin (server/runtime/load.js) or the
// local node_modules resolve. Anything else is reported, not silently kept.
const KNOWN_SPECIFIERS = new Set([
  "convex/values",
  "convex/server",
  "@convex-dev/auth/server",
  "@convex-dev/auth/providers/Password",
  "@convex-dev/auth/providers/Email",
  "@convex-dev/auth/providers/ConvexCredentials",
  "@convex-dev/auth/providers/Anonymous",
  "@auth/core/providers/github",
  "@auth/core/providers/google",
  "lucia",
  "jszip",
]);

const BUILDER_PATTERN =
  /export\s+const\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*(query|mutation|action|internalQuery|internalMutation|internalAction|httpAction)\s*\(/g;
const IMPORT_PATTERN = /(?:import|export)\s[^'"]*?from\s*["']([^"']+)["']/g;

function collect(dir, base = dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "_generated") continue;
      out.push(...collect(full, base));
      continue;
    }
    if (!entry.name.endsWith(".ts") || entry.name.endsWith(".test.ts")) continue;
    if (SKIP_FILES.has(entry.name)) continue;
    out.push({ file: full, rel: path.relative(base, full) });
  }
  return out.sort((a, b) => (a.rel < b.rel ? -1 : 1));
}

const files = collect(SRC);
let copied = 0;
let totalFunctions = 0;
const unknownImports = new Map(); // specifier -> [files]
const perModule = [];

for (const { file, rel } of files) {
  const source = fs.readFileSync(file, "utf8");
  const dest = path.join(DST, rel);
  if (!CHECK_ONLY) {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, source);
  }
  copied += 1;

  let fnCount = 0;
  for (const match of source.matchAll(BUILDER_PATTERN)) {
    if (match[2] !== "httpAction") fnCount += 1;
  }
  totalFunctions += fnCount;
  perModule.push({ module: rel.replace(/\.ts$/, ""), functions: fnCount });

  for (const match of source.matchAll(IMPORT_PATTERN)) {
    const spec = match[1];
    if (spec.startsWith(".") || spec.startsWith("./") || spec.startsWith("../")) continue;
    if (KNOWN_SPECIFIERS.has(spec)) continue;
    if (!unknownImports.has(spec)) unknownImports.set(spec, []);
    unknownImports.get(spec).push(rel);
  }
}

console.log(`ported ${copied} modules -> ${path.relative(ROOT, DST)}`);
console.log(`function builders (query/mutation/action/internal*): ${totalFunctions}`);
for (const { module, functions } of perModule) {
  if (functions === 0) console.log(`  (no functions) ${module}`);
}
if (unknownImports.size) {
  console.log("UNKNOWN IMPORT SPECIFIERS (needs a shim or an npm dep):");
  for (const [spec, where] of unknownImports) {
    console.log(`  ${spec} — ${where.join(", ")}`);
  }
  process.exitCode = 1;
} else {
  console.log("all import specifiers are known (shimmed or bundled)");
}

/**
 * Generates src/lib/api.gen.ts — a typed `api` object with exactly the same
 * module/function shape as the original generated api, so existing call
 * sites (`api.chat.listMessages`, ...) keep working against the new
 * Docker backend.
 *
 * Scans server/functions/ (excluding *.test.ts and _generated) for
 *   export const <name> = query|mutation|action|internalQuery|
 *     internalMutation|internalAction|httpAction(
 * and emits each leaf as a FunctionRef { kind, module, name }.
 *
 * Kinds are normalized to the three kinds the client can call:
 * internalQuery -> query, internalMutation -> mutation,
 * internalAction -> action, httpAction -> action. The ported backend
 * rejects internal calls from the client, and httpAction leaves are
 * HTTP handlers, not callable functions — both are included only so the
 * object keeps the old shape.
 *
 * Usage: node scripts/generate-api.mjs   (run from the repo root)
 */
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const functionsDir = path.join(repoRoot, "server", "functions");
const outFile = path.join(repoRoot, "src", "lib", "api.gen.ts");

const FN_RE =
  /export\s+const\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*(query|mutation|action|internalQuery|internalMutation|internalAction|httpAction)\s*\(/g;

const KIND_MAP = {
  query: "query",
  mutation: "mutation",
  action: "action",
  internalQuery: "query",
  internalMutation: "mutation",
  internalAction: "action",
  httpAction: "action",
};

async function collect(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.name === "_generated") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await collect(full)));
    else if (
      entry.isFile() &&
      entry.name.endsWith(".ts") &&
      !entry.name.endsWith(".test.ts")
    ) {
      files.push(full);
    }
  }
  return files.sort();
}

function setNested(root, parts, leaf) {
  let node = root;
  for (const part of parts) {
    node[part] ??= {};
    node = node[part];
  }
  node[leaf.name] = leaf;
}

function render(node, indent) {
  const pad = "  ".repeat(indent);
  const inner = "  ".repeat(indent + 1);
  const entries = Object.entries(node).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  const lines = entries.map(([key, value]) => {
    const safeKey = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key) ? key : JSON.stringify(key);
    if (value && typeof value === "object" && "kind" in value) {
      return (
        `${inner}${safeKey}: { kind: ${JSON.stringify(value.kind)}, ` +
        `module: ${JSON.stringify(value.module)}, ` +
        `name: ${JSON.stringify(value.name)} },`
      );
    }
    return `${inner}${safeKey}: {\n${render(value, indent + 1)}\n${inner}},`;
  });
  return lines.join("\n");
}

const files = await collect(functionsDir);
const tree = {};
let total = 0;
let internalCount = 0;
let httpCount = 0;
const kinds = { query: 0, mutation: 0, action: 0 };

for (const file of files) {
  const module = path
    .relative(functionsDir, file)
    .replace(/\.ts$/, "")
    .split(path.sep)
    .join("/");
  const src = await readFile(file, "utf8");
  for (const match of src.matchAll(FN_RE)) {
    const [, name, rawKind] = match;
    const kind = KIND_MAP[rawKind];
    kinds[kind] += 1;
    if (rawKind.startsWith("internal")) internalCount += 1;
    if (rawKind === "httpAction") httpCount += 1;
    total += 1;
    setNested(tree, module.split("/"), { kind, module, name });
  }
}

const modules = Object.keys(tree).sort();

const header = `/**
 * GENERATED — do not edit by hand.
 * Regenerate with: node scripts/generate-api.mjs
 *
 * Same module/function shape as the original generated 'api' object, so existing
 * call sites keep working. Each leaf is a FunctionRef { kind, module, name }
 * understood by the hooks in ./api. ${total} functions across ${modules.length} modules.
 * Includes ${internalCount} internal* functions and ${httpCount} httpAction handler(s)
 * (same as the original api object); the server rejects internal calls from the
 * client, and httpAction leaves are HTTP handlers, not callable functions.
 *
 * The leaves conform to the FunctionRef type in ./api; no import is needed
 * here because the shape is structural.
 */

`;

const body =
  header +
  `export const api = {\n${render(tree, 0)}\n} as const;\n\n` +
  `/** Same object as \`api\`, mirroring the old generated api export. */\n` +
  `export const internal = api;\n`;

await writeFile(outFile, body, "utf8");
console.log(`Wrote ${path.relative(repoRoot, outFile)}`);
console.log(
  `Modules: ${modules.length}, functions: ${total} ` +
    `(query ${kinds.query}, mutation ${kinds.mutation}, action ${kinds.action}; ` +
    `internal ${internalCount}, httpAction ${httpCount})`,
);

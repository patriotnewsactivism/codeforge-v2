/**
 * Access control for the public HTTP boundary (/api/query|mutation|action).
 *
 * Only client requests pass through here. Server-side ctx.run* calls and the
 * /http and /preview routes do not, so internal functions still work there.
 */
import { lookupFunction } from "./context.js";

/** Functions a signed-out visitor may call. Everything else needs a session. */
const ANONYMOUS = new Set([
  "auth.enabledOAuthProviders",
  "auth.currentUser",
  "users.currentUser",
  "limits.getMyLimits",
  "projects.list",
  "previews.getShareByToken",
  "previews.incrementViewCount",
]);

const ID_PATTERN = /^[A-Za-z]+:[0-9a-z]+$/;

export class AccessError extends Error {}

function collectIds(value, found = [], depth = 0) {
  if (depth > 6) throw new AccessError("Arguments nested too deeply");
  if (typeof value === "string") {
    if (ID_PATTERN.test(value)) found.push(value);
  } else if (value && typeof value === "object") {
    for (const item of Object.values(value)) collectIds(item, found, depth + 1);
  }
  return found;
}

function canUseProject(store, project, userId, write) {
  if (project.ownerId === userId) return true;
  return Object.values(store.data.tables.collaborators ?? {}).some(
    c =>
      c.projectId === project._id &&
      c.userId === userId &&
      !(write && c.role === "viewer"),
  );
}

/** True when userId may touch this record. Records with no owner are shared. */
function canUse(store, id, userId, write, depth = 0) {
  const table = id.split(":")[0];
  if (table === "users") return id === userId;
  const doc = store.get(id);
  if (!doc) return true; // unknown ids fall through to the function's own handling
  if (table === "projects") return canUseProject(store, doc, userId, write);
  if (doc.projectId) {
    const project = store.get(doc.projectId);
    return project ? canUseProject(store, project, userId, write) : false;
  }
  const owner = doc.userId ?? doc.ownerId;
  if (owner) return owner === userId;
  // Child records (steps, edges, hops...) inherit from whatever they point at.
  if (depth >= 3) return false;
  return Object.entries(doc)
    .filter(
      ([key, v]) =>
        key !== "_id" && typeof v === "string" && ID_PATTERN.test(v),
    )
    .every(([, v]) => canUse(store, v, userId, write, depth + 1));
}

export function authorize({ store, registry, ref, args, identity }) {
  const fn = lookupFunction(registry, ref);
  if (fn.__internal) throw new AccessError(`Function "${ref}" not found`);
  if (!identity) {
    if (ANONYMOUS.has(ref)) return;
    throw new AccessError("Not authenticated");
  }
  const write = fn.__kind !== "query";
  for (const id of collectIds(args)) {
    if (!canUse(store, id, identity.subject, write))
      throw new AccessError("Not found");
  }
}

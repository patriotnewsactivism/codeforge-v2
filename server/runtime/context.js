/**
 * Local execution context: the `ctx` object handed to every backend function.
 *
 * Same contract as the original CodeForge backend's runtime/context.js.
 * Module paths may contain "/" (e.g. "lib/byok"); function refs are
 * "module.function", so the module is everything before the FIRST ".".
 */
const MAX_DEPTH = 12;

export function lookupFunction(registry, ref) {
  const moduleName =
    typeof ref === "string" ? ref.split(".")[0] : ref?.__module;
  const functionName =
    typeof ref === "string" ? ref.split(".").slice(1).join(".") : ref?.__name;
  const moduleExports = registry[moduleName];
  const fn = moduleExports?.[functionName];
  if (!fn || typeof fn.handler !== "function") {
    throw new Error(`Function "${moduleName}.${functionName}" not found`);
  }
  return fn;
}

export function createContext({ store, registry, identity, depth = 0 }) {
  const run = (ref, args, nextIdentity = identity) => {
    if (depth >= MAX_DEPTH) throw new Error("Function call nesting too deep");
    return invokeFunction({
      store,
      registry,
      ref,
      args,
      identity: nextIdentity,
      depth: depth + 1,
    });
  };

  const ctx = {
    __identity: identity,
    db: {
      get: async (idOrTable, maybeId) => {
        const id = maybeId === undefined ? idOrTable : maybeId;
        return store.get(id);
      },
      insert: async (table, document) => store.insert(table, document),
      patch: async (id, patch) => store.patch(id, patch),
      replace: async (id, document) => store.replace(id, document),
      delete: async id => store.delete(id),
      query: table => store.query(table),
      // Convex normalizeId returns null for ids that cannot decode; the
      // local store already returns null from get() for unknown ids, so
      // passing the id through preserves the call sites' null checks.
      normalizeId: (_table, id) =>
        typeof id === "string" && id.includes(":") ? id : null,
    },
    auth: {
      getUserIdentity: async () => identity,
    },
    storage: {
      getUrl: async () => null,
      get: async () => null,
      store: async () => {
        throw new Error("File storage is not available in the local runtime");
      },
      delete: async () => {},
    },
    scheduler: {
      runAfter: (delayMs, ref, args) => {
        const timer = setTimeout(
          () => {
            run(ref, args).catch(error =>
              console.error(
                `[scheduler] ${ref?.__module}.${ref?.__name} failed:`,
                error.message,
              ),
            );
          },
          Math.max(0, delayMs || 0),
        );
        timer.unref?.();
        return timer;
      },
      runAt: (timestamp, ref, args) =>
        ctx.scheduler.runAfter(timestamp - Date.now(), ref, args),
      cancel: id => clearTimeout(id),
    },
    runQuery: (ref, args) => run(ref, args),
    runMutation: (ref, args) => run(ref, args),
    runAction: (ref, args) => run(ref, args),
  };

  return ctx;
}

export async function invokeFunction({
  store,
  registry,
  ref,
  args,
  identity,
  depth = 0,
}) {
  const fn = lookupFunction(registry, ref);
  const ctx = createContext({ store, registry, identity, depth });
  const result = await fn.handler(ctx, args ?? {});
  return result === undefined ? null : result;
}

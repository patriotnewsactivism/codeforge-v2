/**
 * Local stand-in for the `convex/server` function builders.
 *
 * Each builder simply tags the definition with its kind so the local runtime
 * can invoke it. Argument/return validators are ignored.
 *
 * Same contract as the original CodeForge backend's shims/server.js, plus
 * cronJobs (used by convex/crons.ts; the live cron is re-implemented as a
 * setInterval in server.js), anyApi and componentsGeneric (used by the
 * generated api module).
 */
const builder =
  (kind, internal = false) =>
  (definition = {}) => ({
    __kind: kind,
    __internal: internal,
    __isFunction: true,
    args: definition.args ?? {},
    returns: definition.returns,
    handler: definition.handler,
  });

export const query = builder("query");
export const mutation = builder("mutation");
export const action = builder("action");
export const internalQuery = builder("query", true);
export const internalMutation = builder("mutation", true);
export const internalAction = builder("action", true);

export const httpAction = handler => ({
  __kind: "http",
  __isFunction: true,
  handler,
});

export function defineSchema(schema) {
  return schema;
}

export function defineTable(fields) {
  const table = {
    __fields: fields,
    index() {
      return table;
    },
    searchIndex() {
      return table;
    },
    vectorIndex() {
      return table;
    },
  };
  return table;
}

export function httpRouter() {
  const routes = [];
  const router = {
    __httpRoutes: routes,
    route(definition) {
      routes.push(definition);
      return router;
    },
  };
  return router;
}

export class HttpRouter {}

export function paginationOptsValidator() {
  return { __validator: "pagination" };
}

export function cronJobs() {
  // The local server runs the live cron as a setInterval (see server.js);
  // this stub only keeps convex/crons.ts importable.
  const jobs = {
    interval() {
      return jobs;
    },
    daily() {
      return jobs;
    },
    weekly() {
      return jobs;
    },
    monthly() {
      return jobs;
    },
    cron() {
      return jobs;
    },
  };
  return jobs;
}

const UNSAFE = new Set([
  "then",
  "toJSON",
  "inspect",
  "constructor",
  "prototype",
  "nodeType",
]);

function namespaceRefs() {
  return new Proxy(
    {},
    {
      get(_target, moduleName) {
        if (typeof moduleName === "symbol" || UNSAFE.has(moduleName))
          return undefined;
        return new Proxy(
          {},
          {
            get(_t2, name) {
              if (typeof name === "symbol" || UNSAFE.has(name))
                return undefined;
              return { __module: String(moduleName), __name: String(name) };
            },
          },
        );
      },
    },
  );
}

export const anyApi = namespaceRefs();

export function componentsGeneric() {
  return {};
}

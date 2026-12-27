/**
 * Loads the app's backend modules (server/functions, recursive) with esbuild,
 * rewriting the former Convex package imports to the local shims.
 *
 * Adapted from the original CodeForge backend's runtime/load.js. Differences:
 * entries are collected recursively (so lib/byok.ts and providers/types.ts
 * load too), the registry is keyed by the module path relative to the
 * functions dir (e.g. "chat", "lib/byok"), _generated/ is excluded, and
 * @auth/core/providers/* is mapped to the auth-providers shim.
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import * as esbuild from "esbuild";

const HERE = path.dirname(new URL(import.meta.url).pathname);
const SHIM_DIR = path.join(HERE, "..", "shims");

const SHIM_FILES = {
  "convex/values": "values.js",
  "convex/server": "server.js",
  "@convex-dev/auth/server": "auth-server.js",
  "@convex-dev/auth/providers/Password": "auth-providers.js",
  "@convex-dev/auth/providers/Email": "auth-providers.js",
  "@convex-dev/auth/providers/ConvexCredentials": "auth-providers.js",
  "@convex-dev/auth/providers/Anonymous": "auth-providers.js",
  "@auth/core/providers/github": "auth-providers.js",
  "@auth/core/providers/google": "auth-providers.js",
  lucia: "lucia.js",
};

function shimPlugin() {
  return {
    name: "local-shims",
    setup(build) {
      build.onResolve({ filter: /^convex\/(values|server)$/ }, args => ({
        path: path.join(SHIM_DIR, SHIM_FILES[args.path]),
      }));
      build.onResolve(
        { filter: /^@convex-dev\/auth\/(server|providers\/.+)$/ },
        args => {
          const file = SHIM_FILES[args.path];
          if (!file) return null;
          return { path: path.join(SHIM_DIR, file) };
        },
      );
      build.onResolve({ filter: /^@auth\/core\/providers\/.+$/ }, args => {
        const file = SHIM_FILES[args.path];
        if (!file) return null;
        return { path: path.join(SHIM_DIR, file) };
      });
      build.onResolve({ filter: /^lucia$/ }, () => ({
        path: path.join(SHIM_DIR, SHIM_FILES.lucia),
      }));
    },
  };
}

function collectEntries(dir, base = dir) {
  const entries = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      // _generated/ holds the api/server/dataModel helpers, imported
      // relatively by the function modules; it is not a function module.
      if (entry.name === "_generated") continue;
      entries.push(...collectEntries(full, base));
      continue;
    }
    if (!entry.name.endsWith(".ts") || entry.name.endsWith(".d.ts")) continue;
    entries.push({
      file: full,
      module: path.relative(base, full).replace(/\.ts$/, ""),
    });
  }
  return entries;
}

export async function buildRegistry({ functionsDir, outDir }) {
  const entries = collectEntries(functionsDir);

  fs.mkdirSync(outDir, { recursive: true });

  await esbuild.build({
    entryPoints: entries.map(entry => entry.file),
    outdir: outDir,
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node20",
    logLevel: "silent",
    external: ["lucia"],
    plugins: [shimPlugin()],
  });

  const registry = {};
  for (const entry of entries) {
    const outFile = path.join(outDir, `${entry.module}.js`);
    const mod = await import(`${pathToFileURL(outFile).href}?v=${Date.now()}`);
    registry[entry.module] = mod;
  }

  // Routes declare their handler as an httpAction() result (an object with
  // a .handler function); plain async functions are accepted too. Unwrap
  // here so the server can call route.handler(ctx, req) directly.
  const rawRoutes = registry.http?.default?.__httpRoutes ?? [];
  const httpRoutes = rawRoutes.map(route => ({
    ...route,
    handler:
      typeof route.handler === "function"
        ? route.handler
        : route.handler?.handler,
  }));
  return { registry, httpRoutes };
}

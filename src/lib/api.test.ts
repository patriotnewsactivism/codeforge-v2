import { describe, expect, it } from "vitest";
import { api } from "./api.gen";

/**
 * Smoke test for the Docker backend client: the generated `api` object must
 * contain the known backend modules, with the query/mutation/action leaves
 * the client calls. Guards against a broken `node scripts/generate-api.mjs`
 * regeneration after the backend moved to server/functions/.
 */
describe("generated api object", () => {
  it("contains the core backend modules", () => {
    for (const mod of ["auth", "chat", "projects", "tasks", "apiKeys"]) {
      expect(api, `missing module ${mod}`).toHaveProperty(mod);
    }
  });

  it("exposes known functions with kind/module/name leaves", () => {
    expect(api.auth.currentUser).toEqual({
      kind: "query",
      module: "auth",
      name: "currentUser",
    });
    expect(api.chat.listMessages).toMatchObject({
      kind: "query",
      module: "chat",
    });
    expect(api.projects.create).toMatchObject({
      kind: "mutation",
      module: "projects",
    });
  });

  it("covers the full backend surface", () => {
    const modules = Object.keys(api);
    expect(modules.length).toBeGreaterThan(50);
  });
});

describe("refused project loads", () => {
  it("returns null for a project the account cannot open, so the page can say so", async () => {
    const realFetch = globalThis.fetch;
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ error: "Not found" }), { status: 403 });
    try {
      const { backend } = await import("./api");
      const ref = (module: string, name: string) => ({ module, name }) as never;
      expect(await backend.query(ref("projects", "get"), {})).toBeNull();
      expect(
        await backend.query(ref("files", "listByProject"), {}),
      ).toBeUndefined();
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

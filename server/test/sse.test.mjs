import test from "node:test";
import assert from "node:assert/strict";
import { startServer, api, signUp } from "./helpers.mjs";

async function readChangeEvents(baseUrl, { onFirst }) {
  const res = await fetch(`${baseUrl}/api/events`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /text\/event-stream/);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const versions = [];
  const pump = (async () => {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buffer.indexOf("\n\n")) !== -1) {
        const chunk = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        const match = chunk.match(/^event: change\ndata: (.*)$/m);
        if (match) {
          versions.push(JSON.parse(match[1]).version);
          if (versions.length === 1 && onFirst) onFirst();
        }
      }
    }
  })();
  return {
    versions,
    close: () => reader.cancel(),
    done: pump,
  };
}

test("SSE: initial change event, then a change event after a mutation", async () => {
  const { baseUrl, stop } = await startServer();
  try {
    const { token } = await signUp(baseUrl, "sse-test@example.com");
    let resolveFirst;
    const firstSeen = new Promise((resolve) => {
      resolveFirst = resolve;
    });
    const stream = await readChangeEvents(baseUrl, { onFirst: resolveFirst });
    try {
      await firstSeen;
      // The first event is the stream's initial version. A debounced
      // broadcast queued before the stream connected may repeat that same
      // version in the same chunk, so only the first entry is asserted.
      assert.ok(stream.versions.length >= 1);
      const before = stream.versions[0];
      assert.equal(typeof before, "number");

      const created = await api(baseUrl, "POST", "/api/mutation", {
        token,
        body: { path: "projects.create", args: { name: "sse-project" } },
      });
      assert.equal(created.status, 200);

      // The broadcast is debounced ~40ms; wait up to 5s for a version
      // greater than the initial one. (A broadcast already queued when
      // the stream connected may repeat the initial version first.)
      const deadline = Date.now() + 5000;
      while (!stream.versions.some((v) => v > before) && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      assert.ok(
        stream.versions.some((v) => v > before),
        `expected a change event past version ${before}, got ${JSON.stringify(stream.versions)}`,
      );
    } finally {
      await stream.close();
    }
  } finally {
    await stop();
  }
});

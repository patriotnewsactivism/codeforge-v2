// Preloaded with --import: AI provider calls are answered locally.
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) =>
  String(url).includes("/chat/completions")
    ? new Response(JSON.stringify({ choices: [{ message: { content: "test('ok', () => {})" } }], usage: {} }),
        { status: 200, headers: { "Content-Type": "application/json" } })
    : realFetch(url, init);

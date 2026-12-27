// Preloaded with --import: the model replies from FAKE_AI_REPLIES, in order.
const replies = JSON.parse(process.env.FAKE_AI_REPLIES);
let next = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (!String(url).includes("/chat/completions")) return realFetch(url, init);
  const content = replies[Math.min(next++, replies.length - 1)];
  return new Response(JSON.stringify({ choices: [{ message: { content } }], usage: {} }),
    { headers: { "Content-Type": "application/json" } });
};

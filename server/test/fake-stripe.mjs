// Preloaded with --import: records what would have been sent to Stripe.
import fs from "node:fs";
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (!String(url).startsWith("https://api.stripe.com/")) return realFetch(url, init);
  fs.writeFileSync(process.env.STRIPE_LOG, init.body);
  return new Response(JSON.stringify({ url: "https://checkout.stripe.com/c/test", id: "cs_test_1" }));
};

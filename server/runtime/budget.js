/**
 * Daily caps on sign-ups and on AI provider calls.
 *
 * The request's signed-in user travels with async work (including scheduled
 * functions), so ai.ts only has to ask `globalThis.codeforgeAiGate()`.
 * Counters live in the data file and reset at midnight UTC.
 */
import { AsyncLocalStorage } from "node:async_hooks";

/** Founder access is by email, so these may only be claimed by a verified sign-in. */
export const RESERVED_EMAILS = new Set(["patriotnewsactivism@gmail.com"]);

const PAID_DAILY_CALLS = {
  pro: 600,
  power: 1500,
  lifetime: 1500,
  founder: Infinity,
};
const LAPSED = new Set([
  "canceled",
  "cancelled",
  "past_due",
  "unpaid",
  "incomplete",
  "incomplete_expired",
]);

export class BudgetError extends Error {
  name = "BudgetError";
}

export function createBudget(store, env = process.env) {
  const caller = new AsyncLocalStorage();
  const limit = (name, fallback) => {
    const value = Number(env[name]);
    return env[name] !== undefined && env[name] !== "" && value >= 0
      ? value
      : fallback;
  };

  const today = () => {
    const day = new Date().toISOString().slice(0, 10);
    if (store.data.budget?.day !== day) {
      store.data.budget = { day, signups: 0, ips: {}, freeCalls: 0, users: {} };
    }
    return store.data.budget;
  };

  return {
    runAs: (identity, fn) => caller.run(identity ?? null, fn),

    consumeSignup(ip) {
      const used = today();
      if (
        used.signups >= limit("SIGNUPS_PER_DAY", 25) ||
        (used.ips[ip] ?? 0) >= limit("SIGNUPS_PER_IP_DAY", 3)
      ) {
        throw new BudgetError(
          "Too many new accounts today. Please try again tomorrow.",
        );
      }
      used.signups += 1;
      used.ips[ip] = (used.ips[ip] ?? 0) + 1;
      store.scheduleSave();
    },

    consumeAiCall() {
      const identity = caller.getStore();
      const userId = identity?.subject;
      if (userId && RESERVED_EMAILS.has(String(identity.email).toLowerCase()))
        return;
      const sub =
        userId && store.all("subscriptions").find(s => s.userId === userId);
      const paid =
        sub && !LAPSED.has(sub.status)
          ? PAID_DAILY_CALLS[sub.planKey]
          : undefined;
      const used = today();
      const mine = used.users[userId] ?? 0;
      if (userId && mine >= (paid ?? limit("AI_CALLS_PER_USER_DAY", 100))) {
        throw new BudgetError(
          "You have reached your daily AI limit. It resets at midnight UTC.",
        );
      }
      // Free accounts and signed-out callers share one ceiling, so creating
      // more accounts does not buy more calls.
      if (!paid) {
        if (used.freeCalls >= limit("AI_CALLS_TOTAL_DAY", 500)) {
          throw new BudgetError(
            "The free daily AI limit for this server is used up. It resets at midnight UTC.",
          );
        }
        used.freeCalls += 1;
      }
      if (userId) used.users[userId] = mine + 1;
      store.scheduleSave();
    },
  };
}

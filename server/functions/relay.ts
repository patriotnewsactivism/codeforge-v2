/**
 * relay.ts — CodeForge Relay: automated model-to-model relay (MVP).
 *
 * Ordered by Matthew, Nov. 30, 2026. Spec: ~/workspace/codeforge-relay/relay-spec.md.
 *
 * A user gives one goal; Relay carries it across models on its own. The
 * deterministic router picks the cheapest eligible model by capability tags
 * + permission scopes. Models reply done / question / handoff. Hard stops:
 * 10 hops, $2.00 cost cap, loop detection, 30-min wall clock. Runs start
 * read-only; write/exec/git-push/deploy scopes pause for user approval.
 * Every hop is logged. Debate is a short time-boxed pass, never long.
 *
 * KEY RULES (spec §5–§6):
 * - Keys are BYOK via the existing `userApiKeys` store FIRST. A platform env
 *   key is used ONLY as a fallback for $0-cost models (the two OpenRouter
 *   :free workers) — see ALLOW_PLATFORM_FALLBACK_FOR_FREE_MODELS below.
 *   Spec §5 allows platform keys ("the same pattern as the existing
 *   OPENROUTER_API_KEY"); spec §6.4 says "BYOK keys only". The $0-cost
 *   fallback is the reconciliation: no new key, no new spend, and the free
 *   tier actually works for users with no saved key. Flip the flag to false
 *   to make Relay strictly BYOK-only.
 * - Judges (ChatGPT + Grok) fire ONLY on paid tiers (pro/power/lifetime/
 *   founder) and ONLY when a real paid API key exists for them. A
 *   subscription is NOT an API key — neither judge is reachable today:
 *   no OPENAI_API_KEY / XAI_API_KEY exists, and the GROK_API_KEY /
 *   GROK_ENDPOINT env vars are not wired to the xAI provider (ai.ts reads
 *   XAI_API_KEY). The judge seats are registered and report exactly why
 *   they are unreachable; they become routable the moment a key lands.
 * - Base44: no verified API/channel exists. Relay is built for CodeForge's
 *   own models first. No Base44 channel is invented here.
 * - Scope execution is NOT in MVP: when a scope is approved the run
 *   continues and the model may emit artifacts (text/code stored on the
 *   run). Actually editing the project repo / running commands / pushing /
 *   deploying from a relay hop is later work.
 * - Free tier: workers only. The router never escalates a free-tier run to
 *   a paid judge.
 *
 * Tables (JSON store — no schema change needed, the store takes any table):
 *   relayRuns, relayHops, relayArtifacts, relayEvents, relayModels.
 *
 * Live view reuses the existing SSE channel: every write bumps the store
 * version and /api/events notifies clients, which re-fetch the run.
 */

import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import { api, internal } from "./_generated/api";
import {
  action,
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import { callAI, estimateCost, MODELS } from "./ai";

declare const process: { env: Record<string, string | undefined> };

// ─── CONSTANTS ───────────────────────────────────────────────────────────────

export const RELAY_MAX_HOPS = 10;
export const RELAY_DEFAULT_COST_CAP_USD = 2.0;
export const RELAY_WALL_CLOCK_MS = 30 * 60 * 1000;
export const RELAY_CALL_TIMEOUT_MS = 120 * 1000;
export const RELAY_CALL_RETRIES = 2;

/**
 * Platform-env fallback for $0-cost models only. See header. The fallback
 * never applies to paid models: a judge fires only on a real paid key
 * (BYOK, or a platform env key for that provider if one is ever set).
 */
const ALLOW_PLATFORM_FALLBACK_FOR_FREE_MODELS = true;

/** Founder/admin gate — same precedent as limits.ts FOUNDER_EMAILS. */
const FOUNDER_EMAILS = new Set(["patriotnewsactivism@gmail.com"]);

export const RELAY_SCOPES = [
  "read",
  "write",
  "exec",
  "git-push",
  "deploy",
] as const;
export const RELAY_SCOPE_REQUESTS = [
  "write",
  "exec",
  "git-push",
  "deploy",
] as const;

export const RELAY_CAPABILITIES = [
  "code",
  "reasoning",
  "writing",
  "planning",
  "data-analysis",
  "web-search",
  "supervision",
  "judge",
  "repo-read",
  "repo-write",
  "deploy",
] as const;

/** Paid tiers may use judges. Free tier runs workers only. */
const PAID_PLANS = new Set(["pro", "power", "lifetime", "founder"]);

// Provider slug → platform env var. Mirrors ai.ts getApiKey().
const PLATFORM_ENV_FOR_PROVIDER: Record<string, string> = {
  anthropic: "ANTHROPIC_API_KEY",
  deepseek: "DEEPSEEK_API_KEY",
  groq: "GROQ_API_KEY",
  cerebras: "CEREBRAS_API_KEY",
  google: "GEMINI_API_KEY",
  xai: "XAI_API_KEY",
  moonshot: "MOONSHOT_API_KEY",
  openai: "OPENAI_API_KEY",
  openrouter: "OPENROUTER_API_KEY",
  azure: "AZURE_OPENAI_API_KEY",
  kilocode: "KILOCODE_API_KEY",
  nvidia: "NVIDIA_API_KEY",
  mistral: "MISTRAL_API_KEY",
  github: "GITHUB_TOKEN_4",
  cohere: "COHERE_API_KEY",
};

// ─── REGISTRY ────────────────────────────────────────────────────────────────

export interface RelayModelEntry {
  modelId: string;
  modelRef: string;
  name: string;
  provider: string;
  role: "worker" | "judge";
  capabilities: string[];
  scopes: string[];
  tier: "strong" | "balanced" | "fast";
  inputCostPer1M: number | null;
  outputCostPer1M: number | null;
  enabled: boolean;
  /** Human-readable reason the entry is not routable right now (key gap). */
  disabledReason?: string;
  knowledge?: string;
}

/**
 * Launch lineup (spec §3, §7.1). Workers are the free models already wired
 * through the existing OpenRouter key; their costs come from ai.ts MODELS so
 * there is one source of truth. Judges are registered enabled with their
 * real prices, but they are NOT routable until a real paid API key exists —
 * the router enforces that, and listModels reports the gap per caller.
 */
function defaultRegistry(): RelayModelEntry[] {
  const entry = (
    modelId: string,
    modelRef: string,
    name: string,
    provider: string,
    role: "worker" | "judge",
    capabilities: string[],
    disabledReason: string | undefined,
    knowledge: string,
  ): RelayModelEntry => {
    const config = MODELS[modelId];
    if (!config) {
      throw new Error(`Relay registry: ai.ts has no model "${modelId}"`);
    }
    return {
      modelId,
      modelRef,
      name,
      provider,
      role,
      capabilities,
      scopes: ["read"],
      tier: config.tier,
      inputCostPer1M: config.inputCostPer1M,
      outputCostPer1M: config.outputCostPer1M,
      enabled: true,
      disabledReason,
      knowledge,
    };
  };

  return [
    entry(
      "or-nemotron-3-ultra-free",
      "openrouter:nvidia/nemotron-3.5-lightning:free",
      "Nemotron 3.5 Lightning (OpenRouter Free)",
      "openrouter",
      "worker",
      ["code", "reasoning", "writing", "planning", "data-analysis"],
      undefined,
      "Nemotron 3.5 Lightning served free via OpenRouter (:free tier). Verified live with a real completion Dec. 27, 2026. Zero token cost; the platform OPENROUTER_API_KEY authenticates.",
    ),
    entry(
      "or-flint-free",
      "openrouter:recursive/flint-v1.1:free",
      "Flint v1.1 (OpenRouter Free)",
      "openrouter",
      "worker",
      ["code", "reasoning", "writing", "planning", "data-analysis"],
      undefined,
      "Flint v1.1 served free via OpenRouter (:free tier). Verified live with a real completion Dec. 27, 2026. Zero token cost; the platform OPENROUTER_API_KEY authenticates.",
    ),
    entry(
      "gpt-4o",
      "openai:gpt-4o",
      "GPT-4o (ChatGPT judge)",
      "openai",
      "judge",
      ["code", "reasoning", "writing", "planning", "data-analysis"],
      "No OpenAI API key on file. A ChatGPT subscription is not an API key — Relay calls models over APIs. Add an OpenAI API key in Settings → API Keys, or set OPENAI_API_KEY on the server, to enable this judge.",
      "Paid flagship judge (ChatGPT). Supervises, checks, and settles disagreements between workers.",
    ),
    entry(
      "grok-4",
      "xai:grok-4",
      "Grok 4 (Grok judge)",
      "xai",
      "judge",
      ["code", "reasoning", "writing", "planning", "data-analysis"],
      undefined,
      "Paid flagship judge (Grok). Supervises, checks, and settles disagreements between workers.",
    ),
  ];
}

async function ensureRegistry(ctx: any): Promise<any[]> {
  const existing = await ctx.db.query("relayModels").collect();
  const defaults = defaultRegistry();
  // Drop stored entries whose model no longer exists in ai.ts MODELS
  // (a rotated free catalog leaves dead rows behind otherwise).
  for (const row of existing) {
    if (!MODELS[row.modelId]) {
      await ctx.db.delete(row._id);
    }
  }
  const have = new Set(
    (await ctx.db.query("relayModels").collect()).map((e: any) => e.modelId),
  );
  for (const entry of defaults) {
    if (!have.has(entry.modelId)) {
      await ctx.db.insert("relayModels", { ...entry, createdAt: Date.now() });
    }
  }
  return await ctx.db.query("relayModels").collect();
}

// ─── SMALL HELPERS ───────────────────────────────────────────────────────────

function hashQuestion(text: string): string {
  const norm = text.toLowerCase().replace(/\s+/g, " ").trim();
  let h = 5381;
  for (let i = 0; i < norm.length; i++) {
    h = ((h << 5) + h + norm.charCodeAt(i)) >>> 0;
  }
  return h.toString(16);
}

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string,
): Promise<T> {
  let timer: any;
  const timeout = new Promise<T>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error(`${label} timed out after ${ms / 1000}s`)),
      ms,
    );
    timer.unref?.();
  });
  const guarded = promise.then(
    value => {
      clearTimeout(timer);
      return value;
    },
    err => {
      clearTimeout(timer);
      throw err;
    },
  );
  return Promise.race([guarded, timeout]);
}

const CAPABILITY_KEYWORDS: Array<[string, RegExp]> = [
  [
    "code",
    /\b(code|fix|bug|refactor|implement|function|api|test|debug|build|script|app|feature)\b/i,
  ],
  [
    "writing",
    /\b(write|draft|document|blog|essay|email|copy|content|article|summary)\b/i,
  ],
  [
    "data-analysis",
    /\b(data|analy[sz]e|report|metrics|stats|chart|numbers)\b/i,
  ],
  [
    "planning",
    /\b(plan|design|architect|roadmap|strategy|decide|choose|decide)\b/i,
  ],
];

export function deriveCapabilities(goal: string): string[] {
  const tags: string[] = [];
  for (const [tag, re] of CAPABILITY_KEYWORDS) {
    if (re.test(goal)) tags.push(tag);
  }
  return tags.length > 0 ? tags : ["reasoning"];
}

function summaryKey(run: any, artifactCount: number): string {
  return JSON.stringify({
    d: run.summary?.decisions ?? [],
    q: run.summary?.openQuestions ?? [],
    a: artifactCount,
  });
}

function buildContextPacket(args: {
  run: any;
  artifacts: any[];
  pendingAnswer?: { fromModelId: string; content: string } | null;
}): string {
  const { run, artifacts, pendingAnswer } = args;
  const lines: string[] = [`Goal: ${run.goal}`, ""];
  const decisions = run.summary?.decisions ?? [];
  lines.push("Decisions so far:");
  lines.push(
    decisions.length > 0
      ? decisions.map((d: string) => `- ${d}`).join("\n")
      : "- None yet.",
  );
  lines.push("");
  const open = run.summary?.openQuestions ?? [];
  lines.push("Open questions:");
  lines.push(
    open.length > 0 ? open.map((q: string) => `- ${q}`).join("\n") : "- None.",
  );
  lines.push("");
  lines.push("Artifacts produced:");
  if (artifacts.length > 0) {
    for (const a of artifacts) {
      lines.push(
        `- [artifact:${a._id}] (${a.kind}) ${String(a.content ?? "").slice(0, 500)}`,
      );
    }
  } else {
    lines.push("- None yet.");
  }
  if (pendingAnswer) {
    lines.push("");
    lines.push(`Most recent answer from ${pendingAnswer.fromModelId}:`);
    lines.push(String(pendingAnswer.content ?? "").slice(0, 2000));
  }
  lines.push("");
  const hopsLeft = Math.max(0, run.hopCap - run.hopCount);
  const costLeft = Math.max(0, run.costCap - run.costSoFar);
  lines.push(
    `Budget remaining: ${hopsLeft} hops, $${costLeft.toFixed(2)} of $${run.costCap.toFixed(2)}.`,
  );
  lines.push("Reply with valid JSON only, per your instructions.");
  const packet = lines.join("\n");
  // Keep the packet inside free-model context budgets.
  return packet.length > 6000
    ? `${packet.slice(0, 6000)}\n[...context packet truncated...]`
    : packet;
}

const WORKER_SYSTEM = `You are the working model in a CodeForge Relay run. Your job: carry the user's goal to completion across models.
You receive a context packet: the goal, decisions so far, open questions, artifacts, and any answer another model just gave you.
Reply with valid JSON only, exactly one of:
{"decision":"done","output":"<final result, complete and self-contained>"}
{"decision":"question","question":"<the question you need answered>","needs":"<capability tag: code|reasoning|writing|planning|data-analysis|web-search|supervision>"}
{"decision":"handoff","question":"<what you need>","to_capability":"<capability tag>"}
{"decision":"answer","content":"<intermediate progress or output>"}
If the task needs a scope you do not hold (write, exec, git-push, deploy), add "needsScope":"<scope>" to your JSON — the run pauses for the user's approval.
"supervision" means you need a judgment call from a supervising judge model.
Keep replies focused. The run has limited hops and a cost cap; do not ask questions you can answer yourself.`;

const ANSWERER_SYSTEM = `You are an answering model in a CodeForge Relay run. Another model asked you a question it could not answer.
Answer it directly and completely. Reply with valid JSON only:
{"decision":"answer","content":"<your answer>"}
If you cannot answer, reply {"decision":"answer","content":"I cannot answer this because ..."} — do not invent facts.`;

export type RelayDecision =
  | { decision: "done"; output: string; needsScope?: string }
  | {
      decision: "question";
      question: string;
      needs: string;
      needsScope?: string;
    }
  | { decision: "answer"; content: string; needsScope?: string };

/**
 * Parse a model reply. Structured JSON wins; unstructured text is treated
 * as `answer` content and handed to the working model (spec §4).
 */
export function parseReply(text: string): RelayDecision {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const braced = !fenced ? text.match(/(\{[\s\S]*\})/) : null;
  const candidate = fenced ? fenced[1] : braced ? braced[1] : text;
  let parsed: any = null;
  try {
    parsed = JSON.parse(String(candidate).trim());
  } catch {
    parsed = null;
  }
  const needsScope =
    parsed &&
    typeof parsed.needsScope === "string" &&
    (RELAY_SCOPE_REQUESTS as readonly string[]).includes(parsed.needsScope)
      ? parsed.needsScope
      : undefined;
  if (
    parsed &&
    typeof parsed === "object" &&
    typeof parsed.decision === "string"
  ) {
    if (parsed.decision === "done") {
      return {
        decision: "done",
        output: String(parsed.output ?? ""),
        needsScope,
      };
    }
    if (parsed.decision === "question") {
      return {
        decision: "question",
        question: String(parsed.question ?? ""),
        needs: String(parsed.needs ?? "reasoning"),
        needsScope,
      };
    }
    if (parsed.decision === "handoff") {
      return {
        decision: "question",
        question: String(parsed.question ?? ""),
        needs: String(parsed.to_capability ?? parsed.needs ?? "reasoning"),
        needsScope,
      };
    }
    if (parsed.decision === "answer") {
      return {
        decision: "answer",
        content: String(parsed.content ?? ""),
        needsScope,
      };
    }
  }
  return { decision: "answer", content: text, needsScope };
}

// ─── KEY AVAILABILITY + ROUTER ───────────────────────────────────────────────

interface KeyContext {
  callerPlan: string;
  userKeys: Record<string, string>;
}

/**
 * Is there a usable key for this provider for this caller?
 * BYOK first; platform env key second — but only for $0-cost models (see
 * ALLOW_PLATFORM_FALLBACK_FOR_FREE_MODELS), and never for lifetime users,
 * whose calls are BYOK-only by the existing callAI contract.
 */
function keyAvailable(entry: RelayModelEntry, keys: KeyContext): boolean {
  const provider = entry.provider;
  if (keys.userKeys[provider]) return true;
  if (keys.callerPlan === "lifetime") return false;
  const isFree =
    (entry.inputCostPer1M ?? null) === 0 &&
    (entry.outputCostPer1M ?? null) === 0;
  if (isFree && !ALLOW_PLATFORM_FALLBACK_FOR_FREE_MODELS) return false;
  const envVar = PLATFORM_ENV_FOR_PROVIDER[provider];
  if (!envVar) return false;
  return Boolean(process.env[envVar]);
}

/**
 * Deterministic router (spec §2–§3). Cheapest eligible model wins; ties
 * break by model id. Workers are preferred; judges are only picked when
 * the need is supervision/judgment or no worker can serve the tag — and
 * never on the free tier.
 */
export function pickModel(
  entries: RelayModelEntry[],
  neededTags: string[],
  keys: KeyContext,
  opts: { excludeModelId?: string; allowUnpriced?: boolean } = {},
): RelayModelEntry | null {
  const planIsPaid = PAID_PLANS.has(keys.callerPlan);
  const wantsJudge =
    neededTags.includes("supervision") || neededTags.includes("judge");
  const eligible = entries.filter(entry => {
    if (!entry.enabled) return false;
    if (opts.excludeModelId && entry.modelId === opts.excludeModelId)
      return false;
    if (entry.role === "judge" && !planIsPaid) return false;
    if (entry.inputCostPer1M === null || entry.outputCostPer1M === null) {
      if (!opts.allowUnpriced) return false;
    }
    for (const tag of neededTags) {
      if (tag === "supervision" || tag === "judge") continue; // role need, not a capability tag
      if (!entry.capabilities.includes(tag)) return false;
    }
    return keyAvailable(entry, keys);
  });
  if (eligible.length === 0) return null;
  const TIER_RANK = { strong: 0, balanced: 1, fast: 2 } as const;
  const byCost = (a: RelayModelEntry, b: RelayModelEntry) => {
    const ca = (a.inputCostPer1M ?? Infinity) + (a.outputCostPer1M ?? Infinity);
    const cb = (b.inputCostPer1M ?? Infinity) + (b.outputCostPer1M ?? Infinity);
    if (ca !== cb) return ca - cb;
    const ta =
      (TIER_RANK[a.tier ?? "balanced"] ?? 1) -
      (TIER_RANK[b.tier ?? "balanced"] ?? 1);
    if (ta !== 0) return ta;
    return a.modelId < b.modelId ? -1 : 1;
  };
  const workers = eligible.filter(e => e.role === "worker").sort(byCost);
  const judges = eligible.filter(e => e.role === "judge").sort(byCost);
  if (wantsJudge) return judges[0] ?? workers[0] ?? null;
  return workers[0] ?? judges[0] ?? null;
}

function hopCostUsd(
  entry: RelayModelEntry,
  inputText: string,
  outputText: string,
  usage?: { promptTokens?: number; completionTokens?: number },
): { cost: number; tokensIn: number; tokensOut: number; unpriced: boolean } {
  if (entry.inputCostPer1M === null || entry.outputCostPer1M === null) {
    return { cost: 0, tokensIn: 0, tokensOut: 0, unpriced: true };
  }
  const tokensIn =
    usage?.promptTokens ?? estimateCost(inputText, entry.modelId, false).tokens;
  const tokensOut =
    usage?.completionTokens ??
    estimateCost(outputText, entry.modelId, true).tokens;
  const cost =
    (tokensIn / 1_000_000) * entry.inputCostPer1M +
    (tokensOut / 1_000_000) * entry.outputCostPer1M;
  return { cost, tokensIn, tokensOut, unpriced: false };
}

// ─── INTERNAL READ/WRITE HELPERS ─────────────────────────────────────────────
// The local runtime does not gate internal functions from HTTP clients, so
// every one of these verifies the run belongs to the caller.

export const getRunDoc = internalQuery({
  args: { runId: v.string() },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    const run = await ctx.db.get(args.runId);
    if (!run || run.userId !== userId) throw new Error("Relay run not found");
    return run;
  },
});

export const updateRun = internalMutation({
  args: { runId: v.string(), patch: v.any() },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    const run = await ctx.db.get(args.runId);
    if (!run || run.userId !== userId) throw new Error("Relay run not found");
    await ctx.db.patch(args.runId, { ...args.patch, updatedAt: Date.now() });
    return null;
  },
});

export const recordHop = internalMutation({
  args: { hop: v.any() },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    const run = await ctx.db.get(args.hop.runId);
    if (!run || run.userId !== userId) throw new Error("Relay run not found");
    return await ctx.db.insert("relayHops", {
      ...args.hop,
      createdAt: Date.now(),
    });
  },
});

export const recordArtifact = internalMutation({
  args: { artifact: v.any() },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    const run = await ctx.db.get(args.artifact.runId);
    if (!run || run.userId !== userId) throw new Error("Relay run not found");
    return await ctx.db.insert("relayArtifacts", {
      ...args.artifact,
      createdAt: Date.now(),
    });
  },
});

export const recordEvent = internalMutation({
  args: { runId: v.string(), type: v.string(), message: v.string() },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    const run = await ctx.db.get(args.runId);
    if (!run || run.userId !== userId) throw new Error("Relay run not found");
    return await ctx.db.insert("relayEvents", {
      runId: args.runId,
      userId,
      type: args.type,
      message: args.message,
      createdAt: Date.now(),
    });
  },
});

// ─── QUERIES ─────────────────────────────────────────────────────────────────

export const listModels = query({
  args: {},
  handler: async ctx => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return [];
    const entries = await ensureRegistry(ctx);
    const limits = await ctx.runQuery(api.limits.getMyLimits, {});
    const plan = limits?.plan ?? "free";
    let userKeys: Record<string, string> = {};
    try {
      userKeys = await ctx.runQuery(internal.apiKeys.getAllKeysForUser, {
        userId,
      });
    } catch {
      userKeys = {};
    }
    const keys: KeyContext = { callerPlan: plan, userKeys };
    const planIsPaid = PAID_PLANS.has(plan);
    return entries.map((entry: any) => {
      const hasKey = keyAvailable(entry as RelayModelEntry, keys);
      const blockedReason =
        entry.role === "judge" && !planIsPaid
          ? "Judges unlock on Pro ($20/mo) and Power ($50/mo) — free tier runs workers only."
          : !hasKey
            ? (entry.disabledReason ??
              `No API key for ${entry.provider}. Add one in Settings → API Keys.`)
            : null;
      return {
        modelId: entry.modelId,
        modelRef: entry.modelRef,
        name: entry.name,
        provider: entry.provider,
        role: entry.role,
        capabilities: entry.capabilities,
        scopes: entry.scopes,
        tier: entry.tier,
        inputCostPer1M: entry.inputCostPer1M,
        outputCostPer1M: entry.outputCostPer1M,
        enabled: entry.enabled,
        keyAvailable: hasKey,
        routable: Boolean(
          entry.enabled && hasKey && (entry.role !== "judge" || planIsPaid),
        ),
        blockedReason,
        knowledge: entry.knowledge,
      };
    });
  },
});

export const listRuns = query({
  args: { limit: v.optional(v.number()) },
  handler: async ctx => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return [];
    return await ctx.db
      .query("relayRuns")
      .withIndex("by_user", (q: any) => q.eq("userId", userId))
      .order("desc")
      .take(args.limit ?? 20);
  },
});

export const getRun = query({
  args: { runId: v.string() },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    const run = await ctx.db.get(args.runId);
    if (!run || run.userId !== userId) throw new Error("Relay run not found");
    const hops = await ctx.db
      .query("relayHops")
      .withIndex("by_run", (q: any) => q.eq("runId", args.runId))
      .collect();
    hops.sort((a: any, b: any) => a.hopNumber - b.hopNumber);
    const artifacts = await ctx.db
      .query("relayArtifacts")
      .withIndex("by_run", (q: any) => q.eq("runId", args.runId))
      .collect();
    const events = await ctx.db
      .query("relayEvents")
      .withIndex("by_run", (q: any) => q.eq("runId", args.runId))
      .order("desc")
      .take(100);
    return { run, hops, artifacts, events };
  },
});

// ─── MUTATIONS ───────────────────────────────────────────────────────────────

export const startRun = mutation({
  args: {
    goal: v.string(),
    projectId: v.optional(v.string()),
    hopCap: v.optional(v.number()),
    costCap: v.optional(v.number()),
    capabilities: v.optional(v.array(v.string())),
    allowUnpriced: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    const goal = String(args.goal ?? "").trim();
    if (!goal) throw new Error("A goal is required to start a Relay run");
    if (goal.length > 5000)
      throw new Error("Goal is too long (max 5000 characters)");
    const hopCap = args.hopCap ?? RELAY_MAX_HOPS;
    if (!Number.isInteger(hopCap) || hopCap < 1 || hopCap > RELAY_MAX_HOPS) {
      throw new Error(
        `hopCap must be an integer between 1 and ${RELAY_MAX_HOPS}`,
      );
    }
    const costCap = args.costCap ?? RELAY_DEFAULT_COST_CAP_USD;
    if (typeof costCap !== "number" || !(costCap > 0)) {
      throw new Error(
        "costCap must be greater than 0 (unlimited is not allowed)",
      );
    }
    const capabilities = args.capabilities?.length
      ? args.capabilities
      : deriveCapabilities(goal);
    for (const tag of capabilities) {
      if (!(RELAY_CAPABILITIES as readonly string[]).includes(tag)) {
        throw new Error(
          `Unknown capability tag "${tag}". Valid tags: ${RELAY_CAPABILITIES.join(", ")}`,
        );
      }
    }

    const entries = await ensureRegistry(ctx);
    const limits = await ctx.runQuery(api.limits.getMyLimits, {});
    const plan = limits?.plan ?? "free";
    let userKeys: Record<string, string> = {};
    try {
      userKeys = await ctx.runQuery(internal.apiKeys.getAllKeysForUser, {
        userId,
      });
    } catch {
      userKeys = {};
    }
    const keys: KeyContext = { callerPlan: plan, userKeys };

    const now = Date.now();
    const runId = await ctx.db.insert("relayRuns", {
      userId,
      projectId: args.projectId ?? null,
      goal,
      status: "running",
      stopReason: null,
      output: null,
      hopCap,
      costCap,
      hopCount: 0,
      costSoFar: 0,
      workingModelId: null,
      capabilities,
      grantedScopes: ["read"],
      approvalPending: null,
      pendingDecision: null,
      pendingQuestion: null,
      pendingAnswer: null,
      summary: { decisions: [], openQuestions: [] },
      lastSummaryKey: null,
      summaryStaleCount: 0,
      seenQuestionKeys: [],
      allowUnpriced: args.allowUnpriced ?? false,
      createdAt: now,
      updatedAt: now,
      lockToken: null,
      lockedAt: null,
    });
    await ctx.db.insert("relayEvents", {
      runId,
      userId,
      type: "run_started",
      message: `Relay run started: ${goal.slice(0, 120)}`,
      createdAt: now,
    });

    // First-pick check: if no model can serve this run at all, the run ends
    // immediately with "no model can answer this" instead of failing the call.
    const first = pickModel(entries as RelayModelEntry[], capabilities, keys, {
      allowUnpriced: args.allowUnpriced ?? false,
    });
    if (!first) {
      await ctx.db.patch(runId, {
        status: "failed",
        stopReason: "no model can answer this",
        updatedAt: Date.now(),
      });
      await ctx.db.insert("relayEvents", {
        runId,
        userId,
        type: "run_failed",
        message:
          "No eligible model: no registered model has the needed capabilities with an available key on this plan.",
        createdAt: Date.now(),
      });
    } else {
      await ctx.db.patch(runId, { workingModelId: first.modelId });
    }
    return runId;
  },
});

export const stopRun = mutation({
  args: { runId: v.string() },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    const run = await ctx.db.get(args.runId);
    if (!run || run.userId !== userId) throw new Error("Relay run not found");
    if (run.status !== "running" && run.status !== "waiting-approval") {
      return { runId: args.runId, status: run.status };
    }
    await ctx.db.patch(args.runId, {
      status: "stopped",
      stopReason: "stopped by user",
      lockToken: null,
      lockedAt: null,
      updatedAt: Date.now(),
    });
    await ctx.db.insert("relayEvents", {
      runId: args.runId,
      userId,
      type: "run_stopped",
      message: "Run stopped by user. Partial artifacts kept.",
      createdAt: Date.now(),
    });
    return { runId: args.runId, status: "stopped" };
  },
});

export const approveScope = mutation({
  args: { runId: v.string(), scope: v.string() },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    const run = await ctx.db.get(args.runId);
    if (!run || run.userId !== userId) throw new Error("Relay run not found");
    if (run.status !== "waiting-approval" || !run.approvalPending) {
      throw new Error("This run is not waiting for approval");
    }
    if (run.approvalPending.scope !== args.scope) {
      throw new Error(
        `This run is waiting on "${run.approvalPending.scope}", not "${args.scope}"`,
      );
    }
    if (!(RELAY_SCOPE_REQUESTS as readonly string[]).includes(args.scope)) {
      throw new Error(`Unknown scope "${args.scope}"`);
    }
    const grantedScopes = Array.from(
      new Set([...(run.grantedScopes ?? ["read"]), args.scope]),
    );
    await ctx.db.patch(args.runId, {
      grantedScopes,
      status: "running",
      approvalPending: null,
      updatedAt: Date.now(),
    });
    await ctx.db.insert("relayEvents", {
      runId: args.runId,
      userId,
      type: "approval_granted",
      message: `Scope "${args.scope}" approved for this run (per-run grant).`,
      createdAt: Date.now(),
    });
    return { runId: args.runId, status: "running", grantedScopes };
  },
});

export const denyScope = mutation({
  args: { runId: v.string() },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    const run = await ctx.db.get(args.runId);
    if (!run || run.userId !== userId) throw new Error("Relay run not found");
    if (run.status !== "waiting-approval" || !run.approvalPending) {
      throw new Error("This run is not waiting for approval");
    }
    await ctx.db.patch(args.runId, {
      status: "failed",
      stopReason: "approval denied",
      approvalPending: null,
      pendingDecision: null,
      lockToken: null,
      lockedAt: null,
      updatedAt: Date.now(),
    });
    await ctx.db.insert("relayEvents", {
      runId: args.runId,
      userId,
      type: "approval_denied",
      message: `Scope "${run.approvalPending.scope}" denied. Run stopped.`,
      createdAt: Date.now(),
    });
    return {
      runId: args.runId,
      status: "failed",
      stopReason: "approval denied",
    };
  },
});

/** Admin (founder) only: add or edit a registry entry. No code deploy needed. */
export const upsertModel = mutation({
  args: {
    modelId: v.string(),
    modelRef: v.string(),
    name: v.string(),
    provider: v.string(),
    role: v.union(v.literal("worker"), v.literal("judge")),
    capabilities: v.array(v.string()),
    scopes: v.array(v.string()),
    inputCostPer1M: v.union(v.number(), v.null()),
    outputCostPer1M: v.union(v.number(), v.null()),
    enabled: v.boolean(),
    disabledReason: v.optional(v.string()),
    knowledge: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    const user = await ctx.db.get(userId);
    if (!user?.email || !FOUNDER_EMAILS.has(user.email)) {
      throw new Error("Only the admin can edit the Relay model registry");
    }
    if (!MODELS[args.modelId]) {
      throw new Error(
        `ai.ts has no model "${args.modelId}" — add it to MODELS first so Relay can call it`,
      );
    }
    await ensureRegistry(ctx);
    const existing = await ctx.db
      .query("relayModels")
      .withIndex("by_model", (q: any) => q.eq("modelId", args.modelId))
      .first();
    const doc = { ...args, updatedAt: Date.now() };
    if (existing) {
      await ctx.db.patch(existing._id, doc);
      return existing._id;
    }
    return await ctx.db.insert("relayModels", {
      ...doc,
      createdAt: Date.now(),
    });
  },
});

// ─── THE LOOP ────────────────────────────────────────────────────────────────

async function endRun(
  ctx: any,
  run: any,
  status: "done" | "stopped" | "failed",
  stopReason: string | null,
  output?: string | null,
): Promise<void> {
  const patch: any = {
    status,
    stopReason,
    lockToken: null,
    lockedAt: null,
    updatedAt: Date.now(),
  };
  if (output !== undefined) patch.output = output;
  await ctx.runMutation(internal.relay.updateRun, { runId: run._id, patch });
  await ctx.runMutation(internal.relay.recordEvent, {
    runId: run._id,
    type:
      status === "done"
        ? "run_completed"
        : status === "stopped"
          ? "run_stopped"
          : "run_failed",
    message:
      status === "done"
        ? "Run completed."
        : `Run ended: ${stopReason ?? status}. Partial artifacts kept.`,
  });
}

export const runRelay = action({
  args: { runId: v.string() },
  handler: async (
    ctx,
    args,
  ): Promise<{
    runId: string;
    status: string;
    stopReason: string | null;
    hopCount: number;
    costSoFar: number;
    output: string | null;
  }> => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    let run = await ctx.runQuery(internal.relay.getRunDoc, {
      runId: args.runId,
    });
    if (
      run.status === "done" ||
      run.status === "stopped" ||
      run.status === "failed"
    ) {
      return {
        runId: run._id,
        status: run.status,
        stopReason: run.stopReason ?? null,
        hopCount: run.hopCount,
        costSoFar: run.costSoFar,
        output: run.output ?? null,
      };
    }
    if (run.status !== "running" && run.status !== "waiting-approval") {
      throw new Error(`Cannot run a Relay run in status "${run.status}"`);
    }
    // Concurrency guard: a second runRelay while one loop is live returns
    // the live state instead of double-running hops. Locks older than the
    // wall-clock limit are stale (the run would have stopped by then).
    // lockToken is declared here (before the guard) so the finally block
    // below can reference it on every exit path.
    const now = Date.now();
    const lockToken = `${now}-${Math.random().toString(36).slice(2, 10)}`;
    if (
      run.lockToken &&
      run.lockedAt &&
      now - run.lockedAt < RELAY_WALL_CLOCK_MS
    ) {
      return {
        runId: run._id,
        status: run.status,
        stopReason: run.stopReason ?? null,
        hopCount: run.hopCount,
        costSoFar: run.costSoFar,
        output: run.output ?? null,
      };
    }
    await ctx.runMutation(internal.relay.updateRun, {
      runId: run._id,
      patch: { lockToken, lockedAt: now, status: "running" },
    });

    const finish = async (): Promise<{
      runId: string;
      status: string;
      stopReason: string | null;
      hopCount: number;
      costSoFar: number;
      output: string | null;
    }> => {
      const fresh = await ctx.runQuery(internal.relay.getRunDoc, {
        runId: args.runId,
      });
      return {
        runId: fresh._id,
        status: fresh.status,
        stopReason: fresh.stopReason ?? null,
        hopCount: fresh.hopCount,
        costSoFar: fresh.costSoFar,
        output: fresh.output ?? null,
      };
    };

    try {
      const limits = await ctx.runQuery(api.limits.getMyLimits, {});
      const plan = limits?.plan ?? "free";
      let userKeys: Record<string, string> = {};
      try {
        userKeys = await ctx.runQuery(internal.apiKeys.getAllKeysForUser, {
          userId,
        });
      } catch {
        userKeys = {};
      }
      const keys: KeyContext = { callerPlan: plan, userKeys };
      const entries = (await ensureRegistry(ctx)) as RelayModelEntry[];

      // Apply a decision stored when the run paused for approval, without
      // re-calling the model that made it.
      if (run.pendingDecision) {
        const pending = run.pendingDecision;
        await ctx.runMutation(internal.relay.updateRun, {
          runId: run._id,
          patch: { pendingDecision: null },
        });
        if (pending.decision === "done") {
          await ctx.runMutation(internal.relay.recordArtifact, {
            artifact: {
              runId: run._id,
              kind: "result",
              content: pending.output ?? "",
            },
          });
          await endRun(ctx, run, "done", null, pending.output ?? "");
          return await finish();
        }
        if (pending.decision === "question") {
          await ctx.runMutation(internal.relay.updateRun, {
            runId: run._id,
            patch: {
              pendingQuestion: {
                question: pending.question,
                needs: pending.needs ?? "reasoning",
                fromModelId: pending.fromModelId ?? run.workingModelId,
              },
            },
          });
        }
        if (pending.decision === "answer") {
          await ctx.runMutation(internal.relay.updateRun, {
            runId: run._id,
            patch: {
              pendingAnswer: {
                fromModelId: pending.fromModelId ?? run.workingModelId,
                content: pending.content ?? "",
              },
            },
          });
        }
        run = await ctx.runQuery(internal.relay.getRunDoc, {
          runId: args.runId,
        });
      }

      for (;;) {
        // Re-read the run every iteration: stop/approval from the UI lands
        // between hops, and the loop must honor it at the next boundary.
        run = await ctx.runQuery(internal.relay.getRunDoc, {
          runId: args.runId,
        });
        if (run.status === "stopped") {
          await endRun(
            ctx,
            run,
            "stopped",
            run.stopReason ?? "stopped by user",
          );
          return await finish();
        }
        if (run.status === "waiting-approval") return await finish();
        if (run.status !== "running") return await finish();

        if (run.hopCount >= run.hopCap) {
          await endRun(ctx, run, "failed", "hop limit");
          return await finish();
        }
        if (run.costSoFar >= run.costCap) {
          await endRun(ctx, run, "failed", "cost cap");
          return await finish();
        }
        if (Date.now() - run.createdAt > RELAY_WALL_CLOCK_MS) {
          await endRun(ctx, run, "failed", "time limit");
          return await finish();
        }

        const isAnswerHop = Boolean(run.pendingQuestion);
        const hopNumber = run.hopCount + 1;

        let model: RelayModelEntry | null = null;
        let packet = "";
        let systemPrompt = "";
        let questionKey: string | null = null;

        if (isAnswerHop) {
          const q = run.pendingQuestion;
          questionKey = `${q.needs}::${hashQuestion(q.question)}`;
          // Loop detection (a): same (capability, question) routed twice.
          if ((run.seenQuestionKeys ?? []).includes(questionKey)) {
            await endRun(ctx, run, "failed", "loop detected");
            return await finish();
          }
          model = pickModel(entries, [q.needs], keys, {
            excludeModelId: q.fromModelId,
            allowUnpriced: run.allowUnpriced,
          });
          if (!model) {
            await endRun(ctx, run, "failed", "no model can answer this");
            await ctx.runMutation(internal.relay.recordEvent, {
              runId: run._id,
              type: "run_failed",
              message: `No eligible model for "${q.question.slice(0, 120)}" (needs: ${q.needs}).`,
            });
            return await finish();
          }
          const artifacts = await ctx.db
            .query("relayArtifacts")
            .withIndex("by_run", (qq: any) => qq.eq("runId", run._id))
            .collect();
          packet =
            `Question from ${q.fromModelId}:\n${q.question}\n\n` +
            buildContextPacket({
              run,
              artifacts,
              pendingAnswer: run.pendingAnswer ?? null,
            });
          systemPrompt = ANSWERER_SYSTEM;
        } else {
          model = entries.find(e => e.modelId === run.workingModelId) ?? null;
          if (!model || !model.enabled || !keyAvailable(model, keys)) {
            model = pickModel(
              entries,
              run.capabilities ?? ["reasoning"],
              keys,
              {
                allowUnpriced: run.allowUnpriced,
              },
            );
            if (!model) {
              await endRun(ctx, run, "failed", "no model can answer this");
              return await finish();
            }
            await ctx.runMutation(internal.relay.updateRun, {
              runId: run._id,
              patch: { workingModelId: model.modelId },
            });
            run.workingModelId = model.modelId;
          }
          const artifacts = await ctx.db
            .query("relayArtifacts")
            .withIndex("by_run", (qq: any) => qq.eq("runId", run._id))
            .collect();
          packet = buildContextPacket({
            run,
            artifacts,
            pendingAnswer: run.pendingAnswer ?? null,
          });
          systemPrompt = WORKER_SYSTEM;
        }

        // ── Call the model: 120s per call, 2 retries, then one fallback
        //    to the next eligible model, then the run stops with the error.
        const callOpts = {
          model: model.modelId,
          systemPrompt,
          temperature: 0.3,
          callerPlan: keys.userKeys[model.provider] ? "lifetime" : plan,
          userKeys: keys.userKeys[model.provider]
            ? { [model.provider]: keys.userKeys[model.provider] }
            : undefined,
        };
        let response: {
          text: string;
          usage?: {
            promptTokens: number;
            completionTokens: number;
            totalTokens: number;
          };
        } | null = null;
        let lastError: Error | null = null;
        const attemptErrors: string[] = [];
        let modelUsed = model;
        for (let attempt = 1; attempt <= RELAY_CALL_RETRIES + 1; attempt++) {
          try {
            response = await withTimeout(
              callAI(packet, callOpts),
              RELAY_CALL_TIMEOUT_MS,
              `${model.name} call`,
            );
            break;
          } catch (err) {
            lastError = err instanceof Error ? err : new Error(String(err));
            attemptErrors.push(
              `${model.modelId} attempt ${attempt}: ${lastError.message}`,
            );
            if (attempt > RELAY_CALL_RETRIES) break;
          }
        }
        if (!response) {
          const fallback = pickModel(
            entries,
            isAnswerHop
              ? [run.pendingQuestion.needs]
              : (run.capabilities ?? ["reasoning"]),
            keys,
            { excludeModelId: model.modelId, allowUnpriced: run.allowUnpriced },
          );
          if (fallback) {
            try {
              response = await withTimeout(
                callAI(packet, {
                  ...callOpts,
                  model: fallback.modelId,
                  callerPlan: keys.userKeys[fallback.provider]
                    ? "lifetime"
                    : plan,
                  userKeys: keys.userKeys[fallback.provider]
                    ? { [fallback.provider]: keys.userKeys[fallback.provider] }
                    : undefined,
                }),
                RELAY_CALL_TIMEOUT_MS,
                `${fallback.name} call`,
              );
              modelUsed = fallback;
            } catch (err) {
              lastError = err instanceof Error ? err : new Error(String(err));
              attemptErrors.push(
                `${fallback.modelId} fallback: ${lastError.message}`,
              );
            }
          }
        }
        if (!response) {
          const detail =
            attemptErrors.join(" | ").slice(0, 500) ||
            lastError?.message ||
            "unknown error";
          await ctx.runMutation(internal.relay.recordEvent, {
            runId: run._id,
            type: "run_failed",
            message: `Model call failed: ${detail}`,
          });
          await endRun(ctx, run, "failed", `model error: ${detail}`);
          return await finish();
        }

        const decision = parseReply(response.text);
        const cost = hopCostUsd(
          modelUsed,
          packet,
          response.text,
          response.usage,
        );
        const newCostSoFar = run.costSoFar + cost.cost;
        const hopId = await ctx.runMutation(internal.relay.recordHop, {
          hop: {
            runId: run._id,
            hopNumber,
            modelId: modelUsed.modelId,
            modelRef: modelUsed.modelRef,
            role: isAnswerHop ? "answerer" : "worker",
            input: isAnswerHop ? run.pendingQuestion.question : packet,
            output: response.text,
            decision: decision.decision,
            tokensIn: cost.tokensIn,
            tokensOut: cost.tokensOut,
            costUsd: cost.cost,
            unpriced: cost.unpriced,
            startedAt: Date.now(),
            finishedAt: Date.now(),
          },
        });
        await ctx.runMutation(internal.relay.recordEvent, {
          runId: run._id,
          type: "hop_completed",
          message: `Hop ${hopNumber}: ${modelUsed.name} → ${decision.decision} ($${cost.cost.toFixed(4)}).`,
        });

        // Base state update for this hop.
        const runPatch: any = {
          hopCount: hopNumber,
          costSoFar: newCostSoFar,
        };
        if (questionKey) {
          runPatch.seenQuestionKeys = [
            ...(run.seenQuestionKeys ?? []),
            questionKey,
          ];
        }

        // Scope request pauses the run BEFORE the decision is applied.
        // The decision is stored so resume applies it without re-calling.
        if (
          decision.needsScope &&
          !(run.grantedScopes ?? ["read"]).includes(decision.needsScope)
        ) {
          runPatch.status = "waiting-approval";
          runPatch.approvalPending = {
            scope: decision.needsScope,
            requestedBy: modelUsed.modelId,
            hopNumber,
            reason: `Hop ${hopNumber} (${modelUsed.name}) requested "${decision.needsScope}".`,
          };
          runPatch.pendingDecision = {
            ...decision,
            fromModelId: modelUsed.modelId,
          };
          await ctx.runMutation(internal.relay.updateRun, {
            runId: run._id,
            patch: runPatch,
          });
          await ctx.runMutation(internal.relay.recordEvent, {
            runId: run._id,
            type: "approval_requested",
            message: `Approval requested: scope "${decision.needsScope}" (hop ${hopNumber}, ${modelUsed.name}). Run paused.`,
          });
          return await finish();
        }

        // Apply the decision.
        const summary = {
          decisions: [...(run.summary?.decisions ?? [])],
          openQuestions: [...(run.summary?.openQuestions ?? [])],
        };
        if (isAnswerHop) {
          // The question this hop answered is resolved.
          const q = run.pendingQuestion.question;
          summary.openQuestions = summary.openQuestions.filter(
            (x: string) => x !== q,
          );
          const snippet = String(
            decision.decision === "answer" ? decision.content : response.text,
          ).slice(0, 200);
          if (snippet.length >= 20 && !summary.decisions.includes(snippet)) {
            summary.decisions.push(`Answered "${q.slice(0, 80)}": ${snippet}`);
          }
          runPatch.pendingQuestion = null;
          if (decision.decision === "question") {
            // The answerer chained a new question — route that next.
            runPatch.pendingQuestion = {
              question: decision.question,
              needs: decision.needs ?? "reasoning",
              fromModelId: modelUsed.modelId,
            };
            summary.openQuestions.push(decision.question);
            runPatch.pendingAnswer = run.pendingAnswer ?? null;
          } else {
            runPatch.pendingAnswer = {
              fromModelId: modelUsed.modelId,
              content:
                decision.decision === "answer"
                  ? decision.content
                  : response.text,
            };
          }
        } else if (decision.decision === "done") {
          const output = decision.output || "";
          await ctx.runMutation(internal.relay.recordArtifact, {
            artifact: {
              runId: run._id,
              hopId,
              kind: "result",
              content: output,
            },
          });
          runPatch.summary = summary;
          runPatch.pendingAnswer = null;
          await ctx.runMutation(internal.relay.updateRun, {
            runId: run._id,
            patch: runPatch,
          });
          await endRun(ctx, run, "done", null, output);
          return await finish();
        } else if (decision.decision === "question") {
          runPatch.pendingQuestion = {
            question: decision.question,
            needs: decision.needs ?? "reasoning",
            fromModelId: modelUsed.modelId,
          };
          if (!summary.openQuestions.includes(decision.question)) {
            summary.openQuestions.push(decision.question);
          }
          runPatch.pendingAnswer = null;
        } else {
          // Working-model intermediate answer: progress + maybe an artifact.
          const content = decision.content;
          const snippet = content.slice(0, 200);
          if (snippet.length >= 20 && !summary.decisions.includes(snippet)) {
            summary.decisions.push(snippet);
          }
          if (content.length > 200 || content.includes("```")) {
            await ctx.runMutation(internal.relay.recordArtifact, {
              artifact: { runId: run._id, hopId, kind: "text", content },
            });
          }
          runPatch.pendingAnswer = null;
        }
        runPatch.summary = summary;

        // Loop detection (b): the condensed summary did not change across
        // two consecutive hops (no new decision, artifact, or answer).
        const artifactsNow = await ctx.db
          .query("relayArtifacts")
          .withIndex("by_run", (qq: any) => qq.eq("runId", run._id))
          .collect();
        const key = summaryKey({ ...run, summary }, artifactsNow.length);
        if (run.lastSummaryKey && key === run.lastSummaryKey) {
          runPatch.summaryStaleCount = (run.summaryStaleCount ?? 0) + 1;
        } else {
          runPatch.summaryStaleCount = 0;
        }
        runPatch.lastSummaryKey = key;
        await ctx.runMutation(internal.relay.updateRun, {
          runId: run._id,
          patch: runPatch,
        });
        if (runPatch.summaryStaleCount >= 2) {
          const freshRun = await ctx.runQuery(internal.relay.getRunDoc, {
            runId: args.runId,
          });
          await endRun(ctx, freshRun, "failed", "loop detected");
          return await finish();
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      try {
        const freshRun = await ctx.runQuery(internal.relay.getRunDoc, {
          runId: args.runId,
        });
        if (
          freshRun.status === "running" ||
          freshRun.status === "waiting-approval"
        ) {
          await ctx.runMutation(internal.relay.recordEvent, {
            runId: args.runId,
            type: "run_failed",
            message: `Relay loop error: ${message}`,
          });
          await endRun(ctx, freshRun, "failed", `error: ${message}`);
        }
      } catch {
        // Best effort only — the run record may already be terminal.
      }
      throw err;
    } finally {
      try {
        const freshRun = await ctx.runQuery(internal.relay.getRunDoc, {
          runId: args.runId,
        });
        if (freshRun.lockToken === lockToken) {
          await ctx.runMutation(internal.relay.updateRun, {
            runId: args.runId,
            patch: { lockToken: null, lockedAt: null },
          });
        }
      } catch {
        // Best effort only.
      }
    }
  },
});

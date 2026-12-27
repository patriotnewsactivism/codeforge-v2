/**
 * CodeForge dash V2 local backend (Docker backend, Convex removed).
 *
 * Replaces the hosted Convex deployment with a small HTTP + SSE server:
 *   GET  /api/health
 *   GET  /api/events                 server-sent change notifications
 *   POST /api/query|mutation|action  { path: "module.function", args }
 *   POST /api/auth/signUp|signIn|signOut
 *   GET  /api/auth/me
 *   POST /api/auth/email/code        send a Resend OTP for email sign-in
 *   POST /api/auth/email/verify      verify the OTP, returns a session token
 *   POST /api/auth/password/forgot   send a Resend OTP for password reset
 *   POST /api/auth/password/reset    verify the OTP + set a new password
 *   GET  /api/auth/oauth/github|google[/callback]
 *                                    server-side OAuth; redirects back to the
 *                                    SPA with ?token=<session-token>
 *   POST /api/auth/test/signIn       @test.local credentials, IS_PREVIEW only
 *   ANY  /http/*                     HTTP actions from functions/http.ts
 *   ANY  /preview/*                  preview routes from functions/http.ts
 *
 * The app's own function modules (server/functions/*.ts, ported from
 * convex/) run unchanged on top of server/runtime.
 *
 * Modeled on the original CodeForge repo's backend/server.js. Env vars:
 *   API_PORT (default 4101), BACKEND_PORT (fallback)
 *   API_DATA_FILE (default server/data/db.json; in Docker /data/db.json),
 *   BACKEND_DATA_FILE (fallback)
 *   BACKEND_HOST (default 127.0.0.1; Docker sets 0.0.0.0)
 *   BACKEND_WATCH=0 disables the function watcher (Docker sets this)
 *   IS_PREVIEW=true enables test credentials + seeds the test user
 *   RESEND_API_KEY, EMAIL_FROM (OTP / password-reset email via Resend)
 *   AUTH_GITHUB_ID / AUTH_GITHUB_SECRET (GitHub OAuth, repo scope)
 *   AUTH_GOOGLE_ID / AUTH_GOOGLE_SECRET (Google OAuth)
 *   SITE_URL (SPA origin the OAuth callback redirects back to)
 *   API_PUBLIC_URL (public origin of this API, for the OAuth redirect_uri;
 *   defaults to the request's own Host header)
 *   STRIPE_WEBHOOK_SECRET, RAILWAY_ORCHESTRATOR_SECRET, INGEST_SECRET
 *   (consumed by the ported function modules, see server/README.md)
 */
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createBudget, RESERVED_EMAILS } from "./runtime/budget.js";
import { createContext, invokeFunction } from "./runtime/context.js";
import { AccessError, authorize } from "./runtime/guard.js";
import { buildRegistry } from "./runtime/load.js";
import { Store } from "./runtime/store.js";
import { newSyntaxError } from "./runtime/syntax.js";

const HERE = path.dirname(new URL(import.meta.url).pathname);
const ROOT = path.join(HERE, "..");
const FUNCTIONS_DIR = path.join(HERE, "functions");
const BUILD_DIR = path.join(HERE, ".build");
const DATA_FILE =
  process.env.API_DATA_FILE ||
  process.env.BACKEND_DATA_FILE ||
  path.join(HERE, "data", "db.json");
const PORT = Number(process.env.API_PORT || process.env.BACKEND_PORT || 4101);
const IS_PREVIEW = process.env.IS_PREVIEW === "true";

// ─── Environment ────────────────────────────────────────────────
function loadEnvFile(file) {
  try {
    const raw = fs.readFileSync(file, "utf8");
    for (const line of raw.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      let value = trimmed.slice(eq + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (!(key in process.env)) process.env[key] = value;
    }
  } catch {
    // optional
  }
}
loadEnvFile(path.join(HERE, ".env"));
loadEnvFile(path.join(ROOT, ".env.local"));
loadEnvFile(path.join(ROOT, ".env"));

// ─── State ──────────────────────────────────────────────────────
const store = new Store(DATA_FILE);
const budget = createBudget(store);
globalThis.codeforgeAiGate = () => budget.consumeAiCall();
globalThis.codeforgeSyntaxError = newSyntaxError;
let registry = {};
let httpRoutes = [];
let loadError = null;

async function reloadFunctions() {
  try {
    const built = await buildRegistry({
      functionsDir: FUNCTIONS_DIR,
      outDir: BUILD_DIR,
    });
    registry = built.registry;
    httpRoutes = built.httpRoutes;
    loadError = null;
    console.log(`[backend] loaded ${Object.keys(registry).length} modules`);
  } catch (error) {
    loadError = error.message || String(error);
    console.error("[backend] failed to load functions:\n" + loadError);
  }
}

// ─── Sessions ───────────────────────────────────────────────────
const hashPassword = (
  password,
  salt = crypto.randomBytes(16).toString("hex"),
) => ({
  salt,
  hash: crypto.scryptSync(password, salt, 64).toString("hex"),
});
const verifyPassword = (password, salt, expected) => {
  if (!salt || !expected) return false;
  const { hash } = hashPassword(password, salt);
  const a = Buffer.from(hash, "hex");
  const b = Buffer.from(expected, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

// Test credentials (convex/testAuth.ts) hash with lucia's Scrypt helper:
// fixed salt "codeforge-local", 32-byte output, stored as `scrypt:<hex>`.
const verifyTestSecret = (password, stored) => {
  const expected = String(stored || "").replace("scrypt:", "");
  const actual = crypto
    .scryptSync(String(password), "codeforge-local", 32)
    .toString("hex");
  return (
    expected.length === actual.length &&
    crypto.timingSafeEqual(
      Buffer.from(expected, "hex"),
      Buffer.from(actual, "hex"),
    )
  );
};

function identityForToken(token) {
  const session = token ? store.data.sessions[token] : null;
  if (!session) return null;
  const user = store.get(session.userId);
  if (!user) return null;
  return {
    subject: user._id,
    sessionId: token,
    email: user.email,
    name: user.name,
    tokenIdentifier: `local|${user._id}`,
    issuer: "local",
  };
}

function createSession(userId) {
  const token = crypto.randomBytes(32).toString("hex");
  store.data.sessions[token] = { userId, createdAt: Date.now() };
  store.scheduleSave();
  return token;
}

function findUserByEmail(email) {
  return store
    .all("users")
    .find(u => (u.email || "").toLowerCase() === String(email).toLowerCase());
}

// ─── HTTP helpers ───────────────────────────────────────────────
const json = (res, status, payload) => {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
  });
  res.end(body);
};

const readBody = req =>
  new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", chunk => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });

const tokenFrom = req => {
  const header = req.headers.authorization || "";
  if (header.toLowerCase().startsWith("bearer ")) return header.slice(7).trim();
  return req.headers["x-auth-token"] || null;
};

// The last X-Forwarded-For entry is the one our own proxy added.
const clientIp = req =>
  String(req.headers["x-forwarded-for"] || "")
    .split(",")
    .pop()
    .trim() ||
  req.socket.remoteAddress ||
  "unknown";

// ─── SSE ────────────────────────────────────────────────────────
const sseClients = new Set();
let broadcastTimer = null;
function broadcastChange() {
  if (broadcastTimer) return;
  broadcastTimer = setTimeout(() => {
    broadcastTimer = null;
    const payload = `event: change\ndata: ${JSON.stringify({ version: store.data.version })}\n\n`;
    for (const res of sseClients) {
      try {
        res.write(payload);
      } catch {
        sseClients.delete(res);
      }
    }
  }, 40);
}
store.onChange(broadcastChange);

// ─── Email OTP (Resend) ─────────────────────────────────────────
// The ported convex/email.ts module defines the two Email providers
// (CodeForgeEmail for sign-in OTP, CodeForgePasswordReset for resets) with
// the Resend templates. The server reuses those definitions directly:
// generateVerificationToken() makes the 6-digit code, and
// sendVerificationRequest({ identifier, token }) sends it.
const OTP_TTL_MS = 15 * 60 * 1000;

function emailProvider(kind) {
  const mod = registry.email;
  const provider =
    kind === "reset" ? mod?.CodeForgePasswordReset : mod?.CodeForgeEmail;
  if (!provider || typeof provider.sendVerificationRequest !== "function") {
    throw new Error("Email provider is not loaded");
  }
  return provider;
}

async function sendOtp(kind, email) {
  const provider = emailProvider(kind);
  const token = provider.generateVerificationToken
    ? await provider.generateVerificationToken()
    : String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  store.insert("authVerificationCodes", {
    email: email.toLowerCase(),
    code: token,
    kind,
    expiresAt: Date.now() + OTP_TTL_MS,
    createdAt: Date.now(),
  });
  await provider.sendVerificationRequest({ identifier: email, token });
}

function consumeOtp(email, code, kind) {
  const now = Date.now();
  const rows = store
    .all("authVerificationCodes")
    .filter(
      row =>
        row.email === String(email).toLowerCase() &&
        row.code === String(code) &&
        row.kind === kind,
    )
    .sort((a, b) => b._creationTime - a._creationTime);
  const row = rows[0];
  if (!row || row.expiresAt < now) return false;
  store.delete(row._id);
  return true;
}

// ─── OAuth (GitHub + Google, server-side) ────────────────────────
const oauthStates = new Map(); // state -> { provider, returnTo, createdAt }

function apiBaseFor(req) {
  if (process.env.API_PUBLIC_URL)
    return process.env.API_PUBLIC_URL.replace(/\/$/, "");
  const proto = req.headers["x-forwarded-proto"] || "http";
  const host = req.headers.host || `127.0.0.1:${PORT}`;
  return `${proto}://${host}`;
}

function oauthConfig(provider) {
  if (provider === "github") {
    return {
      clientId: process.env.AUTH_GITHUB_ID,
      clientSecret: process.env.AUTH_GITHUB_SECRET,
      authorizeUrl: "https://github.com/login/oauth/authorize",
      tokenUrl: "https://github.com/login/oauth/access_token",
      scope: "read:user user:email repo",
    };
  }
  return {
    clientId: process.env.AUTH_GOOGLE_ID,
    clientSecret: process.env.AUTH_GOOGLE_SECRET,
    authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    scope: "openid email profile",
  };
}

function handleOAuthStart(req, res, provider) {
  const config = oauthConfig(provider);
  if (!config.clientId || !config.clientSecret) {
    return json(res, 400, { error: `${provider} OAuth is not configured` });
  }
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  let returnTo =
    url.searchParams.get("redirect") || process.env.SITE_URL || "/";
  if (!returnTo.startsWith("/") && !/^https?:\/\//.test(returnTo))
    returnTo = "/";
  const state = crypto.randomBytes(16).toString("hex");
  oauthStates.set(state, { provider, returnTo, createdAt: Date.now() });
  const redirectUri = `${apiBaseFor(req)}/api/auth/oauth/${provider}/callback`;
  const authorize = new URL(config.authorizeUrl);
  authorize.searchParams.set("client_id", config.clientId);
  authorize.searchParams.set("redirect_uri", redirectUri);
  authorize.searchParams.set("response_type", "code");
  authorize.searchParams.set("scope", config.scope);
  authorize.searchParams.set("state", state);
  if (provider === "google")
    authorize.searchParams.set("access_type", "offline");
  res.writeHead(302, { Location: authorize.toString() });
  res.end();
}

async function exchangeCode(provider, code, redirectUri) {
  const config = oauthConfig(provider);
  if (provider === "github") {
    const res = await fetch(config.tokenUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        code,
        redirect_uri: redirectUri,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.access_token)
      throw new Error(data.error_description || "GitHub token exchange failed");
    return data.access_token;
  }
  const body = new URLSearchParams({
    code,
    client_id: config.clientId,
    client_secret: config.clientSecret,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
  });
  const res = await fetch(config.tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const data = await res.json();
  if (!res.ok || !data.access_token)
    throw new Error(data.error_description || "Google token exchange failed");
  return data.access_token;
}

async function fetchOAuthProfile(provider, accessToken) {
  if (provider === "github") {
    const res = await fetch("https://api.github.com/user", {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/vnd.github+json",
      },
    });
    if (!res.ok) throw new Error("GitHub profile fetch failed");
    const profile = await res.json();
    let email = profile.email || null;
    if (!email) {
      const emailsRes = await fetch("https://api.github.com/user/emails", {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: "application/vnd.github+json",
        },
      });
      if (emailsRes.ok) {
        const emails = await emailsRes.json();
        email =
          (
            emails.find(e => e.primary && e.verified) ||
            emails.find(e => e.verified)
          )?.email || null;
      }
    }
    if (!email) throw new Error("GitHub account has no visible email address");
    return {
      id: String(profile.id),
      email,
      name: profile.name || profile.login,
      image: profile.avatar_url,
      githubToken: accessToken,
    };
  }
  const res = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error("Google profile fetch failed");
  const profile = await res.json();
  if (!profile.email) throw new Error("Google account has no email address");
  return {
    id: String(profile.sub),
    email: profile.email,
    name: profile.name,
    image: profile.picture,
  };
}

async function handleOAuthCallback(req, res, provider) {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const saved = state ? oauthStates.get(state) : null;
  if (state) oauthStates.delete(state);
  const returnTo = saved?.returnTo || process.env.SITE_URL || "/";
  const fail = message => {
    const sep = returnTo.includes("?") ? "&" : "?";
    res.writeHead(302, {
      Location: `${returnTo}${sep}oauth_error=${encodeURIComponent(message)}`,
    });
    res.end();
  };
  if (
    !saved ||
    saved.provider !== provider ||
    Date.now() - saved.createdAt > 10 * 60 * 1000
  ) {
    return fail("Invalid or expired OAuth state");
  }
  if (!code) return fail("Missing OAuth code");
  try {
    const redirectUri = `${apiBaseFor(req)}/api/auth/oauth/${provider}/callback`;
    const accessToken = await exchangeCode(provider, code, redirectUri);
    const profile = await fetchOAuthProfile(provider, accessToken);
    const email = profile.email.toLowerCase();
    let user = findUserByEmail(email);
    const patch = {
      emailVerificationTime: user?.emailVerificationTime ?? Date.now(),
    };
    if (profile.name && !user?.name) patch.name = profile.name;
    if (profile.image && !user?.image) patch.image = profile.image;
    if (provider === "github") patch.githubToken = profile.githubToken;
    if (user) {
      store.patch(user._id, patch);
    } else {
      budget.consumeSignup(clientIp(req));
      const userId = store.insert("users", {
        email,
        name: profile.name,
        image: profile.image,
        ...patch,
      });
      user = store.get(userId);
    }
    const existingAccount = store
      .all("authAccounts")
      .find(
        a =>
          a.provider === `oauth-${provider}` &&
          a.providerAccountId === profile.id,
      );
    if (!existingAccount) {
      store.insert("authAccounts", {
        userId: user._id,
        provider: `oauth-${provider}`,
        providerAccountId: profile.id,
      });
    }
    const token = createSession(user._id);
    const sep = returnTo.includes("?") ? "&" : "?";
    res.writeHead(302, { Location: `${returnTo}${sep}token=${token}` });
    res.end();
  } catch (error) {
    console.error(
      `[backend] ${provider} OAuth callback failed:`,
      error.message,
    );
    return fail(error.message || "OAuth failed");
  }
}

// ─── Auth endpoints ─────────────────────────────────────────────
async function handleAuth(req, res, action) {
  const raw = await readBody(req);
  let body = {};
  try {
    body = raw ? JSON.parse(raw) : {};
  } catch {
    return json(res, 400, { error: "Invalid JSON body" });
  }

  if (action === "me") {
    const identity = identityForToken(tokenFrom(req));
    return json(res, 200, {
      user: identity ? store.get(identity.subject) : null,
    });
  }

  if (action === "signOut") {
    const token = tokenFrom(req);
    if (token) {
      delete store.data.sessions[token];
      store.scheduleSave();
    }
    return json(res, 200, { ok: true });
  }

  // Test credentials (convex/testAuth.ts): @test.local accounts, preview only.
  if (action === "test/signIn") {
    if (!IS_PREVIEW) return json(res, 404, { error: "Not found" });
    const email = String(body.email || "")
      .trim()
      .toLowerCase();
    const password = String(body.password || "");
    if (!email.endsWith("@test.local")) {
      return json(res, 400, {
        error: "Only @test.local emails allowed for test auth",
      });
    }
    const account = store
      .all("authAccounts")
      .find(a => a.provider === "test" && a.providerAccountId === email);
    if (!account || !verifyTestSecret(password, account.secret)) {
      return json(res, 400, { error: "Invalid email or password" });
    }
    const token = createSession(account.userId);
    return json(res, 200, { token, user: store.get(account.userId) });
  }

  // Email OTP (Resend) — sign-in code.
  if (action === "email/code") {
    const email = String(body.email || "")
      .trim()
      .toLowerCase();
    if (!email) return json(res, 400, { error: "Email is required" });
    try {
      await sendOtp("email", email);
      return json(res, 200, { ok: true });
    } catch (error) {
      return json(res, 400, { error: error.message || String(error) });
    }
  }

  if (action === "email/verify") {
    const email = String(body.email || "")
      .trim()
      .toLowerCase();
    const code = String(body.code || "").trim();
    if (!email || !code)
      return json(res, 400, { error: "Email and code are required" });
    if (!consumeOtp(email, code, "email")) {
      return json(res, 400, { error: "Invalid or expired code" });
    }
    let user = findUserByEmail(email);
    if (!user) {
      budget.consumeSignup(clientIp(req));
      const userId = store.insert("users", {
        email,
        name: body.name || email.split("@")[0],
        emailVerificationTime: Date.now(),
      });
      user = store.get(userId);
    } else if (!user.emailVerificationTime) {
      store.patch(user._id, { emailVerificationTime: Date.now() });
    }
    const token = createSession(user._id);
    return json(res, 200, { token, user: store.get(user._id) });
  }

  // Password reset (Resend OTP).
  if (action === "password/forgot") {
    const email = String(body.email || "")
      .trim()
      .toLowerCase();
    if (!email) return json(res, 400, { error: "Email is required" });
    const account = store
      .all("authAccounts")
      .find(a => a.provider === "password" && a.providerAccountId === email);
    try {
      // Same response whether or not the account exists (no enumeration).
      if (account) await sendOtp("reset", email);
      return json(res, 200, { ok: true });
    } catch (error) {
      return json(res, 400, { error: error.message || String(error) });
    }
  }

  if (action === "password/reset") {
    const email = String(body.email || "")
      .trim()
      .toLowerCase();
    const code = String(body.code || "").trim();
    const newPassword = String(body.newPassword || "");
    if (!email || !code)
      return json(res, 400, { error: "Email and code are required" });
    if (newPassword.length < 8) {
      return json(res, 400, {
        error: "Password must be at least 8 characters",
      });
    }
    if (!consumeOtp(email, code, "reset")) {
      return json(res, 400, { error: "Invalid or expired code" });
    }
    const account = store
      .all("authAccounts")
      .find(a => a.provider === "password" && a.providerAccountId === email);
    if (!account)
      return json(res, 400, { error: "No password account for this email" });
    const { salt, hash } = hashPassword(newPassword);
    store.patch(account._id, { salt, secret: hash });
    return json(res, 200, { ok: true });
  }

  const email = String(body.email || "")
    .trim()
    .toLowerCase();
  const password = String(body.password || "");
  if (!email) return json(res, 400, { error: "Email is required" });

  if (action === "signUp") {
    if (password.length < 8) {
      return json(res, 400, {
        error: "Password must be at least 8 characters",
      });
    }
    const existing = findUserByEmail(email);
    if (existing)
      return json(res, 400, {
        error: "An account with this email already exists",
      });
    if (RESERVED_EMAILS.has(email)) {
      return json(res, 403, {
        error: "This address can only be used with a verified sign-in",
      });
    }
    budget.consumeSignup(clientIp(req));
    const userId = store.insert("users", {
      email,
      name: body.name || email.split("@")[0],
      emailVerificationTime: Date.now(),
    });
    const { salt, hash } = hashPassword(password);
    store.insert("authAccounts", {
      userId,
      provider: "password",
      providerAccountId: email,
      salt,
      secret: hash,
    });
    const token = createSession(userId);
    return json(res, 200, { token, user: store.get(userId) });
  }

  if (action === "signIn") {
    const account = store
      .all("authAccounts")
      .find(a => a.provider === "password" && a.providerAccountId === email);
    if (!account || !verifyPassword(password, account.salt, account.secret)) {
      return json(res, 400, { error: "Invalid email or password" });
    }
    const token = createSession(account.userId);
    return json(res, 200, { token, user: store.get(account.userId) });
  }

  return json(res, 404, { error: "Unknown auth action" });
}

// ─── Function endpoints ────────────────────────────────────────
async function handleFunction(req, res, kind) {
  const raw = await readBody(req);
  let body = {};
  try {
    body = raw ? JSON.parse(raw) : {};
  } catch {
    return json(res, 400, { error: "Invalid JSON body" });
  }

  const identity = identityForToken(tokenFrom(req));
  const ref = String(body.path || "");
  if (!ref.includes("."))
    return json(res, 400, { error: `Invalid function path "${ref}"` });
  if (loadError)
    return json(res, 500, { error: `Backend failed to load: ${loadError}` });

  const started = Date.now();
  try {
    const args = body.args ?? {};
    authorize({ store, registry, ref, args, identity });
    const result = await budget.runAs(identity, () =>
      invokeFunction({ store, registry, ref, args, identity }),
    );
    if (kind !== "query") broadcastChange();
    return json(res, 200, { result });
  } catch (error) {
    const message = error?.message || String(error);
    if (kind !== "query") console.error(`[backend] ${ref} failed:`, message);
    const status = error instanceof AccessError && identity ? 403 : 400;
    return json(res, status, { error: message });
  } finally {
    if (kind === "action" && Date.now() - started > 2000) {
      console.log(`[backend] ${ref} took ${Date.now() - started}ms`);
    }
  }
}

// ─── HTTP actions (server/functions/http.ts) ────────────────────
async function handleHttpAction(req, res, pathname) {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const route = httpRoutes.find(candidate => {
    const method = candidate.method || "GET";
    if (method !== req.method) return false;
    if (candidate.path) return candidate.path === pathname;
    if (candidate.pathPrefix) return pathname.startsWith(candidate.pathPrefix);
    return false;
  });
  if (!route) return json(res, 404, { error: "Not found" });

  const identity = identityForToken(tokenFrom(req));
  const body =
    req.method === "GET" || req.method === "HEAD"
      ? undefined
      : await readBody(req);
  try {
    const request = new Request(url, {
      method: req.method,
      headers: req.headers,
      body,
    });
    const response = await budget.runAs(identity, () =>
      route.handler(createContext({ store, registry, identity }), request),
    );
    const headers = Object.fromEntries(response.headers.entries());
    res.writeHead(response.status, headers);
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    console.error(`[backend] /http ${req.method} ${pathname} failed:`, error);
    if (!res.headersSent)
      json(res, 500, { error: error?.message || String(error) });
    else res.end();
  }
}

// ─── Server ────────────────────────────────────────────────────
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const pathname = url.pathname;

  try {
    if (pathname === "/api/health")
      return json(res, 200, { ok: true, version: store.data.version });

    if (pathname === "/api/events") {
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-store",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      });
      res.write(
        `event: change\ndata: ${JSON.stringify({ version: store.data.version })}\n\n`,
      );
      sseClients.add(res);
      const heartbeat = setInterval(() => {
        try {
          res.write(": ping\n\n");
        } catch {
          clearInterval(heartbeat);
        }
      }, 25000);
      heartbeat.unref?.();
      req.on("close", () => {
        clearInterval(heartbeat);
        sseClients.delete(res);
      });
      return;
    }

    if (
      pathname === "/api/query" ||
      pathname === "/api/mutation" ||
      pathname === "/api/action"
    ) {
      return await handleFunction(req, res, pathname.split("/").pop());
    }

    if (pathname.startsWith("/api/auth/oauth/")) {
      const rest = pathname.slice("/api/auth/oauth/".length);
      const [provider, tail] = rest.split("/");
      if ((provider === "github" || provider === "google") && !tail) {
        return handleOAuthStart(req, res, provider);
      }
      if (
        (provider === "github" || provider === "google") &&
        tail === "callback"
      ) {
        return await handleOAuthCallback(req, res, provider);
      }
      return json(res, 404, { error: "Not found" });
    }

    if (pathname.startsWith("/api/auth/callback/")) {
      const provider = pathname
        .slice("/api/auth/callback/".length)
        .split("/")[0];
      if (provider === "github" || provider === "google") {
        return await handleOAuthCallback(req, res, provider);
      }
      return json(res, 404, { error: "Not found" });
    }

    if (pathname === "/api/auth/github" || pathname === "/api/auth/google") {
      return handleOAuthStart(req, res, pathname.slice("/api/auth/".length));
    }

    if (pathname.startsWith("/api/auth/")) {
      return await handleAuth(req, res, pathname.slice("/api/auth/".length));
    }

    if (pathname.startsWith("/http/")) {
      return await handleHttpAction(req, res, pathname.slice("/http".length));
    }

    if (pathname === "/preview" || pathname.startsWith("/preview/")) {
      return await handleHttpAction(req, res, pathname);
    }

    return json(res, 404, { error: "Not found" });
  } catch (error) {
    console.error("[backend] request failed:", error);
    const status = error?.name === "BudgetError" ? 429 : 500;
    if (!res.headersSent)
      json(res, status, { error: error?.message || String(error) });
    else res.end();
  }
});

await reloadFunctions();

// Preview mode: make sure the @test.local seed user exists (convex/seedTestUser).
if (IS_PREVIEW && !loadError) {
  try {
    const result = await invokeFunction({
      store,
      registry,
      ref: "seedTestUser.seedTestUser",
      args: {},
      identity: null,
    });
    console.log(`[backend] preview seed: ${result?.message ?? "ok"}`);
  } catch (error) {
    console.error("[backend] preview seed failed:", error.message);
  }
}

// Crons (convex/crons.ts): the only live cron is the task-queue scheduler,
// every 30 seconds. The AI crons stay commented out, as in convex/crons.ts.
let cronTimer = null;
if (!loadError) {
  cronTimer = setInterval(() => {
    invokeFunction({
      store,
      registry,
      ref: "taskQueue.schedulerTick",
      args: {},
      identity: null,
    }).catch(error =>
      console.error("[backend] schedulerTick failed:", error.message),
    );
  }, 30_000);
}

const PID_FILE = path.join(path.dirname(DATA_FILE), "server.pid");

server.on("error", error => {
  if (error.code === "EADDRINUSE") {
    console.error(
      `[backend] port ${PORT} is already in use — reusing the running backend`,
    );
    process.exit(0);
  }
  throw error;
});

// BACKEND_HOST lets the Docker deployment bind 0.0.0.0; local dev keeps 127.0.0.1.
const HOST = process.env.BACKEND_HOST || "127.0.0.1";
server.listen(PORT, HOST, () => {
  try {
    fs.mkdirSync(path.dirname(PID_FILE), { recursive: true });
    fs.writeFileSync(PID_FILE, String(process.pid));
  } catch {
    // pid file is only used to stop a stale process on restart
  }
  // Log the actual bound port: with API_PORT=0 the OS picks one, and the
  // configured PORT (0) would be useless to anyone reading the log.
  const boundPort = server.address()?.port ?? PORT;
  console.log(`[backend] listening on http://${HOST}:${boundPort}`);
});

// Rebuild the function registry when backend modules change (dev loop).
if (process.env.BACKEND_WATCH !== "0") {
  let timer = null;
  fs.watch(FUNCTIONS_DIR, { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      reloadFunctions();
    }, 250);
  });
}

const shutdown = () => {
  try {
    fs.unlinkSync(PID_FILE);
  } catch {
    // already gone
  }
  if (cronTimer) clearInterval(cronTimer);
  store.saveNow();
  server.close();
  process.exit(0);
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

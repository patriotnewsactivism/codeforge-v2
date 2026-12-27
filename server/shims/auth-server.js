/**
 * Local stand-in for `@convex-dev/auth/server`.
 *
 * Session handling lives in server/server.js (email + password over HTTP);
 * the function modules only need `getAuthUserId`, the schema table stubs and
 * the two account helpers used by the seed/test utilities.
 *
 * Identical in contract to the original CodeForge backend's
 * shims/auth-server.js. `authTables` is an empty stub: the JSON store creates
 * tables lazily on insert, so the auth tables (users, authSessions,
 * authAccounts, authVerificationCodes, authRefreshTokens) need no declaration.
 */
export const authTables = {};

const fn = kind => ({
  __kind: kind,
  __isFunction: true,
  handler: async () => null,
});

export function getAuthUserId(ctx) {
  return ctx?.__identity?.subject ?? null;
}

export function getAuthSessionId(ctx) {
  return ctx?.__identity?.sessionId ?? null;
}

export function convexAuth() {
  return {
    auth: {
      addHttpRoutes() {},
      getUserIdentity: async () => null,
    },
    signIn: fn("action"),
    signOut: fn("action"),
    store: fn("action"),
    isAuthenticated: fn("query"),
  };
}

export async function createAccount(ctx, { provider, account, profile }) {
  const existing = await ctx.db
    .query("users")
    .filter(q => q.eq(q.field("email"), profile?.email))
    .first();
  const userId =
    existing?._id ??
    (await ctx.db.insert("users", {
      ...profile,
      email: profile?.email,
    }));
  await ctx.db.insert("authAccounts", {
    userId,
    provider: provider ?? account?.provider ?? "password",
    providerAccountId: account?.id,
    secret: account?.secret,
  });
  return { user: await ctx.db.get(userId) };
}

export async function retrieveAccount(ctx, { account }) {
  const rows = await ctx.db
    .query("authAccounts")
    .filter(q => q.eq(q.field("providerAccountId"), account?.id))
    .collect();
  if (!rows.length) throw new Error("Account not found");
  const user = await ctx.db.get(rows[0].userId);
  if (!user) throw new Error("Account not found");
  return { user, account: rows[0] };
}

export async function modifyAccountCredentials(
  ctx,
  { provider, account, secret },
) {
  const rows = await ctx.db
    .query("authAccounts")
    .filter(q => q.eq(q.field("providerAccountId"), account?.id))
    .collect();
  if (!rows.length) throw new Error("Account not found");
  await ctx.db.patch(rows[0]._id, { secret });
  return { provider, account };
}

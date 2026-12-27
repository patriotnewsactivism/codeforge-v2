/**
 * Local stand-in for the `@convex-dev/auth/providers/*` modules and the
 * `@auth/core/providers/*` modules.
 * Provider configuration is not used by the local session handling: OAuth is
 * implemented server-side in server/server.js, and the Password/Email
 * provider configs are data only.
 *
 * Same contract as the original CodeForge backend's shims/auth-providers.js.
 */
const provider =
  id =>
  (config = {}) => ({ id, ...config });

export const Password = provider("password");
export const Email = provider("email");
export const ConvexCredentials = provider("credentials");
export const Anonymous = provider("anonymous");
export const GitHub = provider("github");
export const Google = provider("google");

export default Password;

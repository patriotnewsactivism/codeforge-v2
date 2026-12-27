/**
 * Data layer for the Docker backend (replaces Convex).
 *
 * Pattern follows the original CodeForge repo's shim
 * (`codeforge-backend/src/lib/backend/client.ts` + `react.ts` +
 * `auth-react.tsx`): plain fetch calls to POST /api/query|mutation|action,
 * a single shared EventSource to /api/events that triggers a re-fetch of
 * every mounted query on each `change` event, and a token session stored
 * in localStorage under `cf_session`.
 *
 * LOOSE TYPING IS DELIBERATE: `useQuery` returns `any` and mutations /
 * actions accept `args: any` and return `Promise<any>`. The old Convex
 * generated types are gone, and threading precise types through ~50 call
 * sites would mean rewriting component logic. The runtime contract (path
 * strings + JSON args) is what matters here; components keep working
 * unchanged and `tsc` stays green.
 *
 * Auth notes:
 * - Password sign-in / sign-up go to POST /api/auth/signIn|signUp.
 * - There is NO password-reset or email-verification endpoint on the
 *   Docker backend, so those flows throw a plain Error explaining that.
 *   Callers already catch and surface the message (SignIn, SignUp,
 *   SettingsPage). Sign-up returns a token immediately, so accounts are
 *   active at once and the old "verify-email" step never triggers.
 * - OAuth ("github" / "google") redirects the browser to
 *   GET /api/auth/oauth/<provider>. The backend callback lands on
 *   /auth/callback?token=..., which AuthProvider consumes (stores the
 *   token, strips it from the URL, routes to /dashboard).
 * - The "test" provider (preview-mode test user) is treated like the
 *   password provider: same /api/auth endpoints, same credentials.
 */

import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";

export const SESSION_TOKEN_KEY = "cf_session";

/** Base URL of the Docker backend. Empty string = same origin as the SPA. */
export const apiBaseUrl: string = (
  import.meta.env.VITE_API_URL ?? ""
).replace(/\/$/, "");

/** A reference to one backend function, as emitted in `api.gen.ts`. */
export type FunctionRef = {
  kind: "query" | "mutation" | "action";
  module: string;
  name: string;
};

function refPath(ref: FunctionRef): string {
  if (!ref || !ref.module || !ref.name) {
    throw new Error("Invalid function reference");
  }
  return `${ref.module}.${ref.name}`;
}

function stableKey(value: unknown): string {
  if (value === undefined) return "";
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

class BackendClient {
  token: string | null = null;

  private listeners = new Set<() => void>();
  private eventSource: EventSource | null = null;
  private notifyTimer: ReturnType<typeof setTimeout> | null = null;
  private changeVersion = 0;
  private authVersion = 0;
  private warned = new Set<string>();

  constructor() {
    if (typeof localStorage !== "undefined") {
      this.token = localStorage.getItem(SESSION_TOKEN_KEY);
    }
  }

  // ── subscriptions (useSyncExternalStore) ───────────────────────
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    this.connectEvents();
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = () => this.changeVersion;

  getAuthSnapshot = () => this.authVersion;

  private notify() {
    for (const listener of this.listeners) listener();
  }

  private scheduleNotify() {
    if (this.notifyTimer) return;
    this.notifyTimer = setTimeout(() => {
      this.notifyTimer = null;
      this.changeVersion += 1;
      this.notify();
    }, 50);
  }

  private connectEvents() {
    if (this.eventSource || typeof EventSource === "undefined") return;
    try {
      // Note: EventSource cannot send an Authorization header, so this
      // stream is unauthenticated. If the backend ever requires auth on
      // /api/events the stream will fail and queries simply stop
      // auto-refreshing (they still fetch on mount / arg change).
      this.eventSource = new EventSource(`${apiBaseUrl}/api/events`);
      this.eventSource.addEventListener("change", () => this.scheduleNotify());
      this.eventSource.onerror = () => {
        // EventSource reconnects on its own; fall back to polling if closed.
        if (this.eventSource?.readyState === EventSource.CLOSED) {
          this.eventSource = null;
          setTimeout(() => this.connectEvents(), 2000);
        }
      };
    } catch {
      this.eventSource = null;
    }
  }

  // ── session ────────────────────────────────────────────────────
  setToken(token: string | null) {
    this.token = token;
    if (typeof localStorage !== "undefined") {
      if (token) localStorage.setItem(SESSION_TOKEN_KEY, token);
      else localStorage.removeItem(SESSION_TOKEN_KEY);
    }
    this.authVersion += 1;
    this.changeVersion += 1;
    this.notify();
  }

  private headers(): Record<string, string> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    return headers;
  }

  private async request(
    kind: "query" | "mutation" | "action",
    ref: FunctionRef,
    args: any,
  ): Promise<any> {
    const response = await fetch(`${apiBaseUrl}/api/${kind}`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ path: refPath(ref), args: args ?? {} }),
    });
    let payload: any = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok) {
      const message =
        payload?.error || `Request failed (${response.status})`;
      throw new Error(message);
    }
    if (payload?.error) throw new Error(payload.error);
    return payload?.result ?? null;
  }

  /** Queries swallow errors and resolve `undefined` (same as the
   *  original shim): a failed query looks like "still loading" to the
   *  caller. The failure is warned about once per path+message. */
  async query(ref: FunctionRef, args?: any): Promise<any> {
    const path = refPath(ref);
    try {
      return await this.request("query", ref, args);
    } catch (error: any) {
      const key = `${path}:${error?.message}`;
      if (!this.warned.has(key)) {
        this.warned.add(key);
        console.warn(`[backend] query ${path} failed: ${error?.message}`);
      }
      // A refused project is an answer, not a load in progress.
      if (path === "projects.get" && error?.message === "Not found") return null;
      return undefined;
    }
  }

  mutation(ref: FunctionRef, args?: any): Promise<any> {
    return this.request("mutation", ref, args);
  }

  action(ref: FunctionRef, args?: any): Promise<any> {
    return this.request("action", ref, args);
  }

  // ── auth ───────────────────────────────────────────────────────
  async me(): Promise<any> {
    try {
      const response = await fetch(`${apiBaseUrl}/api/auth/me`, {
        headers: this.headers(),
      });
      if (!response.ok) {
        // A 401 means the stored token is dead: drop it so later calls
        // do not keep failing against it. Other failures (backend down)
        // leave the token alone.
        if (response.status === 401) this.setToken(null);
        return null;
      }
      const payload = await response.json().catch(() => null);
      return payload?.user ?? null;
    } catch {
      return null;
    }
  }

  async signIn(credentials: { email: string; password: string }) {
    return this.authRequest("signIn", credentials);
  }

  async signUp(credentials: {
    email: string;
    password: string;
    name?: string;
  }) {
    return this.authRequest("signUp", credentials);
  }

  async signOut() {
    try {
      await fetch(`${apiBaseUrl}/api/auth/signOut`, {
        method: "POST",
        headers: this.headers(),
      });
    } finally {
      this.setToken(null);
    }
  }

  private async authRequest(
    action: "signIn" | "signUp",
    body: Record<string, unknown>,
  ) {
    const response = await fetch(`${apiBaseUrl}/api/auth/${action}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok)
      throw new Error(payload?.error || "Authentication failed");
    if (!payload?.token)
      throw new Error("Authentication failed: no session token returned");
    this.setToken(payload.token);
    return payload;
  }
}

export const backend = new BackendClient();

/** Drop-in for the old `useConvex()` escape hatch: the raw client. */
export function useConvex() {
  return backend;
}

// ── query / mutation / action hooks ──────────────────────────────

const subscribeChange = (listener: () => void) => backend.subscribe(listener);
const getChangeSnapshot = () => backend.getSnapshot();
const getServerSnapshot = () => 0;

function useChangeVersion() {
  return useSyncExternalStore(
    subscribeChange,
    getChangeSnapshot,
    getServerSnapshot,
  );
}

/**
 * Runs the query on mount, whenever its args change, and whenever the
 * backend reports a change over SSE. Returns `undefined` while loading
 * (or when the query errors — see `BackendClient.query`). Pass `"skip"`
 * as args to not run the query at all.
 */
export function useQuery(ref: any, args?: any): any {
  const skip = args === "skip" || !ref;
  const argsKey = useMemo(
    () => (skip ? "skip" : stableKey(args)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [args, skip],
  );
  const version = useChangeVersion();
  const [value, setValue] = useState<any>(undefined);

  useEffect(() => {
    if (skip) {
      setValue(undefined);
      return;
    }
    let cancelled = false;
    const run = async () => {
      const next = await backend.query(ref, args ?? {});
      if (cancelled) return;
      setValue((previous: any) => {
        if (stableKey(previous) === stableKey(next)) return previous;
        return next;
      });
    };
    run();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref?.module, ref?.name, argsKey, skip, version]);

  return skip ? undefined : value;
}

export function useMutation(ref: any): (args?: any) => Promise<any> {
  return useCallback(
    (args?: any) => backend.mutation(ref, args),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ref?.module, ref?.name],
  );
}

export function useAction(ref: any): (args?: any) => Promise<any> {
  return useCallback(
    (args?: any) => backend.action(ref, args),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ref?.module, ref?.name],
  );
}

/**
 * Closest equivalent of Convex's `usePaginatedQuery`. The Docker backend
 * has no cursor pagination, so this runs the query once and reports the
 * whole result as the only page. No call site uses it today; it exists
 * so a future paginated call has somewhere to go.
 */
export function usePaginatedQuery(ref: any, args?: any): any {
  const results = useQuery(ref, args);
  return {
    results: Array.isArray(results) ? results : [],
    status: results === undefined ? "LoadingFirstPage" : "Exhausted",
    loadMore: () => {},
    isLoading: results === undefined,
  };
}

// ── auth ─────────────────────────────────────────────────────────

export type AuthState = {
  isLoading: boolean;
  isAuthenticated: boolean;
  user: any;
  signIn: (
    provider: string,
    params?: FormData | Record<string, unknown>,
  ) => Promise<any>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState>({
  isLoading: true,
  isAuthenticated: false,
  user: null,
  signIn: async () => {
    throw new Error("AuthProvider is not mounted");
  },
  signOut: async () => {},
});

function paramsToRecord(
  params?: FormData | Record<string, unknown>,
): Record<string, any> {
  if (typeof FormData !== "undefined" && params instanceof FormData) {
    const out: Record<string, any> = {};
    params.forEach((value, key) => {
      out[key] = value;
    });
    return out;
  }
  return (params ?? {}) as Record<string, any>;
}

/**
 * Consumes the OAuth callback: the backend redirects to
 * /auth/callback?token=... after a provider sign-in. Stores the token,
 * strips it from the URL, and routes to /dashboard. Also strips a
 * stray `token` param if one ever appears on another page.
 */
function OAuthCallbackHandler() {
  const location = useLocation();
  const navigate = useNavigate();
  const handledRef = useRef("");

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const token = params.get("token");
    if (!token) return;
    const key = `${location.pathname}?token=${token}`;
    if (handledRef.current === key) return;
    handledRef.current = key;
    backend.setToken(token);
    if (location.pathname === "/auth/callback") {
      navigate("/dashboard", { replace: true });
    } else {
      params.delete("token");
      const search = params.toString();
      navigate(
        { pathname: location.pathname, search: search ? `?${search}` : "" },
        { replace: true },
      );
    }
  }, [location, navigate]);

  return null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const authVersion = useSyncExternalStore(
    subscribeChange,
    () => backend.getAuthSnapshot(),
    getServerSnapshot,
  );
  const [state, setState] = useState<{
    isLoading: boolean;
    isAuthenticated: boolean;
    user: any;
  }>({
    isLoading: true,
    isAuthenticated: false,
    user: null,
  });

  useEffect(() => {
    let cancelled = false;
    if (!backend.token) {
      setState({ isLoading: false, isAuthenticated: false, user: null });
      return;
    }
    setState((previous) => ({ ...previous, isLoading: true }));
    backend
      .me()
      .then((user) => {
        if (cancelled) return;
        setState({ isLoading: false, isAuthenticated: Boolean(user), user });
      })
      .catch(() => {
        if (!cancelled)
          setState({ isLoading: false, isAuthenticated: false, user: null });
      });
    return () => {
      cancelled = true;
    };
  }, [authVersion]);

  const signIn = useCallback(
    async (
      provider: string,
      params?: FormData | Record<string, unknown>,
    ): Promise<any> => {
      const fields = paramsToRecord(params);

      // OAuth: hand the browser to the backend, which redirects to the
      // provider. The provider callback comes back to /auth/callback.
      if (provider === "github" || provider === "google") {
        const url = new URL(
          `${apiBaseUrl}/api/auth/oauth/${provider}`,
          window.location.origin,
        );
        if (fields.redirectTo)
          url.searchParams.set("redirectTo", String(fields.redirectTo));
        window.location.assign(url.toString());
        return { signingIn: true };
      }

      const flow = String(fields.flow || "signIn");
      const email = String(fields.email || "").trim();
      const password = String(fields.password || "");

      if (flow === "signUp") {
        await backend.signUp({
          email,
          password,
          name: String(fields.name || "") || undefined,
        });
        return { signingIn: true };
      }
      if (
        flow === "reset" ||
        flow === "reset-verification" ||
        flow === "email-verification"
      ) {
        // The Docker backend exposes no password-reset or email
        // verification endpoints, so these flows cannot run. Callers
        // catch this and show their own error copy.
        throw new Error(
          "Password reset and email verification are not supported by the Docker backend yet.",
        );
      }
      // "password", "test", and any other provider all sign in with
      // email + password against the same endpoint.
      await backend.signIn({ email, password });
      return { signingIn: true };
    },
    [],
  );

  const signOut = useCallback(async () => {
    await backend.signOut();
  }, []);

  const value = useMemo(
    () => ({ ...state, signIn, signOut }),
    [state, signIn, signOut],
  );

  return createElement(
    AuthContext.Provider,
    { value },
    children,
    createElement(OAuthCallbackHandler),
  );
}

export function useConvexAuth() {
  const auth = useContext(AuthContext);
  return { isLoading: auth.isLoading, isAuthenticated: auth.isAuthenticated };
}

export function useAuthActions() {
  const { signIn, signOut } = useContext(AuthContext);
  return { signIn, signOut };
}

/** The signed-in user object, or null. (Auth state without re-querying.) */
export function useAuthUser(): any {
  return useContext(AuthContext).user;
}

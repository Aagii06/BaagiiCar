"use client";

import { TOKEN_REFRESHED_EVENT, UNAUTHORIZED_EVENT } from "@/lib/api/client";
import { getMe, type Session, type WebUser } from "@/lib/api/auth";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

const STORAGE_KEY = "baagii_car_auth";

interface AuthValue {
  user: WebUser | null;
  token: string | null;
  /** True once the stored session has been read from this browser. */
  ready: boolean;
  signIn: (session: Session) => void;
  signOut: () => void;
  /** Replaces the cached profile after it was edited. */
  setUser: (user: WebUser) => void;
}

const AuthContext = createContext<AuthValue | null>(null);

function readStored(): Session | null {
  try {
    const parsed = JSON.parse(
      localStorage.getItem(STORAGE_KEY) ?? "null",
    ) as Partial<Session> | null;
    return typeof parsed?.token === "string" && parsed.user
      ? (parsed as Session)
      : null;
  } catch {
    return null;
  }
}

function writeStored(session: Session | null) {
  try {
    if (session) localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // storage blocked — signed in for this visit only
  }
}

/** Phone + code sign-in. The JWT is kept in this browser, re-checked against the backend on load, and renewed while
 * the visitor is active — it expires 14 days after the last action. */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);

  // Read after mount so the server render and first client render match.
  useEffect(() => {
    const stored = readStored();
    Promise.resolve().then(() => {
      setSession(stored);
      setReady(true);
    });
    if (stored)
      getMe(stored.token).then(
        (user) => {
          const next = { token: stored.token, user };
          writeStored(next);
          setSession((cur) => (cur?.token === stored.token ? next : cur));
        },
        // A 401 is handled by the UNAUTHORIZED_EVENT listener; other failures (offline) keep the cached session.
        () => {},
      );

    // Any signed-in request rejected with 401 (expired token, removed account): drop the session,
    // the visitor signs in again with their phone number and a code.
    const onUnauthorized = () => {
      writeStored(null);
      setSession(null);
    };
    const onStorage = (e: StorageEvent) =>
      e.key === STORAGE_KEY && setSession(readStored());
    // Swap in a renewed token, only for the session it was issued to (not after a sign-out).
    const onRefreshed = (e: Event) => {
      const { oldToken, token } = (
        e as CustomEvent<{ oldToken: string; token: string }>
      ).detail;
      setSession((cur) => {
        if (cur?.token !== oldToken) return cur;
        const next = { ...cur, token };
        writeStored(next);
        return next;
      });
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    window.addEventListener(TOKEN_REFRESHED_EVENT, onRefreshed);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
      window.removeEventListener(TOKEN_REFRESHED_EVENT, onRefreshed);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const signIn = useCallback((next: Session) => {
    writeStored(next);
    setSession(next);
  }, []);

  const signOut = useCallback(() => {
    writeStored(null);
    setSession(null);
  }, []);

  const setUser = useCallback((user: WebUser) => {
    setSession((cur) => {
      if (!cur) return cur;
      const next = { ...cur, user };
      writeStored(next);
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({
      user: session?.user ?? null,
      token: session?.token ?? null,
      ready,
      signIn,
      signOut,
      setUser,
    }),
    [session, ready, signIn, signOut, setUser],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}

/** Name if the user filled one in, else the phone number. */
export function displayName(user: WebUser) {
  // Овог түр ашиглахгүй: [user.firstname, user.lastname].filter(Boolean).join(" ")
  return user.firstname || user.phonenumber || "";
}

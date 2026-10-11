import { useEffect, useState } from "react";
import { initializeApp, getApps } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  inMemoryPersistence,
  setPersistence,
  signOut,
} from "firebase/auth";
import { api } from "./api";
import { useStore } from "./store";
export function GoogleSignIn({ done }: { done: () => void }) {
  const { login } = useStore();
  const [auth, setAuth] = useState<ReturnType<typeof getAuth> | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    api("/auth/google-config")
      .then(async (config) => {
        if (!config.enabled) return;
        const app =
          getApps().find((a) => a.name === "shop-google") ||
          initializeApp(config, "shop-google");
        const client = getAuth(app);
        await setPersistence(client, inMemoryPersistence);
        if (active) setAuth(client);
      })
      .catch(() => {
        if (active) setError("Google sign-in is temporarily unavailable.");
      });
    return () => {
      active = false;
    };
  }, []);
  return (
    <>
      <button
        type="button"
        className="google-signin"
        disabled={busy || !auth}
        onClick={async () => {
          if (!auth) return;
          setBusy(true);
          setError("");
          try {
            const provider = new GoogleAuthProvider();
            provider.setCustomParameters({ prompt: "select_account" });
            const result = await signInWithPopup(auth, provider);
            const response = await api("/auth/google", {
              method: "POST",
              body: JSON.stringify({ idToken: await result.user.getIdToken() }),
            });
            await login(response.token);
            sessionStorage.removeItem("kv-pending-signup");
            done();
          } catch (e) {
            const code = (e as { code?: string }).code;
            if (code !== "auth/popup-closed-by-user")
              setError(
                code === "auth/popup-blocked"
                  ? "Allow the sign-in popup and try again."
                  : code === "auth/account-exists-with-different-credential"
                    ? "Sign in using your existing email and password."
                    : code === "auth/operation-not-allowed"
                      ? "Google sign-in is being activated. Please try again shortly."
                      : (e as Error).message,
              );
          } finally {
            await signOut(auth).catch(() => {});
            setBusy(false);
          }
        }}
      >
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 48 48">
          <path
            fill="#EA4335"
            d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z"
          />
          <path
            fill="#4285F4"
            d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6C44.4 38.04 46.98 31.89 46.98 24.55Z"
          />
          <path
            fill="#FBBC05"
            d="M10.53 28.59a14.41 14.41 0 0 1 0-9.18l-7.98-6.19a23.97 23.97 0 0 0 0 21.56l7.98-6.19Z"
          />
          <path
            fill="#34A853"
            d="M24 48c6.48 0 11.93-2.13 15.91-5.8l-7.73-6c-2.15 1.45-4.92 2.3-8.18 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z"
          />
        </svg>
        {busy ? "Connecting…" : "Continue with Google"}
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="auth-divider">
        <span />
        or
        <span />
      </div>
    </>
  );
}

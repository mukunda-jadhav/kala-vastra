import ui from "./store-ui";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "./api";
import { useStore } from "./store";
import { ErrorBox } from "./components";

export function RegistrationCheck({
  pending,
  done,
  back,
}: {
  pending: { registrationToken: string; email: string };
  done: () => void;
  back: () => void;
}) {
  const { login } = useStore();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  return (
    <div className="section account-page">
      <span className="eyebrow">VERIFY YOUR EMAIL</span>
      <h1>Check your inbox.</h1>
      <p>
        We sent a verification link to <b>{pending.email}</b>. Open it, then
        return here to finish. New shop accounts are created only after
        verification.
      </p>
      {error && <ErrorBox error={error} />}
      {message && <p role="status">{message}</p>}
      <div className="form-actions">
        <button
          className="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              const result = await api("/auth/complete-registration", {
                method: "POST",
                body: JSON.stringify({
                  registrationToken: pending.registrationToken,
                }),
              });
              await login(result.token);
              done();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Checking…" : "I verified my email — continue"}
        </button>
        <button
          className="outline"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              setMessage(
                (
                  await api("/auth/resend-registration", {
                    method: "POST",
                    body: JSON.stringify({
                      registrationToken: pending.registrationToken,
                    }),
                  })
                ).message,
              );
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          Resend email
        </button>
        <button className="text-link" disabled={busy} onClick={back}>
          Back to sign in / change email
        </button>
      </div>
      <p className="muted">
        Check Spam if the email is missing. This signup session expires after
        one hour.
      </p>
    </div>
  );
}
export function EmailAction({ kind }: { kind: "forgot" | "reset" | "verify" }) {
  const { logout } = useStore();
  const [token] = useState(() => {
    return new URLSearchParams(location.hash.slice(1)).get("token") || "";
  });
  useEffect(() => {
    if (token) history.replaceState(null, "", location.pathname);
  }, [token]);
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [confirm, setConfirm] = useState(""),
    [busy, setBusy] = useState(false),
    [done, setDone] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const title =
    kind === "forgot"
      ? "Forgot your password?"
      : kind === "reset"
        ? "Choose a new password."
        : "Verify your email.";
  return (
    <div className="section account-page">
      <h1>{title}</h1>
      {done ? (
        <>
          <p role="status">{message}</p>
          <Link className="button" to="/account">
            Back to your account
          </Link>
        </>
      ) : (
        <form
          className="auth-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setError("");
            if (kind === "reset" && password !== confirm) {
              setError("Passwords do not match.");
              return;
            }
            setBusy(true);
            try {
              const result = await api(
                "/auth/" +
                  (kind === "forgot"
                    ? "forgot-password"
                    : kind === "reset"
                      ? "reset-password"
                      : "verify-email"),
                {
                  method: "POST",
                  body: JSON.stringify(
                    kind === "forgot"
                      ? { email }
                      : kind === "reset"
                        ? { token, password }
                        : { token },
                  ),
                },
              );
              if (kind === "reset") logout();
              setMessage(result.message);
              setDone(true);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {kind === "forgot" ? (
            <>
              <p>Enter your account email to request a password-reset link.</p>
              <label>
                Email address
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
            </>
          ) : kind === "reset" ? (
            <>
              <label>
                New password
                <input
                  type="password"
                  required
                  minLength={12}
                  maxLength={72}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              <label>
                Confirm password
                <input
                  type="password"
                  required
                  minLength={12}
                  maxLength={72}
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                />
              </label>
              <p>
                Use at least 12 characters. Other sessions will be signed out.
              </p>
            </>
          ) : (
            <p>
              Confirm below to verify the email address for your {ui.brand.name}{" "}
              account.
            </p>
          )}
          {error && <ErrorBox error={error} />}
          <button
            className="button"
            disabled={busy || (kind !== "forgot" && !token)}
          >
            {busy
              ? "Please wait…"
              : kind === "forgot"
                ? "Send reset link"
                : kind === "reset"
                  ? "Save new password"
                  : "Verify email"}
          </button>
          {kind !== "forgot" && !token && (
            <p className="error">
              Open the full link from your email. If you refreshed this page,
              reopen the email link.
            </p>
          )}
          <Link className="text-link" to="/account">
            Back to account
          </Link>
          {kind === "reset" && (
            <Link className="text-link" to="/account/forgot-password">
              Request a new reset link
            </Link>
          )}
        </form>
      )}
    </div>
  );
}

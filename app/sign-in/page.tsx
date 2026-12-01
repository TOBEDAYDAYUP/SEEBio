"use client";
import { useEffect, useState } from "react";
import { authClient } from "../../lib/auth";
export default function Account() {
  const [mode, setMode] = useState("Sign in"),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [status, setStatus] = useState(""),
    [busy, setBusy] = useState(false),
    [user, setUser] = useState("");
  useEffect(() => {
    if (!authClient) return;
    const { data } = authClient.auth.onAuthStateChange((evt, session) => {
      setUser(session?.user.email || "");
      if (evt === "PASSWORD_RECOVERY") setMode("Set password");
    });
    return () => data.subscription.unsubscribe();
  }, []);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!authClient) return;
    setBusy(true);
    setStatus("");
    try {
      const redirectTo = location.origin + "/sign-in";
      const auth = authClient.auth;
      const result =
        mode === "Create account"
          ? await auth.signUp({
              email,
              password,
              options: { emailRedirectTo: redirectTo },
            })
          : mode === "Reset password"
            ? await auth.resetPasswordForEmail(email, { redirectTo })
            : mode === "Set password"
              ? await auth.updateUser({ password })
              : await auth.signInWithPassword({ email, password });
      if (result.error) throw result.error;
      setStatus(
        mode === "Sign in"
          ? "Signed in."
          : mode === "Set password"
            ? "Password updated."
            : "Check your email to continue.",
      );
      if (mode === "Set password") setMode("Sign in");
      setPassword("");
    } catch (error) {
      setStatus(
        error instanceof Error ? error.message : "Account request failed.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="panel account">
      <a href="/">
        <img src="/brand/auth.svg" alt="SEEBIO" />
      </a>
      <h1>{user && mode !== "Set password" ? "Your account" : mode}</h1>
      {!authClient ? (
        <p>
          Account access is unconfigured for this demonstration. You can explore
          every research record and save a watchlist in this browser.
        </p>
      ) : user && mode !== "Set password" ? (
        <>
          <p>Signed in as {user}</p>
          <button onClick={() => setMode("Set password")}>
            Change password
          </button>
          <button
            onClick={async () => {
              const res = await authClient!.auth.signOut();
              setStatus(res.error?.message || "Signed out.");
            }}
          >
            Sign out
          </button>
        </>
      ) : (
        <>
          <form onSubmit={submit}>
            {mode !== "Set password" && (
              <label>
                Email
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
            )}
            {mode !== "Reset password" && (
              <label>
                Password
                <input
                  type="password"
                  autoComplete={
                    mode === "Sign in" ? "current-password" : "new-password"
                  }
                  required
                  value={password}
                  minLength={mode === "Sign in" ? 1 : 8}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
            )}
            <button disabled={busy} className="primary">
              {busy ? "Working…" : mode}
            </button>
          </form>
          {["Sign in", "Create account", "Reset password"]
            .filter((m) => m !== mode)
            .map((m) => (
              <button
                key={m}
                onClick={() => {
                  setMode(m);
                  setStatus("");
                }}
              >
                {m}
              </button>
            ))}
          {process.env.NEXT_PUBLIC_GOOGLE_AUTH === "true" && (
            <button
              onClick={async () => {
                const res = await authClient!.auth.signInWithOAuth({
                  provider: "google",
                  options: { redirectTo: location.origin + "/sign-in" },
                });
                if (res.error) setStatus(res.error.message);
              }}
            >
              Continue with Google
            </button>
          )}
        </>
      )}
      <p role="status">{status}</p>
      <a href="/workspace">Open research workspace</a>
    </main>
  );
}

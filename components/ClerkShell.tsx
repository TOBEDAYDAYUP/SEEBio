"use client";
import { useWorkspaceStorage } from "./WorkspaceSync";

import { WorkspaceSync, SyncStatus, BillingEnabled } from "./WorkspaceSync";
import { useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ClerkProvider,
  SignIn,
  SignUp,
  UserButton,
  UserProfile,
  useClerk,
  useUser,
} from "@clerk/nextjs";
import { ThemeSettings } from "./Theme";
import type { Coverage } from "../lib/coverage-types";
import {
  pickAutoFeaturedStock,
  type OverviewFeaturedMode,
} from "../lib/overview-featured";

const publishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || "";
export const CLERK_ENABLED = Boolean(publishableKey);

export function AuthProvider({ children, billing }: { children: ReactNode; billing: boolean }) {
  if (!CLERK_ENABLED) return <>{children}</>;
  return (
    <ClerkProvider
      publishableKey={publishableKey}
      proxyUrl={publishableKey.startsWith("pk_live_") ? "https://seebio.vercel.app/__clerk" : undefined}
      signInUrl="/sign-in"
      signUpUrl="/sign-up"
      signInFallbackRedirectUrl="/workspace"
      signUpFallbackRedirectUrl="/workspace"
    >
      <BillingEnabled.Provider value={billing}><WorkspaceSync>{children}</WorkspaceSync></BillingEnabled.Provider>
    </ClerkProvider>
  );
}

function ClerkHeaderActions({ variant }: { variant: "landing" | "workspace" }) {
  const { isLoaded, isSignedIn, user } = useUser();

  if (!isLoaded) {
    return (
      <div className="header-auth">
        {variant === "landing" && (
          <a className="primary small" href="/workspace">
            Launch Platform
          </a>
        )}
      </div>
    );
  }

  if (isSignedIn) {
    const label =
      user?.firstName ||
      user?.primaryEmailAddress?.emailAddress?.split("@")[0] ||
      "Account";
    return (
      <div className="header-auth">
        {variant === "landing" && (
          <a className="primary small" href="/workspace">
            Open Workspace
          </a>
        )}
        <span className="header-user-pill" title={user?.primaryEmailAddress?.emailAddress || ""}>
          <span>{label}</span>
          <UserButton />
        </span>
      </div>
    );
  }

  return (
    <div className="header-auth">
      <a className="signin" href="/sign-in">
        Log in
      </a>
      <a className="primary small" href="/sign-up">
        Sign up
      </a>
    </div>
  );
}

export function HeaderAuthControls({
  variant = "workspace",
}: {
  variant?: "landing" | "workspace";
}) {
  if (CLERK_ENABLED) {
    return <ClerkHeaderActions variant={variant} />;
  }
  return (
    <div className="header-auth">
      <a className="signin" href="/sign-in">
        Log in
      </a>
      <a
        className={variant === "landing" ? "secondary small" : "primary small"}
        href="/sign-up"
      >
        Sign up
      </a>
      {variant === "landing" && (
        <a className="primary small" href="/workspace">
          Launch Platform
        </a>
      )}
    </div>
  );
}

export function ClerkAuthCard({ mode }: { mode: "sign-in" | "sign-up" }) {
  const [email, setEmail] = useState("");
  const [notice, setNotice] = useState("");

  return (
    <main className="auth-shell">
      <div className="auth-card panel">
        <div className="auth-head">
          <a href="/" aria-label="SEEBIO home">
            <img src="/brand/auth.svg" alt="SEEBIO" className="logo" />
          </a>
          <a className="secondary small" href="/workspace">
            ← Workspace
          </a>
        </div>

        {CLERK_ENABLED ? (
          <div className="clerk-widget-wrap">
            {mode === "sign-up" ? (
              <SignUp
                routing="path"
                path="/sign-up"
                signInUrl="/sign-in"
                fallbackRedirectUrl="/workspace"
              />
            ) : (
              <SignIn
                routing="path"
                path="/sign-in"
                signUpUrl="/sign-up"
                fallbackRedirectUrl="/workspace"
              />
            )}
          </div>
        ) : (
          <div className="auth-preview">
            <h1>
              {mode === "sign-up"
                ? "Create your SEEBIO account"
                : "Sign in to SEEBIO"}
            </h1>
            <p className="muted" style={{ fontSize: "13.5px" }}>
              {mode === "sign-up"
                ? "Verify your email with a 6-digit code to unlock synced watchlists, custom drug valuations, and clinical milestone alerts."
                : "Access your saved biopharma watchlist, portfolio positions, and custom valuation presets."}
            </p>

            <div className="auth-status-banner">
              <span className="badge badge-accent">Clerk Auth Shell Ready</span>
              <p className="muted" style={{ fontSize: "12.5px", margin: "8px 0 0" }}>
                Clerk SDK (<code>@clerk/nextjs</code>) and Next.js proxy are wired.
                Connect <strong>Clerk</strong> in Vercel Marketplace (or add{" "}
                <code>NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY</code> &amp;{" "}
                <code>CLERK_SECRET_KEY</code>) to activate live email OTP
                verification and Google/Apple login.
              </p>
            </div>

            <form
              className="auth-form"
              onSubmit={(e) => {
                e.preventDefault();
                setNotice(
                  "Clerk API keys are not connected on this deployment yet. You can continue exploring all public research in the workspace right away.",
                );
              }}
            >
              <label>
                Email address
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                />
              </label>
              <button type="submit" className="primary">
                {mode === "sign-up"
                  ? "Continue with Email Verification →"
                  : "Continue to Sign In →"}
              </button>
            </form>

            {notice && (
              <p role="status" className="muted" style={{ fontSize: "13px", marginTop: "12px" }}>
                {notice}
              </p>
            )}

            <div className="auth-switch">
              {mode === "sign-up" ? (
                <span>
                  Already have an account? <a href="/sign-in">Log in</a>
                </span>
              ) : (
                <span>
                  New to SEEBIO? <a href="/sign-up">Create free account</a>
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

function ClerkSettingsAccountPanel() {
  const { isLoaded, isSignedIn, user } = useUser();
  const { signOut } = useClerk();

  if (!isLoaded) {
    return (
      <section className="panel">
        <h2>Account &amp; Verification</h2>
        <p className="muted">Loading account status…</p>
      </section>
    );
  }

  if (isSignedIn) {
    return (
      <section className="panel">
        <div className="section-title" style={{ marginTop: 0 }}>
          <div>
            <h2>👤 Account &amp; Security</h2>
            <p className="muted" style={{ fontSize: "13.5px", marginBottom: 0 }}>
              Signed in as{" "}
              <strong>{user?.primaryEmailAddress?.emailAddress}</strong>
            </p>
          </div>
          <button
            type="button"
            className="secondary small"
            onClick={() => signOut({ redirectUrl: "/workspace" })}
          >
            Sign out
          </button>
        </div>
        <div className="clerk-profile-wrap">
          <UserProfile routing="hash" />
        </div>
      </section>
    );
  }

  return (
    <section className="panel">
      <div className="section-title" style={{ marginTop: 0 }}>
        <div>
          <h2>👤 Account &amp; Email Verification</h2>
          <p className="muted" style={{ fontSize: "13.5px", marginBottom: 0 }}>
            Create a free account with Clerk email OTP or Google sign-in to keep
            your research workspace ready for cloud sync and Pro alerts.
          </p>
        </div>
        <span className="badge badge-up">Clerk Connected</span>
      </div>
      <div className="actions" style={{ marginTop: "14px" }}>
        <a className="primary small" href="/sign-up">
          Create free account →
        </a>
        <a className="secondary small" href="/sign-in">
          Log in
        </a>
      </div>
    </section>
  );
}

function BillingCard() {
  const {user}=useUser();
  const status=useContext(SyncStatus);
  return <section className="panel">
    <h2>Plan &amp; Billing</h2>
    <p>{user?.publicMetadata.plan==="pro" ? "Pro" : "Free"} · <span role="status">{status}</span></p>
    <a className="secondary small" href="/pricing">Manage plan</a>
  </section>;
}

export function SettingsHub({
  data,
  dense,
  onToggleDense,
}: {
  data?: Coverage | null;
  dense: boolean;
  onToggleDense: (next: boolean) => void;
}) {
  const storage = useWorkspaceStorage();
  const [chartStyle, setChartStyle] = useState<"line" | "candles">("candles");
  const [overviewMode, setOverviewMode] = useState<OverviewFeaturedMode>("auto");
  const [overviewTicker, setOverviewTicker] = useState("lly");
  const [overviewSearch, setOverviewSearch] = useState("");
  const [counts, setCounts] = useState({
    watch: 0,
    holdings: 0,
    screens: 0,
  });
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    try {
      const savedStyle = storage.getItem("seebio-chart-style");
      if (savedStyle === "candles" || savedStyle === "line") {
        setChartStyle(savedStyle);
      }
      const savedMode = storage.getItem("seebio-overview-mode");
      if (savedMode === "auto" || savedMode === "custom") {
        setOverviewMode(savedMode);
      }
      const savedTicker = storage.getItem("seebio-overview-ticker");
      if (savedTicker && /^[a-z0-9.-]{1,16}$/i.test(savedTicker)) {
        setOverviewTicker(savedTicker.toLowerCase());
      }
      const watch = JSON.parse(storage.getItem("seebio-watchlist") || "[]");
      const holdings = JSON.parse(
        storage.getItem("seebio-holdings") || "{}",
      );
      const screens = JSON.parse(
        storage.getItem("seebio-public-screens") || "{}",
      );
      setCounts({
        watch: Array.isArray(watch) ? watch.length : 0,
        holdings: Object.values(holdings || {}).filter((n) => Number(n) > 0)
          .length,
        screens: Object.keys(screens || {}).length,
      });
    } catch {}
  }, [storage]);

  const autoWinner = useMemo(
    () =>
      data
        ? pickAutoFeaturedStock(data.companies, data.prices, data.momentum)
        : null,
    [data],
  );

  const customChoices = useMemo(() => {
    if (!data) return [];
    const needle = overviewSearch.trim().toLowerCase();
    return data.companies
      .filter(
        (c) =>
          (data.prices[c.id]?.length ?? 0) > 0 &&
          (!needle ||
            (c.ticker + " " + c.name).toLowerCase().includes(needle)),
      )
      .sort(
        (a, b) =>
          Number(b.id === needle || b.ticker.toLowerCase() === needle) -
            Number(a.id === needle || a.ticker.toLowerCase() === needle) ||
          b.drugs.length - a.drugs.length ||
          a.ticker.localeCompare(b.ticker),
      )
      .slice(0, 12);
  }, [data, overviewSearch]);

  function updateOverviewMode(next: OverviewFeaturedMode) {
    setOverviewMode(next);
    try {
      storage.setItem("seebio-overview-mode", next);
      if (next === "custom") {
        storage.setItem("seebio-overview-ticker", overviewTicker);
      }
      setFeedback(
        next === "auto"
          ? "Overview default set to Auto-recommend (top 1M gainer in a 6M uptrend)."
          : `Overview default set to custom ticker (${overviewTicker.toUpperCase()}).`,
      );
    } catch {}
  }

  function updateOverviewTicker(companyId: string) {
    const clean = companyId.trim().toLowerCase();
    if (!clean) return;
    setOverviewMode("custom");
    setOverviewTicker(clean);
    setOverviewSearch("");
    try {
      storage.setItem("seebio-overview-mode", "custom");
      storage.setItem("seebio-overview-ticker", clean);
      setFeedback(`Overview custom stock set to ${clean.toUpperCase()}.`);
    } catch {}
  }

  function updateChartStyle(next: "line" | "candles") {
    setChartStyle(next);
    try {
      storage.setItem("seebio-chart-style", next);
      setFeedback(`Default chart view saved (${next === "candles" ? "Candlesticks" : "Line"}).`);
    } catch {}
  }

  function exportBackup() {
    try {
      const payload = {
        exportedAt: new Date().toISOString(),
        theme: storage.getItem("seebio-theme") || "system",
        density: storage.getItem("seebio-density") || "standard",
        chartStyle: storage.getItem("seebio-chart-style") || "candles",
        overviewMode: storage.getItem("seebio-overview-mode") || "auto",
        overviewTicker: storage.getItem("seebio-overview-ticker") || "lly",
        drawings: JSON.parse(storage.getItem("seebio-drawings") || "{}"),
        valuations: JSON.parse(storage.getItem("seebio-valuations") || "{}"),
        watchlist: JSON.parse(storage.getItem("seebio-watchlist") || "[]"),
        holdings: JSON.parse(storage.getItem("seebio-holdings") || "{}"),
        screens: JSON.parse(
          storage.getItem("seebio-public-screens") || "{}",
        ),
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "seebio-workspace-backup.json";
      a.click();
      URL.revokeObjectURL(url);
      setFeedback("Exported workspace backup JSON.");
    } catch {
      setFeedback("Unable to export local settings.");
    }
  }

  function clearLocalData() {
    if (
      !window.confirm(
        "Clear watchlist, share counts and screener presets? Signed-in changes also sync to your account.",
      )
    ) {
      return;
    }
    try {
      storage.removeItem("seebio-watchlist");
      storage.removeItem("seebio-holdings");
      storage.removeItem("seebio-public-screens");
      setCounts({ watch: 0, holdings: 0, screens: 0 });
      setFeedback("Cleared watchlist, holdings, and presets.");
    } catch {}
  }

  return (
    <div className="settings-grid">
      {CLERK_ENABLED ? <BillingCard /> : <section className="panel">
        <h2>Plan &amp; Billing</h2><p>Free · Saved on this device</p>
        <a className="secondary small" href="/pricing">Compare plans</a>
      </section>}
      {CLERK_ENABLED ? (
        <ClerkSettingsAccountPanel />
      ) : (
        <section className="panel">
          <div className="section-title" style={{ marginTop: 0 }}>
            <div>
              <h2>👤 Account &amp; Email Verification</h2>
              <p className="muted" style={{ fontSize: "13.5px", marginBottom: 0 }}>
                Clerk authentication shell is installed and ready. Add Clerk API
                keys via Vercel Marketplace to enable live registration, 6-digit
                email OTP verification, and Google/Apple login.
              </p>
            </div>
            <span className="badge badge-accent">Ready for Clerk Keys</span>
          </div>
          <div className="actions" style={{ marginTop: "14px" }}>
            <a className="primary small" href="/sign-up">
              Preview Sign Up →
            </a>
            <a className="secondary small" href="/sign-in">
              Preview Log In
            </a>
          </div>
        </section>
      )}

      <ThemeSettings />

      <section className="panel">
        <h2>📊 Chart &amp; Table Preferences</h2>
        <div className="listitem">
          <div>
            <strong>Default stock chart style</strong>
            <small className="subline">
              Applied when opening Overview or any company profile chart
            </small>
          </div>
          <div className="segbar" style={{ marginBottom: 0 }}>
            <button
              type="button"
              aria-pressed={chartStyle === "line"}
              onClick={() => updateChartStyle("line")}
            >
              Line
            </button>
            <button
              type="button"
              aria-pressed={chartStyle === "candles"}
              onClick={() => updateChartStyle("candles")}
            >
              Candles
            </button>
          </div>
        </div>
        <div className="listitem">
          <div>
            <strong>Overview featured stock</strong>
            <small className="subline">
              Auto-recommend picks the fastest 1-month gainer that is also in a positive 6-month uptrend
              {autoWinner &&
              !autoWinner.isFallback &&
              autoWinner.return1m !== null &&
              autoWinner.return6m !== null
                ? ` · Current leader: ${autoWinner.ticker} (+${autoWinner.return1m.toFixed(1)}% 1M · +${autoWinner.return6m.toFixed(1)}% 6M)`
                : ""}
            </small>
          </div>
          <div className="segbar" style={{ marginBottom: 0 }}>
            <button
              type="button"
              aria-pressed={overviewMode === "auto"}
              onClick={() => updateOverviewMode("auto")}
            >
              Auto-recommend
            </button>
            <button
              type="button"
              aria-pressed={overviewMode === "custom"}
              onClick={() => updateOverviewMode("custom")}
            >
              Custom company
            </button>
          </div>
        </div>
        {overviewMode === "custom" && (
          <div className="overview-settings-picker">
            <div className="toolbar" style={{ marginBottom: "8px" }}>
              <input
                type="search"
                aria-label="Search custom Overview company"
                placeholder="Search ticker or company name (e.g. LLY, JNJ)…"
                value={overviewSearch}
                onChange={(e) => setOverviewSearch(e.target.value)}
              />
              <span className="badge badge-accent">
                Pinned: {overviewTicker.toUpperCase()}
              </span>
            </div>
            {customChoices.length > 0 && (
              <div className="chips">
                {customChoices.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="chipbtn"
                    aria-pressed={overviewTicker === c.id}
                    title={c.name}
                    onClick={() => updateOverviewTicker(c.id)}
                  >
                    {c.ticker}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        <label className="listitem" style={{ cursor: "pointer" }}>
          <div>
            <strong>Compact table rows</strong>
            <small className="subline">
              Fit more companies, FDA products, and trials per screen
            </small>
          </div>
          <input
            type="checkbox"
            checked={dense}
            onChange={(e) => {
              onToggleDense(e.target.checked);
              setFeedback(
                e.target.checked
                  ? "Enabled compact table density."
                  : "Restored standard table density.",
              );
            }}
          />
        </label>
      </section>

      <section className="panel">
        <div className="section-title" style={{ marginTop: 0 }}>
          <div>
            <h2>💾 Saved Workspace Data</h2>
            <p className="muted" style={{ fontSize: "13.5px", marginBottom: 0 }}>
              Guest data stays on this device. Check Plan & Billing for account sync status.
            </p>
          </div>
        </div>
        <div className="product-grid" style={{ marginTop: "12px" }}>
          <div className="product-stat">
            <span>Followed Stocks</span>
            <strong>{counts.watch}</strong>
            <small>Saved in Watchlist</small>
          </div>
          <div className="product-stat">
            <span>Tracked Holdings &amp; Presets</span>
            <strong>
              {counts.holdings} · {counts.screens}
            </strong>
            <small>Positions · Saved screeners</small>
          </div>
        </div>
        <div className="actions">
          <button type="button" className="secondary small" onClick={exportBackup}>
            Export Backup (JSON)
          </button>
          <button type="button" className="small" onClick={clearLocalData}>
            Reset Local Data
          </button>
        </div>
        {feedback && (
          <p role="status" className="muted" style={{ fontSize: "13px", marginTop: "10px", marginBottom: 0 }}>
            {feedback}
          </p>
        )}
      </section>

      <section className="panel">
        <h2>📚 Data Sources &amp; Policies</h2>
        <p className="muted" style={{ fontSize: "13.5px" }}>
          Public research data sourced from Nasdaq, Drugs@FDA, FDA Orange Book,
          ClinicalTrials.gov, and SEC EDGAR XBRL.
        </p>
        <div className="actions">
          <a className="secondary small" href="/workspace?view=methodology">
            Methodology
          </a>
          <a className="secondary small" href="/workspace?view=sources">
            Data Sources
          </a>
          <a className="secondary small" href="/workspace?view=privacy">
            Privacy Policy
          </a>
          <a className="secondary small" href="/workspace?view=disclaimers">
            Disclaimers
          </a>
        </div>
      </section>
    </div>
  );
}

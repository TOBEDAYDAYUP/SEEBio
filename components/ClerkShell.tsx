"use client";

import {
  useWorkspaceStorage,
  WorkspaceSync,
  SyncStatus,
  BillingEnabled,
} from "./WorkspaceSync";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  ClerkProvider,
  SignIn,
  SignUp,
  UserButton,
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

export type AccountSummary = {
  clerkEnabled: boolean;
  isLoaded: boolean;
  isSignedIn: boolean;
  firstName: string | null;
  fullName: string | null;
  initials: string;
  email: string | null;
  planLabel: "Pro" | "Free" | null;
  openUserProfile: () => void;
  signOut: (redirectUrl?: string) => void;
};

const GUEST_SUMMARY: AccountSummary = {
  clerkEnabled: false,
  isLoaded: true,
  isSignedIn: false,
  firstName: null,
  fullName: null,
  initials: "G",
  email: null,
  planLabel: null,
  openUserProfile: () => {},
  signOut: () => {},
};

const AccountSummaryContext = createContext<AccountSummary>(GUEST_SUMMARY);

export function useAccountSummary(): AccountSummary {
  return useContext(AccountSummaryContext);
}

function ClerkAccountSummaryBridge({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn, user } = useUser();
  const { openUserProfile, signOut } = useClerk();
  const value = useMemo<AccountSummary>(() => {
    if (!isLoaded) {
      return { ...GUEST_SUMMARY, clerkEnabled: true, isLoaded: false };
    }
    if (!isSignedIn || !user) {
      return { ...GUEST_SUMMARY, clerkEnabled: true, isLoaded: true };
    }
    const email = user.primaryEmailAddress?.emailAddress || null;
    const firstName = user.firstName || null;
    const fullName =
      user.fullName ||
      [user.firstName, user.lastName].filter(Boolean).join(" ").trim() ||
      firstName ||
      (email ? email.split("@")[0] : null) ||
      "Account";
    const parts = fullName.trim().split(/\s+/).filter(Boolean);
    const initials =
      parts.length >= 2
        ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
        : (fullName.slice(0, 2) || "AC").toUpperCase();
    return {
      clerkEnabled: true,
      isLoaded: true,
      isSignedIn: true,
      firstName: firstName || parts[0] || null,
      fullName,
      initials,
      email,
      planLabel: user.publicMetadata?.plan === "pro" ? "Pro" : "Free",
      openUserProfile: () => openUserProfile(),
      signOut: (redirectUrl = "/workspace") => void signOut({ redirectUrl }),
    };
  }, [isLoaded, isSignedIn, user, openUserProfile, signOut]);

  return (
    <AccountSummaryContext.Provider value={value}>
      {children}
    </AccountSummaryContext.Provider>
  );
}

export function AuthProvider({
  children,
  billing,
}: {
  children: ReactNode;
  billing: boolean;
}) {
  if (!CLERK_ENABLED) return <>{children}</>;
  return (
    <ClerkProvider
      publishableKey={publishableKey}
      proxyUrl={
        publishableKey.startsWith("pk_live_")
          ? "https://seebio.vercel.app/__clerk"
          : undefined
      }
      signInUrl="/sign-in"
      signUpUrl="/sign-up"
      signInFallbackRedirectUrl="/workspace"
      signUpFallbackRedirectUrl="/workspace"
    >
      <BillingEnabled.Provider value={billing}>
        <ClerkAccountSummaryBridge>
          <WorkspaceSync>{children}</WorkspaceSync>
        </ClerkAccountSummaryBridge>
      </BillingEnabled.Provider>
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
        <span
          className="header-user-pill"
          title={user?.primaryEmailAddress?.emailAddress || ""}
        >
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
              <p
                className="muted"
                style={{ fontSize: "12.5px", margin: "8px 0 0" }}
              >
                Clerk SDK (<code>@clerk/nextjs</code>) and Next.js proxy are
                wired. Connect <strong>Clerk</strong> in Vercel Marketplace (or
                add <code>NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY</code> &amp;{" "}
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
              <p
                role="status"
                className="muted"
                style={{ fontSize: "13px", marginTop: "12px" }}
              >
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
  const { signOut, openUserProfile } = useClerk();

  if (!isLoaded) {
    return (
      <section className="panel">
        <h2>Account &amp; Verification</h2>
        <p className="muted">Loading account status…</p>
      </section>
    );
  }

  if (!isSignedIn)
    return (
      <section className="panel">
        <h2>Guest workspace</h2>
        <p>Your watchlist and preferences are saved in this browser.</p>
        <div className="pref-actions">
          <a className="primary small" href="/sign-in">
            Log in
          </a>
          <a className="secondary small" href="/sign-up">
            Create account
          </a>
        </div>
        <a href="/pricing">Compare plans →</a>
      </section>
    );
  return (
    <section className="panel">
      <h2>Account &amp; security</h2>
      <div className="pref-row">
        <div>
          <strong>
            {user.primaryEmailAddress?.emailAddress ||
              user.fullName ||
              "Your profile"}
          </strong>
          <small>
            Manage your profile, email, password and active sessions.
          </small>
        </div>
        <button className="secondary small" onClick={() => openUserProfile()}>
          Manage account
        </button>
      </div>
      <div className="pref-row">
        <strong>
          {user.publicMetadata.plan === "pro" ? "Pro" : "Free"} plan
        </strong>
        <a className="secondary small" href="/pricing">
          Plan &amp; billing
        </a>
      </div>
      <div className="pref-row">
        <div>
          <strong>Sign out</strong>
          <small>Return to the guest workspace on this device.</small>
        </div>
        <button
          className="secondary small"
          onClick={() => signOut({ redirectUrl: "/workspace" })}
        >
          Sign out
        </button>
      </div>
    </section>
  );
}

export function SettingsHub({
  data,
  dense,
  onToggleDense,
  onClearWatch,
}: {
  data?: Coverage | null;
  dense: boolean;
  onToggleDense: (next: boolean) => void;
  onClearWatch: () => void;
}) {
  const storage = useWorkspaceStorage();
  const sync = useContext(SyncStatus);
  const [tab, setTab] = useState("Workspace");
  const [confirmClear, setConfirmClear] = useState(false);
  const [chartStyle, setChartStyle] = useState<"line" | "candles">("candles");
  const [overviewMode, setOverviewMode] =
    useState<OverviewFeaturedMode>("auto");
  const [overviewTicker, setOverviewTicker] = useState("lly");
  const [overviewSearch, setOverviewSearch] = useState("");
  const [counts, setCounts] = useState({
    watch: 0,
    holdings: 0,
    screens: 0,
    drawings: 0,
    valuations: 0,
  });
  const [feedback, setFeedback] = useState("");
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(""), 3500);
    return () => clearTimeout(timer);
  }, [feedback]);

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
      const holdings = JSON.parse(storage.getItem("seebio-holdings") || "{}");
      const screens = JSON.parse(
        storage.getItem("seebio-public-screens") || "{}",
      );
      setCounts({
        watch: Array.isArray(watch) ? watch.length : 0,
        holdings: Object.values(holdings || {}).filter((n) => Number(n) > 0)
          .length,
        screens: Object.keys(screens || {}).length,
        drawings: Object.values(
          JSON.parse(storage.getItem("seebio-drawings") || "{}"),
        ).reduce<number>((n, a) => n + (Array.isArray(a) ? a.length : 0), 0),
        valuations: Object.keys(
          JSON.parse(storage.getItem("seebio-valuations") || "{}"),
        ).length,
      });
    } catch {
      setFeedback("Some saved data could not be read.");
    }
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
          (!needle || (c.ticker + " " + c.name).toLowerCase().includes(needle)),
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

  function persist(save: () => void) {
    try {
      save();
      setFeedback("Saved on this device");
    } catch {
      setFeedback("Could not save. Check browser storage and try again.");
    }
  }

  function updateOverviewMode(next: OverviewFeaturedMode) {
    persist(() => {
      if (next === "custom")
        storage.setItem("seebio-overview-ticker", overviewTicker);
      storage.setItem("seebio-overview-mode", next);
      setOverviewMode(next);
      setOverviewSearch("");
    });
  }

  function updateOverviewTicker(companyId: string) {
    persist(() => {
      storage.setItem("seebio-overview-ticker", companyId);
      setOverviewTicker(companyId);
      setOverviewSearch("");
    });
  }

  function updateChartStyle(next: "line" | "candles") {
    persist(() => {
      storage.setItem("seebio-chart-style", next);
      setChartStyle(next);
    });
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
        screens: JSON.parse(storage.getItem("seebio-public-screens") || "{}"),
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
    try {
      storage.removeItem("seebio-watchlist");
      storage.removeItem("seebio-holdings");
      storage.removeItem("seebio-public-screens");
      onClearWatch();
      setConfirmClear(false);
      setCounts({ ...counts, watch: 0, holdings: 0, screens: 0 });
      setFeedback("Cleared watchlist, holdings, and presets.");
    } catch {
      setFeedback(
        "Could not finish clearing data. Reload to check your saved items.",
      );
    }
  }

  return (
    <div className="preferences">
      <header>
        <h1>Settings</h1>
        <span role="status">{feedback || sync}</span>
      </header>
      <nav aria-label="Settings sections">
        {["Workspace", "Account & plan", "Data & privacy"].map((name) => (
          <button
            type="button"
            key={name}
            aria-pressed={tab === name}
            onClick={() => {
              setTab(name);
              setFeedback("");
              setConfirmClear(false);
            }}
          >
            {name}
          </button>
        ))}
      </nav>

      {tab === "Account & plan" &&
        (CLERK_ENABLED ? (
          <ClerkSettingsAccountPanel />
        ) : (
          <section className="panel">
            <h2>Guest workspace</h2>
            <p>Account access is unavailable. Changes stay in this browser.</p>
            <a href="/pricing">Compare plans →</a>
          </section>
        ))}
      {tab === "Workspace" && (
        <>
          <ThemeSettings
            onSave={(ok) =>
              setFeedback(
                ok
                  ? "Theme saved on this device"
                  : "Theme changed for this session only",
              )
            }
          />
          <section className="panel">
            <h2>Charts &amp; tables</h2>
            <div className="pref-row">
              <div>
                <strong>Chart style</strong>
                <small className="subline">
                  Default for Overview and company charts.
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
            <div className="pref-row">
              <div>
                <strong>Overview stock</strong>
                <small className="subline">
                  {overviewMode === "custom"
                    ? "Your pinned stock opens first on Overview."
                    : "Top 1-month gainer with a positive 6-month return."}
                  {overviewMode === "auto" && autoWinner && (
                    <span className="pref-ticker">
                      {autoWinner.isFallback ? "Fallback" : "Current pick"} ·{" "}
                      {autoWinner.ticker}
                    </span>
                  )}
                </small>
              </div>
              <div className="segbar" style={{ marginBottom: 0 }}>
                <button
                  type="button"
                  aria-pressed={overviewMode === "auto"}
                  onClick={() => updateOverviewMode("auto")}
                >
                  Auto
                </button>
                <button
                  type="button"
                  aria-pressed={overviewMode === "custom"}
                  onClick={() => updateOverviewMode("custom")}
                >
                  Custom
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
                {!data ? (
                  <small>Company list unavailable.</small>
                ) : !customChoices.length ? (
                  <small>No matching stocks with price history.</small>
                ) : (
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
            <label className="pref-row" style={{ cursor: "pointer" }}>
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
                  persist(() => onToggleDense(e.target.checked));
                }}
              />
            </label>
          </section>
        </>
      )}
      {tab === "Data & privacy" && (
        <>
          <section className="panel">
            <h2>Workspace data</h2>
            <div className="pref-counts">
              {Object.entries({
                Watchlist: counts.watch,
                Holdings: counts.holdings,
                Screeners: counts.screens,
                Drawings: counts.drawings,
                Valuations: counts.valuations,
              }).map(([name, n]) => (
                <div key={name}>
                  <small>{name}</small>
                  <strong>{n}</strong>
                </div>
              ))}
            </div>
            <div className="pref-row">
              <div>
                <strong>Export a backup</strong>
                <small>
                  Download all five categories and your display preferences as
                  JSON.
                </small>
              </div>
              <button className="secondary small" onClick={exportBackup}>
                Export JSON
              </button>
            </div>
            <div className="pref-row">
              <div>
                <strong>Clear portfolio &amp; screeners</strong>
                <small>
                  Removes your watchlist, holdings and saved screeners.
                  Drawings, valuations and settings stay intact.
                </small>
              </div>
              {!confirmClear && (
                <button
                  className="secondary small pref-danger"
                  disabled={!(counts.watch + counts.holdings + counts.screens)}
                  onClick={() => setConfirmClear(true)}
                >
                  Clear data…
                </button>
              )}
            </div>
            {confirmClear && (
              <div className="pref-confirm">
                <strong>Clear these three categories?</strong>
                <p>
                  This cannot be undone. If sync is enabled, the deletion also
                  applies to your account.
                </p>
                <div className="pref-actions">
                  <button
                    autoFocus
                    className="secondary small"
                    onClick={() => setConfirmClear(false)}
                  >
                    Cancel
                  </button>
                  <button
                    className="secondary small pref-danger"
                    onClick={clearLocalData}
                  >
                    Yes, clear data
                  </button>
                </div>
              </div>
            )}
          </section>
          <section className="panel">
            <h2>Sources &amp; policies</h2>
            <p className="muted" style={{ fontSize: "13.5px" }}>
              Public research data sourced from Nasdaq, Drugs@FDA, FDA Orange
              Book, ClinicalTrials.gov, and SEC EDGAR XBRL.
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
        </>
      )}
    </div>
  );
}

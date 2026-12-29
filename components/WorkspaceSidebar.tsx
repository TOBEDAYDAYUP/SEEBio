"use client";

import { useEffect, useRef, useState } from "react";
import { useAccountSummary } from "./ClerkShell";
import Icon from "./Icon";
import { useThemeMode } from "./Theme";

const PRIMARY_NAV = [
  { key: "home", label: "Home", icon: "home", href: "/workspace" },
  {
    key: "companies",
    label: "Companies",
    icon: "companiesBar",
    href: "/workspace?view=companies",
  },
  { key: "drugs", label: "Drugs", icon: "drugs", href: "/workspace?view=drugs" },
  {
    key: "catalysts",
    label: "Catalysts",
    icon: "catalysts",
    href: "/workspace?view=catalysts",
  },
  {
    key: "screener",
    label: "Screener",
    icon: "search",
    href: "/workspace?view=screener",
  },
] as const;

const CONTEXTUAL_LINKS = [
  { key: "watchlist", label: "Watchlist", href: "/workspace?view=watchlist" },
  { key: "trials", label: "Clinical trials", href: "/workspace?view=trials" },
  { key: "diseases", label: "Diseases", href: "/workspace?view=diseases" },
  { key: "mcts", label: "Valuation lab", href: "/workspace?view=mcts" },
  { key: "compare", label: "Compare", href: "/workspace?view=compare" },
  { key: "methodology", label: "Methodology", href: "/workspace?view=methodology" },
  { key: "sources", label: "Data sources", href: "/workspace?view=sources" },
] as const;

function BrandMark() {
  return (
    <svg
      width="24"
      height="22"
      viewBox="0 0 28 24"
      fill="none"
      aria-hidden="true"
      className="ws-brand-leaves"
    >
      <ellipse
        cx="9"
        cy="13"
        rx="4.2"
        ry="8.4"
        transform="rotate(34 9 13)"
        fill="var(--sage)"
        fillOpacity="0.62"
      />
      <ellipse
        cx="19"
        cy="11"
        rx="4.4"
        ry="8.8"
        transform="rotate(34 19 11)"
        fill="var(--sage)"
      />
    </svg>
  );
}

export function WorkspaceSidebar({
  activeNav,
  collapsed,
  mobileOpen,
  watchlistCount,
  onToggleCollapse,
  onCloseMobile,
}: {
  activeNav: string;
  collapsed: boolean;
  mobileOpen: boolean;
  watchlistCount: number;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
}) {
  const account = useAccountSummary();
  const theme = useThemeMode();
  const [accountOpen, setAccountOpen] = useState(false);
  const accountWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!accountOpen) return;
    function onDocClick(e: MouseEvent) {
      if (
        accountWrapRef.current &&
        !accountWrapRef.current.contains(e.target as Node)
      ) {
        setAccountOpen(false);
      }
    }
    function onEsc(e: KeyboardEvent) {
      if (e.key === "Escape") setAccountOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onEsc);
    };
  }, [accountOpen]);

  useEffect(() => {
    if (!mobileOpen) return;
    function onEsc(e: KeyboardEvent) {
      if (e.key === "Escape") onCloseMobile();
    }
    document.addEventListener("keydown", onEsc);
    return () => document.removeEventListener("keydown", onEsc);
  }, [mobileOpen, onCloseMobile]);

  const displayName = account.isSignedIn
    ? account.fullName || "Account"
    : "Guest";
  const initials = account.isSignedIn ? account.initials : "G";

  return (
    <>
      {mobileOpen && (
        <button
          type="button"
          className="ws-scrim"
          aria-label="Close navigation menu"
          onClick={onCloseMobile}
        />
      )}
      <aside
        className={
          "ws-sidebar" +
          (collapsed ? " is-collapsed" : "") +
          (mobileOpen ? " is-mobile-open" : "")
        }
        aria-label="Workspace navigation"
      >
        <div className="ws-sidebar-top">
          <a
            href="/"
            className="ws-brand"
            title="SEEBIO home"
            onClick={onCloseMobile}
          >
            <BrandMark />
            <span className="ws-brand-word">SEEBIO</span>
          </a>
          <button
            type="button"
            className="ws-collapse-btn"
            onClick={onToggleCollapse}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            <Icon name={collapsed ? "chevronsRight" : "chevronsLeft"} size={16} />
          </button>
          <button
            type="button"
            className="ws-mobile-close"
            onClick={onCloseMobile}
            aria-label="Close navigation"
          >
            <Icon name="close" size={18} />
          </button>
        </div>

        <nav className="ws-nav-primary" aria-label="Primary">
          {PRIMARY_NAV.map((item) => {
            const isActive = activeNav === item.key;
            return (
              <a
                key={item.key}
                href={item.href}
                className={"ws-nav-item" + (isActive ? " is-active" : "")}
                aria-current={isActive ? "page" : undefined}
                title={collapsed ? item.label : undefined}
                data-tooltip={item.label}
                onClick={onCloseMobile}
              >
                <span className="ws-nav-icon" aria-hidden="true">
                  <Icon name={item.icon} size={18} />
                </span>
                <span className="ws-nav-label">{item.label}</span>
              </a>
            );
          })}
        </nav>

        <div className="ws-sidebar-bottom">
          <a
            href="/workspace?view=settings"
            className={
              "ws-nav-item" + (activeNav === "settings" ? " is-active" : "")
            }
            aria-current={activeNav === "settings" ? "page" : undefined}
            title={collapsed ? "Settings" : undefined}
            data-tooltip="Settings"
            onClick={onCloseMobile}
          >
            <span className="ws-nav-icon" aria-hidden="true">
              <Icon name="gear" size={18} />
            </span>
            <span className="ws-nav-label">Settings</span>
          </a>

          <a
            href="/workspace?view=help"
            className={
              "ws-nav-item" + (activeNav === "help" ? " is-active" : "")
            }
            aria-current={activeNav === "help" ? "page" : undefined}
            title={collapsed ? "Help" : undefined}
            data-tooltip="Help"
            onClick={onCloseMobile}
          >
            <span className="ws-nav-icon" aria-hidden="true">
              <Icon name="help" size={18} />
            </span>
            <span className="ws-nav-label">Help</span>
          </a>

          <div className="ws-account-wrap" ref={accountWrapRef}>
            <button
              type="button"
              className="ws-account-btn"
              aria-haspopup="menu"
              aria-expanded={accountOpen}
              title={collapsed ? displayName : undefined}
              data-tooltip={displayName}
              onClick={() => setAccountOpen((prev) => !prev)}
            >
              <span className="ws-avatar" aria-hidden="true">
                {initials}
              </span>
              <span className="ws-account-name">{displayName}</span>
              <span className="ws-account-chevron" aria-hidden="true">
                <Icon name="chevronDown" size={14} />
              </span>
            </button>

            {accountOpen && (
              <div
                className="ws-account-popover"
                role="menu"
                aria-label="Account and workspace menu"
              >
                <div className="ws-popover-head">
                  <strong>{displayName}</strong>
                  <small>
                    {account.isSignedIn
                      ? account.email || `${account.planLabel || "Free"} plan`
                      : "Local guest workspace"}
                  </small>
                </div>

                <div className="ws-popover-section">
                  <div className="ws-popover-label">More research</div>
                  {CONTEXTUAL_LINKS.map((lnk) => (
                    <a
                      key={lnk.key}
                      href={lnk.href}
                      role="menuitem"
                      className={
                        "ws-popover-link" + (activeNav === lnk.key ? " is-active" : "")
                      }
                      onClick={() => {
                        setAccountOpen(false);
                        onCloseMobile();
                      }}
                    >
                      <span>{lnk.label}</span>
                      {lnk.key === "watchlist" && watchlistCount > 0 && (
                        <span className="ws-popover-count">{watchlistCount}</span>
                      )}
                    </a>
                  ))}
                </div>

                {theme && (
                  <div className="ws-popover-section">
                    <div className="ws-popover-label">Appearance</div>
                    <div className="ws-theme-row" role="group" aria-label="Color theme">
                      {(
                        [
                          ["light", "Light"],
                          ["dark", "Dark"],
                          ["system", "System"],
                        ] as const
                      ).map(([modeVal, lbl]) => (
                        <button
                          key={modeVal}
                          type="button"
                          aria-pressed={theme.mode === modeVal}
                          onClick={() => theme.choose(modeVal)}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="ws-popover-section ws-popover-auth">
                  {account.isSignedIn ? (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountOpen(false);
                          account.openUserProfile();
                        }}
                      >
                        Manage account
                      </button>
                      <a
                        href="/pricing"
                        role="menuitem"
                        onClick={() => setAccountOpen(false)}
                      >
                        Plan &amp; billing
                      </a>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountOpen(false);
                          account.signOut("/workspace");
                        }}
                      >
                        Sign out
                      </button>
                    </>
                  ) : (
                    <>
                      <a href="/sign-in" role="menuitem">
                        Log in
                      </a>
                      <a href="/sign-up" role="menuitem" className="ws-popover-primary">
                        Create account
                      </a>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}

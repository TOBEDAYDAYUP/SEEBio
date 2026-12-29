"use client";
import { useWorkspaceStorage } from "./WorkspaceSync";

import {
  createContext,
  useContext,
  useEffect,
  useId,
  useState,
  type ReactNode,
} from "react";

type Mode = "system" | "light" | "dark";
const key = "seebio-theme";
const options: readonly { value: Mode; label: string }[] = [
  { value: "light", label: "Day" },
  { value: "dark", label: "Night" },
  { value: "system", label: "System" },
];

const ThemeContext = createContext<{
  mode: Mode;
  choose: (mode: Mode) => boolean;
} | null>(null);

export function useThemeMode() {
  return useContext(ThemeContext);
}

function storedMode(storage: ReturnType<typeof useWorkspaceStorage>): Mode {
  try {
    const mode = storage.getItem(key);
    return mode === "light" || mode === "dark" ? mode : "system";
  } catch {
    return "system";
  }
}

function applyMode(mode: Mode, dark: boolean) {
  document.documentElement.dataset.theme =
    mode === "system" ? (dark ? "dark" : "light") : mode;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const storage = useWorkspaceStorage();
  const [mode, setMode] = useState<Mode>("system");
  useEffect(() => {
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    function sync() {
      const next = storedMode(storage);
      setMode(next);
      applyMode(next, query.matches);
    }
    function storageChanged(event: StorageEvent) {
      if (event.key === key || event.key === null) sync();
    }
    sync();
    window.addEventListener("storage", storageChanged);
    return () => window.removeEventListener("storage", storageChanged);
  }, []);
  useEffect(() => {
    if (mode !== "system") return;
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () => applyMode("system", query.matches);
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, [mode]);

  function choose(next: Mode) {
    setMode(next);
    applyMode(next, window.matchMedia("(prefers-color-scheme: dark)").matches);
    try {
      storage.setItem(key, next);
      return true;
    } catch {
      return false;
    }
  }
  return (
    <ThemeContext.Provider value={{ mode, choose }}>
      {children}
    </ThemeContext.Provider>
  );
}

function ModeIcon({ mode }: { mode: Mode }) {
  const paths: Record<Mode, string> = {
    light:
      "M12 2v2m0 16v2M2 12h2m16 0h2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42m0-14.14-1.42 1.42m-11.3 11.3-1.42 1.42M16.2 12a4.2 4.2 0 1 1-8.4 0 4.2 4.2 0 0 1 8.4 0Z",
    dark: "M20.75 14.1A8.9 8.9 0 0 1 9.9 3.25 9 9 0 1 0 20.75 14.1Z",
    system: "M3 4.5h18v13H3zM8 21h8m-4-3.5V21",
  };
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[mode]} />
    </svg>
  );
}

export function ThemeSettings({ onSave }: { onSave: (ok: boolean) => void }) {
  const theme = useContext(ThemeContext);
  const heading = useId();
  const detail = useId();
  if (!theme) return null;
  return (
    <section className="panel appearance-panel" aria-labelledby={heading}>
      <h2 id={heading}>Appearance</h2>
      <p id={detail}>
        Choose a color theme. System follows your device’s appearance.
      </p>
      <div
        className="appearance-options"
        role="group"
        aria-labelledby={heading}
        aria-describedby={detail}
      >
        {options.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={theme.mode === value}
            onClick={() => onSave(theme.choose(value))}
          >
            <span aria-hidden="true" className={"mode-sample sample-" + value}>
              <i />
              <i />
              <i />
            </span>
            <ModeIcon mode={value} />
            {label}
          </button>
        ))}
      </div>
    </section>
  );
}

export function ThemeQuickSwitch() {
  const theme = useContext(ThemeContext);
  if (!theme) return null;
  return (
    <label className="appearance-quick" title="Color theme">
      <ModeIcon mode={theme.mode} />
      <select
        aria-label="Color theme"
        value={theme.mode}
        onChange={(event) => theme.choose(event.target.value as Mode)}
      >
        {options.map(({ value, label }) => (
          <option value={value} key={value}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}

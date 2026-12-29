"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Coverage } from "../lib/coverage-types";
import { searchWorkspace, type SearchResultItem } from "../lib/global-search";
import { CompanyMark } from "./CompanyMark";
import Icon from "./Icon";

function isEscapeKey(e: { key?: string; code?: string; keyCode?: number }) {
  return (
    e.key === "Escape" ||
    e.key === "Esc" ||
    e.code === "Escape" ||
    e.keyCode === 27
  );
}

type BaseProps = {
  data: Coverage | null;
  watchlistIds?: string[];
  onNavigate?: () => void;
};

function GroupList({
  title,
  items,
  flatIndexById,
  activeIndex,
  setActiveIndex,
  onSelect,
  optionIdPrefix,
}: {
  title: string;
  items: SearchResultItem[];
  flatIndexById: Map<string, number>;
  activeIndex: number;
  setActiveIndex: (idx: number) => void;
  onSelect: (item: SearchResultItem) => void;
  optionIdPrefix: string;
}) {
  if (!items.length) return null;
  return (
    <div className="ws-search-group" role="group" aria-label={title}>
      <div className="ws-search-group-label">{title}</div>
      {items.map((item) => {
        const idx = flatIndexById.get(item.id) ?? -1;
        const isActive = idx === activeIndex;
        return (
          <button
            key={item.id}
            id={`${optionIdPrefix}-${idx}`}
            type="button"
            role="option"
            aria-selected={isActive}
            className={"ws-search-option" + (isActive ? " is-active" : "")}
            onMouseEnter={() => setActiveIndex(idx)}
            onMouseDown={(e) => {
              // Prevent input blur before selection runs
              e.preventDefault();
            }}
            onClick={() => onSelect(item)}
          >
            {item.group === "companies" ? (
              <CompanyMark ticker={item.ticker} size={24} />
            ) : item.group === "drugs" ? (
              <span className="ws-search-icon" aria-hidden="true">
                <Icon name="drugs" size={16} />
              </span>
            ) : (
              <span className="ws-search-icon" aria-hidden="true">
                <Icon name="trials" size={16} />
              </span>
            )}
            <span className="ws-search-option-copy">
              <strong>{item.title}</strong>
              <small>{item.subtitle}</small>
            </span>
            <span className="ws-search-option-meta" aria-hidden="true">
              <Icon name="chevron" size={14} />
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function HeroGlobalSearch({
  data,
  watchlistIds = [],
  inputRef,
  onNavigate,
}: BaseProps & {
  inputRef?: React.RefObject<HTMLInputElement | null>;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const internalRef = useRef<HTMLInputElement>(null);
  const suppressFocusOpenRef = useRef(false);
  const ref = inputRef ?? internalRef;
  const listboxId = useId();
  const optionPrefix = useId();

  function dismissAndRestoreFocus() {
    setOpen(false);
    if (ref.current && document.activeElement !== ref.current) {
      suppressFocusOpenRef.current = true;
      ref.current.focus();
    }
  }

  const results = useMemo(
    () =>
      searchWorkspace(data, query, {
        watchlistIds,
        maxCompanies: 5,
        maxDrugs: 5,
        maxTrials: 3,
      }),
    [data, query, watchlistIds],
  );

  const flatIndexById = useMemo(() => {
    const m = new Map<string, number>();
    results.flat.forEach((item, i) => m.set(item.id, i));
    return m;
  }, [results.flat]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    function handleEscape(e: KeyboardEvent) {
      if (open && isEscapeKey(e)) {
        e.preventDefault();
        dismissAndRestoreFocus();
      }
    }
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleEscape, true);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleEscape, true);
    };
  }, [open, ref]);

  function selectItem(item: SearchResultItem) {
    setOpen(false);
    setQuery("");
    ref.current?.blur();
    onNavigate?.();
    router.push(item.href);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (isEscapeKey(e)) {
      e.preventDefault();
      e.stopPropagation();
      dismissAndRestoreFocus();
      return;
    }
    if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      setOpen(true);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (results.flat.length) {
        setActiveIndex((prev) => (prev + 1) % results.flat.length);
      }
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (results.flat.length) {
        setActiveIndex(
          (prev) => (prev - 1 + results.flat.length) % results.flat.length,
        );
      }
      return;
    }
    if (e.key === "Enter" && results.flat.length > 0) {
      e.preventDefault();
      const target = results.flat[activeIndex] ?? results.flat[0];
      if (target) selectItem(target);
    }
  }

  const showDropdown = open && (query.trim().length > 0 || results.flat.length > 0);
  const exactDrugLead =
    results.drugs[0] &&
    results.drugs[0].score >= 950 &&
    (!results.companies[0] || results.companies[0].score < 1000);

  return (
    <div className="ws-hero-search-wrap" ref={containerRef}>
      <div className={"ws-hero-search" + (open ? " is-open" : "")}>
        <span className="ws-hero-search-icon" aria-hidden="true">
          <Icon name="search" size={19} />
        </span>
        <input
          ref={ref}
          type="text"
          role="combobox"
          aria-label="Search companies, tickers or drugs"
          aria-expanded={showDropdown}
          aria-controls={listboxId}
          aria-activedescendant={
            showDropdown && results.flat[activeIndex]
              ? `${optionPrefix}-${activeIndex}`
              : undefined
          }
          aria-autocomplete="list"
          placeholder="Search companies, tickers or drugs"
          value={query}
          onFocus={() => {
            if (suppressFocusOpenRef.current) {
              suppressFocusOpenRef.current = false;
              return;
            }
            setOpen(true);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          onKeyUp={(e) => {
            if (isEscapeKey(e)) {
              dismissAndRestoreFocus();
            }
          }}
          autoComplete="off"
          spellCheck={false}
        />
        {query ? (
          <button
            type="button"
            className="ws-search-clear"
            aria-label="Clear search"
            onClick={() => {
              setQuery("");
              ref.current?.focus();
            }}
          >
            <Icon name="close" size={15} />
          </button>
        ) : (
          <kbd className="ws-hero-search-kbd" aria-hidden="true">
            ⌘ K
          </kbd>
        )}
      </div>

      {showDropdown && (
        <div
          id={listboxId}
          className="ws-search-dropdown"
          role="listbox"
          aria-label="Search results"
        >
          {!data ? (
            <p className="ws-search-empty">Loading research index…</p>
          ) : results.flat.length === 0 ? (
            <p className="ws-search-empty">
              No matching companies, drugs, or trials for “{query.trim()}”.
            </p>
          ) : (
            <>
              {exactDrugLead ? (
                <>
                  <GroupList
                    title="Drugs"
                    items={results.drugs}
                    flatIndexById={flatIndexById}
                    activeIndex={activeIndex}
                    setActiveIndex={setActiveIndex}
                    onSelect={selectItem}
                    optionIdPrefix={optionPrefix}
                  />
                  <GroupList
                    title="Companies"
                    items={results.companies}
                    flatIndexById={flatIndexById}
                    activeIndex={activeIndex}
                    setActiveIndex={setActiveIndex}
                    onSelect={selectItem}
                    optionIdPrefix={optionPrefix}
                  />
                </>
              ) : (
                <>
                  <GroupList
                    title={query.trim() ? "Companies" : "Quick jump"}
                    items={results.companies}
                    flatIndexById={flatIndexById}
                    activeIndex={activeIndex}
                    setActiveIndex={setActiveIndex}
                    onSelect={selectItem}
                    optionIdPrefix={optionPrefix}
                  />
                  <GroupList
                    title="Drugs"
                    items={results.drugs}
                    flatIndexById={flatIndexById}
                    activeIndex={activeIndex}
                    setActiveIndex={setActiveIndex}
                    onSelect={selectItem}
                    optionIdPrefix={optionPrefix}
                  />
                </>
              )}
              <GroupList
                title="Trials"
                items={results.trials}
                flatIndexById={flatIndexById}
                activeIndex={activeIndex}
                setActiveIndex={setActiveIndex}
                onSelect={selectItem}
                optionIdPrefix={optionPrefix}
              />
              {query.trim() && (
                <div className="ws-search-footer">
                  <span>↑↓ Navigate · Enter Open · Esc Close</span>
                  <a
                    href={
                      "/workspace?" +
                      new URLSearchParams({ view: "drugs", q: query.trim() }).toString()
                    }
                    onClick={() => setOpen(false)}
                  >
                    Browse Drugs →
                  </a>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function GlobalSearchModal({
  data,
  watchlistIds = [],
  onClose,
}: BaseProps & {
  onClose: () => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const previousActiveRef = useRef<HTMLElement | null>(null);
  const listboxId = useId();
  const optionPrefix = useId();

  useEffect(() => {
    previousActiveRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const dlg = dialogRef.current;
    if (dlg && !dlg.open) dlg.showModal();
  }, []);

  function handleClose() {
    const prev = previousActiveRef.current;
    onClose();
    if (prev && typeof requestAnimationFrame !== "undefined") {
      requestAnimationFrame(() => prev.focus());
    }
  }

  const results = useMemo(
    () =>
      searchWorkspace(data, query, {
        watchlistIds,
        maxCompanies: 6,
        maxDrugs: 6,
        maxTrials: 4,
      }),
    [data, query, watchlistIds],
  );

  const flatIndexById = useMemo(() => {
    const m = new Map<string, number>();
    results.flat.forEach((item, i) => m.set(item.id, i));
    return m;
  }, [results.flat]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  function selectItem(item: SearchResultItem) {
    onClose();
    router.push(item.href);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (isEscapeKey(e)) {
      e.preventDefault();
      handleClose();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (results.flat.length) {
        setActiveIndex((prev) => (prev + 1) % results.flat.length);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (results.flat.length) {
        setActiveIndex(
          (prev) => (prev - 1 + results.flat.length) % results.flat.length,
        );
      }
    } else if (e.key === "Enter" && results.flat.length > 0) {
      e.preventDefault();
      selectItem(results.flat[activeIndex] ?? results.flat[0]);
    }
  }

  const exactDrugLead =
    results.drugs[0] &&
    results.drugs[0].score >= 950 &&
    (!results.companies[0] || results.companies[0].score < 1000);

  return (
    <dialog
      ref={dialogRef}
      className="ws-search-modal"
      onClose={handleClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) handleClose();
      }}
    >
      <div className="ws-search-modal-bar">
        <Icon name="search" size={18} />
        <input
          autoFocus
          type="text"
          role="combobox"
          aria-label="Search companies, tickers or drugs"
          aria-expanded="true"
          aria-controls={listboxId}
          aria-activedescendant={
            results.flat[activeIndex] ? `${optionPrefix}-${activeIndex}` : undefined
          }
          placeholder="Search companies, tickers or drugs"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          onKeyUp={(e) => {
            if (isEscapeKey(e)) {
              handleClose();
            }
          }}
          autoComplete="off"
          spellCheck={false}
        />
        <button type="button" className="ws-icon-btn" onClick={handleClose} aria-label="Close search">
          <Icon name="close" size={17} />
        </button>
      </div>
      <div
        id={listboxId}
        className="ws-search-modal-list"
        role="listbox"
        aria-label="Search results"
      >
        {!data ? (
          <p className="ws-search-empty">Loading research index…</p>
        ) : results.flat.length === 0 ? (
          <p className="ws-search-empty">
            No matching companies, drugs, or trials for “{query.trim()}”.
          </p>
        ) : (
          <>
            {exactDrugLead ? (
              <>
                <GroupList
                  title="Drugs"
                  items={results.drugs}
                  flatIndexById={flatIndexById}
                  activeIndex={activeIndex}
                  setActiveIndex={setActiveIndex}
                  onSelect={selectItem}
                  optionIdPrefix={optionPrefix}
                />
                <GroupList
                  title="Companies"
                  items={results.companies}
                  flatIndexById={flatIndexById}
                  activeIndex={activeIndex}
                  setActiveIndex={setActiveIndex}
                  onSelect={selectItem}
                  optionIdPrefix={optionPrefix}
                />
              </>
            ) : (
              <>
                <GroupList
                  title={query.trim() ? "Companies" : "Quick jump"}
                  items={results.companies}
                  flatIndexById={flatIndexById}
                  activeIndex={activeIndex}
                  setActiveIndex={setActiveIndex}
                  onSelect={selectItem}
                  optionIdPrefix={optionPrefix}
                />
                <GroupList
                  title="Drugs"
                  items={results.drugs}
                  flatIndexById={flatIndexById}
                  activeIndex={activeIndex}
                  setActiveIndex={setActiveIndex}
                  onSelect={selectItem}
                  optionIdPrefix={optionPrefix}
                />
              </>
            )}
            <GroupList
              title="Trials"
              items={results.trials}
              flatIndexById={flatIndexById}
              activeIndex={activeIndex}
              setActiveIndex={setActiveIndex}
              onSelect={selectItem}
              optionIdPrefix={optionPrefix}
            />
          </>
        )}
      </div>
      <div className="ws-search-footer">
        <span>↑↓ Navigate · Enter Open · Esc Close</span>
        {query.trim() && (
          <a
            href={
              "/workspace?" +
              new URLSearchParams({ view: "drugs", q: query.trim() }).toString()
            }
            onClick={onClose}
          >
            All drug matches →
          </a>
        )}
      </div>
    </dialog>
  );
}

export function humanizeCodeFallback(raw: string): string {
  const cleaned = raw.trim().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
  if (!cleaned) return "Not specified";
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export function formatOcfMethod(method?: string | null): string {
  if (!method) return "Not reported";
  const map: Record<string, string> = {
    ytd_diff_9m_6m: "Derived from Q3 − Q2 SEC 10-Q",
    ytd_diff_6m_3m: "Derived from Q2 − Q1 SEC 10-Q",
    ytd_diff_12m_9m: "Derived from FY − 9M SEC filings",
    direct_q: "Reported quarterly SEC 10-Q",
    standalone_q: "Reported quarterly SEC 10-Q",
    sec_10q: "Reported quarterly SEC 10-Q",
    annual_div4: "Annual OCF ÷ 4 proxy (unverified quarterly)",
    annual_div4_proxy: "Annual OCF ÷ 4 proxy (unverified quarterly)",
    stale_standalone_ocf: "Excluded — latest SEC quarter older than 180 days",
    unavailable: "Unavailable",
  };
  return map[method] ?? humanizeCodeFallback(method);
}

export function formatModelStatusLabel(status?: string | null): string {
  if (!status) return "Unavailable";
  const map: Record<string, string> = {
    completed: "Active simulation",
    unverified_pipeline_rights: "Unverified pipeline rights",
    no_active_programs: "No active programs",
    stale_cash: "Paused — stale cash (>180d)",
    unavailable_cash: "Paused — cash unavailable",
    uncertain_cash_basis: "Paused — cash basis unclear",
    data_anomaly: "Paused — data anomaly",
    not_covered: "Not covered",
  };
  return map[status] ?? humanizeCodeFallback(status);
}

export function formatModelStatusExplanation(
  status?: string | null,
  rawReason?: string | null,
): string {
  const map: Record<string, string> = {
    completed: "Clinical pipeline simulation is active using verified inputs.",
    unverified_pipeline_rights:
      "Pipeline excluded from default valuation — economic ownership splits are not verified in SEC filings.",
    no_active_programs:
      "No active, deduplicated interventional programs are indexed for this company.",
    stale_cash:
      "Simulation paused because the latest SEC cash filing is older than 180 days.",
    unavailable_cash:
      "Simulation paused because a verified SEC cash balance is unavailable.",
    uncertain_cash_basis:
      "Simulation paused because it is unclear whether reported cash includes restricted cash.",
    data_anomaly:
      "Simulation paused after detecting an input anomaly requiring review.",
    not_covered:
      "This company is not currently covered by the pipeline simulator.",
  };
  if (status && map[status]) return map[status];
  if (rawReason && rawReason.trim()) {
    return rawReason
      .replace(/\bunverified_pipeline_rights\b/g, "unverified pipeline rights")
      .replace(/\bno_active_programs\b/g, "no active programs")
      .replace(/\bstale_cash\b/g, "stale cash (>180d)")
      .replace(/\bunavailable_cash\b/g, "unavailable cash")
      .replace(/\buncertain_cash_basis\b/g, "unclear cash basis")
      .replace(/\bpartial_component_only\b/g, "partial debt line items only");
  }
  return "Required inputs are unavailable or excluded from default valuation.";
}

export function formatSharesKind(kind?: string | null): string {
  if (!kind) return "Shares";
  const map: Record<string, string> = {
    CommonOutstanding: "Basic shares",
    BasicShares: "Basic shares",
    WeightedAverageBasic: "Basic shares",
    DilutedShares: "Diluted shares",
    WeightedAverageDiluted: "Diluted shares",
    Diluted: "Diluted shares",
  };
  return map[kind] ?? humanizeCodeFallback(kind);
}

export function formatDebtCompleteness(completeness?: string | null): string {
  if (!completeness) return "Debt completeness not disclosed";
  const map: Record<string, string> = {
    complete: "Complete SEC total debt",
    verified_zero: "Verified $0 debt",
    partial_component_only:
      "Partial debt line items only (no verified total; excluded from default valuation)",
    partial_lt_only:
      "Long-term debt only — short-term debt missing (excluded from default valuation)",
    partial_st_only:
      "Short-term debt only — long-term debt missing (excluded from default valuation)",
    unavailable: "Debt not disclosed",
    unknown: "Debt completeness unknown",
  };
  return map[completeness] ?? humanizeCodeFallback(completeness);
}

export function formatDebtVerificationTier(tier?: string | null): string {
  if (!tier) return "Unclassified";
  const map: Record<string, string> = {
    EXPLICIT_ZERO_DEBT: "Explicit $0 Debt (Filing)",
    VERIFIED_EXPLICIT_ZERO: "Explicit $0 Debt (Filing)",
    RECONCILED_ZERO_DEBT: "Reconciled $0 Debt (BS)",
    VERIFIED_RECONCILED_ZERO: "Reconciled $0 Debt (BS)",
    NO_MATERIAL_DEBT_IDENTIFIED: "No Material Debt Identified (≤2% Mkt Cap)",
    DEBT_UPPER_BOUND_ONLY: "Debt Upper Bound Only (>2% Mkt Cap)",
    VERIFIED_POSITIVE_DEBT: "Verified Positive Debt",
    UNKNOWN_DEBT: "Unknown Debt",
    UNKNOWN: "Unknown Debt",
    STALE: "Stale Debt (>180d)",
    CONFLICTED: "Conflicted Debt Disclosure",
  };
  return map[tier] ?? humanizeCodeFallback(tier);
}

export function formatCatalystKind(kind?: string | null): string {
  if (!kind) return "Milestone";
  const map: Record<string, string> = {
    primary_completion: "Primary completion",
    expected_readout: "Expected data readout",
    company_guided: "Company-guided catalyst",
    regulatory_decision: "Regulatory decision",
    fda_approval: "FDA approval",
    actual_completed: "Completed study",
  };
  return map[kind] ?? humanizeCodeFallback(kind);
}

export function formatInstrumentLabel(instrument?: string | null): string {
  if (!instrument) return "Equity Follow-On";
  const map: Record<string, string> = {
    equity_follow_on: "Equity Follow-On",
    atm: "ATM Facility",
    convertible: "Convertible Note",
  };
  return map[instrument] ?? humanizeCodeFallback(instrument);
}

export function formatCashBasisLabel(basis?: string | null): string {
  if (!basis) return "";
  const map: Record<string, string> = {
    unrestricted_reported: "unrestricted",
    includes_restricted: "incl. restricted",
    unknown: "basis unclear",
    unavailable: "unavailable",
  };
  return map[basis] ?? humanizeCodeFallback(basis);
}

export function humanizeSuppressionReason(reason: string): string {
  return reason
    .replace(/\bpartial_st_only\b/g, "short-term debt only")
    .replace(/\bpartial_lt_only\b/g, "long-term debt only")
    .replace(/\bpartial_component_only\b/g, "partial debt line items only")
    .replace(/\bunverified_pipeline_rights\b/g, "unverified pipeline rights")
    .replace(/\bno_active_programs\b/g, "no active programs")
    .replace(/\bstale_cash\b/g, "stale cash (>180d)")
    .replace(/\bunavailable_cash\b/g, "unavailable cash")
    .replace(/\buncertain_cash_basis\b/g, "unclear cash basis")
    .replace(/\bCommonOutstanding\b/g, "basic shares");
}

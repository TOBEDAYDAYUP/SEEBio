import { existsSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { BoundedVersionedCache } from "./cache.ts";
import { getDatabaseFileSignature, getPooledResearchDatabase } from "./sqlite.ts";

export type BacktestMode = "PUBLIC_INFORMATION_AS_OF" | "SYSTEM_KNOWLEDGE_AS_OF";

export type PitFactRecord = {
  factId: string;
  entityId: string;
  fieldName: string;
  originalValue: string | null;
  normalizedValue: string | null;
  unit: string | null;
  currency: string | null;
  sourceId: string;
  sourceUrl: string | null;
  sourceDocumentId: string | null;
  sourcePublishedAt: string | null;
  effectiveAt: string;
  discoveredAt: string;
  ingestedAt: string;
  validFrom: string;
  validTo: string | null;
  confidence: number | null;
  extractionMethod: string;
  parserVersion: string;
  verificationStatus: string;
  historyMode?: string;
  retrievedAt?: string | null;
};

export type CapitalInstrumentRecord = {
  securityId: string;
  ticker: string;
  instrumentType: string;
  units: number | null;
  exercisePrice: number | null;
  conversionPrice: number | null;
  conversionRatio: number | null;
  principalUsd: number | null;
  expirationDate: string | null;
  sourceFilingAccn: string | null;
  sourceUrl: string | null;
  effectiveDate: string | null;
  status: string;
  evidenceNote: string | null;
};

export type EconomicRightsEvidenceRecord = {
  evidenceId: string;
  ticker: string;
  drugName: string | null;
  canonicalAsset: string | null;
  partner: string | null;
  agreementType: string | null;
  territory: string | null;
  royaltyDisclosure: string | null;
  economicShare: number | null;
  costShare: number | null;
  verificationTier: string;
  reviewStatus: string;
  sourceUrl: string | null;
  accessionNumber: string | null;
  filingDate: string | null;
  form: string | null;
  excerpt: string | null;
};

export type HistoricalOutcomeRecord = {
  outcomeId: string;
  ticker: string | null;
  drugName: string | null;
  indication: string | null;
  nctId: string | null;
  outcomeType: string;
  announcementDate: string | null;
  sourceType: string;
  sourceUrl: string | null;
  evidenceText: string | null;
  labelDefinition: string;
};

export type PitRelationshipRecord = {
  relId: string;
  sourceEntityId: string;
  targetEntityId: string;
  targetName: string | null;
  relationshipType: string;
  economicShare: number | null;
  costShare: number | null;
  territory: string | null;
  evidenceText: string | null;
  sourceUrl: string | null;
  accessionNumber: string | null;
  effectiveDate: string | null;
  confidence: number | null;
  reviewStatus: string;
  lastVerifiedAt: string;
};

export type SourceRegistryRecord = {
  sourceId: string;
  name: string;
  category: string;
  baseUrl: string;
  refreshCadence: string;
  freeAccess: boolean;
  commercialUseAllowed: string;
  redistributionRights: string;
  attributionRequired: boolean;
  rateLimitNote: string | null;
  latencyNote: string | null;
  adapterStatus: string;
  lastCheckedAt: string;
  notes: string | null;
};

function defaultPitPath() {
  return path.join(process.cwd(), "database", "pit.sqlite");
}

const _pitBoundsCache = new BoundedVersionedCache<{ min_eff: string | null; min_disc: string | null }>(
  "pit_facts_bounds",
  { maxEntries: 4, ttlMs: 300_000 },
);

function openPitReadOnly(dbPath = defaultPitPath()): { db: DatabaseSync; pooled: boolean } | null {
  if (dbPath === defaultPitPath()) {
    const p = getPooledResearchDatabase("pit.sqlite");
    return p ? { db: p.db, pooled: true } : null;
  }
  if (!existsSync(dbPath)) return null;
  return { db: new DatabaseSync(dbPath, { readOnly: true }), pooled: false };
}

function withPitReadOnly<T>(dbPath: string | undefined, fallback: T, fn: (db: DatabaseSync, resolvedPath: string) => T): T {
  const resolved = dbPath ?? defaultPitPath();
  const handle = openPitReadOnly(resolved);
  if (!handle) return fallback;
  try {
    return fn(handle.db, resolved);
  } finally {
    if (!handle.pooled) handle.db.close();
  }
}

export function getEntityByTicker(ticker: string, dbPath?: string) {
  const handle = openPitReadOnly(dbPath ?? defaultPitPath());
  if (!handle) return { available: false as const, entity: null, aliases: [] as Record<string, unknown>[] };
  const db = handle.db;
  try {
    const clean = ticker.trim().toUpperCase();
    const row = db
      .prepare(
        "SELECT * FROM canonical_entities WHERE entity_type = 'issuer' AND upper(ticker) = ? LIMIT 1",
      )
      .get(clean) as Record<string, unknown> | undefined;
    if (!row) return { available: true as const, entity: null, aliases: [] as Record<string, unknown>[] };
    const aliases = db
      .prepare("SELECT alias_type, alias_value, source_url, confidence, verification_status FROM entity_aliases WHERE entity_id = ?")
      .all(String(row.entity_id)) as Record<string, unknown>[];
    return {
      available: true as const,
      entity: {
        entityId: String(row.entity_id),
        entityType: String(row.entity_type),
        canonicalName: String(row.canonical_name),
        ticker: row.ticker ? String(row.ticker) : null,
        cik: row.cik !== null && row.cik !== undefined ? Number(row.cik) : null,
        exchange: row.exchange ? String(row.exchange) : null,
        status: String(row.status),
      },
      aliases,
    };
  } finally {
    if (!handle.pooled) handle.db.close();
  }
}

export function getPitFactsAsOf(
  tickerOrEntityId: string,
  asOfIso?: string | null,
  dbPath?: string,
  backtestMode: BacktestMode = "PUBLIC_INFORMATION_AS_OF",
) {
  const resolvedPath = dbPath ?? defaultPitPath();
  const handle = openPitReadOnly(resolvedPath);
  if (!handle) {
    return {
      available: false as const,
      entityId: null,
      asOf: asOfIso || null,
      backtestMode,
      historicalCoverageGap: true,
      snapshotCaptureGap: true,
      earliestEffectiveDate: null,
      earliestDiscoveredDate: null,
      facts: [] as PitFactRecord[],
    };
  }
  const db = handle.db;
  try {
    const raw = tickerOrEntityId.trim();
    const entityId = raw.startsWith("ent:")
      ? raw
      : `ent:issuer:${raw.toUpperCase()}`;

    const boundsSig = getDatabaseFileSignature(resolvedPath);
    let bounds = _pitBoundsCache.get(resolvedPath, boundsSig);
    if (!bounds) {
      bounds = db
        .prepare("SELECT min(effective_at) AS min_eff, min(discovered_at) AS min_disc FROM pit_facts")
        .get() as { min_eff: string | null; min_disc: string | null };
      _pitBoundsCache.set(resolvedPath, bounds, boundsSig);
    }

    const earliestEffectiveDate = bounds?.min_eff ? String(bounds.min_eff).slice(0, 10) : null;
    const earliestDiscoveredDate = bounds?.min_disc ? String(bounds.min_disc).slice(0, 10) : null;

    const cleanAsOf =
      asOfIso && /^\d{4}-\d{2}-\d{2}$/.test(asOfIso.trim().slice(0, 10))
        ? asOfIso.trim().slice(0, 10)
        : null;

    const rows = cleanAsOf
      ? backtestMode === "SYSTEM_KNOWLEDGE_AS_OF"
        ? (db
            .prepare(
              `SELECT * FROM pit_facts
               WHERE entity_id = ?
                 AND substr(discovered_at, 1, 10) <= ?
                 AND substr(effective_at, 1, 10) <= ?
               ORDER BY field_name, effective_at DESC, discovered_at DESC`,
            )
            .all(entityId, cleanAsOf, cleanAsOf) as Record<string, unknown>[])
        : (db
            .prepare(
              `SELECT * FROM pit_facts
               WHERE entity_id = ?
                 AND substr(effective_at, 1, 10) <= ?
                 AND (source_published_at IS NULL OR substr(source_published_at, 1, 10) <= ?)
                 AND substr(valid_from, 1, 10) <= ?
                 AND (valid_to IS NULL OR substr(valid_to, 1, 10) > ?)
               ORDER BY field_name, effective_at DESC, discovered_at DESC`,
            )
            .all(entityId, cleanAsOf, cleanAsOf, cleanAsOf, cleanAsOf) as Record<
            string,
            unknown
          >[])
      : (db
          .prepare(
            `SELECT * FROM pit_facts
             WHERE entity_id = ?
             ORDER BY field_name, effective_at DESC, discovered_at DESC`,
          )
          .all(entityId) as Record<string, unknown>[]);

    const facts: PitFactRecord[] = rows.map((r) => ({
      factId: String(r.fact_id),
      entityId: String(r.entity_id),
      fieldName: String(r.field_name),
      originalValue: r.original_value === null ? null : String(r.original_value),
      normalizedValue: r.normalized_value === null ? null : String(r.normalized_value),
      unit: r.unit === null ? null : String(r.unit),
      currency: r.currency === null ? null : String(r.currency),
      sourceId: String(r.source_id),
      sourceUrl: r.source_url === null ? null : String(r.source_url),
      sourceDocumentId: r.source_document_id === null ? null : String(r.source_document_id),
      sourcePublishedAt: r.source_published_at === null ? null : String(r.source_published_at),
      effectiveAt: String(r.effective_at),
      discoveredAt: String(r.discovered_at),
      ingestedAt: String(r.ingested_at),
      validFrom: String(r.valid_from),
      validTo: r.valid_to === null ? null : String(r.valid_to),
      confidence: r.confidence === null ? null : Number(r.confidence),
      extractionMethod: String(r.extraction_method),
      parserVersion: String(r.parser_version),
      verificationStatus: String(r.verification_status),
      historyMode: r.history_mode ? String(r.history_mode) : "LIVE_CAPTURED",
      retrievedAt: r.retrieved_at ? String(r.retrieved_at) : null,
    }));

    const historicalCoverageGap = Boolean(
      cleanAsOf && (!earliestEffectiveDate || cleanAsOf < earliestEffectiveDate || facts.length === 0),
    );
    const snapshotCaptureGap = Boolean(
      cleanAsOf && (!earliestDiscoveredDate || cleanAsOf < earliestDiscoveredDate),
    );

    return {
      available: true as const,
      entityId,
      asOf: cleanAsOf,
      backtestMode,
      historicalCoverageGap,
      snapshotCaptureGap,
      earliestEffectiveDate,
      earliestDiscoveredDate,
      facts,
    };
  } finally {
    if (!handle.pooled) handle.db.close();
  }
}

export function getEntityRelationshipsByTicker(
  ticker: string,
  relationshipType?: string,
  dbPath?: string,
) {
  const _pitHandle = openPitReadOnly(dbPath);
  const db = _pitHandle?.db ?? null;
  if (!db) return { available: false as const, relationships: [] as PitRelationshipRecord[] };
  try {
    const entityId = `ent:issuer:${ticker.trim().toUpperCase()}`;
    const sql = relationshipType
      ? `SELECT r.*, e.canonical_name AS target_name
         FROM entity_relationships r
         LEFT JOIN canonical_entities e ON e.entity_id = r.target_entity_id
         WHERE r.source_entity_id = ? AND r.relationship_type = ?
         ORDER BY r.target_entity_id`
      : `SELECT r.*, e.canonical_name AS target_name
         FROM entity_relationships r
         LEFT JOIN canonical_entities e ON e.entity_id = r.target_entity_id
         WHERE r.source_entity_id = ?
         ORDER BY r.relationship_type, r.target_entity_id`;
    const rows = (
      relationshipType
        ? db.prepare(sql).all(entityId, relationshipType)
        : db.prepare(sql).all(entityId)
    ) as Record<string, unknown>[];
    return {
      available: true as const,
      relationships: rows.map((r) => ({
        relId: String(r.rel_id),
        sourceEntityId: String(r.source_entity_id),
        targetEntityId: String(r.target_entity_id),
        targetName: r.target_name === null ? null : String(r.target_name),
        relationshipType: String(r.relationship_type),
        economicShare: r.economic_share === null ? null : Number(r.economic_share),
        costShare: r.cost_share === null ? null : Number(r.cost_share),
        territory: r.territory === null ? null : String(r.territory),
        evidenceText: r.evidence_text === null ? null : String(r.evidence_text),
        sourceUrl: r.source_url === null ? null : String(r.source_url),
        accessionNumber: r.accession_number === null ? null : String(r.accession_number),
        effectiveDate: r.effective_date === null ? null : String(r.effective_date),
        confidence: r.confidence === null ? null : Number(r.confidence),
        reviewStatus: String(r.review_status),
        lastVerifiedAt: String(r.last_verified_at),
      })),
    };
  } finally {
    if (_pitHandle && !_pitHandle.pooled) _pitHandle.db.close();
  }
}

export function getTrialChanges(nctId: string, dbPath?: string) {
  const _pitHandle = openPitReadOnly(dbPath);
  const db = _pitHandle?.db ?? null;
  if (!db) {
    return { available: false as const, nctId: nctId.toUpperCase(), versions: [], diffs: [] };
  }
  try {
    const clean = nctId.trim().toUpperCase();
    const versions = db
      .prepare(
        `SELECT version_id, nct_id, ticker, version_hash, captured_at, source_updated_at,
                status, phase, enrollment, primary_completion_date, completion_certainty, sponsor
         FROM trial_versions WHERE upper(nct_id) = ? ORDER BY captured_at DESC`,
      )
      .all(clean) as Record<string, unknown>[];
    const diffs = db
      .prepare(
        `SELECT diff_id, nct_id, ticker, from_version_hash, to_version_hash, field_name,
                previous_value, current_value, date_shift_days, severity, observed_fact,
                financial_relevance, uncertainty_note, detected_at
         FROM trial_diffs WHERE upper(nct_id) = ? ORDER BY detected_at DESC`,
      )
      .all(clean) as Record<string, unknown>[];
    return { available: true as const, nctId: clean, versions, diffs };
  } finally {
    if (_pitHandle && !_pitHandle.pooled) _pitHandle.db.close();
  }
}

export function getSourceRegistryAndQuality(dbPath?: string) {
  const _pitHandle = openPitReadOnly(dbPath);
  const db = _pitHandle?.db ?? null;
  if (!db) {
    return {
      available: false as const,
      sources: [] as SourceRegistryRecord[],
      quarantineByRule: {} as Record<string, number>,
      quarantineBySeverity: {} as Record<string, number>,
      openQuarantineCount: 0,
      sampleQuarantine: [] as Record<string, unknown>[],
      pitCounts: null,
    };
  }
  try {
    const srcRows = db
      .prepare("SELECT * FROM source_registry ORDER BY category, source_id")
      .all() as Record<string, unknown>[];
    const sources: SourceRegistryRecord[] = srcRows.map((r) => ({
      sourceId: String(r.source_id),
      name: String(r.name),
      category: String(r.category),
      baseUrl: String(r.base_url),
      refreshCadence: String(r.refresh_cadence),
      freeAccess: Number(r.free_access) === 1,
      commercialUseAllowed: String(r.commercial_use_allowed),
      redistributionRights: String(r.redistribution_rights),
      attributionRequired: Number(r.attribution_required) === 1,
      rateLimitNote: r.rate_limit_note === null ? null : String(r.rate_limit_note),
      latencyNote: r.latency_note === null ? null : String(r.latency_note),
      adapterStatus: String(r.adapter_status),
      lastCheckedAt: String(r.last_checked_at),
      notes: r.notes === null ? null : String(r.notes),
    }));

    const byRuleRows = db
      .prepare("SELECT rule_code, count(*) AS cnt FROM data_quality_quarantine WHERE status = 'open' GROUP BY rule_code")
      .all() as { rule_code: string; cnt: number }[];
    const bySevRows = db
      .prepare("SELECT severity, count(*) AS cnt FROM data_quality_quarantine WHERE status = 'open' GROUP BY severity")
      .all() as { severity: string; cnt: number }[];
    const quarantineByRule: Record<string, number> = {};
    for (const r of byRuleRows) quarantineByRule[r.rule_code] = Number(r.cnt);
    const quarantineBySeverity: Record<string, number> = {};
    for (const r of bySevRows) quarantineBySeverity[r.severity] = Number(r.cnt);
    const openQuarantineCount = Object.values(quarantineBySeverity).reduce((a, b) => a + b, 0);

    const sampleQuarantine = db
      .prepare(
        `SELECT quarantine_id, ticker, rule_code, severity, field_name, observed_value, explanation, detected_at
         FROM data_quality_quarantine WHERE status = 'open'
         ORDER BY CASE severity WHEN 'P0' THEN 0 WHEN 'P1' THEN 1 WHEN 'P2' THEN 2 ELSE 3 END, ticker
         LIMIT 25`,
      )
      .all() as Record<string, unknown>[];

    const pitCounts = {
      canonicalEntities: Number((db.prepare("SELECT count(*) AS c FROM canonical_entities").get() as { c: number }).c),
      entityAliases: Number((db.prepare("SELECT count(*) AS c FROM entity_aliases").get() as { c: number }).c),
      entityRelationships: Number((db.prepare("SELECT count(*) AS c FROM entity_relationships").get() as { c: number }).c),
      verifiedEconomicRights: Number((db.prepare("SELECT count(*) AS c FROM entity_relationships WHERE relationship_type = 'verified_economic_rights'").get() as { c: number }).c),
      pitFacts: Number((db.prepare("SELECT count(*) AS c FROM pit_facts").get() as { c: number }).c),
      trialVersions: Number((db.prepare("SELECT count(*) AS c FROM trial_versions").get() as { c: number }).c),
      trialDiffs: Number((db.prepare("SELECT count(*) AS c FROM trial_diffs").get() as { c: number }).c),
    };

    return {
      available: true as const,
      sources,
      quarantineByRule,
      quarantineBySeverity,
      openQuarantineCount,
      sampleQuarantine,
      pitCounts,
    };
  } finally {
    if (_pitHandle && !_pitHandle.pooled) _pitHandle.db.close();
  }
}

export function getCapitalStructureInstruments(ticker: string, dbPath?: string) {
  const _pitHandle = openPitReadOnly(dbPath);
  const db = _pitHandle?.db ?? null;
  if (!db) return { available: false as const, instruments: [] as CapitalInstrumentRecord[] };
  try {
    const hasTable = db
      .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='capital_structure_instruments'")
      .get();
    if (!hasTable) return { available: false as const, instruments: [] as CapitalInstrumentRecord[] };
    const rows = db
      .prepare(
        `SELECT security_id, ticker, instrument_type, units, exercise_price, conversion_price,
                conversion_ratio, principal_usd, expiration_date, source_filing_accn,
                source_url, effective_date, status, evidence_note
         FROM capital_structure_instruments
         WHERE upper(ticker) = ?
         ORDER BY instrument_type, effective_date DESC`,
      )
      .all(ticker.trim().toUpperCase()) as Record<string, unknown>[];
    return {
      available: true as const,
      instruments: rows.map((r) => ({
        securityId: String(r.security_id),
        ticker: String(r.ticker),
        instrumentType: String(r.instrument_type),
        units: r.units === null ? null : Number(r.units),
        exercisePrice: r.exercise_price === null ? null : Number(r.exercise_price),
        conversionPrice: r.conversion_price === null ? null : Number(r.conversion_price),
        conversionRatio: r.conversion_ratio === null ? null : Number(r.conversion_ratio),
        principalUsd: r.principal_usd === null ? null : Number(r.principal_usd),
        expirationDate: r.expiration_date === null ? null : String(r.expiration_date),
        sourceFilingAccn: r.source_filing_accn === null ? null : String(r.source_filing_accn),
        sourceUrl: r.source_url === null ? null : String(r.source_url),
        effectiveDate: r.effective_date === null ? null : String(r.effective_date),
        status: String(r.status),
        evidenceNote: r.evidence_note === null ? null : String(r.evidence_note),
      })),
    };
  } finally {
    if (_pitHandle && !_pitHandle.pooled) _pitHandle.db.close();
  }
}

export function getEconomicRightsEvidence(ticker: string, dbPath?: string) {
  const _pitHandle = openPitReadOnly(dbPath);
  const db = _pitHandle?.db ?? null;
  if (!db) return { available: false as const, evidence: [] as EconomicRightsEvidenceRecord[] };
  try {
    const hasTable = db
      .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='economic_rights_evidence'")
      .get();
    if (!hasTable) return { available: false as const, evidence: [] as EconomicRightsEvidenceRecord[] };
    const rows = db
      .prepare(
        `SELECT evidence_id, ticker, drug_name, canonical_asset, partner, agreement_type,
                territory, royalty_disclosure, economic_share, cost_share, verification_tier,
                review_status, source_url, accession_number, filing_date, form, excerpt
         FROM economic_rights_evidence
         WHERE upper(ticker) = ?
         ORDER BY CASE verification_tier
           WHEN 'TIER_A_EXECUTED_VERIFIED' THEN 0
           WHEN 'TIER_B_REGULATORY_FILING' THEN 1
           WHEN 'TIER_C_COMPANY_DISCLOSED' THEN 2
           WHEN 'TIER_D_INFERRED' THEN 3
           ELSE 4 END, filing_date DESC`,
      )
      .all(ticker.trim().toUpperCase()) as Record<string, unknown>[];
    return {
      available: true as const,
      evidence: rows.map((r) => ({
        evidenceId: String(r.evidence_id),
        ticker: String(r.ticker),
        drugName: r.drug_name === null ? null : String(r.drug_name),
        canonicalAsset: r.canonical_asset === null ? null : String(r.canonical_asset),
        partner: r.partner === null ? null : String(r.partner),
        agreementType: r.agreement_type === null ? null : String(r.agreement_type),
        territory: r.territory === null ? null : String(r.territory),
        royaltyDisclosure: r.royalty_disclosure === null ? null : String(r.royalty_disclosure),
        economicShare: r.economic_share === null ? null : Number(r.economic_share),
        costShare: r.cost_share === null ? null : Number(r.cost_share),
        verificationTier: String(r.verification_tier),
        reviewStatus: String(r.review_status),
        sourceUrl: r.source_url === null ? null : String(r.source_url),
        accessionNumber: r.accession_number === null ? null : String(r.accession_number),
        filingDate: r.filing_date === null ? null : String(r.filing_date),
        form: r.form === null ? null : String(r.form),
        excerpt: r.excerpt === null ? null : String(r.excerpt),
      })),
    };
  } finally {
    if (_pitHandle && !_pitHandle.pooled) _pitHandle.db.close();
  }
}

export function getHistoricalOutcomes(ticker?: string, limit = 100, dbPath?: string) {
  const _pitHandle = openPitReadOnly(dbPath);
  const db = _pitHandle?.db ?? null;
  if (!db) return { available: false as const, outcomes: [] as HistoricalOutcomeRecord[] };
  try {
    const hasTable = db
      .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='historical_clinical_outcomes'")
      .get();
    if (!hasTable) return { available: false as const, outcomes: [] as HistoricalOutcomeRecord[] };
    const safeLimit = Math.max(1, Math.min(500, Number(limit) || 100));
    const rows = (
      ticker
        ? db
            .prepare(
              `SELECT outcome_id, ticker, drug_name, indication, nct_id, outcome_type,
                      announcement_date, source_type, source_url, evidence_text, label_definition
               FROM historical_clinical_outcomes
               WHERE upper(ticker) = ?
               ORDER BY announcement_date DESC LIMIT ${safeLimit}`,
            )
            .all(ticker.trim().toUpperCase())
        : db
            .prepare(
              `SELECT outcome_id, ticker, drug_name, indication, nct_id, outcome_type,
                      announcement_date, source_type, source_url, evidence_text, label_definition
               FROM historical_clinical_outcomes
               ORDER BY announcement_date DESC LIMIT ${safeLimit}`,
            )
            .all()
    ) as Record<string, unknown>[];
    return {
      available: true as const,
      outcomes: rows.map((r) => ({
        outcomeId: String(r.outcome_id),
        ticker: r.ticker === null ? null : String(r.ticker),
        drugName: r.drug_name === null ? null : String(r.drug_name),
        indication: r.indication === null ? null : String(r.indication),
        nctId: r.nct_id === null ? null : String(r.nct_id),
        outcomeType: String(r.outcome_type),
        announcementDate: r.announcement_date === null ? null : String(r.announcement_date),
        sourceType: String(r.source_type),
        sourceUrl: r.source_url === null ? null : String(r.source_url),
        evidenceText: r.evidence_text === null ? null : String(r.evidence_text),
        labelDefinition: String(r.label_definition),
      })),
    };
  } finally {
    if (_pitHandle && !_pitHandle.pooled) _pitHandle.db.close();
  }
}

export type RegionalRightDbRecord = {
  rightId: string;
  agreementId: string;
  drugId: string;
  indicationId: string;
  territoryId: string;
  territoryCode: string;
  territoryDisplay: string;
  rightsHolder: string;
  counterparty: string | null;
  interestType: string;
  revenueBasis: string | null;
  costBasis: string | null;
  exclusivity: string | null;
  effectiveDate: string | null;
  terminationDate: string | null;
  precedenceRank: number;
  reportingCurrency: string;
  sourceDocument: string | null;
  sourceSection: string | null;
  evidence: string | null;
  verificationStatus: string;
  confidence: number | null;
  profitSharePct: number | null;
  profitDisclosure: string | null;
  costSharePct: number | null;
  costDisclosure: string | null;
  canonicalDrugId: string;
  drugAliases: string[];
  activeIngredients: string[];
  royaltyTiers: Array<{
    salesFloorUsd: number;
    salesCeilingUsd: number | null;
    rateLowPct: number | null;
    rateHighPct: number | null;
    rateLabel: string | null;
    disclosureStatus: string;
  }>;
  sourceUrl: string | null;
  milestones: Array<{
    milestoneType: string;
    direction: string;
    amountUsd: number | null;
    description: string | null;
    disclosureStatus: string;
  }>;
};

export function getRegionalEconomicsByTicker(ticker: string, dbPath?: string) {
  const _pitHandle = openPitReadOnly(dbPath);
  const db = _pitHandle?.db ?? null;
  if (!db) return { available: false as const, rights: [] as RegionalRightDbRecord[] };
  try {
    const hasTable = db
      .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='economic_rights'")
      .get();
    if (!hasTable) return { available: false as const, rights: [] as RegionalRightDbRecord[] };
    const clean = ticker.trim().toUpperCase();
    const rows = db
      .prepare(
        `SELECT r.right_id, r.agreement_id, r.drug_id, r.indication_id, r.territory_id,
                t.territory_code, t.display_name AS territory_display,
                r.rights_holder_id, r.counterparty_id, r.economic_interest_type,
                r.revenue_basis, r.cost_basis, r.exclusivity, r.effective_date,
                r.termination_date, r.precedence_rank, r.reporting_currency,
                r.source_document, r.source_section, r.evidence, r.verification_status, r.confidence,
                a.source_url, a.ticker AS agr_ticker
         FROM economic_rights r
         JOIN economic_agreements a ON a.agreement_id = r.agreement_id
         JOIN economic_territories t ON t.territory_id = r.territory_id
         WHERE upper(a.ticker) = ?
         ORDER BY r.drug_id, r.precedence_rank DESC, t.territory_code`,
      )
      .all(clean) as Record<string, unknown>[];

    const drugAliasCache = new Map<string, { canonicalDrugId: string; aliases: string[]; ingredients: string[] }>();
    const lookupDrugMeta = (drugId: string) => {
      const key = drugId.trim().toLowerCase();
      if (drugAliasCache.has(key)) return drugAliasCache.get(key)!;
      const ent = db
        .prepare(
          `SELECT e.entity_id, e.canonical_name
           FROM canonical_entities e
           WHERE e.entity_type = 'drug'
             AND (lower(e.canonical_name) = ? OR lower(e.entity_id) = ? OR EXISTS (
               SELECT 1 FROM entity_aliases a WHERE a.entity_id = e.entity_id AND lower(a.alias_value) = ?
             ))
           LIMIT 1`,
        )
        .get(key, `ent:drug:${key}`, key) as { entity_id: string; canonical_name: string } | undefined;
      let meta = { canonicalDrugId: drugId, aliases: [drugId], ingredients: [drugId] };
      if (ent) {
        const alRows = db
          .prepare("SELECT alias_type, alias_value FROM entity_aliases WHERE entity_id = ?")
          .all(ent.entity_id) as { alias_type: string; alias_value: string }[];
        const alSet = new Set<string>([drugId, ent.canonical_name]);
        const ingSet = new Set<string>([ent.canonical_name]);
        for (const a of alRows) {
          if (a.alias_value) {
            alSet.add(a.alias_value);
            if (a.alias_type === "active_ingredient" || a.alias_type === "generic" || a.alias_type === "inn") {
              ingSet.add(a.alias_value);
            }
          }
        }
        meta = {
          canonicalDrugId: ent.entity_id,
          aliases: [...alSet],
          ingredients: [...ingSet],
        };
      }
      drugAliasCache.set(key, meta);
      return meta;
    };

    const out: RegionalRightDbRecord[] = rows.map((r) => {
      const rid = String(r.right_id);
      const aid = String(r.agreement_id);
      const drugMeta = lookupDrugMeta(String(r.drug_id));
      const ps = db
        .prepare("SELECT holder_share_pct, disclosure_status FROM economic_profit_sharing WHERE right_id = ? LIMIT 1")
        .get(rid) as Record<string, unknown> | undefined;
      const cs = db
        .prepare("SELECT holder_share_pct, disclosure_status FROM economic_cost_sharing WHERE right_id = ? LIMIT 1")
        .get(rid) as Record<string, unknown> | undefined;
      const tiers = db
        .prepare(
          "SELECT sales_floor_usd, sales_ceiling_usd, rate_low_pct, rate_high_pct, rate_label, disclosure_status FROM economic_royalty_tiers WHERE right_id = ? ORDER BY tier_order ASC",
        )
        .all(rid) as Record<string, unknown>[];
      const mss = db
        .prepare(
          "SELECT milestone_type, direction, milestone_amount_usd, description, disclosure_status FROM economic_milestones WHERE agreement_id = ? AND (right_id = ? OR right_id IS NULL)",
        )
        .all(aid, rid) as Record<string, unknown>[];
      return {
        rightId: rid,
        agreementId: aid,
        drugId: String(r.drug_id),
        indicationId: String(r.indication_id),
        territoryId: String(r.territory_id),
        territoryCode: String(r.territory_code),
        territoryDisplay: String(r.territory_display),
        rightsHolder: String(r.rights_holder_id),
        counterparty: r.counterparty_id === null ? null : String(r.counterparty_id),
        interestType: String(r.economic_interest_type),
        revenueBasis: r.revenue_basis === null ? null : String(r.revenue_basis),
        costBasis: r.cost_basis === null ? null : String(r.cost_basis),
        exclusivity: r.exclusivity === null ? null : String(r.exclusivity),
        effectiveDate: r.effective_date === null ? null : String(r.effective_date),
        terminationDate: r.termination_date === null ? null : String(r.termination_date),
        precedenceRank: Number(r.precedence_rank ?? 10),
        reportingCurrency: String(r.reporting_currency ?? "USD"),
        sourceDocument: r.source_document === null ? null : String(r.source_document),
        sourceSection: r.source_section === null ? null : String(r.source_section),
        evidence: r.evidence === null ? null : String(r.evidence),
        verificationStatus: String(r.verification_status),
        confidence: r.confidence === null ? null : Number(r.confidence),
        profitSharePct: ps?.holder_share_pct === undefined || ps.holder_share_pct === null ? null : Number(ps.holder_share_pct),
        profitDisclosure: ps?.disclosure_status ? String(ps.disclosure_status) : null,
        costSharePct: cs?.holder_share_pct === undefined || cs.holder_share_pct === null ? null : Number(cs.holder_share_pct),
        costDisclosure: cs?.disclosure_status ? String(cs.disclosure_status) : null,
        canonicalDrugId: drugMeta.canonicalDrugId,
        drugAliases: drugMeta.aliases,
        activeIngredients: drugMeta.ingredients,
        royaltyTiers: tiers.map((t) => ({
          salesFloorUsd: Number(t.sales_floor_usd ?? 0),
          salesCeilingUsd: t.sales_ceiling_usd === null ? null : Number(t.sales_ceiling_usd),
          rateLowPct: t.rate_low_pct === null ? null : Number(t.rate_low_pct),
          rateHighPct: t.rate_high_pct === null ? null : Number(t.rate_high_pct),
          rateLabel: t.rate_label === null ? null : String(t.rate_label),
          disclosureStatus: String(t.disclosure_status),
        })),
        sourceUrl: r.source_url === null ? null : String(r.source_url),
        milestones: mss.map((m) => ({
          milestoneType: String(m.milestone_type),
          direction: String(m.direction),
          amountUsd: m.milestone_amount_usd === null ? null : Number(m.milestone_amount_usd),
          description: m.description === null ? null : String(m.description),
          disclosureStatus: String(m.disclosure_status),
        })),
      };
    });
    return { available: true as const, rights: out };
  } finally {
    if (_pitHandle && !_pitHandle.pooled) _pitHandle.db.close();
  }
}

export function getProductRevenueIntelligence(ticker: string, dbPath?: string) {
  const _pitHandle = openPitReadOnly(dbPath);
  const db = _pitHandle?.db ?? null;
  if (!db) {
    return {
      available: false as const,
      commercialProducts: [],
      observations: [],
      regions: [],
      categories: [],
      restatements: [],
      reconciliations: [],
      lifecycleRecords: [],
      regulatoryMappings: [],
    };
  }
  try {
    const tk = ticker.trim().toUpperCase();
    const hasTbl = (name: string) =>
      Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name));
    if (!hasTbl("commercial_products")) {
      return {
        available: false as const,
        commercialProducts: [],
        observations: [],
        regions: [],
        categories: [],
        restatements: [],
        reconciliations: [],
        lifecycleRecords: [],
        regulatoryMappings: [],
      };
    }

    const commercialProducts = (
      db.prepare("SELECT product_id, brand_name, active_ingredient, drug_id, is_biologic, first_seen_period, last_seen_period FROM commercial_products WHERE upper(ticker)=? ORDER BY brand_name").all(tk) as Record<string, unknown>[]
    ).map((r) => ({
      productId: String(r.product_id),
      brandName: String(r.brand_name),
      activeIngredient: r.active_ingredient === null ? null : String(r.active_ingredient),
      drugId: r.drug_id === null ? null : String(r.drug_id),
      isBiologic: r.is_biologic === null ? null : Number(r.is_biologic),
      firstSeenPeriod: r.first_seen_period === null ? null : String(r.first_seen_period),
      lastSeenPeriod: r.last_seen_period === null ? null : String(r.last_seen_period),
    }));

    const observations = (
      db.prepare(
        `SELECT observation_id, product_id, drug_id, brand_name, active_ingredient, reporting_period,
                fiscal_year, fiscal_quarter, period_type, revenue_type, geographic_region,
                original_currency, original_unit, reported_value, usd_equivalent,
                filing_form, filing_date, accession_number, source_url, table_name, verification_status
         FROM product_revenue_observations
         WHERE upper(ticker)=? AND is_latest_version=1
         ORDER BY fiscal_year DESC, period_type ASC, usd_equivalent DESC
         LIMIT 600`,
      ).all(tk) as Record<string, unknown>[]
    ).map((r) => ({
      observationId: String(r.observation_id),
      productId: String(r.product_id),
      drugId: r.drug_id === null ? null : String(r.drug_id),
      brandName: String(r.brand_name),
      activeIngredient: r.active_ingredient === null ? null : String(r.active_ingredient),
      reportingPeriod: String(r.reporting_period),
      fiscalYear: Number(r.fiscal_year),
      fiscalQuarter: r.fiscal_quarter === null ? null : String(r.fiscal_quarter),
      periodType: String(r.period_type),
      revenueType: String(r.revenue_type),
      geographicRegion: String(r.geographic_region),
      originalCurrency: String(r.original_currency),
      originalUnit: String(r.original_unit),
      reportedValue: r.reported_value === null ? null : Number(r.reported_value),
      usdEquivalent: r.usd_equivalent === null ? null : Number(r.usd_equivalent),
      filingForm: r.filing_form === null ? null : String(r.filing_form),
      filingDate: r.filing_date === null ? null : String(r.filing_date),
      accessionNumber: r.accession_number === null ? null : String(r.accession_number),
      sourceUrl: r.source_url === null ? null : String(r.source_url),
      tableName: r.table_name === null ? null : String(r.table_name),
      verificationStatus: String(r.verification_status),
    }));

    const regions = (
      db.prepare("SELECT reporting_period, fiscal_year, geographic_region, usd_equivalent, source_url FROM product_revenue_regions WHERE upper(ticker)=? ORDER BY fiscal_year DESC, usd_equivalent DESC LIMIT 120").all(tk) as Record<string, unknown>[]
    ).map((r) => ({
      reportingPeriod: String(r.reporting_period),
      fiscalYear: Number(r.fiscal_year),
      geographicRegion: String(r.geographic_region),
      usdEquivalent: r.usd_equivalent === null ? null : Number(r.usd_equivalent),
      sourceUrl: r.source_url === null ? null : String(r.source_url),
    }));

    const categories = (
      db.prepare("SELECT category_name, reporting_period, fiscal_year, usd_equivalent FROM product_revenue_categories WHERE upper(ticker)=? ORDER BY fiscal_year DESC, usd_equivalent DESC LIMIT 120").all(tk) as Record<string, unknown>[]
    ).map((r) => ({
      categoryName: String(r.category_name),
      reportingPeriod: String(r.reporting_period),
      fiscalYear: Number(r.fiscal_year),
      usdEquivalent: r.usd_equivalent === null ? null : Number(r.usd_equivalent),
    }));

    const restatements = (
      db.prepare("SELECT brand_name, reporting_period, prior_value_usd, revised_value_usd, delta_pct, revised_accn FROM product_sales_restatements WHERE upper(ticker)=? ORDER BY fiscal_year DESC LIMIT 50").all(tk) as Record<string, unknown>[]
    ).map((r) => ({
      brandName: String(r.brand_name),
      reportingPeriod: String(r.reporting_period),
      priorValueUsd: r.prior_value_usd === null ? null : Number(r.prior_value_usd),
      revisedValueUsd: r.revised_value_usd === null ? null : Number(r.revised_value_usd),
      deltaPct: r.delta_pct === null ? null : Number(r.delta_pct),
      revisedAccn: r.revised_accn === null ? null : String(r.revised_accn),
    }));

    const reconciliations = (
      db.prepare("SELECT * FROM product_revenue_reconciliation WHERE upper(ticker)=? ORDER BY fiscal_year DESC").all(tk) as Record<string, unknown>[]
    ).map((r) => ({
      reportingPeriod: String(r.reporting_period),
      fiscalYear: Number(r.fiscal_year),
      totalReportedRevenueUsd: r.total_reported_revenue_usd === null ? null : Number(r.total_reported_revenue_usd),
      recognizedProductRevenueUsd: Number(r.recognized_product_revenue_usd ?? 0),
      allianceRevenueUsd: Number(r.alliance_revenue_usd ?? 0),
      royaltyRevenueUsd: Number(r.royalty_revenue_usd ?? 0),
      collaborationRevenueUsd: Number(r.collaboration_revenue_usd ?? 0),
      otherOperatingRevenueUsd: Number(r.other_operating_revenue_usd ?? 0),
      unallocatedRevenueUsd: Number(r.unallocated_revenue_usd ?? 0),
      globalPartnerSalesMemoUsd: Number(r.global_partner_sales_memo_usd ?? 0),
      reconciliationDiffUsd: Number(r.reconciliation_diff_usd ?? 0),
      productRevenueCoveragePct: r.product_revenue_coverage_pct === null ? null : Number(r.product_revenue_coverage_pct),
      classifiedRevenueCoveragePct: r.classified_revenue_coverage_pct === null ? null : Number(r.classified_revenue_coverage_pct),
      productCount: Number(r.product_count ?? 0),
      reconciliationStatus: String(r.reconciliation_status),
      exceptionNotes: r.exception_notes === null ? null : String(r.exception_notes),
    }));

    const lifecycleRecords = hasTbl("product_lifecycle_records")
      ? (db.prepare("SELECT * FROM product_lifecycle_records WHERE upper(ticker)=? ORDER BY latest_annual_sales_usd DESC").all(tk) as Record<string, unknown>[]).map((r) => ({
          lifecycleId: String(r.lifecycle_id),
          productId: r.product_id === null ? null : String(r.product_id),
          brandName: String(r.brand_name),
          activeIngredient: r.active_ingredient === null ? null : String(r.active_ingredient),
          applicationNumber: r.application_number === null ? null : String(r.application_number),
          applType: r.appl_type === null ? null : String(r.appl_type),
          regulatoryPathway: r.regulatory_pathway === null ? null : String(r.regulatory_pathway),
          isBiologic: r.is_biologic === null ? null : Number(r.is_biologic),
          initialApprovalDate: r.initial_approval_date === null ? null : String(r.initial_approval_date),
          latestAnnualSalesUsd: r.latest_annual_sales_usd === null ? null : Number(r.latest_annual_sales_usd),
          latestSalesYear: r.latest_sales_year === null ? null : Number(r.latest_sales_year),
          historicalYoyGrowthPct: r.historical_yoy_growth_pct === null ? null : Number(r.historical_yoy_growth_pct),
          revenueSharePct: r.revenue_share_pct === null ? null : Number(r.revenue_share_pct),
          patentExpiry: r.patent_expiry === null ? null : String(r.patent_expiry),
          regulatoryExclusivityExpiry: r.regulatory_exclusivity_expiry === null ? null : String(r.regulatory_exclusivity_expiry),
          orphanExclusivityExpiry: r.orphan_exclusivity_expiry === null ? null : String(r.orphan_exclusivity_expiry),
          legalSettlementDate: r.legal_settlement_date === null ? null : String(r.legal_settlement_date),
          expectedCompetitiveEntry: r.expected_competitive_entry === null ? null : String(r.expected_competitive_entry),
          actualCompetitiveEntry: r.actual_competitive_entry === null ? null : String(r.actual_competitive_entry),
          commercialErosionStatus: String(r.commercial_erosion_status),
          knownCompetition: r.known_competition === null ? null : String(r.known_competition),
          commercialPartnership: r.commercial_partnership === null ? null : String(r.commercial_partnership),
          geographicRightsSummary: r.geographic_rights_summary === null ? null : String(r.geographic_rights_summary),
          evidenceSourcesJson: r.evidence_sources_json === null ? null : String(r.evidence_sources_json),
          evidenceConfidence: String(r.evidence_confidence),
        }))
      : [];

    const regulatoryMappings = hasTbl("regulatory_entity_mappings")
      ? (db.prepare("SELECT * FROM regulatory_entity_mappings WHERE upper(ticker)=? ORDER BY product_name LIMIT 200").all(tk) as Record<string, unknown>[]).map((r) => ({
          mappingId: String(r.mapping_id),
          applicationNumber: String(r.application_number),
          applType: r.appl_type === null ? null : String(r.appl_type),
          regulatoryPathway: r.regulatory_pathway === null ? null : String(r.regulatory_pathway),
          productName: String(r.product_name),
          activeIngredient: r.active_ingredient === null ? null : String(r.active_ingredient),
          sourceCatalog: String(r.source_catalog),
          fdaApplicant: r.fda_applicant === null ? null : String(r.fda_applicant),
          marketingAuthorizationHolder: r.marketing_authorization_holder === null ? null : String(r.marketing_authorization_holder),
          drugDeveloper: r.drug_developer === null ? null : String(r.drug_developer),
          commercialPartner: r.commercial_partner === null ? null : String(r.commercial_partner),
          economicBeneficiary: r.economic_beneficiary === null ? null : String(r.economic_beneficiary),
          parentCompany: r.parent_company === null ? null : String(r.parent_company),
          subsidiaryRelationship: r.subsidiary_relationship === null ? null : String(r.subsidiary_relationship),
          mappingStatus: String(r.mapping_status),
          economicRightsStatus: String(r.economic_rights_status),
          sourceUrl: r.source_url === null ? null : String(r.source_url),
        }))
      : [];

    return {
      available: true as const,
      commercialProducts,
      observations,
      regions,
      categories,
      restatements,
      reconciliations,
      lifecycleRecords,
      regulatoryMappings,
    };
  } finally {
    if (_pitHandle && !_pitHandle.pooled) _pitHandle.db.close();
  }
}

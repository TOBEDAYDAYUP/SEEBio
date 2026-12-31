import { existsSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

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

function openPitReadOnly(dbPath = defaultPitPath()): DatabaseSync | null {
  if (!existsSync(dbPath)) return null;
  return new DatabaseSync(dbPath, { readOnly: true });
}

export function getEntityByTicker(ticker: string, dbPath?: string) {
  const db = openPitReadOnly(dbPath);
  if (!db) return { available: false as const, entity: null, aliases: [] };
  try {
    const clean = ticker.trim().toUpperCase();
    const row = db
      .prepare(
        "SELECT * FROM canonical_entities WHERE entity_type = 'issuer' AND upper(ticker) = ? LIMIT 1",
      )
      .get(clean) as Record<string, unknown> | undefined;
    if (!row) return { available: true as const, entity: null, aliases: [] };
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
    db.close();
  }
}

export function getPitFactsAsOf(
  tickerOrEntityId: string,
  asOfIso?: string | null,
  dbPath?: string,
  backtestMode: BacktestMode = "PUBLIC_INFORMATION_AS_OF",
) {
  const db = openPitReadOnly(dbPath);
  if (!db) {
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
  try {
    const raw = tickerOrEntityId.trim();
    const entityId = raw.startsWith("ent:")
      ? raw
      : `ent:issuer:${raw.toUpperCase()}`;

    const bounds = db
      .prepare("SELECT min(effective_at) AS min_eff, min(discovered_at) AS min_disc FROM pit_facts")
      .get() as { min_eff: string | null; min_disc: string | null };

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
    db.close();
  }
}

export function getEntityRelationshipsByTicker(
  ticker: string,
  relationshipType?: string,
  dbPath?: string,
) {
  const db = openPitReadOnly(dbPath);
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
    db.close();
  }
}

export function getTrialChanges(nctId: string, dbPath?: string) {
  const db = openPitReadOnly(dbPath);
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
    db.close();
  }
}

export function getSourceRegistryAndQuality(dbPath?: string) {
  const db = openPitReadOnly(dbPath);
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
    db.close();
  }
}

export function getCapitalStructureInstruments(ticker: string, dbPath?: string) {
  const db = openPitReadOnly(dbPath);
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
    db.close();
  }
}

export function getEconomicRightsEvidence(ticker: string, dbPath?: string) {
  const db = openPitReadOnly(dbPath);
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
    db.close();
  }
}

export function getHistoricalOutcomes(ticker?: string, limit = 100, dbPath?: string) {
  const db = openPitReadOnly(dbPath);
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
    db.close();
  }
}

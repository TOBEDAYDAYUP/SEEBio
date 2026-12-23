export function csvEscape(value: unknown): string {
  const s = value === null || value === undefined ? "" : String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replaceAll('"', '""')}"`;
  }
  return s;
}

export function serializeCsv(
  headers: string[],
  rows: Record<string, unknown>[],
): string {
  const lines = [headers.map(csvEscape).join(",")];
  for (const row of rows) {
    lines.push(headers.map((h) => csvEscape(row[h])).join(","));
  }
  return lines.join("\n") + "\n";
}

export function buildVersionedExportEnvelope<T>(
  resource: string,
  asOf: string,
  rows: T[],
  filters: Record<string, unknown>,
) {
  return {
    schemaVersion: "1.0",
    resource,
    asOf,
    rowCount: rows.length,
    filters,
    redistributionPolicy:
      "Public government filings & registry references only; verify source licenses before commercial redistribution.",
    data: rows,
  };
}

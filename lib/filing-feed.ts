import type { Update } from "./coverage-types";
type Entry = { formType: string; filed: string; view: { htmlLink: string } };
type FilingIndex = {
  data?: {
    symbol: string;
    latest?: { label: string; value: string }[];
    rows?: Entry[];
  } | null;
};
export async function listingUpdates(
  ticker: string,
  signal: AbortSignal,
): Promise<Update[]> {
  const response = await fetch(
    "https://api.nasdaq.com/api/company/" +
      encodeURIComponent(ticker.toUpperCase()) +
      "/sec-filings?limit=20",
    {
      signal,
      headers:
        typeof window === "undefined"
          ? { "User-Agent": "Mozilla/5.0 (SEEBIO research)" }
          : undefined,
    },
  );
  if (!response.ok) throw Error("Filing index unavailable");
  const { data } = (await response.json()) as FilingIndex;
  if (data?.symbol !== ticker.toUpperCase()) throw Error("Ticker unavailable");
  const rows: Update[] = [];
  function add(title: string, date: string, source: string) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && source?.startsWith("https://"))
      rows.push({
        ticker,
        title: title + " · " + ticker.toUpperCase(),
        date,
        source,
        kind: "SEC filing",
      });
  }
  for (const item of data.latest || []) {
    if (item.value?.startsWith("https://"))
      add(
        item.label,
        new URL(item.value).searchParams.get("dateFiled") || "",
        item.value,
      );
  }
  for (const item of data.rows || []) {
    if (!["8-K", "6-K", "10-K", "10-Q", "20-F"].includes(item.formType))
      continue;
    const [m, d, y] = item.filed.split("/");
    add(item.formType, [y, m, d].join("-"), item.view?.htmlLink);
  }
  return rows;
}

import { drugs, provenance, type Company } from "./research";

/** Constructed research fixtures. Monetary figures are USD billions and shares are billions. */
export const financeSource =
  "SEEBIO fictional financial and protection schedules v1";
type Balances = ReturnType<typeof balance>;
type Flows = ReturnType<typeof quarterFlows>;

function balance(company: Company, yearsFromLatest: number) {
  const scaled = (amount: number, rate: number) =>
    amount * (1 + rate) ** yearsFromLatest;
  const cash = scaled(company.cash, 0.08);
  const debt = scaled(company.debt, 0.035);
  const investments = scaled(company.revenue * 0.12, 0.06);
  const receivables = scaled(company.revenue * 0.15, 0.06);
  const inventory = scaled(company.revenue * 0.11, 0.07);
  const currentAssets = cash + investments + receivables + inventory;
  const assets = currentAssets + scaled(company.revenue * 1.3, 0.055);
  const currentLiabilities = scaled(company.revenue * 0.22, 0.06);
  const liabilities =
    currentLiabilities + debt + scaled(company.revenue * 0.12, 0.04);
  const equity = assets - liabilities;
  const shares = scaled(company.cap / company.price, -0.004);
  return {
    cash,
    debt,
    investments,
    receivables,
    inventory,
    currentAssets,
    assets,
    currentLiabilities,
    liabilities,
    equity,
    shares,
  };
}

function quarterFlows(
  c: Company,
  year: number,
  quarter: number,
  open: Balances,
  close: Balances,
) {
  const scale =
    1.065 ** (year - 2026) * [0.226, 0.241, 0.254, 0.279][quarter - 1];
  const revenue = c.revenue * scale;
  const cost = revenue * 0.275;
  const grossProfit = revenue - cost;
  const rd = c.rd * scale;
  const interest = c.debt * 0.045 * scale;
  const netIncome = c.earnings * scale;
  const tax = (netIncome * 0.23) / 0.77;
  const operatingIncome = netIncome + tax + interest;
  const sga = grossProfit - rd - operatingIncome;
  const depreciation = revenue * 0.041;
  const workingCapitalChange =
    close.receivables -
    open.receivables +
    (close.inventory - open.inventory) -
    (close.currentLiabilities - open.currentLiabilities);
  const operatingCash = netIncome + depreciation - workingCapitalChange;
  const capex = revenue * 0.048;
  const acquisitions = revenue * 0.025;
  const dividends = netIncome * 0.18;
  const buybacks = (open.shares - close.shares) * c.price;
  const financingCash = close.debt - open.debt - dividends - buybacks;
  const cashChange = close.cash - open.cash;
  // This signed fixture line reconciles other investing activity with the specified cash balances.
  const otherInvesting =
    cashChange - operatingCash + capex + acquisitions - financingCash;
  const investingCash = -capex - acquisitions + otherInvesting;
  return {
    revenue,
    cost,
    grossProfit,
    rd,
    interest,
    netIncome,
    tax,
    operatingIncome,
    sga,
    depreciation,
    operatingCash,
    capex,
    acquisitions,
    dividends,
    buybacks,
    financingCash,
    otherInvesting,
    investingCash,
    cashChange,
    freeCash: operatingCash - capex,
  };
}
export type FinancialPeriod = Flows &
  Balances & {
    label: string;
    year: number;
    averageAssets: number;
    averageEquity: number;
    averageShares: number;
    eps: number;
  };
function period(
  label: string,
  year: number,
  flow: Flows,
  open: Balances,
  close: Balances,
  averageShares: number,
): FinancialPeriod {
  return {
    ...flow,
    ...close,
    label,
    year,
    averageAssets: (open.assets + close.assets) / 2,
    averageEquity: (open.equity + close.equity) / 2,
    averageShares,
    eps: flow.netIncome / averageShares,
  };
}
export function financialHistory(c: Company) {
  const annual: FinancialPeriod[] = [];
  const quarterly: FinancialPeriod[] = [];
  for (let year = 2022; year <= 2026; year++) {
    const opening = balance(c, year - 2027);
    let previous = opening;
    const flows: Flows[] = [];
    const shares: number[] = [];
    for (let quarter = 1; quarter <= 4; quarter++) {
      const closing = balance(c, year - 2027 + quarter / 4);
      const flow = quarterFlows(c, year, quarter, previous, closing);
      const averageShares = (previous.shares + closing.shares) / 2;
      shares.push(averageShares);
      flows.push(flow);
      quarterly.push(
        period(
          `Q${quarter} FY${year}`,
          year,
          flow,
          previous,
          closing,
          averageShares,
        ),
      );
      previous = closing;
    }
    const sum = { ...flows[0] };
    for (const key of Object.keys(sum) as (keyof Flows)[])
      sum[key] = flows.reduce((total, f) => total + f[key], 0);
    annual.push(
      period(
        `FY${year}`,
        year,
        sum,
        opening,
        previous,
        shares.reduce((a, b) => a + b, 0) / 4,
      ),
    );
  }
  return { annual, quarterly };
}

export const financialRatios = (p: FinancialPeriod) =>
  [
    ["Gross margin", p.grossProfit / p.revenue, "%"],
    ["Operating margin", p.operatingIncome / p.revenue, "%"],
    ["Net margin", p.netIncome / p.revenue, "%"],
    ["R&D / revenue", p.rd / p.revenue, "%"],
    ["Current ratio", p.currentAssets / p.currentLiabilities, "×"],
    [
      "Quick ratio",
      (p.cash + p.investments + p.receivables) / p.currentLiabilities,
      "×",
    ],
    ["Debt / equity", p.debt / p.equity, "×"],
    ["Interest coverage", p.operatingIncome / p.interest, "×"],
    ["Return on average assets", p.netIncome / p.averageAssets, "%"],
    ["Return on average equity", p.netIncome / p.averageEquity, "%"],
  ] as const;

const protectionInputs: Record<
  string,
  [number, number, number | null, number]
> = {
  "at-101": [2029, 2028, 2030, 0.72],
  "mb-140": [2027, 2027, 2028, 0.65],
  "vp-108": [2034, 2031, null, 0.68],
  "nb-113": [2032, 2030, null, 0.77],
  "lt-150": [2030, 2029, 2031, 0.63],
  "ol-180": [2028, 2029, null, 0.7],
};
export type ProtectionRecord = {
  drugId: string;
  jurisdiction: "United States";
  patentId: string;
  patentType: string;
  patentEnd: string;
  exclusivityEnd: string;
  marketEntry: string | null;
  usRevenue: number;
  productRevenue: number;
};
export function protectionRecords(c: Company): ProtectionRecord[] {
  return drugs
    .filter(
      (d) => d.companyId === c.id && d.sales > 0 && protectionInputs[d.id],
    )
    .map((d) => {
      const [patentYear, exclusiveYear, entryYear, usShare] =
        protectionInputs[d.id];
      return {
        drugId: d.id,
        jurisdiction: "United States",
        patentId: "SB-DEMO-US-" + d.id.toUpperCase(),
        patentType: "Composition of matter",
        patentEnd: patentYear + "-05-15",
        exclusivityEnd: exclusiveYear + "-03-31",
        marketEntry: entryYear ? entryYear + "-09-01" : null,
        usRevenue: d.sales * usShare,
        productRevenue: d.sales,
      };
    });
}
/** Each product in the US schedule is counted once; exposure starts when both modeled protections lapse. */
export function exposureByHorizon(
  c: Company,
  horizon: number,
  asOf: string = provenance.asOf,
): number {
  const end = new Date(asOf + "T00:00:00Z");
  end.setUTCFullYear(end.getUTCFullYear() + horizon);
  const last = end.toISOString().slice(0, 10);
  return protectionRecords(c).reduce((sum, record) => {
    const endOfProtection =
      record.patentEnd > record.exclusivityEnd
        ? record.patentEnd
        : record.exclusivityEnd;
    return (
      sum +
      (endOfProtection > asOf && endOfProtection <= last ? record.usRevenue : 0)
    );
  }, 0);
}

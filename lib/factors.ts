import type { Coverage, RegistryTrial } from "./coverage-types";
import type { PublicCompany } from "./public-types";

export type Observation = {value:number; unit:string; date:string; source:string};
export type Ratio = {raw:number; unit:"%"|"×"; date:string; sources:string[]};
export type Axis = {
  title:string; short:string; value:Ratio|null; position:number|null;
  method:string; scale:string; limitation:string; peers?:number;
};
export type Report = {
  revenue:Observation|null; netIncome:Observation|null; cash:Observation|null;
  rd:Observation|null; operatingIncome:Observation|null; operatingCash:Observation|null;
  assets:Observation|null; liabilities:Observation|null; currentAssets:Observation|null;
  currentLiabilities:Observation|null; equity:Observation|null;
};
export type MetricKey = keyof Report;

const ratioDefinitions: {
  title:string; short:string; numerator:MetricKey; denominator:MetricKey; unit:"%"|"×"; method:string; limitation:string;
}[] = [
  {title:"Net margin",short:"Margin",numerator:"netIncome",denominator:"revenue",unit:"%",method:"Net income divided by annual revenue.",limitation:"Financing, tax and one-time items affect net margin."},
  {title:"R&D intensity",short:"R&D",numerator:"rd",denominator:"revenue",unit:"%",method:"Research and development expense divided by annual revenue.",limitation:"R&D intensity measures spending relative to sales. It cannot establish the probability of clinical success."},
  {title:"Liquidity",short:"Liquidity",numerator:"currentAssets",denominator:"currentLiabilities",unit:"×",method:"Period-end current assets divided by current liabilities.",limitation:"The timing and liquidity of individual current assets can vary."},
  {title:"Liability share",short:"Liabilities",numerator:"liabilities",denominator:"assets",unit:"%",method:"Total liabilities divided by total assets at the same period end.",limitation:"Total liabilities include obligations beyond interest-bearing debt. Higher values indicate greater liability financing."},
  {title:"Operating cash margin",short:"Cash flow",numerator:"operatingCash",denominator:"revenue",unit:"%",method:"Annual operating cash flow divided by annual revenue.",limitation:"Changes in working capital can move cash flow between periods."},
  {title:"Operating margin",short:"Operations",numerator:"operatingIncome",denominator:"revenue",unit:"%",method:"Annual operating income divided by annual revenue.",limitation:"Expense classification and the timing of product launches can affect comparisons."},
];

export function ratio(n:Observation|null,d:Observation|null,unit:"%"|"×"):Ratio|null {
  if (!n || !d || n.date!==d.date || n.unit!==d.unit || d.value<=0) return null;
  const raw=n.value/d.value*(unit==="%"?100:1);
  if(!Number.isFinite(raw)) return null;
  return {raw,unit,date:n.date,sources:[...new Set([n.source,d.source])].filter(Boolean)};
}
/** Percentile is the midrank of ties among finite peer values, including the selected issuer. */
export function percentile(value:number,peers:number[]):number|null {
  if(!Number.isFinite(value)||peers.length<3) return null;
  const less=peers.filter(n=>n<value).length, equal=peers.filter(n=>n===value).length;
  return 100*(less+(equal-1)/2)/(peers.length-1);
}
export function ratioAxes(report:Report,reports:Report[]):Axis[] {
  return ratioDefinitions.map(({title,short,numerator,denominator,unit,method,limitation})=>{
    const value=ratio(report[numerator],report[denominator],unit);
    const peers=reports.map(r=>ratio(r[numerator],r[denominator],unit)?.raw).filter((v):v is number=>v!==undefined);
    return {title,short,value,position:value?percentile(value.raw,peers):null,method,peers:peers.length,
      scale:"0–100 percentile among covered issuers with comparable inputs. At least three observations are required.",limitation};
  });
}

export function companyAxes(financial:Axis[],trials:RegistryTrial[]):Axis[] {
  const liquidity=financial.find(a=>a.title==="Liquidity")!;
  const phased=trials.filter(t=>/PHASE\s*[1234]/i.test(t.phase));
  const late=phased.filter(t=>/PHASE\s*3\b/i.test(t.phase));
  const studies=phased.length?{raw:100*late.length/phased.length,unit:"%" as const,date:phased.map(t=>t.date).sort().at(-1)!,sources:phased.map(t=>t.source)}:null;
  const absent=(title:string,short:string,limitation:string):Axis=>({title,short,value:null,position:null,method:"No sourced measure is available for this dimension.",scale:"Unscored",limitation});
  return [
    {...liquidity,title:"Financial strength",short:"Financial",method:"Liquidity proxy. "+liquidity.method,limitation:"A current ratio measures short-term coverage. It does not capture total financial strength."},
    {title:"Pipeline strength",short:"Pipeline",value:studies,position:studies?.raw??null,method:`Late-stage mix proxy. ${late.length} of ${phased.length} tracked studies with a recorded phase include Phase III. Combined II/III trials are included.`,scale:"0–100% of phase-tagged study records.",limitation:"Registry coverage is partial. A study’s phase cannot establish clinical success or asset value."},
    absent("Market opportunity","Market","A sourced eligible population, adoption assumption and price for a defined indication are required."),
    absent("Competitive position","Competition","Comparable indication-level shares, treatment settings and competitors are required."),
    absent("Revenue diversification","Diversity","A consistent product-level revenue breakdown with the same reporting scope is required."),
    absent("Patent protection","Patents","Verified jurisdiction-specific protection dates and associated product sales are required."),
  ];
}

export function issuerStudies(data:Coverage,c:PublicCompany):RegistryTrial[] {
  return data.trials.filter(t=>t.ticker.toLowerCase()===c.id.toLowerCase());
}
export function displayRatio(r:Ratio|null) {
  return r ? r.raw.toLocaleString("en-US",{maximumFractionDigits:r.unit==="×"?2:1})+r.unit : "Unavailable";
}
export function displayAmount(o:Observation|null) {
  if(!o) return "Unavailable";
  return new Intl.NumberFormat("en-US",{notation:"compact",maximumFractionDigits:2}).format(o.value)+" "+o.unit;
}
const metricKeys: MetricKey[] = [
  "revenue", "netIncome", "cash", "rd", "operatingIncome", "operatingCash",
  "assets", "liabilities", "currentAssets", "currentLiabilities", "equity",
];
type CoverageWithFinancials = Coverage & {
  financials?: Record<string, Partial<Record<MetricKey, Observation | null>>>;
};
function validObservation(raw: unknown): Observation | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Partial<Observation>;
  if (typeof o.value !== "number" || !Number.isFinite(o.value)) return null;
  if (typeof o.unit !== "string" || !o.unit || typeof o.date !== "string" || !o.date || typeof o.source !== "string" || !o.source) return null;
  return {value: o.value, unit: o.unit, date: o.date, source: o.source};
}
export function emptyReport(): Report {
  return {
    revenue: null, netIncome: null, cash: null, rd: null,
    operatingIncome: null, operatingCash: null, assets: null,
    liabilities: null, currentAssets: null, currentLiabilities: null, equity: null,
  };
}
export function reportFor(data: Coverage, company: PublicCompany): Report {
  const out = emptyReport();
  const table = (data as CoverageWithFinancials).financials;
  const raw = table?.[company.id] ?? table?.[company.ticker] ?? table?.[company.ticker.toLowerCase()];
  if (!raw) return out;
  for (const key of metricKeys) out[key] = validObservation(raw[key]);
  return out;
}

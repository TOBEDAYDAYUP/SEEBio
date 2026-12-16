"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import type { ClosePoint } from "../lib/coverage-types";
import styles from "./PriceChart.module.css";

export function price(value: number, currency = "USD") {
  return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: value < 1 ? 4 : 2 }).format(value);
}
export function move(points: ClosePoint[]) {
  const previous = points.at(-2), latest = points.at(-1);
  return previous && latest && previous.close > 0 ? (latest.close / previous.close - 1) * 100 : null;
}
export function percent(value: number | null) {
  return value === null ? "—" : (value > 0 ? "+" : "") + value.toFixed(2) + "%";
}

type Bar = [string, number | null, number | null, number | null, number, number | null];
type History = { source: string; currency?: string; closes: [string, number][]; bars?: Bar[] };
const empty: ClosePoint[] = [];

function useHistory(ticker: string, initial: ClosePoint[] = empty) {
  const [result, setResult] = useState<{ ticker: string; rows: ClosePoint[]; failed: boolean } | null>(null);
  useEffect(() => {
    if (!ticker || initial.length > 2) return;
    const controller = new AbortController();
    const key = encodeURIComponent(ticker.toLowerCase());
    const url = process.env.NEXT_PUBLIC_STATIC_COVERAGE === "1" ? "/history/" + key + ".json" : "/api/history/" + key;
    fetch(url, { signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw Error("History unavailable");
      const data: History = await response.json();
      const currency = data.currency ?? "USD", source = data.source;
      const rows = data.bars ? data.bars.map(([date, open, high, low, close, volume]) =>
        ({ date, open, high, low, close, volume, currency, source })) :
        data.closes.map(([date, close]) => ({ date, close, currency, source }));
      if (!controller.signal.aborted) setResult({ ticker, rows, failed: false });
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ ticker, rows: [], failed: true });
    });
    return () => controller.abort();
  }, [ticker, initial.length]);
  const current = result?.ticker === ticker ? result : null;
  return {
    rows: initial.length > 2 || !current?.rows.length ? initial : current.rows,
    loading: Boolean(ticker && initial.length <= 2 && !current),
    failed: current?.failed ?? false,
  };
}

const periods = ["1M", "3M", "6M", "YTD", "1Y", "2Y", "Max"] as const;
const compactPeriods = ["1M", "3M", "6M", "1Y", "Max"] as const;
type Period = (typeof periods)[number];
function niceTicks(low: number, high: number, count = 5) {
  const span = high - low;
  if (span <= 0) return [low];
  const raw = span / Math.max(2, count - 1);
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const step =
    norm <= 1 ? mag : norm <= 2 ? 2 * mag : norm <= 2.5 ? 2.5 * mag : norm <= 5 ? 5 * mag : 10 * mag;
  const start = Math.floor(low / step) * step;
  const end = Math.ceil(high / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= end + step * 1e-6; v += step) {
    ticks.push(Number(v.toPrecision(12)));
  }
  return ticks.length >= 2 ? ticks : [low, high];
}
function shortDate(date: string) {
  return date.slice(0, 7);
}
function visibleDates(rows: ClosePoint[], period: Period) {
  if (period === "Max" || !rows.length) return rows;
  const end = rows[rows.length - 1].date;
  const day = new Date(end + "T12:00:00Z");
  if (period === "YTD") day.setUTCMonth(0, 1);
  else {
    const months = { "1M": 1, "3M": 3, "6M": 6, "1Y": 12, "2Y": 24 }[period];
    const lastDay = day.getUTCDate();
    day.setUTCDate(1);
    day.setUTCMonth(day.getUTCMonth() - months + 1, 0);
    day.setUTCDate(Math.min(lastDay, day.getUTCDate()));
  }
  const begin = day.toISOString().slice(0, 10);
  const filtered = rows.filter(row => row.date >= begin);
  return filtered.length ? filtered : rows;
}
type Candle = ClosePoint & {open:number; high:number; low:number};
function candle(p: ClosePoint): p is Candle {
  return p.open != null && p.high != null && p.low != null;
}
function toWeekly(rows: ClosePoint[]): ClosePoint[] {
  const buckets = new Map<string, ClosePoint[]>();
  for (const r of rows) {
    const d = new Date(r.date + "T12:00:00Z");
    const offset = (d.getUTCDay() + 6) % 7;
    d.setUTCDate(d.getUTCDate() - offset);
    const key = d.toISOString().slice(0, 10);
    const arr = buckets.get(key);
    if (arr) arr.push(r);
    else buckets.set(key, [r]);
  }
  const out: ClosePoint[] = [];
  for (const grp of buckets.values()) {
    const first = grp[0], last = grp[grp.length - 1];
    const opens = grp.map(p => p.open).filter((v): v is number => v != null);
    const highs = grp.map(p => p.high ?? p.close);
    const lows = grp.map(p => p.low ?? p.close);
    const vols = grp.map(p => p.volume).filter((v): v is number => v != null);
    out.push({
      date: last.date,
      open: opens.length ? opens[0] : first.close,
      high: Math.max(...highs),
      low: Math.min(...lows),
      close: last.close,
      volume: vols.length ? vols.reduce((a, b) => a + b, 0) : null,
      currency: last.currency,
      source: last.source,
    });
  }
  return out;
}
function segmentDistance(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx-ax, dy = by-ay;
  const t = Math.max(0,Math.min(1,((px-ax)*dx+(py-ay)*dy)/(dx*dx+dy*dy || 1)));
  return Math.hypot(px-(ax+t*dx),py-(ay+t*dy));
}
const formatVolume = (volume: number) => new Intl.NumberFormat("en-US", {notation: "compact", maximumFractionDigits: 1}).format(volume);
function formatAxisTick(value: number, comparing: boolean, span: number) {
  if (comparing) return value.toLocaleString("en-US", {maximumFractionDigits: 2}) + "%";
  if (Math.abs(value) >= 10000) return new Intl.NumberFormat("en-US", {notation: "compact", maximumFractionDigits: 1}).format(value);
  return value.toLocaleString("en-US", {maximumFractionDigits: span < 5 || value < 2 ? 2 : 0});
}

export function PriceChart({
  points,
  ticker,
  compact = false,
  defaultPeer = "",
}: {
  points: ClosePoint[];
  ticker: string;
  compact?: boolean;
  defaultPeer?: string;
}) {
  return (
    <InteractiveChart
      key={ticker + ":" + defaultPeer}
      points={points}
      ticker={ticker.toUpperCase()}
      compact={compact}
      defaultPeer={defaultPeer.toUpperCase()}
    />
  );
}

function InteractiveChart({
  points,
  ticker,
  compact = false,
  defaultPeer = "",
}: {
  points: ClosePoint[];
  ticker: string;
  compact?: boolean;
  defaultPeer?: string;
}) {
  const gradId = useId().replace(/:/g, "");
  const history = useHistory(ticker, points);
  const [period, setPeriod] = useState<Period>("6M");
  const [style, setStyle] = useState<"line" | "candles">("line");
  const [showVolume, setVolume] = useState(true);
  const [logScale, setLogScale] = useState<boolean | null>(null);
  const [compareInput, setCompareInput] = useState(defaultPeer),
    [peer, setPeer] = useState(defaultPeer),
    [error, setError] = useState("");
  const comparison=useHistory(peer);
  const [selection,setSelection]=useState<{date:string; pinned:boolean}|null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [width,setWidth] = useState(700);
  const latest=history.rows.at(-1);
  useEffect(()=>{
    if (!stage.current) return;
    const observer=new ResizeObserver(([entry])=>setWidth(Math.max(180,Math.round(entry.contentRect.width))));
    observer.observe(stage.current);
    return ()=>observer.disconnect();
  },[Boolean(latest)]);
  if (!latest) return <section className="panel"><h3>{ticker} price history</h3><p className="muted">{history.loading ? "Loading price history…" : "Daily prices are unavailable for this listing."}</p></section>;

  const visible=visibleDates(history.rows,period);
  // A comparison uses only common trading dates and one shared start date.
  const peerMap=new Map(comparison.rows.map(row=>[row.date,row]));
  const common=peer ? visible.filter(row=>peerMap.has(row.date)) : [];
  const comparing=common.length>0;
  const rawSeries=comparing ? common : visible;
  const wantCandles=style==="candles" && rawSeries.some(candle);
  const weekly=wantCandles && rawSeries.length>130;
  const series=weekly ? toWeekly(rawSeries) : rawSeries;
  const plotCandles=wantCandles && series.some(candle);
  const hasVolume=series.some(row=>row.volume!=null), volume=showVolume&&hasVolume;
  const base=series[0].close, peerBase=peerMap.get(series[0].date)?.close;
  const norm=(v:number,origin=base)=>comparing ? (v/origin-1)*100 : v;
  const values=series.flatMap(p=>{
    const lows=plotCandles&&candle(p)?[norm(p.low),norm(p.high)]:[norm(p.close)];
    return comparing ? [...lows,norm(peerMap.get(p.date)!.close,peerBase)] : lows;
  });
  const low=Math.min(...values), high=Math.max(...values);
  const useLog=!comparing && low>0 && (logScale ?? (high/low>=20));
  const tr=(val:number)=>useLog ? Math.log10(Math.max(1e-9,val)) : val;
  const inv=(tVal:number)=>useLog ? Math.pow(10,tVal) : tVal;
  const linearTicks = !useLog && !comparing ? niceTicks(low, high, compact ? 4 : 5) : null;
  const tLow = linearTicks ? linearTicks[0] : tr(low);
  const tHigh = linearTicks ? linearTicks[linearTicks.length - 1] : tr(high);
  const tPad = linearTicks
    ? 0
    : (tHigh - tLow) * 0.08 || (useLog ? 0.02 : Math.max(0.01, Math.abs(tHigh) * 0.008));
  const tFloor = tLow - tPad,
    tCeil = tHigh + tPad;
  const yTicks = linearTicks ?? [0, 0.25, 0.5, 0.75, 1].map((f) => inv(tCeil - f * (tCeil - tFloor)));
  const left = width < 440 ? 44 : 56,
    right = width - 10,
    top = 12,
    bottom = compact ? (width < 440 ? 128 : 150) : width < 440 ? 152 : 196;
  const vTop = bottom + 12,
    vBottom = vTop + (compact ? 28 : width < 440 ? 32 : 44),
    axisBottom = volume ? vBottom : bottom;
  const height = axisBottom + 26;
  const step = (right - left) / series.length;
  const x = (i: number) => left + (i + 0.5) * step;
  const y = (val: number) => top + ((tCeil - tr(val)) / (tCeil - tFloor || 1)) * (bottom - top);
  const xTickIndices =
    series.length <= 2
      ? series.map((_, i) => i)
      : [...new Set([0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * (series.length - 1))))];
  const closeY=(i:number)=>y(norm(series[i].close));
  const peerY=(i:number)=>y(norm(peerMap.get(series[i].date)!.close,peerBase));
  const linePath=(at:(i:number)=>number)=>series.map((_,i)=>(i?"L":"M")+x(i).toFixed(2)+" "+at(i).toFixed(2)).join(" ");
  const areaPath=series.length>1 ? `M${x(0).toFixed(2)} ${bottom.toFixed(2)} ` + series.map((_,i)=>`L${x(i).toFixed(2)} ${closeY(i).toFixed(2)}`).join(" ") + ` L${x(series.length-1).toFixed(2)} ${bottom.toFixed(2)} Z` : "";
  const bodyWidth=Math.min(16,Math.max(2,step*.65));
  const maxVolume=Math.max(1,...series.map(p=>p.volume??0));
  const selected=selection ? series.findIndex(row=>row.date===selection.date) : -1;
  const current=series[selected<0?series.length-1:selected];
  const locked=selected>=0 && selection?.pinned===true;
  const priorIdx=rawSeries.findIndex(row=>row.date===current.date)-1;
  const prior=priorIdx>=0 ? rawSeries[priorIdx] : history.rows[history.rows.findIndex(row=>row.date===current.date)-1];
  const rangeReturn=series.length>1 ? (series.at(-1)!.close/base-1)*100 : null;
  const sessionReturn=prior ? (current.close/prior.close-1)*100 : null;
  const isDown=!comparing && rangeReturn!==null && rangeReturn<0;
  const trendColor=isDown ? "var(--negative-ink)" : "var(--accent-mark)";

  function hit(svg:SVGSVGElement, clientX:number,clientY:number) {
    const matrix=svg.getScreenCTM();
    if (!matrix) return -1;
    const p=new DOMPoint(clientX,clientY).matrixTransform(matrix.inverse());
    const sx=Math.hypot(matrix.a,matrix.b),sy=Math.hypot(matrix.c,matrix.d),radius=10;
    const nearest=Math.round((p.x-left)/step-.5);
    const margin=Math.ceil(radius/(sx*step))+2;
    let winner=-1,best=Number.POSITIVE_INFINITY;
    for(let i=Math.max(0,nearest-margin);i<=Math.min(series.length-1,nearest+margin);i++){
      const row=series[i],cx=x(i),dx=Math.abs(p.x-cx)*sx;
      let distance:number;
      if(plotCandles&&candle(row)) {
        const highY=y(norm(row.high)),lowY=y(norm(row.low));
        const bodyTop=y(norm(Math.max(row.open,row.close))),bodyBottom=y(norm(Math.min(row.open,row.close)));
        const wick=Math.hypot(dx,Math.max(0,highY-p.y,p.y-lowY)*sy);
        const body=Math.hypot(Math.max(0,dx-bodyWidth*sx/2),Math.max(0,bodyTop-p.y,p.y-bodyBottom)*sy);
        distance=Math.min(wick,body);
      }else{
        distance=Math.hypot(dx,(p.y-closeY(i))*sy);
        if(!plotCandles){
          for(const j of [i-1,i+1]){
            if(j<0||j>=series.length||dx>Math.abs(p.x-x(j))*sx)continue;
            distance=Math.min(distance,segmentDistance(p.x*sx,p.y*sy,cx*sx,closeY(i)*sy,x(j)*sx,closeY(j)*sy));
          }
        }
      }
      if(distance<=radius && (distance<best || (distance===best && dx<Math.abs(p.x-x(winner))*sx))){best=distance;winner=i}
    }
    return winner;
  }
  function hover(e:PointerEvent<SVGSVGElement>){
    if(locked || e.pointerType==="touch")return;
    const i=hit(e.currentTarget,e.clientX,e.clientY);
    setSelection(i<0?null:{date:series[i].date,pinned:false});
  }
  function keyDown(e:KeyboardEvent<SVGSVGElement>){
    if(e.key==="Escape"){e.preventDefault();setSelection(null);return}
    if(e.key===" "||e.key==="Enter"){
      e.preventDefault();setSelection(locked?null:{date:current.date,pinned:true});return;
    }
    const index=selected<0?series.length-1:selected;
    let target=index;
    if(e.key==="ArrowLeft")target=Math.max(0,index-1);
    else if(e.key==="ArrowRight")target=Math.min(series.length-1,index+1);
    else if(e.key==="Home")target=0;
    else if(e.key==="End")target=series.length-1;
    else return;
    e.preventDefault();setSelection({date:series[target].date,pinned:locked});
  }

  return <section className={"panel prices "+styles.chart} aria-label={ticker+" daily market chart"}>
    <div className={styles.title}><div>
      <span className="eyebrow">{ticker} · {latest.currency} · {weekly?"Weekly":"Daily"}{useLog?" · Log":""}</span>
      <h2>{price(current.close,current.currency)}</h2>
      <span className={styles.asof}>{current.date} <b className={(sessionReturn??0)>=0?styles.up:styles.down}>{percent(sessionReturn)}</b> vs previous {weekly?"week":"close"}</span>
    </div><span className={styles.growth}>{period} change <b className={rangeReturn!==null?(rangeReturn>=0?styles.up:styles.down):undefined}>{percent(rangeReturn)}</b></span></div>
    <div className={styles.controls}>
      <div className={styles.group} role="group" aria-label="Chart period">
        {(compact ? compactPeriods : periods).map((p) => (
          <button
            key={p}
            aria-pressed={period === p}
            onClick={() => {
              setPeriod(p);
              setSelection(null);
            }}
          >
            {p}
          </button>
        ))}
      </div>
      {!compact && (
        <div className={styles.group} role="group" aria-label="Chart display">
          <button aria-pressed={!plotCandles} onClick={() => { setStyle("line"); setSelection(null); }}>Line</button>
          <button aria-pressed={plotCandles} disabled={!rawSeries.some(candle)} onClick={() => { setStyle("candles"); setSelection(null); }}>Candles</button>
          <button aria-pressed={volume} disabled={!hasVolume} onClick={() => setVolume(!showVolume)}>Volume</button>
          <button aria-pressed={useLog} disabled={comparing || low <= 0} onClick={() => setLogScale(!useLog)}>Log</button>
        </div>
      )}
    </div>
    {!compact && (
      <dl className={styles.ohlc} aria-label={"Trading session "+current.date}>
        {([["Open",current.open],["High",current.high],["Low",current.low],["Close",current.close],["Volume",current.volume]] as const).map(([label,n])=><div key={label}><dt>{label}</dt><dd>{n==null?"—":label==="Volume"?n.toLocaleString("en-US"):price(n,current.currency)}</dd></div>)}
      </dl>
    )}
    <div ref={stage} className={styles.stage}>
      <svg viewBox={`0 0 ${width} ${height}`} role="slider" tabIndex={0}
        aria-label={ticker+" historical chart. Arrow keys inspect trading days; Enter pins a day; Escape clears."}
        aria-valuemin={1} aria-valuemax={series.length} aria-valuenow={(selected<0?series.length-1:selected)+1}
        aria-valuetext={current.date+" close "+price(current.close,current.currency)+(locked?" pinned":"")}
        onKeyDown={keyDown} onPointerMove={hover} onPointerLeave={()=>{if(!locked)setSelection(null)}}
        onClick={e=>{if(locked){setSelection(null);return} const i=hit(e.currentTarget,e.clientX,e.clientY);setSelection(i<0?null:{date:series[i].date,pinned:true})}}>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={trendColor} stopOpacity="0.28"/>
            <stop offset="100%" stopColor={trendColor} stopOpacity="0.01"/>
          </linearGradient>
        </defs>
        {yTicks.map((value, idx) => (
          <g key={idx}>
            <line x1={left} x2={right} y1={y(value)} y2={y(value)} className={styles.grid} />
            <text x={left - 6} y={y(value) + 4} textAnchor="end">
              {formatAxisTick(value, comparing, tHigh - tLow)}
            </text>
          </g>
        ))}
        {plotCandles ? series.map((p,i)=>{
          if(!candle(p))return <circle key={p.date} cx={x(i)} cy={closeY(i)} r={2} fill="var(--muted)"/>;
          const op=y(norm(p.open)),cl=closeY(i),color=p.close>=p.open?"var(--accent-mark)":"var(--negative-ink)";
          return <g key={p.date} data-session={p.date}><line x1={x(i)} x2={x(i)} y1={y(norm(p.high))} y2={y(norm(p.low))} stroke={color} strokeWidth={1.25}/>
            <rect x={x(i)-bodyWidth/2} y={Math.min(op,cl)} width={bodyWidth} height={Math.max(1.5,Math.abs(op-cl))} fill={color}/></g>
        }) : <>
          {!comparing&&areaPath&&<path d={areaPath} fill={`url(#${gradId})`}/>}
          <path d={linePath(closeY)} className={styles.mainLine} style={comparing?undefined:{stroke:trendColor}}/>
          {series.length===1&&<circle cx={x(0)} cy={closeY(0)} r={3.5} fill={trendColor}/>}
        </>}
        {comparing&&<path d={linePath(peerY)} className={styles.peerLine}/>}
        {volume&&<g><line x1={left} x2={right} y1={vTop} y2={vTop} className={styles.grid}/>
          <text x={left-6} y={vTop+11} textAnchor="end">{formatVolume(maxVolume)}</text>
          {series.map((p,i)=>{
            if(p.volume==null)return null;
            const vColor=p.open!=null&&p.close<p.open?"var(--negative-ink)":"var(--accent-mark)";
            return <rect key={p.date} x={x(i)-bodyWidth/2} width={bodyWidth}
              y={vBottom-p.volume/maxVolume*(vBottom-vTop)} height={p.volume/maxVolume*(vBottom-vTop)} fill={vColor} opacity=".42"/>;
          })}</g>}
        {selected>=0&&<g data-crosshair={locked?"pinned":"hover"} className={styles.crosshair}>
          <line x1={x(selected)} x2={x(selected)} y1={top} y2={axisBottom}/>
          <line x1={left} x2={right} y1={closeY(selected)} y2={closeY(selected)}/>
          <circle cx={x(selected)} cy={closeY(selected)} r={3.5}/>
        </g>}
        {xTickIndices.map((idx, pos) => {
          const anchor = pos === 0 ? "start" : pos === xTickIndices.length - 1 ? "end" : "middle";
          const tx = pos === 0 ? left : pos === xTickIndices.length - 1 ? right : x(idx);
          const label = pos === 0 || pos === xTickIndices.length - 1 ? series[idx].date : shortDate(series[idx].date);
          return (
            <text key={series[idx].date} x={tx} y={height - 5} textAnchor={anchor}>
              {label}
            </text>
          );
        })}
      </svg>
    </div>
    {selected>=0&&<div className={styles.readout}><b>{locked?"Pinned":"Inspecting"} · {current.date}</b><span>{ticker} {price(current.close,current.currency)}</span>{comparing&&<span>{peer} {price(peerMap.get(current.date)!.close)}</span>}{locked&&<button onClick={()=>setSelection(null)}>Unpin</button>}</div>}
    {!compact && (
      <div className={styles.compare}>
        <form onSubmit={e=>{e.preventDefault();const target=compareInput.trim().toUpperCase();
          if(!/^[A-Z0-9.-]{1,12}$/.test(target)||target===ticker){setError("Enter another listing’s ticker.");return}setError("");setSelection(null);setPeer(target)}}>
          <label>Compare ticker <input value={compareInput} onChange={e=>setCompareInput(e.target.value)} maxLength={12} placeholder="e.g. AMGN"/></label>
          <button type="submit">Compare</button>{peer&&<button type="button" onClick={()=>{setPeer("");setCompareInput("");setError("");setSelection(null)}}>Clear</button>}
        </form>
        {error&&<span role="alert">{error}</span>}
        {peer&&<div role="status">{comparison.loading?"Loading "+peer+"…":comparing?<><b className={styles.peerKey}>{peer} {percent((peerMap.get(series.at(-1)!.date)!.close/peerBase!-1)*100)}</b> · Both series start at 0% on {series[0].date}.</>:"No overlapping price history for "+peer+" in this period."}</div>}
      </div>
    )}
    <small className={styles.source}>{history.failed?"Showing cached observations · ":""}Daily observations through {latest.date} · <a href={latest.source} target="_blank" rel="noreferrer">{latest.source.includes("kaggle.com")?"Gabriele Raspani / Kaggle":"Nasdaq"}</a>
      {latest.source.includes("kaggle.com")&&<> · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a></>}
      {comparing&&<> · <a href={comparison.rows.at(-1)!.source} target="_blank" rel="noreferrer">{peer} source</a></>}
    </small>
  </section>;
}
export default PriceChart;

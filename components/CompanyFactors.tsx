"use client";

import { useMemo, useState, type ReactNode } from "react";
import type { Coverage } from "../lib/coverage-types";
import type { PublicCompany } from "../lib/public-types";
import {
  companyAxes, displayAmount, displayRatio, issuerStudies, ratioAxes, reportFor,
  type Axis, type MetricKey, type Observation,
} from "../lib/factors";
import styles from "./CompanyFactors.module.css";

function profile(company:PublicCompany,tab="overview"){
  return "/workspace?"+new URLSearchParams({view:"companies",id:company.id,tab});
}
function EvidenceLink({href,children}:{href:string;children:ReactNode}){
  return <a href={href} target="_blank" rel="noreferrer">{children}</a>;
}
function point(axis:number,value:number):[number,number] {
  const angle=axis*Math.PI/3-Math.PI/2;
  return [182+Math.cos(angle)*value*.87,119+Math.sin(angle)*value*.87];
}
function Radar({axes,selected,onSelect}:{axes:Axis[];selected:number;onSelect:(index:number)=>void}) {
  const available=axes.filter(a=>a.position!==null).length;
  const polygon=(values:number[])=>values.map((v,i)=>point(i,v).join(",")).join(" ");
  return <figure className={styles.figure}><svg viewBox="0 0 364 238" role="img" aria-label={"Six-axis profile. "+axes.map(a=>a.title+" "+displayRatio(a.value)).join(". ")}>
    {[25,50,75,100].map(n=><polygon key={n} points={polygon(axes.map(()=>n))} fill="none" stroke="var(--line)"/>)}
    {axes.map((a,i)=>{const [x,y]=point(i,100);return <line key={a.title} x1="182" y1="119" x2={x} y2={y} stroke="var(--line)" strokeDasharray={a.position===null?"3 3":undefined}/>;})}
    {available===6?<polygon points={polygon(axes.map(a=>a.position!))} stroke="var(--teal)" strokeWidth="2" fill="var(--teal)" fillOpacity=".12"/>:
      axes.map((axis,i)=>{if(axis.position===null)return null;const [x,y]=point(i,axis.position);return <line key={axis.title} x1="182" y1="119" x2={x} y2={y} stroke="var(--teal)" strokeWidth="2.2"/>;})}
    {axes.map((a,i)=>{const [x,y]=point(i,115);const pos=a.position===null?null:point(i,a.position);return <g key={a.title} className={styles.target} onClick={()=>onSelect(i)}>
      <title>{a.title+" · "+displayRatio(a.value)}</title>
      {pos&&<circle cx={pos[0]} cy={pos[1]} r={i===selected?5:3.5} fill="var(--teal)" stroke="var(--panel)" strokeWidth="1.2"/>}
      <text x={x} y={y+4} textAnchor={i===0||i===3?"middle":i<3?"start":"end"} className={i===selected?styles.active:undefined}>{a.short}</text>
    </g>;})}
  </svg><figcaption>{available} of 6 axes plotted · Rings at 25, 50, 75 and 100</figcaption></figure>;
}

export function CompanyFactors({data,company}:{data:Coverage;company:PublicCompany}) {
  const [mode,setMode]=useState<"company"|"ratios">("company");
  const [selected,setSelected]=useState(0);
  const ratios=useMemo(()=>ratioAxes(reportFor(data,company),data.companies.map(c=>reportFor(data,c))),[data,company]);
  const axes=mode==="ratios"?ratios:companyAxes(ratios,issuerStudies(data,company));
  const axis=axes[selected], value=axis.value;
  const n=value?.sources.length??0;
  return <section className={"panel "+styles.section} aria-label="Six-factor company analysis">
    <div className={styles.heading}><div><span className="eyebrow">{company.ticker} · Research profile</span><h2>Six-factor company analysis</h2></div>
      <div className={styles.switch} role="group" aria-label="Radar view">{(["company","ratios"] as const).map(m=><button key={m} type="button" aria-pressed={mode===m} onClick={()=>{setMode(m);setSelected(0);}}>{m==="company"?"Company dimensions":"Financial ratios"}</button>)}</div>
    </div>
    <div className={styles.visual}><Radar axes={axes} selected={selected} onSelect={setSelected}/><div className={styles.axes} aria-label="Inspect an axis">
      {axes.map((a,i)=><button type="button" key={a.title} aria-pressed={selected===i} onClick={()=>setSelected(i)}><strong>{a.title}</strong><span>{displayRatio(a.value)}</span></button>)}
    </div></div>
    <div className={styles.detail}>
      <h3>{axis.title}</h3><p>{axis.method}</p>
      {value&&<small>Observed {displayRatio(value)} · {value.date}{axis.peers!==undefined?" · "+axis.peers+" reporting peers":""}</small>}
      {value&&<small>Chart scale · {axis.scale}{axis.position===null?" Insufficient peer coverage to plot this measure.":""}</small>}
      <small>{axis.limitation}</small>
      {n>0&&<small>{value!.sources.slice(0,2).map((s,i)=><span key={s}>{i>0?" · ":""}<EvidenceLink href={s}>{s.includes("clinicaltrials.gov")?s.split("/").at(-1):"Financial source"+(n>1?" "+(i+1):"")}</EvidenceLink></span>)}{n>2&&<> · <a href={profile(company,"pipeline")}>View study records</a></>}</small>}
      {!value&&<small>Excluded from the plotted profile.</small>}
      {mode==="company"&&selected===2&&<small><a href={profile(company,"markets")}>Model an indication-specific scenario</a></small>}
      {mode==="company"&&selected===3&&<small><a href="/workspace?view=compare">Compare company and registry coverage</a></small>}
      {mode==="company"&&(selected===4||selected===5)&&<small><a href={profile(company,"products")}>{company.drugs.length} indexed FDA product references</a> · <a href={profile(company,"filings")}>Company filings</a></small>}
    </div>
  </section>;
}

const financialRows:[string,MetricKey][]=[
  ["Annual revenue","revenue"],["Net income","netIncome"],["Operating income","operatingIncome"],
  ["R&D expense","rd"],["Operating cash flow","operatingCash"],["Cash and equivalents","cash"],
  ["Current assets","currentAssets"],["Current liabilities","currentLiabilities"],["Total assets","assets"],["Total liabilities","liabilities"],["Shareholders’ equity","equity"],
];
function Amount({observation}:{observation:Observation|null}) {
  if(!observation) return <span className={styles.missing}>Unavailable</span>;
  return <>{displayAmount(observation)}<small>{observation.date} · <EvidenceLink href={observation.source}>Source</EvidenceLink></small></>;
}

export function CompanyComparison({data}:{data:Coverage}) {
  const [first,setFirst]=useState(()=>data.companies.find(c=>c.id==="lly")?.id??data.companies[0]?.id??"");
  const [second,setSecond]=useState(()=>data.companies.find(c=>c.id==="pfe"&&c.id!==first)?.id??data.companies.find(c=>c.id!==first)?.id??"");
  const companies=[first,second].map(id=>data.companies.find(c=>c.id===id)).filter((x):x is PublicCompany=>!!x);
  if(companies.length<2) return <section className="panel"><h2>Company comparison</h2><p>Two covered companies are required for a side-by-side comparison.</p></section>;
  const records=companies.map(c=>reportFor(data,c));
  const chartData=records.map(r=>ratioAxes(r,[]));
  const trials=companies.map(c=>issuerStudies(data,c));
  const closes=companies.map(c=>data.prices[c.id]??[]);
  const groups:{label:string;rows:[string,ReactNode[]][]}[]=[
    {label:"Financial performance & balance sheet",rows:financialRows.map(([label,key])=>[label,records.map((r,i)=><Amount key={i} observation={r[key]}/>)])},
    {label:"Financial ratios",rows:chartData[0].map((axis,j)=>[axis.title,chartData.map((axes,i)=>{const v=axes[j].value;return v?<span key={i}>{displayRatio(v)}<small>{v.date}{v.sources[0]&&<> · <EvidenceLink href={v.sources[0]}>Source</EvidenceLink></>}</small></span>:<span key={i} className={styles.missing}>Unavailable</span>;})])},
    {label:"Products & clinical evidence",rows:[
      ["FDA product references",companies.map(c=><a key={c.id} href={profile(c,"products")}>{c.drugs.length} indexed</a>)],
      ["Sponsor-linked registry studies",companies.map((c,i)=><a key={c.id} href={profile(c,"pipeline")}>{trials[i].length} indexed</a>)],
      ["Studies including Phase III",trials.map((t,i)=>t.length?<a key={i} href={profile(companies[i],"pipeline")}>{t.filter(x=>/PHASE\s*3\b/i.test(x.phase)).length} indexed</a>:"No studies indexed")],
      ["Conditions named in tracked studies",trials.map(t=>{const names=[...new Set(t.flatMap(x=>x.conditions))];return names.length?<>{names.slice(0,3).join(" · ")}{names.length>3&&<small>{names.length-3} additional recorded terms</small>}</>:"Unavailable";})],
    ]},
    {label:"Market observations",rows:[
      ["Exchange",companies.map(c=><EvidenceLink key={c.id} href={c.source}>{c.exchange||"Unavailable"}</EvidenceLink>)],
      ["Latest historical close",closes.map(points=>{const last=points.at(-1);return last?<>{last.close.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})} {last.currency}<small>{last.date} · <EvidenceLink href={last.source}>Source</EvidenceLink></small></>:"Unavailable";})],
      ["Latest session range",closes.map(points=>{const p=points.at(-1);return p&&p.high!=null&&p.low!=null?<>{p.low.toLocaleString("en-US")}–{p.high.toLocaleString("en-US")} {p.currency}<small>{p.date} · <EvidenceLink href={p.source}>Source</EvidenceLink></small></>:"Unavailable";})],
      ["Latest trading volume",closes.map(points=>{const p=points.at(-1);return p?.volume!=null?<>{p.volume.toLocaleString("en-US")} shares<small>{p.date} · <EvidenceLink href={p.source}>Source</EvidenceLink></small></>:"Unavailable";})],
      ["Change between last two closes",closes.map(points=>{const last=points.at(-1),prev=points.at(-2);return last&&prev&&prev.close>0&&prev.currency===last.currency?<>{((last.close/prev.close-1)*100).toFixed(2)}%<small>{prev.date} to {last.date} · <EvidenceLink href={last.source}>Source</EvidenceLink></small></>:"Unavailable";})],
    ]},
  ];
  return <section className={"panel "+styles.section}><div className={styles.heading}><div><h2>Company comparison</h2><p>Compare reporting currencies and period ends before interpreting differences. FDA and registry counts describe this dataset’s coverage.</p></div></div>
    <div className={styles.selectors}>{companies.map((c,i)=><label key={i}>Company {i+1}<select value={c.id} onChange={e=>(i?setSecond:setFirst)(e.target.value)}>{data.companies.filter(x=>x.id!==companies[1-i].id).map(x=><option key={x.id} value={x.id}>{x.ticker} · {x.name}</option>)}</select></label>)}</div>
    <div className="tablewrap"><table className={styles.matrix}><thead><tr><th scope="col">Research metric</th>{companies.map(c=><th scope="col" key={c.id}><a href={profile(c)}>{c.ticker} · {c.name}</a></th>)}</tr></thead>
      {groups.map(g=><tbody key={g.label}><tr className={styles.group}><th colSpan={3} scope="rowgroup">{g.label}</th></tr>{g.rows.map(([label,values])=><tr key={label}><th scope="row">{label}</th>{values.map((value,i)=><td key={i}>{value}</td>)}</tr>)}</tbody>)}
    </table></div>
  </section>;
}

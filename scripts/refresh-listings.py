"""Import Nasdaq daily closes and filing links for listed securities. Retain prior rows on upstream failures."""
import argparse,concurrent.futures as futures,datetime as dt,json,math,sqlite3,subprocess
from pathlib import Path
from urllib.parse import urlencode,urlparse,parse_qs
ROOT=Path(__file__).resolve().parents[1]/'database'
def get(url):
    return json.loads(subprocess.check_output(['curl','-fsSL','--max-time','15','--retry','1','-A','Mozilla/5.0',url],stderr=subprocess.DEVNULL))['data']
def read_price(raw):
    if raw is None or raw in ("", "N/A", "--"):
        return None
    try:
        value = float(str(raw).replace("$", "").replace(",", ""))
        return value if math.isfinite(value) and value > 0 else None
    except ValueError:
        return None

def import_symbol(t,day,filings,years=2):
    prices=[];docs=[]
    url='https://www.nasdaq.com/market-activity/stocks/'+t.lower()+'/historical'
    try:
        query=urlencode(dict(assetclass='stocks',fromdate=day-dt.timedelta(days=366*years),todate=day,limit=260*years))
        data=get('https://api.nasdaq.com/api/quote/'+t+'/historical?'+query)
        if data and data.get('symbol')==t:
            for row in (data.get('tradesTable') or {}).get('rows') or []:
                date=dt.datetime.strptime(row['date'],'%m/%d/%Y').date()
                close=read_price(row.get('close'))
                if date>day or close is None:
                    continue
                op,hi,lo=(read_price(row.get(k)) for k in ('open','high','low'))
                if None in (op,hi,lo) or not lo <= min(op,close) <= max(op,close) <= hi:
                    op=hi=lo=None
                raw_volume=str(row.get('volume','')).replace(',','')
                volume=int(raw_volume) if raw_volume.isdecimal() else None
                prices.append((t,str(date),close,url,op,hi,lo,volume))
    except (ValueError,KeyError,TypeError,subprocess.CalledProcessError):
        pass
    if filings:
        try:
            data=get('https://api.nasdaq.com/api/company/'+t+'/sec-filings?limit=20')
            if data and data['symbol']==t:
                for r in data.get('latest',[]):
                    src=r['value'];date=parse_qs(urlparse(src).query).get('dateFiled',[''])[0]
                    if date and src.startswith('https://'):docs.append((t,date,r['label'],src))
                for r in data.get('rows',[]):
                    src=r['view']['htmlLink']
                    if src and src.startswith('https://') and r['formType'] in {'8-K','6-K','10-K','10-Q','20-F'}:
                        docs.append((t,str(dt.datetime.strptime(r['filed'],'%m/%d/%Y').date()),r['formType'],src))
        except (ValueError,KeyError,TypeError,subprocess.CalledProcessError): pass
    return prices,docs
if __name__=='__main__':
    args=argparse.ArgumentParser();args.add_argument('--limit',type=int);args.add_argument('--all-filings',action='store_true');args.add_argument('--years',type=int,choices=range(1,6),default=2);args.add_argument('--prices-only',action='store_true');a=args.parse_args()
    with sqlite3.connect(ROOT/'public.sqlite') as db: tickers=[r[0] for r in db.execute('select c.ticker from companies c left join products p on c.ticker=p.ticker group by c.ticker order by count(p.name) desc,c.ticker')]
    with sqlite3.connect(ROOT/'trials.sqlite') as db: sponsors={r[0].upper() for r in db.execute('select distinct ticker from trials')}
    with sqlite3.connect(ROOT/'market.sqlite') as db, futures.ThreadPoolExecutor(4) as workers:
        db.executescript('create table if not exists daily(ticker text,date text,close real,source text,primary key(ticker,date));create table if not exists filings(ticker text,date text,title text,source text primary key);')
        columns={r[1] for r in db.execute('pragma table_info(daily)')}
        for field,kind in [('open','REAL'),('high','REAL'),('low','REAL'),('volume','INTEGER')]:
            if field not in columns: db.execute(f'alter table daily add column {field} {kind}')
        for i,(p,f) in enumerate(workers.map(lambda t:import_symbol(t,dt.date.today(),(a.all_filings or t in sponsors) and not a.prices_only,a.years),tickers[:a.limit])):
            with db:
                db.executemany("""insert into daily(ticker,date,close,source,open,high,low,volume) values(?,?,?,?,?,?,?,?)
                    on conflict(ticker,date) do update set close=excluded.close, source=excluded.source,
                    open=case when excluded.open is not null or excluded.close!=daily.close then excluded.open else daily.open end,
                    high=case when excluded.high is not null or excluded.close!=daily.close then excluded.high else daily.high end,
                    low=case when excluded.low is not null or excluded.close!=daily.close then excluded.low else daily.low end,
                    volume=coalesce(excluded.volume,daily.volume)""",p)
                db.executemany('insert or replace into filings values(?,?,?,?)',f)
            if i%100==99:print('Processed',i+1,flush=True)
        print('Daily closes, filings:',db.execute('select count(*) from daily').fetchone()[0],db.execute('select count(*) from filings').fetchone()[0])

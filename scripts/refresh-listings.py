"""Import Nasdaq daily closes and filing links for listed securities. Retain prior rows on upstream failures."""
import argparse,concurrent.futures as futures,datetime as dt,json,math,sqlite3,subprocess,time
from pathlib import Path
from urllib.parse import urlencode,urlparse,parse_qs
ROOT=Path(__file__).resolve().parents[1]/'database'
def get(url):
    return json.loads(subprocess.check_output(['curl','-fsSL','--max-time','15','--retry','1','-A','Mozilla/5.0',url],stderr=subprocess.DEVNULL))['data']
def import_symbol(t,day,filings):
    prices=[];docs=[]
    url='https://www.nasdaq.com/market-activity/stocks/'+t.lower()+'/historical'
    try:
        data=get('https://api.nasdaq.com/api/quote/'+t+'/historical?'+urlencode(dict(assetclass='stocks',fromdate=day-dt.timedelta(days=366),todate=day,limit=260)))
        if data and data['symbol']==t:
            for r in data['tradesTable']['rows'] or []:
                date=dt.datetime.strptime(r['date'],'%m/%d/%Y').date();value=float(r['close'].replace('$','').replace(',',''))
                if date<=day and math.isfinite(value) and value>0:prices.append((t,str(date),value,url))
    except (ValueError,KeyError,TypeError,subprocess.CalledProcessError): pass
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
    args=argparse.ArgumentParser();args.add_argument('--limit',type=int);args.add_argument('--all-filings',action='store_true');a=args.parse_args()
    with sqlite3.connect(ROOT/'public.sqlite') as db: tickers=[r[0] for r in db.execute('select c.ticker from companies c left join products p on c.ticker=p.ticker group by c.ticker order by count(p.name) desc,c.ticker')]
    with sqlite3.connect(ROOT/'trials.sqlite') as db: sponsors={r[0].upper() for r in db.execute('select distinct ticker from trials')}
    with sqlite3.connect(ROOT/'market.sqlite') as db, futures.ThreadPoolExecutor(4) as workers:
        db.executescript('create table if not exists daily(ticker text,date text,close real,source text,primary key(ticker,date));create table if not exists filings(ticker text,date text,title text,source text primary key);')
        for i,(p,f) in enumerate(workers.map(lambda t:import_symbol(t,dt.date.today(),a.all_filings or t in sponsors),tickers[:a.limit])):
            with db:
                db.executemany('insert or replace into daily values(?,?,?,?)',p)
                db.executemany('insert or replace into filings values(?,?,?,?)',f)
            if i%100==99:print('Processed',i+1,flush=True)
        print('Daily closes, filings:',db.execute('select count(*) from daily').fetchone()[0],db.execute('select count(*) from filings').fetchone()[0])

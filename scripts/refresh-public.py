"""Build an atomic public issuer and FDA application snapshot from primary sources."""
import argparse
import csv
import datetime
import io
import json
import os
from pathlib import Path
import re
import sqlite3
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
INPUTS = {
    'nasdaq.json': 'https://api.nasdaq.com/api/screener/stocks?tableonly=true&download=true&limit=25000',
    'fda.zip': 'https://www.fda.gov/media/89850/download',
    'nasdaqlisted.txt': 'https://www.nasdaqtrader.com/dynamic/SymDir/nasdaqlisted.txt',
    'otherlisted.txt': 'https://www.nasdaqtrader.com/dynamic/SymDir/otherlisted.txt',
}
INDUSTRIES = {'Biotechnology: Pharmaceutical Preparations','Biotechnology: Biological Products (No Diagnostic Substances)','Other Pharmaceuticals','Pharmaceuticals and Biotechnology'}
ALIASES = {
    'LLY': ['LILLY', 'ELI LILLY CO', 'ELI LILLY AND CO'],
    'MRK': ['MERCK AND CO INC', 'MERCK SHARP AND DOHME LLC', 'MERCK SHARP DOHME'],
    'PFE': ['PFIZER', 'PFIZER INC', 'PFIZER LABS', 'WYETH PHARMS', 'WYETH PHARMS INC', 'WYETH AYERST', 'HOSPIRA', 'HOSPIRA INC', 'SEAGEN'],
    'ABBV': ['ABBVIE', 'ABBVIE INC'],
    'AMGN': ['AMGEN', 'AMGEN INC', 'HORIZON', 'HORIZON THERAP US'],
    'GILD': ['GILEAD', 'GILEAD SCIENCES'],
    'GSK': ['GLAXOSMITHKLINE'],
    'NVO': ['NOVO NORDISK'],
    'VRTX': ['VERTEX PHARMS'],
    'NVS': ['NOVARTIS PHARMS'],
    'REGN': ['REGENERON PHARMS'],
    'BMY': ['BRISTOL MYERS SQUIBB', 'CELGENE', 'CELGENE CORP'],
    'BIIB': ['BIOGEN'],
    'AZN': ['ASTRAZENECA'],
    'SNY': ['SANOFI AVENTIS US', 'GENZYME', 'GENZYME CORP', 'GENZYME SANOFI'],
    'TAK': ['TAKEDA PHARMS USA'],
    'JNJ': ['JOHNSON AND JOHNSON', 'JANSSEN PHARMS', 'JANSSEN BIOTECH', 'JANSSEN PRODS', 'ORTHO MCNEIL JANSSEN', 'JANSSEN PHARMA', 'JANSSEN R AND D', 'JANSSEN RES AND DEV', 'JANSSEN LP', 'ACTELION', 'CENTOCOR INC', 'CENTOCOR ORTHO BIOTECH INC', 'ALZA', 'SCIOS LLC'],
    'ABT': ['ABBOTT', 'ABBOTT LABS'],
    'TEVA': ['TEVA', 'TEVA PHARMS USA', 'TEVA PHARMS', 'TEVA PHARMS USA INC', 'TEVA BRANDED PHARM', 'TEVA PARENTERAL', 'IVAX SUB TEVA PHARMS', 'WATSON LABS TEVA'],
    'BMRN': ['BIOMARIN', 'BIOMARIN PHARM'],
    'ALNY': ['ALNYLAM PHARMS INC'],
    'JAZZ': ['JAZZ', 'JAZZ PHARMS', 'JAZZ PHARMS INC', 'JAZZ PHARMS THERAP', 'JAZZ PHARMS RES'],
    'NBIX': ['NEUROCRINE'],
    'SRPT': ['SAREPTA THERAPS INC'],
    'ACAD': ['ACADIA PHARMS INC'],
    'RARE': ['ULTRAGENYX PHARM INC'],
    'IONS': ['IONIS PHARMS INC'],
    'INCY': ['INCYTE CORP'],
    'UTHR': ['UNITED THERAP'],
    'EXEL': ['EXELIXIS', 'EXELIXIS INC'],
    'ARGX': ['ARGENX BV'],
    'HALO': ['HALOZYME THERAP'],
    'AXSM': ['AXSOME', 'AXSOME MALTA'],
    'BCRX': ['BIOCRYST'],
}
def norm(text):
    words=re.findall(r'[A-Z0-9]+',text.upper())
    while words and words[-1] in {'INC','PLC','LLC','CORP','LTD','LIMITED','CORPORATION','COMPANY','CO'}: words.pop()
    return ' '.join(words)
def load(folder):
    listings={}
    for file,field in [('nasdaqlisted.txt','Symbol'),('otherlisted.txt','ACT Symbol')]:
        with (folder/file).open() as f:
            for r in csv.DictReader(f,delimiter='|'):
                if r.get('Test Issue')=='N':
                    listings[r[field]]='NASDAQ' if field=='Symbol' else {'N':'NYSE','A':'NYSE American','P':'NYSE Arca','Z':'Cboe','V':'IEX'}.get(r['Exchange'],'Other US exchange')
    if not listings: raise ValueError('Invalid exchange directory')
    dbfile=ROOT/'database/public.sqlite'
    with tempfile.NamedTemporaryFile(dir=dbfile.parent,delete=False) as temp: tmp=Path(temp.name)
    try:
        with sqlite3.connect(tmp) as db:
            db.executescript('CREATE TABLE companies(ticker TEXT PRIMARY KEY,name TEXT,exchange TEXT,source TEXT); CREATE TABLE products(ticker TEXT REFERENCES companies, name TEXT, applicant TEXT, application TEXT, PRIMARY KEY(ticker,name,application)); CREATE TABLE metadata(as_of TEXT);')
            db.execute('PRAGMA foreign_keys=ON')
            owners={}
            for r in json.loads((folder/'nasdaq.json').read_text())['data']['rows']:
                t=r['symbol']; name=r['name']
                if r['industry'].strip() not in INDUSTRIES or t not in listings or re.search(r'warrants?|preferred stock|rights to|units consisting',name,re.I):continue
                name=re.split(r' (?:Common (?:Stock|Shares)|Ordinary Shares|American Depositary|ADS representing|Class [AB] Common)',name,flags=re.I)[0]
                db.execute('insert into companies values(?,?,?,?)',(t,name,listings[t],'https://www.nasdaq.com'+r['url']))
                for alias in [name,*ALIASES.get(t,[])]:owners.setdefault(norm(alias),set()).add(t)
            with zipfile.ZipFile(folder/'fda.zip') as z:
                def rows(name):return csv.DictReader(io.StringIO(z.read(name+'.txt').decode('cp1252',errors='replace')),delimiter='\t')
                applications={r['ApplNo']:r['SponsorName'] for r in rows('Applications')}
                for r in rows('Products'):
                    app=r['ApplNo']; applicant=applications.get(app,''); ts=owners.get(norm(applicant),set())
                    if len(ts)==1 and r['DrugName'].strip():db.execute('insert or ignore into products values(?,?,?,?)',(next(iter(ts)),r['DrugName'].strip(),applicant,app))
            counts=[db.execute('select count(*) from '+t).fetchone()[0] for t in ('companies','products')]
            if min(counts)<100:raise ValueError('Unexpected upstream coverage; previous database retained')
            db.execute('insert into metadata values(?)',(datetime.date.today().isoformat(),))
        os.replace(tmp,dbfile)
        print('Issuer listings, FDA product/application references:',*counts)
    finally:tmp.unlink(missing_ok=True)
if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--inputs',type=Path);args=parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        folder=args.inputs or Path(tmp)
        if not args.inputs:
            for name,url in INPUTS.items():subprocess.run(['curl','-fsSL','--retry','2','--max-time','90','-A','Mozilla/5.0',url,'-o',str(folder/name)],check=True)
        load(folder)

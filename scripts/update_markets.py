import json, math, time, re
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo
from urllib.request import Request, urlopen
from urllib.parse import quote, urlencode

ROOT = Path(__file__).resolve().parent
if ROOT.name == 'scripts': ROOT = ROOT.parent
OUT = ROOT / 'data' / 'markets.json'
GROUPS = {'US':['NASDAQ100','S&P500','US10Y','VIX','USD/JPY'], 'EU':['EURO STOXX50','DAX','FTSE100','EUR/JPY','EUR/USD'], 'JP':['NIKKEI225','TOPIX','GROWTH250','JGB10Y','USD/JPY'], 'CN':['SHANGHAI','CSI300','SHENZHEN','USD/CNY','CNY/JPY'], 'HK':['HANG SENG','HANG SENG TECH','HSCEI','USD/HKD','HKD/JPY']}
YAHOO = dict(zip([x for x in dict.fromkeys(sum(GROUPS.values(),[])) if x not in ('TOPIX','GROWTH250','JGB10Y')], ['^NDX','^GSPC','^TNX','^VIX','JPY=X','^STOXX50E','^GDAXI','^FTSE','EURJPY=X','EURUSD=X','^N225','000001.SS','000300.SS','399001.SZ','CNY=X','CNYJPY=X','^HSI','HSTECH.HK','^HSCE','HKD=X','HKDJPY=X']))
TV={'GROWTH250':'TSE:MOS','JGB10Y':'TVC:JP10Y'}
FIELDS=['name','description','type','close','change','change_abs','currency','exchange']
def now(): return datetime.now(timezone.utc).isoformat()
def num(v):
    v=float(str(v).replace(',',''))
    if not math.isfinite(v): raise ValueError('Nonfinite number')
    return v
def request(url,payload=None):
    req=Request(url,data=None if payload is None else json.dumps(payload).encode(),headers={'User-Agent':'Mozilla/5.0','Content-Type':'application/json','Accept':'*/*'})
    with urlopen(req,timeout=25) as r: return r.read().decode('utf-8')
def record(symbol,source,p,d,pct,stamp=None,**extra):
    p,d,pct=map(num,(p,d,pct)); prev=p-d
    if p<=0 or prev<=0: raise ValueError('Invalid price')
    if abs(d/prev*100-pct)>0.06: raise ValueError('Inconsistent change')
    return dict(symbol=symbol,source=source,price=p,previousClose=prev,change=d,changePercent=pct,quoteTimeUTC=stamp,fetchedAtUTC=now(),status='OK',**extra)
def yahoo_meta(symbol,result):
    m=result['meta']
    p=num(m['regularMarketPrice'])
    zone=ZoneInfo(m['exchangeTimezoneName'])
    stamp=datetime.fromtimestamp(m['regularMarketTime'],timezone.utc)
    quote_day=stamp.astimezone(zone).date()
    dates=result['timestamp']; closes=result['indicators']['quote'][0]['close']
    if len(dates)!=len(closes): raise ValueError('Daily history length mismatch')
    prior={}
    for ts,close in zip(dates,closes):
        day=datetime.fromtimestamp(ts,timezone.utc).astimezone(zone).date()
        if day<quote_day and close is not None:
            prior[day]=num(close)
    if not prior: raise ValueError('No prior trading day in daily history')
    prev_day=max(prior); prev=prior[prev_day]
    if prev<=0: raise ValueError('Invalid previous close')
    d=p-prev; calculated=d/prev*100
    reported=m.get('regularMarketChangePercent')
    pct=calculated if reported is None else num(reported)
    print(f'  Yahoo {symbol}: quoteDay={quote_day}, priorDay={prev_day}, price={p}, previousClose={prev}, reportedPct={reported}, calculatedPct={calculated}',flush=True)
    extra=dict(unit='percent',changeBasisPoints=round(d*100,6)) if symbol=='^TNX' else {}
    return record(symbol,'Yahoo Finance',p,d,pct,stamp.isoformat(),currency=m.get('currency'),changeBasis='previousTradingDayClose_5d',**extra)
def yahoo(symbol):
    url='https://query1.finance.yahoo.com/v8/finance/chart/'+quote(symbol,safe='')+'?'+urlencode({'interval':'1d','range':'5d'})
    result=json.loads(request(url))['chart']['result'][0]
    return yahoo_meta(symbol,result)
def topix_parse(html):
    # Next.js flight payload is a JSON-escaped string; decode before matching.
    for match in re.finditer(r'self\.__next_f\.push\((\[1,.*?\])\)\s*;?\s*</script>',html,re.S):
        try: chunk=json.loads(match.group(1))[1]
        except (ValueError,IndexError): continue
        for hit in re.finditer(r'\{"indexCode":"998405\.T"',chunk):
            try:
                obj,_=json.JSONDecoder().raw_decode(chunk[hit.start():]); return record('998405.T','Yahoo Japan',obj['price']['value'],obj['changePrice']['value'],obj['changePriceRate']['value'],quoteLocalTime=obj.get('localTime'),quoteTimezone='Asia/Tokyo',currency='JPY')
            except (ValueError,KeyError): continue
    raise ValueError('TOPIX structured quote not found')
def topix(): return topix_parse(request('https://finance.yahoo.co.jp/indices/list'))
def tv_parse(symbol,raw):
    rows=[r for r in raw['data'] if r['s']==symbol]
    if len(rows)!=1: raise ValueError('Unexpected symbol count')
    q=dict(zip(FIELDS,rows[0]['d']))
    extra={'currency':q['currency']}
    if symbol in ('TVC:JP10Y','TVC:US10Y'): extra.update(unit='percent',changeBasisPoints=num(q['change_abs'])*100)
    return record(symbol,'TradingView',q['close'],q['change_abs'],q['change'],**extra)
def tradingview(symbol):
    return tv_parse(symbol,json.loads(request('https://scanner.tradingview.com/global/scan',{'symbols':{'tickers':[symbol],'query':{'types':[]}},'columns':FIELDS})))
def us10y():
    try:
        return yahoo('^TNX')
    except Exception as exc:
        q=tradingview('TVC:US10Y')
        q['fallbackReason']=str(exc)
        return q

def main():
    old={}
    if OUT.exists(): old=json.loads(OUT.read_text(encoding='utf-8'))['quotes']
    quotes={}; labels=list(dict.fromkeys(sum(GROUPS.values(),[])))
    for i,label in enumerate(labels,1):
        for attempt in range(3):
            try:
                q=us10y() if label=='US10Y' else topix() if label=='TOPIX' else tradingview(TV[label]) if label in TV else yahoo(YAHOO[label]); break
            except Exception as e:
                error=str(e)
                print(f"  {label} attempt {attempt+1}/3: {type(e).__name__}: {e}", flush=True)
                if attempt<2: time.sleep(3)
        else:
            q=dict(old.get(label,{})); q.update(status='STALE' if 'price' in q else 'ERROR',error=error,lastAttemptUTC=now())
        quotes[label]=q
        print(f'[{i}/24] {label}: {q["status"]} {q.get("price",q.get("error"))}',flush=True)
        time.sleep(2)
    count=sum(q['status']=='OK' for q in quotes.values())
    OUT.parent.mkdir(parents=True,exist_ok=True)
    temp=OUT.with_suffix('.tmp'); temp.write_text(json.dumps(dict(schemaVersion='1.0',updatedAtUTC=now(),successCount=count,count=len(labels),markets=GROUPS,quotes=quotes),ensure_ascii=False,indent=2,allow_nan=False),encoding='utf-8'); temp.replace(OUT)
    print(f'Completed: {count}/24\nSaved: {OUT}')
    return 0 if count==24 else 1
if __name__=='__main__': raise SystemExit(main())

import argparse, json, math, re, time
from pathlib import Path
from datetime import datetime, date, timedelta, timezone
from urllib.request import Request, urlopen
from urllib.parse import quote, urlencode
from urllib.error import HTTPError

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'data' / 'charts'
SYMBOLS = {'nasdaq':'^NDX', 'SP500':'^GSPC', 'nikkei':'^N225', 'SKHY':'000660.KS'}

def validate(data, code):
    if data['code'] != code or data['schemaVersion'] != '1.0' or not data['currency']:
        raise ValueError('Invalid metadata')
    rows = data['prices']
    dates = [date.fromisoformat(r['date']) for r in rows]
    if not dates or dates != sorted(set(dates)) or not all(math.isfinite(r['close']) and r['close'] > 0 for r in rows):
        raise ValueError('Invalid prices')
    return data

def fetch(code, start=None):
    symbol = SYMBOLS.get(code, code)
    params = {'interval':'1d', 'events':'splits'}
    if start is None:
        params['range'] = '5y'
    else:
        params.update(period1=int(datetime.combine(start, datetime.min.time(), timezone.utc).timestamp()), period2=int(time.time())+86400)
    url = 'https://query1.finance.yahoo.com/v8/finance/chart/' + quote(symbol,safe='') + '?' + urlencode(params)
    req = Request(url, headers={'User-Agent':'Mozilla/5.0','Accept':'application/json'})
    with urlopen(req,timeout=30) as response:
        result = json.load(response)['chart']['result'][0]
    meta = result['meta']
    zone = timezone(timedelta(seconds=meta['gmtoffset']))
    rows = {}
    stamps = result['timestamp']
    market_time = meta.get('regularMarketTime')
    market_day = datetime.fromtimestamp(market_time,zone).date().isoformat() if isinstance(market_time,(int,float)) and market_time > 0 else None
    market_price = meta.get('regularMarketPrice')
    for stamp, close in zip(stamps,result['indicators']['quote'][0]['close'],strict=True):
        day = datetime.fromtimestamp(stamp,zone).date().isoformat()
        if close is not None and math.isfinite(close) and close > 0:
            rows[day] = {'date':day,'close':close}
        elif stamp == max(stamps) and day == market_day and isinstance(market_price,(int,float)) and math.isfinite(market_price) and market_price > 0:
            rows[day] = {'date':day,'close':market_price,'provisional':True}
    data = {'schemaVersion':'1.0','code':code,'currency':meta['currency'],'source':'Yahoo Finance','prices':[rows[d] for d in sorted(rows)]}
    return validate(data,code), bool(result.get('events',{}).get('splits'))

def update(code, full=False):
    if not re.fullmatch(r'[A-Za-z0-9.^=_-]+',code) or code in ('.','..'):
        raise ValueError('Invalid code')
    path = OUT / (code+'.json')
    old = None
    if path.exists() and not full:
        old = validate(json.loads(path.read_text(encoding='utf-8-sig')),code)
    start = date.fromisoformat(old['prices'][-1]['date'])-timedelta(days=7) if old else None
    data, split = fetch(code,start)
    if old:
        if data['currency'] != old['currency']:
            raise ValueError('Currency changed')
        prior = {r['date']:r for r in old['prices']}
        # Ignore changes to the latest stored bar: it may have been intraday.
        # Older overlapping changes or split events still trigger a full refresh.
        changed = any(r['date'] in prior and r['date'] != old['prices'][-1]['date'] and not r.get('provisional') and not prior[r['date']].get('provisional') and not math.isclose(r['close'],prior[r['date']]['close'],rel_tol=1e-5) for r in data['prices'])
        if split or changed:
            time.sleep(2)
            data,_ = fetch(code)
        else:
            for r in data['prices']:
                existing = prior.get(r['date'])
                if r.get('provisional') and existing and not existing.get('provisional'):
                    continue
                prior[r['date']] = r
            data['prices'] = [prior[d] for d in sorted(prior)]
        if data['prices'][-1]['date'] < old['prices'][-1]['date']:
            raise ValueError('Returned history is older than existing history')
    end = date.fromisoformat(data['prices'][-1]['date'])
    try: cutoff = end.replace(year=end.year-5)
    except ValueError: cutoff = end.replace(year=end.year-5,day=28)
    data['prices'] = [r for r in data['prices'] if date.fromisoformat(r['date']) >= cutoff]
    validate(data,code)
    temp = path.with_suffix('.tmp')
    temp.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'),allow_nan=False),encoding='utf-8')
    temp.replace(path)
    return data

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--full',action='store_true')
    args=parser.parse_args()
    latest=json.loads((ROOT/'data'/'latest.json').read_text(encoding='utf-8-sig'))
    codes=list(dict.fromkeys(s['code'] for s in latest['stocks']))
    OUT.mkdir(parents=True,exist_ok=True)
    failed=[]
    for i,code in enumerate(codes,1):
        for attempt in range(3):
            try:
                d=update(code,args.full); p=d['prices']; print(f'[{i}/{len(codes)}] OK {code}: {len(p)} rows | {p[0]["date"]} - {p[-1]["date"]} | {p[-1]["close"]:.2f} {d["currency"]}'+(' | PROVISIONAL' if p[-1].get('provisional') else ''),flush=True); break
            except Exception as exc:
                print(f'[{i}/{len(codes)}] ERROR {code}: {exc}',flush=True)
                if attempt==2: failed.append(code)
                else: time.sleep(60 if isinstance(exc,HTTPError) and exc.code==429 else 5*(attempt+1))
        time.sleep(2)
    print(f'Completed: {len(codes)-len(failed)}/{len(codes)}')
    if failed: print('Failed (existing files retained where available): '+', '.join(failed))
    return int(not codes or len(failed) == len(codes))

if __name__=='__main__':
    raise SystemExit(main())

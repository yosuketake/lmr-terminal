'use strict';
const $=id=>document.getElementById(id), statuses=[['環境確認','MARKET CHECK','#829cff'],['優先投資','PRIORITY','#44b8ff'],['投資検討','INVESTMENT','#a0e3f1'],['保有継続','STANDBY','#a6c2a3'],['購入制限','RESTRICTED','#ffb43c'],['資産転換','ROTATION','#ff5543']], sectors=['ハイテク','ヘルスケア','金融','生活必需品','一般消費財','住宅','資本財・産業'];
let stocks=[], historyData=null;
const statusNames=['市場環境確認','優先投資候補','積極的な投資検討','中立・保有継続','新規購入禁止・保有再評価','ローテーション対象','対象外'];
statuses.push(['対象外','EXCLUDED','#999999'],['判定不明','UNKNOWN','#999999']);
function statusIndex(status){if(status==='ローテーション優先対象')return 5;const i=statusNames.indexOf(status);return i<0?7:i;}
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(v,pct=false)=>Number.isFinite(v)?(pct?(v*100).toFixed(1)+'%':v.toLocaleString('en-US',{maximumFractionDigits:2,minimumFractionDigits:2})):'—';
async function loadData(){
 const read=async name=>{const r=await fetch('data/'+name+'.json',{cache:'no-store'});if(!r.ok)throw Error(name+' HTTP '+r.status);return r.json()};
 const [latest,hist]=await Promise.all([read('latest'),read('history')]);
 if(latest.schemaVersion!=='1.0'||hist.schemaVersion!=='1.0'||!Array.isArray(latest.stocks)||latest.count!==latest.stocks.length||latest.dataDate!==hist.dataDate)throw Error('JSON schema/date mismatch');
 const seen=new Set();sectors.length=0;
 stocks=latest.stocks.map(r=>{const i=statusIndex(r.status);if(i===7)console.warn('Unknown stock status:',r.code,r.status);if(!r.code||seen.has(r.code))throw Error('Invalid stock: '+r.code);seen.add(r.code);if(!sectors.includes(r.sector))sectors.push(r.sector);return [r.code,sectors.indexOf(r.sector),i,Number.isFinite(r.expectedReturn)?r.expectedReturn*100:null,r]});
 for(const k of ['drawdown','expectedReturn','targetPrice','currentEPS','nextEPS']){const q=hist.series?.[k];if(!Array.isArray(q?.labels)||stocks.some(r=>!Array.isArray(q.values?.[r[0]])||q.values[r[0]].length!==q.labels.length))throw Error('Invalid history: '+k)}
 historyData=hist;$('dataDate').textContent=latest.dataDate;sectorOptions();
}
function sectorOptions(){$('sector').innerHTML='<option value="all">全セクター</option>'+sectors.map((s,i)=>`<option value="${i}">${esc(s)}</option>`).join('')}

const markets=[['米国',106.00,52.73,['NASDAQ 100','S&P 500','US10Y','VIX','USD/JPY']],['欧州',188.68,42.38,['EURO STOXX 50','DAX','FTSE 100','EUR/JPY','EUR/USD']],['日本',319.69,58.25,['NIKKEI 225','TOPIX','GROWTH 250','USD/JPY','JGB 10Y']],['中国',301.47,63.15,['SHANGHAI','CSI 300','SHENZHEN','USD/CNY','CNY/JPY']],['香港',294.17,72.95,['HANG SENG','HANG SENG TECH','HSCEI','USD/HKD','HKD/JPY']]];let selected='',period=1,filter=-1,market=0,nav=0;
const cities=[['ニューヨーク','NEW YORK','America/New_York'],['ロンドン','LONDON','Europe/London'],['東京','TOKYO','Asia/Tokyo'],['上海','SHANGHAI','Asia/Shanghai'],['香港','HONG KONG','Asia/Hong_Kong']];
function marketRender(){ $('markets').innerHTML=markets.map((m,i)=>`<button data-market="${i}" class="${i===market?'active':''}">${m[0]}</button>`).join('');$('markers').innerHTML=markets.map((m,i)=>`<g data-map-market="${i}" style="cursor:pointer" fill="none" stroke="${i===market?'#ffb43c':'#b3dda0'}"><circle cx="${m[1]}" cy="${m[2]}" r="8" opacity=".6"/><circle cx="${m[1]}" cy="${m[2]}" r="5"/><circle cx="${m[1]}" cy="${m[2]}" r="2.5" fill="${i===market?'#ffb43c':'#b3dda0'}"/><title>${m[0]} / ${cities[i][1]}</title></g>`).join('');$('marketdata').innerHTML=`<div class="marketbanner"><div><b>${markets[market][0]}市場</b><small>${cities[market][0]} / ${cities[market][1]}</small></div><div><small>現地時刻</small><strong id="localclock"></strong></div></div>`+marketRows();clock();}
$('markers').addEventListener('click',e=>{const g=e.target.closest('[data-map-market]');if(g){market=+g.dataset.mapMarket;marketRender()}});
function unitFor(code,currency){return /^(nasdaq|sp500|nikkei|\^NDX|\^GSPC|\^N225)$/i.test(code)?'PTS':currency||(/^(SKHY|000660\.KS)$/i.test(code)||/\.K[SQ]$/i.test(code)?'KRW':/\.T$/i.test(code)?'JPY':'USD');}
function money(v,u,eps=false){return Number.isFinite(v)?v.toLocaleString('en-US',{minimumFractionDigits:!eps&&['KRW','JPY','PTS'].includes(u)?0:2,maximumFractionDigits:!eps&&['KRW','JPY','PTS'].includes(u)?0:2}):'—';}
function chart(s){const r=s[4],u=unitFor(s[0]);const fields=[['現在株価','price'],['目標株価','targetPrice'],['52週高値','high52w'],['下落率','drawdown'],['実績PER','trailingPER'],['予想PER','forwardPER'],['今期予想EPS','currentEPS'],['来期予想EPS','nextEPS']];return `<div class="detail"><b>対象識別完了 — ${esc(s[0])}</b><small>TARGET LOCK</small><div class="panel green">${fields.map(([n,k])=>`<div class="marketrow"><div>${n}</div><b>${['price','targetPrice','high52w','currentEPS','nextEPS'].includes(k)?money(r[k],u,k.endsWith('EPS')):fmt(r[k],k==='drawdown')}</b><strong class="detail-unit">${Number.isFinite(r[k])&&['price','targetPrice','high52w','currentEPS','nextEPS'].includes(k)?u:''}</strong></div>`).join('')}</div><div class="panel green"><h2>株価変動解析<small>PRICE ANALYSIS</small></h2><div class="price-summary">${money(r.price,u)} <small class="inline-unit">${u}</small> <span>期待 ${fmt(r.expectedReturn,true)}</span></div><div class="buttons">${['1週','1月','3月','1年','5年'].map((p,i)=>`<button data-period="${i}" class="${period===i?'active':''}">${p}</button>`).join('')}</div><div id="pricechart" class="pricechart" role="status">株価データ読込中</div></div></div>`;}
function render(){ $('tiles').innerHTML=statuses.slice(0,6).map((s,i)=>`<button class="tile ${filter===i?'active':''}" style="--c:${s[2]}" data-filter="${i}"><b>${esc(s[0])}</b><small>${s[1]}</small><strong>${String(stocks.filter(x=>x[2]===i).length).padStart(2,'0')}</strong></button>`).join('');let list=stocks.filter(s=>($('sector').value==='all'||s[1]===Number($('sector').value))&&(filter===-1||s[2]===filter)&&(nav===0||nav===1&&s[2]<=2||nav===2&&s[2]===4||nav===3&&s[2]===5));if($('sort').value!=='original')list.sort((a,b)=>($('sort').value==='desc'?(b[3]??-Infinity)-(a[3]??-Infinity):(a[3]??Infinity)-(b[3]??Infinity)));$('stocks').innerHTML=list.map(s=>`<article class="stock ${selected===s[0]?'selected':''}" style="--c:${statuses[s[2]][2]}"><button class="head" data-stock="${esc(s[0])}" aria-expanded="${selected===s[0]}"><div class="ticker">${esc(s[0])}<small>${esc(sectors[s[1]])}</small></div><div class="status">${statuses[s[2]][0]}<small>${statuses[s[2]][1]}</small></div><div class="ret">${fmt(s[4].expectedReturn,true)}</div></button>${selected===s[0]?chart(s):''}</article>`).join('')||'該当銘柄なし';$('nav').innerHTML=['全監視','投資候補','制限対象','転換対象'].map((n,i)=>`<button data-nav="${i}" class="${nav===i?'active':''}">${n}</button>`).join('');loadChart();}
$('sector').innerHTML='<option value="all">全セクター</option>'+sectors.map((s,i)=>`<option value="${i}">${s}</option>`).join('');$('sector').onchange=render;$('sort').onchange=render;document.addEventListener('click',e=>{let b=e.target.closest('button');if(!b)return;let d=b.dataset;if(d.market!==undefined){market=+d.market;marketRender()}if(d.filter!==undefined){filter=filter===+d.filter?-1:+d.filter;nav=0;render()}if(d.stock!==undefined){selected=selected===d.stock?'':d.stock;period=1;render()}if(d.period!==undefined){period=+d.period;render()}if(d.nav!==undefined){nav=+d.nav;filter=-1;render()}});
const logs=['LMR UNIX SYSTEM / RELEASE 02.08','Copyright (C) 2026 LIM Research','login: tactical_terminal','authentication: verified','Initializing terminal kernel...','[ OK ] virtual memory initialized','[ OK ] display controller detected','[ OK ] Japanese character set loaded','[ OK ] establishing data interface','[ OK ] tactical display modules loaded','Starting LMR tactical terminal...','System ready.'];const wait=ms=>new Promise(r=>setTimeout(r,ms));$('login').onsubmit=async e=>{e.preventDefault();if(!['36220','mitsurudesuyo','guestuser','mizutanisandesuyo'].includes($('pw').value)){$('authstatus').textContent='認証失敗 / ACCESS DENIED';$('authmode').textContent='DENIED';$('auth').classList.add('denied');return}const loginIdentity=$('pw').value;document.querySelectorAll('.login-identity').forEach(el=>{el.textContent=loginIdentity;});$('pw').value='';$('login').querySelector('button').disabled=true;$('authstatus').textContent='認証完了 / ACCESS GRANTED';$('authmode').textContent='GRANTED';$('authvertical').textContent='認証完了';$('accessbanner').textContent='ACCESS GRANTED';$('auth').classList.remove('denied');$('auth').classList.add('granted');await wait(350);$('auth').hidden=true;$('boot').hidden=false;$('boot').textContent='';try{await loadData()}catch(err){$('boot').textContent='[ ERROR ] JSON DATA LOAD FAILED\n'+err.message+'\nローカルHTTPサーバーとJSONファイルを確認してください。\n再読み込みで再試行。';return}for(const l of [...logs.slice(0,9),'[ OK ] JSON data mounted','[ OK ] target database: '+stocks.length+' records',...logs.slice(9)]){$('boot').textContent+=l+'\n';await wait(140)}await wait(390);$('boot').hidden=true;marketRender();render();$('terminal').hidden=false;refreshMarkets();setInterval(refreshMarkets,30*60*1000);document.querySelectorAll('#terminal > .panel').forEach((p,i)=>{p.classList.add('power');p.style.animationDelay=i*210+'ms';});};$('reboot').onclick=()=>location.reload();function clock(){$('clock').textContent=new Date().toLocaleTimeString('ja-JP',{timeZone:'Asia/Tokyo',hour12:false});if($('localclock'))$('localclock').textContent=new Date().toLocaleTimeString('ja-JP',{timeZone:cities[market][2],hour12:false})}clock();setInterval(clock,1000);

// STEP 04: independent SVG chart; fetch only the expanded ticker.
const chartCache=new Map();
async function loadChart(){
 const el=$('pricechart'), code=selected, span=period;
 if(!el)return;
 try{
  if(!chartCache.has(code)){
   const pending=fetch('data/charts/'+encodeURIComponent(code)+'.json',{cache:'no-store'}).then(async r=>{
    if(!r.ok)throw Error('HTTP '+r.status);
    const d=JSON.parse((await r.text()).replace(/^\uFEFF/,''));
    if(d.schemaVersion!=='1.0'||d.code!==code||!Array.isArray(d.prices)||!d.prices.length||!d.prices.every((p,i)=>/^\d{4}-\d{2}-\d{2}$/.test(p.date)&&Number.isFinite(p.close)&&p.close>0&&(!i||p.date>d.prices[i-1].date)))throw Error('Invalid chart data');
    return d;
   }).catch(e=>{chartCache.delete(code);throw e});
   chartCache.set(code,pending);
  }
  const d=await chartCache.get(code);
  if($('pricechart')!==el||selected!==code||period!==span)return;
  drawPriceChart(el,d,stocks.find(s=>s[0]===code)[4].targetPrice,span);
 }catch(e){if($('pricechart')===el)el.textContent='株価データ取得失敗 / '+e.message;}
}
function drawPriceChart(el,d,target,span){
 const all=d.prices,last=all.at(-1), end=Date.parse(last.date), start=new Date(end);
 if(span===0)start.setUTCDate(start.getUTCDate()-7);
 else {const day=start.getUTCDate();start.setUTCDate(1);start.setUTCMonth(start.getUTCMonth()-[0,1,3,12,60][span]);const max=new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+1,0)).getUTCDate();start.setUTCDate(Math.min(day,max));}
 const rows=all.filter(p=>Date.parse(p.date)>=+start), hasTarget=Number.isFinite(target)&&target>0;
 const vals=rows.map(p=>p.close);if(hasTarget)vals.push(target);
 const lo=Math.min(...vals),hi=Math.max(...vals),pad=Math.max((hi-lo)*.035,hi*.005),low=Math.max(0,lo-pad),high=hi+pad;
 const raw=(high-low)/5,base=10**Math.floor(Math.log10(raw)),step=([1,2,2.5,5,10].find(n=>n*base>=raw)||10)*base;
 const min=Math.max(0,Math.floor(low/step)*step),max=Math.ceil(high/step)*step,nTicks=Math.round((max-min)/step);
 const unit=unitFor(d.code,d.currency);
 const W=340,H=188,L=57,R=330,T=22,B=158, first=Date.parse(rows[0].date);
 const x=p=>first===end?(L+R)/2:L+(Date.parse(p.date)-first)/(end-first)*(R-L),y=v=>B-(v-min)/(max-min)*(B-T);
 const f=v=>v.toLocaleString('en-US',{maximumFractionDigits:['KRW','JPY','PTS'].includes(unit)?0:2});
 let grid='';for(let i=0;i<=nTicks;i++){const v=min+step*i, yy=y(v);grid+=`<line x1="${L}" x2="${R}" y1="${yy}" y2="${yy}" class="chart-grid"/><text x="${L-5}" y="${yy+3}" text-anchor="end">${f(v)}</text>`;}
 const ticks=[...new Set([0,Math.floor((rows.length-1)/2),rows.length-1])];
 for(const i of ticks){const p=rows[i],xx=x(p);grid+=`<line x1="${xx}" x2="${xx}" y1="${T}" y2="${B}" class="chart-grid"/><text x="${xx}" y="${B+15}" text-anchor="${i===0?'start':i===rows.length-1?'end':'middle'}">${p.date.slice(2)}</text>`;}
 const path=rows.map((p,i)=>`${i?'L':'M'}${x(p).toFixed(2)} ${y(p.close).toFixed(2)}`).join(' ');
 el.innerHTML=`<div class="chart-meta"><span>${esc(unit)} / 日足終値</span><span>${esc(last.date)}</span></div><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(d.code)} 株価推移"><title>${esc(d.code)} ${esc(rows[0].date)} – ${esc(last.date)}</title>${grid}<path d="M${L} ${T}V${B}H${R}" class="chart-axis"/>${hasTarget?`<path d="M${L} ${y(target)}H${R}" class="chart-target"/>`:''}<path d="${path}" class="chart-price"/><circle cx="${x(last)}" cy="${y(last.close)}" r="2.5" class="chart-dot"/></svg><div class="chart-meta"><span>終値 ${f(last.close)}</span>${hasTarget?`<span class="chart-target-label">目標 ${f(target)}</span>`:''}</div><div class="chart-meta"><span>${esc(rows[0].date)} ～ ${esc(last.date)}</span><span>${rows.length}件</span></div>`;
}

// STEP05: market snapshot, independent of stock database.
let marketSnapshot=null, marketReadError=false, marketReading=false;
const marketKeys=['US','EU','JP','CN','HK'];
const marketAliases={'NASDAQ 100':'NASDAQ100','S&P 500':'S&P500','EURO STOXX 50':'EURO STOXX50','FTSE 100':'FTSE100','NIKKEI 225':'NIKKEI225','GROWTH 250':'GROWTH250','JGB 10Y':'JGB10Y','CSI 300':'CSI300'};
function marketRows(){
 const snapshot=marketSnapshot;
 const date=snapshot?new Date(snapshot.updatedAtUTC).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo',hour12:false}):'—';
 const rows=markets[market][3].map(n=>{
  const key=marketAliases[n]||n,q=snapshot?.quotes[key],bond=key==='JGB10Y'||key==='US10Y';
  const digits=bond?3:n.includes('/')? (n==='USD/JPY'||n==='EUR/JPY'?3:4):2;
  const price=Number.isFinite(q?.price)?q.price.toLocaleString('en-US',{minimumFractionDigits:digits,maximumFractionDigits:digits})+(bond?'%':''):'—';
  const v=bond?q?.changeBasisPoints:q?.changePercent;
  const change=Number.isFinite(v)?(v>0?'+':'')+v.toFixed(bond?1:2)+(bond?'bp':'%'):'—';
  const cls=Number.isFinite(v)?v>0?'market-up':v<0?'market-down':'':'';
  const stale=q&&q.status!=='OK';
  return `<div class="marketrow marketquote"><div>${esc(n)}${stale?'<small class="market-alert">'+(q.status==='STALE'?'前回値':'取得失敗')+'</small>':''}</div><b>${price}</b><strong class="${cls}">${change}</strong></div>`;
 }).join('');
 return rows+`<div class="market-update"><span>取得日時 JST ${esc(date)}</span><span>${marketReadError?'<b class="market-alert">読込失敗'+(snapshot?' / 前回値':'')+'</b>':snapshot?`<span class="${snapshot.successCount<snapshot.count?'market-alert':''}">${snapshot.successCount}/${snapshot.count} 取得</span>`:'読込中'}</span></div>`;
}
async function refreshMarkets(){
 if(marketReading)return;marketReading=true;
 try{
  const r=await fetch('data/markets.json',{cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status);
  const d=JSON.parse((await r.text()).replace(/^\uFEFF/,''));
  if(d.schemaVersion!=='1.0'||d.count!==24||!Number.isFinite(Date.parse(d.updatedAtUTC))||!d.quotes||Object.keys(d.quotes).length!==24||!marketKeys.every((k,i)=>Array.isArray(d.markets?.[k])&&d.markets[k].length===5&&markets[i][3].every(n=>d.markets[k].includes(marketAliases[n]||n)&&Object.prototype.hasOwnProperty.call(d.quotes,marketAliases[n]||n)))||!Object.values(d.quotes).every(q=>q&&['OK','STALE','ERROR'].includes(q.status)&&(q.status==='ERROR'||Number.isFinite(q.price)&&Number.isFinite(q.changePercent)))||d.successCount!==Object.values(d.quotes).filter(q=>q.status==='OK').length)throw Error('Invalid market snapshot');
  marketSnapshot=d;marketReadError=false;
 }catch(e){marketReadError=true;console.warn('Market snapshot:',e);}
 finally{marketReading=false;marketRender();}
}

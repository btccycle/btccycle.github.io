#!/usr/bin/env node
/**
 * Weekday-rotating X drafts: liquidity / money-market / gold / cycle topics.
 *
 *   node scripts/rotate-posts.mjs --data data.json --macro macro.json --out out [--site URL] [--date YYYY-MM-DD] [--topic NAME]
 *
 * Run AFTER scripts/draft-posts.mjs (Thursday's cycle post reuses its out/drafts-*.json and card).
 * Weekday is taken in America/New_York.
 *   Mon gold · Tue stress · Wed events · Thu cycle · Fri liquidity · Sat weekly article (X Article, long form) · Sun rest
 *   Any day with |BTC 24h| > 5%: an "alert" post leads, the day's topic follows.
 *   Every posting day also gets a "view" post: an opinion tied to the thesis "BTC price = size of surplus
 *   liquidity" plus a 4–8 week liquidity outlook voted from TGA, SOFR−IORB, reserves, Fed assets and M2.
 *
 * macro.json:
 *   series : {WALCL:[[date,millions]], WTREGEN:[[date,millions]], RRPONTSYD:[[date,billions]], SOFR:[[date,pct]], IORB:[[date,pct]],
 *             WRESBAL:[[date,millions]], M2SL:[[date,billions]]}   (FRED CSV values as published)
 *   gold   : {price, w1Start, ytdStart}   ← CoinGecko pax-gold (markets price; 7d chart prices[0]; ytd chart prices[0])
 *   btc    : {ytdStart}                   ← CoinGecko bitcoin ytd chart prices[0]
 *   events : [{date:"YYYY-MM-DD", ko:"…", en:"…"}]   (Wednesday; optional)
 * Writes out/post-<date>.json, out/post-<date>.md, out/post-card-ko.png, out/post-card-en.png
 */
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here=path.dirname(fileURLToPath(import.meta.url)), root=path.resolve(here,'..');
const arg=k=>{ const i=process.argv.indexOf('--'+k); return i>0?process.argv[i+1]:null; };
const outDir=path.resolve(arg('out')||'out'); fs.mkdirSync(outDir,{recursive:true});
const readJ=p=>{ try{ return p&&fs.existsSync(p)?JSON.parse(fs.readFileSync(p,'utf8')):null; }catch(e){ console.error('bad json',p,e.message); return null; } };
const data=readJ(arg('data'))||{}, macro=readJ(arg('macro'))||{}, S=macro.series||{};
const site=(arg('site')||'').replace(/\/?$/,'/'), url=site.startsWith('http')?site:'';
const today=arg('date')||new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York'}).format(new Date());
const wd=new Date(today+'T12:00:00Z').getUTCDay();
const ROT=['rest','gold','stress','events','cycle','liquidity','weekly'];
let topic=arg('topic')||ROT[wd];
const warnings=[];

/* ---------- data ---------- */
const ser=k=>(S[k]||[]).filter(r=>r&&r[0]&&r[1]!==''&&r[1]!=null&&isFinite(+r[1])).map(r=>[r[0],+r[1]]).sort((a,b)=>a[0]<b[0]?-1:1);
const W=ser('WALCL'), T=ser('WTREGEN'), R=ser('RRPONTSYD'), SO=ser('SOFR'), IO=ser('IORB').filter(r=>r[0]<=today);
const atOrBefore=(arr,d)=>{ let v=null; for(const r of arr){ if(r[0]<=d) v=r; else break; } return v; };
const daysOld=d=>d?Math.round((Date.parse(today)-Date.parse(d))/864e5):null;
// weekly net liquidity (billions): Fed assets + RRP - TGA, on dates where both WALCL and TGA exist
const NL=W.map(([d,w])=>{ const t=T.find(x=>x[0]===d); if(!t) return null; const r=atOrBefore(R,d); return {d, fed:w/1000, tga:t[1]/1000, rrp:r?r[1]:0, nl:w/1000+(r?r[1]:0)-t[1]/1000}; }).filter(Boolean);
const nl=NL.at(-1), nlPrev=NL.at(-2), nl4=NL.length>4?NL.at(-5):NL[0];
const spreads=SO.map(([d,s])=>{ const i=atOrBefore(IO,d); return i?{d,sofr:s,iorb:i[1],bp:Math.round((s-i[1])*100)}:null; }).filter(Boolean);
const sp=spreads.at(-1), sp5=spreads.slice(-5), sp5avg=sp5.length?Math.round(sp5.reduce((a,x)=>a+x.bp,0)/sp5.length):null;
const sp20=spreads.length>20?spreads.at(-21):spreads[0];
const rrp=R.at(-1);
const tga=T.at(-1), tgaPrev=T.at(-2), tga4=T.length>4?T.at(-5):T[0];
const RES=ser('WRESBAL').map(([d,v])=>[d,v>1e5?v/1000:v]), M2=ser('M2SL');
const res=RES.at(-1), res4=RES.length>4?RES.at(-5):RES[0];
const m2=M2.at(-1), m2y=M2.length>12?M2.at(-13):null, m2q=M2.length>3?M2.at(-4):null, m2q0=M2.length>6?M2.at(-7):null;
const m2yoy=m2&&m2y?m2[1]/m2y[1]-1:null, m2ann=m2&&m2q?Math.pow(m2[1]/m2q[1],4)-1:null, m2annPrev=m2q&&m2q0?Math.pow(m2q[1]/m2q0[1],4)-1:null;
const price=data.price?.usd, ch24=data.price?.usd_24h_change;
const c7=data.charts?.[0]?.prices; const btcW1=c7?.length?c7[0]:null;
const gold=macro.gold||{}, btcYtd=macro.btc?.ytdStart;
for(const [name,last] of [['WALCL',W.at(-1)],['WTREGEN',tga],['RRPONTSYD',rrp],['SOFR',SO.at(-1)],['WRESBAL',ser('WRESBAL').at(-1)]]){
  if(!last) warnings.push(`${name}: 데이터 없음`); else if(daysOld(last[0])>(name==='WRESBAL'?21:10)) warnings.push(`${name}: 마지막 값이 ${last[0]} (${daysOld(last[0])}일 전)`);
}
if(!nl) warnings.push('순유동성: 같은 날짜의 연준 자산·TGA 값이 없어 계산 불가');

/* ---------- formatting ---------- */
const usd=v=>'$'+Math.round(v).toLocaleString('en-US');
const pc=(v,d=1)=>v==null||!isFinite(v)?'n/a':(v>0?'+':v<0?'−':'')+Math.abs(v*100).toFixed(d)+'%';
const ret=(a,b)=>a&&b?b/a-1:null;
const sgn=v=>v>0?'+':v<0?'−':'±';
const bKo=v=>{ const a=Math.abs(v); return a>=999.95?`$${(a/1000).toFixed(2)}조`:`$${Math.round(a*10).toLocaleString('en-US')}억`; };   // v in USD billions
const bEn=v=>{ const a=Math.abs(v); return a>=999.5?`$${(a/1000).toFixed(2)}T`:a>=10?`$${Math.round(a)}B`:`$${a.toFixed(1)}B`; };
const dKo=(v)=>sgn(v)+bKo(v), dEn=v=>sgn(v)+bEn(v);
const md_=d=>d?`${+d.slice(5,7)}/${+d.slice(8,10)}`:'?';
const bp=v=>v==null?'n/a':`${v>0?'+':v<0?'−':'±'}${Math.abs(v)}bp`;
const xlen=t=>{ let n=0; const urls=t.match(/https?:\/\/\S+/g)||[]; let rest=t; urls.forEach(u=>{rest=rest.replace(u,'');n+=23;}); for(const ch of rest){ const c=ch.codePointAt(0); n+=(c>=0x1100&&c<=0x11FF)||(c>=0x2E80&&c<=0xD7AF)||(c>=0xF900&&c<=0xFAFF)||(c>=0xFF00&&c<=0xFFEF)||c>0xFFFF?2:1; } return n; };
const NA_KO='※ 투자 조언 아님', NA_EN='Not financial advice';
const link=L=>url?`\n${url}#${L}`:'';
const spState=v=>v==null?null:v<=0?'calm':v<=5?'tight':'stress';
const spKo={calm:'안정 (IORB 이하)',tight:'약한 긴장',stress:'긴장'}, spEn={calm:'calm (at/below IORB)',tight:'mildly tight',stress:'stressed'};

/* ---------- checklist (user framework, measurable parts) ---------- */
const checks=[
  {ko:'TGA 꺾임 (전주·4주 전보다 낮음)', en:'TGA rolling over (below last week and 4 wks ago)', ok: tga&&tgaPrev&&tga4 ? (tga[1]<tgaPrev[1]&&tga[1]<tga4[1]) : null},
  {ko:'SOFR가 IORB 안으로 복귀 (5일 평균 ≤ 0bp)', en:'SOFR back at/below IORB (5-day avg ≤ 0bp)', ok: sp5avg==null?null:sp5avg<=0},
  {ko:'순유동성 4주 변화 플러스', en:'Net liquidity up over 4 weeks', ok: nl&&nl4&&nl!==nl4 ? nl.nl>nl4.nl : null},
];
const met=checks.filter(c=>c.ok===true).length, known=checks.filter(c=>c.ok!=null).length;
const mark=o=>o===true?'✅':o===false?'❌':'❔';

/* ---------- liquidity outlook (user thesis: BTC price = size of surplus liquidity) ----------
   Each signal votes +1 (more surplus liquidity ahead), -1 (less), 0 (neutral). Direction, not a price target. */
const sig=[];
const vote=(key,ko,en,v,dKo_,dEn_)=>{ if(v!=null) sig.push({key,ko,en,v,dKo:dKo_,dEn:dEn_}); };
if(tga&&tga4){ const d=(tga[1]-tga4[1])/1000; vote('tga','TGA','TGA', d<-25?1:d>25?-1:0, `4주 ${dKo(d)}`, `4w ${dEn(d)}`); }
if(sp5avg!=null) vote('sofr','SOFR−IORB','SOFR−IORB', sp5avg<=0?1:sp5avg>5?-1:0, `5일 평균 ${bp(sp5avg)}`, `5d avg ${bp(sp5avg)}`);
if(res&&res4){ const d=res[1]-res4[1]; vote('res','지급준비금','Reserves', d>25?1:d<-25?-1:0, `4주 ${dKo(d)}`, `4w ${dEn(d)}`); }
if(W.length>4){ const d=(W.at(-1)[1]-W.at(-5)[1])/1000; vote('fed','연준 자산','Fed assets', d>10?1:d<-10?-1:0, `4주 ${dKo(d)}`, `4w ${dEn(d)}`); }
if(m2ann!=null) vote('m2','M2','M2', m2ann>0.05||(m2annPrev!=null&&m2ann>m2annPrev+0.01)?1:m2ann<0.02||(m2annPrev!=null&&m2ann<m2annPrev-0.01)?-1:0, `3개월 연율 ${pc(m2ann)}${m2yoy!=null?` · 전년比 ${pc(m2yoy)}`:''}`, `3m ann. ${pc(m2ann)}${m2yoy!=null?` · YoY ${pc(m2yoy)}`:''}`);
const score=sig.reduce((a,s)=>a+s.v,0), nSig=sig.length;
const rrpDry=rrp&&rrp[1]<50;
const outlook=nSig<3?null:score>=2?'expand':score<=-2?'contract':'flat';
const OUT_KO={expand:'확장 우세',contract:'수축 우세',flat:'혼조'};
const OUT_EN={expand:'leaning expansion',contract:'leaning contraction',flat:'mixed'};
const plus=sig.filter(s=>s.v>0).map(s=>s.ko), minus=sig.filter(s=>s.v<0).map(s=>s.ko);
const plusEn=sig.filter(s=>s.v>0).map(s=>s.en), minusEn=sig.filter(s=>s.v<0).map(s=>s.en);
const outKo=outlook?`4~8주 유동성 전망: ${OUT_KO[outlook]} (${score>0?'+':''}${score}/${nSig})`:'유동성 전망: 지표 부족';
const outEn=outlook?`4–8 wk liquidity outlook: ${OUT_EN[outlook]} (${score>0?'+':''}${score}/${nSig})`:'Liquidity outlook: not enough data';
// what would flip it: the neutral/negative signals that matter most
const flipKo=[...(sig.find(s=>s.key==='sofr'&&s.v<1)?['SOFR가 IORB 아래로 복귀']:[]),...(sig.find(s=>s.key==='tga'&&s.v<1)?['TGA 감소(재정 지출)']:[]),...(sig.find(s=>s.key==='res'&&s.v<1)?['지준금 회복']:[]),...(sig.find(s=>s.key==='fed'&&s.v<1)?['연준 자산 증가']:[])].slice(0,2);
const flipEn=[...(sig.find(s=>s.key==='sofr'&&s.v<1)?['SOFR < IORB']:[]),...(sig.find(s=>s.key==='tga'&&s.v<1)?['TGA drawdown']:[]),...(sig.find(s=>s.key==='res'&&s.v<1)?['reserves rebuild']:[]),...(sig.find(s=>s.key==='fed'&&s.v<1)?['Fed assets grow']:[])].slice(0,2);

/* ---------- posts ----------
   Readability rules: line 1 = the conclusion in plain words; jargon gets a plain name first;
   at most ~3 numbers per block; blank lines between blocks; disclaimer + 1 hashtag at the end. */
const P={ko:[],en:[]}, add=(L,type,x)=>P[L].push(typeof x==='string'?{type,text:x}:{type,parts:x});
const pp=v=>v==null?'n/a':`${v>0?'+':v<0?'−':'±'}${(Math.abs(v)/100).toFixed(2)}%p`;          // bp → %p
const ppEn=v=>v==null?'n/a':`${v>0?'+':v<0?'−':'±'}${(Math.abs(v)/100).toFixed(2)} pts`;
const tailKo=(tags='#비트코인')=>`\n\n${tags} ${NA_KO}${link('ko')}`, tailEn=(tags='#Bitcoin')=>`\n\n${tags} · ${NA_EN}${link('en')}`;
const btcKo=price?`BTC ${usd(price)}${btcW1?` (이번 주 ${pc(ret(btcW1,price))})`:''}`:'';
const btcEn=price?`BTC ${usd(price)}${btcW1?` (${pc(ret(btcW1,price))} this week)`:''}`:'';
const spHeadKo={calm:'단기자금 시장, 안정적',tight:'단기자금 시장, 아직 약한 긴장',stress:'단기자금 시장, 긴장 고조'};
const spHeadEn={calm:'Funding markets: calm',tight:'Funding markets: still a bit tight',stress:'Funding markets: under stress'};
const sizeKo=v=>Math.abs(v)<10?'소폭 ':Math.abs(v)>=100?'크게 ':'';

function build(t){
  if(t==='gold'){
    const g1=ret(gold.w1Start,gold.price), gy=ret(gold.ytdStart,gold.price), b1=ret(btcW1,price), by=ret(btcYtd,price);
    const ratio=price&&gold.price?price/gold.price:null, ratio0=btcYtd&&gold.ytdStart?btcYtd/gold.ytdStart:null;
    const lead=by!=null&&gy!=null?(by>gy?'올해는 비트코인이 금보다 앞서는 중':'올해는 금이 비트코인보다 앞서는 중'):'비트코인 vs 금';
    add('ko','main',`${lead}\n\n올해: 비트코인 ${pc(by)} · 금 ${pc(gy)}\n이번 주: 비트코인 ${pc(b1)} · 금 ${pc(g1)}\n\n1 BTC = 금 ${ratio?ratio.toFixed(1):'n/a'}온스 (연초 ${ratio0?ratio0.toFixed(1):'n/a'}온스)\n\n금은 화폐에 대한 신뢰에,\n비트코인은 시장에 남는 돈에 반응합니다.${tailKo('#비트코인 #금')}\n(금 = PAXG 기준)`);
    add('en','main',`${by!=null&&gy!=null?(by>gy?'Bitcoin is beating gold this year':'Gold is beating Bitcoin this year'):'Bitcoin vs gold'}\n\nYTD: BTC ${pc(by)} · gold ${pc(gy)}\nThis week: BTC ${pc(b1)} · gold ${pc(g1)}\n\n1 BTC = ${ratio?ratio.toFixed(1):'n/a'} oz of gold (Jan 1: ${ratio0?ratio0.toFixed(1):'n/a'})\n\nGold tracks trust in money.\nBitcoin tracks spare liquidity.${tailEn('#Bitcoin #Gold')}\n(gold = PAXG)`);
    return {kicker:['비트코인 vs 금','BTC vs GOLD'], big:[ratio?ratio.toFixed(1)+'온스':'n/a', ratio?ratio.toFixed(1)+' oz':'n/a'], sub:['1 BTC로 살 수 있는 금','gold per 1 BTC'],
      rows:[[['비트코인 올해','BTC YTD'],pc(by)],[['금 올해','Gold YTD'],pc(gy)],[['비트코인 이번 주','BTC this week'],pc(b1)],[['금 이번 주','Gold this week'],pc(g1)]]};
  }
  if(t==='stress'){
    const st=spState(sp?.bp);
    add('ko','main',`${spHeadKo[st]||'단기자금 시장 점검'}\n\n단기자금 금리(SOFR) ${sp?.sofr.toFixed(2)}%\n연준 기준선(IORB) ${sp?.iorb.toFixed(2)}%\n→ 기준선보다 ${pp(sp?.bp)}\n\n이 차이가 클수록 돈 빌리는 비용이 올라\n비트코인 같은 위험자산에 부담이 됩니다.\n\n5일 평균 ${pp(sp5avg)}${rrpDry?' · 완충 자금 거의 0':''}${tailKo()}`);
    add('en','main',`${spHeadEn[st]||'Funding market check'}\n\nOvernight funding rate (SOFR) ${sp?.sofr.toFixed(2)}%\nFed's reference rate (IORB) ${sp?.iorb.toFixed(2)}%\n→ ${ppEn(sp?.bp)} above\n\nA wider gap means pricier leverage,\nand Bitcoin feels it.\n\n5-day avg ${ppEn(sp5avg)}${rrpDry?' · RRP cushion ~0':''}${tailEn()}`);
    return {kicker:['단기자금 시장','FUNDING MARKETS'], big:[pp(sp?.bp),ppEn(sp?.bp)], sub:['단기자금 금리(SOFR) − 연준 기준선(IORB)','SOFR minus IORB'],
      rows:[[['단기자금 금리 SOFR','SOFR'],sp?sp.sofr.toFixed(2)+'%':'n/a'],[['연준 기준선 IORB','IORB'],sp?sp.iorb.toFixed(2)+'%':'n/a'],[['5일 평균 차이','5-day avg gap'],pp(sp5avg),ppEn(sp5avg)],[['완충 자금 (역레포)','RRP cushion'],rrp?bKo(rrp[1]):'n/a',rrp?bEn(rrp[1]):'n/a']],
      chart:{pts:spreads.slice(-30).map(x=>[x.d,x.bp]), zero:true, label:['차이 추이 (bp · 1bp = 0.01%p)','gap trend (bp)']}};
  }
  if(t==='events'){
    const ev=(macro.events||[]).filter(e=>e.date>=today).sort((a,b)=>a.date<b.date?-1:1).slice(0,4);
    if(!ev.length){ warnings.push('events: 이벤트 목록이 없어 자금시장 스트레스 주제로 대체'); return build('stress'); }
    add('ko','main',`이번 주 비트코인이 지켜볼 일정\n\n${ev.map(e=>`${md_(e.date)}  ${e.ko}`).join('\n')}\n\n이런 일정마다 정부 계좌와 은행 준비금이 움직이고,\n비트코인으로 갈 수 있는 돈의 양도 달라집니다.${tailKo()}`);
    add('en','main',`What Bitcoin is watching this week\n\n${ev.map(e=>`${md_(e.date)}  ${e.en||e.ko}`).join('\n')}\n\nEach of these moves the Treasury's cash pile and bank reserves,\nand with them the money that can reach Bitcoin.${tailEn()}`);
    return {kicker:['이번 주 일정','THIS WEEK'], big:[`${ev.length}건`,`${ev.length} events`], sub:[`${md_(today)} 주간`,`week of ${md_(today)}`],
      rows:ev.map(e=>[[md_(e.date),md_(e.date)],[e.ko,e.en||e.ko]])};
  }
  if(t==='cycle'){
    const f=fs.readdirSync(outDir).filter(f=>/^drafts-\d{4}-\d\d-\d\d\.json$/.test(f)).sort().at(-1), j=f&&readJ(path.join(outDir,f));
    if(!j){ warnings.push('cycle: draft-posts.mjs 결과가 없어 순유동성 주제로 대체'); return build('liquidity'); }
    const s=j.summary, B=s.scenarios.find(x=>x.key==='B'), lag=s.best.lagDays;
    const k=v=>v>=1000?'$'+(v/1000).toFixed(v>=100000?0:1)+'k':usd(v), ym=d=>`${d.slice(0,4)}년 ${+d.slice(5,7)}월`;
    const lagKo=Math.abs(lag)<4?'비슷한 속도로 진행':lag>0?`${lag}일 앞서 진행`:`${-lag}일 늦게 진행`;
    const lagEn=Math.abs(lag)<4?'on the same pace':lag>0?`${lag} days ahead`:`${-lag} days behind`;
    add('ko','main',`비트코인, 지금 사이클 어디쯤일까\n\n고점 대비 ${pc(s.fromTop)}, 고점 후 ${s.daysSinceTop}일째\n가장 닮은 과거: ${s.best.year}년 사이클 (${lagKo})\n\n같은 흐름이 반복된다면\n다음 고점은 ${ym(s.nextTop.date)}쯤, ${k(B.target)}\n\n과거 패턴으로 계산한 값일 뿐 예측이 아닙니다.${tailKo()}`);
    add('en','main',`Where is Bitcoin in its cycle?\n\n${pc(s.fromTop)} from the top, day ${s.daysSinceTop} since\nClosest past match: the ${s.best.year} cycle (${lagEn})\n\nIf that pattern repeats,\nthe next top lands around ${s.nextTop.date.slice(0,7)} at ${k(B.target)}\n\nPattern math, not a forecast.${tailEn()}`);
    for(const L of ['ko','en']) j.posts[L].filter(p=>p.type==='thread').forEach(p=>P[L].push({type:p.type,parts:p.parts}));
    return {copyCard:true};
  }
  if(t==='liquidity'){
    const wow=nl&&nlPrev?nl.nl-nlPrev.nl:null, w4=nl&&nl4?nl.nl-nl4.nl:null;
    const fedD=nl&&nlPrev?nl.fed-nlPrev.fed:null, tgaD=nl&&nlPrev?nl.tga-nlPrev.tga:null;
    const head=wow==null?'비트코인의 연료, 이번 주 점검':`비트코인의 연료, 이번 주 ${sizeKo(wow)}${wow>=0?'증가':'감소'}`;
    const headEn=wow==null?'Bitcoin\'s fuel: weekly check':`Bitcoin's fuel ${wow>=0?'rose':'fell'} this week`;
    const fedWhy=fedD==null?'':fedD>=0?'연준이 돈을 풂':'연준이 돈을 거둠', tgaWhy=tgaD==null?'':tgaD<=0?'정부 지출로 풀림':'세금·국채로 흡수';
    add('ko','main',`${head}\n\n순유동성 ${nl?bKo(nl.nl):'n/a'}\n전주보다 ${wow!=null?dKo(wow):'n/a'}, 4주 동안 ${w4!=null?dKo(w4):'n/a'}\n\n▸ 연준 자산 ${fedD!=null?dKo(fedD):'n/a'} (${fedWhy})\n▸ 정부 계좌 TGA ${tgaD!=null?dKo(tgaD):'n/a'} (${tgaWhy})\n▸ 완충 자금(역레포) ${rrp?bKo(rrp[1]):'n/a'}\n\n${btcKo}${tailKo()}`);
    add('en','main',`${headEn}\n\nNet liquidity ${nl?bEn(nl.nl):'n/a'}\n${wow!=null?dEn(wow):'n/a'} on the week, ${w4!=null?dEn(w4):'n/a'} over 4 weeks\n\n▸ Fed balance sheet ${fedD!=null?dEn(fedD):'n/a'}\n▸ Treasury cash (TGA) ${tgaD!=null?dEn(tgaD):'n/a'}${tgaD!=null?(tgaD<=0?' (spent into markets)':' (pulled from markets)'):''}\n▸ RRP cushion ${rrp?bEn(rrp[1]):'n/a'}\n\n${btcEn}${tailEn()}`);
    return {kicker:['순유동성','NET LIQUIDITY'], big:[nl?bKo(nl.nl):'n/a', nl?bEn(nl.nl):'n/a'], sub:['연준 자산 + 역레포 − 정부 계좌(TGA)','Fed assets + RRP − TGA'],
      rows:[[['전주 대비','vs last week'],wow!=null?dKo(wow):'n/a', wow!=null?dEn(wow):'n/a'],[['4주 변화','4 weeks'],w4!=null?dKo(w4):'n/a', w4!=null?dEn(w4):'n/a'],[['정부 계좌 TGA','Treasury cash'],nl?bKo(nl.tga):'n/a',nl?bEn(nl.tga):'n/a'],[['단기금리 − 기준선','SOFR − IORB'],pp(sp?.bp),ppEn(sp?.bp)]],
      chart:{pts:NL.slice(-12).map(x=>[x.d,x.nl]), label:['순유동성 (주간, $B)','Net liquidity (weekly, $B)']}};
  }
  if(t==='weekly'){ const c=build('checklist'); for(const L of ['ko','en']) P[L]=P[L].filter(p=>p.type!=='thread'); return c; }
  if(t==='checklist'){
    const tgaNow=tga?bKo(tga[1]/1000):'n/a', tga4K=tga4?bKo(tga4[1]/1000):'n/a';
    add('ko','thread',[
      `비트코인에 돈이 다시 들어올 조건\n3개 중 ${met}개 충족 🧵`,
      `1/ ${mark(checks[0].ok)} 정부 계좌(TGA)가 줄고 있나\n\n4주 전 ${tga4K} → 지금 ${tgaNow}\n\n정부가 돈을 쓰면 그만큼 시장에 현금이 풀립니다.`,
      `2/ ${mark(checks[1].ok)} 단기자금 금리가 내려왔나\n\n연준 기준선보다 ${pp(sp?.bp)} (5일 평균 ${pp(sp5avg)})\n\n기준선 아래로 내려와야 긴장이 풀렸다고 봅니다.`,
      `3/ ${mark(checks[2].ok)} 순유동성이 늘었나\n\n4주 동안 ${nl&&nl4?dKo(nl.nl-nl4.nl):'n/a'} (지금 ${nl?bKo(nl.nl):'n/a'})\n\n연준이 푸는 돈이 정부가 거둬가는 돈보다 많아야 합니다.`,
      `4/ ⚠️ 완충 자금(역레포) ${rrp?bKo(rrp[1]):'n/a'}\n\n${rrpDry?'사실상 바닥이라 충격이 오면 은행 준비금이 바로 흔들릴 수 있습니다.\n\n':''}파생상품 포지션 정리 여부는 아직 집계하지 않습니다.`,
      `5/ 조건이 얼마나 채워졌는지 보여줄 뿐, 매수·매도 신호가 아닙니다.\n\n${btcKo}\n#비트코인 ${NA_KO}${url?'\n'+url+'#ko':''}`]);
    add('en','thread',[
      `Conditions for money to flow back into Bitcoin\n${met} of 3 met 🧵`,
      `1/ ${mark(checks[0].ok)} Is Treasury cash (TGA) falling?\n\n4 weeks ago ${tga4?bEn(tga4[1]/1000):'n/a'} → now ${tga?bEn(tga[1]/1000):'n/a'}\n\nWhen the government spends, cash flows back into markets.`,
      `2/ ${mark(checks[1].ok)} Has the funding rate come down?\n\nSOFR is ${ppEn(sp?.bp)} vs the Fed's IORB (5-day avg ${ppEn(sp5avg)})\n\nBack below IORB = strain easing.`,
      `3/ ${mark(checks[2].ok)} Is net liquidity rising?\n\n${nl&&nl4?dEn(nl.nl-nl4.nl):'n/a'} over 4 weeks (now ${nl?bEn(nl.nl):'n/a'})\n\nThe Fed has to add more than the Treasury takes.`,
      `4/ ⚠️ RRP cushion ${rrp?bEn(rrp[1]):'n/a'}\n\n${rrpDry?'Basically empty, so shocks hit bank reserves directly.\n\n':''}Derivatives positioning isn't tracked yet.`,
      `5/ A status check, not a buy or sell signal.\n\n${btcEn}\n#Bitcoin · ${NA_EN}${url?'\n'+url+'#en':''}`]);
    return {kicker:['유동성 체크리스트','LIQUIDITY CHECKLIST'], big:[`${met}/${known}`,`${met}/${known}`], sub:['충족된 조건','conditions met'],
      rows:[[['정부 계좌(TGA) 감소','Treasury cash falling'],mark(checks[0].ok)],[['단기금리가 기준선 아래로','SOFR back below IORB'],mark(checks[1].ok)],[['순유동성 4주 증가','Net liquidity up (4 wks)'],mark(checks[2].ok)],[['완충 자금 (역레포)','RRP cushion'],rrp?bKo(rrp[1]):'n/a',rrp?bEn(rrp[1]):'n/a']]};
  }
  return null;
}

let alertCard=null;
if(ch24!=null&&Math.abs(ch24)>5){
  const st=spState(sp?.bp), drop=ch24<0;
  const readKo=drop?(st==='stress'?'자금시장도 흔들리는 중\n→ 시스템 스트레스에 가까움. 연준 대응을 지켜볼 때':'자금시장은 비교적 차분\n→ 빚내서 산 물량이 정리되는 쪽에 가까움'):'유동성 지표가 이 상승을 받쳐주는지 확인이 필요합니다';
  const readEn=drop?(st==='stress'?'Funding markets are shaking too\n→ looks systemic; watch the Fed':'Funding markets are fairly calm\n→ looks like leverage being flushed'):'Check whether liquidity backs this rally';
  add('ko','main',`⚡ 비트코인 24시간 ${pc(ch24/100)}\n${usd(price)}\n\n${readKo}\n\n단기금리: 기준선보다 ${pp(sp?.bp)}\n순유동성 4주: ${nl&&nl4?dKo(nl.nl-nl4.nl):'n/a'}${tailKo()}`);
  add('en','main',`⚡ Bitcoin ${pc(ch24/100)} in 24h\n${usd(price)}\n\n${readEn}\n\nSOFR vs IORB: ${ppEn(sp?.bp)}\nNet liquidity, 4 wks: ${nl&&nl4?dEn(nl.nl-nl4.nl):'n/a'}${tailEn()}`);
  alertCard={kicker:['비트코인 급변','BTC MOVE'], big:[pc(ch24/100),pc(ch24/100)], sub:[`24시간 · ${usd(price)}`,`24h · ${usd(price)}`],
    rows:[[['단기금리 − 기준선','SOFR − IORB'],pp(sp?.bp),ppEn(sp?.bp)],[['순유동성 4주','Net liq. 4 wks'],nl&&nl4?dKo(nl.nl-nl4.nl):'n/a',nl&&nl4?dEn(nl.nl-nl4.nl):'n/a'],[['완충 자금 (역레포)','RRP cushion'],rrp?bKo(rrp[1]):'n/a',rrp?bEn(rrp[1]):'n/a']]};
}
const lead=P.ko.length>0;
if(lead){ P.ko[0].type='main'; P.en[0].type='main'; }
let card=null;
if(topic!=='rest'){ const n0=P.ko.length; card=build(topic); if(lead){ for(const L of ['ko','en']) P[L].slice(n0).forEach(p=>{ if(p.type==='main') p.type=topic; }); } }
else if(!lead){ topic='rest'; }
if(alertCard) card=alertCard;
/* ---------- view post: narrative insight tied to the thesis + forward outlook ----------
   Written as prose (what is adding money, what is draining it, what that means for the next 4–8 weeks,
   and what would change the call). Too long for one X post → split into numbered parts at paragraph/sentence breaks. */
const OPEN={
  gold:['금이 버티는 건 화폐에 대한 신뢰 덕분이지만, 비트코인이 오르려면 시장에 남는 돈이 늘어야 합니다.','Gold holds up on trust in money; Bitcoin needs spare money in the system to rise.'],
  stress:['단기자금 금리가 높으면 시장에 남는 돈이 이자 비용으로 빠져나갑니다.','When funding rates run hot, spare money leaks out as interest costs.'],
  events:['이번 주 일정 하나하나가 시장에 남는 돈의 양을 바꿉니다.','Each event this week shifts how much spare money is left in the system.'],
  cycle:['사이클 위치도 중요하지만, 사이클 역시 유동성 환경 안에서 움직입니다.','The cycle clock matters, but cycles still move inside the liquidity backdrop.'],
  liquidity:['비트코인 가격은 결국 시장에 남는 돈의 크기를 따라간다고 봅니다.','Bitcoin\'s price ultimately follows the amount of spare money in the system.'],
  checklist:['',''],
  alert:['급락의 성격은 가격이 아니라 자금시장이 알려줍니다.','Funding markets, not price, tell you what kind of drop this is.'],
};
const g=k=>sig.find(s=>s.key===k);
const tgaD=tga&&tga4?(tga[1]-tga4[1])/1000:null, resD=res&&res4?res[1]-res4[1]:null, fedD4=W.length>4?(W.at(-1)[1]-W.at(-5)[1])/1000:null;
const SENT={
  tga:{ko:[`정부가 계좌에 쌓아둔 돈을 쓰면서(TGA 4주 ${tgaD!=null?dKo(tgaD):''}) 시장에 현금이 풀렸습니다.`,`세금과 국채 발행으로 정부 계좌가 불어나(TGA 4주 ${tgaD!=null?dKo(tgaD):''}) 시장의 돈을 빨아들였습니다.`],
       en:[`The Treasury has been spending down its cash (TGA ${tgaD!=null?dEn(tgaD):''} in 4 weeks), pushing money back into markets.`,`Taxes and debt issuance swelled the Treasury's account (TGA ${tgaD!=null?dEn(tgaD):''} in 4 weeks), pulling money out.`]},
  sofr:{ko:[`단기자금 금리도 연준 기준선 아래로 내려와 자금시장이 편안합니다.`,`단기자금 금리가 연준 기준선보다 ${pp(sp5avg)} 높아 돈 빌리는 비용이 부담스럽습니다.`,`단기자금 금리가 연준 기준선보다 살짝 높아(5일 평균 ${pp(sp5avg)}) 긴장이 다 풀리진 않았습니다.`],
        en:[`Funding rates have slipped below the Fed's reference rate, so money markets are relaxed.`,`Funding rates sit ${ppEn(sp5avg)} above the Fed's reference rate, making leverage expensive.`,`Funding rates are still slightly above the Fed's reference rate (5-day avg ${ppEn(sp5avg)}), so the strain hasn't fully cleared.`]},
  res:{ko:[`은행 준비금도 4주간 ${resD!=null?dKo(resD):''} 늘어 대출 여력이 커졌습니다.`,`은행 준비금은 4주간 ${resD!=null?dKo(resD):''} 줄어 완충력이 약해졌습니다.`],
       en:[`Bank reserves rose ${resD!=null?dEn(resD):''} in 4 weeks, giving banks more room to lend.`,`Bank reserves fell ${resD!=null?dEn(resD):''} in 4 weeks, thinning the cushion.`]},
  fed:{ko:[`연준도 자산을 늘리며(4주 ${fedD4!=null?dKo(fedD4):''}) 돈을 풀고 있습니다.`,`연준은 오히려 자산을 줄이고 있습니다(4주 ${fedD4!=null?dKo(fedD4):''}).`],
       en:[`The Fed is adding to its balance sheet (${fedD4!=null?dEn(fedD4):''} in 4 weeks).`,`The Fed, meanwhile, is shrinking its balance sheet (${fedD4!=null?dEn(fedD4):''} in 4 weeks).`]},
  m2:{ko:[`시중 통화량(M2)도 연율 ${pc(m2ann)} 속도로 늘고 있습니다.`,`시중 통화량(M2) 증가세는 둔해지고 있습니다(연율 ${pc(m2ann)}).`],
      en:[`Broad money (M2) is growing at a ${pc(m2ann)} annualized pace.`,`Broad money (M2) growth is slowing (${pc(m2ann)} annualized).`]},
};
const sent=(s,i)=>{ const L=i===0?'ko':'en', arr=SENT[s.key][L]; if(s.v>0) return arr[0]; if(s.v<0) return arr[1]; return s.key==='sofr'?arr[2]:null; };
const FLIPN={sofr:['단기자금 금리가 기준선 아래로 내려오면','once funding rates drop below the Fed\'s reference rate'],tga:['정부가 계좌의 돈을 쓰기 시작하면','once the Treasury starts spending down its cash'],res:['은행 준비금이 다시 늘면','once bank reserves rebuild'],fed:['연준이 자산을 다시 늘리면','once the Fed grows its balance sheet again']};
function narrative(i){
  const ko=i===0, up=sig.filter(s=>s.v>0).map(s=>sent(s,i)).filter(Boolean), dn=sig.filter(s=>s.v<=0).map(s=>sent(s,i)).filter(Boolean);
  if(rrpDry) dn.push(ko?'게다가 완충 자금(역레포)이 바닥이라 작은 충격도 그대로 전달되기 쉽습니다.':'And with the RRP cushion empty, even small shocks pass straight through.');
  const lead={expand:['지금 유동성은 다시 늘어날 조짐을 보입니다.','Right now, liquidity looks set to grow again.'],contract:['지금 유동성은 줄어드는 쪽으로 기울고 있습니다.','Right now, liquidity is tilting toward shrinking.'],flat:['지금 유동성은 방향이 엇갈립니다.','Right now, liquidity is pulling both ways.']}[outlook][i];
  const p1=[OPEN[alertCard?'alert':topic]?.[i],lead,...up].filter(Boolean).join(' ');
  const p2=dn.length?(ko?'반면 ':'On the other side, ')+dn.join(' ').replace(/^(.)/,c=>ko?c:c.toLowerCase()):'';
  let p3;
  if(outlook==='expand'){ const risk=sig.find(s=>s.v<0); p3=ko?`그래서 앞으로 4~8주는 유동성이 늘어나는 쪽에 무게를 둡니다. 남는 돈이 곧 비트코인 가격이라는 관점에서 보면 우호적인 환경입니다.${risk&&FLIPN[risk.key]?' 다만 이 흐름이 꺾이는 신호가 나오는지 계속 지켜볼 생각입니다.':''}`:`So for the next 4–8 weeks I lean toward expanding liquidity, a friendly backdrop if Bitcoin tracks spare money.${risk?' I\'ll keep watching for signs it rolls over.':''}`; }
  else { const fk=['sofr','tga','res','fed'].find(k=>g(k)&&g(k).v<1); const flip=fk?FLIPN[fk][i]:null;
    p3=ko?(outlook==='contract'?`그래서 앞으로 4~8주는 유동성이 줄어드는 쪽에 무게를 둡니다. 비트코인에는 역풍입니다.`:`그래서 앞으로 4~8주는 어느 한쪽으로 확신하기 어려운 '혼조'로 봅니다.`)+(flip?` ${flip} 비트코인으로 흘러갈 돈이 늘어날 가능성이 커진다고 봅니다.`:'')
         :(outlook==='contract'?`So for the next 4–8 weeks I lean toward shrinking liquidity, a headwind for Bitcoin.`:`So the next 4–8 weeks look mixed to me.`)+(flip?` The odds of more money flowing to Bitcoin improve ${flip}.`:''); }
  return [p1,p2,p3].filter(Boolean);
}
/* Premium account: no 280 limit. The view is one long post; Saturday is a long-form X Article. */
const MECH={
  tga:['TGA는 정부가 연준에 둔 계좌입니다. 정부가 이 돈을 쓰면 은행 예금과 준비금으로 돌아와 시장의 현금이 늘고, 세금이나 국채 발행으로 계좌를 채우면 그만큼 시장의 돈이 빠져나갑니다.','The TGA is the Treasury\'s account at the Fed. When it is spent down, cash returns to bank deposits and reserves; when it is refilled through taxes or debt sales, that cash leaves the market.'],
  sofr:['SOFR는 국채를 담보로 하루 동안 돈을 빌리는 금리입니다. 이 금리가 연준이 은행 준비금에 주는 이자(IORB)보다 높다는 건 시장에 현금이 빠듯하다는 뜻이고, 레버리지 비용이 올라 비트코인 같은 위험자산 포지션부터 줄어들기 쉽습니다.','SOFR is the overnight rate for borrowing against Treasuries. When it sits above the interest the Fed pays on reserves (IORB), cash is scarce, leverage gets pricier, and risk positions like Bitcoin are the first to be cut.'],
  res:['은행 준비금은 금융 시스템의 기초 체력입니다. 준비금이 줄면 은행은 레포와 담보 대출 공급을 줄이고, 그만큼 위험자산으로 흘러갈 여력도 줄어듭니다.','Bank reserves are the system\'s base layer. When they shrink, banks supply less repo and secured lending, and less money is free to reach risk assets.'],
  fed:['연준 자산이 늘면 시장에 본원통화가 새로 공급되고, 줄면 그만큼 회수됩니다. 비트코인의 연료를 가장 직접적으로 늘리거나 줄이는 통로입니다.','A growing Fed balance sheet creates new base money; a shrinking one withdraws it. It is the most direct pipe for Bitcoin\'s fuel.'],
  m2:['M2는 시중에 도는 돈 전체입니다. 증가 속도가 빨라지면 결국 위험자산으로 흘러갈 돈도 늘어난다고 봅니다.','M2 is the broad money stock. When it grows faster, more money eventually spills into risk assets.'],
  rrp:['역레포는 MMF가 남는 현금을 연준에 맡겨두는 곳입니다. 예전에는 국채가 쏟아져도 여기서 돈이 빠져나와 충격을 흡수했지만, 지금처럼 바닥이면 충격이 은행 준비금으로 바로 전달됩니다.','The RRP is where money funds park spare cash at the Fed. It used to absorb Treasury supply; when it is empty, the shock lands directly on bank reserves.'],
};
const PLAIN={tga:[['정부 지출(TGA↓)','세금·국채 흡수(TGA↑)'],['Treasury spending (TGA↓)','Treasury draining (TGA↑)']],
  sofr:[['단기금리 안정','단기금리 긴장'],['calm funding rates','tight funding rates']], res:[['은행 준비금 증가','은행 준비금 감소'],['rising bank reserves','falling bank reserves']],
  fed:[['연준 자산 증가','연준 자산 감소'],['a growing Fed balance sheet','a shrinking Fed balance sheet']], m2:[['M2 증가','M2 둔화'],['M2 growth','slowing M2']]};
const lab=(s,i)=>PLAIN[s.key][i][s.v>0?0:1];
const TOPIC_MECH={stress:'sofr',liquidity:'tga',gold:'m2',events:'tga',cycle:'res',alert:'sofr'};
if(topic!=='rest'&&topic!=='weekly'&&outlook){
  for(const [L,i] of [['ko',0],['en',1]]){
    const paras=narrative(i), key=TOPIC_MECH[alertCard?'alert':topic];
    if(key&&MECH[key]) paras.splice(Math.min(2,paras.length-1),0,(i===0?'왜 중요할까요? ':'Why it matters: ')+MECH[key][i]);
    const head=i===0?'💡 관점: 시장에 남는 돈 = 비트코인 가격':'💡 View: spare money in the system = Bitcoin\'s price', tail=i===0?'※ 개인 관점, 투자 조언 아님':`Opinion · ${NA_EN}`;
    P[L].push({type:'view',text:`${head}\n\n${paras.join('\n\n')}\n\n${tail}`});
  }
}
/* ---------- Saturday: weekly liquidity article ---------- */
const article={ko:null,en:null};
if(topic==='weekly'){
  const FS={sofr:['단기금리','funding rates'],tga:['정부 지출','Treasury spending'],res:['은행 준비금','bank reserves'],fed:['연준','the Fed']};
  const fk=['sofr','tga','res','fed'].find(k=>g(k)&&g(k).v<1);
  const titleKo=!outlook?'이번 주 비트코인 유동성 리포트':outlook==='expand'?'다시 늘어나는 유동성, 비트코인에 순풍':outlook==='contract'?'줄어드는 유동성, 비트코인엔 역풍':`엇갈리는 유동성, 열쇠는 ${fk?FS[fk][0]:'자금시장'}`;
  const titleEn=!outlook?'Bitcoin liquidity weekly':outlook==='expand'?'Liquidity is turning up, a tailwind for Bitcoin':outlook==='contract'?'Liquidity is shrinking, a headwind for Bitcoin':`Mixed liquidity: watch ${fk?FS[fk][1]:'funding markets'}`;
  const nums=(i)=>{ const ko=i===0, B=ko?bKo:bEn, D=ko?dKo:dEn, P_=ko?pp:ppEn; return [
    nl&&[ko?'순유동성':'Net liquidity',`${B(nl.nl)} (${ko?'4주':'4w'} ${nl4?D(nl.nl-nl4.nl):'n/a'})`],
    tga&&[ko?'정부 계좌(TGA)':'Treasury cash (TGA)',`${B(tga[1]/1000)} (${ko?'4주':'4w'} ${tgaD!=null?D(tgaD):'n/a'})`],
    res&&[ko?'은행 준비금':'Bank reserves',`${B(res[1])} (${ko?'4주':'4w'} ${resD!=null?D(resD):'n/a'}, ${md_(res[0])})`],
    sp&&[ko?'단기금리 − 연준 기준선':'SOFR − IORB',`${P_(sp.bp)} (${ko?'5일 평균':'5d avg'} ${P_(sp5avg)})`],
    rrp&&[ko?'완충 자금(역레포)':'RRP cushion',B(rrp[1])],
    m2ann!=null&&['M2',`${ko?'3개월 연율':'3m ann.'} ${pc(m2ann)}${m2yoy!=null?` · ${ko?'전년 대비':'YoY'} ${pc(m2yoy)}`:''}`],
    price&&['BTC',`${usd(price)}${btcW1?` (${ko?'이번 주':'this week'} ${pc(ret(btcW1,price))})`:''}`]].filter(Boolean).map(([a,b])=>`- ${a}: ${b}`).join('\n'); };
  const why=(list,i)=>list.map(s=>`${sent(s,i)} ${MECH[s.key][i]}`).join('\n\n');
  const up=sig.filter(s=>s.v>0), dn=sig.filter(s=>s.v<=0&&sent(s,0));
  const chk=(i)=>[[checks[0],i?'Treasury cash falling':'정부 계좌(TGA)가 줄고 있나',i?'Government spending puts cash back into markets.':'정부가 돈을 쓰면 그만큼 시장에 현금이 풀립니다.'],
    [checks[1],i?'Funding rates back below IORB':'단기금리가 기준선 아래로 내려왔나',i?'Below IORB means the strain has eased.':'기준선 아래로 내려와야 긴장이 풀렸다고 봅니다.'],
    [checks[2],i?'Net liquidity up over 4 weeks':'순유동성이 4주 동안 늘었나',i?'The Fed has to add more than the Treasury takes.':'연준이 푸는 돈이 정부가 거둬가는 돈보다 많아야 합니다.']].map(([c,t,d])=>`- ${mark(c.ok)} ${t} — ${d}`).join('\n');
  const ev=(macro.events||[]).filter(e=>e.date>today).slice(0,3);
  const watch=(i)=>{ const ko=i===0; return [
    sp&&(ko?`단기금리가 연준 기준선 아래로 내려오는지 (지금 ${pp(sp.bp)})`:`Whether SOFR drops below IORB (now ${ppEn(sp.bp)})`),
    tga&&(ko?`정부 계좌(TGA)가 계속 줄어드는지 (지금 ${bKo(tga[1]/1000)})`:`Whether the TGA keeps falling (now ${bEn(tga[1]/1000)})`),
    res&&(ko?`은행 준비금이 반등하는지 (지금 ${bKo(res[1])})`:`Whether bank reserves rebound (now ${bEn(res[1])})`),
    ...ev.map(e=>`${md_(e.date)} ${ko?e.ko:(e.en||e.ko)}`)].filter(Boolean).map(x=>`- ${x}`).join('\n'); };
  const narr=[narrative(0),narrative(1)];
  article.ko={title:titleKo,text:[`# ${titleKo}`,'',`_${today} · 비트코인 유동성 주간 리포트_`,'',
    `시장에 남는 돈의 크기가 곧 비트코인 가격이라고 봅니다. 그래서 매주 가격보다 먼저 돈의 흐름을 점검합니다. 결론부터 말하면, 앞으로 4~8주 유동성은 '${outlook?OUT_KO[outlook]:'판단 보류'}'입니다.${up.length||dn.length?` 돈을 늘리는 신호는 ${up.length?up.map(s=>lab(s,0)).join(', '):'없고'}${up.length?',':''} 줄이는 신호는 ${dn.length?dn.map(s=>lab(s,0)).join(', '):'없습니다'}${dn.length?'입니다':''}.`:''}`,'',
    '## 이번 주 숫자','',nums(0),'',
    '## 돈을 늘리는 쪽','',up.length?why(up,0):'이번 주에는 뚜렷하게 돈을 늘리는 신호가 없었습니다.','',
    '## 돈을 줄이는 쪽','',dn.length?why(dn,0):'이번 주에는 뚜렷하게 돈을 줄이는 신호가 없었습니다.',...(rrpDry?['',`${MECH.rrp[0]} 지금 잔고는 ${bKo(rrp[1])}입니다.`]:[]),'',
    `## 체크리스트: ${known}개 중 ${met}개 충족`,'',chk(0),'','파생상품 포지션 정리 여부는 아직 집계하지 않습니다.','',
    '## 앞으로 4~8주','',narr[0].at(-1),'',outlook==='expand'?'유동성이 늘어나는 구간에서는 비트코인이 다른 자산보다 먼저, 더 크게 반응해 왔습니다. 다만 완충 자금이 바닥인 지금은 작은 충격에도 흐름이 쉽게 꺾일 수 있다는 점을 함께 봐야 합니다.':'방향이 정해지기 전까지는 가격 움직임보다 자금시장 신호를 먼저 확인하는 편이 낫다고 봅니다. 가격이 크게 흔들려도 단기금리가 차분하다면 레버리지가 정리되는 과정일 가능성이 높고, 단기금리까지 튄다면 시스템 쪽 스트레스로 봐야 합니다.','',
    '## 다음 주 지켜볼 것','',watch(0),'','---','',`※ 개인 관점이며 투자 조언이 아닙니다. 데이터: FRED, 뉴욕 연준, CoinGecko${url?` · ${url}`:''}`].join('\n')};
  article.en={title:titleEn,text:[`# ${titleEn}`,'',`_${today} · Bitcoin liquidity weekly_`,'',
    `My working thesis: Bitcoin's price tracks the amount of spare money in the system. So every week I check the money before the price. Bottom line: the next 4–8 weeks look ${outlook?OUT_EN[outlook]:'unclear'}.${up.length?` Adding money: ${up.map(s=>lab(s,1)).join(', ')}.`:''}${dn.length?` Draining it: ${dn.map(s=>lab(s,1)).join(', ')}.`:''}`,'',
    '## The numbers','',nums(1),'','## What is adding money','',up.length?why(up,1):'Nothing clearly adding money this week.','',
    '## What is draining money','',dn.length?why(dn,1):'Nothing clearly draining money this week.',...(rrpDry?['',`${MECH.rrp[1]} It now holds ${bEn(rrp[1])}.`]:[]),'',
    `## Checklist: ${met} of ${known} met`,'',chk(1),'','Derivatives positioning is not tracked yet.','',
    '## The next 4–8 weeks','',narr[1].at(-1),'',outlook==='expand'?'In expansion phases Bitcoin has tended to react earlier and harder than other assets. With the RRP cushion empty, though, small shocks can still break the trend.':'Until the direction is clear, funding signals deserve more weight than price. A sharp drop with calm funding rates looks like leverage being flushed; a drop with funding rates spiking points to system stress.','',
    '## What to watch next week','',watch(1),'','---','',`Opinion, not financial advice. Data: FRED, NY Fed, CoinGecko${url?` · ${url}`:''}`].join('\n')};
  add('ko','main',`이번 주 비트코인 유동성 리포트\n\n${titleKo}\n\n체크리스트 ${known}개 중 ${met}개 충족\n앞으로 4~8주 유동성: ${outlook?OUT_KO[outlook]:'n/a'}\n\n돈을 늘리는 쪽과 줄이는 쪽, 다음 주 지켜볼 것까지 아티클로 정리했습니다.${tailKo()}`);
  add('en','main',`Bitcoin liquidity weekly\n\n${titleEn}\n\nChecklist: ${met} of ${known} met\nNext 4–8 weeks: ${outlook?OUT_EN[outlook]:'n/a'}\n\nFull breakdown in the article.${tailEn()}`);
  for(const L of ['ko','en']) if(article[L]) P[L].push({type:'article',title:article[L].title,text:article[L].text});
}
for(const L of ['ko','en']) for(const p of P[L]){ const items=p.parts||[p.text]; p.lengths=items.map(xlen); p.ok=items.every(t=>t.length<=25000); if(!p.ok) warnings.push(`${L} ${p.type}: 2만5천자 초과`); }

/* ---------- card ---------- */
async function render(){
  if(!card) return [];
  if(card.copyCard){ const f=[]; for(const L of ['ko','en']){ const s=path.join(outDir,`card-${L}.png`); if(fs.existsSync(s)){ fs.copyFileSync(s,path.join(outDir,`post-card-${L}.png`)); f.push(`post-card-${L}.png`);} } return f; }
  let chromium; for(const p of ['playwright','/opt/npm-tools/node_modules/playwright/index.mjs']){ try{ ({chromium}=await import(p)); break; }catch(e){} }
  if(!chromium){ warnings.push('playwright 없음: 카드 이미지 생략'); return []; }
  const exe=[process.env.CHROME,'/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser'].find(p=>p&&fs.existsSync(p));
  const browser=await chromium.launch(exe?{executablePath:exe}:{}); const files=[];
  const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;');
  for(const L of ['ko','en']){
    const i=L==='ko'?0:1, w=1200,h=675;
    const rows=(card.rows||[]).slice(0,5).map(r=>[r[0][i], r.length>2?r[1+i]:Array.isArray(r[1])?r[1][i]:r[1]]);
    let chart='';
    if(card.chart&&card.chart.pts.length>1){
      const pts=card.chart.pts, G={x:640,y:170,w:490,h:330}, vs=pts.map(p=>p[1]); let lo=Math.min(...vs), hi=Math.max(...vs); if(card.chart.zero){ lo=Math.min(lo,0); hi=Math.max(hi,0); } const pad=(hi-lo||1)*0.12; lo-=pad; hi+=pad;
      const X=j=>G.x+j/(pts.length-1)*G.w, Y=v=>G.y+G.h-(v-lo)/(hi-lo)*G.h;
      const d=pts.map((p,j)=>(j?'L':'M')+X(j).toFixed(1)+' '+Y(p[1]).toFixed(1)).join(' ');
      chart=`<rect x="${G.x-20}" y="${G.y-50}" width="${G.w+40}" height="${G.h+100}" rx="14" fill="#17191c" stroke="#262624"/>
<text x="${G.x}" y="${G.y-20}" fill="#8f8e86" font-size="17">${esc(card.chart.label[i])}</text>
${card.chart.zero?`<line x1="${G.x}" x2="${G.x+G.w}" y1="${Y(0)}" y2="${Y(0)}" stroke="#8f8e86" stroke-dasharray="4 5"/>`:''}
<path d="${d}" fill="none" stroke="#3987e5" stroke-width="3.5" stroke-linejoin="round"/>
<circle cx="${X(pts.length-1)}" cy="${Y(vs.at(-1))}" r="6" fill="#3987e5"/>
<text x="${G.x}" y="${G.y+G.h+32}" fill="#8f8e86" font-size="14">${md_(pts[0][0])}</text><text x="${G.x+G.w}" y="${G.y+G.h+32}" fill="#8f8e86" font-size="14" text-anchor="end">${md_(pts.at(-1)[0])}</text>
<text x="${G.x+G.w}" y="${G.y-20}" fill="#f0efec" font-size="17" text-anchor="end">${Math.round(vs.at(-1)).toLocaleString('en-US')}</text>`;
    }
    const rw=card.chart?520:1088;
    const font=`font-family="IBM Plex Sans KR, Noto Sans CJK KR, Apple SD Gothic Neo, Malgun Gothic, sans-serif"`;
    const html=`<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{margin:0;background:#0e0e0d}</style></head><body>
<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" ${font}>
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b1f26"/><stop offset="1" stop-color="#121314"/></linearGradient></defs>
<rect width="${w}" height="${h}" fill="url(#g)"/>
<text x="56" y="78" fill="#7fb0ef" font-size="18" font-weight="600" letter-spacing="3">BTC LIQUIDITY WATCH</text>
<text x="56" y="112" fill="#8f8e86" font-size="20">${esc(card.kicker[i])} · ${today}</text>
<text x="56" y="200" fill="#f0efec" font-size="68" font-weight="700">${esc(card.big[i])}</text>
<text x="56" y="240" fill="#c3c2b7" font-size="22">${esc(card.sub[i])}</text>
${rows.map((r,j)=>`<line x1="56" x2="${56+rw}" y1="${292+j*58}" y2="${292+j*58}" stroke="#262624"/><text x="56" y="${328+j*58}" fill="#8f8e86" font-size="21">${esc(r[0])}</text><text x="${56+rw}" y="${328+j*58}" fill="#f0efec" font-size="23" font-weight="600" text-anchor="end">${esc(r[1])}</text>`).join('')}
${chart}
<text x="56" y="${h-40}" fill="#8f8e86" font-size="16">${L==='ko'?'데이터: FRED · 뉴욕 연준 · CoinGecko · 투자 조언 아님':'Data: FRED · NY Fed · CoinGecko · not financial advice'}${url?' · '+url.replace(/^https?:\/\//,'').replace(/\/$/,''):''}</text>
</svg></body></html>`;
    const p=await browser.newPage({viewport:{width:w,height:h}}); await p.route('**/*',r=>r.request().url().startsWith('data:')||r.request().url().startsWith('about:')?r.continue():r.abort());
    await p.setContent(html); const f=`post-card-${L}.png`; await p.screenshot({path:path.join(outDir,f),clip:{x:0,y:0,width:w,height:h}}); await p.close(); files.push(f);
  }
  await browser.close(); return files;
}
const cards=await render();

/* ---------- write ---------- */
const NAMES={rest:'휴식',gold:'금 vs 비트코인',stress:'자금시장 스트레스',events:'유동성 캘린더',cycle:'사이클 위치',liquidity:'순유동성 주간 업데이트',checklist:'유동성 체크리스트 스레드',weekly:'주간 유동성 아티클'};
const facts=[
  ['연준 자산 WALCL ($M)',W.at(-1),'https://fred.stlouisfed.org/series/WALCL'],
  ['TGA WTREGEN ($M)',tga,'https://fred.stlouisfed.org/series/WTREGEN'],
  ['역레포 RRPONTSYD ($B)',rrp,'https://fred.stlouisfed.org/series/RRPONTSYD'],
  ['SOFR (%)',SO.at(-1),'https://www.newyorkfed.org/markets/reference-rates/sofr'],
  ['IORB (%)',IO.at(-1),'https://fred.stlouisfed.org/series/IORB'],
  ['지급준비금 WRESBAL ($B)',res,'https://fred.stlouisfed.org/series/WRESBAL'],
  ['M2 M2SL ($B)',m2,'https://fred.stlouisfed.org/series/M2SL'],
];
const md=[`# X drafts — ${today} · ${NAMES[topic]||topic}${alertCard?' · ⚡ 급변 알림':''}`,'',
 warnings.length?`> ⚠️ ${warnings.join('\n> ⚠️ ')}\n`:'',
 ...['ko','en'].flatMap(L=>[`## ${L==='ko'?'한국어':'English'}`,'',...P[L].flatMap(p=>[`### ${p.type} (${p.lengths.join(' / ')}${L==='ko'?' · X 가중 글자수':''})`,'',...(p.type==='view'&&p.parts?[p.text,'',`_X에 올릴 때는 ${p.parts.length}개 게시글 스레드로:_`,'',...p.parts.map(t=>t+'\n\n---')]:p.parts?p.parts.map(t=>t+'\n\n---'):[p.text]),'',cards.length?`Image: post-card-${L}.png`:'',''])]),
 '## 유동성 전망 (관점 초안의 근거)','',
 outlook?`**${outKo}**`:'지표가 3개 미만이라 전망을 만들지 않았습니다.','',
 ...sig.map(s=>`- ${s.v>0?'➕':s.v<0?'➖':'⚪'} ${s.ko}: ${s.dKo}`),
 rrpDry?'- ⚠️ 역레포 잔고가 $500억 미만: 완충 소진 상태':'', '',
 '_규칙: TGA 4주 −$250억 초과 감소 ➕ / 증가 ➖ · SOFR−IORB 5일 평균 ≤0bp ➕ / >5bp ➖ · 지준금 4주 ±$250억 · 연준 자산 4주 ±$100억 · M2 3개월 연율 >5% 또는 가속 ➕ / <2% 또는 감속 ➖. 합계 ≥+2 확장, ≤−2 수축._','',
 '## 데이터 확인 (게시 전 숫자 확인용)','', '| 지표 | 기준일 | 값 | 출처 |','|---|---|---|---|',
 ...facts.map(([n,r,u])=>`| ${n} | ${r?r[0]:'—'} | ${r?r[1]:'—'} | ${u} |`),
 nl?`| 순유동성 ($B) | ${nl.d} | ${nl.nl.toFixed(1)} | 계산: WALCL/1000 + RRP − WTREGEN/1000 |`:'',
 price?`| BTC ($) | ${today} | ${price} | CoinGecko |`:'', gold.price?`| 금 PAXG ($) | ${today} | ${gold.price} | CoinGecko |`:'',''].join('\n');
fs.writeFileSync(path.join(outDir,`post-${today}.md`),md);
if(article.ko) fs.writeFileSync(path.join(outDir,`article-${today}.md`),article.ko.text+'\n\n\n<!-- English -->\n\n'+article.en.text+'\n');
fs.writeFileSync(path.join(outDir,`post-${today}.json`),JSON.stringify({date:today,topic,topicName:NAMES[topic],alert:!!alertCard,warnings,posts:P,cards,metrics:{nl,nlPrev,nl4,sp,sp5avg,rrp,tga,checks:{met,known}}},null,2));
console.log(JSON.stringify({ok:true,date:today,topic,alert:!!alertCard,files:[`post-${today}.md`,`post-${today}.json`,...(article.ko?[`article-${today}.md`]:[]),...cards],warnings,lengths:Object.fromEntries(['ko','en'].map(L=>[L,P[L].map(p=>p.lengths)]))}));

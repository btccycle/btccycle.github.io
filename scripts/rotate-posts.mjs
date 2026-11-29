#!/usr/bin/env node
/**
 * Weekday-rotating X drafts: liquidity / money-market / gold / cycle topics.
 *
 *   node scripts/rotate-posts.mjs --data data.json --macro macro.json --out out [--site URL] [--date YYYY-MM-DD] [--topic NAME]
 *
 * Run AFTER scripts/draft-posts.mjs (Thursday's cycle post reuses its out/drafts-*.json and card).
 * Weekday is taken in America/New_York.
 *   Mon gold · Tue stress · Wed events · Thu cycle · Fri liquidity · Sat checklist · Sun rest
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
const ROT=['rest','gold','stress','events','cycle','liquidity','checklist'];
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
const bKo=v=>{ const a=Math.abs(v); return a>=1000?`$${(a/1000).toFixed(2)}조`:`$${Math.round(a*10).toLocaleString('en-US')}억`; };   // v in USD billions
const bEn=v=>{ const a=Math.abs(v); return a>=1000?`$${(a/1000).toFixed(2)}T`:a>=10?`$${Math.round(a)}B`:`$${a.toFixed(1)}B`; };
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

/* ---------- posts ---------- */
const P={ko:[],en:[]}, add=(L,type,x)=>P[L].push(typeof x==='string'?{type,text:x}:{type,parts:x});
const nlKo=nl?`순유동성(연준자산+역레포−TGA) ${bKo(nl.nl)}`:'순유동성 n/a';
const btcLineKo=price?`BTC ${usd(price)}${btcW1?` (7일 ${pc(ret(btcW1,price))})`:''}`:'';
const btcLineEn=price?`BTC ${usd(price)}${btcW1?` (7d ${pc(ret(btcW1,price))})`:''}`:'';

function build(t){
  if(t==='gold'){
    const g1=ret(gold.w1Start,gold.price), gy=ret(gold.ytdStart,gold.price), b1=ret(btcW1,price), by=ret(btcYtd,price);
    const ratio=price&&gold.price?price/gold.price:null, ratio0=btcYtd&&gold.ytdStart?btcYtd/gold.ytdStart:null;
    add('ko','main',`#비트코인 vs 금 (${md_(today)})\n\n1주: BTC ${pc(b1)} · 금 ${pc(g1)}\n연초 이후: BTC ${pc(by)} · 금 ${pc(gy)}\nBTC/금 비율 ${ratio?ratio.toFixed(1):'n/a'} (연초 ${ratio0?ratio0.toFixed(1):'n/a'})\n\n금은 실질금리, BTC는 유동성에 반응하는 자산.\n${nl&&nl4?`순유동성 4주 변화 ${dKo(nl.nl-nl4.nl)}`:''}\n${NA_KO} · 금=PAXG 기준${link('ko')}`);
    add('en','main',`#Bitcoin vs Gold (${md_(today)})\n\n1W: BTC ${pc(b1)} · Gold ${pc(g1)}\nYTD: BTC ${pc(by)} · Gold ${pc(gy)}\nBTC/gold ratio ${ratio?ratio.toFixed(1):'n/a'} (Jan 1: ${ratio0?ratio0.toFixed(1):'n/a'})\n\nGold trades real rates; BTC trades liquidity.\n${nl&&nl4?`Net liquidity, 4 wks: ${dEn(nl.nl-nl4.nl)}`:''}\n${NA_EN} · gold = PAXG${link('en')}`);
    return {kicker:['BTC vs 금','BTC vs GOLD'], big:[ratio?ratio.toFixed(1):'n/a', ratio?ratio.toFixed(1):'n/a'], sub:['BTC/금 비율 (1 BTC = 금 n온스)','BTC/gold ratio (oz of gold per BTC)'],
      rows:[[['BTC 1주','BTC 1W'],pc(b1)],[['금 1주','Gold 1W'],pc(g1)],[['BTC 연초 이후','BTC YTD'],pc(by)],[['금 연초 이후','Gold YTD'],pc(gy)]]};
  }
  if(t==='stress'){
    const st=spState(sp?.bp);
    add('ko','main',`#자금시장 스트레스 체크 (${md_(sp?.d)} 기준)\n\nSOFR ${sp?.sofr.toFixed(2)}% vs IORB ${sp?.iorb.toFixed(2)}% → ${bp(sp?.bp)}\n5일 평균 ${bp(sp5avg)} · 4주 전 ${bp(sp20?.bp)}\n역레포 ${rrp?bKo(rrp[1]):'n/a'}${rrp&&rrp[1]<50?' (완충 사실상 소진)':''}\n\n상태: ${spKo[st]||'n/a'}\nSOFR가 IORB 위에 머물면 레버리지 비용↑ → 위험자산 부담\n${btcLineKo}\n${NA_KO}${link('ko')}`);
    add('en','main',`#FundingStress check (as of ${md_(sp?.d)})\n\nSOFR ${sp?.sofr.toFixed(2)}% vs IORB ${sp?.iorb.toFixed(2)}% → ${bp(sp?.bp)}\n5-day avg ${bp(sp5avg)} · 4 wks ago ${bp(sp20?.bp)}\nRRP ${rrp?bEn(rrp[1]):'n/a'}${rrp&&rrp[1]<50?' (buffer basically gone)':''}\n\nState: ${spEn[st]||'n/a'}\nSOFR > IORB = pricier leverage, risk assets feel it\n${btcLineEn}\n${NA_EN}${link('en')}`);
    return {kicker:['자금시장 스트레스','FUNDING STRESS'], big:[bp(sp?.bp),bp(sp?.bp)], sub:['SOFR − IORB','SOFR − IORB'],
      rows:[[['SOFR','SOFR'],sp?sp.sofr.toFixed(2)+'%':'n/a'],[['IORB','IORB'],sp?sp.iorb.toFixed(2)+'%':'n/a'],[['5일 평균','5-day avg'],bp(sp5avg)],[['역레포','RRP'],rrp?bKo(rrp[1]):'n/a',rrp?bEn(rrp[1]):'n/a']],
      chart:{pts:spreads.slice(-30).map(x=>[x.d,x.bp]), zero:true, label:['SOFR−IORB (bp)','SOFR−IORB (bp)']}};
  }
  if(t==='events'){
    const ev=(macro.events||[]).filter(e=>e.date>=today).sort((a,b)=>a.date<b.date?-1:1).slice(0,4);
    if(!ev.length){ warnings.push('events: 이벤트 목록이 없어 자금시장 스트레스 주제로 대체'); return build('stress'); }
    add('ko','main',`#이번주 유동성 캘린더 (${md_(today)}~)\n\n${ev.map(e=>`· ${md_(e.date)} ${e.ko}`).join('\n')}\n\n지금: ${nl?`순유동성 ${bKo(nl.nl)}`:''} · SOFR−IORB ${bp(sp?.bp)} · 역레포 ${rrp?bKo(rrp[1]):'n/a'}\n${NA_KO}${link('ko')}`);
    add('en','main',`#Liquidity calendar (week of ${md_(today)})\n\n${ev.map(e=>`· ${md_(e.date)} ${e.en||e.ko}`).join('\n')}\n\nNow: ${nl?`net liquidity ${bEn(nl.nl)}`:''} · SOFR−IORB ${bp(sp?.bp)} · RRP ${rrp?bEn(rrp[1]):'n/a'} #Bitcoin\n${NA_EN}${link('en')}`);
    return {kicker:['이번 주 유동성 캘린더','LIQUIDITY CALENDAR'], big:[`${ev.length}건`,`${ev.length} events`], sub:[`${md_(today)} 주간`,`week of ${md_(today)}`],
      rows:ev.map(e=>[[md_(e.date),md_(e.date)],[e.ko,e.en||e.ko]])};
  }
  if(t==='cycle'){
    const f=fs.readdirSync(outDir).filter(f=>/^drafts-\d{4}-\d\d-\d\d\.json$/.test(f)).sort().at(-1), j=f&&readJ(path.join(outDir,f));
    if(!j){ warnings.push('cycle: draft-posts.mjs 결과가 없어 순유동성 주제로 대체'); return build('liquidity'); }
    for(const L of ['ko','en']){ const m=j.posts[L].find(p=>p.type==='main')||j.posts[L][0]; add(L,'main',m.text); j.posts[L].filter(p=>p!==m&&p.type!=='daily').forEach(p=>P[L].push({type:p.type,...(p.parts?{parts:p.parts}:{text:p.text})})); }
    return {copyCard:true};
  }
  if(t==='liquidity'){
    const wow=nl&&nlPrev?nl.nl-nlPrev.nl:null, w4=nl&&nl4?nl.nl-nl4.nl:null;
    const fedD=nl&&nlPrev?nl.fed-nlPrev.fed:null, tgaD=nl&&nlPrev?nl.tga-nlPrev.tga:null;
    add('ko','main',`#비트코인 유동성 체크 (${md_(nl?.d)} 기준)\n\n${nlKo}, 전주比 ${wow!=null?dKo(wow):'n/a'} · 4주 ${w4!=null?dKo(w4):'n/a'}\n· 연준 자산 ${nl?bKo(nl.fed):'n/a'} (${fedD!=null?dKo(fedD):'n/a'})\n· TGA ${nl?bKo(nl.tga):'n/a'} (${tgaD!=null?dKo(tgaD):'n/a'})\n· 역레포 ${rrp?bKo(rrp[1]):'n/a'}\nSOFR−IORB ${bp(sp?.bp)}\n${btcLineKo}\n${NA_KO}${link('ko')}`);
    add('en','main',`#Bitcoin liquidity check (as of ${md_(nl?.d)})\n\nNet liquidity (Fed assets + RRP − TGA) ${nl?bEn(nl.nl):'n/a'}, ${wow!=null?dEn(wow):'n/a'} w/w · ${w4!=null?dEn(w4):'n/a'} 4w\n· Fed assets ${nl?bEn(nl.fed):'n/a'} (${fedD!=null?dEn(fedD):'n/a'})\n· TGA ${nl?bEn(nl.tga):'n/a'} (${tgaD!=null?dEn(tgaD):'n/a'})\n· RRP ${rrp?bEn(rrp[1]):'n/a'}\nSOFR−IORB ${bp(sp?.bp)}\n${btcLineEn}\n${NA_EN}${link('en')}`);
    return {kicker:['순유동성','NET LIQUIDITY'], big:[nl?bKo(nl.nl):'n/a', nl?bEn(nl.nl):'n/a'], sub:['연준 자산 + 역레포 − TGA','Fed assets + RRP − TGA'],
      rows:[[['전주 대비','w/w'],wow!=null?dKo(wow):'n/a', wow!=null?dEn(wow):'n/a'],[['4주 변화','4 weeks'],w4!=null?dKo(w4):'n/a', w4!=null?dEn(w4):'n/a'],[['TGA','TGA'],nl?bKo(nl.tga):'n/a',nl?bEn(nl.tga):'n/a'],[['SOFR−IORB','SOFR−IORB'],bp(sp?.bp)]],
      chart:{pts:NL.slice(-12).map(x=>[x.d,x.nl]), label:['순유동성 (주간, $B)','Net liquidity (weekly, $B)']}};
  }
  if(t==='checklist'){
    add('ko','thread',[
      `🧵 비트코인 유동성 체크리스트 (${md_(today)})\n\n가격보다 자금시장을 먼저 본다. 측정 가능한 조건 ${met}/${known} 충족`,
      `1/ ${mark(checks[0].ok)} TGA 꺾임\nTGA ${tga?bKo(tga[1]/1000):'n/a'} (${md_(tga?.[0])}), 전주 ${tgaPrev?bKo(tgaPrev[1]/1000):'n/a'} · 4주 전 ${tga4?bKo(tga4[1]/1000):'n/a'}\n정부 지출로 TGA가 줄면 민간에 현금이 풀린다.`,
      `2/ ${mark(checks[1].ok)} SOFR 정상화\nSOFR−IORB ${bp(sp?.bp)} · 5일 평균 ${bp(sp5avg)}\nIORB 아래로 돌아와야 단기자금 긴장이 풀렸다고 본다.`,
      `3/ ${mark(checks[2].ok)} 순유동성 플러스 전환\n${nlKo}, 4주 ${nl&&nl4?dKo(nl.nl-nl4.nl):'n/a'}\n연준 공급이 재무부 흡수를 앞질러야 BTC의 연료가 찬다.`,
      `4/ 역레포 완충 ${rrp?bKo(rrp[1]):'n/a'}${rrp&&rrp[1]<50?' — 사실상 소진, 지준금이 직접 충격받는 구조':''}\n파생 OI 리셋은 아직 집계하지 않음.\n${btcLineKo}`,
      `5/ 조건 충족 현황일 뿐 매수·매도 신호가 아닙니다. ${NA_KO}${url?'\n'+url+'#ko':''}`]);
    add('en','thread',[
      `🧵 Bitcoin liquidity checklist (${md_(today)})\n\nFunding markets first, price second. Measurable conditions met: ${met}/${known}`,
      `1/ ${mark(checks[0].ok)} TGA rolling over\nTGA ${tga?bEn(tga[1]/1000):'n/a'} (${md_(tga?.[0])}), last wk ${tgaPrev?bEn(tgaPrev[1]/1000):'n/a'} · 4 wks ago ${tga4?bEn(tga4[1]/1000):'n/a'}\nA falling TGA pushes cash back into markets.`,
      `2/ ${mark(checks[1].ok)} SOFR normalising\nSOFR−IORB ${bp(sp?.bp)} · 5-day avg ${bp(sp5avg)}\nBack at/below IORB = funding strain easing.`,
      `3/ ${mark(checks[2].ok)} Net liquidity turning up\n${nl?bEn(nl.nl):'n/a'}, 4w ${nl&&nl4?dEn(nl.nl-nl4.nl):'n/a'}\nFed supply has to outrun Treasury absorption.`,
      `4/ RRP buffer ${rrp?bEn(rrp[1]):'n/a'}${rrp&&rrp[1]<50?' — basically empty; reserves take the hit directly':''}\nDerivatives OI reset: not tracked yet.\n${btcLineEn}`,
      `5/ A status check, not a buy/sell signal. ${NA_EN}${url?'\n'+url+'#en':''}`]);
    return {kicker:['유동성 체크리스트','LIQUIDITY CHECKLIST'], big:[`${met}/${known}`,`${met}/${known}`], sub:['측정 가능한 조건 충족','measurable conditions met'],
      rows:checks.map(c=>[[c.ko,c.en],mark(c.ok)]).concat([[['역레포','RRP'],rrp?bKo(rrp[1]):'n/a',rrp?bEn(rrp[1]):'n/a']])};
  }
  return null;
}

let alertCard=null;
if(ch24!=null&&Math.abs(ch24)>5){
  const st=spState(sp?.bp), drop=ch24<0;
  const readKo=drop?(st==='stress'?'가격 급락 + SOFR 긴장 동반 → 시스템 스트레스 성격, 연준 대응 확인 필요':'가격 급락 + SOFR 안정권 → 레버리지 청산 성격'):'가격 급등 — 유동성 지표가 뒷받침하는지 확인';
  const readEn=drop?(st==='stress'?'Sharp drop WITH funding stress → systemic flavour; watch the Fed':'Sharp drop, funding calm → looks like a leverage flush'):'Sharp rally — check whether liquidity backs it';
  add('ko','main',`⚡ BTC 24시간 ${pc(ch24/100)} (${usd(price)})\n\n지금 자금시장\n· SOFR−IORB ${bp(sp?.bp)} (5일 ${bp(sp5avg)})\n· ${nl&&nl4?`순유동성 4주 ${dKo(nl.nl-nl4.nl)}`:'순유동성 n/a'}\n· 역레포 ${rrp?bKo(rrp[1]):'n/a'}\n\n${readKo}\n${NA_KO}${link('ko')}`);
  add('en','main',`⚡ BTC ${pc(ch24/100)} in 24h (${usd(price)})\n\nFunding check\n· SOFR−IORB ${bp(sp?.bp)} (5d ${bp(sp5avg)})\n· ${nl&&nl4?`Net liquidity 4w ${dEn(nl.nl-nl4.nl)}`:'Net liquidity n/a'}\n· RRP ${rrp?bEn(rrp[1]):'n/a'}\n\n${readEn}\n${NA_EN}${link('en')}`);
  alertCard={kicker:['BTC 급변','BTC MOVE'], big:[pc(ch24/100),pc(ch24/100)], sub:[`24시간 · ${usd(price)}`,`24h · ${usd(price)}`],
    rows:[[['SOFR−IORB','SOFR−IORB'],bp(sp?.bp)],[['순유동성 4주','Net liq. 4w'],nl&&nl4?dKo(nl.nl-nl4.nl):'n/a',nl&&nl4?dEn(nl.nl-nl4.nl):'n/a'],[['역레포','RRP'],rrp?bKo(rrp[1]):'n/a',rrp?bEn(rrp[1]):'n/a']]};
}
const lead=P.ko.length>0;
if(lead){ P.ko[0].type='main'; P.en[0].type='main'; }
let card=null;
if(topic!=='rest'){ const n0=P.ko.length; card=build(topic); if(lead){ for(const L of ['ko','en']) P[L].slice(n0).forEach(p=>{ if(p.type==='main') p.type=topic; }); } }
else if(!lead){ topic='rest'; }
if(alertCard) card=alertCard;
/* ---------- view post: opinion tied to the thesis + forward outlook ---------- */
const OPEN={
  gold:['금은 통화 신뢰를, BTC는 잉여 유동성을 반영한다.','Gold prices trust in money; BTC prices surplus liquidity.'],
  stress:['SOFR가 높으면 잉여 유동성이 레버리지 비용으로 샌다.','High SOFR drains surplus liquidity into funding costs.'],
  events:['이번 주 일정은 TGA와 지준금을 거쳐 잉여 유동성의 크기를 바꾼다.','This week\'s calendar moves liquidity via the TGA and reserves.'],
  cycle:['반감기 사이클도 유동성 환경 안에서 움직인다. 사이클 위치보다 연료의 방향이 먼저다.','Halving cycles run inside the liquidity regime.'],
  liquidity:['가격을 보기 전에 유동성의 다음 방향을 먼저 읽는다.','Read liquidity\'s next move before price.'],
  checklist:['체크리스트가 채워질수록 잉여 유동성이 BTC로 흘러갈 길이 열린다.','Each box ticked opens a path for liquidity to reach BTC.'],
  alert:['급변의 성격은 자금시장이 말해준다. 유동성이 버티면 청산, 깨지면 위기.','Funding tells you what a crash is: holds = flush, breaks = crisis.'],
};
if(topic!=='rest'&&outlook){
  const o=OPEN[alertCard?'alert':topic]||OPEN.liquidity;
  const pm=(p,m)=>[p.length?'➕ '+p.join('·'):'',m.length?'➖ '+m.join('·'):''].filter(Boolean).join('  ');
  add('ko','view',`💡 관점: 잉여 유동성 = BTC 가격\n\n${o[0]}\n\n${outKo}\n${pm(plus,minus)}${rrpDry?'\n역레포 소진 → 충격 증폭':''}${flipKo.length?`\n전환 신호: ${flipKo.join(', ')}`:''}\n※ 개인 관점, 투자 조언 아님`);
  add('en','view',`💡 View: surplus liquidity = BTC price\n\n${o[1]}\n\n${outEn}\n${pm(plusEn,minusEn)}${rrpDry?'\nRRP buffer gone → shocks amplified':''}${flipEn.length?`\nFlips if: ${flipEn.join(', ')}`:''}\nOpinion, ${NA_EN}`);
  if(topic==='checklist'){ for(const L of ['ko','en']) P[L]=P[L].filter(p=>p.type!=='view'); } // outlook goes inside the thread instead
  if(topic==='checklist') for(const L of ['ko','en']){ const th=P[L].find(p=>p.parts); if(th){ th.parts.splice(th.parts.length-1,0,L==='ko'?`4.5/ ${outKo}\n${pm(plus,minus)}\n${o[0]}`:`4.5/ ${outEn}\n${pm(plusEn,minusEn)}\n${o[1]}`); th.parts=th.parts.map((t,k)=>k?t.replace(/^\d+(\.\d+)?\//,k+'/'):t); } }
}
// thread-only days: the first part doubles as the main post text
for(const L of ['ko','en']) if(!P[L].some(p=>p.type==='main')&&P[L][0]?.parts) P[L].unshift({type:'main',text:P[L][0].parts.join('\n\n---\n\n')});
for(const L of ['ko','en']) for(const p of P[L]){ const items=p.parts||[p.text]; p.lengths=items.map(xlen); p.ok=p.parts?p.parts.every(t=>xlen(t)<=280):(p.type==='main'&&P[L].some(q=>q.parts&&q.parts.join('\n\n---\n\n')===p.text))||p.lengths[0]<=280; if(!p.ok) warnings.push(`${L} ${p.type}: 280자 초과 (${p.lengths.join('/')})`); }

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
const NAMES={rest:'휴식',gold:'금 vs 비트코인',stress:'자금시장 스트레스',events:'유동성 캘린더',cycle:'사이클 위치',liquidity:'순유동성 주간 업데이트',checklist:'유동성 체크리스트 스레드'};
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
 ...['ko','en'].flatMap(L=>[`## ${L==='ko'?'한국어':'English'}`,'',...P[L].flatMap(p=>[`### ${p.type} ${p.ok?'':'⚠️ over 280'} (${p.lengths.join(' / ')})`,'',...(p.parts?p.parts.map(t=>t+'\n\n---'):[p.text]),'',cards.length?`Image: post-card-${L}.png`:'',''])]),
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
fs.writeFileSync(path.join(outDir,`post-${today}.json`),JSON.stringify({date:today,topic,topicName:NAMES[topic],alert:!!alertCard,warnings,posts:P,cards,metrics:{nl,nlPrev,nl4,sp,sp5avg,rrp,tga,checks:{met,known}}},null,2));
console.log(JSON.stringify({ok:true,date:today,topic,alert:!!alertCard,files:[`post-${today}.md`,`post-${today}.json`,...cards],warnings,lengths:Object.fromEntries(['ko','en'].map(L=>[L,P[L].map(p=>p.lengths)]))}));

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
 *   Every posting day also gets a "view" post: a liquidity diagnosis tied to the thesis "BTC price = size of surplus
 *   liquidity", built on three questions — who is creating money (Fed assets, TGA, bank loans, M2), what money
 *   costs (SOFR−IORB, EFFR−IORB, standing repo use, reserves) and where it flows (mortgage spread, SLOOS, 10y) —
 *   with a regime label, a 4–8 week outlook with confidence, and base / upside / downside triggers.
 *
 * macro.json:
 *   series : {WALCL:[[date,millions]], WTREGEN:[[date,millions]], RRPONTSYD:[[date,billions]], SOFR:[[date,pct]], IORB:[[date,pct]],
 *             WRESBAL:[[date,millions]], M2SL:[[date,billions]], TOTLL/DPSACBW027SBOG:[[date,billions]],
 *             EFFR/MORTGAGE30US/DGS10/DRTSCILM:[[date,pct]], NYF_TSY_BUY/NYF_SRF:[[date,billions]]}  (as published)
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
// weekly net liquidity (billions): Fed assets − TGA − RRP (money parked at the Fed in the TGA or the RRP is not in markets)
const NL=W.map(([d,w])=>{ const t=T.find(x=>x[0]===d); if(!t) return null; const r=atOrBefore(R,d); return {d, fed:w/1000, tga:t[1]/1000, rrp:r?r[1]:0, nl:w/1000-(r?r[1]:0)-t[1]/1000}; }).filter(Boolean);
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
/* ---------- private credit, plumbing and transmission series ---------- */
const LO=ser('TOTLL'), DEP=ser('DPSACBW027SBOG'), EF=ser('EFFR'), MTG=ser('MORTGAGE30US'), T10=ser('DGS10'), SL=ser('DRTSCILM'), BUY=ser('NYF_TSY_BUY'), SRF=ser('NYF_SRF');
const annW=(arr,w,off=0)=>arr.length>w+off?Math.pow(arr.at(-1-off)[1]/arr.at(-1-off-w)[1],52/w)-1:null;
const loanAnn=annW(LO,13), loanAnnPrev=annW(LO,13,13), depAnn=annW(DEP,13), loanLast=LO.at(-1);
const effSpreads=EF.map(([d,e])=>{ const i=atOrBefore(IO,d); return i?{d,bp:Math.round((e-i[1])*100)}:null; }).filter(Boolean);
const ef=effSpreads.at(-1), ef5=effSpreads.slice(-5), ef5avg=ef5.length?Math.round(ef5.reduce((a,x)=>a+x.bp,0)/ef5.length):null;
const mSpr=MTG.map(([d,m])=>{ const t=atOrBefore(T10,d); return t?{d,m,t:t[1],bp:Math.round((m-t[1])*100)}:null; }).filter(Boolean);
const ms=mSpr.at(-1), ms13=mSpr.length>13?mSpr.at(-14):mSpr[0], msD=ms&&ms13&&ms!==ms13?ms.bp-ms13.bp:null;
const t10=T10.at(-1), t10b=T10.length>20?T10.at(-21):null, t10D=t10&&t10b?Math.round((t10[1]-t10b[1])*100):null;
const sloos=SL.at(-1), sloosPrev=SL.at(-2);
const sumSince=(arr,from,to=today)=>arr.filter(r=>r[0]>from&&r[0]<=to).reduce((a,r)=>a+r[1],0);
const ago=n=>new Date(Date.parse(today)-n*864e5).toISOString().slice(0,10);
const buy4=BUY.length?sumSince(BUY,ago(28)):null, buyPrev4=BUY.length?sumSince(BUY,ago(56),ago(28)):null;
const srf4=SRF.length?sumSince(SRF,ago(28)):null, srfMax=SRF.filter(r=>r[0]>ago(28)).reduce((a,r)=>r[1]>a[1]?r:a,['',0]);
const srfBig=SRF.filter(r=>r[0]>ago(28)&&r[1]>=5);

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
   Three questions, three layers:
     source       — who is creating money:      Fed assets, Treasury cash (TGA), bank loans, M2
     plumbing     — what money costs right now: SOFR−IORB, EFFR−IORB, standing repo use, reserves
     transmission — where money is flowing:     mortgage spread, bank lending standards (SLOOS), 10y yield
   Each signal votes +1 (more surplus liquidity ahead), -1 (less), 0 (neutral). Direction, not a price target. */
const sig=[];
const vote=(key,layer,ko,en,v,dKo_,dEn_)=>{ if(v!=null) sig.push({key,layer,ko,en,v,dKo:dKo_,dEn:dEn_}); };
const fedD4=W.length>4?(W.at(-1)[1]-W.at(-5)[1])/1000:null;
const tgaD=tga&&tga4?(tga[1]-tga4[1])/1000:null, resD=res&&res4?res[1]-res4[1]:null;
const bpS=v=>v==null?'n/a':`${v>0?'+':v<0?'−':'±'}${Math.abs(v)}bp`;
if(fedD4!=null) vote('fed','source','연준 자산','Fed assets', fedD4>10?1:fedD4<-10?-1:0, `4주 ${dKo(fedD4)}${buy4?` · 국채 매입 4주 ${bKo(buy4)}`:''}`, `4w ${dEn(fedD4)}${buy4?` · bill buying 4w ${bEn(buy4)}`:''}`);
if(tgaD!=null) vote('tga','source','재무부 계좌(TGA)','Treasury cash (TGA)', tgaD<-25?1:tgaD>25?-1:0, `4주 ${dKo(tgaD)}`, `4w ${dEn(tgaD)}`);
if(loanAnn!=null) vote('credit','source','은행 대출','Bank loans', loanAnn>0.06?1:loanAnn<0.02?-1:0, `13주 연율 ${pc(loanAnn)}${depAnn!=null?` · 예금 ${pc(depAnn)}`:''}`, `13w ann. ${pc(loanAnn)}${depAnn!=null?` · deposits ${pc(depAnn)}`:''}`);
if(m2ann!=null) vote('m2','source','M2','M2', m2ann>0.05||(m2annPrev!=null&&m2ann>m2annPrev+0.01)?1:m2ann<0.02||(m2annPrev!=null&&m2ann<m2annPrev-0.01)?-1:0, `3개월 연율 ${pc(m2ann)}${m2yoy!=null?` · 전년比 ${pc(m2yoy)}`:''}`, `3m ann. ${pc(m2ann)}${m2yoy!=null?` · YoY ${pc(m2yoy)}`:''}`);
if(sp5avg!=null) vote('sofr','plumbing','SOFR−IORB','SOFR−IORB', sp5avg<=0?1:sp5avg>5?-1:0, `5일 평균 ${bpS(sp5avg)}`, `5d avg ${bpS(sp5avg)}`);
if(ef5avg!=null) vote('effr','plumbing','EFFR−IORB','EFFR−IORB', ef5avg<=-6?1:ef5avg>=-2?-1:0, `5일 평균 ${bpS(ef5avg)}`, `5d avg ${bpS(ef5avg)}`);
if(srf4!=null) vote('srf','plumbing','상설레포 이용','Standing repo use', srf4>25?-1:0, `4주 합계 ${bKo(srf4)}`, `4w total ${bEn(srf4)}`);
if(resD!=null) vote('res','plumbing','지급준비금','Reserves', resD>25?1:resD<-25?-1:0, `4주 ${dKo(resD)}`, `4w ${dEn(resD)}`);
if(msD!=null) vote('mtg','flow','모기지 스프레드','Mortgage spread', msD<=-15?1:msD>=15?-1:0, `${(ms.bp/100).toFixed(2)}%p (13주 ${bpS(msD)})`, `${(ms.bp/100).toFixed(2)} pts (13w ${bpS(msD)})`);
if(sloos) vote('sloos','flow','은행 대출태도(SLOOS)','Lending standards (SLOOS)', sloos[1]<0?1:sloos[1]>10?-1:0, `순 ${sloos[1]>0?'+':''}${sloos[1]}% 강화 (${sloos[0].slice(0,7)})`, `net ${sloos[1]>0?'+':''}${sloos[1]}% tightening (${sloos[0].slice(0,7)})`);
if(t10D!=null) vote('t10','flow','10년물 금리','10y yield', t10D<=-15?1:t10D>=15?-1:0, `${t10[1].toFixed(2)}% (4주 ${bpS(t10D)})`, `${t10[1].toFixed(2)}% (4w ${bpS(t10D)})`);
const score=sig.reduce((a,s)=>a+s.v,0), nSig=sig.length;
const lay=l=>sig.filter(s=>s.layer===l).reduce((a,s)=>a+s.v,0);
const L_SRC=lay('source'), L_PIPE=lay('plumbing'), L_FLOW=lay('flow');
const rrpDry=rrp&&rrp[1]<50;
const ratio=nSig?score/nSig:0;
const outlook=nSig<3?null:ratio>=0.2?'expand':ratio<=-0.2?'contract':'flat';
const conf=Math.abs(ratio)>=0.45?['높음','high']:Math.abs(ratio)>=0.25?['보통','moderate']:['낮음','low'];
const OUT_KO={expand:'확장 우세',contract:'수축 우세',flat:'혼조'};
const OUT_EN={expand:'leaning expansion',contract:'leaning contraction',flat:'mixed'};
const vOf=k=>sig.find(s=>s.key===k)?.v||0;
const pub=vOf('fed')+vOf('tga'), priv=vOf('credit')+vOf('m2');
const regime=L_PIPE<=-2?'squeeze':pub>0&&priv>0?'broad':pub<=0&&priv>0?'private':pub>0&&priv<=0?'policy':pub<0&&priv<0?'contract':'transition';
const REG={
  squeeze:['자금시장 경색 주의','Funding squeeze watch','돈의 양과 별개로 단기자금 시장의 배관이 막히고 있습니다. 이런 때는 돈의 양보다 돈의 가격(금리)이 먼저 위험자산을 흔듭니다.','Whatever the quantity of money, the short-term funding pipes are clogging. In these phases the price of money moves risk assets before the quantity does.'],
  broad:['공공·민간 동반 확장','Broad expansion','연준·재무부가 푸는 돈과 은행이 대출로 만드는 돈이 같은 방향입니다. 유동성 사이클에서 가장 힘이 센 조합입니다.','Money from the Fed and Treasury and money banks create by lending point the same way. It is the strongest combination in a liquidity cycle.'],
  private:['민간 신용 주도 확장','Private-credit-led expansion','연준은 돈을 늘리지 않는데 은행 대출과 통화량이 늘고 있습니다. 연준 대차대조표만 보면 놓치는 유동성입니다.','The Fed is not adding money, yet bank lending and broad money are growing. This is liquidity you miss if you only watch the Fed\'s balance sheet.'],
  policy:['정책 주도 완화 (민간 반응 대기)','Policy-led easing (private credit lagging)','연준·재무부는 돈을 풀고 있지만 은행 대출은 아직 따라오지 않습니다. 풀린 돈이 실물보다 금융시장 안에 머물기 쉬운 국면입니다.','The Fed and Treasury are adding money, but bank lending has not followed. Money tends to stay inside financial markets in this phase.'],
  contract:['유동성 수축','Liquidity contraction','정책과 민간 양쪽에서 돈이 줄고 있습니다.','Money is shrinking on both the policy and the private side.'],
  transition:['전환 구간','Transition','돈을 만드는 쪽의 방향이 엇갈려, 다음 몇 주의 데이터가 국면을 정할 가능성이 큽니다.','The money creators are pulling in different directions; the next few weeks of data are likely to decide the regime.'],
};
const regKo=REG[regime][0], regEn=REG[regime][1];
const outKo=outlook?`유동성 국면: ${regKo} · 4~8주 전망: ${OUT_KO[outlook]} (순 ${score>0?'+':''}${score}/${nSig}, 신뢰도 ${conf[0]})`:'유동성 전망: 지표 부족';
const outEn=outlook?`Regime: ${regEn} · 4–8 wk outlook: ${OUT_EN[outlook]} (net ${score>0?'+':''}${score}/${nSig}, ${conf[1]} confidence)`:'Liquidity outlook: not enough data';
const layerWord=v=>v>0?['플러스','adding']:v<0?['마이너스','draining']:['중립','neutral'];
// price vs liquidity: has Bitcoin moved with or against the liquidity call this week?
const btc7=ret(btcW1,price);
const diverge=outlook==='expand'&&btc7!=null&&btc7<-0.05?'down':outlook==='contract'&&btc7!=null&&btc7>0.05?'up':null;
// triggers that would move the call: upside = signals not yet positive, downside = signals that could break
const TRIG={
  fed:{up:[`연준 단기국채 매입 확대${buy4!=null?` (최근 4주 ${bKo(buy4)})`:''}`,`the Fed stepping up bill purchases${buy4!=null?` (last 4w ${bEn(buy4)})`:''}`],down:['연준 총자산 감소 가속','the Fed\'s balance sheet shrinking faster']},
  tga:{up:['재무부 계좌(TGA) 감소 = 재정 지출로 돈이 풀림','the TGA drawing down as the Treasury spends'],down:[`TGA 4주 +$250억 이상 증가 (세금·국채 발행 흡수)`,'the TGA rising $25B+ over 4 weeks (taxes and issuance draining cash)']},
  credit:{up:[`은행 대출 증가율 연 6% 이상 (지금 ${pc(loanAnn)})`,`bank-loan growth above 6% annualized (now ${pc(loanAnn)})`],down:[`은행 대출 증가율 연 2% 아래로 둔화 (지금 ${pc(loanAnn)})`,`bank-loan growth slowing below 2% (now ${pc(loanAnn)})`]},
  sofr:{up:[`SOFR가 IORB 아래로 복귀 (지금 5일 평균 ${bpS(sp5avg)})`,`SOFR back below IORB (5d avg now ${bpS(sp5avg)})`],down:[`SOFR−IORB 5일 평균 +5bp 초과 (지금 ${bpS(sp5avg)})`,`SOFR−IORB 5d avg above +5bp (now ${bpS(sp5avg)})`]},
  effr:{up:['EFFR이 IORB보다 6bp 이상 낮아짐 (준비금 여유)','EFFR 6bp+ below IORB (reserves comfortable)'],down:[`EFFR이 IORB에 2bp 이내로 접근 (지금 ${bpS(ef5avg)})`,`EFFR within 2bp of IORB (now ${bpS(ef5avg)})`]},
  srf:{up:['',''],down:['상설레포 이용 4주 $250억 초과 (민간 자금줄 막힘)','standing repo use above $25B in 4 weeks (private funding drying up)']},
  res:{up:['지급준비금 4주 +$250억 이상 회복','reserves rebuilding $25B+ over 4 weeks'],down:['지급준비금 4주 −$250억 이상 감소','reserves falling $25B+ over 4 weeks']},
  mtg:{up:['모기지 스프레드 축소 (가계 대출 문턱 하락)','a narrower mortgage spread (cheaper household credit)'],down:['모기지 스프레드 확대','a wider mortgage spread']},
  t10:{up:['10년물 금리 하락 (장기 자금 비용 하락)','a falling 10y yield'],down:[`10년물 금리 4주 +15bp 이상 상승 (지금 ${t10?t10[1].toFixed(2)+'%':'n/a'})`,`the 10y yield up 15bp+ in 4 weeks (now ${t10?t10[1].toFixed(2)+'%':'n/a'})`]},
  m2:{up:['M2 증가 가속','faster M2 growth'],down:['M2 증가 둔화','slowing M2 growth']},
  sloos:{up:['다음 SLOOS에서 대출 기준 완화','looser standards in the next SLOOS'],down:['다음 SLOOS에서 대출 기준 강화','tighter standards in the next SLOOS']},
};
const PRI=['sofr','tga','credit','fed','srf','effr','res','t10','mtg','m2','sloos'];
const upT=PRI.filter(k=>sig.find(s=>s.key===k&&s.v<=0)&&TRIG[k].up[0]).slice(0,2);
const dnT=PRI.filter(k=>sig.find(s=>s.key===k&&s.v>=0)&&TRIG[k].down[0]).slice(0,3);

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
    add('ko','main',`${spHeadKo[st]||'단기자금 시장 점검'}\n\n단기자금 금리(SOFR) ${sp?.sofr.toFixed(2)}%\n연준 기준선(IORB) ${sp?.iorb.toFixed(2)}%\n→ 기준선보다 ${pp(sp?.bp)}\n\n이 차이가 클수록 돈 빌리는 비용이 올라\n비트코인 같은 위험자산에 부담이 됩니다.\n\n5일 평균 ${pp(sp5avg)}${ef5avg!=null?` · 은행 간 금리(EFFR) ${pp(ef5avg)}`:''}${srf4!=null?`\n연준 비상 창구(상설레포) 4주 이용 ${bKo(srf4)}`:''}${rrpDry?' · 완충 자금 거의 0':''}${tailKo()}`);
    add('en','main',`${spHeadEn[st]||'Funding market check'}\n\nOvernight funding rate (SOFR) ${sp?.sofr.toFixed(2)}%\nFed's reference rate (IORB) ${sp?.iorb.toFixed(2)}%\n→ ${ppEn(sp?.bp)} above\n\nA wider gap means pricier leverage,\nand Bitcoin feels it.\n\n5-day avg ${ppEn(sp5avg)}${ef5avg!=null?` · EFFR ${ppEn(ef5avg)}`:''}${srf4!=null?`\nFed standing repo use, 4 wks: ${bEn(srf4)}`:''}${rrpDry?' · RRP cushion ~0':''}${tailEn()}`);
    return {kicker:['단기자금 시장','FUNDING MARKETS'], big:[pp(sp?.bp),ppEn(sp?.bp)], sub:['단기자금 금리(SOFR) − 연준 기준선(IORB)','SOFR minus IORB'],
      rows:[[['단기자금 금리 SOFR','SOFR'],sp?sp.sofr.toFixed(2)+'%':'n/a'],[['연준 기준선 IORB','IORB'],sp?sp.iorb.toFixed(2)+'%':'n/a'],[['5일 평균 차이','5-day avg gap'],pp(sp5avg),ppEn(sp5avg)],[['은행 간 금리 − 기준선','EFFR − IORB'],pp(ef5avg),ppEn(ef5avg)],[['상설레포 4주 이용','Standing repo, 4 wks'],srf4!=null?bKo(srf4):'n/a',srf4!=null?bEn(srf4):'n/a']],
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
    add('ko','main',`${head}\n\n순유동성 ${nl?bKo(nl.nl):'n/a'}\n전주보다 ${wow!=null?dKo(wow):'n/a'}, 4주 동안 ${w4!=null?dKo(w4):'n/a'}\n\n▸ 연준 자산 ${fedD!=null?dKo(fedD):'n/a'} (${fedWhy})\n▸ 정부 계좌 TGA ${tgaD!=null?dKo(tgaD):'n/a'} (${tgaWhy})\n▸ 완충 자금(역레포) ${rrp?bKo(rrp[1]):'n/a'}${loanAnn!=null?`\n▸ 은행 대출 13주 연율 ${pc(loanAnn)} (민간이 만드는 돈)`:''}\n\n${btcKo}${tailKo()}`);
    add('en','main',`${headEn}\n\nNet liquidity ${nl?bEn(nl.nl):'n/a'}\n${wow!=null?dEn(wow):'n/a'} on the week, ${w4!=null?dEn(w4):'n/a'} over 4 weeks\n\n▸ Fed balance sheet ${fedD!=null?dEn(fedD):'n/a'}\n▸ Treasury cash (TGA) ${tgaD!=null?dEn(tgaD):'n/a'}${tgaD!=null?(tgaD<=0?' (spent into markets)':' (pulled from markets)'):''}\n▸ RRP cushion ${rrp?bEn(rrp[1]):'n/a'}${loanAnn!=null?`\n▸ Bank loans ${pc(loanAnn)} annualized (13w, private money creation)`:''}\n\n${btcEn}${tailEn()}`);
    return {kicker:['순유동성','NET LIQUIDITY'], big:[nl?bKo(nl.nl):'n/a', nl?bEn(nl.nl):'n/a'], sub:['연준 자산 − 정부 계좌(TGA) − 역레포','Fed assets − TGA − RRP'],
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
/* Plain-language mechanisms, used in the weekly article after each fact. */
const MECH={
  tga:['TGA는 정부가 연준에 둔 계좌입니다. 정부가 이 돈을 쓰면 은행 예금과 준비금으로 돌아와 시장의 현금이 늘고, 세금이나 국채 발행으로 계좌를 채우면 그만큼 시장의 돈이 빠져나갑니다.','The TGA is the Treasury\'s account at the Fed. When it is spent down, cash returns to bank deposits and reserves; when it is refilled through taxes or debt sales, that cash leaves the market.'],
  sofr:['SOFR는 국채를 담보로 하루 동안 돈을 빌리는 금리입니다. 이 금리가 연준이 은행 준비금에 주는 이자(IORB)보다 높다는 건 시장에 현금이 빠듯하다는 뜻이고, 레버리지 비용이 올라 비트코인 같은 위험자산 포지션부터 줄어들기 쉽습니다.','SOFR is the overnight rate for borrowing against Treasuries. When it sits above the interest the Fed pays on reserves (IORB), cash is scarce, leverage gets pricier, and risk positions like Bitcoin are the first to be cut.'],
  effr:['EFFR은 은행끼리 담보 없이 하룻밤 돈을 빌려주는 금리입니다. 준비금이 넉넉하면 IORB보다 한참 아래에 머물고, IORB에 붙기 시작하면 준비금이 부족해지고 있다는 뜻으로 읽습니다.','EFFR is the unsecured overnight rate between banks. With ample reserves it sits well below IORB; when it creeps up toward IORB, reserves are getting scarce.'],
  srf:['상설레포(SRF)는 민간에서 돈을 못 구할 때 국채를 맡기고 연준에서 직접 빌리는 비상 창구입니다. 이용이 늘수록 민간 자금시장의 여유가 줄었다는 뜻입니다.','The standing repo facility (SRF) is the Fed\'s emergency window: firms pledge Treasuries and borrow from the Fed when private cash is unavailable. Heavier use means less slack in private funding.'],
  res:['은행 준비금은 금융 시스템의 기초 체력입니다. 준비금이 줄면 은행은 레포와 담보 대출 공급을 줄이고, 그만큼 위험자산으로 흘러갈 여력도 줄어듭니다.','Bank reserves are the system\'s base layer. When they shrink, banks supply less repo and secured lending, and less money is free to reach risk assets.'],
  fed:['연준 자산이 늘면 시장에 본원통화가 새로 공급되고, 줄면 그만큼 회수됩니다. 연준의 단기국채 매입(지급준비금 관리 매입, RMP)은 양적완화와 달리 장기금리를 누르려는 게 아니라 배관에 윤활유를 채우는 성격입니다.','A growing Fed balance sheet adds base money; a shrinking one withdraws it. Reserve-management bill purchases (RMP), unlike QE, are not meant to push down long rates — they top up the plumbing.'],
  credit:['현대 금융에서 돈의 대부분은 은행이 대출할 때 예금으로 새로 만들어집니다. 연준이 준비금을 공급해도 은행이 빌려주지 않으면 돈은 늘지 않고, 반대로 연준이 가만히 있어도 은행 대출이 늘면 시중 돈은 늘어납니다.','Most money is created when banks lend, as new deposits. Fed reserves alone do not grow the money stock if banks do not lend; and if bank lending grows, money grows even with a passive Fed.'],
  m2:['M2는 시중에 도는 돈 전체입니다. 연준이 만든 돈과 은행이 만든 돈이 합쳐진 결과라서, 증가 속도가 빨라지면 결국 위험자산으로 흘러갈 돈도 늘어난다고 봅니다.','M2 is the broad money stock — the sum of what the Fed and the banks create. When it grows faster, more money eventually spills into risk assets.'],
  mtg:['모기지 금리에서 10년물 국채금리를 뺀 차이는 은행과 투자자가 가계에 돈을 빌려줄 때 얹는 웃돈입니다. 이 차이가 줄면 같은 기준금리에서도 가계로 더 많은 신용이 흘러갑니다.','The mortgage rate minus the 10-year yield is the premium lenders charge households. When it narrows, more credit reaches households at the same policy rate.'],
  sloos:['SLOOS는 연준이 분기마다 은행 대출 담당자에게 묻는 조사입니다. 기준을 조이는 은행이 많으면 돈이 실물로 덜 흘러가고, 푸는 은행이 많으면 신용 확장이 시작될 수 있습니다.','The SLOOS is the Fed\'s quarterly survey of bank loan officers. Net tightening means less credit reaches the economy; net easing can mark the start of a credit expansion.'],
  t10:['10년물 금리는 돈의 장기 가격입니다. 이 금리가 내려가면 대출 수요와 위험자산 평가가 함께 살아나기 쉽습니다.','The 10-year yield is the long-term price of money. When it falls, loan demand and risk-asset valuations tend to recover together.'],
  rrp:['역레포는 MMF가 남는 현금을 연준에 맡겨두는 곳입니다. 예전에는 국채가 쏟아져도 여기서 돈이 빠져나와 충격을 흡수했지만, 지금처럼 바닥이면 충격이 은행 준비금으로 바로 전달됩니다.','The RRP is where money funds park spare cash at the Fed. It used to absorb Treasury supply; when it is empty, the shock lands directly on bank reserves.'],
};
/* ---------- view post: a liquidity diagnosis tied to the thesis + forward scenarios ----------
   Conclusion first, then the three questions (who creates money · what it costs · where it flows),
   each fact followed by what it means, then base / upside / downside paths for the next 4–8 weeks. */
const OPEN={
  gold:['금은 화폐에 대한 신뢰에, 비트코인은 시장에 남는 돈의 크기에 반응한다고 봅니다.','Gold answers to trust in money; Bitcoin answers to how much spare money is in the system.'],
  stress:['자금시장은 돈의 양보다 먼저 돈의 가격을 보여줍니다.','Funding markets show the price of money before the quantity changes.'],
  events:['이번 주 일정은 모두 시장에 남는 돈의 양과 가격을 건드립니다.','Every item on this week\'s calendar touches the quantity or the price of spare money.'],
  cycle:['사이클 위치도 결국 유동성 환경 안에서 움직입니다.','The cycle clock still runs inside the liquidity backdrop.'],
  liquidity:['비트코인 가격은 결국 시장에 남는 돈의 크기를 따라간다고 봅니다.','Bitcoin\'s price ultimately follows the amount of spare money in the system.'],
  checklist:['',''],
  alert:['급변의 성격은 가격이 아니라 자금시장이 알려줍니다.','Funding markets, not price, tell you what kind of move this is.'],
  weekly:['',''],
};
const ppAbs=v=>`${(Math.abs(v)/100).toFixed(2)}%p`, ptsAbs=v=>`${(Math.abs(v)/100).toFixed(2)} pts`;
function sent(s,i){
  const ko=i===0, v=s.v;
  switch(s.key){
    case 'fed': { const b=buy4>0.5;
      if(v>0) return ko?`연준 총자산이 4주 ${dKo(fedD4)} 늘었습니다${b?`(단기국채 매입 4주 ${bKo(buy4)}, 재투자 포함)`:''}. 본원통화가 새로 공급되고 있다는 뜻입니다.`:`The Fed's balance sheet grew ${dEn(fedD4)} in 4 weeks${b?` (bill purchases ${bEn(buy4)}, incl. reinvestments)`:''}: new base money is being supplied.`;
      if(v<0) return ko?`연준 총자산은 4주 ${dKo(fedD4)}으로 아직 줄고 있습니다.${b?` 단기국채 매입(4주 ${bKo(buy4)}, 재투자 포함)이 이어지고 있어 감소 폭은 제한적입니다.`:''}`:`The Fed's balance sheet is still shrinking (${dEn(fedD4)} in 4 weeks).${b?` Ongoing bill purchases (${bEn(buy4)} in 4 weeks, incl. reinvestments) are limiting the decline.`:''}`;
      return ko?`연준 총자산은 4주 ${dKo(fedD4)}으로 사실상 제자리입니다${b?`(단기국채 매입 4주 ${bKo(buy4)}, 재투자 포함)`:''}.`:`The Fed's balance sheet is roughly flat (${dEn(fedD4)} in 4 weeks${b?`; bill purchases ${bEn(buy4)}`:''}).`; }
    case 'tga':
      if(v>0) return ko?`재무부가 연준 계좌(TGA) 잔고를 4주 ${dKo(tgaD)} 줄이며 그 돈을 시장에 돌려주고 있습니다.`:`The Treasury drew its cash account (TGA) down ${dEn(tgaD)} in 4 weeks, handing that money back to markets.`;
      if(v<0) return ko?`세금과 국채 발행으로 재무부 계좌(TGA)가 4주 ${dKo(tgaD)} 불어나 시장의 돈을 흡수했습니다.`:`Taxes and issuance swelled the TGA by ${dEn(tgaD)} in 4 weeks, absorbing market cash.`;
      return null;
    case 'credit': { const dep=depAnn!=null?(ko?`, 예금은 연율 ${pc(depAnn)}`:`; deposits ${pc(depAnn)}`):'', depK=depAnn!=null?`, 예금이 ${pc(depAnn)}`:'';
      if(v>0) return ko?`은행 대출이 최근 13주 연율 ${pc(loanAnn)}${depK}로 늘고 있습니다. 은행이 대출하면 그만큼 예금, 즉 새 돈이 생깁니다.`:`Bank loans grew at a ${pc(loanAnn)} annualized pace over 13 weeks${dep}. Every new loan creates a new deposit — new money.`;
      if(v<0) return ko?`은행 대출 증가율이 13주 연율 ${pc(loanAnn)}로 둔해졌습니다(예금 ${depAnn!=null?pc(depAnn):'n/a'}). 민간이 새로 만드는 돈이 줄고 있다는 뜻입니다.`:`Bank-loan growth has slowed to ${pc(loanAnn)} annualized${dep}: the private sector is creating less new money.`;
      return ko?`은행 대출은 13주 연율 ${pc(loanAnn)}로 평범한 속도입니다(예금 ${depAnn!=null?pc(depAnn):'n/a'}).`:`Bank loans are growing at an ordinary ${pc(loanAnn)} annualized pace${dep}.`; }
    case 'm2':
      if(v>0) return ko?`그 결과 시중 통화량(M2)이 3개월 연율 ${pc(m2ann)}로 늘고 있습니다.`:`As a result, broad money (M2) is growing at ${pc(m2ann)} annualized.`;
      if(v<0) return ko?`시중 통화량(M2) 증가세는 3개월 연율 ${pc(m2ann)}로 둔해지고 있습니다.`:`Broad money (M2) growth is cooling (${pc(m2ann)} annualized).`;
      return null;
    case 'sofr':
      if(v>0) return ko?`국채 담보 단기금리(SOFR)가 연준 기준선(IORB) 이하(5일 평균 ${pp(sp5avg)})라 돈을 빌리는 데 웃돈이 붙지 않습니다.`:`The Treasury-backed overnight rate (SOFR) is at or below the Fed's IORB (5d avg ${ppEn(sp5avg)}), so borrowing carries no premium.`;
      if(v<0) return ko?`SOFR가 IORB보다 5일 평균 ${ppAbs(sp5avg)} 높습니다. 현금이 귀해 레버리지 비용이 오르고 있다는 신호입니다.`:`SOFR sits ${ptsAbs(sp5avg)} above IORB on a 5-day average: cash is scarce and leverage is getting pricier.`;
      return ko?`SOFR가 IORB보다 살짝 높아(5일 평균 ${pp(sp5avg)}) 단기자금 긴장이 다 풀리진 않았습니다.`:`SOFR is slightly above IORB (5d avg ${ppEn(sp5avg)}), so funding strain has not fully cleared.`;
    case 'effr':
      if(v>0) return ko?`은행 간 금리(EFFR)도 IORB보다 ${ppAbs(ef5avg)} 낮아 은행들의 준비금은 넉넉한 편입니다.`:`The interbank rate (EFFR) is ${ptsAbs(ef5avg)} below IORB, so bank reserves look comfortable.`;
      if(v<0) return ko?`은행 간 금리(EFFR)가 IORB에 바짝 붙었습니다(5일 평균 ${pp(ef5avg)}). 준비금이 '충분' 경계선에 다가간다는 신호입니다.`:`EFFR is pressing up against IORB (5d avg ${ppEn(ef5avg)}), a sign reserves are nearing the edge of "ample".`;
      return null;
    case 'srf':
      if(v<0) return ko?`최근 4주 금융회사들이 연준 상설레포에서 ${bKo(srf4)}을 빌렸습니다${srfMax[1]>=5?`(최대 ${md_(srfMax[0])} ${bKo(srfMax[1])})`:''}. 민간 시장에서 돈을 구하지 못한 곳이 있었다는 뜻입니다.`:`Firms borrowed ${bEn(srf4)} from the Fed's standing repo facility over 4 weeks${srfMax[1]>=5?` (peak ${md_(srfMax[0])}: ${bEn(srfMax[1])})`:''} — some could not get cash privately.`;
      return srf4>=1?(ko?`연준 상설레포 이용은 최근 4주 ${bKo(srf4)}으로 크지 않습니다.`:`Standing repo use was a modest ${bEn(srf4)} over 4 weeks.`):null;
    case 'res':
      if(v>0) return ko?`은행 지급준비금이 4주 ${dKo(resD)} 늘어 시스템의 완충력이 커졌습니다.`:`Bank reserves rose ${dEn(resD)} in 4 weeks, thickening the system's buffer.`;
      if(v<0) return ko?`은행 지급준비금이 4주 ${dKo(resD)} 줄어 완충력이 약해졌습니다.`:`Bank reserves fell ${dEn(resD)} in 4 weeks, thinning the buffer.`;
      return null;
    case 'mtg':
      if(v>0) return ko?`모기지 금리와 국채 금리의 차이가 13주 새 ${ppAbs(msD)} 좁혀져(지금 ${(ms.bp/100).toFixed(2)}%p) 가계로 가는 돈의 문턱이 낮아지고 있습니다.`:`The mortgage-Treasury spread narrowed ${ptsAbs(msD)} in 13 weeks (now ${(ms.bp/100).toFixed(2)} pts), lowering the bar for household credit.`;
      if(v<0) return ko?`모기지 금리와 국채 금리의 차이가 13주 새 ${ppAbs(msD)} 벌어져(지금 ${(ms.bp/100).toFixed(2)}%p) 가계 대출 문턱이 높아지고 있습니다.`:`The mortgage-Treasury spread widened ${ptsAbs(msD)} in 13 weeks (now ${(ms.bp/100).toFixed(2)} pts), raising the bar for household credit.`;
      return null;
    case 'sloos':
      if(v>0) return ko?`연준 대출태도 조사(SLOOS)에서 기업대출 기준을 푸는 은행이 더 많습니다(순 ${sloos[1]}%, ${sloos[0].slice(0,7)}).`:`In the Fed's loan officer survey (SLOOS), more banks are easing business-loan standards (net ${sloos[1]}%, ${sloos[0].slice(0,7)}).`;
      if(v<0) return ko?`연준 대출태도 조사(SLOOS)에서 기업대출 기준을 조이는 은행이 순 ${sloos[1]}%로 많습니다(${sloos[0].slice(0,7)}). 은행이 위험을 덜 떠안으려 한다는 뜻입니다.`:`In the SLOOS, a net ${sloos[1]}% of banks are tightening business-loan standards (${sloos[0].slice(0,7)}): banks are taking less risk.`;
      return ko?`은행 대출 기준은 대체로 그대로입니다(SLOOS 순 ${sloos[1]>0?'+':''}${sloos[1]}% 강화, ${sloos[0].slice(0,7)}).`:`Bank lending standards are roughly unchanged (SLOOS net ${sloos[1]}% tightening, ${sloos[0].slice(0,7)}).`;
    case 't10':
      if(v>0) return ko?`10년물 국채금리가 4주 ${ppAbs(t10D)} 내려(${t10[1].toFixed(2)}%) 장기 자금 비용이 싸지고 있습니다.`:`The 10-year yield fell ${ptsAbs(t10D)} in 4 weeks (${t10[1].toFixed(2)}%), cheapening long-term money.`;
      if(v<0) return ko?`10년물 국채금리가 4주 ${ppAbs(t10D)} 올라(${t10[1].toFixed(2)}%) 장기 자금 비용이 비싸지고 있습니다.`:`The 10-year yield rose ${ptsAbs(t10D)} in 4 weeks (${t10[1].toFixed(2)}%), making long-term money pricier.`;
      return ko?`10년물 국채금리는 ${t10[1].toFixed(2)}%로 4주 전과 비슷합니다.`:`The 10-year yield is ${t10[1].toFixed(2)}%, little changed over 4 weeks.`;
  }
  return null;
}
const RRP_S=['역레포(MMF가 연준에 맡겨 둔 여유 현금)가 사실상 바닥이라, 작은 충격도 은행 준비금으로 바로 전달됩니다.','The RRP (money funds\' spare cash parked at the Fed) is essentially empty, so small shocks hit bank reserves directly.'];
const layerText=(l,i)=>{ const xs=sig.filter(s=>s.layer===l).map(s=>sent(s,i)).filter(Boolean); if(l==='plumbing'&&rrpDry) xs.push(RRP_S[i]); return xs.join(' '); };
const LAYER_H={source:['■ 누가 돈을 만들고 있나','■ Who is creating money'],plumbing:['■ 돈의 가격은 어떤가 (자금시장)','■ What money costs (funding markets)'],flow:['■ 돈은 어디로 흘러가나','■ Where the money is flowing']};
const LAYER_SUM={
  source:[v=>v>0?'돈을 만드는 쪽은 전체적으로 늘리는 방향입니다.':v<0?'돈을 만드는 쪽은 전체적으로 줄이는 방향입니다.':'돈을 만드는 쪽은 방향이 엇갈립니다.', v=>v>0?'On balance, the money creators are adding.':v<0?'On balance, the money creators are draining.':'The money creators are split.'],
  plumbing:[v=>v>0?'자금시장은 여유가 있습니다.':v<0?'자금시장에는 긴장 신호가 있습니다.':'자금시장은 대체로 평온하지만 완전히 편하지는 않습니다.', v=>v>0?'Funding markets have slack.':v<0?'Funding markets are showing strain.':'Funding markets are mostly calm, not fully relaxed.'],
  flow:[v=>v>0?'돈이 실물로 흘러가는 길은 넓어지고 있습니다.':v<0?'돈이 실물로 흘러가는 길은 좁아지고 있습니다.':'돈이 실물로 흘러가는 길은 아직 그대로입니다.', v=>v>0?'The channels into the real economy are widening.':v<0?'The channels into the real economy are narrowing.':'The channels into the real economy are unchanged.'],
};
const LV={source:L_SRC,plumbing:L_PIPE,flow:L_FLOW};
function scen(i){
  const ko=i===0;
  const base={expand:['기본 시나리오는 유동성의 완만한 증가입니다. 비트코인에는 우호적인 배경이지만, 가격이 곧바로 따라온다는 보장은 없습니다.','Base case: liquidity keeps growing slowly. A friendly backdrop for Bitcoin, though price need not follow right away.'],
    flat:['기본 시나리오는 방향 탐색입니다. 이런 구간에서 비트코인은 돈의 양보다 금리·재정 뉴스에 더 민감하게 움직이기 쉽습니다.','Base case: no clear direction. In such stretches Bitcoin tends to react more to rates and fiscal news than to the quantity of money.'],
    contract:['기본 시나리오는 유동성 축소입니다. 비트코인에는 역풍입니다.','Base case: liquidity shrinks — a headwind for Bitcoin.']}[outlook][i];
  const dv=diverge==='down'?(ko?` 다만 비트코인은 이번 주 ${pc(btc7)}로 유동성과 반대로 움직였습니다. 늘어난 돈이 아직 비트코인까지 오지 않고 있다는 뜻이고, 이 괴리가 좁혀지는지가 다음 확인 포인트입니다.`:` Bitcoin, however, moved ${pc(btc7)} this week, against the liquidity signal: the extra money has not reached it yet, and whether that gap closes is the next thing to watch.`)
    :diverge==='up'?(ko?` 다만 비트코인은 이번 주 ${pc(btc7)}로 유동성보다 앞서 달리고 있습니다. 돈의 뒷받침이 없는 상승은 되돌림에 약합니다.`:` Bitcoin, however, is up ${pc(btc7)} this week, running ahead of liquidity; rallies without money behind them are fragile.`):'';
  const up=upT.map(k=>TRIG[k].up[i]), dn=dnT.map(k=>TRIG[k].down[i]);
  return [base+dv, up.length?(ko?`상방(유동성 가속) 신호: ${up.join(', ')}.`:`Upside (liquidity accelerating) if: ${up.join('; ')}.`):'', dn.length?(ko?`하방(유동성 경색) 신호: ${dn.join(', ')}.`:`Downside (liquidity tightening) if: ${dn.join('; ')}.`):''].filter(Boolean);
}
function diagnosis(i,{article=false}={}){
  const ko=i===0, key=alertCard?'alert':topic;
  const srcUp=['broad','private','policy'].includes(regime);
  const bridge=srcUp&&outlook!=='expand'&&L_PIPE<0?(ko?`다만 돈의 가격, 즉 자금시장에서 긴장 신호가 나와 늘어난 돈의 효과를 상쇄하고 있습니다. 양은 늘지만 배관이 빡빡한 상태라 전체 판단은 '${OUT_KO[outlook]}'입니다.`:`But the price of money — funding markets — is flashing strain and offsetting the extra quantity. More money, tight pipes: hence '${OUT_EN[outlook]}' overall.`)
    :srcUp&&outlook!=='expand'&&L_FLOW<0?(ko?`다만 그 돈이 실물로 흘러가는 길은 좁아지고 있어 전체 판단은 '${OUT_KO[outlook]}'입니다.`:`But the channels into the real economy are narrowing, hence '${OUT_EN[outlook]}' overall.`):'';
  const lead=[OPEN[key]?.[i], ko?`결론부터 말하면 앞으로 4~8주 유동성은 '${OUT_KO[outlook]}'로 봅니다(신호 ${nSig}개 중 순 ${score>0?'+':''}${score}, 신뢰도 ${conf[0]}).`:`Bottom line: I read the next 4–8 weeks as ${OUT_EN[outlook]} (net ${score>0?'+':''}${score} of ${nSig} signals, ${conf[1]} confidence).`, REG[regime][2+i], bridge].filter(Boolean).join(' ');
  const blocks=[lead];
  for(const l of ['source','plumbing','flow']){ const t=layerText(l,i); if(!t) continue; blocks.push(`${LAYER_H[l][i]}\n${LAYER_SUM[l][i](LV[l])} ${t}`); }
  blocks.push(`${ko?'■ 앞으로 4~8주':'■ The next 4–8 weeks'}\n${scen(i).join('\n')}`);
  return blocks;
}
if(topic!=='rest'&&topic!=='weekly'&&outlook){
  for(const [L,i] of [['ko',0],['en',1]]){
    const head=i===0?`💡 유동성 진단: ${regKo} · 4~8주 ${OUT_KO[outlook]}`:`💡 Liquidity read: ${regEn} · next 4–8 wks ${OUT_EN[outlook]}`, tail=i===0?'※ 개인 관점, 투자 조언 아님':`Opinion · ${NA_EN}`;
    P[L].push({type:'view',text:`${head}\n\n${diagnosis(i).join('\n\n')}\n\n${tail}`});
  }
}
/* ---------- briefing for the account owner (not a post): the same read as a compact desk note ---------- */
const briefing=outlook?[
  `국면: ${regKo} · 4~8주 ${OUT_KO[outlook]} (순 ${score>0?'+':''}${score}/${nSig}, 신뢰도 ${conf[0]})`,
  ...['source','plumbing','flow'].map(l=>{ const xs=sig.filter(s=>s.layer===l); if(!xs.length) return null; return `${{source:'돈의 원천',plumbing:'자금시장',flow:'전달 경로'}[l]} [${layerWord(LV[l])[0]}]: ${xs.map(s=>`${s.v>0?'➕':s.v<0?'➖':'⚪'}${s.ko} ${s.dKo}`).join(' · ')}`; }).filter(Boolean),
  srfBig.length?`상설레포 큰 이용일(4주): ${srfBig.map(r=>`${md_(r[0])} ${bKo(r[1])}`).join(', ')}`:null,
  diverge?`가격 괴리: BTC 이번 주 ${pc(btc7)} — 유동성 판단과 ${diverge==='down'?'반대(하락)':'반대(상승)'}`:null,
  upT.length?`상방 신호: ${upT.map(k=>TRIG[k].up[0]).join(' / ')}`:null,
  dnT.length?`하방 신호: ${dnT.map(k=>TRIG[k].down[0]).join(' / ')}`:null,
].filter(Boolean).join('\n'):'지표 부족으로 진단 생략';
/* ---------- Saturday: weekly liquidity article ---------- */
const article={ko:null,en:null};
if(topic==='weekly'){
  const titleKo=!outlook?'이번 주 비트코인 유동성 리포트':regime==='squeeze'?'돈의 양보다 가격이 문제다: 자금시장 경색 신호':regime==='broad'?'연준과 은행이 함께 돈을 만든다, 비트코인엔 순풍':regime==='private'?'연준이 아니라 은행이 돈을 만들고 있다':regime==='policy'?'연준은 풀지만 은행은 아직: 유동성의 반쪽 회복':regime==='contract'?'양쪽에서 줄어드는 돈, 비트코인엔 역풍':'엇갈리는 돈의 원천, 다음 몇 주가 국면을 정한다';
  const titleEn=!outlook?'Bitcoin liquidity weekly':regime==='squeeze'?'The price of money, not the quantity: funding-squeeze signals':regime==='broad'?'The Fed and the banks are both creating money':regime==='private'?'Banks, not the Fed, are creating the money':regime==='policy'?'The Fed is easing, the banks aren\'t yet':regime==='contract'?'Money is shrinking on both sides':'Mixed money creators: the next few weeks decide the regime';
  const nums=(i)=>{ const ko=i===0, B=ko?bKo:bEn, D=ko?dKo:dEn, P_=ko?pp:ppEn; return [
    nl&&[ko?'순유동성 (연준 자산 − TGA − 역레포)':'Net liquidity (Fed assets − TGA − RRP)',`${B(nl.nl)} (${ko?'4주':'4w'} ${nl4?D(nl.nl-nl4.nl):'n/a'})`],
    ...sig.map(s=>[ko?s.ko:s.en,`${ko?s.dKo:s.dEn} ${s.v>0?'➕':s.v<0?'➖':'⚪'}`]),
    rrp&&[ko?'완충 자금(역레포)':'RRP cushion',B(rrp[1])],
    price&&['BTC',`${usd(price)}${btcW1?` (${ko?'이번 주':'this week'} ${pc(btc7)})`:''}`]].filter(Boolean).map(([a,b])=>`- ${a}: ${b}`).join('\n'); };
  const why=(l,i)=>sig.filter(s=>s.layer===l).map(s=>{ const t=sent(s,i); return t?(MECH[s.key]?`${t} ${MECH[s.key][i]}`:t):null; }).filter(Boolean).join('\n\n');
  const chk=(i)=>[[checks[0],i?'Treasury cash falling':'정부 계좌(TGA)가 줄고 있나'],[checks[1],i?'Funding rates back below IORB':'단기금리가 기준선 아래로 내려왔나'],[checks[2],i?'Net liquidity up over 4 weeks':'순유동성이 4주 동안 늘었나']].map(([c,t])=>`- ${mark(c.ok)} ${t}`).join('\n');
  const ev=(macro.events||[]).filter(e=>e.date>today).slice(0,4);
  const watch=(i)=>[...dnT.map(k=>TRIG[k].down[i]),...upT.map(k=>TRIG[k].up[i]),...ev.map(e=>`${md_(e.date)} ${i?(e.en||e.ko):e.ko}`)].map(x=>`- ${x}`).join('\n');
  const build_=(i)=>{ const ko=i===0, d=diagnosis(i,{article:true});
    return [`# ${ko?titleKo:titleEn}`,'',`_${today} · ${ko?'비트코인 유동성 주간 리포트':'Bitcoin liquidity weekly'}_`,'',
      ko?'시장에 남는 돈의 크기가 곧 비트코인 가격이라고 봅니다. 그래서 매주 가격보다 먼저 돈을 봅니다. 다만 "돈"은 연준만 만드는 게 아닙니다. 연준과 재무부가 움직이는 본원통화, 은행이 대출로 만드는 신용, 그리고 그 돈이 지나가는 자금시장의 배관을 함께 봐야 실제로 시장에 남는 돈이 보입니다.':'My working thesis: Bitcoin\'s price tracks the amount of spare money in the system, so every week I check the money before the price. But money is not made by the Fed alone. You have to read base money (Fed and Treasury), credit created by bank lending, and the funding pipes it travels through to see what is actually left over.','',
      `## ${ko?'결론':'Bottom line'}`,'',d[0],'',
      ...['source','plumbing','flow'].flatMap(l=>{ const w=why(l,i); return w?[`## ${LAYER_H[l][i].replace('■ ','')}`,'',LAYER_SUM[l][i](LV[l]),'',w,...(l==='plumbing'&&rrpDry?['',`${MECH.rrp[i]} ${ko?'지금 잔고':'It now holds'} ${ko?bKo(rrp[1]):bEn(rrp[1])}.`]:[]),'']:[]; }),
      `## ${ko?'앞으로 4~8주: 시나리오':'The next 4–8 weeks: scenarios'}`,'',scen(i).join('\n\n'),'',
      `## ${ko?'다음 주 확인할 것':'What to check next week'}`,'',watch(i),'',
      `## ${ko?`기본 체크리스트: ${known}개 중 ${met}개 충족`:`Core checklist: ${met} of ${known} met`}`,'',chk(i),'',
      `## ${ko?'이번 주 숫자':'The numbers'}`,'',nums(i),'','---','',
      ko?`※ 개인 관점이며 투자 조언이 아닙니다. 데이터: FRED, 뉴욕 연준, CoinGecko${url?` · ${url}`:''}`:`Opinion, not financial advice. Data: FRED, NY Fed, CoinGecko${url?` · ${url}`:''}`].join('\n'); };
  article.ko={title:titleKo,text:build_(0)};
  article.en={title:titleEn,text:build_(1)};
  add('ko','main',`이번 주 비트코인 유동성 리포트\n\n${titleKo}\n\n국면: ${regKo}\n앞으로 4~8주: ${outlook?OUT_KO[outlook]:'n/a'} (신뢰도 ${conf[0]})\n\n누가 돈을 만들고, 돈의 가격은 어떻고, 그 돈이 어디로 흐르는지 아티클로 정리했습니다.${tailKo()}`);
  add('en','main',`Bitcoin liquidity weekly\n\n${titleEn}\n\nRegime: ${regEn}\nNext 4–8 weeks: ${outlook?OUT_EN[outlook]:'n/a'} (${conf[1]} confidence)\n\nWho is creating money, what it costs, and where it flows: full breakdown in the article.${tailEn()}`);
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
  ['은행 대출 TOTLL ($B)',loanLast,'https://fred.stlouisfed.org/series/TOTLL'],
  ['은행 예금 DPSACBW027SBOG ($B)',DEP.at(-1),'https://fred.stlouisfed.org/series/DPSACBW027SBOG'],
  ['EFFR (%)',EF.at(-1),'https://www.newyorkfed.org/markets/reference-rates/effr'],
  ['30년 모기지 MORTGAGE30US (%)',MTG.at(-1),'https://fred.stlouisfed.org/series/MORTGAGE30US'],
  ['10년물 DGS10 (%)',t10,'https://fred.stlouisfed.org/series/DGS10'],
  ['SLOOS 순강화 DRTSCILM (%)',sloos,'https://fred.stlouisfed.org/series/DRTSCILM'],
  ['연준 국채 매입 4주 합계 ($B, 재투자 포함)',buy4!=null?[ago(28)+'~'+today,+buy4.toFixed(2)]:null,'https://www.newyorkfed.org/markets/desk-operations/treasury-securities'],
  ['상설레포 4주 합계 ($B)',srf4!=null?[ago(28)+'~'+today,+srf4.toFixed(2)]:null,'https://www.newyorkfed.org/markets/desk-operations/repo'],
];
const md=[`# X drafts — ${today} · ${NAMES[topic]||topic}${alertCard?' · ⚡ 급변 알림':''}`,'',
 warnings.length?`> ⚠️ ${warnings.join('\n> ⚠️ ')}\n`:'',
 ...['ko','en'].flatMap(L=>[`## ${L==='ko'?'한국어':'English'}`,'',...P[L].flatMap(p=>[`### ${p.type} (${p.lengths.join(' / ')}${L==='ko'?' · X 가중 글자수':''})`,'',...(p.type==='view'&&p.parts?[p.text,'',`_X에 올릴 때는 ${p.parts.length}개 게시글 스레드로:_`,'',...p.parts.map(t=>t+'\n\n---')]:p.parts?p.parts.map(t=>t+'\n\n---'):[p.text]),'',cards.length?`Image: post-card-${L}.png`:'',''])]),
 '## 유동성 전망 (관점 초안의 근거)','',
 outlook?`**${outKo}**`:'지표가 3개 미만이라 전망을 만들지 않았습니다.','',
 '### 유동성 브리핑 (사용자 참고용, 게시글 아님)','', briefing,'',
 ...['source','plumbing','flow'].flatMap(l=>{ const xs=sig.filter(s=>s.layer===l); return xs.length?[`**${{source:'돈의 원천',plumbing:'자금시장 (돈의 가격)',flow:'전달 경로'}[l]}** — ${layerWord(LV[l])[0]}`,...xs.map(s=>`- ${s.v>0?'➕':s.v<0?'➖':'⚪'} ${s.ko}: ${s.dKo}`),'']:[]; }),
 rrpDry?'- ⚠️ 역레포 잔고가 $500억 미만: 완충 소진 상태':'', '',
 '_규칙 — 원천: TGA 4주 −$250억 초과 감소 ➕ / 증가 ➖ · 연준 자산 4주 ±$100억 · 은행 대출 13주 연율 >6% ➕ / <2% ➖ · M2 3개월 연율 >5% 또는 가속 ➕ / <2% 또는 감속 ➖. 자금시장: SOFR−IORB 5일 평균 ≤0bp ➕ / >5bp ➖ · EFFR−IORB 5일 평균 ≤−6bp ➕ / ≥−2bp ➖ · 상설레포 4주 합계 >$250억 ➖ · 지준금 4주 ±$250억. 전달: 모기지−10년물 스프레드 13주 ≤−15bp ➕ / ≥+15bp ➖ · SLOOS 순강화 <0 ➕ / >10% ➖ · 10년물 4주 ≤−15bp ➕ / ≥+15bp ➖. 순합/신호수 ≥0.2 확장, ≤−0.2 수축, 그 사이 혼조. 신뢰도: |순합/신호수| ≥0.45 높음, ≥0.25 보통. 국면: 자금시장 ≤−2 경색 주의; 아니면 (연준+TGA)와 (대출+M2)의 부호로 동반 확장·민간 주도·정책 주도·수축·전환._','',
 '## 데이터 확인 (게시 전 숫자 확인용)','', '| 지표 | 기준일 | 값 | 출처 |','|---|---|---|---|',
 ...facts.map(([n,r,u])=>`| ${n} | ${r?r[0]:'—'} | ${r?r[1]:'—'} | ${u} |`),
 nl?`| 순유동성 ($B) | ${nl.d} | ${nl.nl.toFixed(1)} | 계산: WALCL/1000 − WTREGEN/1000 − RRP |`:'',
 price?`| BTC ($) | ${today} | ${price} | CoinGecko |`:'', gold.price?`| 금 PAXG ($) | ${today} | ${gold.price} | CoinGecko |`:'',''].join('\n');
fs.writeFileSync(path.join(outDir,`post-${today}.md`),md);
if(article.ko) fs.writeFileSync(path.join(outDir,`article-${today}.md`),article.ko.text+'\n\n\n<!-- English -->\n\n'+article.en.text+'\n');
fs.writeFileSync(path.join(outDir,`post-${today}.json`),JSON.stringify({date:today,topic,topicName:NAMES[topic],alert:!!alertCard,warnings,posts:P,cards,briefing:{ko:briefing},metrics:{nl,nlPrev,nl4,sp,sp5avg,ef5avg,rrp,tga,loanAnn,depAnn,msD,t10D,sloos,buy4,srf4,regime,outlook,score,nSig,checks:{met,known}}},null,2));
console.log(JSON.stringify({ok:true,date:today,topic,alert:!!alertCard,files:[`post-${today}.md`,`post-${today}.json`,...(article.ko?[`article-${today}.md`]:[]),...cards],warnings,lengths:Object.fromEntries(['ko','en'].map(L=>[L,P[L].map(p=>p.lengths)]))}));

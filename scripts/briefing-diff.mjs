#!/usr/bin/env node
/**
 * How has the liquidity briefing changed? Re-runs rotate-posts.mjs on macro-series.json cut off at
 * earlier dates (by observation date) and compares today with yesterday, 1 week and 4 weeks ago.
 *
 *   node scripts/briefing-diff.mjs --series macro-series.json [--date YYYY-MM-DD] [--out out]
 *
 * Writes out/briefing-diff-<date>.json and prints {date, ko, changes, flips, near}.
 * `ko` is a ready-to-paste Korean block for the owner's briefing (not a post).
 * Note: the cut-off is by observation date, so a weekly figure published a day after its
 * observation date can show up a day earlier than it was actually known.
 */
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const arg = k => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : null; };
const src = JSON.parse(fs.readFileSync(arg('series') || 'macro-series.json', 'utf8'));
const today = arg('date') || new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
const outDir = path.resolve(arg('out') || 'out'); fs.mkdirSync(outDir, { recursive: true });
const shift = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') - n * 864e5).toISOString().slice(0, 10);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bdiff-'));

const NAMES = ['연준 자산', '재무부 계좌(TGA)', '은행 대출태도(SLOOS)', '은행 대출', 'M2', 'SOFR−IORB', 'EFFR−IORB', '상설레포 이용', '지급준비금', '모기지 스프레드', '10년물 금리'];
const EMO = { '➕': 1, '➖': -1, '⚪': 0 };
function snapshot(D) {
  const series = {}; for (const k in src.series || {}) series[k] = (src.series[k] || []).filter(r => r && r[0] <= D);
  const m = path.join(tmp, `m-${D}.json`), o = path.join(tmp, 'o'); fs.writeFileSync(m, JSON.stringify({ series }));
  execFileSync('node', [path.join(here, 'rotate-posts.mjs'), '--macro', m, '--out', o, '--date', D, '--topic', 'rest'], { stdio: 'pipe' });
  const j = JSON.parse(fs.readFileSync(path.join(o, `post-${D}.json`), 'utf8')), b = j.briefing?.ko || '';
  const sig = {};
  for (const line of b.split('\n')) for (const item of line.split(' · ')) {
    const t = item.replace(/^[^\[]*\[[^\]]*\]:\s*/, '');
    const e = [...t][0]; if (!(e in EMO)) continue;
    const rest = t.slice(e.length), n = NAMES.find(x => rest.startsWith(x)); if (n) sig[n] = { v: EMO[e], d: rest.slice(n.length).trim() };
  }
  const S = series, last = k => (S[k] || []).filter(r => r[1] != null && r[1] !== '').at(-1);
  const mtg = last('MORTGAGE30US'), t10 = mtg && (S.DGS10 || []).filter(r => r[0] <= mtg[0]).at(-1), res = last('WRESBAL');
  return { date: D, briefing: b, sig, m: j.metrics || {}, res: res ? (res[1] > 1e5 ? res[1] / 1000 : res[1]) : null, ms: mtg && t10 ? +(mtg[1] - t10[1]).toFixed(2) : null, t10: last('DGS10')?.[1] ?? null, rrp: last('RRPONTSYD')?.[1] ?? null };
}

const REG = { broad: '전면 확장', private: '민간 신용 주도', policy: '정책 주도', contract: '수축', squeeze: '자금시장 경색 주의', transition: '전환기' };
const OUT = { expand: '확장 우세', contract: '수축 우세', flat: '혼조' };
const regTxt = s => s.m.regime ? `${REG[s.m.regime] || s.m.regime} · ${OUT[s.m.outlook] || 'n/a'} (${s.m.score > 0 ? '+' : ''}${s.m.score}/${s.m.nSig})` : 'n/a';
const cmp = { now: snapshot(today), d1: snapshot(shift(today, 1)), w1: snapshot(shift(today, 7)), w4: snapshot(shift(today, 28)) };
const trend = []; for (let i = 7; i >= 0; i--) { const s = i === 0 ? cmp.now : i === 1 ? cmp.d1 : i === 7 ? cmp.w1 : snapshot(shift(today, i)); trend.push(s); }

const B = v => v == null ? 'n/a' : `$${Math.round(v * 10).toLocaleString('en-US')}억`;
const T = v => v == null ? 'n/a' : `$${(v / 1000).toFixed(2)}조`;
const bp = v => v == null ? 'n/a' : `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(v)}bp`;
const pc = v => v == null ? 'n/a' : `${v >= 0 ? '+' : '−'}${Math.abs(v * 100).toFixed(1)}%`;
const ROWS = [
  ['순유동성', s => s.m.nl?.nl, T, 'up'],
  ['TGA', s => s.m.nl?.tga, T, 'down'],
  ['지급준비금', s => s.res, T, 'up'],
  ['SOFR−IORB 5일평균', s => s.m.sp5avg, bp, 'down'],
  ['EFFR−IORB 5일평균', s => s.m.ef5avg, bp, 'down'],
  ['상설레포 4주 합계', s => s.m.srf4, B, 'down'],
  ['연준 국채 매입 4주', s => s.m.buy4, B, 'up'],
  ['역레포 잔고', s => s.rrp, B, 'up'],
  ['은행 대출 13주 연율', s => s.m.loanAnn, pc, 'up'],
  ['모기지−10년물 스프레드', s => s.ms, v => v == null ? 'n/a' : `${v.toFixed(2)}%p`, 'down'],
  ['10년물 금리', s => s.t10, v => v == null ? 'n/a' : `${(+v).toFixed(2)}%`, 'down'],
];
const changes = ROWS.map(([name, f, fmt, good]) => {
  const v = [cmp.now, cmp.d1, cmp.w1, cmp.w4].map(f);
  const dir = (a, b) => a == null || b == null || Math.abs(a - b) < 1e-9 ? 0 : a > b ? 1 : -1;
  const d1 = dir(v[0], v[1]), w1 = dir(v[0], v[2]), w4 = dir(v[0], v[3]);
  const better = x => x === 0 ? '=' : (x > 0) === (good === 'up') ? '▲유동성+' : '▼유동성−';
  return { name, now: fmt(v[0]), d1: fmt(v[1]), w1: fmt(v[2]), w4: fmt(v[3]), vs1d: better(d1), vs1w: better(w1), vs4w: better(w4), raw: v };
});
const flips = []; for (const [lab, s] of [['어제', cmp.d1], ['1주 전', cmp.w1]]) for (const n of NAMES) {
  const a = s.sig[n]?.v, b = cmp.now.sig[n]?.v; if (a != null && b != null && a !== b) flips.push(`${n}: ${lab} ${a > 0 ? '➕' : a < 0 ? '➖' : '⚪'} → 오늘 ${b > 0 ? '➕' : b < 0 ? '➖' : '⚪'}`);
}
// distance to the vote thresholds used in rotate-posts.mjs (closest flips)
const m = cmp.now.m, near = [];
if (m.sp5avg != null) near.push(m.sp5avg > 0 && m.sp5avg <= 5 ? `SOFR−IORB 5일평균 ${bp(m.sp5avg)}: +5bp 초과 시 ➖ / 0bp 이하 시 ➕` : null);
if (m.ef5avg != null) near.push(m.ef5avg > -6 && m.ef5avg < -2 ? `EFFR−IORB 5일평균 ${bp(m.ef5avg)}: −2bp 이상 시 ➖ / −6bp 이하 시 ➕` : null);
if (m.srf4 != null) near.push(m.srf4 > 25 ? `상설레포 4주 합계 ${B(m.srf4)}: $250억 이하로 줄면 ➖ 해제` : `상설레포 4주 합계 ${B(m.srf4)}: $250억 넘으면 ➖`);
if (m.msD != null) near.push(Math.abs(m.msD) < 15 ? `모기지 스프레드 13주 변화 ${bp(m.msD)}: ±15bp 넘으면 신호 전환` : `모기지 스프레드 13주 변화 ${bp(m.msD)}: 15bp 안으로 돌아오면 ⚪`);
if (m.t10D != null) near.push(Math.abs(m.t10D) < 15 ? `10년물 4주 변화 ${bp(m.t10D)}: ±15bp 넘으면 신호 전환` : `10년물 4주 변화 ${bp(m.t10D)}: 15bp 안으로 돌아오면 ⚪`);
if (m.loanAnn != null) near.push(m.loanAnn < 0.08 && m.loanAnn > 0.06 ? `은행 대출 연율 ${pc(m.loanAnn)}: 6% 아래로 내려가면 ➕→⚪` : null);

const weekdayKo = d => '일월화수목금토'[new Date(d + 'T12:00:00Z').getUTCDay()];
const ko = [
  `국면 추이: 4주 전 ${regTxt(cmp.w4)} → 1주 전 ${regTxt(cmp.w1)} → 어제 ${regTxt(cmp.d1)} → 오늘 ${regTxt(cmp.now)}`,
  `최근 8일 점수: ${trend.map(s => `${s.date.slice(5).replace('-', '/')}(${weekdayKo(s.date)}) ${s.m.score > 0 ? '+' : ''}${s.m.score ?? 'n/a'}`).join(' · ')}`,
  `SOFR−IORB 5일평균 8일 흐름: ${trend.map(s => bp(s.m.sp5avg)).join(' → ')}`,
  `상설레포 4주 합계 8일 흐름: ${trend.map(s => B(s.m.srf4)).join(' → ')}`,
  '',
  '지표 | 오늘 | 어제 | 1주 전 | 4주 전 | 1주 대비',
  ...changes.map(c => `${c.name} | ${c.now} | ${c.d1} | ${c.w1} | ${c.w4} | ${c.vs1w}`),
  '',
  flips.length ? `신호가 바뀐 지표: ${flips.join(' / ')}` : '신호가 바뀐 지표: 없음 (어제·1주 전과 같은 판정)',
  ...(near.filter(Boolean).length ? ['신호가 바뀔 수 있는 문턱:', ...near.filter(Boolean).map(x => `- ${x}`)] : []),
  '※ 과거 시점은 관측일 기준으로 다시 계산한 값이라, 주간 지표는 실제 발표일보다 하루 이르게 반영될 수 있음',
].join('\n');
const res = { date: today, ko, changes: changes.map(({ raw, ...c }) => c), flips, near: near.filter(Boolean), regimes: Object.fromEntries(Object.entries(cmp).map(([k, s]) => [k, { date: s.date, regime: s.m.regime, outlook: s.m.outlook, score: s.m.score, nSig: s.m.nSig }])), trend: trend.map(s => ({ date: s.date, score: s.m.score, sp5avg: s.m.sp5avg, srf4: s.m.srf4 })) };
fs.writeFileSync(path.join(outDir, `briefing-diff-${today}.json`), JSON.stringify(res, null, 2));
fs.rmSync(tmp, { recursive: true, force: true });
console.log(JSON.stringify({ date: today, ko, flips, near: res.near }));

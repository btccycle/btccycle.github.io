#!/usr/bin/env node
/**
 * Fetch the liquidity series used by rotate-posts.mjs from FRED and the NY Fed.
 *
 *   node scripts/fetch-macro.mjs --out macro-series.json [--date YYYY-MM-DD]
 *
 * Runs in GitHub Actions (.github/workflows/macro-data.yml), which publishes the result
 * to the `macro-data` branch, so the daily draft job never has to fetch these sites itself.
 *
 * Output: {fetchedAt, series:{...:[[date,value]...]}, errors:[...]}
 * FRED (values as published): WALCL/WTREGEN/WRESBAL $M; RRPONTSYD/M2SL $B; IORB %;
 *   TOTLL (bank loans & leases, all commercial banks, weekly) $B; DPSACBW027SBOG (bank deposits, weekly) $B;
 *   MORTGAGE30US (30y mortgage rate, weekly) %; DGS10 (10y Treasury, daily) %;
 *   DRTSCILM (SLOOS: net % of banks tightening C&I standards, quarterly) %.
 * NY Fed Markets API: SOFR, EFFR (%); NYF_TSY_BUY (outright Treasury purchases accepted, by operation date, $B —
 *   reserve-management purchases plus reinvestments); NYF_SRF (standing repo operations accepted, by date, $B).
 * Missing values ('.' or empty) are dropped; nothing is estimated.
 *
 *   --prev <file>  previous macro-series.json (from the macro-data branch). A series that fails to fetch keeps
 *                  its previous values unchanged and the error is noted "(직전 값 유지, 마지막 <date>)", so one
 *                  blocked run (FRED intermittently returns 403 to CI runners) doesn't wipe the published data.
 */
import fs from 'node:fs';
const arg = k => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : null; };
const prev = (() => { try { return JSON.parse(fs.readFileSync(arg('prev'), 'utf8')).series || {}; } catch (e) { return {}; } })();
const today = arg('date') || new Date().toISOString().slice(0, 10);
const back = days => new Date(Date.parse(today) - days * 864e5).toISOString().slice(0, 10);
const FRED = { WALCL: 120, WTREGEN: 120, WRESBAL: 120, RRPONTSYD: 75, IORB: 75, M2SL: 460,
  TOTLL: 200, DPSACBW027SBOG: 200, MORTGAGE30US: 200, DGS10: 120, DRTSCILM: 800 };
const series = {}, errors = [];

async function get(url, tries = 3, waitMs = 3000) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'btccycle-macro/1.0 (+https://btccycle.github.io/)' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.text();
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise(res => setTimeout(res, waitMs * i));
    }
  }
}

for (const [id, days] of Object.entries(FRED)) {
  const url = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}&cosd=${back(days)}`;
  try {
    const rows = (await get(url, 4, 5000)).trim().split(/\r?\n/).slice(1)
      .map(l => l.split(','))
      .filter(([d, v]) => /^\d{4}-\d{2}-\d{2}$/.test(d) && v !== undefined && v.trim() !== '' && v.trim() !== '.' && isFinite(+v))
      .map(([d, v]) => [d, +v]);
    if (!rows.length) throw new Error('no rows');
    series[id] = rows;
  } catch (e) { errors.push(`${id}: ${e.message}`); }
}

const NYF = 'https://markets.newyorkfed.org/api';
async function nyRate(id, path) {
  try {
    const j = JSON.parse(await get(`${NYF}/rates/${path}/last/40.json`));
    const rows = (j.refRates || [])
      .filter(r => r.effectiveDate && r.percentRate != null && isFinite(+r.percentRate))
      .map(r => [r.effectiveDate, +r.percentRate])
      .sort((a, b) => (a[0] < b[0] ? -1 : 1));
    if (!rows.length) throw new Error('no rows');
    series[id] = rows;
  } catch (e) { errors.push(`${id}: ${e.message}`); }
}
await nyRate('SOFR', 'secured/sofr');
await nyRate('EFFR', 'unsecured/effr');

// Sum accepted amounts by operation date (USD billions). Amount fields differ by endpoint, so take the first present.
const byDate = (ops, fields, keep) => {
  const m = {};
  for (const o of ops) {
    const d = o.operationDate; if (!d || (keep && !keep(o))) continue;
    const f = fields.find(k => o[k] != null && isFinite(+o[k])); if (!f) continue;
    m[d] = (m[d] || 0) + (+o[f]) / 1e9;
  }
  return Object.entries(m).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([d, v]) => [d, Math.round(v * 1000) / 1000]);
};
try {
  let j, last;
  for (const u of ['tsy/purchases/results/summary/last/60.json', 'tsy/all/results/summary/last/60.json', 'tsy/all/results/summary/lastTwoWeeks.json']) {
    try { j = JSON.parse(await get(`${NYF}/${u}`, 2)); break; } catch (e) { last = e; }
  }
  if (!j) throw last;
  const ops = j.treasury?.auctions || [];
  if (!ops.length) throw new Error('no operations');
  series.NYF_TSY_BUY = byDate(ops, ['totalParAmtAccepted', 'totalAmtAccepted', 'acceptedAmt'],
    o => !/cancel/i.test(o.auctionStatus || '') && !/sale/i.test(o.operationType || '') && o.operationDirection !== 'S');
} catch (e) { errors.push(`NYF_TSY_BUY: ${e.message}`); }
try {
  const j = JSON.parse(await get(`${NYF}/rp/repo/all/results/last/120.json`));
  const ops = j.repo?.operations || [];
  if (!ops.length) throw new Error('no operations');
  series.NYF_SRF = byDate(ops, ['totalAmtAccepted', 'acceptedAmt'], o => !/reverse/i.test(o.operationType || ''));
} catch (e) { errors.push(`NYF_SRF: ${e.message}`); }

// Carry forward the previous values of any series that failed this run.
for (let i = 0; i < errors.length; i++) {
  const id = errors[i].split(':')[0];
  if (!series[id] && prev[id]?.length) {
    series[id] = prev[id];
    errors[i] += ` (직전 값 유지, 마지막 ${prev[id].at(-1)[0]})`;
  }
}

const out = { fetchedAt: new Date().toISOString(), series, errors };
fs.writeFileSync(arg('out') || 'macro-series.json', JSON.stringify(out) + '\n');
console.log(JSON.stringify({ ok: errors.length === 0, counts: Object.fromEntries(Object.entries(series).map(([k, v]) => [k, v.length])), last: Object.fromEntries(Object.entries(series).map(([k, v]) => [k, v.at(-1)])), errors }));
if (Object.keys(series).length === 0) process.exit(1);

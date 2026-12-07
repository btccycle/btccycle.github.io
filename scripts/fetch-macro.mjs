#!/usr/bin/env node
/**
 * Fetch the liquidity series used by rotate-posts.mjs from FRED and the NY Fed.
 *
 *   node scripts/fetch-macro.mjs --out macro-series.json [--date YYYY-MM-DD]
 *
 * Runs in GitHub Actions (.github/workflows/macro-data.yml), which publishes the result
 * to the `macro-data` branch, so the daily draft job never has to fetch these sites itself.
 *
 * Output: {fetchedAt, series:{WALCL,WTREGEN,WRESBAL,RRPONTSYD,IORB,M2SL,SOFR:[[date,value]...]}, errors:[...]}
 * Values are copied as published (WALCL/WTREGEN/WRESBAL $M; RRPONTSYD/M2SL $B; SOFR/IORB %).
 * Missing values ('.' or empty) are dropped; nothing is estimated.
 */
import fs from 'node:fs';
const arg = k => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : null; };
const today = arg('date') || new Date().toISOString().slice(0, 10);
const back = days => new Date(Date.parse(today) - days * 864e5).toISOString().slice(0, 10);
const FRED = { WALCL: 75, WTREGEN: 75, WRESBAL: 75, RRPONTSYD: 75, IORB: 75, M2SL: 460 };
const series = {}, errors = [];

async function get(url, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'btccycle-macro/1.0 (+https://btccycle.github.io/)' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.text();
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise(res => setTimeout(res, 3000 * i));
    }
  }
}

for (const [id, days] of Object.entries(FRED)) {
  const url = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}&cosd=${back(days)}`;
  try {
    const rows = (await get(url)).trim().split(/\r?\n/).slice(1)
      .map(l => l.split(','))
      .filter(([d, v]) => /^\d{4}-\d{2}-\d{2}$/.test(d) && v !== undefined && v.trim() !== '' && v.trim() !== '.' && isFinite(+v))
      .map(([d, v]) => [d, +v]);
    if (!rows.length) throw new Error('no rows');
    series[id] = rows;
  } catch (e) { errors.push(`${id}: ${e.message}`); }
}

try {
  const j = JSON.parse(await get('https://markets.newyorkfed.org/api/rates/secured/sofr/last/40.json'));
  const rows = (j.refRates || [])
    .filter(r => r.effectiveDate && r.percentRate != null && isFinite(+r.percentRate))
    .map(r => [r.effectiveDate, +r.percentRate])
    .sort((a, b) => (a[0] < b[0] ? -1 : 1));
  if (!rows.length) throw new Error('no rows');
  series.SOFR = rows;
} catch (e) { errors.push(`SOFR: ${e.message}`); }

const out = { fetchedAt: new Date().toISOString(), series, errors };
fs.writeFileSync(arg('out') || 'macro-series.json', JSON.stringify(out) + '\n');
console.log(JSON.stringify({ ok: errors.length === 0, counts: Object.fromEntries(Object.entries(series).map(([k, v]) => [k, v.length])), last: Object.fromEntries(Object.entries(series).map(([k, v]) => [k, v.at(-1)])), errors }));
if (Object.keys(series).length === 0) process.exit(1);

#!/usr/bin/env node
/**
 * Build macro.json for rotate-posts.mjs from the published `macro-data` branch plus day-specific extras.
 *
 *   git fetch origin macro-data && git show origin/macro-data:macro-series.json > macro-series.json
 *   node scripts/build-macro.mjs --series macro-series.json [--extra extra.json] --out macro.json
 *
 * extra.json (optional): {"gold":{price,w1Start,ytdStart}, "btc":{ytdStart}, "events":[...]}
 * Prints {ok, fetchedAt, ageHours, counts, warnings}. A series file older than 48h is reported as stale.
 */
import fs from 'node:fs';
const arg = k => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : null; };
const readJ = p => { try { return p && fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null; } catch (e) { return null; } };
const src = readJ(arg('series')), extra = readJ(arg('extra')) || {};
const warnings = [];
if (!src) warnings.push('macro-series.json 없음 (macro-data 브랜치를 가져오지 못함)');
const ageHours = src?.fetchedAt ? Math.round((Date.now() - Date.parse(src.fetchedAt)) / 36e5) : null;
if (ageHours != null && ageHours > 48) warnings.push(`거시 데이터가 ${ageHours}시간 전 수집분 (GitHub Actions macro-data 워크플로 확인 필요)`);
for (const e of src?.errors || []) warnings.push('수집 오류 ' + e);
const macro = { series: src?.series || {} };
for (const k of ['gold', 'btc', 'events']) if (extra[k]) macro[k] = extra[k];
fs.writeFileSync(arg('out') || 'macro.json', JSON.stringify(macro) + '\n');
console.log(JSON.stringify({ ok: warnings.length === 0, fetchedAt: src?.fetchedAt || null, ageHours, counts: Object.fromEntries(Object.entries(macro.series).map(([k, v]) => [k, v.length])), warnings }));

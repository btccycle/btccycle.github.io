# BTC Cycle Tracker

Bitcoin halving-cycle analytics: overlays past cycles on the current one, measures price and time gaps, and projects the next top under three gap-adjusted scenarios. Korean (`#ko`) and English (`#en`) views.

- **Live data:** CoinGecko public API, called from the visitor's browser. Price every 15 minutes; daily UTC closes hourly. A new close re-runs the whole analysis.
- **Fallback:** a built-in CoinGecko snapshot (`CG_SNAPSHOT` in `index.html`) is used if the API is unreachable or rate-limited.
- **No build step:** a single static `index.html` (Chart.js from cdnjs, fonts from Google Fonts).

## Deploy (GitHub Pages)

1. Push this folder to a repository's `main` branch.
2. Repository **Settings → Pages → Build and deployment → Source: Deploy from a branch → `main` / `(root)`**.
3. The site is at `https://btccycle.github.io/`. Set that URL in the `og:url` meta tag and make the `og:image` / `twitter:image` URLs absolute so X shows the preview card.

## Daily X drafts

```bash
node scripts/update-snapshot.mjs --data data.json     # refresh the fallback snapshot
node scripts/draft-posts.mjs --data data.json --out out --site https://btccycle.github.io/ --og
```

`data.json` holds CoinGecko data:

```json
{ "price":  {"usd": 64964, "usd_24h_change": -0.97, "last_updated_at": 1794771080},
  "charts": [ {"startTs": 0, "endTs": 0, "prices": []}, "…days=90…", "…days=7…" ] }
```

`charts` are `get-coin-market-chart` outputs for `days` = 365, 90 and 7 (≤120 evenly spaced prices between `startTs` and `endTs`). `prices: [[ms, usd], …]` from `/coins/bitcoin/market_chart` also works.

Outputs: `drafts-YYYY-MM-DD.md` / `.json` (daily post, insight post and a 5-part thread, in Korean and English, with X-weighted lengths checked against 280) and `card-ko.png` / `card-en.png` (1200×675 post images). `--og` also rewrites `og-image.png`.

Requires Node 18+ and Playwright with Chrome or Chromium.

## Rotating X drafts (liquidity watch)

```bash
node scripts/add-closes.mjs --data data.json
node scripts/draft-posts.mjs --data data.json --out out --site https://btccycle.github.io/ --og
node scripts/rotate-posts.mjs --data data.json --macro macro.json --out out --site https://btccycle.github.io/
```

One topic per weekday (America/New_York): Mon BTC vs gold · Tue funding stress (SOFR−IORB, RRP) · Wed liquidity calendar · Thu cycle position · Fri net liquidity (Fed assets − TGA − RRP) · Sat weekly long-form X Article (`out/article-YYYY-MM-DD.md`) · Sun rest. A move of more than ±5% in 24h adds an alert post. Each posting day also gets a long-form "view" post (written for an X Premium account, no 280-character limit): a liquidity diagnosis tied to the thesis *BTC price = size of surplus liquidity*. It answers three questions — **who is creating money** (Fed assets and bill purchases, Treasury cash/TGA, bank loans and deposits, M2), **what money costs** (SOFR−IORB, EFFR−IORB, standing repo use, reserves, RRP) and **where it flows** (mortgage−10y spread, SLOOS lending standards, 10y yield) — then names a regime (broad expansion · private-credit-led · policy-led · contraction · funding squeeze · transition), gives a 4–8 week outlook with a confidence level, flags when BTC moves against the liquidity read, and lists the upside/downside triggers that would change the call. The same read is written to the drafts file and to `briefing.ko` in the JSON as a desk note for the account owner. Rules are in the script and in each drafts file.

Liquidity series are fetched by GitHub Actions (`.github/workflows/macro-data.yml` → `scripts/fetch-macro.mjs`, twice a day) and published to the `macro-data` branch as `macro-series.json`. Build `macro.json` from it with:

```bash
git fetch origin macro-data && git show origin/macro-data:macro-series.json > macro-series.json
node scripts/build-macro.mjs --series macro-series.json --extra extra.json --out macro.json
```

To see how the briefing has changed, `node scripts/briefing-diff.mjs --series macro-series.json --out out` re-runs the same read on the series cut off at earlier dates and compares today with yesterday, 1 week and 4 weeks ago (regime path, 8-day score trend, an indicator table, signals that flipped, and how close each signal is to its flip threshold). It writes `out/briefing-diff-YYYY-MM-DD.json`; the `ko` field is a ready-to-paste block for the owner's briefing.

`macro.json` (not committed) holds FRED / NY Fed series as published (`WALCL`, `WTREGEN`, `WRESBAL` in $M; `RRPONTSYD`, `M2SL`, `TOTLL`, `DPSACBW027SBOG` in $B; `SOFR`, `EFFR`, `IORB`, `MORTGAGE30US`, `DGS10`, `DRTSCILM` in %; NY Fed desk operations `NYF_TSY_BUY` (Treasury purchases incl. reinvestments) and `NYF_SRF` (standing repo) in $B by date), PAX Gold prices and optional `events`. Outputs: `out/post-YYYY-MM-DD.md` / `.json` (with a data-check table) and `out/post-card-ko.png` / `post-card-en.png`.

## Method

See **Methodology & formulas** at the bottom of the page. In short: daily closes are normalized as log multiples from a cycle anchor; similarity combines return correlation, level correlation, amplitude-scaled shape error and DTW; the forecast aligns the closest cycle by its time gap τ and scales its remaining path by a factor k (β, diminishing-returns trend, or the last cycle's multiple).

Historical-analog calculations, not investment advice. Price data by [CoinGecko](https://www.coingecko.com/en/api).

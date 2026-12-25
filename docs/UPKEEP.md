# Upkeep: what goes stale and who checks it

| Job | When | What does it | What you do |
|---|---|---|---|
| Health check: old data, dead source links, site down | Mondays | `.github/workflows/health.yml` running `tools/health.mjs` | Nothing unless it opens an issue |
| US car prices and exchange rates | 3rd of each month | A Claude scheduled task following "Monthly refresh" below | Review and merge the pull request |
| Tax and fee rules | 10th of March, June and September | A Claude scheduled task following "Tax watch" below | Review and merge the pull request |
| Full tax check | 10th of December | The same task, following "December full check" | Review and merge the pull request |
| Speed and accessibility | Every push and pull request | `test/browser/speed.py`, `test/browser/a11y.py` in CI | Fix what goes red |

`data/upkeep.json` records when US car prices and tax rules were last checked. Move a date only after doing that check:
the health check trusts it.

## Rules for both scheduled jobs
- Start from the latest `main`. Other work changes the same generated files, so rebuild after rebasing
  (`node src/build.js && node --test`); never merge generated files by hand.
- Every changed figure carries a source you opened or saw in a search result. No source, no change. Say in the pull
  request which figures rest on secondary sources, and what you did not check.
- Never add a `checked` date to a row: that means a person checked it.
- The pull request is for the maintainer to merge. Merging publishes the site.

## Monthly refresh
1. **US car prices.** Find maker price announcements since `usCarPrices` in `data/upkeep.json` (new model years, price
   changes, destination charges). Work through the makers in `data/cars_us.json`, preferring the maker's own release,
   then trade press or a dealer page. Edit only the rows that changed.
2. Record every changed row in `docs/PRICES.md` (before, now, source type, link) and update the date in the
   `car/US` basis line of `data/sources.json`. Leave `compiled.car` alone: it is the date of the full compile.
3. **Exchange rates.** `node tools/fx.mjs YYYY-MM-DD --set` with the last ECB working day. If the network policy blocks
   the script, read the same two sources with a web fetch tool (the addresses are at the top of `tools/fx.mjs`) and add
   the `fx.perEur` and `fx.rubPerUsd` entries and `fx.date` by hand. Do not move `fx.compiledAt`: it records the rates
   of the price compile.
4. If the landing page's receipt changed (the Toyota RAV4 in Texas), run
   `python3 brand/tools/shots.py phone-detail-sticker og`: two pictures show the same figures.
5. Set `usCarPrices`, build, test, open the pull request. If no price changed, the pull request still carries the new
   rates and date, and says that no price changed.

## Tax watch (March, June, September)
1. Look for changes since `taxRules` to: US state vehicle tax rates, trade-in credit rules, title and registration
   fees and doc-fee limits (`data/states_us.json`, `data/us_tax.json`, `data/us_doc.json`); local rate tables (`data/us_local.json`; CDTFA
   and New York Publication 718 change on quarter starts); and any change already announced for another country in
   `docs/tax-notes/`.
2. Change the data or the `bd<CC>()` function together with the country's note, set `taxRules` and `rulesAsOf` in
   `data/sources.json`, build, test, open the pull request.
3. Doc fee limits that follow inflation: Illinois, Louisiana, Michigan (every second year, next in 2027), Ohio and
   Pennsylvania change in January, Missouri on 1 February, Indiana and West Virginia on 1 July. Change `cap`, `soft` and
   the note in `data/us_doc.json` together with the figure and the note in `data/states_us.json`.

## December full check
Everything above, plus every country in `docs/tax-notes/` for rules that take effect on 1 January, the fee rows in
`data/vfees.json` for motorcycles, boats and aircraft, India's state tables (`data/states_in.json`), and the typical US
dealer fees, all from one report (`typical` in `data/us_doc.json`).

## When the health check opens an issue
The issue lists what is old, which links are dead and which pages of the site fail. It updates itself each week and
closes itself when everything passes. A link is reported only when it returns 404 or 410 or its host no longer exists;
sites that block scripts are counted but not reported. The age limits are in `LIMITS` in `tools/health.mjs`.
Car prices outside the US and motorcycle, boat and aircraft prices have no scheduled refresh: they are reported once
they are 180 days old (from April 2027).

GitHub pauses scheduled workflows in a public repository after 60 days without a commit. The monthly pull request,
once merged, prevents that.

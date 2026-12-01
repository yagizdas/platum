# Maintainer guide

[Back to the project overview](../README.md).

Operational notes for maintaining Plato, including historical scoring experiments. For the current recommendation policy, consult `recommendations.py` and `config.yaml`.

A static lunch picker for TUM students at **Mensa Arcisstraße and Mensa Garching**. Switch locations using the top-right campus selector. Choose Bulk, Cut or Budget, with Vegan, Vegetarian, No pork and No beef in the Diet tile. Each variant offers up to five lunches with different mains. Python computes portions, student prices, nutrition estimates and ranking; models propose plausible trays and describe the final choices.

The landing page is `index.html`; the picker is `menu.html`. Both use the typography, colours, illustrations and reduced-motion behavior documented in `DESIGN.md`. The site supports a GitHub Pages repository subpath, keeps API credentials out of the browser and uses a service worker for cached site files.

## Run locally

Python 3.12+, Node 22+ for the JavaScript tests. Set `GEMINI_API_KEY` in the environment or a git-ignored `.env`.

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements-dev.txt
python scrape.py --week
python tag.py --week
python pick.py --week
python -m http.server 8000 --bind 127.0.0.1
```

Open <http://127.0.0.1:8000>. `--date YYYY-MM-DD` fixes the reference date. `--no-llm` uses cached proposals or deterministic fallback trays and English item names. `pair.py --week` remains available for legacy pairing knowledge; it does not decide the new plate ranking.

## Staging

Push changes to the `staging` branch, then check them at <https://yagizdas.github.io/platum/staging/>. When the staged site is ready to ship, merge `staging` into `main`; the deployment workflow publishes both sites together with the same cached daily menu data. Pushes to either branch run `publish.yml`, which makes no Gemini calls and preserves the saved batch’s exact dates. The picker uses the Classic design; there is no experimental design switch.

The private preference labeler is at <https://yagizdas.github.io/platum/staging/label/>. Select a ranking goal to keep its judgment count, undo, and JSON export separate. Existing browser judgments are preserved and filtered by their recorded goal. **Reset this goal** asks for confirmation and deletes only that goal's browser judgments; export first to keep a copy. Cards show calories from protein as `protein (g) × 4 ÷ kcal × 100`, rounded to a whole percentage.

To fit exported cut judgments without overwriting the bulk model:

```sh
python train_pairwise_score.py --goal cut --input /path/to/platum-cut-judgments.json --output data/models/cut-score.json
```

Cut scoring uses `data/models/cut-score.json`, trained from the private 2026-11-12 export. Its 124 decisive choices train the same Bradley–Terry model as Bulk; 46 “both bad” judgments are retained locally but excluded from pairwise fitting. Raw Cut judgments are not committed or published. Leave-one-menu-date-out agreement is 123/124 (99.2%), versus 119/124 (96.0%) for the previous Cut score. This measures agreement with these labels, not nutrition quality or independent-user performance. Both `cut_all` and `cut_vegan` use this model for portions and ordering.

Budget scoring uses `data/models/budget-score.json`, trained from 152 decisive choices in the private 2026-11-12 Budget export. The 14 “both bad” entries are excluded from pairwise fitting. Leave-one-menu-date-out agreement is 117/152 (77.0%), compared with 119/152 (78.3%) for the previous formula on these choices. Both `budget_all` and `budget_vegan` use the fitted weights. The raw export stays outside the repository.

## Pipeline and history

The official menu supplies dishes and dietary markers. eat-api supplies prices only for a conservative normalized-name match. Source failures are labeled; two failed sources never manufacture a closed day. Configured rice and potato salad are appended only to real open menus. Unknown dietary status is never vegan.

`tag.py` repairs **fresh** model responses before validation: an explicit positive piece count such as “(1 Stück)”, “(2 Stück)” or “(6 Stück)” forces fixed-serving service with the portion-range midpoint, and finite out-of-range weights are clamped. `is_per_piece` means one fixed serving; `piece_weight_g` describes the entire named serving, including all pieces and named accompaniments. The optimizer keeps it at one serving and applies its base surcharge once. Existing cache entries are validated rather than automatically repaired, re-tagged or migrated. The lamb-steak (2 Stück) and Cevapcici (5 Stück) entries were explicitly corrected to fixed servings using their existing portion-range midpoints, preserving their nutrition estimates per 100g. Every new success is saved immediately. A bad dish is skipped after its retries, and later dishes and dates continue. `data/tag_failures.json` records skipped names and errors. The command succeeds if any new dish was tagged or all dishes were cached; an entirely unsuccessful tagging run still reports failure.

`pick.py --week` omits missing tags with a warning and isolates errors by date. `scrape.py` preserves existing past-date menus if a source now calls them closed or empty, using the current Berlin date. The week index, dated plates and `today.json` are written under `data/`.

On load, `menu-days.js` opens today's open menu before **14:30 Europe/Berlin**, otherwise the next open date. A valid week's older `generated_on` does not expire its individual dates. Past dates require explicit selection or `?date=YYYY-MM-DD`; fallback data cannot silently show an old meal.

## Proposals and scoring

For every open day there are **six separate proposal calls**: `bulk_all`, `cut_all`, `budget_all`, `bulk_vegan`, `cut_vegan`, `budget_vegan`. Goal instructions live in `config.yaml` under `proposals.instructions`. Vegan calls receive only confirmed vegan dishes and vegan standing sides. Inputs contain stable dish IDs, English names, roles, stations, standing-side status, existing calorie and protein/carbohydrate/fat estimates per 100g, estimated serving ranges and piece weights. Prices are not included. Each call requests up to 15 distinct unranked combinations of one to three IDs in one structured response. Limited menus may produce fewer combinations. Code chooses portions and computes totals and ranking.

Each variant is cached at `data/proposals/YYYY-MM-DD/<variant>.json`. An existing file prevents another call, including after failure or when no key is available. Failed calls cache the fallback: every main alone and every main with each eligible standing side. Unknown IDs, repeated dishes, multiple soups, dessert-only trays and non-vegan items in vegan variants are discarded. Keep these caches committed.

Arcisstraße has no counter assignments, pickup labels, or same-counter restrictions: published menu categories do not establish where dishes are served. Garching retains its official station categories as information; combinations are not restricted to a shared counter.

New attempts record their prompt, supplied dishes, schema, visible provider response, parsed response, and each validation decision under `data/proposals/YYYY-MM-DD/audits/<variant>/`. Duplicate combinations are reported explicitly. Caches reference their audit file. To inspect a fresh response, run `python proposals.py --date YYYY-MM-DD --variant budget_vegan --refresh`. A failed refresh retains the previous usable cache and records the failed attempt. Audit records contain no API credentials and are persisted with proposal caches by the daily job.

For each combination, code tries one to three scoops per scoop-served item. Configured role/station scoop caps still apply; pieces retain their cached weight and one-piece count. There is **no whole-plate weight cap**. Both regular and vegan Bulk recommendations are capped at **1,500 kcal**, configured under `plate_maximums.bulk`, before ranking. Cut and Budget plates must provide at least **300 kcal and 20 g protein**, configured under `plate_minimums.<goal>`, before the learned model ranks their portions. This applies to both regular and vegan variants. If none qualify, no plate is recommended for that variant. Bulk has no energy or protein floor. Price affects ranking through the configured score terms, not a maximum-price filter.

With `e` = euros, `k` = kcal, `p` = protein grams and `h(x;u,d) = u*x` for nonnegative `x`, otherwise `d*x`:

```text
Bulk   = 1.798757172924*k/100 + 1.770768547829*p/10 + .248880747798*e
Cut    = -2.022930718854*k/100 + 3.298844124996*p/10 + .012871976974*e
Budget = .353295614669*k/100 + .730392949246*p/10 - 1.270457995687*e
```

All three goals load learned feature weights from the model paths under `scoring.<goal>` in `config.yaml`. The learned scores have no extra price penalty or calorie target; Cut and Budget minimum meal requirements filter out small portions before scoring. Cut's slight positive price coefficient reflects these judgments rather than a preference rule we added. The [November bulk calibration](bulk-calibration-2026-11-09.md) records the earlier hand-written comparison and its limits. Sort by score rounded to four decimals descending, price ascending, then sorted dish IDs. Keep the best portioning and up to five plates, with no repeated main in a variant. Fewer distinct mains means fewer alternatives. Score terms and total are saved under each plate's `score` and never displayed.

`judge.py` now writes only a short English title and reason for **every final plate**. `data/title_cache.json` caches this optional daily call; IDs apply copy to the existing order. Missing, invalid or failed copy cannot change plates, portions, totals or ranking. Fallback titles use short English item names. The old pairing and judge caches are retained; pairing values no longer constrain plate selection.

## Impossible-plate reports

Reporting is enabled through the production Worker at `https://mensa-plate-reports.mensa-plate-reports.workers.dev`. `report-config.js` contains the single `MENSA_REPORT_ENDPOINT` setting; an empty string hides the button and makes no backend requests. A configured endpoint enables **“Can't get this plate?”** below the plate. The sheet lists short English dish names and “Something else”, traps keyboard focus, closes on Escape, adapts to dark mode and has targets at least 44px tall. After a successful report, this device skips that plate, including after reload. The confirmation is announced and the next available plate appears.

`worker/` contains a Cloudflare Worker with D1 storage. No cookies, accounts, IP addresses or contact data are stored. The browser keeps a random UUID in `localStorage`, with an in-memory fallback when storage is blocked.

- `POST /report`: `{date, variant, plate_dish_ids, tapped_dish_id, device_id, campus?}`; campus is `arcisstr` by default or `garching`; the tapped value is an item ID or `"other"`.
- `GET /broken?date=YYYY-MM-DD&campus=garching` (omitted campus defaults to Arcisstraße): `{date, broken: [plate_key, ...]}`.
- Keys are sorted dish IDs joined with `|`. Portions and variant do not change a physical tray's key; raw reports retain their variant.
- Maximum three accepted reports per device per **submission day in Berlin**, across menu dates. A single conditional SQL insert enforces this under concurrent requests.
- `BROKEN_THRESHOLD` in `worker/wrangler.toml` defaults to two distinct devices. Repeated reports by one device cannot increase its vote.
- Every accepted raw report retains menu date, variant, dish IDs, tapped dish, random device ID and submission time from day one.

The client fetches broken keys for the selected date and skips them. If all alternatives are broken, it uses the existing “No plate fits this goal today” state. An unreachable Worker never blocks lunch selection; unsuccessful submissions remain retryable.

### Deploy or test the Worker

```sh
cd worker
npm ci
npm run migrate:local
npm run dev
```

For a local browser test, temporarily set `MENSA_REPORT_ENDPOINT` to `http://127.0.0.1:8787` and serve the static site on port 8000. The Worker defaults to local storage; no Cloudflare account is required for this test.

For production:

```sh
npx wrangler login
npx wrangler d1 create mensa-plate-reports
# Replace database_id in wrangler.toml with the returned ID.
npx wrangler d1 migrations apply DB --remote
npx wrangler deploy
```

The production account and database IDs are retained in `worker/wrangler.toml`; a new deployment to another account must use its own IDs. Set `MENSA_REPORT_ENDPOINT` to the returned HTTPS Worker URL, include the site's origin in `ALLOWED_ORIGINS`, and republish the static site. Workers and D1 offer free allowances; this setup does not require enabling a paid subscription. If the localhost login callback is unavailable, use `npx wrangler login --device` to authorize through the browser with a device code. See [Cloudflare's D1 local-development guide](https://developers.cloudflare.com/d1/best-practices/local-development/) and [D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/).

## Website analytics

There is **no analytics consent banner or browser beacon**. `assets/privacy.js` only supports privacy preferences and the settings controls. Cloudflare Web Analytics has been removed. The existing `GET /broken` availability request supplies the server-side measurement; no extra analytics request or persistent analytics ID is introduced.

### Private dashboard

Open `https://mensa-plate-reports.mensa-plate-reports.workers.dev/admin` and enter the dashboard access key. The deployed key is a Worker secret named `ANALYTICS_ADMIN_TOKEN`; it is never committed, embedded in public code or accepted in URL parameters. A checkout-local `.analytics-admin-key` file holds the owner's key and is git-ignored. Rotate with `npx wrangler secret put ANALYTICS_ADMIN_TOKEN`. The dashboard stores the key in page memory only; reloading locks it. The metrics endpoint returns aggregates only and has no cross-origin access.

The dashboard shows today's **estimated menu visitors**, visits, same-day repeat visitors, charts of daily visitors, visitors by hour for a selected day and an average day by hour, a daily table and campus availability requests. Hourly visitors in a day add up to more than that day's visitors, because one person active in three hours appears in each. New sites start with honest zero/empty states, not inferred users. Counts begin after deployment. Visitor days and availability-request totals both use Berlin calendar days. Do not add daily visitor counts together and call the result unique people over a month.

### Daily visitor estimation

Only successful production picker availability requests from `https://eatplato.de` and `https://www.eatplato.de` are eligible. The Worker excludes explicit opt-outs (`metrics=off`), GPC, DNT, known bots and other origins. GitHub staging requests are not counted as visitors. Aggregate availability request counts still include other service clients and opted-out requests.

The Worker derives a daily pseudonym from the trusted Cloudflare connecting address (canonicalized) and the full automatically supplied User-Agent, the same inputs Plausible-style cookieless analytics use. Coarsening was dropped because campus Wi-Fi and mobile carrier NAT merged large numbers of students into a handful of groups. No IPs, user agents, URLs, referrers, nutrition settings or report IDs are persisted in analytics. A random key is stored only for the Berlin day and used for a site-scoped HMAC. There is **no permanent master key** from which previous daily keys can be regenerated.

`visitor_groups` holds only the current Berlin day's pseudonyms, counts and latest request minute. `visitor_keys` holds current-day random keys. A 30-minute inactivity gap starts another visit. SQLite triggers update `visitor_daily` and `visitor_hourly` (keyed by Unix epoch hour; visitors = distinct pseudonyms active in that hour) atomically, including under concurrent requests. Repeat visitors means groups with at least two visits on the same day, not multiple page requests. Daily keys and pseudonyms reset at midnight Berlin time; application rows are purged on the next measured request or the hourly scheduled cleanup. Only `visitor_daily` and `visitor_hourly` totals remain for 90 calendar days. Provider backups and logs are separate and are not claimed to be instantly erased.

These are **IP + browser estimates**. People behind one NAT with byte-identical User-Agents (e.g. same iPhone model and iOS version) can merge; changed networks or browsers can split one person. Bots can evade classification. Landing-only visits, offline visits, blocked service requests, opted-out clients and clients without a trusted connecting IP are missed. The design cannot recognize new/returning people across days and cannot produce exact unique people over a multi-day period. Never join reporting UUIDs into analytics.

### Purpose and legal assessment

Purpose: understand daily reach and repeat use of this free lunch-planning service. Request counts alone cannot distinguish 100 checks by one visitor from use by many visitors. No advertising, account linkage, cross-site profiles, resale, individual recommendations or sensitive-data processing is part of these analytics. The intended GDPR basis is Article 6(1)(f), with a narrow interest in understanding service demand. The balancing safeguards are no storage of IPs or user agents, no new device access or measurement calls, random daily keys, short-lived pseudonyms, private aggregates, 90-day aggregate retention and an accessible objection mechanism. Existing saved analytics declines remain opt-outs; no new consent prompt is shown. Pseudonyms are treated as personal data while linkable, not magically anonymous because they are hashed.

This implements a limited first-party log-analysis approach, not a legal certification. Vendor consent-free claims cannot substitute for an assessment of this configuration. The [German supervisory FAQ §3](https://www.baden-wuerttemberg.datenschutz.de/faq-zu-cookies-und-tracking-2/) (March 2022) discusses measurement from ordinary service requests and balancing legitimate interests. The [DSK November 2024 guidance](https://www.datenschutzkonferenz-online.de/media/oh/OH_Digitale_Dienste.pdf) requires separate TDDDG/GDPR assessment. The [EDPB adopted guidelines §3.3](https://www.edpb.europa.eu/system/files/documents/2024-10/edpb_guidelines_202302_technical_scope_art_53_eprivacydirective_v2_en_0.pdf) caution that IP-based tracking can fall under ePrivacy; a daily hash alone is not an exemption. This design avoids an additional analytics collection mechanism, derives only within-day pseudonyms from the existing delivery request and stores neither IPs nor user agents and provides an opt-out. Hosting contracts, transfers, infrastructure logs and operator transparency obligations remain applicable.

[etracker documents its within-day limitation](https://www.etracker.com/en/cookieless-tracking/); [Plausible describes rotating daily identifiers](https://plausible.io/data-policy). Their claims are implementation examples, not supervisory approval of this custom Worker. Do not expand this into persistent IP/browser recognition without reassessing the legal basis.

### Deploy and inspect

```sh
cd worker
npm test
npx wrangler d1 migrations apply DB --remote
npx wrangler secret put ANALYTICS_ADMIN_TOKEN
npx wrangler deploy
npx wrangler d1 execute DB --remote --command "SELECT * FROM visitor_daily ORDER BY day DESC"
```

Deploy migrations before the Worker, and deploy the updated notice/client before activating visitor estimation. Measurement errors never block availability requests. Disable daily estimates by removing the `recordVisitor` call; basic request totals continue. The separately prepared `worker/wrangler.edge.toml` page counter is **not deployed**: full website edge counts require a Cloudflare DNS zone/proxy in front of GitHub Pages. No DNS migration is part of this change.

## GitHub Pages and tests

Set repository secret `GEMINI_API_KEY` and select **GitHub Actions** in Settings → Pages.

- `daily.yml` is now the **Weekend menu batch and publish** workflow. It runs at 07:30 UTC on Saturday and Sunday (08:30 Berlin in winter, 09:30 in summer), or manually. It never runs on pushes.
- Saturday prepares only the coming Monday–Friday, using `weekly_batch.py`. A completion record under `data/batches/YYYY-MM-DD.json` makes Sunday skip all source fetches and model calls after a successful Saturday. An incomplete Saturday run preserves successful dish/proposal caches; Sunday retries unfinished work, including failed proposal caches. Missing future source dates or an entirely unpublished week cannot replace the current public batch with false closed days. Explicitly published closed days remain valid.
- A complete batch publishes a five-date week index. The browser derives its date buttons from that index, so the row rolls to the new week automatically, including month/year boundaries. No dates are hard-coded into the UI. The optional `weekly_batch.py --date YYYY-MM-DD` takes a Monday for a manual recovery batch.
- `publish.yml` runs on pushes to `main` or `staging`, or manually. It publishes both sites from saved data without scraping, tagging or Gemini access. `rescore_cached.py` recalculates staging recommendations for exactly the saved index’s dates with `no_llm=True`, so a frontend push cannot expand the batch into another week.
- The menu workflow refreshes each campus independently on weekends with a shared exact-name nutrition cache, and refreshes the current Garching week at 06:30 UTC on weekdays. Changed menu signatures refresh only affected proposal days; unnamed soups are excluded until a recipe is published. Garching menus, proposals and public days are isolated under `data/campuses/garching/`; see [the Garching integration notes](garching-integration.md) for verified source differences and operational commands. Both workflows share the Pages deployment lock. Model/source failures are visible in the batch record and workflow result; the previous public batch remains available until a complete replacement is ready. Raw reports, credentials, batch records and private model caches are not packaged into the static site.

Scheduled workflows use the default branch; the weekend workflow and batch helpers must be present there for the schedule to take effect.

```sh
python -m pytest -q
node --test tests/*.cjs
cd worker && npm ci && npm test
```

Tests mock model calls. Coverage includes parsing and source authority, immutable existing tags, repair and retry behavior, ten-day failure isolation, exact golden winners for all six variants, hand-computed equations, byte-identical reruns, six independent proposal caches, Berlin default dates, report fail-open behavior, and an actual `wrangler dev`/D1 integration test with concurrent rate limits and distinct-device votes. The existing fixture estimates remain test data, separate from production caches.

## Custom domain

Production uses GitHub Pages from `main`. The intended primary domain is `eatplato.de`;
DNS at Namecheap uses four apex A records (185.199.108.153, 185.199.109.153,
185.199.110.153, 185.199.111.153) and `www` CNAME `yagizdas.github.io`.
The custom domain is managed in GitHub Pages settings because this repository deploys
with Actions. The root serves production and `/staging/` serves staging.
Plate reporting permits both domain origins as well as the existing GitHub origin.

# Plato

**Find a lunch that fits your goals at TUM’s Mensa.**

Plato turns the menus at **Mensa Arcisstraße** and **Mensa Garching** into lunch suggestions with estimated portions, student prices and nutrition. Pick a goal, adjust your dietary preferences and compare a few options before heading to the cafeteria.

[Try Plato](https://eatplato.de) · [Open the meal picker](https://eatplato.de/menu) · [Report an issue](https://github.com/yagizdas/platum/issues)

## What you can do

- Choose **Bulk**, **Cut** or **Budget** to explore lunches suited to your priorities.
- Filter for vegan, vegetarian, no pork or no beef options.
- Switch between campuses and available menu dates.
- See suggested portions, estimated calories and macros, and a student-price estimate.
- Adjust nutrition targets and compare alternative plates.
- Report a plate you cannot get so the app can avoid unavailable combinations.

No account is needed. Your dietary selections and nutrition targets stay in your browser.

Plato is an independent student project, not an official TUM or Studierendenwerk service. Nutrition and portions are estimates, some prepared with AI; availability and actual prices can differ. Dietary filters are not an allergy-safety guarantee. Check the [official cafeteria menus](https://www.studierendenwerk-muenchen-oberbayern.de/gastronomie/speiseplan/) and ask cafeteria staff about allergens.

## How it works

The website is a static HTML, CSS and JavaScript app backed by precomputed JSON files. Python prepares the menu data and recommendations; the browser handles campus selection, filters and meal display.

1. **Collect menus.** Read official dishes and dietary markers from Studierendenwerk München Oberbayern, with matched price information from [TUM-Dev/eat-api](https://github.com/TUM-Dev/eat-api).
2. **Prepare estimates.** Cache model-assisted dish translations and nutrition/portion estimates. Some pipeline stages also use model-generated tray proposals and descriptions.
3. **Build lunch options.** Code validates combinations, computes portions and prices, and applies the configured ranking and diversity selection.
4. **Publish static data.** The site loads the prepared recommendations. A separate Cloudflare Worker handles availability reports and limited daily visitor estimates.

The live recommendation policy is defined in [recommendations.py](recommendations.py) and [config.yaml](config.yaml). Model output does not replace the portion, validation or price calculations.

## Run the website locally

You can preview the committed site and cached menus without an AI API key or Cloudflare account. Use Node.js 22+ and npm:

```sh
git clone https://github.com/yagizdas/platum.git
cd platum
npx serve . --listen tcp://127.0.0.1:8000
```

Open <http://127.0.0.1:8000>. The static server supports the site’s clean `/menu` URL. Cached menus keep their actual dates; an expired cache may show that no current menu is available.

Before testing reports or making a deployment of your own, set `MENSA_REPORT_ENDPOINT` in [report-config.js](report-config.js) to an empty string or to your own Worker. An empty string disables reporting and its backend requests. The checked-in value points to Plato’s production service.

The included font and image assets have separate usage terms; see [Licensing](#licensing) before redistributing or deploying a fork.

## Work on the data pipeline

Use Python 3.12+ for menu processing and Python tests:

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements-dev.txt
```

To prepare fresh menus and estimates, set `GEMINI_API_KEY` in your environment or a local `.env`, then run:

```sh
python scrape.py --week
python tag.py --week
python pick.py --week
```

These commands can access menu sources and make billable model requests. Existing caches are reused. For a cached, deterministic picker run, use `python pick.py --week --no-llm`; missing cached estimates still limit the available recommendations. Multi-campus weekly batches, the public rescore step and deployment details are described in the [maintainer guide](docs/maintainer-guide.md).

Never put API keys, dashboard keys or private exports in browser code or commits. The frontend needs no AI credentials.

## Test changes

From the repository root, with the Python development dependencies installed:

```sh
python -m pytest -q
node --test tests/*.cjs
```

For the optional Worker, use Node.js 22+ and run:

```sh
cd worker
npm ci
npm test
```

Worker tests use local Cloudflare emulation and a temporary database; they do not require a Cloudflare login. See the [maintainer guide](docs/maintainer-guide.md#deploy-or-test-the-worker) to run your own local backend.

## Find your way around

| Path | What it contains |
| --- | --- |
| `index.html`, `landing.*` | Landing page |
| `menu.html`, `menu.css`, `assets/` | Meal picker, targets, preferences and privacy controls |
| `scrape.py`, `tag.py`, `pick.py` | Menu collection, dish estimates and plate generation |
| `recommendations.py`, `config.yaml` | Public recommendation policy and configuration |
| `data/` | Cached source data, estimates, model parameters and published JSON |
| `worker/` | Cloudflare Worker, D1 migrations, reports and private analytics |
| `tests/` | Python and browser-code tests |
| `docs/` | Maintenance notes, source audits and ranking experiments |

## Contribute

Bug reports and focused pull requests are welcome. For a menu or recommendation issue, include the campus, menu date, goal, dietary filters and what you expected to see. Please leave out private nutrition settings, report identifiers and access keys.

For code changes, explain the user-visible behavior and run the relevant tests. Keep source-data attribution and third-party notices intact. Discuss a new campus or a substantial ranking change in an issue before building it, since those changes need source verification and suitable test data.

Original software contributions are made under the project’s AGPL-3.0-only license unless a different arrangement is explicitly agreed.

## Privacy

The picker stores preferences locally. Availability reports use a random identifier created when you submit a report. The availability service also estimates daily menu use from short-lived daily pseudonyms (a keyed hash of IP address and browser header that is never stored and resets each day), with an opt-out and no analytics cookie or consent banner. These are estimates, not identified people or cross-day returning-user counts.

Read the [privacy notice](https://eatplato.de/assets/legal/) for the data processed, retention and available controls. Technical operation is documented in the [maintainer guide](docs/maintainer-guide.md#website-analytics).

## Licensing

The original software is licensed under the **GNU Affero General Public License, version 3 only** (`AGPL-3.0-only`). See [LICENSE](LICENSE) for the full terms and [NOTICE](NOTICE) for scope and third-party exclusions.

You may use, modify and redistribute the licensed software, including commercially, under those terms. If you modify it and let users interact with that version over a network, AGPL requires an offer of its corresponding source to those users. Keep the required notices and source availability when distributing or hosting a modified version. The software comes without warranty.

**The software license does not grant rights to the Plato branding, illustration/image assets, bundled fonts or third-party menu data.** Switzer has its own [font license](assets/fonts/Switzer-LICENSE.txt), which restricts redistribution; obtain it directly from Fontshare under the applicable terms. Use your own branding and assets for an independent fork unless you have separate permission. Dependencies retain their own licenses.

# Late current-week refresh overwrites next week's index

**Goal:** Stop a late `--current-week --refresh` run from rolling `week.json` back to the finished week, so the site never shows empty menus after the Friday batch.

**What happened:** Fri Dec 11 19:56 UTC the weekly batch built Dec 14-18 and set `data/week.json` + `data/campuses/garching/week.json` to that week (commit 0ee8a02). At 23:51 UTC (already Saturday in Berlin) a delayed weekday refresh ran `weekly_batch.py --campus all --current-week --refresh`, computed Monday = Dec 7 and rewrote `week.json`, `today.json`, `menu.json` back to Dec 7-11 (commit 48799a8). The site now shows no menus.

**Done when:**
- A refresh never writes `week.json` / `today.json` / `menu.json` when the existing `week.json` already has a later `week_start`.
- The weekday refresh step in `.github/workflows/daily.yml` skips when it is Saturday or Sunday in Europe/Berlin.
- A test covers "late current-week refresh after the Friday batch keeps next week's index".
- On staging, both `week.json` files (and matching `today.json` / `menu.json`) point at the Dec 14-18 week again (restore from 0ee8a02 or rebuild from the existing day files).

**Notes:** Delete this TASK.md in your final commit.

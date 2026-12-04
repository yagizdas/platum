# Weekend / closed menu states

**Goal:** /menu never shows an error just because the week's lunch is over or the Mensa is closed. Next week's plates appear Friday afternoon, and a friendly waiting screen covers the gaps.

**Done when:**
- The weekly batch for both campuses (Arcisstraße, Garching) also runs Fridays at 14:30 Europe/Berlin, since the official menu already publishes next week (and eat-api has week N+1). Keep the existing Saturday/Sunday runs as retries.
- After Friday's lunch cutoff, if next week isn't generated yet: show a "Next week's plates are being prepared, back in a few hours" screen (tray icon, not error icon) with the official menu link. If still nothing after ~24h, replace it with an honest "not ready yet, check the official menu" message.
- Closed days / holiday closures (no menu on the official page, or `state: closed`): show "Mensa closed until <date>, plates appear when it reopens" instead of an error.
- `today.json` is rewritten on every daily run for both campuses (currently stuck at 2026-11-30, which caused today's Garching "plates aren't ready" bug at 14:25 on Friday).

**Notes:** Don't add browsing of past weeks. Add tests for the Friday-after-cutoff and closed cases.

Delete this TASK.md in your final commit.

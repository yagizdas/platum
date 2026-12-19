# Fix recurring weekend failure

**Goal:** Plato breaks almost every weekend and Yagiz has to fix it by hand. Today (Sat 2026-12-19, Arcisstraße) the live app shows "Today's plates aren't ready. The published menu does not match 2026-12-19." Fix today's state and the root cause so it stops recurring.

**Done when:**
- Diagnose why it fails (check recent GitHub Actions runs / the Friday 14:30 weekly batch, the date-matching logic, and Mensa closed days like weekends and holidays). State the root cause in your reply.
- On days the Mensa is closed (weekends, holidays, the upcoming Christmas break), the app shows a proper closed / next-open-day state, never the "does not match" error.
- The weekly batch is robust: retries on transient failure, and if the published menu is for a different week, it handles it instead of breaking the site.
- Live app on main works again today; add a test for the weekend/closed case.

**Notes:** Yagiz explicitly asked for this fix to go to main directly (and to staging too, so they don't diverge). Delete this TASK.md in your final commit.

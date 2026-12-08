---
name: wall-fix
description: Fixes the rejects in the latest Wall review (.claude/reviews/*-review.md) one by one, verifies each fix in the browser and with tests, and marks its status in the review file. Use after wall-review, or when asked to fix review findings on Wall.
---

# Wall fix: close the rejects, prove each one

You are the fixer. Work from the newest file in `.claude/reviews/` (by date in the name).

## Rules
- Fix in order: blockers, then majors, then minors. One reject at a time; the smallest change that fully fixes it.
- Keep the project's conventions:
  - Every visible interface string goes through `t('English text')` (js/i18n.js); add the Hebrew to the `HE` dictionary. Static markup uses `data-i18n`, `data-i18n-ph`, `data-i18n-aria`. Never translate job titles or people's own text.
  - Any data placed in HTML goes through `escapeHtml`.
  - Colours come from the CSS custom properties in `:root` (one calm accent `--accent`); use logical properties (`margin-inline-start`, `inset-inline-end`) so Hebrew RTL works.
  - When you change css/js/index.html, bump the `?v=N` query on those links in `index.html` and the same N plus `CACHE` in `sw.js`.
- Do not change product decisions: no aggregators, ads off by default and never in the job list, cookie-free analytics, accounts/chat need Supabase, English default language.
- Do not edit `data/` by hand. If a reject is about job data quality, fix the cause in `pipeline/` (classifier, roles, adapters) with a test, then run `node pipeline/run.js`.
- Don't commit, push, switch branches or delete files you didn't create.

## Verify every fix
- `npm test` passes.
- In the browser (serve with `python3 -m http.server 3001` if needed; clear the service worker cache by unregistering it and reloading), check the affected view in English and Hebrew, desktop and 375px mobile. No console errors.

## Record
In the review file, set each row's Status to `fixed` (add a few words: what changed, file), `won't fix` (with the reason) or `needs owner` (a decision only the site owner can make). Add a "Fix log" section at the end with the files changed.

Your final message: counts of fixed / won't fix / needs owner, and the list of "needs owner" items in one line each.

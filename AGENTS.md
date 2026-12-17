# Guidance for contributors and coding agents

TIZOOMA is a **local-first habit tracker with no backend**. Keep it that way: no accounts, servers, external databases, analytics or CDN links.

- Stack: HTML, CSS, vanilla ES modules, IndexedDB, Chart.js (vendored), Lucide icons (generated subset). No frameworks or build step.
- Only `database.js`, `habits.js`, `completions.js`, `settings.js` and `backup.js` touch IndexedDB.
- `analytics.js` is pure. Change it only together with tests.
- Never put user text into `innerHTML`; use `h()` from `ui.js`.
- Days are local `YYYY-MM-DD` strings. Do not use `toISOString()` for a day.
- Never rewrite history: rule changes add a schedule version.
- Database changes: raise `VERSION` in `database.js` and add an upgrade step; extend backup validation.
- After editing app files run `npm run sw`, then `npm run check`, then try it in a browser.

Product scope: Today, My Habits, Calendar, Statistics (with weekly review), Settings. No AI assistant, journal, social or gamification features.

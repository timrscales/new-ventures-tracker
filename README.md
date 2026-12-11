# New Ventures Tracker

Course tool for the New Ventures MBA class: weekly PULL journal, interview log, weekly tests with kill lines, unit economics, and an instructor dashboard.

- Front end: static files (`index.html`, `app.js`, `styles.css`, `config.js`), served by GitHub Pages.
- Back end: Supabase project `xdnoztvepsgffykiqfgv`. Postgres row-level security keeps each team to its own records; instructors see their whole cohort. Business rules (weekly locks, test setup locking, submit-only-once) are enforced by database triggers, not the page.
- `supabase/functions/admin`: instructor-only actions that need the service key (add students, reset passwords, move/remove students).

The publishable key in `config.js` is meant to be public. Never commit the service-role key.

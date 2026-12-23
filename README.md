# New Ventures Tracker

Tracker for startup teams doing customer discovery: weekly PULL journal, customer interview log, weekly tests with success thresholds, and unit economics. Instructors see every team.

- **Site:** static files (`index.html`, `style.css`, `app.js`) served by GitHub Pages.
- **Data and logins:** Supabase project "New Ventures Tracker". Each student sees only their own team; instructors see every team in their program. This is enforced by row-level security in the database, not by the page code, so the key in `app.js` is safe to publish.
- **Accounts:** one shared login per team (usernames `team-1`, `team-2`, …), created on the Logins and weeks page, where instructors can view and change team passwords. Those are kept readable in `team_passwords`, which only instructors can read; the instructor password is never kept. Team members are listed on the Home page and sign their work by name; they have no accounts. Account actions run in the `admin` edge function (`supabase/functions/admin`).
- **Calendar:** set on the Logins and weeks page: first day of the week, Week 1 date, breaks, and the first and last tracked week. Work is due the day before the next week starts; a week locks for students at the end of the next week's first day.
- **Branding:** program name, logo, colors and cover are set on the Branding page and stored in the `branding` table, which the sign-in page can read before login.
- **Schema:** the tables, access rules and triggers are the migrations in the Supabase project (Database → Migrations). Recent ones are also in `supabase/migrations`.

# New Ventures Tracker

Course tracker for startup teams: weekly PULL journal, customer interview log, weekly tests with kill lines, and unit economics. Instructors see every team.

- **Site:** static files (`index.html`, `style.css`, `app.js`) served by GitHub Pages.
- **Data and logins:** Supabase project "New Ventures Tracker". Each student sees only their own team; instructors see every team in their course. This is enforced by row-level security in the database, not by the page code, so the key in `app.js` is safe to publish.
- **Accounts:** instructors add students on the Roster page (`email, name, team`). Each gets a temporary password and chooses their own at first sign-in. Instructors reset forgotten passwords from the same page. Account actions run in the `admin` edge function (`supabase/functions/admin`).
- **Calendar:** set on the Course settings page. Weeks run Thursday to Wednesday; a week locks for students at the end of the following Thursday.
- **Schema:** the tables, access rules and triggers are the migrations in the Supabase project (Database → Migrations).

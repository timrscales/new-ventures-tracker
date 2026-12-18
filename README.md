# New Ventures Tracker

Course tracker for startup teams: weekly PULL journal, customer interview log, weekly tests with kill lines, and unit economics. Instructors see every team.

- **Site:** static files (`index.html`, `style.css`, `app.js`) served by GitHub Pages.
- **Data and logins:** Supabase project "New Ventures Tracker". Each student sees only their own team; instructors see every team in their course. This is enforced by row-level security in the database, not by the page code, so the key in `app.js` is safe to publish.
- **Accounts:** one shared login per team (usernames `team-1`, `team-2`, …), created on the Team logins page. Each gets a temporary password and chooses its own at first sign-in. Team members are listed on the Home page and sign their work by name; they have no accounts. Instructors reset passwords from the Team logins page. Account actions run in the `admin` edge function (`supabase/functions/admin`).
- **Calendar:** set on the Course settings page, including the first and last tracked class week (default 3 to 7). Weeks run Thursday to Wednesday; a week locks for students at the end of the following Thursday.
- **Prototype:** `prototype/wireframe.html` is the clickable wireframe these screens were built from.
- **Schema:** the tables, access rules and triggers are the migrations in the Supabase project (Database → Migrations).

# VIT Internship & Student Achievement Portal

A role-based portal for Vidyalankar Institute of Technology: students record their internship, submit weekly
updates and certificates; mentors review them; administrators manage people, records, analytics and reports.

**Stack:** React 18 + TypeScript + Vite · React Router · TanStack Query · Supabase (Auth, Postgres, private Storage, RLS) ·
Recharts · jsPDF / pdf-lib / JSZip (lazy-loaded). Plain CSS design tokens with separate light and dark themes.

## How security works (read this first)

* The browser only ever holds the **anon key**. There is **no service-role key** anywhere in the frontend.
* The role is **never trusted from the client**. It lives in `public.profiles.role` and is set only by database
  triggers/RPCs. Students can't promote themselves; admins exist only via an allow-list or an admin RPC.
* Every table has Row-Level Security. Students see their own rows, mentors only students with an active assignment to
  them, admins everything. Privileged actions (review, approve mentor, assign, disable, publish…) are
  `SECURITY DEFINER` functions that re-check the caller's role in the database.
* Disabled accounts are blocked by a restrictive policy on every table and every storage object.
* Files live in **private** buckets (`student-certificates`, `weekly-submissions`, `achievement-documents`) under
  `<student-uuid>/…`, are validated (PDF/JPG/PNG, ≤ 10 MB, magic bytes) and are only ever opened through short-lived
  signed URLs.
* Mentor decisions are append-only (`mentor_reviews`); every weekly submission is snapshotted in
  `weekly_update_revisions`, so revision history is never lost.

## 1 · Create the Supabase project

1. Create a project at <https://supabase.com>.
2. **SQL Editor → run the files in `supabase/migrations/` in order** (`0001` … `0011`). Run each file once, in sequence — or paste `supabase/all_migrations.sql`. If `0001`–`0006` are already applied, run only `supabase/upgrade_0007_onwards.sql` (faculty + open weeks).
3. **Authentication → Providers → Email**: enable it and turn **Confirm email** OFF (no e-mail is sent for now; see 4b).
4. **Authentication → Email Templates**: the app uses 6-digit codes, so the *Magic Link*, *Confirm signup* and
   *Reset password* templates must contain `{{ .Token }}`, e.g. `Your VIT portal code is {{ .Token }}`.
5. **Authentication → URL Configuration**: set *Site URL* to your deployed URL and add `http://localhost:5173` and
   `<site>/reset-password` to *Redirect URLs*.
6. (Production) configure a custom SMTP provider — Supabase's built-in mailer is rate-limited and for testing only.
7. Optional: **Database → Replication** — the `0006` migration adds `notifications` to the realtime publication
   if it exists. The app also polls, so this is only a nicety.

## 2 · Configure the frontend

```bash
cp .env.example .env.local     # fill VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm install
npm run dev                    # http://localhost:5173
```

Without these values the app shows a setup screen instead of failing silently.

## 3 · Create the first administrator

Administrators cannot self-register. In the SQL editor run (once):

```sql
select public.bootstrap_first_admin('you@vit.edu.in');
```

Then sign up / create that user (Authentication → Users → *Add user* with *Auto Confirm User* ticked). The
account becomes an admin automatically. More admins can be authorised later from **Admin → Settings → Administrators**.

## 4 · Roles and flows

| Role | Registers | Approval |
| --- | --- | --- |
| Student | `/register`, only `@vit.edu.in` (email OTP or email + password, verified) | none |
| Mentor | `/mentor/register` (name, official email, password), verified; picks their faculty profile on first sign-in | none |
| Admin | no public registration | allow-list / `bootstrap_first_admin` |

* **Faculty mentors (0007).** The student picks a **department** (INFT, CMPN, EXCS, EXTC, BIOM) and then a **faculty
  member of that department** from a searchable list. The 90 official faculty records live in the `faculty` table
  (22 / 21 / 17 / 21 / 9); nothing is hard-coded in the frontend. The database trigger rejects a faculty member from a
  different department or one marked unavailable (EXTC: Prof. Harshada Rajale and Prof. Tejal Page start unavailable).
  Students read faculty through the `faculty_options` view only (no e-mail / login data).
* **Admin → Faculty** lists, filters, adds, renames, moves and removes faculty, toggles availability (with a reason) and
  links a faculty record to an approved mentor login. Removing a faculty member who has students *archives* the record,
  so history is kept; those students are flagged "needs reassignment" and an admin reassigns them from **Students**.
* **Offer letter (0011).** The internship form has an optional offer-letter upload (PDF/JPG/PNG, 10 MB). One per
  internship; the student, their mentor and admins can open it — mentors see it on the student's Overview tab.
* **No admin approval (0010).** Mentors register at `/mentor/register`, verify their college e-mail, and are active
  immediately. On first sign-in a mentor picks their department and name from the faculty list (one-time step); the
  record is then linked to their login, and every student who chose that faculty member appears on their dashboard
  automatically — also for students who chose them *before* the mentor signed up. A record that has an e-mail address
  can only be claimed by that e-mail. Admins don't approve or assign anyone; the Faculty and Students pages remain
  for oversight (fix a wrong link, reassign a student, mark faculty unavailable).
* **Weekly updates (0008).** The student adds months with **Add month** (up to 24). Each month has four weeks plus two **optional**
  extra weeks (5 and 6, migration `0009`) that are stored and reviewed like any other week but never count against the
  student's progress. Weeks are never locked and have no deadlines; each week opens an editor with the certificate / document uploader at the top.
  A month can be removed again only while none of its weeks has content. A gentle weekly in-app nudge replaces
  the old deadline reminders.
* Admin settings (domains, public portfolios) are stored in `app_settings` and changed through an
  audited RPC.

## 4b · Sign-in without e-mail (current setup) and going live later

**Right now the portal sends no e-mail at all.** People register and sign in with `@vit.edu.in` + a password. The
domain rule is enforced in the database (any other domain is rejected), not just in the browser. There is no e-mail
code, no "forgot password" and no e-mail verification, so ownership of the address is **not** proven yet.

Required Supabase setting: **Authentication → Sign In / Providers → Email → turn OFF "Confirm email"**. If it stays
on, sign-up creates the account but cannot log in until e-mail is confirmed. Signed-in users can change their password
in Settings; a forgotten password has to be reset by an administrator in the Supabase dashboard (Authentication →
Users).

(A code-by-e-mail version was built and removed: mail from a free Gmail sender was silently filtered by the college
mail system. Re-adding it needs a sender the college trusts — a domain you control with SPF/DKIM, allow-listed by IT.)

When you re-enable e-mail verification later, you need a real sender. Supabase's built-in e-mail sender is for demos only (about 2 e-mails per hour, project-wide). Before launch:

1. **Real SMTP** (Authentication → Emails → SMTP Settings): a transactional provider such as Brevo, Resend, SendGrid
   or Amazon SES, with your sending domain verified (SPF + DKIM + DMARC records). Check that e-mails to `@vit.edu.in`
   (Outlook / Microsoft 365) land in the inbox, and ask college IT to allow-list the sender address.
2. **Rate limits** (Authentication → Rate Limits): size them for launch day. *E-mails sent per hour* is project-wide
   — set it above the number of students who may register in one hour. *Sign-ups/sign-ins* and *token verifications*
   are counted **per IP address per 5 minutes**; a campus network shares one IP, so raise both (for example 500).
3. **Templates** contain `{{ .Token }}`, **OTP length** = 6, **expiry** = 3600 s.
4. **Optional hardening:** turn on CAPTCHA (Cloudflare Turnstile) under Authentication → Attack Protection so nobody can
   script code requests, and consider a Supabase paid plan for higher limits and no project pausing.
5. **Even more robust:** "Sign in with Microsoft" (Supabase Azure provider) uses the college's own Microsoft 365
   accounts — no codes, no e-mail limits. It needs college IT to register an app in the tenant.

## 5 · Scheduled reminders (optional)

In-app weekly nudges are generated when a student opens the app. To also generate them for everyone daily, enable
the `pg_cron` extension and run:

```sql
select cron.schedule('weekly-nudges', '0 6 * * *', $$select public.generate_deadline_reminders()$$);
```

The *email reminders* switch in Settings is stored per user (`notification_prefs.email_reminders`) and the
`notifications.emailed_at` column is reserved for it, but **no email sending is implemented yet** — wire an Edge Function
or worker to it when you're ready.

## 6 · Build and deploy

```bash
npm run typecheck
npm run build        # outputs dist/
```

`dist/` is a static single-page app. Deploy to Netlify, Vercel, Cloudflare Pages or any static host with an
SPA fallback (all paths → `index.html`) and set the two `VITE_…` variables in the host's environment settings.
Then update the Supabase *Site URL* / redirect URLs to the deployed address.

## 7 · Tests

`npm run test:db` creates a throw-away local PostgreSQL, applies all migrations on top of a minimal stub of
Supabase's `auth`/`storage` schemas, and runs 164 checks: RLS isolation between students, mentor scoping, admin-only
RPCs, role-escalation attempts, disabled-account lockout, domain enforcement, duplicate-slot prevention, revision
history, storage-policy logic, faculty/department enforcement for all five departments, reassignment history and the open months/weeks model. It needs PostgreSQL server binaries (`brew install postgresql@16`,
then `PG_BIN=/opt/homebrew/bin npm run test:db`).

The database tests do **not** exercise real Supabase Auth, real Storage or the React UI. The new faculty and weekly screens have been type-checked and built, and the logged-out screens viewed in a browser, but the signed-in flows have **not** been click-tested against a live Supabase project.

## Known limitations

* One internship per student (a unique constraint); a second internship is not supported yet.
* Generated PDFs use the built-in Latin font, so characters outside Latin-1 are transliterated.
* Email reminders are a stored preference only (see §5).
* Reports and the directory read up to a few thousand rows in the browser (paginated fetches). For very large
  institutions move the heavy aggregations into SQL views/RPCs, as `analytics_summary` already does.

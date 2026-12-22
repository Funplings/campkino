# Camp Kino

Camp Kino is a small forum for film fans. Conversation comes first: members start discussions about films, reply to each other, and keep a private diary of the films that they saw. Members can give each viewing a score from 1 to 10. Only their latest rated viewing counts toward the film’s average.

The site is for invited friends only. Each discussion belongs to one film or one person. Each subject has All, Serious and Casual tabs. The category is fixed when a discussion is posted. Existing discussions start in Casual.

## Architecture

The site is a single-page app with no server of its own. The browser talks directly to Supabase. The database rules decide who can read and write each row, so the app code does not have to be trusted.

```mermaid
flowchart LR
  subgraph Browser
    App["React app<br/>(static files from Vercel)"]
  end
  subgraph Supabase
    Auth["Auth<br/>email and password or Google"]
    DB[("Postgres<br/>tables + row rules")]
    Films["Edge function: films"]
  end
  TMDB["TMDB API"]
  Images["TMDB image server"]

  App -- "sign in" --> Auth
  App -- "read and write rows<br/>(public key + member token)" --> DB
  App -- "search, add film" --> Films
  Films -- "TMDB token (secret)" --> TMDB
  Films -- "save film copies" --> DB
  App -- "posters" --> Images
```

| Part | What it does | Where it is |
|---|---|---|
| Front end | React 19, TypeScript, Vite, React Router (hash URLs), TanStack Query, and the [Tangible](https://design.tangible.one/) component library | `src/` |
| Hosting | Vercel builds `npm run build` on each push to `main` and serves the `dist/` folder | Vercel project |
| Sign-in | Members sign in with email and password or Google. New accounts confirm their email once. Existing members who used email links can set a password through “Forgot password?” The Google button shows only when Google is on in Supabase. | `src/Gate.tsx` |
| Invites | New members need a one-time invite link. Administrators issue links on behalf of an active member during the limited rollout. A link stops working after 30 days. The site records who invited whom. | `src/Gate.tsx`, `src/invite.ts` |
| New replies | Activity, badges and new replies use the same private database position. Seeing a post advances the position through that timestamp, including any older replies. Other devices refresh on focus and every 30 seconds. Old browser visits migrate once where no server position exists. | `src/discussionVisits.ts` |
| Visitor counts | Vercel Web Analytics. It gets the kind of page only (such as `/film/:id`), never ids, search words or invite codes. It uses no cookies. | `src/Visits.tsx` |
| Database | Postgres in Supabase. Each table has row-level security rules. | `supabase/migrations/` |
| Film service | A Supabase Edge Function. It browses and searches TMDB in pages, saving a film when a member opens or selects it. It keeps the TMDB token out of the browser, and only members can use it. | `supabase/functions/films/` |
| Film data | [TMDB](https://www.themoviedb.org/) supplies titles, years, directors and posters. The nightly job clears optional details, credits and portraits older than five months. Film titles, years, names and IDs remain so discussions and logs keep their subjects. Opening a film fetches missing details. Only a successful copy advances `tmdb_at`. Attempts update `tmdb_checked_at`. | |

### Registration

Apply `20261222130000_registration.sql` with the frontend release. Keep email confirmations enabled in Supabase. The default sign-in page offers existing members password recovery and sign-in. New users open a member’s link, verify their email in the same browser, choose a name and then set a password. Google works for existing accounts. Invite-only registration starts with email because Google does not carry the invite code into account creation.

The database checks the link when creating an Auth account and locks it when creating the membership. Joining clears any earlier password. Members with passwords from before this migration need to use **Forgot password?** once. The app confirms password setup from the verified session, and only subsequent password sessions can access member data.

### Issuing invitations

After applying `20261222233000_managed_invites.sql`, run the following as the database administrator. Replace the UUID with the member sharing the links and choose a count from 1 to 20. Use the local origin instead of campkino.com when testing locally.

```sql
select 'https://campkino.com/#/join/' || code as invite_url, expires_at
from private.issue_invites('<inviter-uuid>'::uuid, 1);
```

Each link is private and expires after 30 days. Joining records the inviter on the member and the recipient and redemption time on the link. Previously issued links remain valid until used or expired. The public link generator is disabled for all signed-in accounts, including owners.

### Opening registration

To open registration, run this as the database administrator and reload the sign-in page. Set `open` back to `false` to require links again. This setting controls the form, Auth account creation and membership together.

```sql
update private.registration set open = true;
```

A fresh installation without members needs an initial owner. Open registration during controlled setup, join with the intended account, grant that member ownership in SQL, then close registration. Local sample data already includes an owner.

### How a request works

1. The browser loads the static app from Vercel.
2. The app signs the member in with Supabase Auth and gets a token.
3. The app reads and writes tables directly with the Supabase client. Postgres checks each row against the rules for that member.
4. Database functions coordinate changes to multiple tables. `save_viewing` runs as the caller. `start_thread`, `import_viewings` and `undo_import` check membership themselves and perform each operation in one transaction.
5. Films combines TMDB Discover and title search with the local catalogue. The app caches result pages for ten minutes. Browsing does not add rows to `films`. The grid uses Camp Kino member scores only. TMDB limits each query to 500 pages, so use filters or search to reach more titles.

## Data

| Table | What it holds | Who can read it |
|---|---|---|
| `invites` | Historical email invitations, retained for reference only | Owners |
| `invite_links` | One-time invite links: who made each one, and who used it | The member who made it |
| `members` | Name, short bio, who invited them, and their invite limit | Members |
| `films` | Title, year, poster, genre IDs, country and language codes, TMDB ID unique within kind | Members |
| `film_catalog` | Movie-only view with genre names, featured cast and crew | Members |
| `people`, `film_credits` | People by TMDB ID and their ordered roles for each film | Members |
| `genres` | Names for TMDB genre IDs | Members |
| `imports` | Letterboxd file kind, time, row count, additions and undo time | Importing member |
| `import_details` | Original Letterboxd URL and log date for each imported viewing | Importing member |
| `import_candidates` | TMDB IDs, titles and years verified by the film service | Film service and import function |
| `threads` | Title, film or person, category and required opening post | Members |
| `thread_reads` | Latest post timestamp read in each discussion | Reading member |
| `posts` | Text, author, time, and the post that it replies to | Members |
| `viewings` | Who saw which film, when, and an optional 1–10 score for that viewing | Members |
| `private_notes` | The note and tags for one viewing | Only the author |
| `legacy_film_ratings` | Scores without matching logs, kept until replaced by a rated viewing | Members |
| `film_ratings` | Read-only view of each member’s latest rated viewing per film, ordered by date seen, creation time, then ID | Members |

Private notes have their own table because other members can see that you saw a film, but only you can read your notes and tags.

The database lowercases tags, collapses whitespace, removes empty tags and keeps the first occurrence of each tag. These rules apply to direct API writes and imports as well as the editor.

The optional post fields `edited_at`, `deleted_at` and `body_format` are reserved for future use. Private tables reserve space for member preferences and additional roles. Only `members.owner` grants moderation privileges. The read-only `member_favorites` view returns ordered picks from the four profile slots.

### Letterboxd imports

From Watched, choose `diary.csv`, `reviews.csv` or `watched.csv`. Import the diary before the watched list to avoid adding undated entries for films already in the diary. A watched list records which films a member has seen. Only a real `Watched Date` supplies a viewing date. Undated films sort last in both watch-date orders. The preview warns about matched viewing dates later than the local calendar day. Importing keeps those dates. The original `Date` stays private alongside the Letterboxd URI. Ratings in the CSV are ignored.

The film service searches TMDB by title and year in small batches. It receives no notes, tags or Letterboxd URLs. Exact matches use the TMDB ID. For multiple matches the preview links to Letterboxd and TMDB so the member can choose. Ambiguous entries default to skipped. Unmatched entries cannot create a film. A retained viewing with the same Letterboxd URI and year lets that member reuse the selection.

Confirming the preview saves one batch. The database uses the verified catalog title and year, and skips existing viewings of the same film on the same day. Watched-list rows skip any film already logged. Undo removes the batch’s viewings, including their notes, ratings and later edits. It keeps the history record, other logs and shared films. Older imports cannot be identified retrospectively.

Deploy the database migrations and the `films` function together with the frontend. Existing films without IDs remain available. New films require a positive TMDB ID, and members cannot insert films directly.

### Timestamps and access

Give every new table a database-managed `created_at timestamptz not null default now()`. The new timestamps on existing tables stay null for historical events with unknown dates. A film’s creation time records when Camp Kino first stored it, which can happen just by opening its page.

For new viewings, notes and profiles, `updated_at` starts at creation time. Database triggers advance it when the viewing’s film, date or score changes, when the note or tags change, or when a member edits their bio or favorites. Saving identical values leaves it unchanged. Editing a private note never advances the public viewing’s timestamp.

Owners can call `set_member_active(target, enabled)` with a member ID and a boolean. Disabling access records the owner and time in `deactivated_by` and `deactivated_at`. Restoring access clears both. The read-only `active` column also respects accounts blocked before tracking began. Their dates and actors remain unknown.

## Folders

```
src/
  main.tsx, App.tsx     start-up, shared navigation, routes
  Gate.tsx              sign-in and joining
  store.tsx             reads and writes data through Supabase
  Demo.tsx              the same store, kept in the browser (demo mode)
  components.tsx        shared parts: tables, panels, film search, tags
  pages/                one file for each page
  colors.ts, styles.css colors and layout
  tmdb.ts               calls to the film service
supabase/
  migrations/           tables, rules and functions, in order
  functions/films/      the film service (Deno)
  seed.sql              sample data for the local test copy only
scripts/make-seed.ts    writes seed.sql from src/sample-data.ts
tests/                  tests for the database rules
demo-plugin.ts          the film service for demo mode, inside the Vite dev server
```

## Run it on your computer

Install the packages:

```bash
npm install
```

### Local development

Start Docker Desktop and install the Supabase CLI. Keep `TMDB_READ_TOKEN` in the ignored `.env.local` file for movie lookups. From the project root run

```bash
npm run db:start
supabase migration up --local
npm run dev
```

Open [localhost:5173](http://localhost:5173) and choose **Sign in as test Guest**. The first Supabase start loads `supabase/seed.sql`. Later starts keep the local data. The [local mailbox](http://127.0.0.1:54324) catches test emails. Use `npm run seed` to regenerate the sample SQL, which does not reset the database.

| Command | Data |
|---|---|
| `npm run dev` or `npm run dev:test` | Local Supabase in Docker. Vite gets the local API address and anonymous key from `supabase status`. Startup fails if local Supabase is missing. |
| `npm run preview` | A separate preview build against the same local database. |
| `npm run demo` | Browser-only sample data. No Docker required. |
| `npm run build` | Production bundle using the hosting environment or ignored `.env.production.local` file. |

Only production builds read `VITE_SUPABASE_URL` and `VITE_SUPABASE_KEY` from the environment. Never prefix `TMDB_READ_TOKEN` or a service role key with `VITE_`.

## Tests

The tests sign in as several members and check that each database rule allows and refuses the right things. They need the local Supabase copy:

```bash
supabase start
npm test
```

## Deploy

Before the issue #3 release, compare the linked project's migration history with the repository. The production application schema matched the repository through `20261222030000_discussion_activity.sql` at review time, but some earlier versions have different IDs. Reconcile that history before pushing migrations so earlier changes aren't replayed. The first pending change at review time was `20261222120000_whole_threads.sql` from PR #4.

Check existing discussions before applying the subject migration. If this query returns any IDs, the migration stops until those discussions have a film and an opening post.

```sql
select t.id from public.threads t
where not exists (select from public.thread_films f where f.thread_id = t.id)
   or not exists (select from public.posts p where p.thread_id = t.id);
```

- **Front end:** push to `main`. Vercel builds and publishes it. Vercel needs `VITE_SUPABASE_URL` and `VITE_SUPABASE_KEY`. Both are public values: every visitor's browser receives them.
- **Database:** add a new file to `supabase/migrations/`, test it locally, then apply it to the Supabase project.
- **Film service:** deploy `supabase/functions/films`, and set `TMDB_READ_TOKEN` as a Supabase secret.
- **Sign-in:** in Supabase, under Authentication → URL Configuration, the Site URL and the Redirect URLs must include the site address (`https://campkino.com`).
- **Google sign-in:** in Google Cloud, make an OAuth client (type "Web application") with the redirect URI `https://dzdgmgifjnflohzeeaky.supabase.co/auth/v1/callback`. Put its client ID and secret in Supabase, under Authentication → Sign In / Providers → Google.

This product uses the TMDB API but is not endorsed or certified by TMDB.

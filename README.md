# Camp Kino

Camp Kino is a small forum for film fans. Conversation comes first: members start discussions about films, reply to each other, and keep a private diary of the films that they saw. Members can rate each film from 1 to 10, independently of their diary entries.

The site is for invited friends only. Each discussion belongs to one film.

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
| Invites | A person joins with a one-time invite link, or with an email address that an owner added. Owners make as many links as they want. Other members have a limit (3 by default, in `members.invite_limit`). A link stops working after 30 days. The site records who invited whom. | `src/pages/Account.tsx`, `src/invite.ts` |
| Stats | An owner-only page (menu → Stats) with members, posts, films logged and invite links, by week. The numbers come from the database function `site_stats`. | `src/pages/Stats.tsx` |
| Visitor counts | Vercel Web Analytics. It gets the kind of page only (such as `/film/:id`), never ids, search words or invite codes. It uses no cookies. | `src/Visits.tsx` |
| Database | Postgres in Supabase. Each table has row-level security rules. | `supabase/migrations/` |
| Film service | A Supabase Edge Function. It searches TMDB and saves a copy of each film. It keeps the TMDB token out of the browser, and only members can use it. | `supabase/functions/films/` |
| Film data | [TMDB](https://www.themoviedb.org/) supplies titles, years, directors and posters. The site keeps TMDB data for a maximum of 6 months, as TMDB's terms require. | |

### How a request works

1. The browser loads the static app from Vercel.
2. The app signs the member in with Supabase Auth and gets a token.
3. The app reads and writes tables directly with the Supabase client. Postgres checks each row against the rules for that member.
4. Steps that change more than one table, such as starting a discussion, are database functions (`start_thread`, `save_viewing`, `import_viewings`). Each one runs as the member, so the same rules apply.
5. To find a film that is not on the site yet, the app calls the `films` function. The function asks TMDB, and then saves a copy in the `films` table.

## Data

| Table | What it holds | Who can read it |
|---|---|---|
| `invites` | Email addresses that can join, and the owner who added each one | Owners |
| `invite_links` | One-time invite links: who made each one, and who used it | The member who made it |
| `members` | Name, short bio, who invited them, and their invite limit | Members |
| `films` | Title, year, director, poster, TMDB id | Members |
| `threads` | Discussion titles | Members |
| `thread_films` | The film of each discussion (exactly one) | Members |
| `posts` | Text, author, time, and the post that it replies to | Members |
| `viewings` | Who saw which film, and when | Members |
| `private_notes` | The note and tags for one viewing | Only the author |
| `film_ratings` | One score per member and film, from 1 to 10 | Members |

Private notes have their own table because other members can see that you saw a film, but only you can read your notes and tags.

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

The site has three modes:

| Command | Data | Needs |
|---|---|---|
| `npm run demo` | Sample data, kept in your browser only | Nothing. Add `TMDB_READ_TOKEN` to `.env.local` for film search and posters. |
| `npm run dev` | The real Supabase project | `.env.local` with `VITE_SUPABASE_URL` and `VITE_SUPABASE_KEY` |
| `npm run dev:test` | A Supabase copy in Docker on your computer | Docker and the Supabase CLI, then `supabase start`. Settings in `.env.testcopy`. |

Only names that start with `VITE_` reach the browser. Do not add `VITE_` to `TMDB_READ_TOKEN`.

## Tests

The tests sign in as several members and check that each database rule allows and refuses the right things. They need the local Supabase copy:

```bash
supabase start
npm test
```

## Deploy

- **Front end:** push to `main`. Vercel builds and publishes it. Vercel needs `VITE_SUPABASE_URL` and `VITE_SUPABASE_KEY`. Both are public values: every visitor's browser receives them.
- **Database:** add a new file to `supabase/migrations/`, test it locally, then apply it to the Supabase project.
- **Film service:** deploy `supabase/functions/films`, and set `TMDB_READ_TOKEN` as a Supabase secret.
- **Sign-in:** in Supabase, under Authentication → URL Configuration, the Site URL and the Redirect URLs must include the site address (`https://campkino.com`).
- **Google sign-in:** in Google Cloud, make an OAuth client (type "Web application") with the redirect URI `https://dzdgmgifjnflohzeeaky.supabase.co/auth/v1/callback`. Put its client ID and secret in Supabase, under Authentication → Sign In / Providers → Google.

This product uses the TMDB API but is not endorsed or certified by TMDB.

# GoWin — local development setup (Windows)

This repo was cloned from `sergems/gowin` into `D:\WEB Projects\GowinRDC`.
It is a pnpm monorepo: React/Vite frontend on `:5000`, Express API on `:8080`, PostgreSQL on `:5432`.

## Installed / configured

- **Node 24.21**, **pnpm 10.26.1** (global install; matches the repo's lockfile v9).
- Dependencies installed with `pnpm install`. `pnpm-workspace.yaml` was adjusted so the
  Windows native binaries for esbuild / rollup / lightningcss / Tailwind oxide are kept in
  the lockfile — without them `vite build` fails on Windows. Linux production builds are unaffected.
- **PostgreSQL 17.12 server** (portable binaries from Maven Central) at `C:\Users\serge\pg17`
  - Data directory: `C:\Users\serge\pg17\data`, log: `C:\Users\serge\pg17\pg.log`
  - Superuser `postgres` (local trust auth), database `gowindb`
  - Listening on `127.0.0.1:5432` and the WSL gateway `172.31.208.1:5432`
  - Currently restored from a **fresh dump of production** (`backups/prod-gowindb.dump`,
    gitignored): 30 tables, 26 users, 104,505 fixtures, 997,525 odds.
  - `db.ps1 restore` prefers `backups/prod-gowindb.dump`; without it, it applies the clean
  `scripts/schema.sql` plus all migrations (an empty database).
- **Slide images**: all 50 files from the production `slides` Docker volume are in
  `artifacts/api-server/uploads/slides/` (gitignored runtime uploads), including the 9 active slides.
- **`psql` client** lives in WSL Ubuntu at `~/pgclient` (PostgreSQL 18 client, `.deb` extracted
  without sudo). `db.ps1` calls it through WSL; no EDB installer was needed.
- Banner slides are runtime uploads and are not in the repo; use Admin → Slides to add them.
- `.env` holds local-only settings and is gitignored. The DB already contains the production
  `settings` rows (JWT secret, Kelpay config), so no real secrets are needed in `.env`.

## Daily workflow

```powershell
cd 'D:\WEB Projects\GowinRDC'

.\db.ps1 start        # start PostgreSQL (only needed once per reboot)
.\dev.ps1             # opens two windows: API (:8080) and web (:5000)
```

Or run the servers in separate terminals:

```powershell
.\dev-api.ps1         # API server on http://localhost:8080
.\dev-web.ps1         # Vite dev server on http://localhost:5000
```

Other commands:

```powershell
.\db.ps1 status       # PostgreSQL status
.\db.ps1 stop         # stop PostgreSQL
.\db.ps1 shell        # psql shell against gowindb
.\db.ps1 restore      # WARNING: drop gowindb; reload production dump or clean schema + migrations
.\sync-prod.ps1       # refresh from production: dump DB + download images + restore locally

pnpm install                                    # install/update dependencies
pnpm --filter @workspace/api-server run build   # rebuild API after src changes
pnpm --filter @workspace/gowin run build        # production SPA build
pnpm run typecheck                              # full typecheck
```

## Performance work done locally

- Added `migrations/v5-performance.sql` (indexes on `fixtures.start_time`,
  `(status, start_time)`, `league_id`, `markets.fixture_id`, `odds.market_id`).
  The sports page's `withMarkets=true` query went from **4,675 ms to ~1 ms** in Postgres
  (endpoint ~8 s → ~0.15 s). `db.ps1 restore` applies this migration automatically;
  apply it on production too (`psql "$DATABASE_URL" -f migrations/v5-performance.sql`).
- Added `compression` middleware to the API: the SPA bundle is now served gzipped
  (1.43 MB → 380 KB) and JSON responses are compressed as well.
- Production still needs both changes deployed; local dev already has them.

## Notes

- The API's `dev` script uses `export`, which does not work in Windows shells; `dev-api.ps1`
  uses `run start` instead and loads env vars from `.env` itself.
- If you change `DATABASE_URL` in `.env`, restart `dev-api.ps1` — the pool is created at startup.
- `sync-prod.ps1` prompts for the Linode SSH password, creates a compressed `pg_dump` in the
  container, copies the slides volume out, downloads both over SFTP, restores `gowindb`, then
  removes the temporary files from the server. Restart the API after a refresh.
- Emails need a real `SMTP_PASS` in `.env` (or in the `settings` table); everything else works offline.
- External live-data sync is disabled until `ALLSPORTS_API_KEY` / `APIVERVE_KEY` are set.
- Production deploys use Docker on the Linode server — see `DEPLOY-STEPS.md` / `UPDATE.md`.
  Do not commit `.env` or local helper scripts' machine-specific paths if you change them.

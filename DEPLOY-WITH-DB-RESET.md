# GoWin — Fresh database setup on the production server

> This replaces the old "restore from btk.sql" procedure. The bundled dump was removed because it
> contained live credentials. A reset now recreates an **empty** schema; users, fixtures and bets
> start from zero and are repopulated by registration and the live sync workers.

⚠️ **Destructive.** This permanently deletes all production data. Take a backup first.

---

## Step 1 — Back up the current database

```bash
ssh root@172.105.149.205
cd /var/www/gowin
mkdir -p backups
docker compose exec db pg_dump -U gowin gowindb > backups/backup_$(date +%Y%m%d_%H%M%S).sql
ls -lh backups/backup_*.sql
```

Confirm the backup is non-zero in size before continuing.

## Step 2 — Pull the latest code

```bash
cd /var/www/gowin
git pull
ls -lh scripts/schema.sql
```

## Step 3 — Stop the app and drop the schema

```bash
docker compose stop app
docker compose exec db psql -U gowin -d gowindb -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
```

## Step 4 — Apply the clean schema and migrations

```bash
docker compose exec -T db psql -U gowin -d gowindb < scripts/schema.sql
docker compose exec -T db psql -U gowin -d gowindb < migrations/v4.sql
docker compose exec -T db psql -U gowin -d gowindb < migrations/v5-performance.sql
docker compose exec -T db psql -U gowin -d gowindb < migrations/v6-kelpay.sql
docker compose exec -T db psql -U gowin -d gowindb < migrations/v7-kelpay-indexes.sql
```

Verify:

```bash
docker compose exec db psql -U gowin -d gowindb -c "\dt"
```

## Step 5 — Configure and start

```bash
docker compose up --build -d
```

Then in the admin UI:

- Set the **JWT secret** (Admin → Settings).
- Enter the **Kelpay merchant code and API token** (Admin → Settings → Kelpay Mobile Money).
- Register the callback URL shown there in your KECcel merchant account.
- Set SMTP password and App URL if email is required.

## Step 6 — Verify

Follow Step 6 and Step 7 in [DEPLOY-STEPS.md](DEPLOY-STEPS.md). Fixtures and odds appear after
the first AllSportsAPI sync; lottery games are seeded on API startup.

---

## Troubleshooting

**`relation already exists` during schema apply** → Step 3 did not complete; stop the app and re-run it.

**No fixtures showing** → The odds filter hides fixtures with no odds. Wait for the 10-minute sync:
```bash
docker compose exec db psql -U gowin -d gowindb -c "SELECT COUNT(*) FROM odds;"
```

**502 Bad Gateway** → The app is still starting; check `docker compose ps` and `docker compose logs app`.

**Payments disabled** → Kelpay has no merchant code/token in `settings` until an admin enters them.

#!/usr/bin/env bash
# One-time local setup: creates the dev/test databases and the limited "kiki_app" role.
# The app logs in as kiki_app, which cannot bypass row-level security.
# Migrations run as your own (owner) database user.
set -euo pipefail

APP_PASSWORD="${KIKI_APP_DB_PASSWORD:-kiki_app_dev}"

for db in kiki2_dev kiki2_test; do
  createdb "$db" 2>/dev/null && echo "created database $db" || echo "database $db already exists"
done

psql -d postgres -v ON_ERROR_STOP=1 -v pw="$APP_PASSWORD" -q <<'SQL'
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'kiki_app') THEN
    CREATE ROLE kiki_app LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
  END IF;
END $$;
ALTER ROLE kiki_app PASSWORD :'pw';
SQL

for db in kiki2_dev kiki2_test; do
  psql -d "$db" -q -c "GRANT CONNECT ON DATABASE $db TO kiki_app;"
done
echo "kiki_app role ready"

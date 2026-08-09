#!/usr/bin/env bash
# U8a helper: verify local process can talk to DATABASE_URL (Azure SQL or other).
# Does not require App Service. Requires ODBC Driver 18 when using mssql+pyodbc.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if [[ -f .env ]]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "DATABASE_URL is required" >&2
  exit 1
fi

python - <<'PY'
from sqlalchemy import create_engine, text

from backend.app.config import get_settings

settings = get_settings()
print(f"dialect_hint_mssql={settings.uses_mssql}")
engine = create_engine(settings.database_url, pool_pre_ping=True)
with engine.connect() as connection:
    connection.execute(text("SELECT 1"))
    print(f"ok dialect={connection.dialect.name}")
PY

echo "U8a DB connectivity OK. Next: bash scripts/apply-migrations.sh (or boot API with RUN_DB_STARTUP=true)"

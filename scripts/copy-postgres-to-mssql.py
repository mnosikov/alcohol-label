"""Copy app tables from local Postgres → Azure SQL (DATABASE_URL).

Usage (from repo root, with both DBs reachable):
  .venv/Scripts/python.exe scripts/copy-postgres-to-mssql.py

Optional:
  SOURCE_DATABASE_URL=postgresql+psycopg://label:label@localhost:5432/label
"""

from __future__ import annotations

import json
import os
from pathlib import Path

from sqlalchemy import create_engine, select, text
from sqlalchemy.orm import Session

from backend.app.config import get_settings
from backend.app.db import models as m

# Parent tables first; children after. Wipe in reverse.
COPY_ORDER: list[type] = [
    m.User,
    m.Batch,
    m.LabelCase,
    m.TierEvent,
    m.FieldResultRow,
    m.ProviderUsage,
    m.HumanDecision,
    m.AuditEvent,
    m.VerificationJob,
]

IDENTITY_TABLES = {
    "tier_events",
    "field_results",
    "provider_usage",
    "human_decisions",
    "audit_events",
    "verification_jobs",
}


def _load_dotenv() -> None:
    env_path = Path(".env")
    if not env_path.exists():
        return
    for line in env_path.read_text(encoding="utf-8").splitlines():
        s = line.strip()
        if not s or s.startswith("#") or "=" not in s:
            continue
        key, value = s.split("=", 1)
        os.environ.setdefault(key, value.strip().strip('"').strip("'"))


def _json_safe(value: object) -> object:
    if value is None:
        return None
    if isinstance(value, (dict, list)):
        return value
    if isinstance(value, (str, bytes, bytearray)):
        return json.loads(value)
    return value


def _row_dict(obj: object, columns: list[str]) -> dict[str, object]:
    data: dict[str, object] = {}
    for col in columns:
        value = getattr(obj, col)
        if col in {
            "application_fields",
            "label_images",
            "evidence",
            "payload",
        }:
            value = _json_safe(value)
        data[col] = value
    return data


def main() -> None:
    _load_dotenv()
    get_settings.cache_clear()
    settings = get_settings()
    if not settings.uses_mssql:
        raise SystemExit("DATABASE_URL must be mssql+pyodbc (Azure target)")

    source_url = os.environ.get(
        "SOURCE_DATABASE_URL",
        "postgresql+psycopg://label:label@localhost:5432/label",
    )
    src = create_engine(source_url, pool_pre_ping=True)
    dst = create_engine(settings.database_url, pool_pre_ping=True)

    with src.connect() as conn:
        conn.execute(text("SELECT 1"))
    with dst.connect() as conn:
        conn.execute(text("SELECT 1"))

    # Wipe Azure tables (children first).
    with Session(dst) as session:
        for model in reversed(COPY_ORDER):
            deleted = session.query(model).delete()
            print(f"wipe {model.__tablename__}={deleted}")
        session.commit()

    totals: dict[str, int] = {}
    with Session(src) as source_session, dst.begin() as dst_conn:
        for model in COPY_ORDER:
            table = model.__tablename__
            columns = [c.key for c in model.__table__.columns]
            rows = source_session.scalars(select(model)).all()
            payloads = [_row_dict(row, columns) for row in rows]
            totals[table] = len(payloads)
            if not payloads:
                print(f"copy {table}=0")
                continue

            if table in IDENTITY_TABLES:
                dst_conn.execute(text(f"SET IDENTITY_INSERT {table} ON"))

            dst_conn.execute(model.__table__.insert(), payloads)

            if table in IDENTITY_TABLES:
                dst_conn.execute(text(f"SET IDENTITY_INSERT {table} OFF"))
                max_id = max(int(p["id"]) for p in payloads)  # type: ignore[arg-type]
                dst_conn.execute(
                    text(f"DBCC CHECKIDENT ('{table}', RESEED, {max_id})")
                )

            print(f"copy {table}={len(payloads)}")

    print("done", totals)


if __name__ == "__main__":
    main()

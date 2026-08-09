"""Copy app tables into a PostgreSQL DATABASE_URL (e.g. local → RDS).

Usage (from repo root, with both DBs reachable):
  .venv/Scripts/python.exe scripts/copy-to-postgres.py

Optional:
  SOURCE_DATABASE_URL=postgresql+psycopg://label:label@localhost:5432/label
  DATABASE_URL=postgresql+psycopg://…@….rds.amazonaws.com:5432/label
"""

from __future__ import annotations

import json
import os
from pathlib import Path

from sqlalchemy import create_engine, select, text
from sqlalchemy.orm import Session

from backend.app.config import get_settings
from backend.app.db import models as m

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
    if settings.uses_mssql or not settings.database_url.startswith("postgresql"):
        raise SystemExit("DATABASE_URL must be postgresql+… (RDS / local Postgres target)")

    source_url = os.environ.get(
        "SOURCE_DATABASE_URL",
        "postgresql+psycopg://label:label@localhost:5432/label",
    )
    if source_url == settings.database_url:
        raise SystemExit("SOURCE_DATABASE_URL must differ from DATABASE_URL")

    src = create_engine(source_url, pool_pre_ping=True)
    dst = create_engine(settings.database_url, pool_pre_ping=True)

    with src.connect() as conn:
        conn.execute(text("SELECT 1"))
    with dst.connect() as conn:
        conn.execute(text("SELECT 1"))

    with Session(dst) as session:
        for model in reversed(COPY_ORDER):
            deleted = session.query(model).delete()
            print(f"wipe {model.__tablename__}={deleted}")
        session.commit()

    totals: dict[str, int] = {}
    with Session(src) as source_session, Session(dst) as dest_session:
        for model in COPY_ORDER:
            table = model.__tablename__
            columns = [c.key for c in model.__table__.columns]
            rows = source_session.scalars(select(model)).all()
            payloads = [_row_dict(row, columns) for row in rows]
            totals[table] = len(payloads)
            if not payloads:
                print(f"copy {table}=0")
                continue

            dest_session.execute(model.__table__.insert(), payloads)
            dest_session.commit()

            if table in IDENTITY_TABLES:
                max_id = max(int(p["id"]) for p in payloads)  # type: ignore[arg-type]
                dest_session.execute(
                    text(
                        f"SELECT setval(pg_get_serial_sequence(:table_name, 'id'), :max_id, true)"
                    ),
                    {"table_name": table, "max_id": max_id},
                )
                dest_session.commit()

            print(f"copy {table}={len(payloads)}")

    print("done", totals)


if __name__ == "__main__":
    main()

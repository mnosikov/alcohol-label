from sqlalchemy import inspect, text
from sqlalchemy.engine import Connection, Engine

from backend.app.db.base import Base
from backend.app.db.session import engine

SCHEMA_LOCK_ID = 740_516_221


def create_schema(schema_engine: Engine = engine) -> None:
    """Create ORM tables (PG advisory lock; MSSQL/SQLite single-writer create_all)."""
    dialect = schema_engine.dialect.name
    if dialect == "postgresql":
        _create_schema_with_pg_lock(schema_engine)
        return

    # Azure SQL / local MSSQL / SQLite: F1 and sandbox are single-writer; no PG advisory lock.
    Base.metadata.create_all(schema_engine)
    with schema_engine.begin() as connection:
        _ensure_case_label_images_column(connection)


def _create_schema_with_pg_lock(schema_engine: Engine) -> None:
    with schema_engine.begin() as connection:
        connection.execute(text("SELECT pg_advisory_lock(:lock_id)"), {"lock_id": SCHEMA_LOCK_ID})
        try:
            Base.metadata.create_all(connection)
            _ensure_case_label_images_column(connection)
        finally:
            connection.execute(
                text("SELECT pg_advisory_unlock(:lock_id)"),
                {"lock_id": SCHEMA_LOCK_ID},
            )


def _ensure_case_label_images_column(connection: Connection) -> None:
    inspector = inspect(connection)
    if "cases" not in inspector.get_table_names():
        return
    columns = {column["name"] for column in inspector.get_columns("cases")}
    if "label_images" in columns:
        return
    if connection.dialect.name == "mssql":
        connection.execute(text("ALTER TABLE cases ADD label_images NVARCHAR(MAX) NULL"))
    else:
        connection.execute(text("ALTER TABLE cases ADD COLUMN label_images JSON"))

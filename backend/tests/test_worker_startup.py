from sqlalchemy import create_engine, inspect, text
from sqlalchemy.pool import StaticPool

from backend.app.db.base import Base
from backend.app.db.startup import create_schema


def test_create_schema_creates_verification_jobs_table() -> None:
    test_engine = create_engine(
        "sqlite+pysqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    create_schema(test_engine)

    assert "verification_jobs" in inspect(test_engine).get_table_names()
    Base.metadata.drop_all(test_engine)


def test_create_schema_adds_missing_label_images_column() -> None:
    test_engine = create_engine(
        "sqlite+pysqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    with test_engine.begin() as connection:
        connection.execute(
            text(
                "CREATE TABLE cases ("
                "id VARCHAR NOT NULL PRIMARY KEY, "
                "source VARCHAR NOT NULL, "
                "status VARCHAR NOT NULL, "
                "application_fields JSON NOT NULL, "
                "image_sha256 VARCHAR NOT NULL, "
                "image_path VARCHAR NOT NULL, "
                "created_at DATETIME NOT NULL, "
                "updated_at DATETIME NOT NULL"
                ")"
            )
        )

    create_schema(test_engine)

    columns = {column["name"] for column in inspect(test_engine).get_columns("cases")}
    assert "label_images" in columns
    Base.metadata.drop_all(test_engine)

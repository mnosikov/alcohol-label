from backend.app.config import Settings


def test_settings_detects_mssql_url() -> None:
    settings = Settings(
        database_url=(
            "mssql+pyodbc://user:pass@server.database.windows.net:1433/label"
            "?driver=ODBC+Driver+18+for+SQL+Server"
        )
    )
    assert settings.uses_mssql is True


def test_settings_postgres_url_is_not_mssql() -> None:
    settings = Settings(database_url="postgresql+psycopg://label:label@localhost/label")
    assert settings.uses_mssql is False

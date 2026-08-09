import json
from base64 import b64encode

from itsdangerous import TimestampSigner

from backend.app.auth.users import upsert_google_user
from backend.app.config import Settings
from backend.app.db.models import User
from backend.app.main import settings as boot_settings
from backend.tests.conftest import make_png_bytes


def _session_cookie(data: dict[str, object]) -> str:
    signer = TimestampSigner(str(boot_settings.session_secret))
    payload = b64encode(json.dumps(data).encode("utf-8"))
    return signer.sign(payload).decode("utf-8")


def test_upsert_google_user_creates_and_updates() -> None:
    from sqlalchemy import create_engine
    from sqlalchemy.orm import Session
    from sqlalchemy.pool import StaticPool

    from backend.app.db.base import Base

    engine = create_engine(
        "sqlite+pysqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)

    with Session(engine) as session:
        user = upsert_google_user(
            session,
            {
                "sub": "google-1",
                "email": "one@example.com",
                "name": "One",
                "picture": "https://example.com/1.png",
            },
        )
        assert user.google_sub == "google-1"
        assert user.email == "one@example.com"

        updated = upsert_google_user(
            session,
            {
                "sub": "google-1",
                "email": "one-updated@example.com",
                "name": "One Updated",
                "picture": "https://example.com/1b.png",
            },
        )
        assert updated.id == user.id
        assert updated.email == "one-updated@example.com"
        assert updated.name == "One Updated"
        assert session.query(User).count() == 1


def test_auth_me_unconfigured(client) -> None:
    response = client.get("/api/auth/me")
    assert response.status_code == 200
    payload = response.json()
    assert payload["authenticated"] is False
    assert payload["auth_required"] is False


def test_auth_login_unconfigured(client) -> None:
    response = client.get("/api/auth/login", follow_redirects=False)
    assert response.status_code == 503


def test_config_exposes_auth_flags(client) -> None:
    response = client.get("/api/config")
    assert response.status_code == 200
    payload = response.json()
    assert payload["google_oauth_configured"] is False
    assert payload["auth_required"] is False
    assert "review_token_required" in payload


def test_auth_required_when_google_configured() -> None:
    settings = Settings(
        google_client_id="client-id",
        google_client_secret="client-secret",
    )
    assert settings.google_oauth_configured is True
    assert settings.auth_required is True


def test_api_requires_auth_when_oauth_configured(auth_client) -> None:
    client, _settings, _session = auth_client

    response = client.get("/api/cases")

    assert response.status_code == 401
    assert response.json()["detail"] == "Authentication required"


def test_config_remains_public_when_oauth_configured(auth_client) -> None:
    client, _settings, _session = auth_client

    response = client.get("/api/config")

    assert response.status_code == 200
    assert response.json()["auth_required"] is True
    assert response.json()["google_oauth_configured"] is True


def test_session_cookie_allows_api_access(auth_client) -> None:
    client, _settings, session = auth_client
    user = upsert_google_user(
        session,
        {"sub": "google-auth-1", "email": "auth@example.com", "name": "Auth User"},
    )
    client.cookies.set("session", _session_cookie({"user_id": user.id}))

    response = client.get("/api/cases")

    assert response.status_code == 200
    assert "items" in response.json()


def test_me_returns_user_when_session_present(auth_client) -> None:
    client, _settings, session = auth_client
    user = upsert_google_user(
        session,
        {"sub": "google-auth-2", "email": "me@example.com", "name": "Me User"},
    )
    client.cookies.set("session", _session_cookie({"user_id": user.id}))

    response = client.get("/api/auth/me")

    assert response.status_code == 200
    payload = response.json()
    assert payload["authenticated"] is True
    assert payload["user"]["email"] == "me@example.com"
    assert payload["user"]["id"] == user.id


def test_human_decision_stores_session_user(auth_client) -> None:
    client, _settings, session = auth_client
    user = upsert_google_user(
        session,
        {"sub": "google-auth-3", "email": "decide@example.com", "name": "Decide User"},
    )
    client.cookies.set("session", _session_cookie({"user_id": user.id}))

    create = client.post(
        "/api/cases",
        data={
            "brand_name": "AUTH BRAND",
            "class_type": "Beer",
            "alcohol_content": "5%",
            "net_contents": "12 fl oz",
            "applicant_name_address": "Auth Brewing, Portland, OR",
            "source_of_product": "Domestic",
        },
        files={"image": ("label.png", make_png_bytes(), "image/png")},
    )
    assert create.status_code == 201
    case_id = create.json()["id"]

    response = client.post(
        f"/api/cases/{case_id}/human-decision",
        json={"decision": "approved", "note": "Looks good"},
    )
    assert response.status_code == 200

    from backend.app.db.models import HumanDecision

    decision = session.query(HumanDecision).filter_by(case_id=case_id).one()
    assert decision.user_id == user.id
    assert decision.reviewer_label == "Decide User"

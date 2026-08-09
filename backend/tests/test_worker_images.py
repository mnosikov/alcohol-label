from pathlib import Path
from urllib.request import Request

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from backend.app.config import Settings
from backend.app.db.base import Base
from backend.app.db.models import LabelCase
from backend.app.db.session import get_session
from backend.app.main import app
from backend.app.worker_images import resolve_verification_image, verification_image_path_from_case
from backend.tests.conftest import make_png_bytes


def test_verification_image_path_prefers_verification_asset() -> None:
    case = LabelCase(
        id="c1",
        source="single_upload",
        status="queued",
        application_fields={},
        image_sha256="x",
        image_path="/tmp/front.png",
        label_images=[
            {"key": "front", "path": "/tmp/front.png"},
            {"key": "verification", "role": "verification", "path": "/tmp/combined.png"},
        ],
    )
    assert verification_image_path_from_case(case) == "/tmp/combined.png"


def test_resolve_verification_image_uses_local_file(tmp_path: Path) -> None:
    image = tmp_path / "label.png"
    image.write_bytes(make_png_bytes())
    case = LabelCase(
        id="c1",
        source="single_upload",
        status="queued",
        application_fields={},
        image_sha256="x",
        image_path=str(image),
    )
    settings = Settings(database_url="sqlite+pysqlite://", upload_dir=tmp_path / "uploads")
    assert resolve_verification_image(case, settings) == image


def test_resolve_verification_image_fetches_when_missing(monkeypatch, tmp_path: Path) -> None:
    png = make_png_bytes()
    case = LabelCase(
        id="case-remote",
        source="single_upload",
        status="queued",
        application_fields={},
        image_sha256="x",
        image_path=str(tmp_path / "missing" / "label.png"),
    )
    settings = Settings(
        database_url="sqlite+pysqlite://",
        upload_dir=tmp_path / "uploads",
        worker_api_base_url="https://app.example.test",
        worker_token="worker-secret",
    )

    class Headers(dict):
        def get_content_type(self) -> str:
            return "image/png"

    class FakeResponse:
        def __init__(self) -> None:
            self.headers = Headers({"Content-Type": "image/png"})

        def read(self) -> bytes:
            return png

        def __enter__(self) -> "FakeResponse":
            return self

        def __exit__(self, *args: object) -> None:
            return None

    response = FakeResponse()

    def fake_urlopen(request: Request, timeout: float = 60):
        header_map = {key.lower(): value for key, value in request.header_items()}
        assert header_map.get("x-worker-token") == "worker-secret"
        assert "case-remote" in request.full_url
        return response

    monkeypatch.setattr("backend.app.worker_images.urlopen", fake_urlopen)

    resolved = resolve_verification_image(case, settings)
    assert resolved.exists()
    assert resolved.read_bytes() == png


def test_worker_token_allows_case_image_when_oauth_required(
    tmp_path: Path,
) -> None:
    engine = create_engine(
        "sqlite+pysqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    upload_dir = tmp_path / "uploads"
    upload_dir.mkdir()
    image_path = upload_dir / "label.png"
    image_path.write_bytes(make_png_bytes())

    with Session(engine) as session:
        session.add(
            LabelCase(
                id="case-img",
                source="single_upload",
                status="queued",
                application_fields={
                    "brand_name": "Brand",
                    "class_type": "Beer",
                    "alcohol_content": "5%",
                    "net_contents": "12 oz",
                },
                image_sha256="sha",
                image_path=str(image_path),
            )
        )
        session.commit()

    settings = Settings(
        database_url="sqlite+pysqlite://",
        upload_dir=upload_dir,
        google_client_id="cid",
        google_client_secret="secret",
        worker_token="worker-secret",
        run_db_startup=False,
    )

    def override_session():
        with Session(engine) as session:
            yield session

    from backend.app.config import get_settings

    app.dependency_overrides[get_session] = override_session
    app.dependency_overrides[get_settings] = lambda: settings
    try:
        with TestClient(app) as client:
            denied = client.get("/api/cases/case-img/image")
            assert denied.status_code == 401

            allowed = client.get(
                "/api/cases/case-img/image",
                headers={"X-Worker-Token": "worker-secret"},
            )
            assert allowed.status_code == 200
            assert allowed.content == image_path.read_bytes()
    finally:
        app.dependency_overrides.clear()
        Base.metadata.drop_all(engine)


def test_resolve_verification_image_requires_bridge_when_missing(tmp_path: Path) -> None:
    case = LabelCase(
        id="c1",
        source="single_upload",
        status="queued",
        application_fields={},
        image_sha256="x",
        image_path=str(tmp_path / "nope.png"),
    )
    settings = Settings(database_url="sqlite+pysqlite://", upload_dir=tmp_path / "uploads")
    with pytest.raises(FileNotFoundError):
        resolve_verification_image(case, settings)

from pathlib import Path

import pytest

from backend.app.storage import resolve_stored_image_path


def test_resolve_stored_image_path_uses_existing_absolute(tmp_path: Path) -> None:
    upload_dir = tmp_path / "uploads"
    upload_dir.mkdir()
    image = upload_dir / "ab" / "abc.png"
    image.parent.mkdir()
    image.write_bytes(b"x")

    assert resolve_stored_image_path(str(image), upload_dir) == image.resolve()


def test_resolve_stored_image_path_remaps_foreign_absolute(tmp_path: Path) -> None:
    upload_dir = tmp_path / "uploads"
    digest = "aa" + ("b" * 62)
    image = upload_dir / "aa" / f"{digest}.jpg"
    image.parent.mkdir(parents=True)
    image.write_bytes(b"jpeg")

    foreign = f"C:/other-host/data/uploads/aa/{digest}.jpg"
    assert not Path(foreign).exists()
    assert resolve_stored_image_path(foreign, upload_dir) == image.resolve()


def test_resolve_stored_image_path_missing_raises(tmp_path: Path) -> None:
    upload_dir = tmp_path / "uploads"
    upload_dir.mkdir()
    with pytest.raises(FileNotFoundError):
        resolve_stored_image_path("C:/nowhere/uploads/ab/missing.jpg", upload_dir)


def test_resolve_stored_image_path_checks_seed_dir(tmp_path: Path) -> None:
    live = tmp_path / "live"
    seed = tmp_path / "seed"
    live.mkdir()
    digest = "cc" + ("d" * 62)
    image = seed / "cc" / f"{digest}.jpg"
    image.parent.mkdir(parents=True)
    image.write_bytes(b"jpeg")
    foreign = f"C:/other-host/data/uploads/cc/{digest}.jpg"
    assert resolve_stored_image_path(foreign, live, seed) == image.resolve()

"""Resolve verification images for the worker (local disk or remote API fetch)."""

from __future__ import annotations

from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from backend.app.config import Settings
from backend.app.db.models import LabelCase
from backend.app.storage import save_image_bytes, resolve_stored_image_path


def verification_image_path_from_case(case: LabelCase) -> str:
    for asset in case.label_images or []:
        if asset.get("role") == "verification" and asset.get("path"):
            return str(asset["path"])
        if asset.get("key") == "verification" and asset.get("path"):
            return str(asset["path"])
    return case.image_path


def resolve_verification_image(case: LabelCase, settings: Settings) -> Path:
    """Return a local Path the pipeline can open.

    When the DB path is missing (API uploaded on App Service; worker is local),
    fetch via WORKER_API_BASE_URL + X-Worker-Token and cache under UPLOAD_DIR.
    """
    stored = verification_image_path_from_case(case)
    roots = [settings.upload_dir]
    if settings.seed_upload_dir is not None:
        roots.append(settings.seed_upload_dir)
    try:
        return resolve_stored_image_path(stored, *roots)
    except FileNotFoundError:
        pass

    if not settings.worker_api_base_url or not settings.worker_token:
        raise FileNotFoundError(
            f"Verification image missing at {stored} and WORKER_API_BASE_URL/WORKER_TOKEN unset"
        )

    image_key = _preferred_image_key(case)
    base = settings.worker_api_base_url.rstrip("/")
    url = f"{base}/api/cases/{case.id}/image"
    if image_key:
        url = f"{url}?image_key={image_key}"

    request = Request(
        url,
        headers={"X-Worker-Token": settings.worker_token},
        method="GET",
    )
    try:
        with urlopen(request, timeout=60) as response:  # noqa: S310 - operator-controlled base URL
            content_type = response.headers.get_content_type() or "image/png"
            content = response.read()
    except HTTPError as exc:
        raise FileNotFoundError(
            f"Worker image fetch failed for case {case.id}: HTTP {exc.code}"
        ) from exc
    except URLError as exc:
        raise FileNotFoundError(
            f"Worker image fetch failed for case {case.id}: {exc.reason}"
        ) from exc

    if content_type not in {"image/png", "image/jpeg", "image/webp"}:
        # App may return octet-stream; sniff from magic / default png
        content_type = "image/png"
        if content[:3] == b"\xff\xd8\xff":
            content_type = "image/jpeg"
        elif content[:4] == b"RIFF":
            content_type = "image/webp"

    _digest, path = save_image_bytes(
        settings.upload_dir,
        Path(stored).name or f"{case.id}.png",
        content,
        content_type,
    )
    return Path(path)


def _preferred_image_key(case: LabelCase) -> str | None:
    for asset in case.label_images or []:
        if asset.get("role") == "verification" or asset.get("key") == "verification":
            return "verification"
    return None

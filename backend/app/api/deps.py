import re
from typing import Annotated

from fastapi import Depends, Header, HTTPException, Request
from sqlalchemy.orm import Session

from backend.app.config import Settings, get_settings
from backend.app.db.models import User
from backend.app.db.session import get_session

SettingsDep = Annotated[Settings, Depends(get_settings)]
SessionDep = Annotated[Session, Depends(get_session)]
ReviewTokenHeader = Annotated[str | None, Header()]

_PUBLIC_API_PATHS = {"/api/config"}
_CASE_IMAGE_PATH = re.compile(r"^/api/cases/[^/]+/image$")


def require_review_token(
    settings: SettingsDep,
    x_review_token: ReviewTokenHeader = None,
) -> None:
    if settings.review_token_required and x_review_token != settings.review_token:
        raise HTTPException(status_code=401, detail="Review token required")


def get_current_user(
    request: Request,
    session: SessionDep,
    settings: SettingsDep,
) -> User | None:
    if not settings.auth_required:
        return None
    user_id = request.session.get("user_id")
    if not user_id:
        return None
    return session.get(User, user_id)


def require_user(
    request: Request,
    session: SessionDep,
    settings: SettingsDep,
) -> User:
    if not settings.auth_required:
        raise HTTPException(status_code=503, detail="Google OAuth is not configured")
    user = get_current_user(request, session, settings)
    if user is None:
        raise HTTPException(status_code=401, detail="Authentication required")
    return user


def _worker_image_fetch_allowed(request: Request, settings: Settings) -> bool:
    """Local worker may GET case images with a shared token (Azure free-sandbox bridge)."""
    if not settings.worker_token:
        return False
    if request.method != "GET":
        return False
    if not _CASE_IMAGE_PATH.match(request.url.path):
        return False
    return request.headers.get("x-worker-token") == settings.worker_token


def enforce_api_auth(
    request: Request,
    session: SessionDep,
    settings: SettingsDep,
) -> None:
    """When Google OAuth is configured, require a session for API routes (OQ1)."""
    if not settings.auth_required:
        return
    if request.url.path in _PUBLIC_API_PATHS:
        return
    if _worker_image_fetch_allowed(request, settings):
        return
    if get_current_user(request, session, settings) is None:
        raise HTTPException(status_code=401, detail="Authentication required")


def require_review_access(
    request: Request,
    session: SessionDep,
    settings: SettingsDep,
    x_review_token: ReviewTokenHeader = None,
) -> User | None:
    """Google session when OAuth is on; otherwise legacy review-token gate."""
    if settings.auth_required:
        return require_user(request, session, settings)
    require_review_token(settings, x_review_token)
    return None


CurrentUserDep = Annotated[User, Depends(require_user)]
OptionalUserDep = Annotated[User | None, Depends(get_current_user)]
ReviewTokenDep = Annotated[None, Depends(require_review_token)]
ReviewAccessDep = Annotated[User | None, Depends(require_review_access)]
ApiAuthDep = Annotated[None, Depends(enforce_api_auth)]

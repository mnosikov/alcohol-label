from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session

from backend.app.auth.users import upsert_google_user
from backend.app.config import Settings, get_settings
from backend.app.db.models import User
from backend.app.db.session import get_session

router = APIRouter(prefix="/api/auth", tags=["auth"])

SettingsDep = Annotated[Settings, Depends(get_settings)]
SessionDep = Annotated[Session, Depends(get_session)]


def _oauth_client(request: Request, settings: Settings):
    oauth = getattr(request.app.state, "oauth", None)
    if oauth is None or not settings.google_oauth_configured:
        raise HTTPException(status_code=503, detail="Google OAuth is not configured")
    return oauth.google


@router.get("/login")
async def login(request: Request, settings: SettingsDep):
    client = _oauth_client(request, settings)
    redirect_uri = f"{settings.oauth_redirect_base_url.rstrip('/')}/api/auth/callback"
    return await client.authorize_redirect(request, redirect_uri)


@router.get("/callback")
async def auth_callback(request: Request, session: SessionDep, settings: SettingsDep):
    client = _oauth_client(request, settings)
    token = await client.authorize_access_token(request)
    claims = token.get("userinfo")
    if not claims:
        claims = await client.userinfo(token=token)
    if not claims or "sub" not in claims:
        raise HTTPException(status_code=400, detail="Google did not return user claims")

    user = upsert_google_user(session, dict(claims))
    request.session["user_id"] = user.id
    return RedirectResponse(url="/", status_code=302)


@router.post("/logout")
async def logout(request: Request) -> dict[str, bool]:
    request.session.clear()
    return {"ok": True}


@router.get("/me")
def me(request: Request, session: SessionDep, settings: SettingsDep) -> dict[str, object]:
    if not settings.google_oauth_configured:
        return {"authenticated": False, "auth_required": False, "user": None}

    user_id = request.session.get("user_id")
    if not user_id:
        return {"authenticated": False, "auth_required": True, "user": None}

    user = session.get(User, user_id)
    if user is None:
        request.session.clear()
        return {"authenticated": False, "auth_required": True, "user": None}

    return {
        "authenticated": True,
        "auth_required": True,
        "user": {
            "id": user.id,
            "email": user.email,
            "name": user.name,
            "picture_url": user.picture_url,
        },
    }

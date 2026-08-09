from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.app.db.models import User


def upsert_google_user(session: Session, claims: dict[str, Any]) -> User:
    google_sub = str(claims["sub"])
    email = str(claims.get("email") or "")
    name = claims.get("name")
    picture = claims.get("picture")

    user = session.scalar(select(User).where(User.google_sub == google_sub))
    if user is None:
        user = User(
            google_sub=google_sub,
            email=email,
            name=name,
            picture_url=picture,
        )
        session.add(user)
    else:
        user.email = email or user.email
        user.name = name or user.name
        user.picture_url = picture or user.picture_url

    session.commit()
    session.refresh(user)
    return user

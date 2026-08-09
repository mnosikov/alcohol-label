from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from authlib.integrations.starlette_client import OAuth
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from starlette.middleware.sessions import SessionMiddleware

from backend.app.api.auth_routes import router as auth_router
from backend.app.api.routes import router
from backend.app.config import get_settings
from backend.app.db.session import SessionLocal
from backend.app.db.startup import create_schema
from backend.app.seed import seed_demo_cases

settings = get_settings()


def prepare_database() -> None:
    if not settings.run_db_startup:
        return
    create_schema()
    if settings.seed_demo_data:
        with SessionLocal() as session:
            seed_demo_cases(session, settings.upload_dir)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    prepare_database()
    oauth = OAuth()
    if settings.google_oauth_configured:
        oauth.register(
            name="google",
            client_id=settings.google_client_id,
            client_secret=settings.google_client_secret,
            server_metadata_url="https://accounts.google.com/.well-known/openid-configuration",
            client_kwargs={"scope": "openid email profile"},
        )
    app.state.oauth = oauth
    yield


app = FastAPI(title="Alcohol Label Verifier", lifespan=lifespan)
app.add_middleware(
    SessionMiddleware,
    secret_key=settings.session_secret,
    same_site="lax",
    https_only=settings.oauth_redirect_base_url.startswith("https://"),
)
app.include_router(auth_router)
app.include_router(router)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"service": settings.app_name, "status": "ok"}


if settings.static_dir.exists():
    app.mount("/", StaticFiles(directory=settings.static_dir, html=True), name="frontend")

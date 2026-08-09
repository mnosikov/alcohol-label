FROM node:22-bookworm AS frontend-build
WORKDIR /app/frontend
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
COPY frontend/package.json frontend/pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY frontend/ ./
RUN pnpm run build

FROM python:3.12-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
ENV ACCEPT_EULA=Y
WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    curl \
    gnupg \
    apt-transport-https \
    tesseract-ocr \
    unixodbc \
  && curl -fsSL https://packages.microsoft.com/keys/microsoft.asc \
    | gpg --dearmor -o /usr/share/keyrings/microsoft-prod.gpg \
  && echo "deb [arch=amd64 signed-by=/usr/share/keyrings/microsoft-prod.gpg] https://packages.microsoft.com/debian/12/prod bookworm main" \
    > /etc/apt/sources.list.d/mssql-release.list \
  && apt-get update \
  && apt-get install -y --no-install-recommends msodbcsql18 \
  && rm -rf /var/lib/apt/lists/*

COPY pyproject.toml ./
COPY backend/__init__.py ./backend/__init__.py
COPY backend/app ./backend/app
COPY backend/migrations ./backend/migrations
COPY alembic.ini ./
RUN pip install --no-cache-dir ".[mssql]"
COPY --from=frontend-build /app/frontend/dist ./frontend/dist
# Seed migrated sandbox images (App Service /home is a mount and hides image /home contents).
COPY data/uploads /app/seed-uploads
RUN mkdir -p /data/uploads /home/uploads
EXPOSE 8000
CMD ["uvicorn", "backend.app.main:app", "--host", "0.0.0.0", "--port", "8000"]

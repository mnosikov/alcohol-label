# Azure free-sandbox implementation

Checklist for free-tier Azure (App Service **F1** + Azure SQL + **local worker**). Aligns with settled plan OQ3–OQ5 / U7–U8 in [`plan.md`](../plan.md).

## Target architecture

```text
Browser → App Service F1 (API + UI) → Azure SQL
                ↑                         ↑
         GET case image (worker token)    │
                │                         │
         Local worker ────────────────────┘
```

- **Azure SQL** — shared DB for API + worker
- **App Service F1** — API + static UI only (`*.azurewebsites.net`)
- **Your PC** — verification worker (and optional local API)
- **Uploads** live on App Service disk; the local worker fetches images over HTTPS with `X-Worker-Token` when the local path is missing

Do **not** run the worker on F1 (no Always On).

---

## Phase 0 — Portal (you)

Keep names/passwords out of git.

### 0.1 Subscription + region

- [ ] Portal → **Subscriptions** → free/trial sub active
- [ ] Pick **one region** for all resources (e.g. East US)

### 0.2 Resource group

- [ ] **Resource groups** → Create → `rg-label-sandbox` (same region)

### 0.3 Azure SQL

- [ ] Create **SQL database** (Free offer if shown; else cheapest serverless/Basic)
- [ ] New **SQL server**: `sql-label-sandbox-<unique>`, SQL auth, strong password
- [ ] Networking: selected networks + **Add current client IP**
- [ ] Database name: `label` (or note yours)
- [ ] Build URL (URL-encode password special chars):

```text
mssql+pyodbc://USER:PASSWORD@SERVER.database.windows.net:1433/label?driver=ODBC+Driver+18+for+SQL+Server&Encrypt=yes&TrustServerCertificate=no
```

On Windows, if only **ODBC Driver 17** is installed, use `ODBC+Driver+17+for+SQL+Server` in the URL (Docker/App Service still use 18).

Prefer a **contained DB user** (not the server admin email) — email-style logins break URL parsing (`@` / `.`). Password must not contain the username (Azure SQL policy).

ORM `String` columns used as PK/index **must** have explicit lengths — MSSQL maps unbounded `String` to `VARCHAR(max)`, which cannot be keyed/indexed.

### 0.4 App Service (API)

Can wait until after local-against-SQL proof.

- [ ] **Web App** → `app-label-sandbox-<unique>` → `https://….azurewebsites.net`
- [ ] Linux + **Container** preferred (repo has `Dockerfile`)
- [ ] Plan: **Free F1**
- [ ] Resource group: `rg-label-sandbox`

### 0.5 Google OAuth redirect

- [ ] Add redirect URI: `https://<your-app>.azurewebsites.net/api/auth/callback`
- [ ] Keep `http://localhost:8000/api/auth/callback` for local

### 0.6 Hand off to implementer

- Resource group name
- SQL FQDN, DB name, SQL user/password
- App Service hostname
- Confirmation Google redirect URI added

---

## Phase 1 — MSSQL port (repo)

Already implemented in-tree:

- `pyodbc` via optional extra `.[mssql]`
- `DATABASE_URL` with `mssql+pyodbc://…`
- Schema startup uses `sp_getapplock` on MSSQL (Postgres advisory lock retained if still on PG)
- `alembic.ini` + `scripts/apply-migrations.sh`
- ODBC Driver 18 documented below and installed in Docker

### ODBC Driver 18 (local machine)

**Windows:** install [ODBC Driver 18 for SQL Server](https://learn.microsoft.com/en-us/sql/connect/odbc/download-odbc-driver-for-sql-server).

**Linux (Debian/Ubuntu):** follow Microsoft’s package repo for `msodbcsql18` + `unixodbc`.

```bash
pip install -e ".[dev,mssql]"
```

### Apply schema

```bash
# Uses DATABASE_URL from .env
bash scripts/apply-migrations.sh
# or rely on RUN_DB_STARTUP=true (create_all + column ensure) on API/worker boot
```

---

## Phase 2 — U8a: Local API + worker → Azure SQL

- [x] SQL firewall allows your current IP
- [x] Local `.env` points at Azure SQL (`mssql+pyodbc`, Driver 17 on this Windows box / 18 in Docker)
- [x] Schema applied (`create_all` / Alembic stamped `0003_add_users`)
- [x] API + worker locally against shared `UPLOAD_DIR`
- [x] Smoke: health, auth gate (401), session upload, worker completes job, decision has `user_id`

Notes: set `OCR_ENABLED=false` if Tesseract isn’t on PATH (noop OCR still exercises SQL + worker). Real Google login in the browser is optional once forged-session smoke passes.

---

## Phase 3 — U8b: App Service F1 + local worker bridge

### Deployed (sandbox)

- App: `https://app-label-sandbox-01-bxamhhgchdezb4b2.centralus-01.azurewebsites.net`
- ACR: `acrlabelsandbox01.azurecr.io` (local `docker build` + push — **ACR Tasks blocked** on this subscription)
- App settings set (DB Driver 18, OAuth, `WORKER_TOKEN`, `/home/uploads`, `WEBSITES_PORT=8000`)
- Local `.env`: `WORKER_API_BASE_URL` + `WORKER_TOKEN` for image fetch bridge
- Smoke: `/api/health` ok, auth required, `/api/cases` 401, `/api/auth/login` 302

**Image caveat:** cases migrated from Postgres still have Windows `image_path`s. App Service remaps those under `SEED_UPLOAD_DIR=/app/seed-uploads` (baked into the container) and live `UPLOAD_DIR=/home/uploads` for new uploads. Kudu ZIP sync to `/home` was blocked (SCM basic auth 401) on this subscription.

### App Service settings

| Setting | Value |
|---------|--------|
| `DATABASE_URL` | Azure SQL URL |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | same as local |
| `SESSION_SECRET` | new long random |
| `OAUTH_REDIRECT_BASE_URL` | `https://<app>.azurewebsites.net` |
| `PUBLIC_REVIEW_ENABLED` | `false` |
| `UPLOAD_DIR` | `/home/uploads` |
| `STATIC_DIR` | `/app/frontend/dist` |
| `WORKER_TOKEN` | long random shared with local worker |
| Vision/OCR keys | as needed |

SQL firewall: enable **Allow Azure services** and/or App outbound IPs.

### Local worker `.env` (against cloud uploads)

```env
DATABASE_URL=<same Azure SQL URL>
UPLOAD_DIR=./data/uploads
WORKER_API_BASE_URL=https://<app>.azurewebsites.net
WORKER_TOKEN=<same as App Service>
RUN_DB_STARTUP=false
```

### Deploy

```bash
# ACR Tasks may be blocked on free subs — prefer local docker build+push, then:
# Requires Azure CLI logged in + vars set — see script header
bash scripts/deploy-azure-appservice.sh
```

Or GitHub Actions: `.github/workflows/deploy-azure.yml` (`workflow_dispatch`).

### Smoke

```bash
BASE_URL=https://<app>.azurewebsites.net bash scripts/smoke-azure.sh
```

Then: Sign in with Google → upload → local worker completes job → decision in UI.

---

## Phase 4 — Docs / CI

- Primary sandbox path: this doc
- VPS notes archived under [`docs/archive/vps/`](archive/vps/)
- CI still runs pytest + frontend; Azure deploy is manual `workflow_dispatch`

---

## Out of scope (until leaving F1)

- Custom domain `label.af5.org` (needs B1+)
- Azure Files / Blob
- Worker hosted in Azure

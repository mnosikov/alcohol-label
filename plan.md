---
title: Azure MSSQL + Google OAuth + USWDS rework
date: 2026-08-07
artifact_contract: ce-unified-plan/v1
artifact_readiness: implementation-ready
product_contract_source: rework.md
execution: code
branch: oauth
origin: rework.md
checkpoint: checkpoint/pre-changes-2026-08-07
---

# Azure MSSQL + Google OAuth + USWDS rework

## Goal Capsule

Move Alcohol Label Verifier from VPS/Postgres/shared-secret review auth to **Azure App Service + Azure SQL (MSSQL) + Google OAuth**, with a **USWDS-aligned** reviewer console, warmer visual tone, and a real test pyramid — without rewriting the verification pipeline.

Authority: `rework.md` (intent) + this plan (how) + current repo behavior (ground truth).

Stop when: Google sign-in gates the app, decisions bind to real users, Azure App Service + Azure SQL run the stack, USWDS ships as the UI system, and the listed test layers exist and pass in CI.

Non-goals for this plan: rebuilding the OCR/vision/rules pipeline, marketing landing pages, multi-tenant agency IAM, or keeping passport.js as a Node auth server.

---

## Product Contract

### Problem frame

Today the app is a production-shaped FastAPI + React reviewer console on Docker/Postgres/VPS with optional `REVIEW_TOKEN` / public-demo bypass. That does not match the target: Azure + MSSQL, Google-only identity, USWDS/WAS-shaped security and UI, and stronger automated tests.

### Actors

- Reviewer — Google-authenticated human who uploads labels, reviews queue, records PASS/FAIL decisions
- System/worker — background verification jobs (unchanged product role; new hosting shape)
- Operator — deploys/configures Azure, secrets, OAuth client

### Requirements

- R1. Google OAuth only — no local username/password.
- R2. DB schema supports users (Google subject, email, display name, avatar URL, timestamps) and ties human decisions to that identity.
- R3. AuthN/AuthZ follow practical WAS-aligned patterns: HTTPS only, HttpOnly Secure cookies (or equivalent), CSRF protection for cookie sessions, secrets outside source, least-privilege Azure identity where practical.
- R4. UI uses USWDS ([designsystem.digital.gov](https://designsystem.digital.gov/)); warmer tones; still an operational console, not a marketing site.
- R5. Backend data store is Azure SQL / MSSQL-compatible SQLAlchemy.
- R6. Hosting target is Azure App Service (plus supporting Azure resources as needed for worker/uploads).
- R7. Tests: unit tests for business logic, API integration tests, API e2e tests, frontend unit tests.
- R8. Frontend package manager is pnpm; git commits stay descriptive.
- R9. Check off units in this plan as work completes.

### Acceptance examples

- AE1. Unauthenticated browser hits `/` or `/api/cases` → redirected/401; after Google login, queue loads.
- AE2. Human decision stores `user_id` (and denormalized display label) for the Google account, not free-text `demo-agent`.
- AE3. App boots against Azure SQL with Alembic migrations; no Postgres advisory-lock dependency remains.
- AE4. Reviewer screens render USWDS components; custom navy/Inter skin is gone or subordinated to theme tokens.
- AE5. CI runs backend pytest + frontend vitest + API e2e suite; deploy path targets Azure, not VPS SSH.

### Product scope

In:

- Identity, schema, route protection, USWDS UI refresh, MSSQL port, Azure deploy, test expansion, pnpm

Out:

- Pipeline algorithm changes, new vision providers, Beads workflow revival
- Treating VPS as the primary production path after Azure cutover (VPS retained via `checkpoint/pre-changes-2026-08-07` + `oauth`/`main` history; scripts archived in-tree, not deleted from git)

### Settled decisions (from product owner)

- OQ1. **Authz scope — SETTLED:** full app requires Google auth (plan default). Demo via allowlisted accounts, not anonymous upload.
- OQ2. **Design system — SETTLED:** USWDS is source of truth. If wishlist items (Tailwind, shadcn, etc.) contradict USWDS, **ignore the wishlist**. Use **stock USWDS theme** (default primary blue / base gray as on [designsystem.digital.gov](https://designsystem.digital.gov/design-principles/)) — no warm-gold custom palette.
- OQ3. **Worker — SETTLED (free-first):** Free sandbox = **API on App Service F1 only; worker runs locally** against Azure SQL. Paid/credit later = two App Service apps, one plan, same image.
- OQ4. **Uploads — SETTLED (free-first):** Free sandbox = **app local disk** (`UPLOAD_DIR`). Paid later = Azure Files mount on api+worker. Blob adapter deferred.
- OQ5. **DNS — SETTLED (free-first):** Stay on **`*.azurewebsites.net`** while on F1 (custom domain not available). `label.af5.org` only after B1+ upgrade.
- OQ7. **VPS path — SETTLED: archive, do not erase.** Checkpoint tag + branch exist so VPS-era code remains recoverable. In-repo: move primary docs/CI to Azure; keep `scripts/deploy-label-vps.sh` and related notes under an explicit archive section (or `docs/archive/vps/`) rather than deleting history.

### Open questions

Deferred (non-blocking):

- OQ6. Google Workspace domain restriction (`hd=`) for reviewers?

### Azure free-account reality check (context for settled OQ3–OQ5)

Sign up: [Azure free account](https://azure.microsoft.com/en-us/pricing/purchase-options/azure-account) — typically **$200 credit / 30 days** + always-free / 12-month free amounts. After 30 days convert to pay-as-you-go to **keep** free services; no charge if inside free limits. Budgets/alerts day one.

| Piece | Free-friendly option | Hard free-tier limit |
|-------|----------------------|----------------------|
| Azure SQL (MSSQL) | **SQL Database free offer** — 100k vCore-sec/mo, 32 GB; **auto-pause** when limit hit | No SLA; may pause mid-month |
| App Service | **F1 Free** for API learning | No custom domain, no Always On; bad for always-on worker |
| Dual always-on + Files + custom domain | Requires **B1+** or burning trial credit | Not $0 forever |

### Free-sandbox execution sequence (settled)

1. Budget alert on the new subscription.
2. Create **Azure SQL free offer** DB (auto-pause on) — needed at **U7**.
3. Run API+worker **locally** against that SQL.
4. Deploy **API-only** to **F1** on `*.azurewebsites.net` — **U8b**; worker stays local; uploads on app disk.
5. Optional later: short B1 dual-app + Files experiment on credit, then tear down / or upgrade intentionally.

---

## Planning Contract

### Current ground truth (mismatches fixed in this plan)

| Area | Today | Target |
|------|-------|--------|
| Auth | `REVIEW_TOKEN` / `PUBLIC_REVIEW_ENABLED`; `HumanDecision.reviewer_label` string | Google OIDC on FastAPI; `users` table; decisions FK to user |
| Auth lib wishlist | passport.js + JWT | **Reject passport.js** — backend is Python. Prefer **Authlib (or equivalent) Google OIDC + server session cookie**. JWT only if we later split a pure API host; not justified for same-origin SPA+API on App Service |
| DB | Postgres 16 + `psycopg`; `pg_advisory_lock` in startup | Azure SQL + `mssql+pyodbc` (or pymssql if forced); replace advisory lock |
| Deploy | Docker → VPS Traefik / Dokploy via GH Actions SSH | Azure App Service (container or code) + GH Actions Azure login |
| Frontend | npm, custom CSS, no router/query/form libs | pnpm; USWDS; add Router/Query/RHF/Toast as needed for the console |
| Tests | Strong backend pytest (~141); almost no FE/e2e | Keep BE; add Vitest FE; add API e2e (httpx/pytest or Playwright API) |

Key paths: `backend/app/config.py`, `backend/app/api/deps.py`, `backend/app/api/routes.py`, `backend/app/db/models.py`, `backend/app/db/startup.py`, `frontend/src/{App.tsx,api.ts,styles.css}`, `Dockerfile`, `docker-compose*.yml`, `.github/workflows/ci-deploy.yml`, `scripts/deploy-label-vps.sh`.

### Key technical decisions

- KTD1. **Keep FastAPI monolith + React SPA** served together where possible on App Service. Do not introduce a Node auth BFF solely for passport.
- KTD2. **Session cookie auth** (signed server-side session or encrypted cookie with refresh) over bearer JWT for the browser app. CSRF token for state-changing POSTs.
- KTD3. **Sequence risk isolation:** (1) OAuth + User schema on current Postgres locally, (2) USWDS/auth UI, (3) MSSQL dialect + local/Azure SQL, (4) Azure App Service cutover. Avoid changing identity + database + host in one PR.
- KTD4. **pnpm** replaces npm; update Dockerfile + CI cache keys; commit `pnpm-lock.yaml`, remove `package-lock.json`.
- KTD5. **USWDS is source of truth** — ignore Tailwind/shadcn/wishlist items that conflict. Warmer palette via USWDS theme tokens only.
- KTD9. **VPS deploy is archived, not deleted** — checkpoint `checkpoint/pre-changes-2026-08-07` + git history preserve the old path; primary CI/docs target Azure after U8/U9.
- KTD6. **SQLAlchemy JSON** → MSSQL-compatible type (`JSON`/`NVARCHAR(max)` strategy documented in U7); rewrite `pg_advisory_lock` startup to MSSQL-safe migration gate (Alembic-only or sp_getapplock).
- KTD7. **Secrets:** Azure Key Vault / App Service settings for Google client secret, DB URL, OpenAI key; never commit `.env`.
- KTD8. **Test DB:** keep fast SQLite (or local MSSQL in CI later) for unit/API tests; add a marked MSSQL integration job before prod cutover.

### Assumptions

- A1. Google Cloud OAuth client can be created for the chosen redirect URIs (local + Azure).
- A2. Azure subscription exists with rights for App Service, Azure SQL, Storage, (optional) Key Vault.
- A3. Verification pipeline stays functionally the same across the infra move.
- A4. Tesseract remains available in the runtime image used on Azure.

### Execution order

```text
U1 tooling → U2 users/schema → U3 FastAPI Google OAuth → U4 FE auth shell
    → U5 USWDS UI → U6 test pyramid (overlaps U2–U5)
    → U7 MSSQL port → U8 Azure App Service + worker + blob → U9 cutover / VPS archive
```

---

## Implementation Units

Progress: check boxes here as units complete.

### U1. Tooling baseline (pnpm + FE test harness)

- [x] **Goal:** Frontend uses pnpm; Vitest + Testing Library + ESLint scaffold exist without changing product UI yet.
- [x] **Files:** `frontend/package.json`, `frontend/pnpm-lock.yaml`, `Dockerfile`, `.github/workflows/ci-deploy.yml`, `README.md`, `frontend/vitest.config.ts`, `frontend/eslint.config.js`
- [x] **Approach:** Migrate lockfile to pnpm; add vitest/jsdom/@testing-library/react; wire CI `pnpm --dir frontend test` + `lint`; keep build green. Pinned **pnpm@9.15.9** (pnpm 11 blocks esbuild builds without interactive approve).
- [x] **Tests:**
  - [x] Smoke: `pnpm --dir frontend test` runs a trivial render test
  - [x] CI job fails if lockfile missing / npm ci still referenced
- [x] **Depends on:** none

### U2. Users schema + decision identity

- [x] **Goal:** `users` table exists; `human_decisions` reference a user; Alembic migration is reversible.
- [x] **Files:** `backend/app/db/models.py`, `backend/migrations/versions/*`, `backend/app/api/routes.py` (decision write path), `backend/tests/test_*.py`
- [x] **Approach:** Add `User` (`google_sub` unique, email, name, picture_url, created_at/updated_at). Add nullable `user_id` on `HumanDecision`; keep `reviewer_label` denormalized for audit display. Stop accepting anonymous `demo-agent` once OAuth lands (U3).
- [x] **Tests:**
  - [x] Model/migration creates user + FK
  - [x] Decision create with `user_id` persists and denormalizes reviewer label
  - [x] Legacy rows without user remain readable (nullable FK)
- [x] **Depends on:** U1 optional

### U3. Google OAuth on FastAPI (replace review token)

- [x] **Goal:** Google login/logout/session; auth gate when OAuth configured; WAS-minded session cookie (`SameSite=Lax`, Secure on HTTPS).
- [x] **Scaffold + credentials wired:** Authlib Google OIDC routes `/api/auth/login|callback|logout|me`, session cookie middleware, `User` upsert, `enforce_api_auth` when OAuth configured, dual gate `require_review_access`. Local `.env` holds client id/secret + generated `SESSION_SECRET`.
- [x] **Files:** `backend/app/config.py`, `backend/app/api/deps.py`, `backend/app/api/auth_routes.py`, `backend/app/main.py`, `.env.example`, `pyproject.toml`, `backend/tests/test_auth.py`, `backend/tests/conftest.py`
- [x] **Tests:**
  - [x] Unconfigured OAuth → `/api/auth/login` 503; `/api/auth/me` unauthenticated
  - [x] Unauthenticated API → 401 when OAuth configured
  - [x] Session cookie → 200 on `/api/cases` + `/api/auth/me`
  - [x] Human decision stores session `user_id` / denormalized label
  - [ ] CSRF token (deferred; SameSite=Lax same-origin SPA for now)
  - [ ] Fully remove legacy `REVIEW_TOKEN` path (still available when OAuth unset)
- [x] **Depends on:** U2

### U4. Frontend auth shell + client session

- [x] **Goal:** UI knows signed-in user; login/logout; API client sends cookies; remove hardcoded `demo-agent`.
- [x] **Files:** `frontend/src/api.ts`, `frontend/src/App.tsx`, `frontend/src/components/AuthBar.tsx`, `frontend/src/components/AuthBar.test.tsx`, `frontend/src/styles.css`
- [x] **Approach:** `credentials: 'include'` on fetch; `/api/auth/me`; login link → `/api/auth/login`; sign-out via POST logout; gate console when `auth_required`.
- [x] **Tests:**
  - [x] Unit: logged-out shell shows sign-in
  - [x] Unit: logged-in shell shows user + sign out
  - [x] API client no longer sends `reviewer_label: demo-agent`
- [x] **Depends on:** U3
- [ ] **Manual check:** start API locally, hit Sign in with Google (needs redirect URI registered)

### U5. USWDS UI rework (warmer operational console)

- [x] **Goal:** Reviewer console uses USWDS components/tokens; warmer tones; still one composition per major view (queue, case, upload, activity).
- [x] **Files:** `frontend/src/styles.css` (replace/retire), `frontend/src/components/*`, `frontend/index.html`, `frontend/package.json`
- [x] **Approach:** Adopt `@trussworks/react-uswds` + USWDS assets. Map existing screens: queue, case detail (evidence + layers), upload/batch, audit. Warmer palette via CSS variables / USWDS theme customization — avoid purple/AI-default skins. Do **not** introduce shadcn. Add Toastify (or USWDS alerts) for action feedback; React Hook Form on upload forms if it simplifies validation.
- [x] **Tests:**
  - [x] Component unit tests for queue filters / decision form
  - [ ] Visual smoke (manual or screenshot later) — not blocking CI
- [x] **Depends on:** U4 (can stub auth chrome earlier if needed)
- **Notes:** Official packages (`@uswds/uswds`, `@trussworks/react-uswds`) + [blencorp/skills](https://github.com/blencorp/skills) USWDS skill for patterns. Sass entry uses `@use "uswds-core" with (...)` + gold/warm-gray tokens; fonts/img copied into `public/uswds` at build.

### U6. Test pyramid expansion

- [ ] **Goal:** Explicit coverage matching R7 beyond what U2–U5 already added.
- [ ] **Files:** `backend/tests/` (business-logic gaps), `frontend/src/**/*.test.tsx`, new `backend/tests/e2e/` or `tests/e2e/` API flows, CI workflow
- [ ] **Approach:**
  - Business logic: ensure rules/compare/pipeline edge cases remain covered; fill gaps only where auth/MSSQL touch them
  - API integration: existing pytest+httpx style against app fixture
  - API e2e: multi-step flows (login mock → upload → verify → decision) in a dedicated suite
  - FE unit: Vitest for presentational and form logic
- [ ] **Tests:** suite itself is the deliverable; CI must run all four layers (FE unit may be thin initially but non-zero)
- [ ] **Depends on:** U3–U5 in progress; finalize after U5

### U7. MSSQL / Azure SQL port

- [x] **Goal:** App runs on MSSQL locally (Docker or Azure SQL edge) and in Azure SQL; Postgres-only codepaths gone.
- [x] **Files:** `pyproject.toml` (drop/add drivers), `backend/app/config.py`, `backend/app/db/session.py`, `backend/app/db/startup.py`, migrations, `docker-compose.yml`, `.env.example`, docs
- [x] **Approach:** Switch URL dialect to `mssql+pyodbc`; fix JSON columns; replace `pg_advisory_lock`; verify Alembic on MSSQL; update compose to Azure SQL edge or `mcr.microsoft.com/mssql/server` for local. Keep SQLite test fixture if dialect-safe; add optional MSSQL CI job.
- [x] **Tests:**
  - [x] Migration upgrade/downgrade on MSSQL
  - [x] CRUD smoke for cases/decisions/users
  - [x] Worker claim/job loop against MSSQL
  - [x] Existing API suite green on SQLite or MSSQL fixture
- [x] **Depends on:** U2–U3 preferred first (identity schema already present)
- [x] **Notes:** `.[mssql]` extra + ODBC Driver 18; `alembic.ini` + `scripts/apply-migrations.sh`; startup uses unlocked `create_all` on MSSQL (single-writer F1/sandbox). Postgres advisory lock retained only when dialect is postgresql. Live Azure SQL connectivity is operator-run via `scripts/smoke-azure-sql-local.sh`.

### U8. Azure App Service deploy + worker + storage

- [x] **Goal:** Free-sandbox path first, then prod-shaped hosting when leaving F1.
- [x] **Files:** `.github/workflows/*`, lightweight `infra/` (Bicep optional), `Dockerfile`, `scripts/*`, `docs/github-ci-cd.md`, `docs/archive/vps/` pointers
- [x] **Approach (free-first, pending OQ confirm):**
  - U8a: Azure SQL free DB + local api/worker against it
  - U8b: Deploy **API-only** to App Service **F1** on `*.azurewebsites.net`; worker stays local; uploads on app disk
  - U8c (paid/credit): dual App Service apps + Azure Files + (optional) custom domain — prior prod-shaped design
- [x] **Tests:**
  - [x] Free: health + OAuth on azurewebsites.net; upload/decision with local worker
  - [ ] Paid path: dual-role smoke when upgraded
- [x] **Depends on:** U7
- [x] **Notes:** Worker image fetch via `WORKER_API_BASE_URL` + `WORKER_TOKEN`; `scripts/deploy-azure-appservice.sh` + `.github/workflows/deploy-azure.yml`; `docs/azure-free-sandbox.md`. U8c still deferred. Parallel exploratory AWS free sandbox (branch `aws`): RDS Postgres + EB single-instance Docker — see `docs/aws-free-sandbox.md`.

### U9. Cutover + cleanup

- [ ] **Goal:** Primary docs and CI point at Azure; VPS path archived in-tree (not deleted); demo flags clarified; plan checkboxes reflect reality.
- [ ] **Files:** `README.md`, `docs/*`, `docs/archive/vps/` (move or copy VPS notes/scripts references), workflow names
- [ ] **Approach:** Document Google redirect URIs, Azure SQL firewall, App Service settings checklist. Apply settled OQ5 DNS sequence. Archive VPS deploy docs/scripts pointers per OQ7; rely on checkpoint/branch for full rollback. Tag release.
- [ ] **Tests:** final smoke + CI green on `oauth` → PR to `main`
- [ ] **Depends on:** U8

---

## Verification Contract

Local / CI commands (evolve with units):

```bash
# Backend
pytest backend/tests -q
ruff check backend

# Frontend (after U1)
pnpm --dir frontend test
pnpm --dir frontend lint
pnpm --dir frontend build

# Graph freshness after code changes
graphify update .
```

Azure smoke (after U8): health + authenticated happy path script (successor to `scripts/smoke-production.sh`).

Quality gates before merge to `main`:

- Auth cannot be bypassed with `PUBLIC_REVIEW_ENABLED` in Azure profiles
- No secrets in git
- MSSQL migrations apply cleanly on empty database
- USWDS bundle loads; console usable at laptop + narrow widths

---

## Definition of Done

Global:

- [ ] R1–R9 satisfied or explicitly waived in Open Questions with owner note
- [ ] All Implementation Unit checkboxes marked or deferred with reason
- [ ] CI green on Azure-oriented workflow
- [ ] `graphify update .` run after substantial code moves
- [ ] Descriptive commits on `oauth` (pnpm + git as requested)

Per-unit: unit Goal met, listed tests exist and pass, no new Postgres-only or review-token-only dependencies introduced after that unit’s completion.

---

## Appendix

### Wishlist → decision map

| `rework.md` item | Decision |
|------------------|----------|
| Google OAuth, no password | Do (U2–U4) |
| passport.js | **Don't** — use FastAPI OIDC |
| JWT if justified | **Not for v1 browser app** — session cookies; revisit if API is split |
| USWDS | Do (U5) |
| shadcn + Tailwind kit | **Don't** as parallel design system |
| React Router / Query / RHF / Toastify / Icons / ESLint | Adopt selectively in U1/U4/U5 |
| Azure MSSQL | Do (U7) |
| Azure App Service | Do (U8) |
| pnpm + descriptive commits | Do (U1 + process) |
| Unit/integration/e2e/FE tests | Do (U6 + per-unit) |

### Research breadcrumbs

- Current auth: `backend/app/api/deps.py` (`require_review_token`)
- Models: `backend/app/db/models.py` (no User today)
- Deploy: `.github/workflows/ci-deploy.yml`, `scripts/deploy-label-vps.sh`
- USWDS: https://designsystem.digital.gov/ — React: `@trussworks/react-uswds`
- Inventory agent notes from planning session (branch `oauth` @ `460d1e5` baseline / tag `checkpoint/pre-changes-2026-08-07`)
)

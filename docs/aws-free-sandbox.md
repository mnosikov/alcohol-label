# AWS free-sandbox implementation

Checklist for free-tier / Free-plan AWS (**RDS PostgreSQL** + **Elastic Beanstalk** single-instance Docker + **local worker**). Parallel sibling to [`azure-free-sandbox.md`](azure-free-sandbox.md). Azure remains the settled primary path in [`plan.md`](../plan.md); this is an exploratory AWS sandbox on branch `aws`.

## Target architecture

```text
Browser → Elastic Beanstalk (API + UI container) → RDS PostgreSQL
                ↑                                      ↑
         GET case image (worker token)                 │
                │                                      │
         Local worker ─────────────────────────────────┘
```

- **RDS PostgreSQL** — shared DB for API + worker (`db.t3.micro` / `db.t4g.micro`, Single-AZ)
- **Elastic Beanstalk** — API + static UI only; **single instance**, **no load balancer** (avoids ALB cost)
- **ECR** — container image registry
- **Your PC** — verification worker (and optional local API)
- **Uploads** on EB instance disk (`UPLOAD_DIR`); worker fetches missing files over HTTPS with `X-Worker-Token`

Do **not** run the worker on a free micro instance as Always On (same free-first rule as Azure OQ3).

## Free-tier reality

| Account age | What you get |
|-------------|--------------|
| Created **before** ~15 Jul 2025 | Classic 12‑mo free: ~750h EC2 + ~750h RDS micro/mo, ~20GB RDS storage |
| Created **on/after** that date | Free/Paid plan **credits** (~$100–$200) — not unlimited RDS hours |

Day one: create an **AWS Budget** alert. Use **one region** for all resources (e.g. `us-east-1`).

**Avoid (burns money fast):** Application Load Balancer, Multi-AZ RDS, NAT Gateway, Aurora.

**Watch:** public IPv4 on RDS can bill even under free tier — monitor Cost Explorer; SG-restrict `5432` to your IP + EB security group.

---

## Phase 0 — Portal (you)

Keep names/passwords out of git.

### 0.1 Account + region + budget

- [ ] AWS account active (Free plan or Free Tier eligible)
- [ ] Region: e.g. `us-east-1`
- [ ] Billing → Budgets → alert at a low threshold (e.g. $5)

### 0.2 RDS PostgreSQL

- [ ] Create database → **PostgreSQL** → Free tier / Sandbox if shown
- [ ] Instance: `db.t3.micro` or `db.t4g.micro`, **Single-AZ**, ≤20 GB gp storage
- [ ] DB identifier e.g. `label-sandbox`, DB name `labeldb` (**not** `label` — reserved on RDS Postgres), master user/password (URL-encode special chars)
- [ ] Public access: Yes for sandbox (or private + bastion — more ops)
- [ ] Security group: inbound `5432` from **your client IP** and later the **EB instance SG**
- [ ] Build URL:

```text
postgresql+psycopg://USER:PASSWORD@HOST:5432/labeldb
```

### 0.3 ECR

- [ ] Create repository: `alcohol-label-verifier` (same region)

### 0.4 Elastic Beanstalk (API)

Can wait until after local-against-RDS proof.

- [ ] Application e.g. `label-sandbox`
- [ ] Environment e.g. `label-sandbox-env`
- [ ] Platform: **Docker** running on 64bit Amazon Linux
- [ ] **Single instance** (no load balancer)
- [ ] Instance type: `t3.micro` (free-tier eligible where applicable)
- [ ] Image from ECR (see `scripts/deploy-aws-eb.sh`)

### Google OAuth / HTTPS note

Google OAuth **production** clients generally require **HTTPS** redirect URIs (localhost HTTP is an exception). Elastic Beanstalk single-instance default CNAME is **HTTP**. For a full Google login on AWS free sandbox, put a free HTTPS front (e.g. Cloudflare proxy on a domain you control) or accept that automated smoke covers health/auth gate only until TLS is added. Keep Azure `*.azurewebsites.net` (HTTPS) for day-to-day OAuth demos if needed.

### 0.6 Hand off to implementer

- AWS region, account alias
- RDS endpoint, DB name, user/password
- ECR repo URI
- EB environment CNAME / URL
- Confirmation Google redirect URI added

---

## Phase 1 — Local API + worker → RDS

- [x] `DATABASE_URL=postgresql+psycopg://…@….rds.amazonaws.com:5432/labeldb`
- [x] RDS SG allows your current IP (+ EB instance SG on `5432`)
- [x] `pip install -e ".[dev]"` (Postgres via `psycopg`; no MSSQL extra required for AWS path)
- [x] Schema: `bash scripts/apply-migrations.sh` or boot with `RUN_DB_STARTUP=true`
- [x] Optional data copy from local Postgres: `SOURCE_DATABASE_URL=… TARGET via DATABASE_URL … python scripts/copy-to-postgres.py`
- [x] Local API + worker sharing `UPLOAD_DIR` / same RDS
- [x] Smoke: local health + `/api/cases` 401 (`scripts/smoke-aws-rds-local.sh`)

---

## Phase 2 — EB deploy + local worker bridge

### EB environment properties

| Setting | Value |
|---------|--------|
| `DATABASE_URL` | RDS PostgreSQL URL |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | same as local |
| `SESSION_SECRET` | new long random |
| `OAUTH_REDIRECT_BASE_URL` | `http://<eb-host>` (HTTPS only once you front TLS) |
| `PUBLIC_REVIEW_ENABLED` | `false` |
| `UPLOAD_DIR` | `/var/app/uploads` or `/tmp/uploads` |
| `STATIC_DIR` | `/app/frontend/dist` |
| `WORKER_TOKEN` | long random shared with local worker |
| `SEED_UPLOAD_DIR` | `/app/seed-uploads` if image baked into Dockerfile |
| Vision/OCR keys | as needed |

EB must expose container port **8000** (see `deploy/aws/Dockerrun.aws.json`).

### Local worker `.env` (against cloud uploads)

```env
DATABASE_URL=<same RDS URL>
UPLOAD_DIR=./data/uploads
WORKER_API_BASE_URL=http://<eb-host>
WORKER_TOKEN=<same as EB>
RUN_DB_STARTUP=false
```

### Deploy

```bash
# Requires AWS CLI logged in + vars — see script header
export AWS_REGION=us-east-1
export AWS_ACCOUNT_ID=...
export EB_APP_NAME=label-sandbox
export EB_ENV_NAME=label-sandbox-env
export ECR_REPO=alcohol-label-verifier
bash scripts/deploy-aws-eb.sh
```

Or GitHub Actions: `.github/workflows/deploy-aws.yml` (`workflow_dispatch`, environment `aws-sandbox`).

### Smoke

```bash
BASE_URL=http://label-sandbox-env.eba-e8sgarr7.us-east-1.elasticbeanstalk.com bash scripts/smoke-aws.sh
```

Then (needs HTTPS front for Google OAuth): Sign in → upload → local worker completes job → decision in UI.

### Deployed (us-east-1, account sandbox)

| Resource | Value |
|----------|--------|
| EB CNAME | `http://label-sandbox-env.eba-e8sgarr7.us-east-1.elasticbeanstalk.com` |
| ECR | `818360848140.dkr.ecr.us-east-1.amazonaws.com/alcohol-label-verifier` |
| RDS | `label-sandbox.c6fy4qgmoir0.us-east-1.rds.amazonaws.com` / DB `labeldb` |
| EB app / env | `label-sandbox` / `label-sandbox-env` |

Secrets live in local `data/aws-sandbox.json` (gitignored). Local worker:

```env
WORKER_API_BASE_URL=http://label-sandbox-env.eba-e8sgarr7.us-east-1.elasticbeanstalk.com
WORKER_TOKEN=<same as EB WORKER_TOKEN>
DATABASE_URL=<same RDS URL>
```

Add Google OAuth redirect only after you have an **HTTPS** URL (see note above). Default EB CNAME is HTTP.

---

## Phase 3 — Docs / CI

- [x] AWS sandbox path: this doc (parallel to Azure)
- Primary settled product path remains Azure until an intentional cutover
- CI: pytest + frontend; AWS deploy is manual `workflow_dispatch`

---

## Out of scope (until leaving free tier)

- Application Load Balancer / multi-instance
- ECS Fargate “prod shape”
- Aurora / Multi-AZ / NAT-only private RDS
- Worker hosted on AWS
- Custom domain
- Replacing Azure as primary target

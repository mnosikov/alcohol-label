# GitHub CI/CD

Primary sandbox deploy target is **Azure App Service (F1)** + Azure SQL. See
[azure-free-sandbox.md](azure-free-sandbox.md).

The legacy VPS Dokploy path is archived under [archive/vps/](archive/vps/) and remains
recoverable via git history / checkpoint `checkpoint/pre-changes-2026-08-07`.

## Workflows

- Pushes and pull requests to `main` run backend tests, frontend build/lint/test, and a
  production Docker image build (`.github/workflows/ci-deploy.yml`).
- Azure sandbox deploy: **Actions > Deploy Azure App Service > Run workflow**
  (`.github/workflows/deploy-azure.yml`). Requires environment `azure-sandbox` with:
  - Secrets: `AZURE_CREDENTIALS` (service principal JSON for `azure/login`)
  - Variables: `ACR_NAME`, `RESOURCE_GROUP`, `WEBAPP_NAME`, optional `IMAGE_NAME`
- Manual VPS deploy remains on the same `ci-deploy.yml` workflow (`workflow_dispatch`) for
  rollback only; see [archive/vps/github-ci-cd-vps.md](archive/vps/github-ci-cd-vps.md).

## Local / Azure smoke

```bash
# Against local API (OAuth-aware)
bash scripts/smoke-local.sh

# Against Azure SQL from your machine (needs ODBC + DATABASE_URL)
bash scripts/smoke-azure-sql-local.sh
bash scripts/apply-migrations.sh

# Against deployed App Service
BASE_URL=https://<app>.azurewebsites.net bash scripts/smoke-azure.sh
```

# Teammate Follow-Up (AWS & Terraform)

> Keep this checklist updated as we ship phases. Right now, **Phase 1 code is ready** in `backend/`, `infra/`, and `frontend/`.

---

## Phase 1: Deploy & Verify Atomic Claim

### 1. Pull latest & build the backend bundles
Terraform zips `backend/dist/<fn>/index.mjs`, so build `backend/` first:
```bash
git pull
cd backend
npm install
npm run build
```
Expected bundles in `backend/dist/`:
- `health/index.mjs`
- `list-bundles/index.mjs`
- `claim-bundle/index.mjs`
- `confirm-pickup/index.mjs`
- `release-bundle/index.mjs`

### 2. Apply Terraform (`infra/`)
Make sure `infra/backend.hcl` exists (copied from `infra/backend.hcl.example` with your S3 state bucket name).
```bash
cd ../infra
terraform init -backend-config=backend.hcl
terraform plan
terraform apply
```
This creates:
- DynamoDB table `BlanketRun` (`PK`, `SK`, `PAY_PER_REQUEST`)
- 5 Lambda functions (`health`, `list-bundles`, `claim-bundle`, `confirm-pickup`, `release-bundle`) with `TABLE_NAME` + `LEASE_MINUTES` env vars and DynamoDB IAM permissions
- API Gateway HTTP API routes + `api_url` output

### 3. Seed DynamoDB
```bash
cd ../backend
TABLE_NAME=BlanketRun AWS_REGION=ap-southeast-2 npm run seed
```
Expected output: `Seeded 8 bundles, 4 shelters, 3 volunteers into BlanketRun`

### 4. Run the Phase 1 Race Test
Replace `<api_url>` with the `api_url` output from `terraform apply`:
```bash
API_URL=<api_url> BUNDLE_ID=101 npm run test:race
```
Expected output:
- `Race results on bundle 101: 1x 200, 19x 409`
- `Race test passed! Winner: race_vol_XX`

*(After the race test locks bundle `101`, re-run `npm run seed` to reset it back to `AVAILABLE`.)*

### 5. Send Back to Me
- [ ] Paste the `api_url` output from `terraform apply` so I can wire it into `frontend/.env.local` (`NEXT_PUBLIC_API_URL`) and test the live UI.
- [ ] *(Optional, only if you want me to run `seed` / `terraform` too)* Share an IAM user's Access Key ID + Secret Access Key and the S3 state bucket name.

---

## Phase 2: Deploy Lease Expiry Sweep & Shelter Stock

### 1. Rebuild `backend/` & apply Terraform
New handlers added: `sweep-expired-claims` (`POST /admin/sweep` + EventBridge `rate(5 minutes)` cron), `list-shelters` (`GET /shelters`), and `shelter-update` (`POST /shelters/{id}/stock`).

```bash
git pull
cd backend && npm run build
cd ../infra && terraform plan && terraform apply
```

*(For the live demo, you can set `lease_minutes = "2"` in `terraform.tfvars` or `terraform apply -var="lease_minutes=2"` so claims expire in 2 minutes instead of 45.)*

### 2. Verify Phase 2 Endpoints
```bash
# List shelters
curl -s <api_url>/shelters

# Trigger manual lease sweep
curl -s -X POST <api_url>/admin/sweep

# Trigger a shortage on AIIMS Night Shelter (s1)
curl -s -X POST <api_url>/shelters/s1/stock \
  -H "content-type: application/json" \
  -d '{"blankets": 5}'
```

---

## Phase 3: Deploy Shortage Alerts (SNS) & Remora Dispatch

### 1. Set SNS emails & Remora API key in `infra/terraform.tfvars` (gitignored)
Create `infra/terraform.tfvars` (never commit this file):
```hcl
alert_emails   = ["your-email@example.com", "teammate@example.com"]
remora_api_key = "rl_live_..." # optional; falls back to DynamoDB matching if omitted
lease_minutes  = "2"           # optional shortcut for the demo
```

### 2. Rebuild `backend/` & apply Terraform
New handlers added: `volunteer-checkin` (`POST /checkins`), `ask-dispatch` (`POST /ask`), plus SNS + Remora matching inside `shelter-update`.

```bash
git pull
cd backend && npm install && npm run build
cd ../infra && terraform plan && terraform apply
```

### 3. Confirm SNS email subscriptions
Check the inboxes listed in `alert_emails` and click **Confirm subscription** on the AWS SNS email.

### 4. Verify Phase 3 Endpoints
```bash
# Volunteer check-in (ingests into Remora + DynamoDB)
curl -s -X POST <api_url>/checkins \
  -H "content-type: application/json" \
  -d '{"volunteerId":"harshit","note":"Got a car today, covering South Delhi after 7 PM"}'

# Trigger a shortage -> matches volunteer and sends SNS email
curl -s -X POST <api_url>/shelters/s1/stock \
  -H "content-type: application/json" \
  -d '{"blankets": 4}'

# Ask dispatch
curl -s -X POST <api_url>/ask \
  -H "content-type: application/json" \
  -d '{"volunteerId":"harshit","question":"Where am I needed most?"}'
```

---

## Phase 4: Deploy Demo Reset & Amplify Hosting

### 1. Rebuild `backend/` & apply Terraform
New handler added: `admin-reset` (`POST /admin/reset`), plus optional Amplify Hosting in `infra/amplify.tf`.

```bash
git pull
cd backend && npm run build
cd ../infra && terraform plan && terraform apply
```

**Frontend hosting (Amplify, manual deploy):** after any frontend change, run `frontend/scripts/deploy.sh` (needs AWS CLI access + `terraform init` in `infra/`). Live URL: https://main.dp221kandjuwk.amplifyapp.com. Git-connected Amplify builds don't work in our free-plan AWS account, so there's no auto-deploy on push.

### 2. Verify Reset Endpoint
```bash
curl -s -X POST <api_url>/admin/reset
```
Expected: `{"ok":true,"bundlesCount":8,"sheltersCount":4,"volunteersCount":3,...}`

---

## Phase 5: Final Submission (Dec 20)

- [ ] **Freeze prod** before recording the demo video (don't run `terraform apply` after recording).
- [ ] **Record the 3-minute demo video** following [docs/DEMO-SCRIPT.md](docs/DEMO-SCRIPT.md) (use `lease_minutes = "2"` if showing live expiry).
- [ ] **Update `README.md`** with the live URL (if Amplify is deployed) and a screenshot/GIF of `/dispatch`.
- [ ] **After judging ends:** run `terraform destroy` in `infra/` so there are zero ongoing AWS charges.

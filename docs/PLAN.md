# Blanket Run: Build Plan

Hackathon: WeMakeDevs AWS Winter Hacks, **Dec 17 to Dec 20, 2026**.
Team: The Astra. **P1** = backend & AWS infra, **P2** = frontend & demo.
Source spec: `blanket-run.pdf` (outside the repo, in the parent workspace folder).

Rule for every phase: it ends with something that runs. If we run out of time, we demo the last finished phase.

---

## Key decisions (locked unless we hit a wall)

| Topic | Decision | Why |
|---|---|---|
| IaC | **Terraform** (AWS provider ~> 5.x), code in `infra/` | One tool for the backend and Amplify hosting, and a skill that carries over beyond AWS. |
| TF state | S3 backend with `use_lockfile = true` (Terraform ≥ 1.10) | Both of us can run `apply` without corrupting state. No DynamoDB lock table needed. |
| Lambda build | `esbuild` bundles each handler to `backend/dist/<fn>/index.js`; Terraform's `archive_file` zips it | Replaces `sam build`. |
| Runtime | Node.js 22 (`nodejs22.x`), TypeScript, AWS SDK v3 | Same language as the frontend. Node 20 reached end of life in April 2026. |
| Database | **One DynamoDB table** `BlanketRun`, on-demand billing | A few item types, no need for more tables. |
| Live updates | **Polling every 3 s** from the UI | WebSockets cost a day. Polling looks live in a demo. |
| Frontend | Next.js (App Router) + Tailwind, hosted on **Amplify Hosting** (Vercel as fallback) | Keeps the demo on AWS. |
| Auth | **None.** Volunteer picked from a dropdown, ID kept in `localStorage` | Not judged; saves a day. |
| Memory | Remora `@ai-remora/sdk` (`ingest()`, `context()`) | Required by the pitch. **Verify the SDK API on day 1.** |

## Data model (single table)

| Item | PK | SK | Key attributes |
|---|---|---|---|
| Bundle | `BUNDLE#<id>` | `META` | `items`, `qty`, `pointName`, `zone`, `status` (`AVAILABLE` / `LOCKED` / `PICKED_UP` / `DELIVERED`), `claimedBy`, `claimExpiresAt` |
| Shelter | `SHELTER#<id>` | `META` | `name`, `zone`, `stock: {blankets, jackets, kidsWear}`, `threshold: {...}` |
| Volunteer | `VOL#<id>` | `META` | `name`, `phone`/`email` (SNS), `vehicle`, `zone` |

Add a GSI `status-index` (on `status`) only if the sweep scan is slow. With demo data, a `Scan` with a filter is fine.

## API (API Gateway → Lambda)

| Method & path | Lambda | Notes |
|---|---|---|
| `GET /bundles` | `ListBundles` | Board view |
| `POST /bundles/{id}/claim` | `ClaimBundle` | Conditional write, returns 200 or **409** |
| `POST /bundles/{id}/confirm` | `ConfirmPickup` | Only if `claimedBy == me` and not expired |
| `POST /bundles/{id}/release` | `ReleaseBundle` | Volunteer gives the bundle up |
| `GET /shelters` | `ListShelters` | Stock view |
| `POST /shelters/{id}/stock` | `ShelterUpdate` | Below threshold → shortage flow |
| `POST /checkins` | `VolunteerCheckin` | Free-text check-in → `remora.ingest()` |
| `POST /ask` | `AskDispatch` | "Where am I needed most?" |
| *(cron, 5 min)* | `SweepExpiredClaims` | Expired `LOCKED` bundles → `AVAILABLE` (conditional) |

---

## Phase 0: Setup (Dec 17, evening) · both

- [x] IAM user with access keys, and a **$15/month budget** with email alerts (80% actual, 100% forecast).
- [ ] **Root MFA** (console, one time only).
- [x] Install Terraform ≥ 1.10 and AWS CLI v2, then run `aws configure` with region `ap-southeast-2`. _(Our free-plan AWS project only allows Sydney; every other region is denied by an org SCP.)_
- [x] State bucket, created once by hand: `aws s3 mb s3://blanket-run-tfstate-<suffix>` with versioning on.
- [x] Repo layout: `infra/` (Terraform), `backend/` (Lambda TypeScript + esbuild), `frontend/` (Next.js).
- [x] Add a `.gitignore` covering `.terraform/`, `*.tfstate*`, `*.tfvars` (secrets such as the Remora key), `backend/dist/`.
- [x] **Spike Remora:** get an API key, then `REMORA_API_KEY=... npm run spike:remora` in `backend/`. If it's blocked, fall back to storing check-ins in DynamoDB plus simple matching on zone and vehicle.
  - ⚠️ Remora memory is **per `userId`** (no cross-user search). Plan: `userId = vol_<id>` per volunteer. Dispatch filters candidates by zone in DynamoDB first, then calls `context()` for each candidate (3–5 calls, run in parallel) and ranks them.
- [x] Agree on the API shapes above so P2 can build against mock JSON.

**Done when:** `terraform apply` ships a hello Lambda behind the API, `npm run dev` shows a Next.js page, and Remora answers once.

## Phase 1: The atomic claim (Dec 18, morning) · P1 leads

This is the core of the demo. Ship it first.

- [x] Terraform: `aws_dynamodb_table`, `aws_apigatewayv2_api` (HTTP API + CORS), one `aws_lambda_function` + IAM role per handler (least-privilege DynamoDB access), routes for `ListBundles`, `ClaimBundle`, `ConfirmPickup`, `ReleaseBundle`.
- [x] `ClaimBundle`: `UpdateItem` with `ConditionExpression: attribute_not_exists(claimedBy) AND #status = :available`, which sets `status=LOCKED`, `claimedBy`, `claimExpiresAt = now + 45m`. Map `ConditionalCheckFailedException` to **409**.
- [x] Seed script: about 8 bundles, 4 shelters, 3 volunteers (Delhi zones).
- [x] **Race test:** a script fires 20 parallel claims at one bundle and asserts exactly 1 × 200 and 19 × 409. _(Passed against the deployed API after raising Lambda concurrency from 10 to 1000.)_

**P2 in parallel:** Bundle Claim Board against mock data: cards, status chips, `LOCKED · 44m left` countdown, 409 toast.

**Done when:** the race test passes against the deployed API.

## Phase 2: Lease expiry & shelter stock (Dec 18, afternoon) · P1

- [x] `SweepExpiredClaims` on an EventBridge `rate(5 minutes)` schedule (`aws_cloudwatch_event_rule` + target + `aws_lambda_permission`). Reset to `AVAILABLE` only where `status = LOCKED AND claimExpiresAt < now` (conditional, so it never undoes a fresh confirm).
- [x] Demo shortcut: an env var `LEASE_MINUTES` (set to 2 for the demo) and a manual `POST /admin/sweep` to trigger the sweep live.
- [x] `ListShelters` and `ShelterUpdate` (writes stock and detects a threshold crossing).

**P2:** connect the board to the real API (3 s polling). Add the Shelter Stock table and a **Trigger Mid-Route Shortage** button.

**Done when:** you claim, wait out the lease, and watch the bundle return to `AVAILABLE` on screen.

## Phase 3: Shortage alerts + Remora dispatch (Dec 19, morning) · P1

- [x] SNS topic + email subscriptions in Terraform (each address must click the confirmation link). Subscribe team phones and emails (verify SMS sandbox limits in `ap-southeast-2`; email is the safe fallback).
- [x] `VolunteerCheckin`: `remora.ingest()` of free text such as *"Got a car today, covering South Delhi after 7 PM"*.
- [x] Shortage flow in `ShelterUpdate`: on a threshold crossing, call `remora.context("volunteers near <zone> with car")`, combine with DynamoDB volunteers and open bundles, pick the best match, and publish a personalized SNS message.
- [x] `AskDispatch`: rank shelters by shortfall and the volunteer's Remora context, then return the top suggestion.
- Note: Remora `ingest(sync)` takes ~15 s, so Lambda timeout is 29 s (HTTP API cap is 30 s). The UI should show a pending state on check-in.

**P2:** Remora Memory Panel (check-in box and recent memories), Q&A box, dispatch log panel showing who was alerted and why.

**Done when:** pressing "Trigger shortage" makes a real phone or inbox receive the alert naming the matched volunteer.

## Phase 4: Demo polish & hosting (Dec 19, afternoon) · P2 leads

- [x] **"Simulate 2-Tab Race"** panel: fires two claims at once from one page and shows both responses side by side (backup in case the live two-tab demo misfires).
- [x] Deploy the frontend to Amplify: **manual deploy** of a static export (`frontend/scripts/deploy.sh`). Git-connected builds fail in our free-plan account (no `AWSServiceRoleForAmplify`). Live: https://main.dp221kandjuwk.amplifyapp.com. CORS stays `*` so local dev keeps working.
- [x] Empty, loading and error states. Mobile layout check. _(Done on `/dispatch`; the 375px check ran on the mock in headless Chrome.)_
- [x] Reset button / seed endpoint so the demo always starts clean.

**Done when:** a stranger can open the public URL and click through every feature.

## Phase 5: Submission (Dec 20) · both

- [x] README: real setup steps, a screenshot or GIF, the live URL.
- [ ] Architecture diagram image (P2).
- [ ] **3-minute demo video**:
  1. Problem (20 s).
  2. Two-tab race showing 200 vs 409 (40 s).
  3. Lease expiry (20 s).
  4. Shortage, Remora match and the phone alert (60 s).
  5. Architecture (30 s).
  6. Impact and close (10 s).
- [ ] Submit early on Dec 20. Don't touch prod after recording.

---

## Cut list (drop in this order if behind)

1. Amplify hosting → run locally for the video.
2. `AskDispatch` Q&A box.
3. SMS → email only.
4. Remora → DynamoDB zone and vehicle match (keep the panel UI; say so honestly).

**Never cut:** atomic claim + 409, lease expiry, shortage alert.

## Risks

- **Remora SDK unknown:** spike in Phase 0.
- **SNS SMS in India** needs sender ID / DLT registration. Expect email to be the reliable path.
- **Clock skew:** always compute `now` inside the Lambda, never trust the client's time.
- **Cost:** everything here is on-demand or free tier. Run `terraform destroy` after judging.
- **Secrets in state:** the Remora key ends up in tfstate. Keep the state bucket private and never commit `*.tfvars`.

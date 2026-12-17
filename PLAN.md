# Blanket Run: Build Plan

Hackathon: WeMakeDevs AWS Winter Hacks, **Dec 17 to Dec 20, 2026**.
Team: The Astra. **P1** = backend & AWS infra, **P2** = frontend & demo.
Source spec: `../blanket-run.pdf`. Code repo: `../blanket-run/`.

Rule for every phase: it ends with something that runs. If we run out of time, we demo the last finished phase.

---

## Key decisions (locked unless we hit a wall)

| Topic | Decision | Why |
|---|---|---|
| IaC | **AWS SAM** (`template.yaml`) | One file holds the API, Lambdas, table, cron and topic. Faster than CDK for a 4-day build. |
| Runtime | Node.js 20, TypeScript, AWS SDK v3 | Same language as the frontend. |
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

- [ ] AWS account, IAM user, `aws configure`, SAM CLI installed. Pick a region (`ap-south-1`).
- [ ] Repo layout: `backend/` (SAM) and `frontend/` (Next.js).
- [ ] **Spike Remora:** install the SDK, get an API key, test one `ingest()` and one `context()` call. If it's blocked, fall back to storing check-ins in DynamoDB plus simple matching on zone and vehicle.
- [ ] Agree on the API shapes above so P2 can build against mock JSON.

**Done when:** `sam deploy` ships a hello Lambda, `npm run dev` shows a Next.js page, and Remora answers once.

## Phase 1: The atomic claim (Dec 18, morning) · P1 leads

This is the core of the demo. Ship it first.

- [ ] SAM template: table, API, `ListBundles`, `ClaimBundle`, `ConfirmPickup`, `ReleaseBundle`.
- [ ] `ClaimBundle`: `UpdateItem` with `ConditionExpression: attribute_not_exists(claimedBy) AND #status = :available`, which sets `status=LOCKED`, `claimedBy`, `claimExpiresAt = now + 45m`. Map `ConditionalCheckFailedException` to **409**.
- [ ] Seed script: about 8 bundles, 4 shelters, 3 volunteers (Delhi zones).
- [ ] **Race test:** a script fires 20 parallel claims at one bundle and asserts exactly 1 × 200 and 19 × 409.

**P2 in parallel:** Bundle Claim Board against mock data: cards, status chips, `LOCKED · 44m left` countdown, 409 toast.

**Done when:** the race test passes against the deployed API.

## Phase 2: Lease expiry & shelter stock (Dec 18, afternoon) · P1

- [ ] `SweepExpiredClaims` on an EventBridge `rate(5 minutes)` schedule. Reset to `AVAILABLE` only where `status = LOCKED AND claimExpiresAt < now` (conditional, so it never undoes a fresh confirm).
- [ ] Demo shortcut: an env var `LEASE_MINUTES` (set to 2 for the demo) and a manual `POST /admin/sweep` to trigger the sweep live.
- [ ] `ListShelters` and `ShelterUpdate` (writes stock and detects a threshold crossing).

**P2:** connect the board to the real API (3 s polling). Add the Shelter Stock table and a **Trigger Mid-Route Shortage** button.

**Done when:** you claim, wait out the lease, and watch the bundle return to `AVAILABLE` on screen.

## Phase 3: Shortage alerts + Remora dispatch (Dec 19, morning) · P1

- [ ] SNS topic. Subscribe team phones and emails (verify SMS sandbox limits in `ap-south-1`; email is the safe fallback).
- [ ] `VolunteerCheckin`: `remora.ingest()` of free text such as *"Got a car today, covering South Delhi after 7 PM"*.
- [ ] Shortage flow in `ShelterUpdate`: on a threshold crossing, call `remora.context("volunteers near <zone> with car")`, combine with DynamoDB volunteers and open bundles, pick the best match, and publish a personalized SNS message.
- [ ] `AskDispatch`: rank shelters by shortfall and the volunteer's Remora context, then return the top suggestion.

**P2:** Remora Memory Panel (check-in box and recent memories), Q&A box, dispatch log panel showing who was alerted and why.

**Done when:** pressing "Trigger shortage" makes a real phone or inbox receive the alert naming the matched volunteer.

## Phase 4: Demo polish & hosting (Dec 19, afternoon) · P2 leads

- [ ] **"Simulate 2-Tab Race"** panel: fires two claims at once from one page and shows both responses side by side (backup in case the live two-tab demo misfires).
- [ ] Deploy the frontend on Amplify. Set API CORS to the Amplify domain.
- [ ] Empty, loading and error states. Mobile layout check.
- [ ] Reset button / seed endpoint so the demo always starts clean.

**Done when:** a stranger can open the public URL and click through every feature.

## Phase 5: Submission (Dec 20) · both

- [ ] README: real setup steps, a screenshot or GIF, the live URL.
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
- **Cost:** everything here is on-demand or free tier. Delete the stack after judging.

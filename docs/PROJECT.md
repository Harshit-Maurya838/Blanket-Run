# Blanket Run: Project Summary (as of Dec 18, 2026, evening)

A self-contained briefing on what has been built so far. `docs/PLAN.md` remains the source of truth for scope.

- **Event:** WeMakeDevs AWS Winter Hacks, Dec 17–20, 2026
- **Team:** The Astra, Prasanna & Harshit (P1 = backend/AWS, P2 = frontend/demo)
- **Live demo:** https://main.dp221kandjuwk.amplifyapp.com/dispatch/
- **AWS region:** `ap-southeast-2` (Sydney). Our free-plan AWS account blocks every other region through an org SCP.

---

## 1. What it is

During Delhi winter cold waves, volunteers move donated blankets, jackets and kids' winter kits from collection hubs to night shelters. Coordinating this in WhatsApp groups fails in three ways:

| Failure | Blanket Run's fix |
|---|---|
| **Double-claims:** two volunteers drive to the same bundle | **Atomic claim.** A DynamoDB conditional write means only one claim wins; the second gets `409 Conflict`. |
| **Stranded claims:** someone claims a bundle and never shows up | **45-minute lease.** An EventBridge cron (every 5 min) sweeps expired, unconfirmed claims back to `AVAILABLE`. |
| **Stale needs and manual dispatch:** a shelter runs short mid-route, and the coordinator has to remember who has a car | **Reroute offer, then shortage alert.** A new per-item shortage first looks for a driver already carrying that item to a shelter that isn't short, and offers them a reroute with the reason. They accept or decline. If nobody qualifies, or the driver declines, the best volunteer is matched using Remora memory of their check-ins (vehicle, zone, schedule) and gets an SNS email. |
| **Deliveries that don't add up** | **One-transaction delivery.** Marking a bundle delivered and adding its contents to the shelter's stock happen in one `TransactWriteItems`, so a delivery counts exactly once. |

---

## 2. Architecture

```
Next.js static site (Amplify) ──polls every 3 s──▶ API Gateway HTTP API ──▶ 14 Lambdas (Node 22, TS, arm64)
                                                                              │
                         EventBridge rate(5 min) ──▶ sweep-expired-claims ────┤
                                                                              ├──▶ DynamoDB "BlanketRun" (single table)
                                                                              ├──▶ SNS topic "blanket-run-alerts" (email)
                                                                              ├──▶ Remora (@ai-remora/sdk) volunteer memory
                                                          get-route only ─────┴──▶ Amazon Location Routes (CalculateRoutes)
```

- **IaC:** Terraform (AWS provider 5.x). State lives in S3 with `use_lockfile = true`, so no DynamoDB lock table is needed.
- **Build:** esbuild bundles each handler to `backend/dist/<fn>/index.mjs` (ESM, AWS SDK left external). `get-route` is built separately and bundles `@aws-sdk/client-geo-routes`, because the Lambda runtime's SDK version isn't guaranteed to include it. Terraform `archive_file` zips each bundle into `infra/build/<fn>.zip`.
- **Lambda settings:** `nodejs22.x`, arm64, 256 MB, **29 s timeout** (Remora's synchronous ingest takes about 15 s; the HTTP API caps requests at 30 s). Concurrency was raised from 10 to 1000 so the race test could run.
- **Auth:** none. The volunteer is chosen from a dropdown (a deliberate hackathon cut).
- **CORS:** `*`, a shortcut that keeps local dev working.

---

## 3. Repo layout (`blanket-run/`)

```
infra/      Terraform: dynamodb.tf, lambda.tf, api.tf, events.tf, sns.tf, amplify.tf, variables.tf, outputs.tf
backend/    src/handlers/*.ts (one Lambda each), src/lib/*.ts (shared), scripts/ (seed, race-test, remora-spike)
frontend/   Next.js 16 App Router, React 19, Tailwind v4, GSAP; static export; scripts/deploy.sh
docs/       PLAN.md (phased plan), DEMO-SCRIPT.md (3-min video script), PROJECT.md (this file)
assets/     dispatch.png screenshot, AWS service icons
README.md   public README with Mermaid diagrams and setup steps
followup.md teammate deploy/verify checklist, one section per phase
```

### Infra (`infra/`)
- `lambda.tf` has a `locals.functions` map, one line per handler and route. Adding a line ships a new endpoint, and `for_each` creates the Lambda, IAM role, log group (7-day retention), API integration and route for it.
- Each Lambda role can call `GetItem/PutItem/UpdateItem/Scan` on the table and `sns:Publish` on the alerts topic. Only the `get-route` role also has `geo-routes:CalculateRoutes`.
- The browser map key is not in Terraform (the AWS provider has no resource for Location API keys). It was created with the AWS CLI (command in `docs/MAP-SPIKE.md`), limited to map tiles and to the Amplify domain and localhost.
- Env vars on every Lambda: `TABLE_NAME`, `LEASE_MINUTES`, `SNS_TOPIC_ARN`, `REMORA_API_KEY`.
- Variables: `region` (ap-southeast-2), `project` (blanket-run), `lease_minutes` (default 45; set 2 for the demo), `alert_emails` (list), `remora_api_key` (sensitive; when empty, matching falls back to DynamoDB only).
- Outputs: `api_url`, `sns_topic_arn`, `amplify_url`, `amplify_app_id`.
- `amplify.tf` creates a **manual-deploy** Amplify app and its `main` branch. Git-connected builds fail in our free-plan account because `AWSServiceRoleForAmplify` is missing.

---

## 4. Data model: single DynamoDB table `BlanketRun`

On-demand billing, `PK` + `SK` (both strings), no GSI. Scans are fine at demo scale.

| Item | PK | SK | Attributes |
|---|---|---|---|
| Bundle | `BUNDLE#<id>` | `META` | `id, items, qty, pointName, zone, status (AVAILABLE/LOCKED/PICKED_UP/DELIVERED), claimedBy?, claimExpiresAt? (epoch ms), contents {blankets?, jackets?, kidsWear?}, location [lng, lat], targetShelterId?, rerouteOffer? {from, to, item, reason, createdAt}, deliveredAt?, updatedAt` |
| Shelter | `SHELTER#<id>` | `META` | `id, name, zone, stock {blankets, jackets, kidsWear}, threshold {…}, location [lng, lat], updatedAt` |
| Volunteer | `VOL#<id>` | `META` | `id, name, email?, phone?, vehicle, zone, lastCheckin?, lastCheckinAt?, available?, availableUpdatedAt?` |
| Cached route | `ROUTE#<bundleId>` | `TO#<shelterId>` | `line [[lng, lat]…], distanceMeters, durationSeconds`. Every scan filters by the `BUNDLE#`/`SHELTER#`/`VOL#` prefixes, so these never show up on the board. |

Exact shapes and every 409 case are in `docs/CONTRACT.md`.

**Seed data** (`backend/src/lib/seed-data.ts`, shared by the seed script and `/admin/reset`):
- 8 bundles, `101`–`108`, at Delhi hubs: Hauz Khas, Saket, Connaught Place, Kashmere Gate, Mayur Vihar, Rajouri Garden, Lajpat Nagar, Nizamuddin.
- 4 shelters:
  - `s1` AIIMS Night Shelter (South Delhi)
  - `s2` Yamuna Pushta Rain Basera (Central)
  - `s3` Kashmere Gate Shelter #4 (North)
  - `s4` Anand Vihar Transit Shelter (East)
- 3 volunteers:
  - `harshit`: Hatchback Car, South Delhi
  - `prasanna`: SUV, Central Delhi
  - `ananya`: Scooter, North Delhi

---

## 5. API (all live)

| Method & path | Lambda | Behaviour |
|---|---|---|
| `GET /health` | health | Liveness check |
| `GET /bundles` | list-bundles | All bundles for the board |
| `POST /bundles/{id}/claim` `{volunteerId, targetShelterId?}` | claim-bundle | One conditional `UpdateItem`: the bundle is `AVAILABLE` and unclaimed, **or** `LOCKED` with an expired lease. Sets `LOCKED`, `claimedBy`, `claimExpiresAt = now + lease` and the target (or removes an old one), and always removes any old `rerouteOffer`. A failed condition returns **409** `BUNDLE_TAKEN` with the current bundle, or 404. The new `claimExpiresAt` makes the sweep's own condition fail, so a sweep can't undo the claim. |
| `POST /bundles/{id}/confirm` `{volunteerId, targetShelterId?}` | confirm-pickup | Allowed only if `LOCKED`, `claimedBy = me` and the lease hasn't expired. Sets `PICKED_UP`. With no target, the server picks the shelter with the biggest shortfall in an item the bundle carries. 409 `WRONG_STATUS` / `NOT_YOURS` / `LEASE_EXPIRED`. |
| `POST /bundles/{id}/deliver` `{volunteerId, shelterId}` | deliver-bundle | One `TransactWriteItems`: bundle `PICKED_UP`, `claimedBy = me`, `targetShelterId = shelterId` → `DELIVERED`, and the shelter's stock goes up by the bundle's `contents`. 409 `WRONG_STATUS` (includes a second delivery), `NOT_YOURS`, `WRONG_SHELTER`. |
| `POST /bundles/{id}/reroute` `{volunteerId, accept, offerCreatedAt}` | reroute-bundle | One conditional write that needs the same offer (`createdAt`) and an unchanged target. Accept moves the target to the offer's `to`; decline keeps it and runs the SNS match. 409 `NO_OFFER` / `STALE_OFFER` / `NOT_YOURS` / `WRONG_STATUS`. |
| `GET /bundles/{id}/route?to=<shelterId>` | get-route | Road route from the bundle's hub to the shelter (`to` defaults to the target): line, distance, ETA. Cached in DynamoDB. 404 for unknown bundle/shelter, 409 with no target and no `to`, 502 `ROUTE_UPSTREAM`. |
| `POST /bundles/{id}/release` `{volunteerId}` | release-bundle | Allowed only if `LOCKED` and `claimedBy = me`. Returns the bundle to `AVAILABLE`. |
| `POST /admin/sweep` (also cron every 5 min) | sweep-expired-claims | Scans for expired `LOCKED` bundles, then resets each with a conditional update (`#status = :locked AND claimExpiresAt < :now`), so it never undoes a fresh confirm. |
| `GET /shelters` | list-shelters | Shelter stock and thresholds |
| `POST /shelters/{id}/stock` `{blankets?, jackets?, kidsWear?}` | shelter-update | Sets only the stock keys sent, so a delivery landing at the same moment isn't overwritten. For each item that newly drops below its threshold, it first tries a reroute offer (below), and runs the SNS match only if no bundle qualifies. Returns `newShortages`, `reroute` and `dispatchAlert`. |
| `POST /checkins` `{volunteerId, note, available?}` | volunteer-checkin | `available` must be true or false if sent; matching never picks a volunteer with `available: false`. Saves `lastCheckin` on the volunteer item, then calls `remora.ingest({userId: "vol_<id>", sync: true})` (about 15 s). |
| `POST /ask` `{volunteerId, question}` | ask-dispatch | Ranks shelters by `deficit*10 + zone bonus 25 + open bundles in zone*3`, using Remora context or the last check-in to infer the volunteer's zone. Returns a recommendation and a pickup hint. |
| `POST /admin/reset` | admin-reset | Rewrites all seed items so the demo always starts clean. |

### Reroute offer (inside `shelter-update`)
A `PICKED_UP` bundle qualifies if it carries the missing item, is heading to another shelter, has no pending offer, and its own target isn't short of that item. The bundle with the most of the item gets the offer (ties by id), written with a condition so it can't overwrite another offer. Drivers are never rerouted automatically.

### Dispatch matching (inside `shelter-update` and on decline)
1. Scan the table to get all volunteers (skipping `available: false`), plus open bundles in the shelter's zone.
2. For each volunteer, call `remora.context({userId: "vol_<id>", query: "Volunteers near <zone> with a car…"})` in parallel. Remora memory is **per user**, with no cross-user search, which is why we call it once per volunteer.
3. Score each volunteer:
   - +40 if their home zone matches the shelter's zone
   - +30 if the shelter's zone is mentioned in their text (vehicle, zone, last check-in and Remora context)
   - +25 if that text mentions a car, SUV, hatchback or van
   - +10 if Remora returned any context
4. Publish an SNS email with subject `[Blanket Run] Shortage at <shelter> — <name> matched` and a body listing the needs, the matched volunteer, the reason ("Remora match: …", the check-in, or a zone/vehicle match) and an open-bundle hint.
5. If Remora is unavailable or the key is empty, every Remora call returns `null` and matching falls back to the DynamoDB data alone.

---

## 6. Backend scripts (`backend/`)

- `npm test`: node:test suite (32 tests) against an in-memory DynamoDB fake that runs the real condition and update expressions. Covers the race, delivery, expired leases vs the sweep, reroute offers, availability, routes and cache.
- `npm run build`: esbuild bundles all handlers.
- `npm run seed`: seeds the table (`TABLE_NAME=BlanketRun AWS_REGION=ap-southeast-2`).
- `npm run test:race`: fires 20 parallel claims at one bundle and asserts exactly 1×200 and 19×409. **This passes against the deployed API.**
- `npm run spike:remora`: the Phase 0 check that Remora `ingest` and `context` recall a check-in. **Passed.**

---

## 7. Frontend (`frontend/`)

- Next.js 16 App Router with a **static export** (`out/`), React 19, Tailwind v4, GSAP and ScrollTrigger.
- `src/lib/api.ts` calls the live API when `NEXT_PUBLIC_API_URL` is set. Otherwise it runs a full **in-memory mock** that mirrors the backend logic (claim/409 codes, confirm, release, sweep, deliver, reroute, per-item shortages, check-in with availability, ask), so the UI works offline.
- **`/dispatch`** (`components/BundleBoard.tsx`, about 1,300 lines) is the working board and polls every 3 s. Its panels:
  - **Bundle dispatch manifest:** cards, status chips, lease countdown, and claim/confirm/release buttons.
  - **Simulate 2-tab claim race:** fires two claims at once and shows 200 vs 409 side by side.
  - **Shelter stock monitor**, with a **Trigger shortage** button.
  - **Volunteer check-in:** free text sent to Remora, with a pending state.
  - **Ask dispatch:** answers "Where am I needed most?"
  - **Shortage dispatch log:** who was alerted and why.
  - **Reset demo** and **Run lease sweep** buttons.
  - **Deliver and reroute:** a destination picker at pickup, a Deliver button, and a reroute offer panel (old → new shelter, item, reason, Accept/Decline).
  - Loading skeletons, empty states, error states with Retry, and a 375px layout.
  - Kohra colours and fonts, with the layout unchanged.
  - `DispatchMap` (MapLibre GL on Amazon Location's Standard dark style) is loaded client-side only, inside an error boundary. Without a key, or if it fails, the board carries on without it.
- **`/`** is the homepage, newly redesigned as **"Kohra: sodium lamps in Delhi winter fog"**:
  - Night-slate sky, flat fog bands and one sodium-amber accent with "one-bit" lit/unlit states.
  - Bricolage Grotesque for display, Geist for body text, Geist Mono for data.
  - Scroll story with GSAP:
    - `RoadLine` lights a road from the hub to the shelter as you scroll.
    - `ClaimRace` shows the 200 vs 409 race.
    - `LeaseLamps` shows the lease as lamp ticks.
    - `ShelterShortage` rolls Yamuna Pushta's stock from 24 to 6 and prints the alert.
    - `number-roll` (from Hairline UI) and `ui/reveal-text` (adapted from 21st.dev) animate numbers and headlines.
  - Everything respects reduced-motion settings.
  - Design specs: `frontend/DESIGN.md` and `frontend/PRODUCT.md`.
  - `/dispatch` now uses Kohra colours and fonts too.
- **Deploy:** `frontend/scripts/deploy.sh` reads the Terraform outputs, builds with the live API URL, zips `out/`, uploads it with `aws amplify create-deployment` and `start-deployment`, and polls until done. Pushing to git does not auto-deploy.

---

## 8. Progress by phase (from PLAN.md)

| Phase | Status |
|---|---|
| **0. Setup:** IAM user, $15 budget alerts, Terraform + CLI, S3 state bucket, repo, `.gitignore`, Remora spike, API shapes | ✅ Done, except **root MFA** |
| **1. Atomic claim:** table, HTTP API, claim/confirm/release, seed, 20-way race test | ✅ Done; race test passes on the deployed API |
| **2. Lease and stock:** EventBridge sweep, `LEASE_MINUTES` shortcut, `/admin/sweep`, shelters list/update | ✅ Done |
| **3. Shortage alerts and Remora dispatch:** SNS email, check-in ingest, shortage matching, `/ask` | ✅ Done and deployed (timeout raised to 29 s) |
| **4. Polish and hosting:** race panel, Amplify manual deploy, reset endpoint, empty/loading/error states, mobile layout | ✅ Done |
| **5. Submission:** README with live URL and screenshot | ✅ README done. **Open:** architecture diagram image, 3-minute demo video (script in `docs/DEMO-SCRIPT.md`), submit early on Dec 20 |

Extra work since the plan (BUILD-SPEC.md, branch `feat/reroute`): delivery, per-item shortages, reroute offers, volunteer availability, the route Lambda with Amazon Location, and Kohra styling on `/dispatch`. Deployed on Dec 18; the live results are in the README.

### Commit history (oldest → newest)
1. `docs: redesign README with AWS service icons and Mermaid diagrams`
2. `chore: scaffold Phase 0 (Terraform infra, Lambda backend, Next.js frontend, docs)`
3. `feat: initialize project structure and backend handlers for bundle management`
4. `chore: terraform init`
5. `merge: pull phase 1–2 backend, infra and frontend from origin/main`
6. `feat: add Remora AI integration and SNS shortage alerting…`
7. `feat: add admin reset handler, shared seed data, and infrastructure updates`
8. `chore: deploy phase 1–2 to ap-southeast-2 (free plan project is region-locked)`
9. `docs: add demo script, get started guide, and animate isometric lease mechanism`
10. `merge: pull phase 3–4 (SNS, Remora dispatch, admin reset, Amplify) and fix region refs`
11. `fix: raise Lambda timeout to 29s for Remora sync ingest; deploy phase 3`
12. `feat: host frontend on Amplify via manual static deploy`
13. `docs: tick race panel and budget in plan`
14. `docs: add live demo URL and dispatch screenshot to README`
15. `feat: redesign homepage as Kohra (sodium lamps in Delhi winter fog)`

---

## 9. What's left (Dec 18–20)

1. An architecture diagram image.
2. Record the 3-minute demo video (`docs/DEMO-SCRIPT.md`). Run `/admin/reset` first.
3. Freeze prod after recording, then submit early on Dec 20.
4. After judging: `terraform destroy` to stop charges, delete the map API key (`aws location delete-key`), and turn on root MFA.

## 10. Known shortcuts and risks

- No auth; volunteer identity comes from a dropdown. CORS is `*`.
- Sweeps and dispatch use table `Scan` (fine at demo scale; add a `status` GSI if the data grows).
- SMS in India needs DLT registration, so alerts go out by **email only**. Each subscriber must click the SNS confirmation link.
- The Remora key ends up in Terraform state and Lambda env vars. Keep the state bucket private and never commit `*.tfvars` (it is gitignored).
- Remora's synchronous ingest takes about 15 s, so check-in requests are slow and the UI shows a pending state.
- A stock update and a delivery that change the **same** item at the same moment: the stock update sets an absolute number, so the last write wins.
- Scans don't page past DynamoDB's 1 MB limit, and cached routes count towards it. Fine at demo size.
- When one stock update creates several shortages, the response shows only the first reroute offer (all are saved).
- Released or swept bundles keep their old `targetShelterId` until the next claim clears it.
- The map's vehicle marker is a simulated position, not live GPS.
- Seed volunteer emails are placeholders (`@example.com`). Real alerts go to the SNS subscribers listed in `alert_emails`.

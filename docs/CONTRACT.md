# Blanket Run: Reroute contract

The interface that the backend, board and map work all build against. Only the lead changes this file, and every change is announced to all workers. `docs/BUILD-SPEC.md` defines the features; this file defines the shapes.

Rules that apply everywhere:
- Coordinates are always `[lng, lat]` (GeoJSON / MapLibre order), never `{lat, lng}`.
- Every new field is optional on read, so old items, old responses and the 20-way race test keep working.
- Every error body is `{ error: string, code?: ErrorCode, bundle?: Bundle }`. `error` stays for existing clients; `code` is new.
- Times are Unix epoch ms. Stock keys are `blankets | jackets | kidsWear`.

---

## 1. Types

The frontend copy lives in `frontend/src/lib/types.ts`. The backend mirrors them in `backend/src/lib/types.ts` (records add `PK`/`SK`).

```ts
export type LngLat = [lng: number, lat: number];
export type StockKey = keyof StockCounts; // "blankets" | "jackets" | "kidsWear"

export interface RerouteOffer {
  from: string;      // shelter id the bundle is going to now (= targetShelterId when the offer was made)
  to: string;        // shelter id that ran short
  item: StockKey;    // the missing item this bundle carries
  reason: string;    // human text, e.g. "Yamuna Pushta Rain Basera is short 14 blankets; Kashmere Gate Shelter #4 is not"
  createdAt: number; // also the offer's id: reroute must echo it
}

export interface Bundle {
  // existing fields unchanged: id, items, qty, pointName, zone, status, claimedBy?, claimExpiresAt?, updatedAt
  contents?: Partial<StockCounts>; // what delivery adds to shelter stock, e.g. { blankets: 40 }
  location?: LngLat;               // the hub (pointName) position
  targetShelterId?: string;        // set at claim/confirm, or picked by the server at confirm
  rerouteOffer?: RerouteOffer;     // only while PICKED_UP; never applied automatically
  deliveredAt?: number;            // set with status DELIVERED
}

export interface Shelter {
  // existing fields unchanged: id, name, zone, stock, threshold, updatedAt
  location?: LngLat;
}

export interface VolunteerAvailability {
  available?: boolean;      // on the volunteer record; missing = available (seed data)
  availableUpdatedAt?: number;
}

export type ErrorCode =
  | "BUNDLE_TAKEN"   // claim: bundle is not AVAILABLE and not an expired LOCKED claim
  | "NOT_YOURS"      // claimedBy is someone else
  | "WRONG_STATUS"   // status does not allow this action (includes already DELIVERED)
  | "LEASE_EXPIRED"  // confirm after claimExpiresAt
  | "WRONG_SHELTER"  // deliver: shelterId !== targetShelterId
  | "NO_OFFER"       // reroute: no pending offer
  | "STALE_OFFER"    // reroute: offerCreatedAt does not match the pending offer
  | "ROUTE_UPSTREAM"; // route: Amazon Location call failed

export interface RouteResult {
  bundleId: string;
  shelterId: string;
  from: LngLat;          // hub
  to: LngLat;            // shelter
  line: LngLat[];        // decoded polyline, at least 2 points
  distanceMeters: number;
  durationSeconds: number;
  cached: boolean;
  serverTime: number;
}
```

## 2. Seed data changes

Bundles gain `contents` and `location`; shelters gain `location`. Coordinates marked `CHECK` are approximate: the map worker verifies them before the demo.

| Bundle | Hub | contents | location [lng, lat] |
|---|---|---|---|
| 101 | Hauz Khas Collection Hub | `{ blankets: 40 }` | [77.2066, 28.5494] |
| 102 | Saket Community Center | `{ jackets: 25 }` | [77.2167, 28.5245] CHECK |
| 103 | Connaught Place Dropoff | `{ kidsWear: 30 }` | [77.2167, 28.6315] |
| 104 | Kashmere Gate Depot | `{ blankets: 50 }` | [77.2280, 28.6675] |
| 105 | Mayur Vihar Phase 1 Hub | `{ blankets: 20 }` (quilts) | [77.2945, 28.6040] CHECK |
| 106 | Rajouri Garden Store | `{ jackets: 35 }` (hoodies) | [77.1215, 28.6415] |
| 107 | Lajpat Nagar Relief Point | `{ kidsWear: 18 }` | [77.2373, 28.5677] |
| 108 | Nizamuddin Station Point | `{ blankets: 45 }` | [77.2536, 28.5887] |

| Shelter | location [lng, lat] |
|---|---|
| s1 AIIMS Night Shelter | [77.2090, 28.5672] |
| s2 Yamuna Pushta Rain Basera | [77.2440, 28.6560] CHECK |
| s3 Kashmere Gate Shelter #4 | [77.2300, 28.6650] CHECK |
| s4 Anand Vihar Transit Shelter | [77.3155, 28.6469] |

Volunteers: no seed change (`available` missing = available). The frontend mock (`mock-data.ts`) carries the same values.

Demo path after `POST /admin/reset`: Harshit claims 101 with `targetShelterId: "s3"`, confirms, Yamuna Pushta (s2) blankets drop to 6, a `rerouteOffer` `{from: "s3", to: "s2", item: "blankets"}` appears on 101, Harshit accepts, delivers to s2, s2 blankets go 6 → 46.

---

## 3. Endpoints

### POST /bundles/{id}/claim (changed)

Request: `{ "volunteerId": "harshit", "targetShelterId": "s3" }` (`targetShelterId` optional).

Succeeds when the bundle is `AVAILABLE` with no `claimedBy`, **or** `LOCKED` with `claimExpiresAt < now`, in one conditional `UpdateItem`. A reclaim sets a new `claimExpiresAt`, so the sweep's own condition (`claimExpiresAt < :now`) fails and cannot undo it.

```json
200 { "bundle": { "id": "101", "status": "LOCKED", "claimedBy": "harshit", "claimExpiresAt": 1797600000000, "targetShelterId": "s3", "...": "..." }, "serverTime": 1797597300000 }
409 { "error": "Bundle already claimed", "code": "BUNDLE_TAKEN", "bundle": { "...": "current bundle" }, "serverTime": 1797597300000 }
400 { "error": "Unknown targetShelterId s9" }
404 { "error": "Bundle 999 not found" }
```

### POST /bundles/{id}/confirm (changed)

Request: `{ "volunteerId": "harshit", "targetShelterId": "s3" }` (`targetShelterId` optional; overrides the claim's).

If the bundle still has no `targetShelterId`, the server picks the shelter with the largest deficit (`threshold - stock`, below threshold only) in an item the bundle's `contents` has; ties break by shelter id. If no shelter is short of it, the largest `threshold - stock` overall for that item. The response always has `targetShelterId` set.

```json
200 { "bundle": { "id": "101", "status": "PICKED_UP", "targetShelterId": "s3", "...": "..." }, "serverTime": 1797597360000 }
409 { "error": "Cannot confirm pickup: bundle is not locked by you or lease expired", "code": "NOT_YOURS" | "WRONG_STATUS" | "LEASE_EXPIRED" }
```

### POST /bundles/{id}/deliver (new)

Request: `{ "volunteerId": "harshit", "shelterId": "s2" }`

One `TransactWriteItems`:
1. Bundle `Update`: condition `#status = PICKED_UP AND claimedBy = :vol AND targetShelterId = :shelter`; set `status = DELIVERED`, `deliveredAt`, `updatedAt`; remove `rerouteOffer`.
2. Shelter `Update`: condition `attribute_exists(PK)`; `SET stock.<key> = stock.<key> + :n` for each key in `contents`.

Because the status leaves `PICKED_UP` in the same transaction that adds stock, a second deliver fails its condition and adds nothing.

```json
200 { "bundle": { "id": "101", "status": "DELIVERED", "targetShelterId": "s2", "deliveredAt": 1797598000000, "...": "..." },
      "shelter": { "id": "s2", "stock": { "blankets": 46, "jackets": 14, "kidsWear": 10 }, "...": "..." },
      "serverTime": 1797598000000 }
409 { "error": "Cannot deliver", "code": "WRONG_STATUS" | "NOT_YOURS" | "WRONG_SHELTER", "bundle": { "...": "current bundle" } }
400 { "error": "Missing bundle id, volunteerId or shelterId" }
404 { "error": "Bundle 999 not found" }
```

The 409 `code` comes from reading the bundle after the failed condition (`ReturnValuesOnConditionCheckFailure: ALL_OLD` or a `GetItem`).

### Shortage → reroute offer (inside POST /shelters/{id}/stock)

- A **new shortage** is an item that is below threshold now and was not before (per item, not a count).
- For each new shortage item, look at `PICKED_UP` bundles where: `contents[item] > 0`, `targetShelterId !== this shelter`, no `rerouteOffer`, and the target shelter is not short of `item`. Pick the one with the largest `contents[item]`, ties by id.
- If one qualifies: write `rerouteOffer` with a conditional update (`#status = PICKED_UP AND attribute_not_exists(rerouteOffer) AND targetShelterId = :from`). No SNS for that item.
- Otherwise: the existing SNS volunteer match, skipping volunteers with `available === false`.

Response (fields added, old ones kept):

```json
200 { "shelter": { "...": "..." },
      "shortages": [ { "item": "blankets", "stock": 6, "threshold": 20, "deficit": 14 } ],
      "newShortages": ["blankets"],
      "crossedBelowThreshold": true,
      "reroute": { "bundleId": "101", "offer": { "from": "s3", "to": "s2", "item": "blankets", "reason": "...", "createdAt": 1797597500000 } },
      "dispatchAlert": null,
      "serverTime": 1797597500000 }
```

`crossedBelowThreshold` = `newShortages.length > 0`. `reroute` is `null` when no bundle qualified; then `dispatchAlert` is set as before.

### POST /bundles/{id}/reroute (new)

Request: `{ "volunteerId": "harshit", "accept": true, "offerCreatedAt": 1797597500000 }`

- Accept, one conditional `UpdateItem`: `#status = PICKED_UP AND claimedBy = :vol AND rerouteOffer.createdAt = :offerCreatedAt AND targetShelterId = rerouteOffer.from`; set `targetShelterId = rerouteOffer.to`, remove `rerouteOffer`.
- Decline: same condition; remove `rerouteOffer`, then run the SNS volunteer match for the `to` shelter (unavailable volunteers excluded).

```json
200 { "bundle": { "id": "101", "status": "PICKED_UP", "targetShelterId": "s2", "...": "no rerouteOffer" }, "accepted": true, "previousShelterId": "s3", "dispatchAlert": null, "serverTime": 1797597600000 }
200 { "bundle": { "...": "targetShelterId still s3" }, "accepted": false, "previousShelterId": "s3", "dispatchAlert": { "volunteerId": "prasanna", "...": "..." }, "serverTime": 1797597600000 }
409 { "error": "Cannot reroute", "code": "NO_OFFER" | "STALE_OFFER" | "NOT_YOURS" | "WRONG_STATUS", "bundle": { "...": "current bundle" } }
400 { "error": "Missing volunteerId, accept or offerCreatedAt" }
404 { "error": "Bundle 999 not found" }
```

### POST /checkins (changed)

Request: `{ "volunteerId": "prasanna", "note": "Stuck at work tonight", "available": false }`

`available` is optional; when sent it must be a boolean (else 400) and is stored on the volunteer item with `availableUpdatedAt`. When omitted the stored value is unchanged. Matching never picks `available === false`, whatever the note says. `note` stays required.

```json
200 { "ok": true, "volunteerId": "prasanna", "note": "Stuck at work tonight", "available": false, "remoraIngested": true, "serverTime": 1797597000000 }
400 { "error": "available must be true or false" }
```

### GET /bundles/{id}/route?to={shelterId} (new)

Route from the bundle's hub to a shelter. `to` defaults to `targetShelterId` (the map passes the old target explicitly to draw the dimmed line). Only this Lambda gets `geo-routes:CalculateRoutes`.

Cache: one item per pair, `PK = "ROUTE#<bundleId>"`, `SK = "TO#<shelterId>"`, holding the `RouteResult` fields. Every existing scan must ignore it: `list-bundles` / `list-shelters` / sweep already filter by `BUNDLE#` / `SHELTER#` prefix; `shelter-update` and `ask-dispatch` scan the whole table and must filter by prefix too. `admin-reset` leaves cached routes alone (hub and shelter positions do not change).

```json
200 { "bundleId": "101", "shelterId": "s2", "from": [77.2066, 28.5494], "to": [77.244, 28.656], "line": [[77.2066, 28.5494], [77.21, 28.56], "..."], "distanceMeters": 15420, "durationSeconds": 2280, "cached": false, "serverTime": 1797597600000 }
400 { "error": "Missing bundle id" }
404 { "error": "Bundle 999 not found" } | { "error": "Shelter s9 not found" } | { "error": "No location for bundle 101 or shelter s2" }
409 { "error": "Bundle 101 has no target shelter; pass ?to=", "code": "WRONG_STATUS" }
502 { "error": "Route service failed", "code": "ROUTE_UPSTREAM" }
```

The frontend treats any non-200 as "no route": the board keeps working without the map.

---

## 4. All 409 cases

| Endpoint | When | code |
|---|---|---|
| claim | not AVAILABLE, and not (LOCKED with expired lease) | BUNDLE_TAKEN |
| confirm | not LOCKED | WRONG_STATUS |
| confirm | claimedBy ≠ volunteerId | NOT_YOURS |
| confirm | lease expired | LEASE_EXPIRED |
| release | not LOCKED by this volunteer | WRONG_STATUS / NOT_YOURS |
| deliver | not PICKED_UP (includes a second deliver) | WRONG_STATUS |
| deliver | claimedBy ≠ volunteerId | NOT_YOURS |
| deliver | shelterId ≠ targetShelterId | WRONG_SHELTER |
| reroute | no rerouteOffer | NO_OFFER |
| reroute | offerCreatedAt differs, or target changed since the offer | STALE_OFFER |
| reroute | claimedBy ≠ volunteerId | NOT_YOURS |
| reroute | not PICKED_UP | WRONG_STATUS |
| route | no target and no `?to=` | WRONG_STATUS |

---

## 5. `<DispatchMap />`

`frontend/src/components/DispatchMap.tsx`, default export, client-only. The board loads it with `next/dynamic(..., { ssr: false })`. It fetches its own routes (map-owned helper, not `api.ts`) and renders nothing harmful on failure.

```ts
export interface DispatchMapProps {
  bundles: Bundle[];             // hubs = bundles with location; active routes = PICKED_UP with targetShelterId
  shelters: Shelter[];           // short shelters (any stock < threshold) flicker
  focusBundleId?: string;        // bundle to frame and animate ("Simulated position")
  apiUrl?: string;               // NEXT_PUBLIC_API_URL; missing = fixture routes
  onError?: (message: string) => void; // map or route failed; the board shows a note and carries on
}
```

The map detects a reroute itself: when a bundle's `targetShelterId` changes between renders, it dims the old line and draws the new one with the reason and ETA. The browser key comes from `NEXT_PUBLIC_LOCATION_API_KEY`; with no key the component calls `onError` and renders nothing.

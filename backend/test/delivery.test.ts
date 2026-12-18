import { test } from "node:test";
import assert from "node:assert/strict";
import { call, fake, seed } from "./helpers.ts";
import { ddb } from "../src/lib/db.ts";
import { pickTargetShelter } from "../src/lib/dispatch.ts";
import { createSeedItems } from "../src/lib/seed-data.ts";
import { handler as claim } from "../src/handlers/claim-bundle.ts";
import { handler as confirm } from "../src/handlers/confirm-pickup.ts";
import { handler as deliver } from "../src/handlers/deliver-bundle.ts";
import { handler as sweep } from "../src/handlers/sweep-expired-claims.ts";
import { handler as release } from "../src/handlers/release-bundle.ts";

async function pickUp(id: string, volunteerId: string, targetShelterId?: string) {
  assert.equal((await call(claim, id, { volunteerId, targetShelterId })).status, 200);
  return call(confirm, id, { volunteerId });
}

test("20 concurrent claims: exactly one wins", async () => {
  seed();
  const results = await Promise.all(
    Array.from({ length: 20 }, (_, i) => call(claim, "101", { volunteerId: `v${i}` })),
  );
  assert.equal(results.filter((r) => r.status === 200).length, 1);
  const lost = results.filter((r) => r.status === 409);
  assert.equal(lost.length, 19);
  assert.ok(lost.every((r) => r.body.code === "BUNDLE_TAKEN"));
});

test("claim validates targetShelterId and stores it", async () => {
  seed();
  assert.equal((await call(claim, "101", { volunteerId: "harshit", targetShelterId: "s9" })).status, 400);
  assert.equal((await call(claim, "999", { volunteerId: "harshit" })).status, 404);
  const ok = await call(claim, "101", { volunteerId: "harshit", targetShelterId: "s3" });
  assert.equal(ok.body.bundle.targetShelterId, "s3");
});

test("confirm picks the neediest shelter when no target", async () => {
  seed();
  const res = await pickUp("101", "harshit");
  assert.equal(res.status, 200);
  assert.equal(res.body.bundle.status, "PICKED_UP");
  // Seed: no shelter short of blankets; largest threshold - stock is s1 (15 - 18 = -3).
  assert.equal(res.body.bundle.targetShelterId, "s1");
});

test("pickTargetShelter prefers the largest deficit in a carried item", () => {
  const { shelters } = createSeedItems(0);
  shelters[3].stock.blankets = 2; // s4 short by 10
  shelters[1].stock.jackets = 0; // s2 short of jackets, irrelevant for blankets
  assert.equal(pickTargetShelter({ contents: { blankets: 40 } }, shelters), "s4");
  assert.equal(pickTargetShelter({ contents: { jackets: 25 } }, shelters), "s2");
});

test("confirm 409 codes", async () => {
  seed();
  assert.equal((await call(confirm, "101", { volunteerId: "harshit" })).body.code, "WRONG_STATUS");
  await call(claim, "101", { volunteerId: "harshit" });
  assert.equal((await call(confirm, "101", { volunteerId: "prasanna" })).body.code, "NOT_YOURS");
  fake.put({ ...fake.get("BUNDLE#101"), claimExpiresAt: Date.now() - 1 });
  assert.equal((await call(confirm, "101", { volunteerId: "harshit" })).body.code, "LEASE_EXPIRED");
});

test("deliver adds stock once; wrong volunteer, wrong shelter and double delivery get 409", async () => {
  seed();
  await pickUp("101", "harshit", "s3");

  const wrongVol = await call(deliver, "101", { volunteerId: "prasanna", shelterId: "s3" });
  assert.equal(wrongVol.status, 409);
  assert.equal(wrongVol.body.code, "NOT_YOURS");

  const wrongShelter = await call(deliver, "101", { volunteerId: "harshit", shelterId: "s2" });
  assert.equal(wrongShelter.status, 409);
  assert.equal(wrongShelter.body.code, "WRONG_SHELTER");
  assert.equal(fake.get("SHELTER#s2")!.stock.blankets, 24);

  const ok = await call(deliver, "101", { volunteerId: "harshit", shelterId: "s3" });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.bundle.status, "DELIVERED");
  assert.ok(ok.body.bundle.deliveredAt);
  assert.equal(ok.body.shelter.stock.blankets, 62);
  assert.equal(ok.body.shelter.stock.jackets, 9);

  const again = await call(deliver, "101", { volunteerId: "harshit", shelterId: "s3" });
  assert.equal(again.status, 409);
  assert.equal(again.body.code, "WRONG_STATUS");
  assert.equal(fake.get("SHELTER#s3")!.stock.blankets, 62);
});

test("deliver: 400 / 404 / not picked up", async () => {
  seed();
  assert.equal((await call(deliver, "101", { volunteerId: "harshit" })).status, 400);
  assert.equal((await call(deliver, "999", { volunteerId: "harshit", shelterId: "s3" })).status, 404);
  const notPicked = await call(deliver, "101", { volunteerId: "harshit", shelterId: "s3" });
  assert.equal(notPicked.body.code, "WRONG_STATUS");
  await pickUp("101", "harshit", "s3");
  fake.put({ ...fake.get("BUNDLE#101"), targetShelterId: "s9" }); // target shelter deleted since pickup
  assert.equal((await call(deliver, "101", { volunteerId: "harshit", shelterId: "s9" })).status, 404);
  assert.equal(fake.get("BUNDLE#101")!.status, "PICKED_UP");
});

test("claim takes over an expired lease; a sweep running at the same time cannot undo it", async () => {
  seed();
  fake.put({
    ...fake.get("BUNDLE#101"),
    status: "LOCKED",
    claimedBy: "prasanna",
    claimExpiresAt: Date.now() - 1000,
    targetShelterId: "s1",
  });

  // A live lease still blocks.
  fake.put({ ...fake.get("BUNDLE#102"), status: "LOCKED", claimedBy: "prasanna", claimExpiresAt: Date.now() + 60_000 });
  assert.equal((await call(claim, "102", { volunteerId: "harshit" })).body.code, "BUNDLE_TAKEN");

  // Interleave: the sweep scans (sees 101 expired), then Harshit claims, then the sweep writes.
  const send = (ddb as any).send;
  let claimed: { status: number; body: any } | undefined;
  (ddb as any).send = async (cmd: any) => {
    const res = await send(cmd);
    if (cmd.constructor.name === "ScanCommand" && !claimed) {
      claimed = await call(claim, "101", { volunteerId: "harshit" });
    }
    return res;
  };
  try {
    const swept = await call(sweep, undefined);
    assert.equal(swept.body.sweptCount, 0);
  } finally {
    (ddb as any).send = send;
  }

  assert.equal(claimed!.status, 200);
  const b = fake.get("BUNDLE#101")!;
  assert.equal(b.status, "LOCKED");
  assert.equal(b.claimedBy, "harshit");
  assert.equal(b.targetShelterId, undefined); // previous claimer's target cleared
});

test("sweep releases an expired lease nobody reclaimed", async () => {
  seed();
  fake.put({ ...fake.get("BUNDLE#101"), status: "LOCKED", claimedBy: "prasanna", claimExpiresAt: Date.now() - 1000 });
  fake.put({ PK: "ROUTE#101", SK: "TO#s3", status: "LOCKED", claimExpiresAt: 0 }); // map cache item: ignored
  const swept = await call(sweep, undefined);
  assert.deepEqual(swept.body.sweptIds, ["101"]);
  assert.equal(fake.get("BUNDLE#101")!.status, "AVAILABLE");
});

/** 101 LOCKED by prasanna with a stale target and offer, as if left behind by an earlier trip. */
function putStaleLock(claimExpiresAt: number) {
  fake.put({
    ...fake.get("BUNDLE#101"),
    status: "LOCKED",
    claimedBy: "prasanna",
    claimExpiresAt,
    targetShelterId: "s1",
    rerouteOffer: { from: "s1", to: "s2", item: "blankets", reason: "stale", createdAt: 1 },
  });
}

async function assertFreshClaim() {
  const claimed = await call(claim, "101", { volunteerId: "harshit" });
  assert.equal(claimed.status, 200);
  assert.equal(claimed.body.bundle.targetShelterId, undefined);
  assert.equal(claimed.body.bundle.rerouteOffer, undefined);
  const confirmed = await call(confirm, "101", { volunteerId: "harshit" });
  assert.equal(confirmed.status, 200);
  assert.equal(confirmed.body.bundle.rerouteOffer, undefined);
  assert.equal(fake.get("BUNDLE#101")!.rerouteOffer, undefined);
}

test("release then claim: the new claim drops the stale target and reroute offer", async () => {
  seed();
  putStaleLock(Date.now() + 60_000);
  assert.equal((await call(release, "101", { volunteerId: "prasanna" })).status, 200);
  await assertFreshClaim();
});

test("sweep then claim: the new claim drops the stale target and reroute offer", async () => {
  seed();
  putStaleLock(Date.now() - 1000);
  assert.deepEqual((await call(sweep, undefined)).body.sweptIds, ["101"]);
  await assertFreshClaim();
});

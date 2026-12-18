import { test } from "node:test";
import assert from "node:assert/strict";
import { call, fake, seed } from "./helpers.ts";
import { ddb } from "../src/lib/db.ts";
import { handler as claim } from "../src/handlers/claim-bundle.ts";
import { handler as confirm } from "../src/handlers/confirm-pickup.ts";
import { handler as deliver } from "../src/handlers/deliver-bundle.ts";
import { handler as stock } from "../src/handlers/shelter-update.ts";
import { handler as reroute } from "../src/handlers/reroute-bundle.ts";
import { handler as checkin } from "../src/handlers/volunteer-checkin.ts";
import { handler as ask } from "../src/handlers/ask-dispatch.ts";
import { handler as listBundles } from "../src/handlers/list-bundles.ts";
import { handler as listShelters } from "../src/handlers/list-shelters.ts";

/** Demo setup: Harshit has 101 (40 blankets) on the way to s3, then s2 runs short of blankets. */
async function demoOffer() {
  seed();
  await call(claim, "101", { volunteerId: "harshit", targetShelterId: "s3" });
  await call(confirm, "101", { volunteerId: "harshit" });
  return call(stock, "s2", { blankets: 6 });
}

test("demo: shortage offers a reroute, accept, deliver, stock rises", async () => {
  const res = await demoOffer();
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.newShortages, ["blankets"]);
  assert.equal(res.body.crossedBelowThreshold, true);
  assert.equal(res.body.dispatchAlert, null);
  assert.equal(res.body.reroute.bundleId, "101");
  const offer = res.body.reroute.offer;
  assert.deepEqual([offer.from, offer.to, offer.item], ["s3", "s2", "blankets"]);
  assert.match(offer.reason, /Yamuna Pushta Rain Basera is short 14 blankets; Kashmere Gate Shelter #4 is not/);

  // Never rerouted automatically.
  assert.equal(fake.get("BUNDLE#101")!.targetShelterId, "s3");

  const accepted = await call(reroute, "101", { volunteerId: "harshit", accept: true, offerCreatedAt: offer.createdAt });
  assert.equal(accepted.status, 200);
  assert.equal(accepted.body.accepted, true);
  assert.equal(accepted.body.previousShelterId, "s3");
  assert.equal(accepted.body.bundle.targetShelterId, "s2");
  assert.equal(accepted.body.bundle.rerouteOffer, undefined);

  const delivered = await call(deliver, "101", { volunteerId: "harshit", shelterId: "s2" });
  assert.equal(delivered.status, 200);
  assert.equal(delivered.body.shelter.stock.blankets, 46);
});

test("reroute 409s: wrong volunteer, stale offer, duplicate accept", async () => {
  const { offer } = (await demoOffer()).body.reroute;
  const base = { accept: true, offerCreatedAt: offer.createdAt };

  assert.equal((await call(reroute, "101", { ...base, volunteerId: "prasanna" })).body.code, "NOT_YOURS");
  assert.equal(
    (await call(reroute, "101", { ...base, volunteerId: "harshit", offerCreatedAt: offer.createdAt - 1 })).body.code,
    "STALE_OFFER",
  );
  assert.equal((await call(reroute, "101", { ...base, volunteerId: "harshit" })).status, 200);
  const dup = await call(reroute, "101", { ...base, volunteerId: "harshit" });
  assert.equal(dup.status, 409);
  assert.equal(dup.body.code, "NO_OFFER");
  assert.equal(fake.get("BUNDLE#101")!.targetShelterId, "s2");
});

test("reroute: offer is stale if the target changed since it was made", async () => {
  const { offer } = (await demoOffer()).body.reroute;
  fake.put({ ...fake.get("BUNDLE#101"), targetShelterId: "s1" });
  const res = await call(reroute, "101", { volunteerId: "harshit", accept: true, offerCreatedAt: offer.createdAt });
  assert.equal(res.body.code, "STALE_OFFER");
});

test("reroute: 400 on bad body, 404 on unknown bundle, WRONG_STATUS when not picked up", async () => {
  seed();
  assert.equal((await call(reroute, "101", { volunteerId: "harshit", accept: "yes", offerCreatedAt: 1 })).status, 400);
  assert.equal((await call(reroute, "101", { volunteerId: "harshit", accept: true })).status, 400);
  assert.equal((await call(reroute, "999", { volunteerId: "harshit", accept: true, offerCreatedAt: 1 })).status, 404);
  assert.equal(
    (await call(reroute, "101", { volunteerId: "harshit", accept: true, offerCreatedAt: 1 })).body.code,
    "WRONG_STATUS",
  );
});

test("decline clears the offer, keeps the target, and runs the SNS match without unavailable volunteers", async () => {
  const { offer } = (await demoOffer()).body.reroute;
  await call(checkin, undefined, { volunteerId: "prasanna", note: "SUV, free all night in Central Delhi", available: false });

  const res = await call(reroute, "101", { volunteerId: "harshit", accept: false, offerCreatedAt: offer.createdAt });
  assert.equal(res.status, 200);
  assert.equal(res.body.accepted, false);
  assert.equal(res.body.bundle.targetShelterId, "s3");
  assert.equal(res.body.bundle.rerouteOffer, undefined);
  assert.ok(res.body.dispatchAlert);
  assert.notEqual(res.body.dispatchAlert.volunteerId, "prasanna");
});

test("no qualifying bundle: existing SNS flow", async () => {
  seed();
  const res = await call(stock, "s2", { blankets: 6 });
  assert.equal(res.body.reroute, null);
  assert.ok(res.body.dispatchAlert);
  assert.equal(res.body.dispatchAlert.volunteerId, "prasanna"); // Central Delhi + SUV
});

test("a bundle whose own target is short of the item is not offered", async () => {
  seed();
  await call(claim, "101", { volunteerId: "harshit", targetShelterId: "s3" });
  await call(confirm, "101", { volunteerId: "harshit" });
  fake.put({ ...fake.get("SHELTER#s3"), stock: { blankets: 10, jackets: 9, kidsWear: 6 } });
  const res = await call(stock, "s2", { blankets: 6 });
  assert.equal(res.body.reroute, null);
  assert.ok(res.body.dispatchAlert);
});

test("the bundle with the most of the item wins; ties by id", async () => {
  seed();
  for (const id of ["101", "108"]) {
    await call(claim, id, { volunteerId: "harshit", targetShelterId: "s3" });
    await call(confirm, id, { volunteerId: "harshit" });
  }
  // 108 carries 45 blankets, 101 carries 40.
  assert.equal((await call(stock, "s2", { blankets: 6 })).body.reroute.bundleId, "108");
});

test("shortages are detected per item; an existing shortage does not re-offer", async () => {
  seed();
  await call(claim, "101", { volunteerId: "harshit", targetShelterId: "s3" });
  await call(confirm, "101", { volunteerId: "harshit" });

  const jackets = await call(stock, "s2", { jackets: 2 });
  assert.deepEqual(jackets.body.newShortages, ["jackets"]);
  assert.equal(jackets.body.reroute, null); // 101 has no jackets

  // jackets still short, blankets newly short: only blankets is new, even though the count went 1 -> 2.
  const blankets = await call(stock, "s2", { blankets: 6 });
  assert.deepEqual(blankets.body.newShortages, ["blankets"]);
  assert.equal(blankets.body.reroute.bundleId, "101");

  const again = await call(stock, "s2", { blankets: 3 });
  assert.deepEqual(again.body.newShortages, []);
  assert.equal(again.body.crossedBelowThreshold, false);
  assert.equal(again.body.reroute, null);
  assert.equal(again.body.dispatchAlert, null);
});

test("check-in availability: validated, stored, kept when omitted, never matched when false", async () => {
  seed();
  assert.equal((await call(checkin, undefined, { volunteerId: "prasanna", note: "x", available: "no" })).status, 400);

  const off = await call(checkin, undefined, { volunteerId: "prasanna", note: "Stuck at work tonight", available: false });
  assert.equal(off.status, 200);
  assert.equal(off.body.available, false);
  await call(checkin, undefined, { volunteerId: "prasanna", note: "Actually I have my SUV in Central Delhi" });
  assert.equal(fake.get("VOL#prasanna")!.available, false);
  assert.ok(fake.get("VOL#prasanna")!.availableUpdatedAt);

  for (const v of ["harshit", "ananya"]) {
    await call(checkin, undefined, { volunteerId: v, note: "busy", available: false });
  }
  const none = await call(stock, "s2", { blankets: 6 });
  assert.equal(none.body.dispatchAlert.volunteerId, "unassigned");

  await call(checkin, undefined, { volunteerId: "ananya", note: "free", available: true });
  const back = await call(stock, "s2", { jackets: 2 });
  assert.equal(back.body.dispatchAlert.volunteerId, "ananya");
});

test("scans ignore ROUTE# cache items", async () => {
  seed();
  fake.put({ PK: "ROUTE#101", SK: "TO#s2", bundleId: "101", shelterId: "s2", status: "PICKED_UP" });
  assert.equal((await call(listBundles, undefined)).body.bundles.length, 8);
  assert.equal((await call(listShelters, undefined)).body.shelters.length, 4);
  assert.equal((await call(ask, undefined, { volunteerId: "harshit" })).status, 200);
  assert.ok((await call(stock, "s2", { blankets: 6 })).body.dispatchAlert);
});

test("a deliver landing between a stock update's read and write keeps its added stock", async () => {
  seed();
  await call(claim, "101", { volunteerId: "harshit", targetShelterId: "s3" });
  await call(confirm, "101", { volunteerId: "harshit" });

  // Interleave: the stock update reads s3, then Harshit delivers 40 blankets, then the update writes jackets.
  const send = (ddb as any).send;
  let delivered: { status: number; body: any } | undefined;
  (ddb as any).send = async (cmd: any) => {
    const res = await send(cmd);
    if (cmd.constructor.name === "GetCommand" && cmd.input.Key.PK === "SHELTER#s3" && !delivered) {
      delivered = await call(deliver, "101", { volunteerId: "harshit", shelterId: "s3" });
    }
    return res;
  };
  let res: { status: number; body: any };
  try {
    res = await call(stock, "s3", { jackets: 3 });
  } finally {
    (ddb as any).send = send;
  }

  assert.equal(delivered!.status, 200);
  assert.deepEqual(res.body.shelter.stock, { blankets: 62, jackets: 3, kidsWear: 6 });
  assert.deepEqual(fake.get("SHELTER#s3")!.stock, { blankets: 62, jackets: 3, kidsWear: 6 });
  assert.deepEqual(res.body.newShortages, ["jackets"]);
});

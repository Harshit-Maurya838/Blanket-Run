// GET /bundles/{id}/route with DynamoDB and Amazon Location mocked; no AWS calls.
import { afterEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { ddb } from "../src/lib/db.ts";
import { geoRoutes } from "../src/lib/geo-routes.ts";
import { handler } from "../src/handlers/get-route.ts";

const HUB: [number, number] = [77.2066, 28.5494];
const S2: [number, number] = [77.244, 28.656];
const S3: [number, number] = [77.23, 28.665];

type Items = Record<string, Record<string, unknown>>;
let table: Items;
let puts: Record<string, unknown>[];
let geoCalls: { Origin?: number[]; Destination?: number[] }[];

function seed(extra: Items = {}) {
  table = {
    "BUNDLE#101|META": { PK: "BUNDLE#101", SK: "META", id: "101", location: HUB, targetShelterId: "s3" },
    "BUNDLE#102|META": { PK: "BUNDLE#102", SK: "META", id: "102", location: HUB },
    "BUNDLE#103|META": { PK: "BUNDLE#103", SK: "META", id: "103", targetShelterId: "s2" },
    "SHELTER#s2|META": { PK: "SHELTER#s2", SK: "META", id: "s2", location: S2 },
    "SHELTER#s3|META": { PK: "SHELTER#s3", SK: "META", id: "s3", location: S3 },
    ...extra,
  };
  puts = [];
  geoCalls = [];
}

function mockDdb({ failPut = false } = {}) {
  mock.method(ddb, "send", async (cmd: unknown) => {
    if (cmd instanceof GetCommand) {
      const k = cmd.input.Key as { PK: string; SK: string };
      return { Item: table[`${k.PK}|${k.SK}`] };
    }
    if (cmd instanceof PutCommand) {
      if (failPut) throw Object.assign(new Error("throttled"), { name: "ProvisionedThroughputExceededException" });
      puts.push(cmd.input.Item as Record<string, unknown>);
      return {};
    }
    throw new Error("unexpected command");
  });
}

function mockGeo(reply: () => unknown) {
  mock.method(geoRoutes, "send", async (cmd: { input: { Origin?: number[]; Destination?: number[] } }) => {
    geoCalls.push(cmd.input);
    return reply();
  });
}

const twoLegs = () => ({
  Routes: [
    {
      Summary: { Distance: 15807.4, Duration: 1323.2 },
      Legs: [
        { Geometry: { LineString: [HUB, [77.22, 28.6]] } },
        { Geometry: { LineString: [[77.22, 28.6], S3] } },
      ],
    },
  ],
});

async function call(id: string | undefined, to?: string) {
  const res = (await handler(
    { pathParameters: id ? { id } : undefined, queryStringParameters: to ? { to } : undefined } as never,
    {} as never,
    () => {},
  )) as { statusCode: number; body: string };
  return { status: res.statusCode, body: JSON.parse(res.body) };
}

afterEach(() => mock.restoreAll());

test("400 without a bundle id", async () => {
  seed();
  mockDdb();
  assert.deepEqual(await call(undefined), { status: 400, body: { error: "Missing bundle id" } });
});

test("404 for an unknown bundle", async () => {
  seed();
  mockDdb();
  assert.deepEqual(await call("999"), { status: 404, body: { error: "Bundle 999 not found" } });
});

test("409 WRONG_STATUS when there is no target and no ?to=", async () => {
  seed();
  mockDdb();
  const r = await call("102");
  assert.equal(r.status, 409);
  assert.equal(r.body.code, "WRONG_STATUS");
  assert.equal(r.body.error, "Bundle 102 has no target shelter; pass ?to=");
});

test("miss: computes from target, joins legs, caches at ROUTE#/TO#", async () => {
  seed();
  mockDdb();
  mockGeo(twoLegs);
  const r = await call("101");
  assert.equal(r.status, 200);
  assert.deepEqual(geoCalls[0].Origin, HUB);
  assert.deepEqual(geoCalls[0].Destination, S3);
  assert.equal(r.body.shelterId, "s3");
  assert.deepEqual(r.body.from, HUB);
  assert.deepEqual(r.body.to, S3);
  assert.equal(r.body.line.length, 4);
  assert.equal(r.body.distanceMeters, 15807);
  assert.equal(r.body.durationSeconds, 1323);
  assert.equal(r.body.cached, false);
  assert.equal(typeof r.body.serverTime, "number");
  assert.equal(puts.length, 1);
  assert.equal(puts[0].PK, "ROUTE#101");
  assert.equal(puts[0].SK, "TO#s3");
});

test("?to= overrides the target (dimmed old line)", async () => {
  seed();
  mockDdb();
  mockGeo(twoLegs);
  const r = await call("101", "s2");
  assert.equal(r.status, 200);
  assert.equal(r.body.shelterId, "s2");
  assert.deepEqual(geoCalls[0].Destination, S2);
});

test("hit: returns the cached route without calling Amazon Location", async () => {
  const cached = {
    PK: "ROUTE#101", SK: "TO#s3", bundleId: "101", shelterId: "s3", from: HUB, to: S3,
    line: [HUB, S3], distanceMeters: 100, durationSeconds: 60, updatedAt: 1,
  };
  seed({ "ROUTE#101|TO#s3": cached });
  mockDdb();
  mockGeo(twoLegs);
  const r = await call("101");
  assert.equal(r.status, 200);
  assert.equal(r.body.cached, true);
  assert.equal(r.body.distanceMeters, 100);
  assert.equal(r.body.PK, undefined, "no table keys in the response");
  assert.equal(geoCalls.length, 0);
  assert.equal(puts.length, 0);
});

test("404 for an unknown shelter and for missing locations", async () => {
  seed();
  mockDdb();
  mockGeo(twoLegs);
  assert.deepEqual(await call("101", "s9"), { status: 404, body: { error: "Shelter s9 not found" } });
  assert.deepEqual(await call("103"), { status: 404, body: { error: "No location for bundle 103 or shelter s2" } });
  assert.equal(geoCalls.length, 0);
});

test("502 ROUTE_UPSTREAM when Amazon Location throws or finds no route; nothing cached", async () => {
  seed();
  mockDdb();
  mockGeo(() => {
    throw Object.assign(new Error("denied"), { name: "AccessDeniedException" });
  });
  const err = mock.method(console, "error", () => {});
  assert.deepEqual(await call("101"), { status: 502, body: { error: "Route service failed", code: "ROUTE_UPSTREAM" } });
  mock.restoreAll();
  mockDdb();
  mockGeo(() => ({ Routes: [] }));
  assert.deepEqual(await call("101"), { status: 502, body: { error: "Route service failed", code: "ROUTE_UPSTREAM" } });
  assert.equal(err.mock.callCount(), 1);
  assert.equal(puts.length, 0);
});

test("a failed cache write still returns the route", async () => {
  seed();
  mockDdb({ failPut: true });
  mockGeo(twoLegs);
  mock.method(console, "error", () => {});
  const r = await call("101");
  assert.equal(r.status, 200);
  assert.equal(r.body.cached, false);
});

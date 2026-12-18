import type { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE_NAME } from "../lib/db.ts";
import { json } from "../lib/http.ts";
import { calculateRoute, type LngLat } from "../lib/geo-routes.ts";
import type { BundleRecord, ShelterRecord } from "../lib/types.ts";

// shortcut: CONTRACT §1 fields not yet in lib/types.ts on this branch; drop once feat/backend's types merge.
type Bundle = BundleRecord & { location?: LngLat; targetShelterId?: string };
type Shelter = ShelterRecord & { location?: LngLat };

interface CachedRoute {
  bundleId: string;
  shelterId: string;
  from: LngLat;
  to: LngLat;
  line: LngLat[];
  distanceMeters: number;
  durationSeconds: number;
}

/** GET /bundles/{id}/route?to={shelterId}. See docs/CONTRACT.md §3. */
export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  const id = event.pathParameters?.id;
  if (!id) return json(400, { error: "Missing bundle id" });

  const bundle = (await ddb.send(new GetCommand({ TableName: TABLE_NAME, Key: { PK: `BUNDLE#${id}`, SK: "META" } })))
    .Item as Bundle | undefined;
  if (!bundle) return json(404, { error: `Bundle ${id} not found` });

  const to = event.queryStringParameters?.to?.trim() || bundle.targetShelterId;
  if (!to) return json(409, { error: `Bundle ${id} has no target shelter; pass ?to=`, code: "WRONG_STATUS" });

  // ROUTE# items sit outside the BUNDLE#/SHELTER#/VOL# prefixes every scan filters on.
  const cacheKey = { PK: `ROUTE#${id}`, SK: `TO#${to}` };
  const hit = (await ddb.send(new GetCommand({ TableName: TABLE_NAME, Key: cacheKey }))).Item as CachedRoute | undefined;
  if (hit) return json(200, { ...pick(hit), cached: true, serverTime: Date.now() });

  const shelter = (await ddb.send(new GetCommand({ TableName: TABLE_NAME, Key: { PK: `SHELTER#${to}`, SK: "META" } })))
    .Item as Shelter | undefined;
  if (!shelter) return json(404, { error: `Shelter ${to} not found` });
  if (!bundle.location || !shelter.location) {
    return json(404, { error: `No location for bundle ${id} or shelter ${to}` });
  }

  let route;
  try {
    route = await calculateRoute(bundle.location, shelter.location);
  } catch (err) {
    console.error("CalculateRoutes failed", (err as Error).name, (err as Error).message);
  }
  if (!route) return json(502, { error: "Route service failed", code: "ROUTE_UPSTREAM" });

  const result: CachedRoute = { bundleId: id, shelterId: to, from: bundle.location, to: shelter.location, ...route };
  try {
    await ddb.send(new PutCommand({ TableName: TABLE_NAME, Item: { ...cacheKey, ...result, updatedAt: Date.now() } }));
  } catch (err) {
    console.error("Route cache write failed", (err as Error).name); // the route is still good; next call recomputes
  }
  return json(200, { ...result, cached: false, serverTime: Date.now() });
};

function pick(r: CachedRoute): CachedRoute {
  const { bundleId, shelterId, from, to, line, distanceMeters, durationSeconds } = r;
  return { bundleId, shelterId, from, to, line, distanceMeters, durationSeconds };
}

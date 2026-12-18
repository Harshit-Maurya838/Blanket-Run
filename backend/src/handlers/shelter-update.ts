import type { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { GetCommand, ScanCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE_NAME } from "../lib/db.ts";
import {
  dispatchShortageAlert,
  getShortages,
  STOCK_KEYS,
  rerouteCandidates,
} from "../lib/dispatch.ts";
import { isConditionalCheckFailed, json, parseBody } from "../lib/http.ts";
import type {
  BundleRecord,
  RerouteOffer,
  ShelterRecord,
  StockKey,
} from "../lib/types.ts";

interface StockBody {
  blankets?: number;
  jackets?: number;
  kidsWear?: number;
}

/** Offer the best qualifying PICKED_UP bundle to `shelter` for `item`; never reroutes by itself. */
async function offerReroute(
  shelter: ShelterRecord,
  item: StockKey,
  deficit: number,
  bundles: BundleRecord[],
  shelters: ShelterRecord[],
  now: number,
): Promise<{ bundleId: string; offer: RerouteOffer } | null> {
  for (const bundle of rerouteCandidates(bundles, shelters, shelter, item)) {
    const from = shelters.find((s) => s.id === bundle.targetShelterId)!;
    const offer: RerouteOffer = {
      from: from.id,
      to: shelter.id,
      item,
      reason: `${shelter.name} is short ${deficit} ${item}; ${from.name} is not`,
      createdAt: now,
    };
    try {
      await ddb.send(
        new UpdateCommand({
          TableName: TABLE_NAME,
          Key: { PK: bundle.PK, SK: "META" },
          ConditionExpression:
            "#status = :pickedUp AND attribute_not_exists(rerouteOffer) AND targetShelterId = :from",
          UpdateExpression: "SET rerouteOffer = :offer, updatedAt = :now",
          ExpressionAttributeNames: { "#status": "status" },
          ExpressionAttributeValues: {
            ":pickedUp": "PICKED_UP",
            ":from": from.id,
            ":offer": offer,
            ":now": now,
          },
        }),
      );
      bundle.rerouteOffer = offer; // so a second shortage item in this request skips it
      return { bundleId: bundle.id, offer };
    } catch (err) {
      if (!isConditionalCheckFailed(err)) throw err;
      // Bundle changed since the scan (delivered, offered, rerouted): try the next one.
    }
  }
  return null;
}

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  const id = event.pathParameters?.id;
  const body = parseBody<StockBody>(event.body);

  if (!id || !body) {
    return json(400, { error: "Missing shelter id or stock payload" });
  }

  const key = { PK: `SHELTER#${id}`, SK: "META" };
  const existing = await ddb.send(
    new GetCommand({ TableName: TABLE_NAME, Key: key }),
  );

  if (!existing.Item) {
    return json(404, { error: `Shelter ${id} not found` });
  }

  const current = existing.Item as ShelterRecord;
  // Set only the keys that were sent, so a concurrent deliver's increment of another key is kept.
  const sent = STOCK_KEYS.filter((k) => typeof body[k] === "number" && body[k] >= 0);
  const names: Record<string, string> = { "#stock": "stock" };
  const values: Record<string, unknown> = {};
  for (const [i, k] of sent.entries()) {
    names[`#k${i}`] = k;
    values[`:v${i}`] = Math.floor(body[k]!);
  }

  const now = Date.now();
  const updated = await ddb.send(
    new UpdateCommand({
      TableName: TABLE_NAME,
      Key: key,
      UpdateExpression: `SET ${[...sent.map((_, i) => `#stock.#k${i} = :v${i}`), "updatedAt = :now"].join(", ")}`,
      ExpressionAttributeNames: sent.length > 0 ? names : undefined,
      ExpressionAttributeValues: { ...values, ":now": now },
      ReturnValues: "ALL_NEW",
    }),
  );

  const shelter = updated.Attributes as ShelterRecord;
  const prevShortItems = getShortages(current.stock, current.threshold).map((s) => s.item);
  const shortages = getShortages(shelter.stock, shelter.threshold);
  // Per item: a shortage is new if that item was not below threshold before this update.
  const fresh = shortages.filter((s) => !prevShortItems.includes(s.item));

  let reroute: { bundleId: string; offer: RerouteOffer } | null = null;
  const unhandled: typeof fresh = [];
  if (fresh.length > 0) {
    const scan = await ddb.send(
      new ScanCommand({
        TableName: TABLE_NAME,
        FilterExpression: "(begins_with(PK, :b) OR begins_with(PK, :s)) AND SK = :meta",
        ExpressionAttributeValues: { ":b": "BUNDLE#", ":s": "SHELTER#", ":meta": "META" },
      }),
    );
    const items = scan.Items ?? [];
    const bundles = items.filter((i) => String(i.PK).startsWith("BUNDLE#")) as BundleRecord[];
    const shelters = items.filter((i) => String(i.PK).startsWith("SHELTER#")) as ShelterRecord[];
    for (const s of fresh) {
      const offered = await offerReroute(shelter, s.item, s.deficit, bundles, shelters, now);
      if (offered) reroute ??= offered;
      else unhandled.push(s);
    }
  }

  const dispatchAlert =
    unhandled.length > 0 ? await dispatchShortageAlert(shelter, unhandled) : null;

  return json(200, {
    shelter,
    shortages,
    newShortages: fresh.map((s) => s.item),
    crossedBelowThreshold: fresh.length > 0,
    reroute,
    dispatchAlert,
    serverTime: now,
  });
};

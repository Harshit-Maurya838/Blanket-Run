import type { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { GetCommand, TransactWriteCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE_NAME } from "../lib/db.ts";
import { STOCK_KEYS } from "../lib/dispatch.ts";
import { json, parseBody } from "../lib/http.ts";
import type { BundleRecord } from "../lib/types.ts";

interface DeliverBody {
  volunteerId?: string;
  shelterId?: string;
}

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  const id = event.pathParameters?.id;
  const body = parseBody<DeliverBody>(event.body);
  const volunteerId = body?.volunteerId?.trim();
  const shelterId = body?.shelterId?.trim();

  if (!id || !volunteerId || !shelterId) {
    return json(400, { error: "Missing bundle id, volunteerId or shelterId" });
  }

  const bundleKey = { PK: `BUNDLE#${id}`, SK: "META" };
  const shelterKey = { PK: `SHELTER#${shelterId}`, SK: "META" };
  const getBundle = async () =>
    (await ddb.send(new GetCommand({ TableName: TABLE_NAME, Key: bundleKey })))
      .Item as BundleRecord | undefined;

  const bundle = await getBundle();
  if (!bundle) {
    return json(404, { error: `Bundle ${id} not found` });
  }

  const now = Date.now();
  const keys = STOCK_KEYS.filter((k) => (bundle.contents?.[k] ?? 0) > 0);
  const stockNames: Record<string, string> = { "#stock": "stock" };
  const stockValues: Record<string, unknown> = { ":now": now };
  for (const [i, k] of keys.entries()) {
    stockNames[`#k${i}`] = k;
    stockValues[`:n${i}`] = bundle.contents![k];
  }
  const stockSet = keys.map((_, i) => `#stock.#k${i} = #stock.#k${i} + :n${i}`);

  try {
    // Status leaves PICKED_UP in the same transaction that adds stock, so a second deliver adds nothing.
    await ddb.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              TableName: TABLE_NAME,
              Key: bundleKey,
              ConditionExpression:
                "#status = :pickedUp AND claimedBy = :vol AND targetShelterId = :shelter",
              UpdateExpression:
                "SET #status = :delivered, deliveredAt = :now, updatedAt = :now REMOVE rerouteOffer",
              ExpressionAttributeNames: { "#status": "status" },
              ExpressionAttributeValues: {
                ":pickedUp": "PICKED_UP",
                ":delivered": "DELIVERED",
                ":vol": volunteerId,
                ":shelter": shelterId,
                ":now": now,
              },
            },
          },
          {
            Update: {
              TableName: TABLE_NAME,
              Key: shelterKey,
              ConditionExpression: "attribute_exists(PK)",
              UpdateExpression: `SET ${["updatedAt = :now", ...stockSet].join(", ")}`,
              ExpressionAttributeNames: keys.length > 0 ? stockNames : undefined,
              ExpressionAttributeValues: stockValues,
            },
          },
        ],
      }),
    );
  } catch (err) {
    const { name, CancellationReasons: reasons } = err as {
      name?: string;
      CancellationReasons?: { Code?: string }[];
    };
    if (name !== "TransactionCanceledException") throw err;
    if (reasons?.[0]?.Code !== "ConditionalCheckFailed") {
      if (reasons?.[1]?.Code === "ConditionalCheckFailed") {
        return json(404, { error: `Shelter ${shelterId} not found` });
      }
      throw err;
    }
    const current = await getBundle();
    const code =
      current?.status !== "PICKED_UP"
        ? "WRONG_STATUS"
        : current.claimedBy !== volunteerId
          ? "NOT_YOURS"
          : "WRONG_SHELTER";
    return json(409, { error: "Cannot deliver", code, bundle: current, serverTime: now });
  }

  const [delivered, shelter] = await Promise.all([
    getBundle(),
    ddb.send(new GetCommand({ TableName: TABLE_NAME, Key: shelterKey })),
  ]);

  return json(200, { bundle: delivered, shelter: shelter.Item, serverTime: now });
};

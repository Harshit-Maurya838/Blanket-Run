import type { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { GetCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE_NAME } from "../lib/db.ts";
import { json, parseBody } from "../lib/http.ts";
import type { ShelterRecord, StockCounts } from "../lib/types.ts";

interface StockBody {
  blankets?: number;
  jackets?: number;
  kidsWear?: number;
}

function getShortages(stock: StockCounts, threshold: StockCounts) {
  const keys: (keyof StockCounts)[] = ["blankets", "jackets", "kidsWear"];
  return keys
    .filter((k) => stock[k] < threshold[k])
    .map((k) => ({
      item: k,
      stock: stock[k],
      threshold: threshold[k],
      deficit: threshold[k] - stock[k],
    }));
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
  const nextStock: StockCounts = {
    blankets:
      typeof body.blankets === "number" && body.blankets >= 0
        ? Math.floor(body.blankets)
        : current.stock.blankets,
    jackets:
      typeof body.jackets === "number" && body.jackets >= 0
        ? Math.floor(body.jackets)
        : current.stock.jackets,
    kidsWear:
      typeof body.kidsWear === "number" && body.kidsWear >= 0
        ? Math.floor(body.kidsWear)
        : current.stock.kidsWear,
  };

  const now = Date.now();
  const updated = await ddb.send(
    new UpdateCommand({
      TableName: TABLE_NAME,
      Key: key,
      UpdateExpression: "SET stock = :stock, updatedAt = :now",
      ExpressionAttributeValues: {
        ":stock": nextStock,
        ":now": now,
      },
      ReturnValues: "ALL_NEW",
    }),
  );

  const shelter = updated.Attributes as ShelterRecord;
  const prevShortages = getShortages(current.stock, current.threshold);
  const shortages = getShortages(shelter.stock, shelter.threshold);
  const crossedBelowThreshold =
    shortages.length > prevShortages.length ||
    (shortages.length > 0 && prevShortages.length === 0);

  return json(200, {
    shelter,
    shortages,
    crossedBelowThreshold,
    serverTime: now,
  });
};

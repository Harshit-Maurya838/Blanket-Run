import type { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { PutCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE_NAME } from "../lib/db.ts";
import { json } from "../lib/http.ts";
import { createSeedItems } from "../lib/seed-data.ts";

export const handler: APIGatewayProxyHandlerV2 = async () => {
  const now = Date.now();
  const { bundles, shelters, volunteers } = createSeedItems(now);
  const allItems = [...bundles, ...shelters, ...volunteers];

  await Promise.all(
    allItems.map((item) =>
      ddb.send(
        new PutCommand({
          TableName: TABLE_NAME,
          Item: item,
        }),
      ),
    ),
  );

  return json(200, {
    ok: true,
    bundlesCount: bundles.length,
    sheltersCount: shelters.length,
    volunteersCount: volunteers.length,
    serverTime: now,
  });
};

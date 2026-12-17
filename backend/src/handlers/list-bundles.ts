import type { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { ScanCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE_NAME } from "../lib/db.ts";
import { json } from "../lib/http.ts";
import type { BundleRecord } from "../lib/types.ts";

export const handler: APIGatewayProxyHandlerV2 = async () => {
  const result = await ddb.send(
    new ScanCommand({
      TableName: TABLE_NAME,
      FilterExpression: "begins_with(PK, :prefix) AND SK = :meta",
      ExpressionAttributeValues: {
        ":prefix": "BUNDLE#",
        ":meta": "META",
      },
    }),
  );

  const bundles = ((result.Items ?? []) as BundleRecord[]).sort((a, b) =>
    a.id.localeCompare(b.id),
  );

  return json(200, {
    bundles,
    serverTime: Date.now(),
  });
};

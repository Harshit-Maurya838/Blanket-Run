import type { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { ScanCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE_NAME } from "../lib/db.ts";
import { json } from "../lib/http.ts";
import type { ShelterRecord } from "../lib/types.ts";

export const handler: APIGatewayProxyHandlerV2 = async () => {
  const result = await ddb.send(
    new ScanCommand({
      TableName: TABLE_NAME,
      FilterExpression: "begins_with(PK, :prefix) AND SK = :meta",
      ExpressionAttributeValues: {
        ":prefix": "SHELTER#",
        ":meta": "META",
      },
    }),
  );

  const shelters = ((result.Items ?? []) as ShelterRecord[]).sort((a, b) =>
    a.id.localeCompare(b.id),
  );

  return json(200, {
    shelters,
    serverTime: Date.now(),
  });
};

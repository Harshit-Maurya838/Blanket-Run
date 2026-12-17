import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
  ScheduledEvent,
} from "aws-lambda";
import { ScanCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE_NAME } from "../lib/db.ts";
import { isConditionalCheckFailed, json } from "../lib/http.ts";
import type { BundleRecord } from "../lib/types.ts";

export const handler = async (
  _event: APIGatewayProxyEventV2 | ScheduledEvent,
): Promise<APIGatewayProxyStructuredResultV2> => {
  const now = Date.now();

  const scan = await ddb.send(
    new ScanCommand({
      TableName: TABLE_NAME,
      FilterExpression:
        "begins_with(PK, :prefix) AND SK = :meta AND #status = :locked AND claimExpiresAt < :now",
      ExpressionAttributeNames: {
        "#status": "status",
      },
      ExpressionAttributeValues: {
        ":prefix": "BUNDLE#",
        ":meta": "META",
        ":locked": "LOCKED",
        ":now": now,
      },
    }),
  );

  const expired = (scan.Items ?? []) as BundleRecord[];
  const sweptIds: string[] = [];

  for (const bundle of expired) {
    try {
      await ddb.send(
        new UpdateCommand({
          TableName: TABLE_NAME,
          Key: { PK: bundle.PK, SK: "META" },
          ConditionExpression: "#status = :locked AND claimExpiresAt < :now",
          UpdateExpression:
            "SET #status = :available, updatedAt = :now REMOVE claimedBy, claimExpiresAt",
          ExpressionAttributeNames: {
            "#status": "status",
          },
          ExpressionAttributeValues: {
            ":locked": "LOCKED",
            ":available": "AVAILABLE",
            ":now": now,
          },
        }),
      );
      sweptIds.push(bundle.id);
    } catch (err) {
      if (!isConditionalCheckFailed(err)) {
        throw err;
      }
    }
  }

  return json(200, {
    sweptCount: sweptIds.length,
    sweptIds,
    serverTime: now,
  });
};

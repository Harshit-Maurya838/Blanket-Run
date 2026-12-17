import type { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { GetCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, getLeaseMs, TABLE_NAME } from "../lib/db.ts";
import { isConditionalCheckFailed, json, parseBody } from "../lib/http.ts";

interface ClaimBody {
  volunteerId?: string;
}

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  const id = event.pathParameters?.id;
  const body = parseBody<ClaimBody>(event.body);
  const volunteerId = body?.volunteerId?.trim();

  if (!id || !volunteerId) {
    return json(400, { error: "Missing bundle id or volunteerId" });
  }

  const now = Date.now();
  const claimExpiresAt = now + getLeaseMs();
  const key = { PK: `BUNDLE#${id}`, SK: "META" };

  try {
    const updated = await ddb.send(
      new UpdateCommand({
        TableName: TABLE_NAME,
        Key: key,
        ConditionExpression:
          "attribute_exists(PK) AND attribute_not_exists(claimedBy) AND #status = :available",
        UpdateExpression:
          "SET #status = :locked, claimedBy = :volunteerId, claimExpiresAt = :expiresAt, updatedAt = :now",
        ExpressionAttributeNames: {
          "#status": "status",
        },
        ExpressionAttributeValues: {
          ":available": "AVAILABLE",
          ":locked": "LOCKED",
          ":volunteerId": volunteerId,
          ":expiresAt": claimExpiresAt,
          ":now": now,
        },
        ReturnValues: "ALL_NEW",
      }),
    );

    return json(200, {
      bundle: updated.Attributes,
      serverTime: now,
    });
  } catch (err) {
    if (!isConditionalCheckFailed(err)) {
      throw err;
    }

    const existing = await ddb.send(
      new GetCommand({ TableName: TABLE_NAME, Key: key }),
    );
    if (!existing.Item) {
      return json(404, { error: `Bundle ${id} not found` });
    }

    return json(409, {
      error: "Bundle already claimed",
      bundle: existing.Item,
      serverTime: now,
    });
  }
};

import type { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE_NAME } from "../lib/db.ts";
import { isConditionalCheckFailed, json, parseBody } from "../lib/http.ts";

interface ConfirmBody {
  volunteerId?: string;
}

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  const id = event.pathParameters?.id;
  const body = parseBody<ConfirmBody>(event.body);
  const volunteerId = body?.volunteerId?.trim();

  if (!id || !volunteerId) {
    return json(400, { error: "Missing bundle id or volunteerId" });
  }

  const now = Date.now();

  try {
    const updated = await ddb.send(
      new UpdateCommand({
        TableName: TABLE_NAME,
        Key: { PK: `BUNDLE#${id}`, SK: "META" },
        ConditionExpression:
          "attribute_exists(PK) AND #status = :locked AND claimedBy = :volunteerId AND claimExpiresAt >= :now",
        UpdateExpression:
          "SET #status = :pickedUp, updatedAt = :now REMOVE claimExpiresAt",
        ExpressionAttributeNames: {
          "#status": "status",
        },
        ExpressionAttributeValues: {
          ":locked": "LOCKED",
          ":pickedUp": "PICKED_UP",
          ":volunteerId": volunteerId,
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
    return json(409, {
      error: "Cannot confirm pickup: bundle is not locked by you or lease expired",
    });
  }
};

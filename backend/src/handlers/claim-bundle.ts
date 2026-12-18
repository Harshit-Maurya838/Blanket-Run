import type { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { GetCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, getLeaseMs, TABLE_NAME } from "../lib/db.ts";
import { isConditionalCheckFailed, json, parseBody } from "../lib/http.ts";

interface ClaimBody {
  volunteerId?: string;
  targetShelterId?: string;
}

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  const id = event.pathParameters?.id;
  const body = parseBody<ClaimBody>(event.body);
  const volunteerId = body?.volunteerId?.trim();
  const targetShelterId = body?.targetShelterId?.trim() || undefined;

  if (!id || !volunteerId) {
    return json(400, { error: "Missing bundle id or volunteerId" });
  }

  if (targetShelterId) {
    const shelter = await ddb.send(
      new GetCommand({
        TableName: TABLE_NAME,
        Key: { PK: `SHELTER#${targetShelterId}`, SK: "META" },
      }),
    );
    if (!shelter.Item) {
      return json(400, { error: `Unknown targetShelterId ${targetShelterId}` });
    }
  }

  const now = Date.now();
  const claimExpiresAt = now + getLeaseMs();
  const key = { PK: `BUNDLE#${id}`, SK: "META" };

  try {
    const updated = await ddb.send(
      new UpdateCommand({
        TableName: TABLE_NAME,
        Key: key,
        // An expired LOCKED claim can be taken over in the same write. The new claimExpiresAt
        // makes the sweep's own condition (claimExpiresAt < now) fail, so it cannot undo this.
        ConditionExpression:
          "attribute_exists(PK) AND ((#status = :available AND attribute_not_exists(claimedBy)) OR (#status = :locked AND claimExpiresAt < :now))",
        UpdateExpression: targetShelterId
          ? "SET #status = :locked, claimedBy = :volunteerId, claimExpiresAt = :expiresAt, updatedAt = :now, targetShelterId = :target REMOVE rerouteOffer"
          : "SET #status = :locked, claimedBy = :volunteerId, claimExpiresAt = :expiresAt, updatedAt = :now REMOVE targetShelterId, rerouteOffer",
        ExpressionAttributeNames: {
          "#status": "status",
        },
        ExpressionAttributeValues: {
          ":available": "AVAILABLE",
          ":locked": "LOCKED",
          ":volunteerId": volunteerId,
          ":expiresAt": claimExpiresAt,
          ":now": now,
          ...(targetShelterId ? { ":target": targetShelterId } : {}),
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
      code: "BUNDLE_TAKEN",
      bundle: existing.Item,
      serverTime: now,
    });
  }
};

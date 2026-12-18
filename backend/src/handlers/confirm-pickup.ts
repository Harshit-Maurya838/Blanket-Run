import type { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { GetCommand, ScanCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE_NAME } from "../lib/db.ts";
import { pickTargetShelter } from "../lib/dispatch.ts";
import { isConditionalCheckFailed, json, parseBody } from "../lib/http.ts";
import type { BundleRecord, ShelterRecord } from "../lib/types.ts";

interface ConfirmBody {
  volunteerId?: string;
  targetShelterId?: string;
}

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  const id = event.pathParameters?.id;
  const body = parseBody<ConfirmBody>(event.body);
  const volunteerId = body?.volunteerId?.trim();
  const requestedTarget = body?.targetShelterId?.trim() || undefined;

  if (!id || !volunteerId) {
    return json(400, { error: "Missing bundle id or volunteerId" });
  }

  const key = { PK: `BUNDLE#${id}`, SK: "META" };
  const existing = await ddb.send(new GetCommand({ TableName: TABLE_NAME, Key: key }));
  if (!existing.Item) {
    return json(404, { error: `Bundle ${id} not found` });
  }
  const bundle = existing.Item as BundleRecord;

  let targetShelterId = requestedTarget ?? bundle.targetShelterId;
  if (requestedTarget) {
    const shelter = await ddb.send(
      new GetCommand({
        TableName: TABLE_NAME,
        Key: { PK: `SHELTER#${requestedTarget}`, SK: "META" },
      }),
    );
    if (!shelter.Item) {
      return json(400, { error: `Unknown targetShelterId ${requestedTarget}` });
    }
  } else if (!targetShelterId) {
    const scan = await ddb.send(
      new ScanCommand({
        TableName: TABLE_NAME,
        FilterExpression: "begins_with(PK, :prefix) AND SK = :meta",
        ExpressionAttributeValues: { ":prefix": "SHELTER#", ":meta": "META" },
      }),
    );
    targetShelterId = pickTargetShelter(bundle, (scan.Items ?? []) as ShelterRecord[]);
  }

  const now = Date.now();

  try {
    const updated = await ddb.send(
      new UpdateCommand({
        TableName: TABLE_NAME,
        Key: key,
        ConditionExpression:
          "attribute_exists(PK) AND #status = :locked AND claimedBy = :volunteerId AND claimExpiresAt >= :now",
        UpdateExpression: targetShelterId
          ? "SET #status = :pickedUp, updatedAt = :now, targetShelterId = :target REMOVE claimExpiresAt"
          : "SET #status = :pickedUp, updatedAt = :now REMOVE claimExpiresAt",
        ExpressionAttributeNames: {
          "#status": "status",
        },
        ExpressionAttributeValues: {
          ":locked": "LOCKED",
          ":pickedUp": "PICKED_UP",
          ":volunteerId": volunteerId,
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
    const current = (
      await ddb.send(new GetCommand({ TableName: TABLE_NAME, Key: key }))
    ).Item as BundleRecord | undefined;
    const code =
      current?.status !== "LOCKED"
        ? "WRONG_STATUS"
        : current.claimedBy !== volunteerId
          ? "NOT_YOURS"
          : "LEASE_EXPIRED";
    return json(409, {
      error: "Cannot confirm pickup: bundle is not locked by you or lease expired",
      code,
      bundle: current,
      serverTime: now,
    });
  }
};

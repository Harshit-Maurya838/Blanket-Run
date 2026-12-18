import type { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE_NAME } from "../lib/db.ts";
import { json, parseBody } from "../lib/http.ts";
import { ingestCheckin } from "../lib/remora.ts";

interface CheckinBody {
  volunteerId?: string;
  note?: string;
  available?: unknown;
}

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  const body = parseBody<CheckinBody>(event.body);
  const volunteerId = body?.volunteerId?.trim();
  const note = body?.note?.trim();

  if (!volunteerId || !note) {
    return json(400, { error: "Missing volunteerId or note" });
  }
  const available = body?.available;
  if (available !== undefined && typeof available !== "boolean") {
    return json(400, { error: "available must be true or false" });
  }

  const now = Date.now();

  await ddb.send(
    new UpdateCommand({
      TableName: TABLE_NAME,
      Key: { PK: `VOL#${volunteerId}`, SK: "META" },
      UpdateExpression:
        "SET lastCheckin = :note, lastCheckinAt = :now, id = if_not_exists(id, :id)" +
        (available === undefined ? "" : ", available = :available, availableUpdatedAt = :now"),
      ExpressionAttributeValues: {
        ":note": note,
        ":now": now,
        ":id": volunteerId,
        ...(available === undefined ? {} : { ":available": available }),
      },
    }),
  );

  const remoraIngested = await ingestCheckin(volunteerId, note);

  return json(200, {
    ok: true,
    volunteerId,
    note,
    available,
    remoraIngested,
    serverTime: now,
  });
};

import type { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { GetCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE_NAME } from "../lib/db.ts";
import { dispatchShortageAlert, getShortages } from "../lib/dispatch.ts";
import { isConditionalCheckFailed, json, parseBody } from "../lib/http.ts";
import type { BundleRecord, ShelterRecord } from "../lib/types.ts";

interface RerouteBody {
  volunteerId?: string;
  accept?: unknown;
  offerCreatedAt?: unknown;
}

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  const id = event.pathParameters?.id;
  const body = parseBody<RerouteBody>(event.body);
  const volunteerId = body?.volunteerId?.trim();
  const accept = body?.accept;
  const offerCreatedAt = body?.offerCreatedAt;

  if (!id) {
    return json(400, { error: "Missing bundle id" });
  }
  if (!volunteerId || typeof accept !== "boolean" || typeof offerCreatedAt !== "number") {
    return json(400, { error: "Missing volunteerId, accept or offerCreatedAt" });
  }

  const key = { PK: `BUNDLE#${id}`, SK: "META" };
  const getBundle = async () =>
    (await ddb.send(new GetCommand({ TableName: TABLE_NAME, Key: key }))).Item as
      | BundleRecord
      | undefined;

  const bundle = await getBundle();
  if (!bundle) {
    return json(404, { error: `Bundle ${id} not found` });
  }

  const now = Date.now();
  const conflict = (current: BundleRecord | undefined) =>
    json(409, {
      error: "Cannot reroute",
      code:
        current?.status !== "PICKED_UP"
          ? "WRONG_STATUS"
          : current.claimedBy !== volunteerId
            ? "NOT_YOURS"
            : !current.rerouteOffer
              ? "NO_OFFER"
              : "STALE_OFFER",
      bundle: current,
      serverTime: now,
    });

  const offer = bundle.rerouteOffer;
  if (!offer) return conflict(bundle);

  try {
    // createdAt is the offer's id, so the condition proves `offer` (read above) is still the pending one.
    const updated = await ddb.send(
      new UpdateCommand({
        TableName: TABLE_NAME,
        Key: key,
        ConditionExpression:
          "#status = :pickedUp AND claimedBy = :vol AND rerouteOffer.createdAt = :offerCreatedAt AND targetShelterId = rerouteOffer.#from",
        UpdateExpression: accept
          ? "SET targetShelterId = :to, updatedAt = :now REMOVE rerouteOffer"
          : "SET updatedAt = :now REMOVE rerouteOffer",
        ExpressionAttributeNames: { "#status": "status", "#from": "from" },
        ExpressionAttributeValues: {
          ":pickedUp": "PICKED_UP",
          ":vol": volunteerId,
          ":offerCreatedAt": offerCreatedAt,
          ":now": now,
          ...(accept ? { ":to": offer.to } : {}),
        },
        ReturnValues: "ALL_NEW",
      }),
    );

    let dispatchAlert = null;
    if (!accept) {
      const shelter = (
        await ddb.send(
          new GetCommand({ TableName: TABLE_NAME, Key: { PK: `SHELTER#${offer.to}`, SK: "META" } }),
        )
      ).Item as ShelterRecord | undefined;
      const shortages = shelter ? getShortages(shelter.stock, shelter.threshold) : [];
      if (shelter && shortages.length > 0) {
        dispatchAlert = await dispatchShortageAlert(shelter, shortages);
      }
    }

    return json(200, {
      bundle: updated.Attributes,
      accepted: accept,
      previousShelterId: offer.from,
      dispatchAlert,
      serverTime: now,
    });
  } catch (err) {
    if (!isConditionalCheckFailed(err)) throw err;
    return conflict(await getBundle());
  }
};

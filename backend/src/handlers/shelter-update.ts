import type { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { GetCommand, ScanCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE_NAME } from "../lib/db.ts";
import { json, parseBody } from "../lib/http.ts";
import { getVolunteerContext } from "../lib/remora.ts";
import { publishShortageAlert } from "../lib/sns.ts";
import type {
  BundleRecord,
  ShelterRecord,
  StockCounts,
  VolunteerRecord,
} from "../lib/types.ts";

interface StockBody {
  blankets?: number;
  jackets?: number;
  kidsWear?: number;
}

function getShortages(stock: StockCounts, threshold: StockCounts) {
  const keys: (keyof StockCounts)[] = ["blankets", "jackets", "kidsWear"];
  return keys
    .filter((k) => stock[k] < threshold[k])
    .map((k) => ({
      item: k,
      stock: stock[k],
      threshold: threshold[k],
      deficit: threshold[k] - stock[k],
    }));
}

async function dispatchShortageAlert(
  shelter: ShelterRecord,
  shortages: ReturnType<typeof getShortages>,
) {
  const scanRes = await ddb.send(new ScanCommand({ TableName: TABLE_NAME }));
  const items = scanRes.Items ?? [];
  const volunteers = items.filter((i) =>
    String(i.PK).startsWith("VOL#"),
  ) as VolunteerRecord[];
  const openBundles = items.filter(
    (i) =>
      String(i.PK).startsWith("BUNDLE#") &&
      i.status === "AVAILABLE" &&
      i.zone === shelter.zone,
  ) as BundleRecord[];

  const query = `Volunteers near ${shelter.zone} with a car or availability tonight`;
  const contexts = await Promise.all(
    volunteers.map(async (v) => ({
      volunteer: v,
      context: await getVolunteerContext(v.id, query),
    })),
  );

  const scored = contexts
    .map(({ volunteer, context }) => {
      const text = `${volunteer.vehicle} ${volunteer.zone} ${volunteer.lastCheckin ?? ""} ${context ?? ""}`.toLowerCase();
      let score = 0;
      if (volunteer.zone === shelter.zone) score += 40;
      if (text.includes(shelter.zone.toLowerCase())) score += 30;
      if (/\b(car|suv|hatchback|van)\b/.test(text)) score += 25;
      if (context) score += 10;
      return { volunteer, context, score };
    })
    .sort((a, b) => b.score - a.score);

  const best = scored[0];
  const shortageSummary = shortages
    .map((s) => `${s.item}: ${s.stock}/${s.threshold} (need ${s.deficit})`)
    .join(", ");
  const bundleNote =
    openBundles.length > 0
      ? `Open bundle in ${shelter.zone}: #${openBundles[0].id} (${openBundles[0].items} at ${openBundles[0].pointName}).`
      : `No open bundles currently in ${shelter.zone}.`;

  const volunteerName = best?.volunteer.name ?? "On-call volunteer";
  const vehicle = best?.volunteer.vehicle ?? "Available vehicle";
  const reason = best?.context
    ? `Remora match: ${best.context}`
    : best?.volunteer.lastCheckin
      ? `Check-in: "${best.volunteer.lastCheckin}"`
      : `Zone/vehicle match (${best?.volunteer.zone ?? shelter.zone}, ${vehicle})`;

  const message = [
    `SHORTAGE ALERT: ${shelter.name} (${shelter.zone})`,
    `Needs: ${shortageSummary}`,
    `Matched volunteer: ${volunteerName} (${vehicle})`,
    `Why: ${reason}`,
    bundleNote,
  ].join("\n");

  const snsResult = await publishShortageAlert(
    `[Blanket Run] Shortage at ${shelter.name} — ${volunteerName} matched`,
    message,
  );

  return {
    volunteerId: best?.volunteer.id ?? "unassigned",
    volunteerName,
    vehicle,
    reason,
    remoraUsed: Boolean(best?.context),
    snsPublished: snsResult.published,
    messageId: snsResult.messageId,
  };
}

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  const id = event.pathParameters?.id;
  const body = parseBody<StockBody>(event.body);

  if (!id || !body) {
    return json(400, { error: "Missing shelter id or stock payload" });
  }

  const key = { PK: `SHELTER#${id}`, SK: "META" };
  const existing = await ddb.send(
    new GetCommand({ TableName: TABLE_NAME, Key: key }),
  );

  if (!existing.Item) {
    return json(404, { error: `Shelter ${id} not found` });
  }

  const current = existing.Item as ShelterRecord;
  const nextStock: StockCounts = {
    blankets:
      typeof body.blankets === "number" && body.blankets >= 0
        ? Math.floor(body.blankets)
        : current.stock.blankets,
    jackets:
      typeof body.jackets === "number" && body.jackets >= 0
        ? Math.floor(body.jackets)
        : current.stock.jackets,
    kidsWear:
      typeof body.kidsWear === "number" && body.kidsWear >= 0
        ? Math.floor(body.kidsWear)
        : current.stock.kidsWear,
  };

  const now = Date.now();
  const updated = await ddb.send(
    new UpdateCommand({
      TableName: TABLE_NAME,
      Key: key,
      UpdateExpression: "SET stock = :stock, updatedAt = :now",
      ExpressionAttributeValues: {
        ":stock": nextStock,
        ":now": now,
      },
      ReturnValues: "ALL_NEW",
    }),
  );

  const shelter = updated.Attributes as ShelterRecord;
  const prevShortages = getShortages(current.stock, current.threshold);
  const shortages = getShortages(shelter.stock, shelter.threshold);
  const crossedBelowThreshold =
    shortages.length > prevShortages.length ||
    (shortages.length > 0 && prevShortages.length === 0);

  const dispatchAlert = crossedBelowThreshold
    ? await dispatchShortageAlert(shelter, shortages)
    : null;

  return json(200, {
    shelter,
    shortages,
    crossedBelowThreshold,
    dispatchAlert,
    serverTime: now,
  });
};

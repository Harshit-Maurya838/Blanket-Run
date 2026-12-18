import { ScanCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE_NAME } from "./db.ts";
import { getVolunteerContext } from "./remora.ts";
import { publishShortageAlert } from "./sns.ts";
import type {
  BundleRecord,
  ShelterRecord,
  StockCounts,
  StockKey,
  VolunteerRecord,
} from "./types.ts";

export const STOCK_KEYS: StockKey[] = ["blankets", "jackets", "kidsWear"];

export function getShortages(stock: StockCounts, threshold: StockCounts) {
  return STOCK_KEYS.filter((k) => stock[k] < threshold[k]).map((k) => ({
    item: k,
    stock: stock[k],
    threshold: threshold[k],
    deficit: threshold[k] - stock[k],
  }));
}

/** Items carried by a bundle; old items without contents count as helping with anything. */
function carriedItems(bundle: Pick<BundleRecord, "contents">): StockKey[] {
  const keys = STOCK_KEYS.filter((k) => (bundle.contents?.[k] ?? 0) > 0);
  return keys.length > 0 ? keys : STOCK_KEYS;
}

/**
 * Neediest shelter for a bundle: largest (threshold - stock) in an item the bundle carries,
 * preferring shelters below threshold; ties by shelter id. Undefined only when no shelters.
 */
export function pickTargetShelter(
  bundle: Pick<BundleRecord, "contents">,
  shelters: ShelterRecord[],
): string | undefined {
  let best: { id: string; deficit: number } | undefined;
  for (const s of [...shelters].sort((a, b) => a.id.localeCompare(b.id))) {
    for (const k of carriedItems(bundle)) {
      const deficit = s.threshold[k] - s.stock[k];
      if (!best || deficit > best.deficit) best = { id: s.id, deficit };
    }
  }
  // Largest deficit overall already prefers below-threshold shelters (deficit > 0).
  return best?.id;
}

/**
 * PICKED_UP bundles that could be rerouted to `shelter` for `item`, best first: carries the item,
 * heads to another shelter, has no pending offer, and its current shelter is not short of the item.
 */
export function rerouteCandidates(
  bundles: BundleRecord[],
  shelters: ShelterRecord[],
  shelter: ShelterRecord,
  item: StockKey,
): BundleRecord[] {
  const byId = new Map(shelters.map((s) => [s.id, s]));
  return bundles
    .filter((b) => {
      const target = b.targetShelterId ? byId.get(b.targetShelterId) : undefined;
      return (
        b.status === "PICKED_UP" &&
        (b.contents?.[item] ?? 0) > 0 &&
        target !== undefined &&
        target.id !== shelter.id &&
        !b.rerouteOffer &&
        target.stock[item] >= target.threshold[item]
      );
    })
    .sort((a, b) => b.contents![item]! - a.contents![item]! || a.id.localeCompare(b.id));
}

export async function dispatchShortageAlert(
  shelter: ShelterRecord,
  shortages: ReturnType<typeof getShortages>,
) {
  const scanRes = await ddb.send(new ScanCommand({ TableName: TABLE_NAME }));
  const items = scanRes.Items ?? [];
  // Never match volunteers who said they are unavailable, whatever their note says.
  const volunteers = items.filter(
    (i) => String(i.PK).startsWith("VOL#") && i.available !== false,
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


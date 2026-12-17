import type { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { ScanCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE_NAME } from "../lib/db.ts";
import { json, parseBody } from "../lib/http.ts";
import { getVolunteerContext } from "../lib/remora.ts";
import type {
  BundleRecord,
  ShelterRecord,
  StockCounts,
  VolunteerRecord,
} from "../lib/types.ts";

interface AskBody {
  volunteerId?: string;
  question?: string;
}

function totalDeficit(stock: StockCounts, threshold: StockCounts): number {
  return (
    Math.max(0, threshold.blankets - stock.blankets) +
    Math.max(0, threshold.jackets - stock.jackets) +
    Math.max(0, threshold.kidsWear - stock.kidsWear)
  );
}

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  const body = parseBody<AskBody>(event.body);
  const volunteerId = body?.volunteerId?.trim() || "harshit";
  const question = body?.question?.trim() || "Where am I needed most right now?";

  const [scanRes, remoraContext] = await Promise.all([
    ddb.send(new ScanCommand({ TableName: TABLE_NAME })),
    getVolunteerContext(volunteerId, question),
  ]);

  const items = scanRes.Items ?? [];
  const shelters = items.filter((i) =>
    String(i.PK).startsWith("SHELTER#"),
  ) as ShelterRecord[];
  const bundles = items.filter(
    (i) => String(i.PK).startsWith("BUNDLE#") && i.status === "AVAILABLE",
  ) as BundleRecord[];
  const volunteer = items.find(
    (i) => i.PK === `VOL#${volunteerId}`,
  ) as VolunteerRecord | undefined;

  if (shelters.length === 0) {
    return json(200, {
      recommendation: "No shelters are currently registered.",
      remoraContext,
      serverTime: Date.now(),
    });
  }

  const contextLower = (remoraContext ?? volunteer?.lastCheckin ?? "").toLowerCase();

  const ranked = shelters
    .map((s) => {
      const deficit = totalDeficit(s.stock, s.threshold);
      const zoneBonus =
        volunteer?.zone === s.zone ||
        contextLower.includes(s.zone.toLowerCase())
          ? 25
          : 0;
      const openBundles = bundles.filter((b) => b.zone === s.zone);
      return {
        shelter: s,
        deficit,
        openBundles,
        score: deficit * 10 + zoneBonus + openBundles.length * 3,
      };
    })
    .sort((a, b) => b.score - a.score);

  const top = ranked[0];
  const bundleHint =
    top.openBundles.length > 0
      ? `Pickup available: Bundle #${top.openBundles[0].id} (${top.openBundles[0].items} at ${top.openBundles[0].pointName}).`
      : `No open bundles in ${top.shelter.zone} right now.`;

  const recommendation =
    top.deficit > 0
      ? `Head to ${top.shelter.name} (${top.shelter.zone}) — total deficit of ${top.deficit} items. ${bundleHint}`
      : `All shelters are currently above threshold. Best standby zone: ${top.shelter.name} (${top.shelter.zone}). ${bundleHint}`;

  return json(200, {
    recommendation,
    shelter: top.shelter,
    deficit: top.deficit,
    openBundlesInZone: top.openBundles,
    remoraContext,
    serverTime: Date.now(),
  });
};

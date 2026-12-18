import type {
  BundleRecord,
  ShelterRecord,
  StockCounts,
  StockKey,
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

import {
  createInitialMockBundles,
  createInitialMockShelters,
  VOLUNTEERS,
} from "./mock-data";
import type {
  ApiErrorBody,
  ApiResult,
  AskDispatchResponse,
  Bundle,
  CheckinEntry,
  DeliverResponse,
  DispatchAlert,
  ErrorCode,
  RerouteOffer,
  RerouteResponse,
  Shelter,
  ShelterUpdateResponse,
  ShortageItem,
  StockCounts,
  StockKey,
} from "./types";

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, "");

export const isLiveApi = Boolean(API_URL);

const mockStore: Bundle[] = createInitialMockBundles();
const mockShelters: Shelter[] = createInitialMockShelters();
const mockCheckins: Record<string, string> = {};
const MOCK_LEASE_MS = 45 * 60 * 1000;

export async function resetDemo(): Promise<
  ApiResult<{ ok: boolean; serverTime: number }>
> {
  if (isLiveApi) {
    return requestJson("/admin/reset", { method: "POST" });
  }

  const freshBundles = createInitialMockBundles();
  const freshShelters = createInitialMockShelters();
  mockStore.splice(0, mockStore.length, ...freshBundles);
  mockShelters.splice(0, mockShelters.length, ...freshShelters);
  for (const key of Object.keys(mockCheckins)) {
    delete mockCheckins[key];
  }
  for (const key of Object.keys(mockAvailability)) {
    delete mockAvailability[key];
  }
  return { ok: true, status: 200, data: { ok: true, serverTime: Date.now() } };
}

async function requestJson<T>(
  path: string,
  init?: RequestInit,
): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: {
        "content-type": "application/json",
        ...init?.headers,
      },
    });
  } catch {
    // Network down or CORS: report it like any failed request so busy buttons reset.
    return { ok: false, status: 0, error: "Could not reach the dispatch API." };
  }
  const body = (await res.json().catch(() => null)) as
    | (T & { error?: string })
    | null;

  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      data: body ?? undefined,
      error: body?.error ?? `Request failed (${res.status})`,
    };
  }
  return { ok: true, status: res.status, data: body ?? undefined };
}

export async function listBundles(): Promise<
  ApiResult<{ bundles: Bundle[]; serverTime: number }>
> {
  if (isLiveApi) {
    return requestJson("/bundles");
  }
  return {
    ok: true,
    status: 200,
    data: { bundles: [...mockStore], serverTime: Date.now() },
  };
}

const STOCK_KEYS: StockKey[] = ["blankets", "jackets", "kidsWear"];
const ITEM_LABEL: Record<StockKey, string> = {
  blankets: "blankets",
  jackets: "jackets",
  kidsWear: "kids wear",
};
const mockAvailability: Record<string, boolean> = {};

/** The contract's `code` from a failed response (live body or mock). */
export function errorCode(res: ApiResult<unknown>): ErrorCode | undefined {
  return (res.data as Partial<ApiErrorBody> | undefined)?.code;
}

/** The current bundle a 409 sends back, if any. */
export function errorBundle(res: ApiResult<unknown>): Bundle | undefined {
  return (res.data as Partial<ApiErrorBody> | undefined)?.bundle;
}

// Mirrors requestJson: a failed body sits in `data` with the success type.
function fail<T>(
  status: number,
  error: string,
  code?: ErrorCode,
  bundle?: Bundle,
): ApiResult<T> {
  return {
    ok: false,
    status,
    error,
    data: { error, code, bundle, serverTime: Date.now() } as unknown as T,
  };
}

function notFound<T>(bundleId: string): ApiResult<T> {
  return fail(404, `Bundle ${bundleId} not found`);
}

function isShort(shelter: Shelter, item: StockKey): boolean {
  return shelter.stock[item] < shelter.threshold[item];
}

/** Contract §3 confirm: largest below-threshold deficit, else largest gap overall; ties by id. */
export function pickTargetShelter(
  bundle: Bundle,
  shelters: Shelter[],
): string | undefined {
  const items = STOCK_KEYS.filter((k) => (bundle.contents?.[k] ?? 0) > 0);
  let best: { id: string; gap: number; short: boolean } | undefined;
  for (const s of shelters) {
    for (const k of items) {
      const gap = s.threshold[k] - s.stock[k];
      const short = gap > 0;
      const better =
        !best ||
        (short && !best.short) ||
        (short === best.short &&
          (gap > best.gap || (gap === best.gap && s.id < best.id)));
      if (better) best = { id: s.id, gap, short };
    }
  }
  return best?.id;
}

function matchVolunteer(shelter: Shelter): DispatchAlert | null {
  const pool = VOLUNTEERS.filter((v) => mockAvailability[v.id] !== false);
  const match = pool.find((v) => v.zone === shelter.zone) ?? pool[0];
  if (!match) return null;
  const checkinNote = mockCheckins[match.id];
  return {
    volunteerId: match.id,
    volunteerName: match.name,
    vehicle: match.vehicle,
    reason: checkinNote
      ? `Check-in: "${checkinNote}"`
      : `Zone/vehicle match (${match.zone}, ${match.vehicle})`,
    remoraUsed: false,
    snsPublished: false,
  };
}

type BundleResult = ApiResult<{ bundle: Bundle; serverTime: number }>;

export async function claimBundle(
  bundleId: string,
  volunteerId: string,
  targetShelterId?: string,
): Promise<BundleResult> {
  if (isLiveApi) {
    return requestJson(`/bundles/${encodeURIComponent(bundleId)}/claim`, {
      method: "POST",
      body: JSON.stringify({ volunteerId, targetShelterId }),
    });
  }

  const now = Date.now();
  const idx = mockStore.findIndex((b) => b.id === bundleId);
  if (idx === -1) return notFound(bundleId);
  if (targetShelterId && !mockShelters.some((s) => s.id === targetShelterId)) {
    return fail(400, `Unknown targetShelterId ${targetShelterId}`);
  }
  const current = mockStore[idx];
  const free = current.status === "AVAILABLE" && !current.claimedBy;
  const expired =
    current.status === "LOCKED" && (current.claimExpiresAt ?? 0) < now;
  if (!free && !expired) {
    return fail(409, "Bundle already claimed", "BUNDLE_TAKEN", current);
  }

  const updated: Bundle = {
    ...current,
    status: "LOCKED",
    claimedBy: volunteerId,
    claimExpiresAt: now + MOCK_LEASE_MS,
    targetShelterId, // like the backend: no target sent clears a stale one
    updatedAt: now,
  };
  mockStore[idx] = updated;
  return { ok: true, status: 200, data: { bundle: updated, serverTime: now } };
}

export async function confirmPickup(
  bundleId: string,
  volunteerId: string,
  targetShelterId?: string,
): Promise<BundleResult> {
  if (isLiveApi) {
    return requestJson(`/bundles/${encodeURIComponent(bundleId)}/confirm`, {
      method: "POST",
      body: JSON.stringify({ volunteerId, targetShelterId }),
    });
  }

  const now = Date.now();
  const idx = mockStore.findIndex((b) => b.id === bundleId);
  if (idx === -1) return notFound(bundleId);
  const current = mockStore[idx];
  const code: ErrorCode | undefined =
    current.status !== "LOCKED"
      ? "WRONG_STATUS"
      : current.claimedBy !== volunteerId
        ? "NOT_YOURS"
        : (current.claimExpiresAt ?? 0) < now
          ? "LEASE_EXPIRED"
          : undefined;
  if (code) {
    return fail(
      409,
      "Cannot confirm pickup: bundle is not locked by you or lease expired",
      code,
      current,
    );
  }

  const updated: Bundle = {
    ...current,
    status: "PICKED_UP",
    claimExpiresAt: undefined,
    targetShelterId:
      targetShelterId ??
      current.targetShelterId ??
      pickTargetShelter(current, mockShelters),
    updatedAt: now,
  };
  mockStore[idx] = updated;
  return { ok: true, status: 200, data: { bundle: updated, serverTime: now } };
}

export async function releaseBundle(
  bundleId: string,
  volunteerId: string,
): Promise<BundleResult> {
  if (isLiveApi) {
    return requestJson(`/bundles/${encodeURIComponent(bundleId)}/release`, {
      method: "POST",
      body: JSON.stringify({ volunteerId }),
    });
  }

  const now = Date.now();
  const idx = mockStore.findIndex((b) => b.id === bundleId);
  if (idx === -1) return notFound(bundleId);
  const current = mockStore[idx];
  if (current.status !== "LOCKED" || current.claimedBy !== volunteerId) {
    return fail(
      409,
      "Cannot release bundle: not currently locked by you",
      current.status !== "LOCKED" ? "WRONG_STATUS" : "NOT_YOURS",
      current,
    );
  }

  const updated: Bundle = {
    ...current,
    status: "AVAILABLE",
    claimedBy: undefined,
    claimExpiresAt: undefined,
    targetShelterId: undefined,
    updatedAt: now,
  };
  mockStore[idx] = updated;
  return { ok: true, status: 200, data: { bundle: updated, serverTime: now } };
}

export async function deliverBundle(
  bundleId: string,
  volunteerId: string,
  shelterId: string,
): Promise<ApiResult<DeliverResponse>> {
  if (isLiveApi) {
    return requestJson(`/bundles/${encodeURIComponent(bundleId)}/deliver`, {
      method: "POST",
      body: JSON.stringify({ volunteerId, shelterId }),
    });
  }

  const now = Date.now();
  const idx = mockStore.findIndex((b) => b.id === bundleId);
  if (idx === -1) return notFound(bundleId);
  const current = mockStore[idx];
  const code: ErrorCode | undefined =
    current.status !== "PICKED_UP"
      ? "WRONG_STATUS"
      : current.claimedBy !== volunteerId
        ? "NOT_YOURS"
        : current.targetShelterId !== shelterId
          ? "WRONG_SHELTER"
          : undefined;
  if (code) return fail(409, "Cannot deliver", code, current);
  const sIdx = mockShelters.findIndex((s) => s.id === shelterId);
  if (sIdx === -1) return fail(404, `Shelter ${shelterId} not found`);

  // Status leaves PICKED_UP together with the stock add, so a second deliver adds nothing.
  const updated: Bundle = {
    ...current,
    status: "DELIVERED",
    deliveredAt: now,
    rerouteOffer: undefined,
    updatedAt: now,
  };
  const shelter = mockShelters[sIdx];
  const stock = { ...shelter.stock };
  for (const k of STOCK_KEYS) stock[k] += current.contents?.[k] ?? 0;
  const updatedShelter: Shelter = { ...shelter, stock, updatedAt: now };
  mockStore[idx] = updated;
  mockShelters[sIdx] = updatedShelter;
  return {
    ok: true,
    status: 200,
    data: { bundle: updated, shelter: updatedShelter, serverTime: now },
  };
}

export async function respondReroute(
  bundleId: string,
  volunteerId: string,
  accept: boolean,
  offerCreatedAt: number,
): Promise<ApiResult<RerouteResponse>> {
  if (isLiveApi) {
    return requestJson(`/bundles/${encodeURIComponent(bundleId)}/reroute`, {
      method: "POST",
      body: JSON.stringify({ volunteerId, accept, offerCreatedAt }),
    });
  }

  const now = Date.now();
  const idx = mockStore.findIndex((b) => b.id === bundleId);
  if (idx === -1) return notFound(bundleId);
  const current = mockStore[idx];
  const offer = current.rerouteOffer;
  const code: ErrorCode | undefined =
    current.status !== "PICKED_UP"
      ? "WRONG_STATUS"
      : current.claimedBy !== volunteerId
        ? "NOT_YOURS"
        : !offer
          ? "NO_OFFER"
          : offer.createdAt !== offerCreatedAt ||
              current.targetShelterId !== offer.from
            ? "STALE_OFFER"
            : undefined;
  if (code || !offer) return fail(409, "Cannot reroute", code, current);

  const updated: Bundle = {
    ...current,
    targetShelterId: accept ? offer.to : current.targetShelterId,
    rerouteOffer: undefined,
    updatedAt: now,
  };
  mockStore[idx] = updated;
  const toShelter = mockShelters.find((s) => s.id === offer.to);
  return {
    ok: true,
    status: 200,
    data: {
      bundle: updated,
      accepted: accept,
      previousShelterId: offer.from,
      dispatchAlert: !accept && toShelter ? matchVolunteer(toShelter) : null,
      serverTime: now,
    },
  };
}

export async function triggerSweep(): Promise<
  ApiResult<{ sweptCount: number; sweptIds: string[]; serverTime: number }>
> {
  if (isLiveApi) {
    return requestJson("/admin/sweep", { method: "POST" });
  }

  const now = Date.now();
  const sweptIds: string[] = [];
  for (let i = 0; i < mockStore.length; i++) {
    const b = mockStore[i];
    if (
      b.status === "LOCKED" &&
      typeof b.claimExpiresAt === "number" &&
      b.claimExpiresAt < now
    ) {
      mockStore[i] = {
        ...b,
        status: "AVAILABLE",
        claimedBy: undefined,
        claimExpiresAt: undefined,
        targetShelterId: undefined,
        updatedAt: now,
      };
      sweptIds.push(b.id);
    }
  }
  return {
    ok: true,
    status: 200,
    data: { sweptCount: sweptIds.length, sweptIds, serverTime: now },
  };
}

export async function listShelters(): Promise<
  ApiResult<{ shelters: Shelter[]; serverTime: number }>
> {
  if (isLiveApi) {
    return requestJson("/shelters");
  }
  return {
    ok: true,
    status: 200,
    data: { shelters: [...mockShelters], serverTime: Date.now() },
  };
}

function computeShortages(
  stock: StockCounts,
  threshold: StockCounts,
): ShortageItem[] {
  return STOCK_KEYS.filter((k) => stock[k] < threshold[k]).map((k) => ({
    item: k,
    stock: stock[k],
    threshold: threshold[k],
    deficit: threshold[k] - stock[k],
  }));
}

export async function updateShelterStock(
  shelterId: string,
  payload: Partial<StockCounts>,
): Promise<ApiResult<ShelterUpdateResponse>> {
  if (isLiveApi) {
    return requestJson(`/shelters/${encodeURIComponent(shelterId)}/stock`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  const now = Date.now();
  const idx = mockShelters.findIndex((s) => s.id === shelterId);
  if (idx === -1) {
    return fail(404, `Shelter ${shelterId} not found`);
  }

  const current = mockShelters[idx];
  const nextStock: StockCounts = {
    blankets: payload.blankets ?? current.stock.blankets,
    jackets: payload.jackets ?? current.stock.jackets,
    kidsWear: payload.kidsWear ?? current.stock.kidsWear,
  };
  const updated: Shelter = { ...current, stock: nextStock, updatedAt: now };
  mockShelters[idx] = updated;

  const shortages = computeShortages(updated.stock, updated.threshold);
  const newShortages = shortages
    .map((s) => s.item)
    .filter((k) => !isShort(current, k));

  let reroute: ShelterUpdateResponse["reroute"] = null;
  let needsAlert = false;
  for (const item of newShortages) {
    const candidate = mockStore
      .filter((b) => {
        const target = mockShelters.find((s) => s.id === b.targetShelterId);
        return (
          b.status === "PICKED_UP" &&
          (b.contents?.[item] ?? 0) > 0 &&
          !b.rerouteOffer &&
          target !== undefined &&
          target.id !== shelterId &&
          !isShort(target, item)
        );
      })
      .sort(
        (a, b) =>
          (b.contents?.[item] ?? 0) - (a.contents?.[item] ?? 0) ||
          a.id.localeCompare(b.id),
      )[0];
    if (!candidate) {
      needsAlert = true;
      continue;
    }
    const from = mockShelters.find((s) => s.id === candidate.targetShelterId)!;
    const deficit = updated.threshold[item] - updated.stock[item];
    const offer: RerouteOffer = {
      from: from.id,
      to: shelterId,
      item,
      reason: `${updated.name} is short ${deficit} ${ITEM_LABEL[item]}; ${from.name} is not`,
      createdAt: now,
    };
    const bIdx = mockStore.findIndex((b) => b.id === candidate.id);
    mockStore[bIdx] = { ...candidate, rerouteOffer: offer, updatedAt: now };
    reroute ??= { bundleId: candidate.id, offer };
  }

  return {
    ok: true,
    status: 200,
    data: {
      shelter: updated,
      shortages,
      newShortages,
      crossedBelowThreshold: newShortages.length > 0,
      reroute,
      dispatchAlert: needsAlert ? matchVolunteer(updated) : null,
      serverTime: now,
    },
  };
}

export async function submitCheckin(
  volunteerId: string,
  note: string,
  available?: boolean,
): Promise<ApiResult<CheckinEntry & { ok: boolean }>> {
  if (isLiveApi) {
    return requestJson("/checkins", {
      method: "POST",
      body: JSON.stringify({ volunteerId, note, available }),
    });
  }

  const now = Date.now();
  mockCheckins[volunteerId] = note;
  if (available !== undefined) mockAvailability[volunteerId] = available;
  return {
    ok: true,
    status: 200,
    data: {
      ok: true,
      volunteerId,
      note,
      available: mockAvailability[volunteerId],
      remoraIngested: false,
      serverTime: now,
    },
  };
}

export async function askDispatch(
  volunteerId: string,
  question: string,
): Promise<ApiResult<AskDispatchResponse>> {
  if (isLiveApi) {
    return requestJson("/ask", {
      method: "POST",
      body: JSON.stringify({ volunteerId, question }),
    });
  }

  const now = Date.now();
  const vol = VOLUNTEERS.find((v) => v.id === volunteerId);
  const ranked = [...mockShelters]
    .map((s) => {
      const deficit =
        Math.max(0, s.threshold.blankets - s.stock.blankets) +
        Math.max(0, s.threshold.jackets - s.stock.jackets) +
        Math.max(0, s.threshold.kidsWear - s.stock.kidsWear);
      const zoneBonus = vol?.zone === s.zone ? 25 : 0;
      return { shelter: s, deficit, score: deficit * 10 + zoneBonus };
    })
    .sort((a, b) => b.score - a.score);

  const top = ranked[0];
  const openBundle = mockStore.find(
    (b) => b.status === "AVAILABLE" && b.zone === top.shelter.zone,
  );
  const bundleHint = openBundle
    ? `Pickup available: Bundle #${openBundle.id} (${openBundle.items} at ${openBundle.pointName}).`
    : `No open bundles in ${top.shelter.zone} right now.`;

  return {
    ok: true,
    status: 200,
    data: {
      recommendation:
        top.deficit > 0
          ? `Head to ${top.shelter.name} (${top.shelter.zone}) — total deficit of ${top.deficit} items. ${bundleHint}`
          : `All shelters are above threshold. Best standby: ${top.shelter.name} (${top.shelter.zone}). ${bundleHint}`,
      shelter: top.shelter,
      deficit: top.deficit,
      remoraContext: mockCheckins[volunteerId] ?? null,
      serverTime: now,
    },
  };
}

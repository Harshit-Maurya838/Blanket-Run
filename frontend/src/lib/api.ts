import {
  createInitialMockBundles,
  createInitialMockShelters,
} from "./mock-data";
import type {
  ApiResult,
  Bundle,
  Shelter,
  ShortageItem,
  StockCounts,
} from "./types";

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, "");

export const isLiveApi = Boolean(API_URL);

const mockStore: Bundle[] = createInitialMockBundles();
const mockShelters: Shelter[] = createInitialMockShelters();
const MOCK_LEASE_MS = 45 * 60 * 1000;

async function requestJson<T>(
  path: string,
  init?: RequestInit,
): Promise<ApiResult<T>> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...init?.headers,
    },
  });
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

export async function claimBundle(
  bundleId: string,
  volunteerId: string,
): Promise<ApiResult<{ bundle: Bundle; serverTime: number }>> {
  if (isLiveApi) {
    return requestJson(`/bundles/${encodeURIComponent(bundleId)}/claim`, {
      method: "POST",
      body: JSON.stringify({ volunteerId }),
    });
  }

  const now = Date.now();
  const idx = mockStore.findIndex((b) => b.id === bundleId);
  if (idx === -1) {
    return { ok: false, status: 404, error: `Bundle ${bundleId} not found` };
  }
  const current = mockStore[idx];
  if (current.status !== "AVAILABLE" || current.claimedBy) {
    return {
      ok: false,
      status: 409,
      data: { bundle: current, serverTime: now },
      error: "Bundle already claimed",
    };
  }

  const updated: Bundle = {
    ...current,
    status: "LOCKED",
    claimedBy: volunteerId,
    claimExpiresAt: now + MOCK_LEASE_MS,
    updatedAt: now,
  };
  mockStore[idx] = updated;
  return { ok: true, status: 200, data: { bundle: updated, serverTime: now } };
}

export async function confirmPickup(
  bundleId: string,
  volunteerId: string,
): Promise<ApiResult<{ bundle: Bundle; serverTime: number }>> {
  if (isLiveApi) {
    return requestJson(`/bundles/${encodeURIComponent(bundleId)}/confirm`, {
      method: "POST",
      body: JSON.stringify({ volunteerId }),
    });
  }

  const now = Date.now();
  const idx = mockStore.findIndex((b) => b.id === bundleId);
  if (idx === -1) {
    return { ok: false, status: 404, error: `Bundle ${bundleId} not found` };
  }
  const current = mockStore[idx];
  if (
    current.status !== "LOCKED" ||
    current.claimedBy !== volunteerId ||
    (current.claimExpiresAt ?? 0) < now
  ) {
    return {
      ok: false,
      status: 409,
      error: "Cannot confirm pickup: bundle is not locked by you or lease expired",
    };
  }

  const updated: Bundle = {
    ...current,
    status: "PICKED_UP",
    claimExpiresAt: undefined,
    updatedAt: now,
  };
  mockStore[idx] = updated;
  return { ok: true, status: 200, data: { bundle: updated, serverTime: now } };
}

export async function releaseBundle(
  bundleId: string,
  volunteerId: string,
): Promise<ApiResult<{ bundle: Bundle; serverTime: number }>> {
  if (isLiveApi) {
    return requestJson(`/bundles/${encodeURIComponent(bundleId)}/release`, {
      method: "POST",
      body: JSON.stringify({ volunteerId }),
    });
  }

  const now = Date.now();
  const idx = mockStore.findIndex((b) => b.id === bundleId);
  if (idx === -1) {
    return { ok: false, status: 404, error: `Bundle ${bundleId} not found` };
  }
  const current = mockStore[idx];
  if (current.status !== "LOCKED" || current.claimedBy !== volunteerId) {
    return {
      ok: false,
      status: 409,
      error: "Cannot release bundle: not currently locked by you",
    };
  }

  const updated: Bundle = {
    ...current,
    status: "AVAILABLE",
    claimedBy: undefined,
    claimExpiresAt: undefined,
    updatedAt: now,
  };
  mockStore[idx] = updated;
  return { ok: true, status: 200, data: { bundle: updated, serverTime: now } };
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

export async function updateShelterStock(
  shelterId: string,
  payload: Partial<StockCounts>,
): Promise<
  ApiResult<{
    shelter: Shelter;
    shortages: ShortageItem[];
    crossedBelowThreshold: boolean;
    serverTime: number;
  }>
> {
  if (isLiveApi) {
    return requestJson(`/shelters/${encodeURIComponent(shelterId)}/stock`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  const now = Date.now();
  const idx = mockShelters.findIndex((s) => s.id === shelterId);
  if (idx === -1) {
    return { ok: false, status: 404, error: `Shelter ${shelterId} not found` };
  }

  const current = mockShelters[idx];
  const nextStock: StockCounts = {
    blankets: payload.blankets ?? current.stock.blankets,
    jackets: payload.jackets ?? current.stock.jackets,
    kidsWear: payload.kidsWear ?? current.stock.kidsWear,
  };
  const updated: Shelter = { ...current, stock: nextStock, updatedAt: now };
  mockShelters[idx] = updated;

  const prevShortages = computeShortages(current.stock, current.threshold);
  const shortages = computeShortages(updated.stock, updated.threshold);
  const crossedBelowThreshold =
    shortages.length > prevShortages.length ||
    (shortages.length > 0 && prevShortages.length === 0);

  return {
    ok: true,
    status: 200,
    data: { shelter: updated, shortages, crossedBelowThreshold, serverTime: now },
  };
}

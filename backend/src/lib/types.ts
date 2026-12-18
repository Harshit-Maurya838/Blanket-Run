export type BundleStatus = "AVAILABLE" | "LOCKED" | "PICKED_UP" | "DELIVERED";

/** Always [lng, lat] (GeoJSON / MapLibre order). See docs/CONTRACT.md. */
export type LngLat = [lng: number, lat: number];

export type ErrorCode =
  | "BUNDLE_TAKEN"
  | "NOT_YOURS"
  | "WRONG_STATUS"
  | "LEASE_EXPIRED"
  | "WRONG_SHELTER"
  | "NO_OFFER"
  | "STALE_OFFER"
  | "ROUTE_UPSTREAM";

export interface RerouteOffer {
  from: string; // shelter id the bundle is heading to now
  to: string; // shelter id that ran short
  item: StockKey;
  reason: string;
  createdAt: number; // also the offer's id: reroute must echo it
}

export interface BundleRecord {
  PK: `BUNDLE#${string}`;
  SK: "META";
  id: string;
  items: string;
  qty: number;
  pointName: string;
  zone: string;
  status: BundleStatus;
  claimedBy?: string;
  claimExpiresAt?: number; // Unix epoch ms
  updatedAt: number;
  contents?: Partial<StockCounts>;
  location?: LngLat; // hub position
  targetShelterId?: string;
  rerouteOffer?: RerouteOffer;
  deliveredAt?: number;
}

export interface StockCounts {
  blankets: number;
  jackets: number;
  kidsWear: number;
}

export type StockKey = keyof StockCounts;

export interface ShelterRecord {
  PK: `SHELTER#${string}`;
  SK: "META";
  id: string;
  name: string;
  zone: string;
  stock: StockCounts;
  threshold: StockCounts;
  updatedAt: number;
  location?: LngLat;
}

export interface VolunteerRecord {
  PK: `VOL#${string}`;
  SK: "META";
  id: string;
  name: string;
  email?: string;
  phone?: string;
  vehicle: string;
  zone: string;
  lastCheckin?: string;
  lastCheckinAt?: number;
  available?: boolean; // missing = available (seed data)
  availableUpdatedAt?: number;
}

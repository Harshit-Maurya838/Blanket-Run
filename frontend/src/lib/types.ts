export type BundleStatus = "AVAILABLE" | "LOCKED" | "PICKED_UP" | "DELIVERED";

/** Always [lng, lat] (GeoJSON / MapLibre order). See docs/CONTRACT.md. */
export type LngLat = [lng: number, lat: number];

export interface RerouteOffer {
  from: string; // shelter id the bundle is heading to now
  to: string; // shelter id that ran short
  item: StockKey;
  reason: string;
  createdAt: number; // echo as offerCreatedAt when accepting/declining
}

export interface Bundle {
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

export interface Volunteer {
  id: string;
  name: string;
  vehicle: string;
  zone: string;
}

export interface StockCounts {
  blankets: number;
  jackets: number;
  kidsWear: number;
}

export type StockKey = keyof StockCounts;

export interface Shelter {
  id: string;
  name: string;
  zone: string;
  stock: StockCounts;
  threshold: StockCounts;
  updatedAt: number;
  location?: LngLat;
}

export interface ShortageItem {
  item: keyof StockCounts;
  stock: number;
  threshold: number;
  deficit: number;
}

export interface DispatchAlert {
  volunteerId: string;
  volunteerName: string;
  vehicle: string;
  reason: string;
  remoraUsed: boolean;
  snsPublished: boolean;
  messageId?: string;
}

export interface CheckinEntry {
  volunteerId: string;
  note: string;
  available?: boolean;
  remoraIngested: boolean;
  serverTime: number;
}

export interface AskDispatchResponse {
  recommendation: string;
  shelter?: Shelter;
  deficit?: number;
  remoraContext?: string | null;
  serverTime: number;
}

export interface ApiResult<T> {
  ok: boolean;
  status: number;
  data?: T;
  error?: string;
}

export type ErrorCode =
  | "BUNDLE_TAKEN"
  | "NOT_YOURS"
  | "WRONG_STATUS"
  | "LEASE_EXPIRED"
  | "WRONG_SHELTER"
  | "NO_OFFER"
  | "STALE_OFFER"
  | "ROUTE_UPSTREAM";

export interface ApiErrorBody {
  error: string;
  code?: ErrorCode;
  bundle?: Bundle;
}

export interface DeliverResponse {
  bundle: Bundle;
  shelter: Shelter;
  serverTime: number;
}

export interface RerouteResponse {
  bundle: Bundle;
  accepted: boolean;
  previousShelterId: string;
  dispatchAlert: DispatchAlert | null;
  serverTime: number;
}

export interface ShelterUpdateResponse {
  shelter: Shelter;
  shortages: ShortageItem[];
  newShortages: StockKey[];
  crossedBelowThreshold: boolean;
  reroute: { bundleId: string; offer: RerouteOffer } | null;
  dispatchAlert: DispatchAlert | null;
  serverTime: number;
}

export interface RouteResult {
  bundleId: string;
  shelterId: string;
  from: LngLat;
  to: LngLat;
  line: LngLat[];
  distanceMeters: number;
  durationSeconds: number;
  cached: boolean;
  serverTime: number;
}

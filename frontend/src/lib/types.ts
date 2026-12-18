export type BundleStatus = "AVAILABLE" | "LOCKED" | "PICKED_UP" | "DELIVERED";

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

export interface Shelter {
  id: string;
  name: string;
  zone: string;
  stock: StockCounts;
  threshold: StockCounts;
  updatedAt: number;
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

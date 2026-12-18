export type BundleStatus = "AVAILABLE" | "LOCKED" | "PICKED_UP" | "DELIVERED";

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
}

export interface StockCounts {
  blankets: number;
  jackets: number;
  kidsWear: number;
}

export interface ShelterRecord {
  PK: `SHELTER#${string}`;
  SK: "META";
  id: string;
  name: string;
  zone: string;
  stock: StockCounts;
  threshold: StockCounts;
  updatedAt: number;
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
}

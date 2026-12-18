"use client";

import type { Bundle, Shelter } from "@/lib/types";

export interface DispatchMapProps {
  bundles: Bundle[]; // hubs = bundles with location; active routes = PICKED_UP with targetShelterId
  shelters: Shelter[]; // short shelters (any stock < threshold) flicker
  focusBundleId?: string; // bundle to frame and animate ("Simulated position")
  apiUrl?: string; // NEXT_PUBLIC_API_URL; missing = fixture routes
  onError?: (message: string) => void; // map or route failed; the board carries on
}

// Placeholder until feat/map lands. Load with next/dynamic({ ssr: false }). See docs/CONTRACT.md §5.
export default function DispatchMap(_props: DispatchMapProps) {
  return null;
}

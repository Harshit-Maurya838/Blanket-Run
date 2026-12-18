import type { Bundle, LngLat, RouteResult, Shelter } from "./types";

// One request per (bundle, shelter) pair for the page's lifetime; hub and shelter positions never move.
const cache = new Map<string, Promise<RouteResult | null>>();

/** GET /bundles/{id}/route?to=, or a fixture line when there is no API. Any failure resolves to null. */
export function getRoute(
  bundle: Bundle,
  shelter: Shelter,
  apiUrl: string | undefined,
  onFail: (message: string) => void,
): Promise<RouteResult | null> {
  const key = `${bundle.id}:${shelter.id}`;
  let hit = cache.get(key);
  if (!hit) {
    hit = apiUrl ? fetchRoute(apiUrl, bundle.id, shelter.id) : Promise.resolve(fixtureRoute(bundle, shelter));
    hit = hit.catch(() => null).then((route) => {
      if (!route) {
        cache.delete(key); // let a later render retry
        onFail(`No route for bundle ${bundle.id} to ${shelter.name}`);
      }
      return route;
    });
    cache.set(key, hit);
  }
  return hit;
}

async function fetchRoute(apiUrl: string, bundleId: string, shelterId: string): Promise<RouteResult | null> {
  const url = `${apiUrl.replace(/\/$/, "")}/bundles/${encodeURIComponent(bundleId)}/route?to=${encodeURIComponent(shelterId)}`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const route = (await res.json()) as RouteResult;
  return Array.isArray(route.line) && route.line.length >= 2 ? route : null;
}

// shortcut: straight line with a road factor and night-time speed (spike: 15.8 km in 22 min); fine for the offline mock.
function fixtureRoute(bundle: Bundle, shelter: Shelter): RouteResult | null {
  if (!bundle.location || !shelter.location) return null;
  const from = bundle.location;
  const to = shelter.location;
  const line: LngLat[] = Array.from({ length: 33 }, (_, i) => {
    const t = i / 32;
    return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
  });
  const distanceMeters = Math.round(haversine(from, to) * 1.35);
  return {
    bundleId: bundle.id,
    shelterId: shelter.id,
    from,
    to,
    line,
    distanceMeters,
    durationSeconds: Math.round(distanceMeters / 12),
    cached: false,
    serverTime: Date.now(),
  };
}

function haversine([lng1, lat1]: LngLat, [lng2, lat2]: LngLat): number {
  const rad = Math.PI / 180;
  const a =
    Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lng2 - lng1) * rad) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(a));
}

/** Point at fraction t (0..1) of the line's length; planar is close enough across one city. */
export function pointAlong(line: LngLat[], t: number): LngLat {
  const seg = line.slice(1).map((p, i) => Math.hypot(p[0] - line[i][0], p[1] - line[i][1]));
  let left = Math.min(Math.max(t, 0), 1) * seg.reduce((a, b) => a + b, 0);
  for (let i = 0; i < seg.length; i++) {
    if (left <= seg[i] || i === seg.length - 1) {
      const f = seg[i] ? Math.min(left / seg[i], 1) : 0;
      return [line[i][0] + (line[i + 1][0] - line[i][0]) * f, line[i][1] + (line[i + 1][1] - line[i][1]) * f];
    }
    left -= seg[i];
  }
  return line[0];
}

export function formatEta(route: RouteResult): string {
  return `${Math.max(1, Math.round(route.durationSeconds / 60))} min · ${(route.distanceMeters / 1000).toFixed(1)} km`;
}

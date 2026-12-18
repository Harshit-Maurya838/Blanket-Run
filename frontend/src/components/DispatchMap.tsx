"use client";

import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource, Map as MlMap, Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import "./map/dispatch-map.css";
import { formatEta, getRoute, pointAlong } from "@/lib/map-route";
import type { Bundle, LngLat, RerouteOffer, RouteResult, Shelter } from "@/lib/types";

export interface DispatchMapProps {
  bundles: Bundle[]; // hubs = bundles with location; active routes = PICKED_UP with targetShelterId
  shelters: Shelter[]; // short shelters (any stock < threshold) flicker
  focusBundleId?: string; // bundle to frame and animate ("Simulated position")
  apiUrl?: string; // NEXT_PUBLIC_API_URL; missing = fixture routes
  onError?: (message: string) => void; // map or route failed; the board carries on
}

const KEY = process.env.NEXT_PUBLIC_LOCATION_API_KEY;
const HOST = "maps.geo.ap-southeast-2.amazonaws.com";
const STYLE = `https://${HOST}/v2/styles/Standard/descriptor?color-scheme=Dark&political-view=IND&buildings=Buildings3D&key=${encodeURIComponent(KEY ?? "")}`;
const LOOP_MS = 30_000; // one simulated trip along the route
const DRAW_MS = 1_400; // new reroute line draws in

interface Line {
  bundleId: string;
  kind: "active" | "old";
  route: RouteResult;
}

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const isShort = (s: Shelter) =>
  (Object.keys(s.threshold) as (keyof Shelter["stock"])[]).some((k) => (s.stock[k] ?? 0) < s.threshold[k]);

// A hub this close to a shelter (about 400 m) would sit under the shelter's lamp at city zoom.
const NEAR_DEG = 0.004;
const nearAny = (p: LngLat, others: (LngLat | undefined)[]) =>
  others.some((o) => o && Math.abs(o[0] - p[0]) < NEAR_DEG && Math.abs(o[1] - p[1]) < NEAR_DEG);

/** Fit every point inside the padded view. fitBounds is loose or tight under pitch and bearing, so then step the zoom until it just fits. */
function frameAll(map: MlMap, pts: LngLat[], pad: { top: number; right: number; bottom: number; left: number }) {
  if (!pts.length) return;
  const bounds = pts.reduce((b, p) => b.extend(p), new maplibregl.LngLatBounds(pts[0], pts[0]));
  map.fitBounds(bounds, { padding: pad, pitch: 55, bearing: -15, maxZoom: 13, duration: 0 });
  const { clientWidth: w, clientHeight: h } = map.getContainer();
  const inside = () =>
    pts.every((p) => {
      const { x, y } = map.project(p);
      return x >= pad.left && x <= w - pad.right && y >= pad.top && y <= h - pad.bottom;
    });
  for (let i = 0; i < 30 && inside() && map.getZoom() < 13; i++) map.setZoom(map.getZoom() + 0.1);
  while (!inside() && map.getZoom() > map.getMinZoom()) map.setZoom(map.getZoom() - 0.05);
}

function lamp(kind: "hub" | "shelter"): HTMLDivElement {
  const el = document.createElement("div");
  el.className = "br-lamp";
  el.dataset.kind = kind;
  el.setAttribute("role", "img");
  return el;
}

/** Client-only. Load with next/dynamic({ ssr: false }). See docs/CONTRACT.md §5. */
export default function DispatchMap({ bundles, shelters, focusBundleId, apiUrl, onError }: DispatchMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const legendRef = useRef<HTMLUListElement>(null);
  const noteRef = useRef<HTMLParagraphElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const markersRef = useRef(new Map<string, Marker>());
  const vehicleRef = useRef<Marker | null>(null);
  const onErrorRef = useRef(onError);
  const prevTargetRef = useRef<Record<string, string | undefined>>({});
  const oldTargetRef = useRef<Record<string, string>>({});
  const lastOfferRef = useRef<Record<string, RerouteOffer>>({});
  const drawnRef = useRef(new Set<string>());
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(!KEY);
  const [lines, setLines] = useState<Line[]>([]);
  const [note, setNote] = useState<{ reason: string; eta: string } | null>(null);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  // Create the map once. Any failure before the style loads removes the map; the board carries on.
  useEffect(() => {
    if (!KEY) {
      onErrorRef.current?.("Map unavailable: NEXT_PUBLIC_LOCATION_API_KEY is not set");
      return;
    }
    if (!containerRef.current) return;
    let map: MlMap | undefined;
    let reported = false;
    let loaded = false;
    const markers = markersRef.current;
    const teardown = () => {
      markers.clear();
      vehicleRef.current = null;
      mapRef.current = null;
      map?.remove();
      map = undefined;
    };
    const fail = (message: string, fatal: boolean) => {
      if (!reported) onErrorRef.current?.(message);
      reported = true;
      if (fatal) {
        teardown();
        setFailed(true);
      }
    };
    let created: MlMap;
    try {
      // The bundler moves maplibre into a chunk, so its sibling worker file is missing; serve it from public/ (see predev/prebuild).
      maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs");
      created = new maplibregl.Map({
        container: containerRef.current,
        style: STYLE,
        // Tile and glyph URLs inside the style may not carry the key.
        transformRequest: (url) =>
          url.includes(HOST) && !url.includes("key=")
            ? { url: `${url}${url.includes("?") ? "&" : "?"}key=${encodeURIComponent(KEY)}` }
            : undefined,
        center: [77.209, 28.6139],
        zoom: 11,
        minZoom: 9.5,
        pitch: 55,
        bearing: -15,
        maxBounds: [
          [76.8, 28.35],
          [77.6, 28.95],
        ],
        attributionControl: { compact: true },
      });
    } catch {
      fail("Map unavailable: WebGL could not start", true);
      return;
    }
    map = mapRef.current = created;
    created.on("error", (e) => fail(`Map error: ${e.error?.message ?? "unknown"}`, !loaded));
    created.on("load", (e) => {
      const map = e.target;
      loaded = true;
      map.addSource("routes", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      const layout = { "line-join": "round", "line-cap": "round" } as const;
      map.addLayer({
        id: "routes-old",
        type: "line",
        source: "routes",
        filter: ["==", ["get", "kind"], "old"],
        layout,
        paint: { "line-color": "#8e98a3", "line-width": 3, "line-opacity": 0.45, "line-dasharray": [2, 2] },
      });
      map.addLayer({
        id: "routes-glow",
        type: "line",
        source: "routes",
        filter: ["==", ["get", "kind"], "active"],
        layout,
        paint: { "line-color": "#f39a2b", "line-width": 12, "line-blur": 8, "line-opacity": 0.35 },
      });
      map.addLayer({
        id: "routes-core",
        type: "line",
        source: "routes",
        filter: ["==", ["get", "kind"], "active"],
        layout,
        paint: { "line-color": "#f39a2b", "line-width": 3.5 },
      });
      setReady(true);
    });
    return teardown;
  }, []);

  // Lamps: one per hub (bundle with location) and per shelter.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const seen = new Set<string>();
    const shelterSpots = shelters.map((s) => s.location);
    const place = (id: string, kind: "hub" | "shelter", at: LngLat, label: string, attrs: Record<string, string>) => {
      seen.add(id);
      let marker = markersRef.current.get(id);
      if (!marker) {
        // Nudge a hub that sits on top of a shelter (Kashmere Gate) to the side so both lamps show.
        const offset: [number, number] = kind === "hub" && nearAny(at, shelterSpots) ? [-16, 0] : [0, 0];
        marker = new maplibregl.Marker({ element: lamp(kind), offset }).setLngLat(at).addTo(map);
        markersRef.current.set(id, marker);
      }
      const el = marker.getElement();
      el.title = label;
      el.setAttribute("aria-label", label);
      Object.assign(el.dataset, attrs);
    };
    for (const b of bundles) {
      if (b.location) {
        place(`hub:${b.id}`, "hub", b.location, `${b.pointName}: ${b.items} (${b.status})`, {
          lit: String(b.status !== "DELIVERED"),
        });
      }
    }
    for (const s of shelters) {
      if (s.location) {
        const short = isShort(s);
        place(`shelter:${s.id}`, "shelter", s.location, `${s.name}${short ? ": short of stock" : ""}`, {
          short: String(short),
        });
      }
    }
    for (const [id, marker] of markersRef.current) {
      if (!seen.has(id)) {
        marker.remove();
        markersRef.current.delete(id);
      }
    }
  }, [bundles, shelters, ready]);

  // Frame every hub and shelter, clear of the legend and the reroute note; refit on resize.
  const pointsKey = JSON.stringify([...bundles, ...shelters].map((x) => x.location ?? null));
  const hasNote = note !== null;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const pts = [...bundles, ...shelters].flatMap((x) => (x.location ? [x.location] : []));
    const frame = () =>
      frameAll(map, pts, {
        top: (legendRef.current?.offsetHeight ?? 0) + 28,
        right: 28,
        bottom: (noteRef.current?.offsetHeight ?? 0) + 28,
        left: 28,
      });
    frame();
    map.on("resize", frame);
    return () => {
      map.off("resize", frame);
    };
    // pointsKey stands in for bundles and shelters: only positions matter here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pointsKey, hasNote, ready]);

  // Routes: detect reroutes (targetShelterId changed between renders), then fetch active and old lines.
  useEffect(() => {
    if (!ready) return;
    const byId = new Map(shelters.map((s) => [s.id, s]));
    const active = bundles.filter((b) => b.status === "PICKED_UP" && b.targetShelterId && b.location);
    for (const b of bundles) {
      if (b.rerouteOffer) lastOfferRef.current[b.id] = b.rerouteOffer;
      const prev = prevTargetRef.current[b.id];
      if (prev && b.targetShelterId && prev !== b.targetShelterId) oldTargetRef.current[b.id] = prev;
      if (b.status !== "PICKED_UP") delete oldTargetRef.current[b.id];
      prevTargetRef.current[b.id] = b.targetShelterId;
    }
    let cancelled = false;
    const fail = (m: string) => onErrorRef.current?.(m);
    const jobs = active.flatMap((b) => {
      const pairs: [Line["kind"], string][] = [["active", b.targetShelterId!]];
      const old = oldTargetRef.current[b.id];
      if (old && old !== b.targetShelterId) pairs.push(["old", old]);
      return pairs.map(async ([kind, sid]) => {
        const shelter = byId.get(sid);
        const route = shelter ? await getRoute(b, shelter, apiUrl, fail) : null;
        return route ? ({ bundleId: b.id, kind, route } as Line) : null;
      });
    });
    Promise.all(jobs).then((found) => {
      if (cancelled) return;
      const next = found.filter((l): l is Line => l !== null);
      setLines(next);
      const rerouted = next.find((l) => l.kind === "active" && oldTargetRef.current[l.bundleId]);
      if (rerouted) {
        const to = byId.get(rerouted.route.shelterId)?.name ?? rerouted.route.shelterId;
        const reason = lastOfferRef.current[rerouted.bundleId]?.reason ?? `Bundle ${rerouted.bundleId} rerouted`;
        setNote({ reason: `${reason}. Now heading to ${to}.`, eta: formatEta(rerouted.route) });
      } else {
        setNote(null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [bundles, shelters, apiUrl, ready]);

  // Draw lines; a new reroute line grows from the hub unless motion is reduced.
  useEffect(() => {
    const source = mapRef.current?.getSource<GeoJSONSource>("routes");
    if (!source) return;
    const fresh = lines.filter(
      (l) => l.kind === "active" && oldTargetRef.current[l.bundleId] && !drawnRef.current.has(`${l.bundleId}:${l.route.shelterId}`),
    );
    const render = (t: number) =>
      source.setData({
        type: "FeatureCollection",
        features: lines.map((l) => {
          const grow = fresh.includes(l) && t < 1;
          const n = Math.max(2, Math.ceil(l.route.line.length * t));
          return {
            type: "Feature",
            properties: { kind: l.kind },
            geometry: { type: "LineString", coordinates: grow ? l.route.line.slice(0, n) : l.route.line },
          };
        }),
      });
    fresh.forEach((l) => drawnRef.current.add(`${l.bundleId}:${l.route.shelterId}`));
    if (!fresh.length || reducedMotion()) {
      render(1);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min((now - start) / DRAW_MS, 1);
      render(t);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf); // the next run redraws every line in full
  }, [lines]);

  // Move the simulated vehicle along the focus route (framing is done above, for all points).
  const focus =
    lines.find((l) => l.kind === "active" && l.bundleId === focusBundleId) ?? lines.find((l) => l.kind === "active");
  const focusKey = focus ? `${focus.bundleId}:${focus.route.shelterId}` : "";
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focus) {
      vehicleRef.current?.remove();
      vehicleRef.current = null;
      return;
    }
    const line = focus.route.line;
    const still = reducedMotion();

    if (!vehicleRef.current) {
      const el = document.createElement("div");
      el.className = "br-vehicle";
      el.innerHTML = '<span class="br-vehicle-label">Simulated position</span><span class="br-vehicle-dot"></span>';
      vehicleRef.current = new maplibregl.Marker({ element: el, anchor: "bottom" }).setLngLat(line[0]).addTo(map);
    }
    const vehicle = vehicleRef.current;
    if (still) {
      vehicle.setLngLat(pointAlong(line, 0.4));
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      vehicle.setLngLat(pointAlong(line, ((now - start) % LOOP_MS) / LOOP_MS));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // focusKey stands in for focus: the line only changes when the pair does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey]);

  if (failed) return null;
  return (
    <div className="br-map" role="region" aria-label="Dispatch map of Delhi hubs, shelters and active routes">
      <div ref={containerRef} className="br-map-canvas" />
      <ul ref={legendRef} className="br-map-legend" aria-label="Map legend">
        <li>
          <span className="br-lamp" data-kind="hub" aria-hidden="true" />
          Hub
        </li>
        <li>
          <span className="br-lamp" data-kind="shelter" aria-hidden="true" />
          Shelter
        </li>
        <li>
          <span className="br-lamp" data-kind="shelter" data-short="true" aria-hidden="true" />
          Shelter running short
        </li>
        <li>
          <span className="br-legend-route" aria-hidden="true" />
          Active route
        </li>
      </ul>
      {note && (
        <p ref={noteRef} className="br-map-note" aria-live="polite">
          <strong>Rerouted · {note.eta}</strong>
          {note.reason}
        </p>
      )}
    </div>
  );
}

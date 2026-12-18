import { CalculateRoutesCommand, GeoRoutesClient } from "@aws-sdk/client-geo-routes";

export type LngLat = [lng: number, lat: number];

// Signs with the Lambda's IAM role (geo-routes:CalculateRoutes); never the browser map key.
export const geoRoutes = new GeoRoutesClient({});

export interface RouteLine {
  line: LngLat[];
  distanceMeters: number;
  durationSeconds: number;
}

/** Car route from → to. Returns null when the service finds no usable route. */
export async function calculateRoute(from: LngLat, to: LngLat): Promise<RouteLine | null> {
  const res = await geoRoutes.send(
    new CalculateRoutesCommand({
      Origin: from,
      Destination: to,
      TravelMode: "Car",
      LegGeometryFormat: "Simple", // plain LineString, no polyline decoding
    }),
  );
  const route = res.Routes?.[0];
  const line = (route?.Legs ?? []).flatMap((leg) => (leg.Geometry?.LineString ?? []) as LngLat[]);
  if (!route?.Summary || line.length < 2) return null;
  return {
    line,
    distanceMeters: Math.round(route.Summary.Distance ?? 0), // meters (spike: 15,807 for Hauz Khas → Yamuna Pushta)
    durationSeconds: Math.round(route.Summary.Duration ?? 0),
  };
}

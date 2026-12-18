# Map spike: Amazon Location in ap-southeast-2 (Dec 18, 2026)

Goal (BUILD-SPEC Phase 3.1): prove that one map style and one route call work for Delhi from our only allowed region.

## Result

| Check | Result |
|---|---|
| `geo-routes` CalculateRoutes, Hauz Khas hub (101) → Yamuna Pushta (s2), Car | **Pass.** 15,807 m, 1,323 s (about 22 min), 401 `[lng, lat]` points with `LegGeometryFormat: Simple` |
| `geo-maps` style descriptor `Standard`, `color-scheme=Dark`, `political-view=IND`, `buildings=Buildings3D` | **Pass.** HTTP 200 without a key, with 1 `fill-extrusion` (3D buildings) layer |
| Vector tiles (`/v2/tiles/vector.basemap/{z}/{x}/{y}`) without a key | 403, as expected. The browser needs an API key |
| Account / SCP blocks | None seen for either API in ap-southeast-2 |

## API names (from the current AWS docs)

- Style: `GET https://maps.geo.ap-southeast-2.amazonaws.com/v2/styles/Standard/descriptor?color-scheme=Dark&political-view=IND&buildings=Buildings3D&key=<key>`. `buildings=Buildings3D` is valid only for Standard and Monochrome. `IND` = India's view.
- Routes: `POST https://routes.geo.ap-southeast-2.amazonaws.com/v2/routes`, body `{ Origin: [lng, lat], Destination: [lng, lat], TravelMode: "Car", LegGeometryFormat: "Simple" }`. Line = `Routes[0].Legs[].Geometry.LineString`; totals = `Routes[0].Summary.Distance` (m) and `.Duration` (s). IAM action `geo-routes:CalculateRoutes`.
- `Simple` returns a plain LineString, so no flexible-polyline decoder is needed.

## Decisions

- **Terraform cannot create the key.** `hashicorp/aws` 6.75 has only the legacy `aws_location_map` / `route_calculator` / `place_index` / `tracker` / `geofence_collection` resources, with no API-key resource. So the key comes from the CLI below, and `infra/location.tf` is not needed.
- **Bundle `@aws-sdk/client-geo-routes` into the route Lambda.** The Lambda docs say Node runtimes ship "a specific minor version" of SDK v3, which varies by region, and publish no package list. We cannot prove the runtime has geo-routes without running code there, so bundling is the safe choice.

## Commands for Harshit (creates a resource)

Browser key, read-only for maps, restricted to Amplify and localhost:

```sh
aws location create-key --region ap-southeast-2 \
  --key-name blanket-run-map \
  --no-expiry \
  --restrictions '{
    "AllowActions": ["geo-maps:GetTile", "geo-maps:GetStaticMap"],
    "AllowResources": ["arn:aws:geo-maps:ap-southeast-2::provider/default"],
    "AllowReferers": ["https://main.dp221kandjuwk.amplifyapp.com/*", "http://localhost:3000/*"]
  }'
# Read it later (do not paste it anywhere public):
aws location describe-key --region ap-southeast-2 --key-name blanket-run-map --query Key --output text
```

Put the value in `frontend/.env.local` as `NEXT_PUBLIC_LOCATION_API_KEY=...` and in the deploy environment. It ends up in the browser bundle by design; the referer and action restrictions are what protect it.

Re-run the route check (read-only, about $0.001):

```sh
aws geo-routes calculate-routes --region ap-southeast-2 \
  --origin 77.2066 28.5494 --destination 77.2440 28.6560 \
  --travel-mode Car --leg-geometry-format Simple \
  --query 'Routes[0].Summary'
```

## Coordinates marked CHECK (geo-places geocode, top result)

| Place | Contract | Geocoded | Verdict |
|---|---|---|---|
| 102 Saket Community Center | [77.2167, 28.5245] | [77.2078, 28.5229] ("Community Centre") | Geocode is vague; Saket District Centre is about [77.219, 28.528]. Contract value is fine for the demo |
| 105 Mayur Vihar Phase 1 Hub | [77.2945, 28.6040] | [77.2938, 28.6057] | OK |
| s2 Yamuna Pushta Rain Basera | [77.2440, 28.6560] | [77.3008, 28.5829] (Yamuna Pusta **Marg**, wrong place) | Keep the contract value: the Pushta shelters are on the riverbank behind the Red Fort |
| s3 Kashmere Gate Shelter #4 | [77.2300, 28.6650] | [77.2294, 28.6667] (ISBT) | OK |

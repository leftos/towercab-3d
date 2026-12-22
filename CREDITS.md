# Credits

## Third-party data

### `building-types/` and `aerodromes.json.gz`

Databases derived from OpenStreetMap: the per-airport building-type lookup (OSM tags around each building near a towered airport, with contributions from the FAA Digital Obstacle File), and the aerodrome boundaries of towered airports.

- **Files:** `src/renderer/public/building-types/` (`<ICAO>.json`, `index.json`, with its own `LICENSE-ODbL-1.0.txt` and `README.txt`), `src-tauri/resources/aerodromes.json.gz`
- **Source:** [OpenStreetMap](https://www.openstreetmap.org/copyright), © OpenStreetMap contributors; the [FAA Digital Obstacle File](https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/dof/) (a US government work, no licence needed)
- **License:** [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/)
- **Recreate:** `scripts/shipping/data-generation/build-building-types.py` regenerates the lookup and `scripts/shipping/data-generation/extract-aerodromes.py` the boundaries, each from an OSM planet extract (ODbL 4.6).

## Third-party assets

### `cab-environment.env`

Prefiltered environment cubemap kept for image-based lighting (IBL) of the modded tower cab interior. Nothing loads it today; it stays on disk until the Babylon removal decides whether the Cesium cab needs it.

- **File:** `src/renderer/public/cab-environment.env`
- **Source:** [BabylonJS/Assets — `environments/studio.env`](https://github.com/BabylonJS/Assets/blob/master/environments/studio.env)
- **Copyright:** © Microsoft Corporation and the Babylon.js authors
- **License:** [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/)
- **Modifications:** Renamed from `studio.env` to `cab-environment.env`. File bytes are unchanged.

## Map data

Every data source the globe shows. The main view shows the credits in a strip at its bottom-right corner, and the full per-provider attributions, including those Cesium collects for the terrain and imagery in use, are in Settings > About.

- **3D buildings:** [OpenStreetMap](https://www.openstreetmap.org/copyright) data through Cesium OSM Buildings. © OpenStreetMap contributors, licensed under the [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
- **Terrain and imagery:** Cesium World Terrain and Bing Maps Aerial imagery (Cesium ion asset 2), served by [Cesium ion](https://cesium.com/ion) under the [Cesium ion terms of service](https://cesium.com/legal/terms-of-service/). Bing imagery is © Microsoft and its data providers.
- **Google Maps imagery:** shown only when Google is the selected imagery provider, under the [Google Maps Platform terms of service](https://cloud.google.com/maps-platform/terms).

# Credits

## Third-party data

### `building-types/`, `aerodromes.json.gz` and `water-<ICAO>.json.gz`

Databases derived from OpenStreetMap: the per-airport building-type lookup (OSM tags around each building near a towered airport, with contributions from Overture Maps Foundation places data and the FAA Digital Obstacle File), the aerodrome boundaries of towered airports, and the lakes and rivers around them, cut into files outside this repository, which `scripts/scenery/publish.ts` publishes as `water.bin` in `water-{N}` releases of `leftos/towercab-3d-scenery`.

The app downloads an airport's lakes and rivers when the airport is selected and draws them as water.

- **Files:** `src/renderer/public/building-types/` (`<ICAO>.json`, `index.json`, with its own `LICENSE-ODbL-1.0.txt`, `README.txt` and the Overture licence texts below), `src-tauri/resources/aerodromes.json.gz`; `water-<ICAO>.json.gz` and their `index.json` in the water build's output folder; `water.bin` in the `water-{N}` releases
- **Source:** [OpenStreetMap](https://www.openstreetmap.org/copyright), © OpenStreetMap contributors; the [FAA Digital Obstacle File](https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/dof/) (a US government work, no licence needed); [Overture Maps Foundation](https://overturemaps.org) places data for the lookup
- **License:** [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/)
- **Recreate:** `scripts/shipping/data-generation/build-building-types.py` regenerates the lookup and `scripts/shipping/data-generation/extract-aerodromes.py` the boundaries, each from an OSM planet extract (ODbL 4.6); the lookup also takes a DOF zip and a dated Overture release.

  The water files are regenerated from an OSM planet with `uv run --no-project --python 3.12 --with osmium --with shapely python scripts/shipping/data-generation/build-water.py`.
- **Overture places:** the providers behind shipped entries are credited, with their licences, in the `attribution` list of `index.json` ([Overture attribution](https://docs.overturemaps.org/attribution/)): CDLA Permissive 2.0 for most (`LICENSE-CDLA-Permissive-2.0.txt`), Apache 2.0 for Foursquare (`LICENSE-Apache-2.0.txt`, `NOTICE-Foursquare.txt`), CC0 1.0 for AllThePlaces.

### `airport-surfaces.json.gz`

Airport pavement for terrain flattening: airport data of the [X-Plane Scenery Gateway](http://gateway.x-plane.com/) as shipped with X-Plane 12, by its contributors. It is never merged into one table with OpenStreetMap data.

- **Files:** `src-tauri/resources/airport-surfaces.json.gz`, with its licence text in `src-tauri/resources/airport-surfaces-LICENSE-GPL-2.0.txt`
- **Source:** [X-Plane Scenery Gateway](http://gateway.x-plane.com/), by its contributors
- **License:** GNU General Public License, version 2
- **Modifications:** Changed by TowerCab 3D: only pavement outlines and holes are kept, curves are straight lines, coordinates are rounded.
- **Recreate:** `scripts/shipping/data-generation/extract-airport-surfaces.py` regenerates the data and the licence text from an installed X-Plane 12.

### `runway-elevations.json`

Heights for the runway ends that the OurAirports runway file leaves without one, used for terrain flattening.

- **File:** `src/renderer/public/runway-elevations.json`
- **Source:** [FAA NASR](https://www.faa.gov/air_traffic/flight_info/aeronav/aero_data/NASR_Subscription/) and [USGS 3DEP](https://www.usgs.gov/3d-elevation-program) (US government works); [Copernicus DEM GLO-30](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM); [OurAirports](https://ourairports.com/data/) (public domain)
- **Copernicus notice:** © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA; all rights reserved
- **Recreate:** `scripts/shipping/data-generation/build-runway-elevations.py` regenerates the table; its docstring holds the inputs and the command.

### `runway-positions.json`

Positions of the US runway ends that the OurAirports runway file places off the pavement, or without coordinates.

- **File:** `src/renderer/public/runway-positions.json`
- **Source:** [FAA NASR](https://www.faa.gov/air_traffic/flight_info/aeronav/aero_data/NASR_Subscription/) (a US government work, public domain)
- **Recreate:** `scripts/shipping/data-generation/build-runway-positions.py` regenerates the table; its docstring holds the inputs and the command.

### `stars/`

The bright stars drawn at night.

- **Files:** `src/renderer/public/stars/bright-stars.json`, with its licence text in `src/renderer/public/stars/LICENSE-CC-BY-SA-4.0.txt`
- **Notice:** Star data: subset of the HYG Database v4.4 by David Nash (astronexus), https://codeberg.org/astronexus/hyg, licensed CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). Changes: filtered by magnitude, columns reduced, positions advanced for proper motion. This file is licensed CC BY-SA 4.0. Contains Hipparcos data, Credit: ESA.
- **Recreate:** `scripts/shipping/data-generation/build-bright-stars.py` regenerates the table; its docstring holds the source and the command.

### `scenery/KJFK/hotel-wings.glb`

Height of the TWA Hotel's wings: building footprints of the City of New York, NYC Open Data.

- **File:** `scenery/KJFK/hotel-wings.glb`, our own model; only this one figure is the city's
- **Source:** [NYC Open Data, Building Footprints](https://data.cityofnewyork.us/resource/5zhs-2jue.json)

## Third-party assets

### `scenery/KOAK/cab.glb`

The inside of Oakland's tower cab in the official KOAK scenery.

- **File:** `scenery/KOAK/cab.glb`
- **Source:** Tower cab by DN, used and changed with the author's permission
- **Modifications:** Changed by TowerCab 3D: cut from 1.09 million triangles, fitted into the measured tower, screens and signs redrawn.
- **Recreate:** `scripts/scenery/koak/cab.py` rebuilds it from the author's file, which is not published.

### `scenery/KSJC/cab.glb`

The inside of San Jose's tower cab in the official KSJC scenery.

- **File:** `scenery/KSJC/cab.glb`
- **Source:** Tower cab by DN, used and changed with the author's permission
- **Modifications:** Changed by TowerCab 3D: cut from 686,149 triangles, fitted into the measured tower, screens and signs redrawn.
- **Recreate:** `scripts/scenery/ksjc/cab.py` rebuilds it from the author's file, which is not published.

### `scenery/KMRY/cab.glb`

The inside of Monterey's tower cab in the official KMRY scenery.

- **File:** `scenery/KMRY/cab.glb`
- **Source:** Tower cab by DN, used and changed with the author's permission
- **Modifications:** Changed by TowerCab 3D: cut from 687,326 triangles, fitted into the measured tower, screens and signs redrawn.
- **Recreate:** `scripts/scenery/kmry/cab.py` rebuilds it from the author's file, which is not published.

### `scenery/KSMF/cab.glb`

The inside of Sacramento's tower cab in the official KSMF scenery.

- **File:** `scenery/KSMF/cab.glb`
- **Source:** Tower cab by DN, used and changed with the author's permission
- **Modifications:** Changed by TowerCab 3D: cut from 1,323,051 triangles, fitted into the measured tower, screens and signs redrawn.
- **Recreate:** `scripts/scenery/ksmf/cab.py` rebuilds it from the author's file, which is not published.

### `scenery/KLAX/cab.glb`

The inside of Los Angeles' tower cab in the official KLAX scenery.

- **File:** `scenery/KLAX/cab.glb`
- **Source:** Tower cab by DN, used and changed with the author's permission
- **Modifications:** Changed by TowerCab 3D: cut from 2,267,757 triangles, fitted into the measured tower, screens and signs redrawn.
- **Recreate:** `scripts/scenery/klax/cab.py` rebuilds it from the author's file, which is not published.

### `scenery/KSFO/cab.glb`

The inside of San Francisco's tower cab in the official KSFO scenery.

- **File:** `scenery/KSFO/cab.glb`
- **Source:** Tower cab by DN, used and changed with the author's permission
- **Modifications:** Changed by TowerCab 3D: cut from 1,097,619 triangles, fitted into the measured tower, screens and signs redrawn.
- **Recreate:** `scripts/scenery/ksfo/cab.py` rebuilds it from the author's file, which is not published.

## Our own models

- **`src/renderer/public/tug-towbar.glb`:** the tow-bar pushback tug, our own work with no third-party part, built by `scripts/ground-vehicles/tugs.py`.
- **`src/renderer/public/tug-towbarless.glb`:** the towbarless pushback tug, our own work with no third-party part, built by the same script.

## Map data

Every data source the globe shows. The main view shows the credits in a strip at its bottom-right corner, and the full per-provider attributions, including those Cesium collects for the terrain and imagery in use, are in Settings > About.

- **3D buildings:** [OpenStreetMap](https://www.openstreetmap.org/copyright) data through Cesium OSM Buildings. © OpenStreetMap contributors, licensed under the [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
- **Terrain and imagery:** Cesium World Terrain and Bing Maps Aerial imagery (Cesium ion asset 2), served by [Cesium ion](https://cesium.com/ion) under the [Cesium ion terms of service](https://cesium.com/legal/terms-of-service/). Bing imagery is © Microsoft and its data providers.
- **Google Maps imagery:** shown only when Google is the selected imagery provider, under the [Google Maps Platform terms of service](https://cloud.google.com/maps-platform/terms).

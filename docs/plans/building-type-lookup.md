# Building-type lookup

Design for TC3D-431 (pipeline and OSM context), TC3D-429 (Overture Maps places) and TC3D-430 (FAA Digital Obstacle File), the parts of TC3D-218 that type OSM buildings whose own tags say only `building=yes`. The lookup blocks the feat/osm-facades merge (TC3D-226).

Sources: `docs/research/2026-12-01-building-type-sources.md` (licences, vocabularies) and `docs/research/building-type-datasets.md` (the earlier KSFO/KOAK checks).

Code read on feat/osm-facades: `src/renderer/utils/buildingStyle.ts` (`classify`, `classifyFeature`, `OUTLINE_TAGS`, `classifyByShape`, `classifyWithFallback`), `scripts/shipping/data-generation/extract-airport-buildings.py` (which writes `src/renderer/data/buildingOutlines.json` and `src-tauri/resources/aerodromes.json.gz`), `services/AerodromeService.ts`, the airport effect in `CesiumViewer.tsx`, and `CREDITS.md`.

## Decisions at a glance

- One Python script, `scripts/shipping/data-generation/build-building-types.py`, run by hand through the gate, writes one JSON file per towered airport into `src/renderer/public/building-types/`; the outputs are committed.
- Coverage: every towered airport (a file in `src-tauri/resources/tower-positions/`), over its OSM aerodrome boundary plus 1 km, or a 3 km circle around the tower position when OSM has no boundary.
- Each entry maps an OSM element key (`w<id>` or `r<id>`) to a set of **hint tags**, OSM-style tags such as `amenity=fire_station`. The app runs the hint through the same `CLASS_RULES` as a building's own tags, so the Python side never restates the class rules and a `FacadeClass` renumbering or a rule change never stales the data.
- The lookup replaces the outline table: the grouping-relation outline tags become hints in the same files, and `buildingOutlines.json` is deleted.
- Runtime order: own tags, then the lookup hint, then the shape fallback, then GENERIC.
- Overture places count only in four categories (hotel, motel, fire station, parking), only point-in-footprint, and only outside the aerodrome except fire stations (measured proxy precision 92%); inside, a cargo name types sheds of 1,500 m² or more as warehouses.
- The data credits go on the existing About screen (section 11).

## Measurements behind the decisions

The local planet cache named in the existing script (`X:\dev-data\race-anywhere-cache`) is no longer on this machine; the build downloads a new planet (section 11), so the OSM probe used the Overpass API over the same tags the pipeline will read. Areas: KSFO and KJFK, each aerodrome boundary from `aerodromes.json.gz` plus a 2 km bounding box. Overture: the current release through `overturemaps download --type=place`. FAA: the daily DOF CSV.

Ground truth for precision is a proxy: for each rule, the share of hits that land on buildings OSM already types by their own tags, where the rule's class matches that typing. It measures how often the evidence agrees with mappers, not the untyped buildings themselves.

| Measure | KSFO | KJFK |
|---|---|---|
| Buildings in the 2 km box | 18,703 | 74,822 |
| Untyped buildings inside the aerodrome | 91 | 143 |
| ...of those with a `name` | 3 | 39 |
| Entries at 1 km margin (all OSM rules) | 1,996 (29.9 KB as key to code) | 2,399 (36.0 KB) |
| Entries at 1 km without the residential prior | 287 (4.3 KB) | 179 (2.7 KB) |
| Entries at 2 km margin | 8,423 | 8,817 |
| OSM context entries inside the aerodrome | 0 | 3 |
| Overture places in the box / in any footprint | 7,824 / 4,580 | 8,104 / 5,211 |
| Overture places in untyped footprints inside the aerodrome | 38 | 43 |

Findings that drive the design:

- Inside the fence, OSM POIs and site areas type almost nothing (0 at KSFO, 3 at KJFK): airside buildings rarely carry a POI. The shape fallback stays the main typing there, and the lookup's job inside the fence is the few strong signals (outline tags, fire stations, tanks, cargo sheds).
- Outside the fence, the residential prior is most of the file: 85% of KSFO's 1 km entries. Its proxy precision is high (below), so it stays, and the margin is held at 1 km to bound the size.
- Inside the fence, Overture places are mostly airline and cargo businesses at the airport address; trusted-category hits there were 43% (KSFO) and 33% (KJFK) right, every miss a hotel or parking place inside a terminal.

## 1. Data flow

**Script:** `scripts/shipping/data-generation/build-building-types.py`, Python 3.12 under `uv run --no-project --python 3.12 --with osmium --with shapely --with overturemaps`, the same toolchain as `extract-airport-buildings.py` (pyosmium already, shapely added for polygon joins, `overturemaps` for the places download). Python because the existing data scripts and their `unittest` fixtures are Python, and pyosmium assembles multipolygon areas for us.

**Inputs, each pinned by an argument and recorded in the output's `_meta`:**

- `--planet`: an OSM planet `.osm.pbf`; `--osmium`: the osmium-tool executable.
- `src-tauri/resources/aerodromes.json.gz` (boundaries, from the existing script) and `src-tauri/resources/tower-positions/*.json` (the airport set and the tower position for airports without a boundary).
- `--overture-release` (TC3D-429): an Overture release id, passed to the download as `--release`; the default "latest" is refused so a rerun reproduces.
- `--dof` (TC3D-430): a DOF CSV zip (`DAILY_DOF_CSV.ZIP` or a cycle's `DOF_<yymmdd>.zip`), its cycle read from the file's `JDATE` column maximum.

**Stages:**

1. Coverage polygon per airport (section 2).
2. `osmium tags-filter` on the planet for `nwr/building r/type=building nwr/amenity nwr/tourism nwr/shop nwr/aeroway nwr/man_made nwr/landuse nwr/parking` (reused when newer than the planet, as `run_filter` does today), then `osmium extract --config` with one extract per airport bounding box, strategy `smart` so multipolygons crossing the box stay whole. How many extracts one pass can hold is unmeasured; the script batches them (default 50 per pass) and step TC3D-431 measures it.
3. Per airport, pyosmium reads the extract with areas: building footprints (ways and multipolygon relations with `building`, and `type=building` grouping relations through their `outline` member), POI nodes, site areas and landuse areas. Shapely `STRtree` joins them (section 5).
4. TC3D-429: places for the airport's bounding box, downloaded once per release into the work folder as GeoParquet and joined.
5. TC3D-430: DOF rows inside the coverage polygon, joined.
6. Write `src/renderer/public/building-types/<ICAO>.json` and `index.json` (section 3), delete files of airports no longer covered, and print a report: per airport entries per rule, conflicts, and the attribution providers used.

**Cadence:** manual, through the gate (`--slot heavy`, the planet pass is long), once before the feat/osm-facades merge and then when a release wants fresher data, like the aerodrome boundaries and the outline table today. Not on every release: the planet is about 95 GB, and a release build must not depend on a network download.

**The existing script:** `extract-airport-buildings.py` keeps only the aerodrome boundaries and is renamed `extract-aerodromes.py`; its outline-relation code (`_BuildingFile`, `read_outline_relations`) moves into the new script, and `src/renderer/data/buildingOutlines.json` is deleted. One table, one reader.

## 2. Coverage

Every towered airport, the set the outline table and the aerodrome boundaries already use: those are the airports a tower controller selects, and the shape fallback only works where a boundary exists.

- With an OSM boundary: the boundary buffered by **1 km**. The facade grammar fades with the cell's on-screen size (`FACADE_FADE_START` 0.25 to `FACADE_FADE_END` 0.6 cells per pixel): at a 60 degree field of view on a 1080-pixel-high view a 3 m bay is about 3 pixels at 1 km (0.32 cells per pixel, already fading) and about 1.5 pixels at 2 km (past the fade end).

  A wider margin buys little visible change for four times the entries (KSFO 1,996 at 1 km, 8,423 at 2 km). The margin is a script constant (`COVERAGE_MARGIN_M`).
- Without a boundary (37 of the towered airports today): a 3 km circle around the tower position. Rules that depend on the fence (section 4) treat these airports as having no inside: Overture's inside-only rules and the cargo rule do not run, the outside rules do.
- "Inside the aerodrome" for a building means its representative point (shapely `representative_point`) lies in the boundary, matching `AerodromeService.contains`'s even-odd test.

## 3. Format

**Key:** the OSM element as `w<id>` or `r<id>`, the form Overture uses in `sources[].record_id`. Ways and relations share one number space, so the type letter is part of the key; this replaces the outline table's "only a feature tagged `type=building` is looked up" guard.

The app builds the key from the feature's unprefixed `elementType` and `elementId` (a part's unprefixed id is its parent building's, so all parts of a building share its hint). The exact `elementType` strings in the ion tileset are not recorded anywhere; step TC3D-431 (a) reads them headless before the reader is written.

**Value:** an index into the file's `hints` table of tag sets. Tag sets repeat (a residential airport file is mostly `{"building":"house"}`), so the table keeps entries to a key and a small number.

```json
{
  "_meta": {"licence": "ODbL 1.0", "osm": "planet-261012", "overture": "<release>", "dof": "<cycle>", "generator": "scripts/shipping/data-generation/build-building-types.py"},
  "hints": [{"aeroway": "terminal", "building": "transportation"}, {"building": "house"}, {"amenity": "fire_station"}],
  "elements": {"r15730419": 0, "w24294330": 2, "w1000001": 1}
}
```

`index.json` holds the sorted ICAO list, the same `_meta`, and `attribution`: the Overture provider lines and the FAA line for the sources that produced at least one shipped entry (section 8). The app reads the index once, so an airport without a file costs no failed fetch and the app never relies on how a missing static file answers (the remote server returns 404 for a missing `.json`; the Tauri asset protocol's answer is untested).

**Encoding:** compact, sort-keyed UTF-8 JSON with a trailing LF newline (`encode_json` plus a newline). Biome checks `src/**`, so `biome.json` excludes `src/renderer/public/building-types` (generated data; Biome's formatting would about double it).

**Where:** `src/renderer/public/building-types/`, Vite's public folder, copied as-is into `dist/` and fetched at `./building-types/<ICAO>.json`, as `AircraftDimensionsService` fetches `./aircraft-dimensions.json`. That path works unchanged in the desktop app and in a remote browser (the host serves `dist/`), needs no Rust route and no `bundle.resources` entry (so no macOS config footgun), and the files stay plain data files with their licence texts beside them.

Rejected: one gzipped resource for all airports (the `aerodromes.json.gz` pattern) parses every airport to use one, needs a server route, and would pass the 500 KB large-file hook only gzipped; a bundled import like today's outline table puts megabytes into the JS bundle; Vite `import.meta.glob` chunks turn the data into hashed JS modules, which no longer read as the ODbL data file the ruling asks for.

**Size:** measured with the key-to-code form, which the hint index matches within a byte per entry: KSFO 29.9 KB, KJFK 36.0 KB at 1 km, gzip about 6.8 times smaller (KSFO's whole 2 km box, 184,031 to 27,192 bytes). These are dense metro airports. The total over every towered airport is unmeasured; at most about 19 MB if every airport were as dense as KJFK, and the installer compresses it. The script's report prints the real total; step TC3D-431 records it here.

## 4. Classes

The `hint` column is what the file stores. The class column is what `CLASS_RULES` gives it today, and after TC3D-218's tag-rule step, which adds rows for `tourism=hotel`/`motel`, `amenity=fire_station`, `building=fire_station` and the other new looks (map open decisions 1 to 6, ruled there, not here). A hint whose tags no rule reads classifies GENERIC and falls through to the shape fallback, so the data can land before those rules.

Only buildings that carry no typing tag get an entry: `building=yes` (or a grouping relation with no `building` value) and none of `aeroway`, `amenity`, `parking`, `tourism`, `man_made`, `shop`. This is the existing `_is_typed` test widened by the new keys, not a copy of the class rules; the app applies own-tags-first again at runtime.

### OSM (TC3D-431)

| Evidence | Where | Hint | Class today | After the tag rules | Proxy precision |
|---|---|---|---|---|---|
| Grouping relation's `outline` member tags (the outline table today) | anywhere | the outline's rule tags | as today | as the tags say | exact (mapper's own) |
| Node `amenity=fire_station` in the footprint | anywhere | `amenity=fire_station` | GENERIC | FIRE_STATION | no typed sample |
| Node `tourism=hotel` or `motel` in the footprint | anywhere | `tourism=hotel` | GENERIC | HOTEL | 4 of 4 |
| Node `aeroway=terminal` in the footprint | anywhere | `aeroway=terminal` | TERMINAL | TERMINAL | not sampled |
| Node `aeroway=hangar` in the footprint | anywhere | `aeroway=hangar` | HANGAR | HANGAR | not sampled |
| Node `man_made=storage_tank` or `silo` in the footprint | anywhere | `man_made=storage_tank` | GENERIC | TANK | not sampled |
| Node `amenity=parking` with `parking=multi-storey` in the footprint | anywhere | `parking=multi-storey` | GARAGE | GARAGE | not sampled |
| Node `shop=*` in the footprint | outside | `building=retail` | OFFICE | RETAIL if ruled | exact RETAIL among hits outside terminals: 13 of 40 (KSFO), 63 of 87 (KJFK); most misses commercial or industrial boxes |
| Site area `amenity=fire_station` around the footprint | anywhere | `amenity=fire_station` | GENERIC | FIRE_STATION | not sampled |
| Site area `tourism=hotel` or `motel` around the footprint | anywhere | `tourism=hotel` | GENERIC | HOTEL | not sampled |
| Site area `amenity=parking` with `parking=multi-storey` | anywhere | `parking=multi-storey` | GARAGE | GARAGE | not sampled |
| Own `name` matching `\b(cargo|freight)\b`, footprint at least 1,500 m² | inside | `building=warehouse` | HANGAR | WAREHOUSE if ruled | KSFO 1 and KJFK 2 hits before the size test, all cargo sheds by name |
| `landuse=residential`, footprint 50 to 400 m² | outside | `building=house` | HOUSE | HOUSE | 99% (3,189 of 3,216, KSFO), 93% (5,802 of 6,253, KJFK) |
| `landuse=industrial`, footprint at least 1,000 m² | outside | `building=industrial` | HANGAR | as ruled for industrial | 48% exact (KSFO), 88% (KJFK); the misses are `building=commercial` boxes |

A site area types the largest untyped building inside it, and any other untyped building at least half that size (a hotel's wings, not its gatehouse). Footprint areas are geodesic m² (equirectangular scale at the footprint's latitude, as `ring_area` does today).

Ignored, with the reason:

- `office=*` nodes: 8 of 23 (KSFO) and 0 of 13 (KJFK) sat in office buildings; most sit in industrial buildings and hangars.
- `landuse=retail` and `landuse=commercial`: mixed roofs, houses and garages in the typed sample (KJFK retail landuse under 1,000 m²: 51 of 135 houses).
- `landuse=residential` under 50 m² (KJFK: 2,711 of 2,722 are detached garages) and over 400 m² (apartments and civic buildings, which the owner keeps GENERIC).
- `amenity=school`, `townhall` and civic sites: the owner rules school, civic and government to GENERIC.
- `aeroway=aerodrome`: the app already tests the boundary at runtime for the shape fallback.
- `amenity=fuel`, `craft=*`, restaurants and other amenities: no class of their own.

### Overture places (TC3D-429)

Keyed on `basic_category` (the `categories` property is gone from current releases).

| `basic_category` | Where | Extra condition | Hint | After the tag rules |
|---|---|---|---|---|
| `hotel`, `motel` | outside | | `tourism=hotel` | HOTEL |
| `fire_station` | anywhere | | `amenity=fire_station` | FIRE_STATION |
| `parking` | outside | footprint at least 1,000 m² | `parking=multi-storey` | GARAGE |
| any category, place name matching `\bcargo\b` | inside | footprint at least 1,500 m² | `building=warehouse` | HANGAR today, WAREHOUSE if ruled |

Ignored, with measured proxy precision (KSFO, KJFK): `corporate_or_business_office` to OFFICE 62%, 0%; store categories to RETAIL 46%, 64% outside; `b2b_transportation_and_storage_service`, `storage_facility`, `wholesaler`, `manufacturer` to WAREHOUSE 38%, 40%; `lodging` (lowers the hotel rule at KJFK from 81% to 75%); `airport`, `air_transport_facility_or_service`, restaurants and every other category.

### FAA Digital Obstacle File (TC3D-430)

The `TYPE` column of the current DOF CSV holds 51 values; these matter:

| `TYPE` | Hint | After the tag rules |
|---|---|---|
| `TANK` | `man_made=storage_tank` | TANK |
| `SILO` | `man_made=silo` | TANK (if the rule lists silo) |
| `HANGAR` | `aeroway=hangar` | HANGAR |
| `CTRL TWR` | TOWER, the new class (TC3D-432) | |

Ignored: `TOWER` (lattice and antenna towers; at KSFO 3 of 30 fell inside footprints, most likely rooftop masts), `BLDG` (says nothing about use), `BLDG-TWR`, `T-L TWR`, `STACK`, `ELEVATOR`, `COOL TWR`, `DOME`, `STADIUM`, and every pole, line, sign and fence type. Yield is small (KSFO: 9 tanks, 1 untyped in a footprint and 5 more within 30 m; KJFK: 2 tanks, 1 untyped), but it is the US fuel farms that OSM often maps as untyped buildings.

## 5. Joins and precedence

**Joins:**

- OSM nodes and Overture places: point in footprint (shapely `contains`), no nearest-footprint fallback. Places are geocoded to parcels and street fronts; a nearest match on a dense block picks the neighbour, and precision matters more than yield here.
- OSM site and landuse areas: the footprint's representative point inside the area.
- DOF obstacles: point in footprint; else the nearest footprint within 15 m when the row's horizontal accuracy code is 1 (±20 ft) or 2 (±50 ft) and no second footprint lies within 30 m. Rows with a coarser code (KSFO's tanks include `4D`, ±250 ft) join only by containment.
- Grouping relations: keyed by the relation id, footprint from the outline member; the outline's own tags are tier 1.

**Precedence in the build**, first tier with evidence wins per building:

1. Outline tags of a grouping relation.
2. OSM node in the footprint.
3. OSM site area around the footprint.
4. FAA DOF obstacle.
5. Overture trusted place in the footprint.
6. Cargo name (the building's own `name`, then an Overture place name) inside the fence.
7. OSM landuse prior outside the fence.

OSM ranks above the other sources because its evidence is mapped onto or around the same element the tileset draws; DOF ranks above Overture because its position is surveyed and its type is the object, not a business.

Within one tier, when the evidence names two classes, the hint priority decides: fire station, hotel, terminal, hangar, garage, tank, warehouse, retail, house, industrial (a fire station's shop or a hotel's gift shop does not win). Measured within-tier conflicts for OSM nodes: 7 buildings at KSFO, 17 at KJFK. Each conflict goes into the report.

**Runtime precedence:** own tags, then the lookup hint, then the shape fallback, then GENERIC. The hint is evidence about the building; the shape is a guess from size alone, and a fire station typed by the lookup must stop getting hangar walls from shape (TC3D-381).

Every hint rule that is weaker than shape (landuse, shop) runs only outside the fence, where the shape fallback does not apply, so the two never compete there. This reverses the order recorded for the dropped Overture hint (own, outline, shape, hint); open question 3.

## 6. Overture false types

The earlier measurement saw businesses registered at airport addresses give false types; the probe confirms it: inside the fence the places in untyped footprints are airline desks, cargo agents, caterers, a BART station and a bitcoin ATM. Filters, each with its measured effect:

| Filter | Proxy precision (KSFO + KJFK) | Untyped buildings typed (KSFO, KJFK) |
|---|---|---|
| Trusted categories (hotel, motel, fire station, parking), anywhere | 54 of 66, 82% | 14, 22 |
| Trusted categories, outside the fence | 49 of 53, 92% | 13, 22 |
| Trusted categories, inside the fence | 5 of 13, 38% | 1, 0 |
| Trusted plus `lodging`, outside | 59 of 67, 88% | 18, 31 |
| Trusted plus `lodging`, outside, confidence at least 0.7 | 55 of 61, 90% | not counted |
| Name match against the building's own `name` | not measurable | at most 3 (KSFO) and 39 (KJFK) untyped buildings inside carry a name at all |

Decision: trusted categories outside the fence, plus `fire_station` inside (ARFF stations sit inside, which is where TC3D-381 hurts; no inside fire-station place landed in a typed footprint to measure, and every inside miss was a hotel or parking place in a terminal), plus the cargo-name rule inside for footprints of 1,500 m² or more. No confidence threshold: it moved precision by two points and cost yield. No building-name match: inside the fence the buildings have no names to match.

Residual risk, accepted: a hotel or parking place outside the fence in a mixed building (KSFO's misses were "One Bay Plaza", an office tower, and "City of Millbrae Parking Lot", an office). The cargo rule re-skins sheds the shape fallback would already draw as hangars, so its worst case is a warehouse look on a cargo hangar.

## 7. App side

**Load path:** a new `services/BuildingTypeService.ts` with the `AerodromeService` shape: `load(icao)` fetches `./building-types/index.json` once (a failed load logs and rethrows, the next call retries; only a success is kept), then the airport's file when the index lists it, and resolves to a `BuildingTypeLookup` (a `Map` from key to a frozen hint record) or `null` for an airport with no file. Types in `types/buildingTypes.ts`.

**Timing:** the airport effect in `CesiumViewer.tsx` (the one that calls `setShapeFallbackArea`) starts `buildingTypeService.load(icao)` and, when it settles (success, absence or failure, and the effect not cancelled by a newer airport), sets both the shape area and the lookup (`setBuildingTypeLookup`) and calls `makeStyleDirty` once. Today that effect restyles once per airport change; it still does, a few milliseconds later.

A file of tens of kilobytes from the local asset server arrives before most tiles of a new airport do; tiles styled before it are restyled by that one `makeStyleDirty`. The lookup needs no tile stats, so the drain's `restyleWhen` predicate is unchanged and TC3D-368's restyle cost does not grow. Insets follow the shape area's rule: every viewer sets the same lookup, only the main viewer clears it.

**Reader:** `classifyFeature` becomes own tags, then, when they give GENERIC and a lookup is set, `lookup.get(elementKey(feature))` run through `classify` with the hint record as the tag source (the existing `classify((key) => outline[key])` call, fed from the lookup).

`elementKey` reads the unprefixed `elementType` and `elementId` and returns `''` when either is missing. `OUTLINE_TAGS`, the `buildingOutlines.json` import and the `type === 'building'` guard go. `classifyWithFallback` is unchanged: shape runs only when `classifyFeature` still says GENERIC, so the order is own, lookup, shape, GENERIC.

**Cost:** one `Map.get` per GENERIC feature per style evaluation, plus a `classify` on a hit; no closure per feature (a module-level current-hint reader, as `readCurrentTag` does for own tags).

## 8. Licences

**ODbL (OSM-derived database):** the per-airport files are a Derivative Database of OSM, not a Produced Work, so they ship under ODbL 1.0:

- `src/renderer/public/building-types/LICENSE-ODbL-1.0.txt`: the full licence text from opendatacommons.org.
- `src/renderer/public/building-types/README.txt`: "This building-type database is made available under the Open Database License 1.0 (LICENSE-ODbL-1.0.txt). It is derived from OpenStreetMap, © OpenStreetMap contributors (openstreetmap.org/copyright), with contributions from Overture Maps Foundation places data and the FAA Digital Obstacle File.

  Recreate it with scripts/shipping/data-generation/build-building-types.py from the TowerCab 3D source." This is the ODbL 4.6 offer of the recipe, as `CREDITS.md` does for the outline table today.
- Each file's `_meta.licence` says `ODbL 1.0`.

**Overture places:** the lookup stores computed hints, not places. The licence texts still ship, since Overture asks every user to keep the per-provider lines, and Foursquare's Apache 2.0 asks for its licence and NOTICE with redistributions: `LICENSE-CDLA-Permissive-2.0.txt`, `LICENSE-Apache-2.0.txt` and `NOTICE-Foursquare.txt` (Overture's linked NOTICE) in the same folder.

Whether CDLA-Permissive 2.0 treats the hints as Results free of conditions is read against the licence text in step TC3D-429; shipping the texts is right either way. The build records which datasets (`sources[].dataset`) contributed a shipped entry; KSFO's places came from Meta, BrightQuery, Microsoft, Foursquare, AllThePlaces, Uberall, DAC, PinMeTo, Birdeye and OpenTravel, under CDLA-Permissive-2.0, Apache-2.0 and CC0-1.0.

**FAA DOF:** a US federal government work (17 U.S.C. 105), no licence duty; a courtesy line names it.

**About screen text.** The app has no About screen (Settings has seven tabs; the Cesium credit container is hidden). The new Settings tab "About" shows, under the heading "Data credits":

- "Map data © OpenStreetMap contributors, available under the Open Database License (ODbL)." Linked to https://www.openstreetmap.org/copyright. This line also credits the OSM Buildings the view draws.
- "Building types near airports are derived from OpenStreetMap and are available under the ODbL."
- "Building types also use Overture Maps Foundation places data (overturemaps.org):" followed by `index.json`'s provider lines, each worded as Overture's attribution page gives it, for example "Data from Meta. Available under CDLA Permissive 2.0.", "Data from Foursquare. Copyright 2024 Foursquare Labs, Inc. All rights reserved.

  Available under Apache 2.0. Foursquare data was transformed to the Overture schema." and "Data from AllThePlaces. Available under CC0 1.0." The script keeps the wording per dataset in one table, updated when the release changes; Foursquare's "Changed: <date>" suffix comes from the attribution page of the release used.
- "Obstacle data: FAA Digital Obstacle File, Federal Aviation Administration (aeronav.faa.gov)."

**CREDITS.md:** the `buildingOutlines.json` and `aerodromes.json.gz` section splits into `aerodromes.json.gz` (unchanged facts) and `building-types/` (sources, licences, recreate command), plus an Overture and an FAA paragraph.

## 9. Tests

**Build script:** `scripts/shipping/data-generation/test_build_building_types.py`, `unittest` over hand-built OSM XML (the `OsmXml` and `square` helpers move from `test_extract_airport_buildings.py` into `osm_fixtures.py` beside them), places as small GeoJSON or Parquet written by the test, and DOF as a CSV string. Each case drives the function that owns the rule, no planet and no network:

- A fire-station node inside an untyped footprint gives that way `amenity=fire_station`; the same node 1 m outside gives nothing.
- A building with `building=hangar` (or `amenity=*`) and a hotel node inside gets no entry.
- A way and a relation with the same number get separate keys `w7` and `r7`.
- A grouping relation with a typed outline gets the outline's tags under `r<id>` (the outline-table cases carried over).
- A fire-station site with a large and a small untyped building types only the large one; a second building at least half its size is typed too.
- Residential prior: 49 m² and 401 m² get nothing, 50 to 400 m² get `building=house`; inside the fence nothing.
- A shop node inside the fence gives nothing; outside it gives `building=retail`.
- Within a tier, a fire-station and a shop node in one footprint give the fire station, and the conflict is counted.
- Tier order: a site-area hotel and a landuse prior on one building give the hotel.
- A building outside the coverage polygon gets nothing; an airport without a boundary uses the 3 km circle and runs no inside rule.
- Output: sort-keyed, LF, trailing newline, `index.json` lists exactly the written ICAOs, a stale airport file is deleted.
- Overture (TC3D-429): a `hotel` place inside the fence gives nothing, outside it gives `tourism=hotel`; a `fire_station` place inside gives `amenity=fire_station`; a place 1 m outside every footprint gives nothing; a `parking` place in a 900 m² footprint gives nothing; a cargo-named place in a 1,600 m² footprint inside gives `building=warehouse`; `attribution` lists only datasets that produced an entry; `--overture-release latest` is refused.
- DOF (TC3D-430): `TANK` inside a footprint gives `man_made=storage_tank`; `TANK` 10 m away with accuracy `1A` joins, with `4D` does not; two footprints within 30 m give nothing; `TOWER` and `BLDG` give nothing.

**App reader:** `services/BuildingTypeService.test.ts` (index loaded once; an ICAO not in the index resolves `null` with no fetch; a failed load rejects and the next call retries; a malformed file rejects with the ICAO in the message) and new cases in `utils/buildingStyle.test.ts`:

- An untyped feature whose key has a hint takes the hint's class.
- Own tags win over a hint.
- A hint beats the shape fallback inside the area (a 2,000 m² low building with a fire-station hint is not HANGAR once the tag rule exists; until then a hint whose tags no rule reads falls through to shape).
- A way and a relation with one number read different entries.
- A building part reads its parent's (unprefixed) key.
- No lookup set gives today's behaviour; the outline-table cases move to the lookup form.

The CesiumViewer effect's ordering (one restyle after the load settles, none after a superseded airport) is pinned where that effect's other tests live, or by a headless check in step TC3D-431 (c) if it has none.

## 10. Steps

Each step lands on feat/osm-facades (or a child branch merged back before TC3D-226). The TC3D-218 tag-rule step should land first or alongside, or the fire-station, hotel and tank hints stay GENERIC.

### TC3D-431: pipeline, OSM context and the app reader

(a) Probe: headless at KSFO, record the ion tileset's `elementType` values for a way building, a multipolygon relation and a part of relation 15730419; write them into section 3.

(b) Script and data: `scripts/shipping/data-generation/build-building-types.py` (stages 1 to 3 and 6), `osm_fixtures.py`, `test_build_building_types.py`; `extract-airport-buildings.py` renamed `extract-aerodromes.py` without its outline code, its test file trimmed to match; generated `src/renderer/public/building-types/*.json`; `LICENSE-ODbL-1.0.txt`, `README.txt`; `biome.json` exclusion.

Proving: `pwsh -NoProfile -File tools/gate.ps1 run --log .tmp/bt-py.log --timeout 900 --slot light -- uv run --no-project --python 3.12 --with osmium --with shapely python -m unittest discover -s scripts/shipping/data-generation -p "test_*.py" -v`.

Then the data run: `pwsh -NoProfile -File tools/gate.ps1 run --log .tmp/bt-build.log --timeout 7200 --slot heavy -- uv run --no-project --python 3.12 --with osmium --with shapely python scripts/shipping/data-generation/build-building-types.py --planet <pbf> --osmium <exe>`, whose report gives the per-airport and total sizes recorded in section 3.

(c) App: `services/BuildingTypeService.ts` and its test, `types/buildingTypes.ts`, `utils/buildingStyle.ts` (`setBuildingTypeLookup`, `elementKey`, `classifyFeature`; `OUTLINE_TAGS` removed), `utils/buildingStyle.test.ts`, the airport effect in `components/CesiumViewer/CesiumViewer.tsx`; `src/renderer/data/buildingOutlines.json` deleted.

Proving: `pwsh -NoProfile -File tools/gate.ps1 run --log .tmp/bt-ts.log --timeout 900 --slot heavy -- pnpm vitest run src/renderer/utils/buildingStyle.test.ts src/renderer/services/BuildingTypeService.test.ts`, `pnpm run typecheck` and `pnpm biome check src/` through the gate, then headless at KSFO: relation 15730419's parts still TERMINAL, a house-sized `building=yes` west of the field in Millbrae decodes HOUSE.

(d) Credits: `components/UI/SettingsAboutTab.tsx` and its tab in `SettingsModal.tsx` (after open question 4), `CREDITS.md`; docs: the "Outline fallback" and class-order paragraphs of `docs/architecture.md`'s OSM Buildings Facades section, and its Task Index row for building typing.

### TC3D-429: Overture places

Script stage 4 (download per bounding box into the work folder, cached by release; the join; the cargo rule's place-name half; attribution collection into `index.json`), its tests, regenerated data, `LICENSE-CDLA-Permissive-2.0.txt`, `LICENSE-Apache-2.0.txt`, `NOTICE-Foursquare.txt`, the Overture line in the About tab and `CREDITS.md`.

Proving: the unittest command above, then the data run with `--overture-release <id>` and `--with overturemaps`, whose report counts Overture entries per airport (KSFO expected around 13 outside plus any fire station inside).

### TC3D-430: FAA Digital Obstacle File

Script stage 5 (read the zip's CSV, filter by coverage polygon, the join with the accuracy rule), its tests, regenerated data, the FAA line in the About tab and `CREDITS.md`. Proving: the unittest command above, then the data run with `--dof <zip>`, whose report counts DOF entries (KSFO expected 1 to 6 tanks).

## 11. Owner answers

- OSM data: the build downloads the OSM planet to the H: drive and uses osmium-tool, installed for it (owner).
- Control towers get a new tower facade class with a look of its own, shaft and cab glazing, shown in a mock first: TC3D-432. The DOF `CTRL TWR` rows and OSM's `aeroway=control_tower` / `man_made=tower` with `tower:type=airport_control` map to it (owner).
- Precedence: own tags, then the lookup, then the shape guess, then generic (owner).
- Credits: the About screen exists on main (TC3D-345, "Show the map data credits on the About screen"), landed after feat/osm-facades branched; the lookup's credit lines join it once the branch has main's changes (orchestrator).

## Pre-existing issues seen

- `hooks/useCesiumViewer.ts` hides Cesium's credit container (`creditContainer: document.createElement('div')`, also in `ModelPreviewModal.tsx`), so the app shows no on-screen credit for Cesium ion, Bing, Google or the OSM Buildings tileset, which their terms and ODbL's Produced Work notice expect. On main, TC3D-345 lists the credits on the About tab (`SettingsAboutTab.tsx`); whether providers' terms also require them on the map itself is TC3D-433, and the lookup's credits follow what it settles.

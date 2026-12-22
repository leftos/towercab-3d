# Building-type lookup

Design for TC3D-431 (pipeline and OSM context), TC3D-429 (Overture Maps places) and TC3D-430 (FAA Digital Obstacle File), the parts of TC3D-218 that type OSM buildings whose own tags say only `building=yes`. The lookup blocks the feat/osm-facades merge (TC3D-226).

Sources: `docs/research/2026-12-01-building-type-sources.md` (licences, vocabularies) and `docs/research/building-type-datasets.md` (the earlier KSFO/KOAK checks).

Code read on feat/osm-facades: `src/renderer/utils/buildingStyle.ts` (`classify`, `classifyFeature`, `OUTLINE_TAGS`, `classifyByShape`, `classifyWithFallback`), `scripts/shipping/data-generation/extract-airport-buildings.py` (which writes `src/renderer/data/buildingOutlines.json` and `src-tauri/resources/aerodromes.json.gz`), `services/AerodromeService.ts`, the airport effect in `CesiumViewer.tsx`, and `CREDITS.md`.

## Decisions at a glance

- One Python script, `scripts/shipping/data-generation/build-building-types.py`, run by hand through the gate, writes one JSON file per towered airport into `src/renderer/public/building-types/`; the outputs are committed.
- Coverage: every towered airport (a file in `src-tauri/resources/tower-positions/`), over its OSM aerodrome boundary plus 1 km, or a 3 km circle around the tower position when OSM has no boundary.
- Each entry maps an OSM element key (`w<id>` or `r<id>`, or `pw<id>` or `pr<id>` for a building part) to a set of **hint tags**, OSM-style tags such as `amenity=fire_station`. The app runs the hint through the same `CLASS_RULES` as a building's own tags, so the Python side never restates the class rules and a `FacadeClass` renumbering or a rule change never stales the data.
- The lookup replaces the outline table: the grouping-relation outline tags become hints in the same files, and `buildingOutlines.json` is deleted.
- Runtime order: own tags, then the lookup hint, then the shape fallback (inside the fence) or the house size rule (outside it), then GENERIC.
- The lookup carries evidence hints only; houses come from a runtime size rule, not from landuse priors in the lookup (section 5).
- Hosting: the files are bundled; their total size, measured in the planet run, decides whether streaming from a CDN is worth it (section 3).
- Overture places count only point-in-footprint, from confident places in uncrowded footprints: hotel, motel and parking outside the aerodrome, fire station anywhere; inside, a cargo or freight name types sheds of 1,500 m² or more as warehouses (section 4).
- The data credits go on the existing About screen (section 11).

## Measurements behind the decisions

The local planet cache named in the existing script (`X:\dev-data\race-anywhere-cache`) is no longer on this machine; the build downloads a new planet (section 11), so the OSM probe used the Overpass API over the same tags the pipeline will read. Areas: KSFO and KJFK, each aerodrome boundary from `aerodromes.json.gz` plus a 2 km bounding box. Overture: the current release through `overturemaps download --type=place`. FAA: the daily DOF CSV.

Ground truth for precision is a proxy: for each rule, the share of hits that land on buildings OSM already types by their own tags, where the rule's class matches that typing. It measures how often the evidence agrees with mappers, not the untyped buildings themselves.

| Measure | KSFO | KJFK |
|---|---|---|
| Buildings in the 2 km box | 18,703 | 74,822 |
| Untyped buildings inside the aerodrome | 91 | 143 |
| ...of those with a `name` | 3 | 39 |
| Entries at 1 km margin (evidence hints, no landuse prior) | 287 (4.3 KB) | 179 (2.7 KB) |
| Entries at 2 km margin | 8,423 | 8,817 |
| OSM context entries inside the aerodrome | 0 | 3 |
| Overture places in the box / in any footprint | 7,824 / 4,580 | 8,104 / 5,211 |
| Overture places in untyped footprints inside the aerodrome | 38 | 43 |

Findings that drive the design:

- Inside the fence, OSM POIs and site areas type almost nothing (0 at KSFO, 3 at KJFK): airside buildings rarely carry a POI. The shape fallback stays the main typing there, and the lookup's job inside the fence is the few strong signals (outline tags, fire stations, tanks, cargo sheds).
- Outside the fence, a residential landuse prior would be most of the file (85% of KSFO's 1 km entries) and only reproduces what a runtime size rule gives (section 5), so the lookup keeps no landuse priors. At KSFO, KOAK and KSJC the lookup's HOUSE gains were 90-95% of its changes and the size rule reproduced all of them; the industrial prior drew hangar walls on offices and churches.
- Inside the fence, Overture places are mostly airline and cargo businesses at the airport address; trusted-category hits there were 43% (KSFO) and 33% (KJFK) right, every miss a hotel or parking place inside a terminal.

## 1. Data flow

**Script:** `scripts/shipping/data-generation/build-building-types.py`, Python 3.12 under `uv run --no-project --python 3.12 --with osmium --with shapely`, the same toolchain as `extract-airport-buildings.py` (pyosmium already, shapely added for polygon joins). Python because the existing data scripts and their `unittest` fixtures are Python, and pyosmium assembles multipolygon areas for us. The places download runs the pinned `overturemaps` CLI through `uvx` (`OVERTUREMAPS_VERSION` in `overture_places.py`), so it is not a dependency of the script.

**Inputs, each pinned by an argument and recorded in the output's `_meta`:**

- `--planet`: an OSM planet `.osm.pbf`; `--osmium`: the osmium-tool executable.
- `src-tauri/resources/aerodromes.json.gz` (boundaries, from the existing script) and `src-tauri/resources/tower-positions/*.json` (the airport set and the tower position for airports without a boundary).
- `--overture-release` (TC3D-429): a dated Overture release id, passed to the download as `--release`. It is required and "latest" is refused, so a run is reproducible. Overture keeps only about its last two monthly releases, so a rerun of an older one works only from the cached work folder.
- `--dof` (TC3D-430): a DOF CSV zip (`DAILY_DOF_CSV.ZIP` or a cycle's `DOF_<yymmdd>.zip`), its cycle read from the file's `JDATE` column maximum.

**Stages:**

1. Coverage polygon per airport (section 2).
2. `osmium tags-filter` on the planet for `nwr/building nwr/building:part r/type=building nwr/amenity nwr/tourism nwr/shop nwr/aeroway nwr/man_made nwr/parking` (reused when newer than the planet, as `run_filter` does today),

   Then a two-stage `osmium extract --config`, strategy `smart` so multipolygons crossing a box stay whole: first one extract per 10-degree region (`--region-batch` regions per pass) from the filtered planet, then one extract per airport bounding box (`--batch` airports per pass) from the region files. One pass over the filtered planet (about 42 GB) takes about 9 minutes, so the planet is read once per region batch; one pass of 100 airport extracts straight from the planet runs out of memory.
3. Per airport, pyosmium reads the extract with areas: building footprints (ways and multipolygon relations with `building`, and `type=building` grouping relations through their `outline` member), POI nodes and site areas. Shapely `STRtree` joins them (section 5).
4. TC3D-429: places for each airport's bounding box (`overture_places.py`), downloaded as GeoJSON to `<work>/overture/<release>/<ICAO>.geojson`, reused while `bboxes.json` beside them records the same box, and joined.
5. TC3D-430: DOF rows inside the coverage polygon, joined.
6. Write `src/renderer/public/building-types/<ICAO>.json` and `index.json` (section 3), delete files of airports no longer covered, and print a report: per airport entries per rule, conflicts, and the attribution providers used.

**Cadence:** manual, through the gate (`--slot heavy`, the planet pass is long), once before the feat/osm-facades merge and then when a release wants fresher data, like the aerodrome boundaries and the outline table today. Not on every release: the planet is about 95 GB, and a release build must not depend on a network download.

**The existing script:** `extract-airport-buildings.py` keeps only the aerodrome boundaries and is renamed `extract-aerodromes.py`; its outline-relation code (`_BuildingFile`, `read_outline_relations`) moves into the new script, and `src/renderer/data/buildingOutlines.json` is deleted. One table, one reader.

## 2. Coverage

Every towered airport, the set the outline table and the aerodrome boundaries already use: those are the airports a tower controller selects, and the shape fallback only works where a boundary exists.

- With an OSM boundary: the boundary buffered by **1 km**. The facade grammar fades with the cell's on-screen size (`FACADE_FADE_START` 0.25 to `FACADE_FADE_END` 0.6 cells per pixel): at a 60 degree field of view on a 1080-pixel-high view a 3 m bay is about 3 pixels at 1 km (0.32 cells per pixel, already fading) and about 1.5 pixels at 2 km (past the fade end).

  A wider margin buys little visible change for several times the entries (KSFO 8,423 at 2 km against a few hundred at 1 km). The margin is a script constant (`COVERAGE_MARGIN_M`).
- Without a boundary (37 of the towered airports today): a 3 km circle around the tower position. Rules that depend on the fence (section 4) treat these airports as having no inside: the cargo rule does not run, and the outside-only rules do.
- "Inside the aerodrome" for a building means its representative point (shapely `representative_point`) lies in the boundary, matching `AerodromeService.contains`'s even-odd test.

## 3. Format

**Key:** the OSM element as `w<id>` or `r<id>`, the form Overture uses in `sources[].record_id`. Ways and relations share one number space, so the type letter is part of the key; this replaces the outline table's "only a feature tagged `type=building` is looked up" guard.

The app builds the key from the feature's unprefixed `elementType` and `elementId` (a part's unprefixed id is its parent building's, so all parts of a building share its hint, unless a part has an entry under its part key).

The ion tileset's unprefixed `elementType` is the string `"way"` for a way building and `"relation"` for a multipolygon relation building and for the parts of a relation building (each part also carries `part#elementType` `"way"` and its own `part#elementId`); `elementId` is a number. The key is `w<id>` from `"way"` and `r<id>` from `"relation"`.

**Part key:** a building part with an entry of its own has `pw<id>` or `pr<id>`, from its `part#elementType` and `part#elementId`, so a part and a building of one number stay apart. Only a control tower's shaft gets one (section 4).

**Value:** an index into the file's `hints` table of tag sets. Tag sets repeat (every shop hint is the same set), so the table keeps entries to a key and a small number.

```json
{
  "_meta": {"licence": "ODbL 1.0", "osm": "planet-261123", "overture": "<release>", "dof": "<cycle>", "generator": "scripts/shipping/data-generation/build-building-types.py"},
  "hints": [{"aeroway": "terminal", "building": "transportation"}, {"building": "retail"}, {"amenity": "fire_station"}],
  "elements": {"r15730419": 0, "w24294330": 2, "w1000001": 1}
}
```

`index.json` is `{"_meta": {...}, "airports": [...], "attribution": [...]}`.

It holds the same `_meta`, the sorted upper-case ICAOs that have a file, and `attribution`, the Overture header and provider lines and the FAA line, each only when that source produced at least one shipped entry (section 8). The app reads the index once, so an airport without a file costs no failed fetch and the app never relies on how a missing static file answers (the remote server returns 404 for a missing `.json`; the Tauri asset protocol's answer is untested).

**Encoding:** compact, sort-keyed UTF-8 JSON with a trailing LF newline (`encode_json` plus a newline). Biome checks `src/**`, so `biome.json` excludes `src/renderer/public/building-types` (generated data; Biome's formatting would about double it).

**Where:** `src/renderer/public/building-types/`, Vite's public folder, copied as-is into `dist/` and fetched at `./building-types/<ICAO>.json`, as `AircraftDimensionsService` fetches `./aircraft-dimensions.json`. That path works unchanged in the desktop app and in a remote browser (the host serves `dist/`), needs no Rust route and no `bundle.resources` entry (so no macOS config footgun), and the files stay plain data files with their licence texts beside them.

Rejected: one gzipped resource for all airports (the `aerodromes.json.gz` pattern) parses every airport to use one, needs a server route, and would pass the 500 KB large-file hook only gzipped; a bundled import like today's outline table puts megabytes into the JS bundle; Vite `import.meta.glob` chunks turn the data into hashed JS modules, which no longer read as the ODbL data file the ruling asks for.

**Size and hosting:** the generated files total about 148 KB in 401 files for the 536 towered airports (planet-261123, Overture 2026-12-16.0, DOF 2026349): most airports have few or no entries, since the lookup carries evidence hints only. The files stay bundled in the public folder at that size. Streaming them from a CDN instead would be a base-URL change plus a cache in the reader; the script's report prints the total so a larger lookup (Overture, DOF) can be checked against that choice.

## 4. Classes

The `hint` column is what the file stores; the lookup stores no landuse priors. The class column is what `CLASS_RULES` gives it today, and after TC3D-218's tag-rule step, which adds rows for `tourism=hotel`/`motel`, `amenity=fire_station`, `building=fire_station` and the other new looks (map open decisions 1 to 6, ruled there, not here). A hint whose tags no rule reads classifies GENERIC and falls through to the shape fallback, so the data can land before those rules.

Apart from a control tower's shaft parts (below), only buildings that carry no typing tag get an entry: `building=yes` (or a grouping relation with no `building` value) and none of `aeroway`, `amenity`, `parking`, `tourism`, `man_made`, `shop`. This is the existing `_is_typed` test widened by the new keys, not a copy of the class rules; the app applies own-tags-first again at runtime.

### OSM (TC3D-431)

| Evidence | Where | Hint | Class today | After the tag rules | Proxy precision |
|---|---|---|---|---|---|
| Grouping relation's `outline` member tags (the outline table today) | anywhere | the outline's rule tags, `service` and `tower:type` among them | as today | as the tags say | exact (mapper's own) |
| Untyped part under a control tower's raised cab part: contains the cab's representative point, starts below its `min_height`, tops out within 1 m of it; the smallest such part | representative point in coverage | `building=tower_shaft`, under the part key | GENERIC | TOWER_SHAFT | not sampled |
| Untyped part below the highest top of a control tower mapped as a `type=building` relation with no part tagged as a tower; the parts at the highest top hold the cab and get no entry | a part way node in coverage | `building=tower_shaft`, under the part key | GENERIC | TOWER_SHAFT | not sampled |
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

A site area finds its largest building counting typed buildings too; only untyped buildings at least half that size are typed from the site (a hotel's wings, not its gatehouse; a tagged fire station's shed stays generic). Footprint areas are geodesic m² (equirectangular scale at the footprint's latitude, as `ring_area` does today).

Ignored, with the reason:

- `office=*` nodes: 8 of 23 (KSFO) and 0 of 13 (KJFK) sat in office buildings; most sit in industrial buildings and hangars.
- Every `landuse=*` prior. Houses come from the runtime size rule (section 5); `landuse=industrial` drew hangar walls on offices and churches; `landuse=retail` and `landuse=commercial` held mixed roofs, houses and garages.
- `amenity=school`, `townhall` and civic sites: the owner rules school, civic and government to GENERIC.
- `aeroway=aerodrome`: the app already tests the boundary at runtime for the shape fallback.
- `amenity=fuel`, `craft=*`, restaurants and other amenities: no class of their own.

### Overture places (TC3D-429)

Keyed on `basic_category` (the `categories` property is gone from current releases). Permanently closed places are skipped. A place types an untyped footprint only by containment (section 5).

| `basic_category` | Where | Extra condition | Hint | After the tag rules |
|---|---|---|---|---|
| `hotel`, `motel` | outside | footprint at least 100 m² | `tourism=hotel` | HOTEL |
| `fire_station` | anywhere | | `amenity=fire_station` | FIRE_STATION |
| `parking` | outside | footprint at least 1,000 m² | `parking=multi-storey` | GARAGE |
| any category, place name matching `\b(cargo\|freight)\b` | inside | footprint at least 1,500 m² | `building=warehouse` | HANGAR today, WAREHOUSE if ruled |

Two limits apply to every row, the constants `PLACE_MIN_CONFIDENCE` and `PLACE_MAX_OTHERS`:

- A place supports a class only at confidence 0.7 or more.
- A class gets nothing from places when four or more other places are in the footprint: a tenant's place says nothing about a shared building (offices came out as hotels, a passenger terminal as a warehouse). For the cargo row the others are the places without a cargo or freight name.

Ignored, with measured proxy precision (KSFO, KJFK): `corporate_or_business_office` to OFFICE 62%, 0%; store categories to RETAIL 46%, 64% outside; `b2b_transportation_and_storage_service`, `storage_facility`, `wholesaler`, `manufacturer` to WAREHOUSE 38%, 40%; `lodging`, which gives nothing (it lowers the hotel rule at KJFK from 81% to 75%); `airport`, `air_transport_facility_or_service`, restaurants and every other category.

### FAA Digital Obstacle File (TC3D-430)

The `TYPE` column of the current DOF CSV holds 51 values; these matter:

| `TYPE` | Hint | After the tag rules |
|---|---|---|
| `TANK` | `man_made=storage_tank` | TANK |
| `SILO` | `man_made=storage_tank` | TANK |
| `HANGAR` | `aeroway=hangar` | HANGAR |
| `CTRL TWR` | `building=control_tower` | TOWER |

Ignored: `TOWER` (lattice and antenna towers; at KSFO 3 of 30 fell inside footprints, most likely rooftop masts), `BLDG` (says nothing about use), `BLDG-TWR`, `T-L TWR`, `STACK`, `ELEVATOR`, `COOL TWR`, `DOME`, `STADIUM`, and every pole, line, sign and fence type. Yield is small (KSFO: 9 tanks, 1 untyped in a footprint and 5 more within 30 m; KJFK: 2 tanks, 1 untyped), but it is the US fuel farms that OSM often maps as untyped buildings.

## 5. Joins and precedence

**Joins:**

- OSM nodes and Overture places: point in footprint (shapely `contains`), no nearest-footprint fallback. Places are geocoded to parcels and street fronts; a nearest match on a dense block picks the neighbour, and precision matters more than yield here.
- OSM site areas: the footprint's representative point inside the area.
- DOF obstacles: point in footprint; else the nearest footprint within 15 m when the row's horizontal accuracy code is 1 (±20 ft) or 2 (±50 ft) and no second footprint lies within 30 m. Rows with a coarser code (KSFO's tanks include `4D`, ±250 ft) join only by containment. The smallest footprint containing the point is the one named, and typed footprints count for both rules.
- DOF `TANK` and `SILO` give nothing to a footprint over 3,000 m² (a 60 m tank covers 2,827 m²): those are halls with a tank on or beside them.
- DOF `CTRL TWR` types only a footprint of at most 600 m² whose top (height, else `building:levels` at 3 m each) is unknown or at least 10 m. It gives nothing to a footprint holding another building or part that is itself tagged a control tower or starts at 10 m or higher, since that footprint is the shaft or base.
- DOF `CTRL TWR` also types a `building=yes` footprint whose only typing tag is `man_made=tower`. A grouping relation it types gets its lower untyped parts typed as shaft, like one tagged in OSM.
- Grouping relations: keyed by the relation id, footprint from the outline member; the outline's own tags are tier 1.

**Tower shafts** stand beside the tiers: they are found from the parts themselves and stored under part keys no building has. The build script finds them because the app cannot see a part's siblings.

**Precedence in the build**, first tier with evidence wins per building:

1. Outline tags of a grouping relation.
2. OSM node in the footprint.
3. OSM site area around the footprint.
4. FAA DOF obstacle.
5. Overture trusted place in the footprint.
6. Cargo name (the building's own `name`, then an Overture place name) inside the fence.

OSM ranks above the other sources because its evidence is mapped onto or around the same element the tileset draws; DOF ranks above Overture because its position is surveyed and its type is the object, not a business.

Within one tier, when the evidence names two classes, the hint priority decides: fire station, control tower, hotel, terminal, hangar, garage, tank, warehouse, retail (a fire station's shop or a hotel's gift shop does not win). Measured within-tier conflicts for OSM nodes: 7 buildings at KSFO, 17 at KJFK. Each conflict goes into the report.

**Runtime precedence:** own tags, then the lookup hint, then the shape fallback inside the fence or the house rule outside it, then GENERIC. The hint is evidence about the building; the shape is a guess from size alone, and a fire station typed by the lookup must stop getting hangar walls from shape (TC3D-381).

The shop hint, the one hint weaker than shape, runs only outside the fence, where the shape fallback does not apply, so the two never compete there. This reverses the order recorded for the dropped Overture hint (own, outline, shape, hint); open question 3.

**House rule (runtime, not in the lookup):** an untyped `building=yes` feature that is not a building part, with a 50 to 400 m² footprint and at most 2 storeys, draws HOUSE.

Storeys are the ones `storeysAndWall` reads (tagged levels, or `round(height / 3 m)`); a building with neither counts as low only when `cesium#estimatedHeight` is at most 8 m. The rule runs where the shape fallback runs (an airport selected, tile stats present), after own tags and the lookup, and only outside the fence; inside it the hangar and garage shape rules stay as they are.

- **Fence:** the rule fires only where a building is known to be outside: boundary data loaded, the selected airport has a boundary, and the building lies inside no known aerodrome boundary (every loaded fence, with a bounding-box check per boundary first). At an airport without a boundary the rule stays off, as the shape rules do. A feature without a position is never a house.
- **Known businesses:** a building whose own tags carry a `name` or a business key (`shop`, `office`, `amenity`, `craft`, `tourism`, `leisure`, `healthcare`, `club`, `brand`, `operator`) is never typed HOUSE by the size rule; it keeps the generic look unless a class rule or a lookup hint types it.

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

Decision: trusted categories outside the fence, plus `fire_station` inside (ARFF stations sit inside, which is where TC3D-381 hurts; no inside fire-station place landed in a typed footprint to measure, and every inside miss was a hotel or parking place in a terminal), plus the cargo-name rule inside for footprints of 1,500 m² or more. No building-name match: inside the fence the buildings have no names to match.

The table measures confidence on its own, where a 0.7 threshold moved precision by two points and cost yield. The build still requires it, together with the crowd limit and the minimum footprint areas of section 4, because containment alone let a tenant's place type a shared building.

Residual risk, accepted: a hotel or parking place outside the fence in a mixed building with fewer other places than the crowd limit (KSFO's misses were "One Bay Plaza", an office tower, and "City of Millbrae Parking Lot", an office). The cargo rule re-skins sheds the shape fallback would already draw as hangars, so its worst case is a warehouse look on a cargo hangar.

## 7. App side

**Load path:** a new `services/BuildingTypeService.ts` with the `AerodromeService` shape: `load(icao)` fetches `./building-types/index.json` once (a failed load logs and rethrows, the next call retries; only a success is kept), then the airport's file when the index lists it, and resolves to a `BuildingTypeLookup` (a `Map` from key to a frozen hint record) or `null` for an airport with no file. Types in `types/buildingTypes.ts`.

**Timing:** the airport effect in `CesiumViewer.tsx` (the one that calls `setShapeFallbackArea`) starts `buildingTypeService.load(icao)` and, when it settles (success, absence or failure, and the effect not cancelled by a newer airport), sets both the shape area and the lookup (`setBuildingTypeLookup`) and calls `makeStyleDirty` once. Today that effect restyles once per airport change; it still does, a few milliseconds later.

A file of a few kilobytes from the local asset server arrives before most tiles of a new airport do; tiles styled before it are restyled by that one `makeStyleDirty`. The lookup needs no tile stats, so the drain's `restyleWhen` predicate is unchanged and TC3D-368's restyle cost does not grow. Insets follow the shape area's rule: every viewer sets the same lookup, only the main viewer clears it.

**Reader:** `classifyFeature` becomes own tags, then, when they give GENERIC and a lookup is set, `lookup.get(elementKey(feature))` run through `classify` with the hint record as the tag source (the existing `classify((key) => outline[key])` call, fed from the lookup).

A building part comes first with what it has of its own: its `part#` control tower tags (TOWER), then the hint under its part key; only when both say nothing does it go on to the unprefixed tags and the parent's hint as above.

`elementKey` reads the unprefixed `elementType` (`"way"` gives `w`, `"relation"` gives `r`) and `elementId`, and returns `''` when either is missing or the type is neither. `OUTLINE_TAGS`, the `buildingOutlines.json` import and the `type === 'building'` guard go. `classifyWithFallback` runs the shape rules inside the fence and the house rule outside it, each only when `classifyFeature` still says GENERIC, so the order is own, lookup, shape or house rule, GENERIC.

**Cost:** one `Map.get` per GENERIC feature per style evaluation, plus a `classify` on a hit; no closure per feature (a module-level current-hint reader, as `readCurrentTag` does for own tags).

## 8. Licences

**ODbL (OSM-derived database):** the per-airport files are a Derivative Database of OSM, not a Produced Work, so they ship under ODbL 1.0:

- `src/renderer/public/building-types/LICENSE-ODbL-1.0.txt`: the full licence text from opendatacommons.org.
- `src/renderer/public/building-types/README.txt`: "This building-type database is made available under the Open Database License 1.0 (LICENSE-ODbL-1.0.txt). It is derived from OpenStreetMap, © OpenStreetMap contributors (openstreetmap.org/copyright), with contributions from Overture Maps Foundation places data and the FAA Digital Obstacle File.

  Recreate it with scripts/shipping/data-generation/build-building-types.py from the TowerCab 3D source." This is the ODbL 4.6 offer of the recipe, as `CREDITS.md` does for the outline table today.
- Each file's `_meta.licence` says `ODbL 1.0`.

**Overture places:** the lookup stores computed hints, not places. The licence texts still ship, since Overture asks every user to keep the per-provider lines, and Foursquare's Apache 2.0 asks for its licence and NOTICE with redistributions: `LICENSE-CDLA-Permissive-2.0.txt`, `LICENSE-Apache-2.0.txt` and `NOTICE-Foursquare.txt` (Overture's linked NOTICE) in the same folder.

CDLA-Permissive 2.0 puts no restriction on Results (3.1), defined as any outcome of computational analysis of the data (5.4), which a hint is; the texts ship anyway, for the credit lines and Foursquare's terms. The build credits every place behind a shipped place or cargo-name class, and none behind a refused one: `index.json` takes one line per dataset in those places' `sources[].dataset`, and an unknown dataset fails the build. In the probe, KSFO's places came from Meta, BrightQuery, Microsoft, Foursquare, AllThePlaces, Uberall, DAC, PinMeTo, Birdeye and OpenTravel, under CDLA-Permissive-2.0, Apache-2.0 and CC0-1.0.

**FAA DOF:** a US federal government work (17 U.S.C. 105), no licence duty; a courtesy line names it.

**About screen text.** The Settings tab "About" (TC3D-345) lists the data credits, and the main view shows Cesium's on-screen credits as a strip in its bottom-right corner (TC3D-433). The lookup adds, under the About tab's data credits:

- "Map data © OpenStreetMap contributors, available under the Open Database License (ODbL)." Linked to https://www.openstreetmap.org/copyright. This line also credits the OSM Buildings the view draws.
- "Building types near airports are derived from OpenStreetMap and are available under the ODbL."
- "Building types also use Overture Maps Foundation places data (overturemaps.org):" followed by `index.json`'s provider lines, each worded as Overture's attribution page gives it, for example "Data from Meta. Available under CDLA Permissive 2.0.", "Data from Foursquare. Copyright 2024 Foursquare Labs, Inc. All rights reserved.

  Available under Apache 2.0. Foursquare data was transformed to the Overture schema." and "Data from AllThePlaces. Available under CC0 1.0." The script keeps the wording per dataset in one table (`_PROVIDERS` in `overture_places.py`), updated when the release changes; Foursquare's "Changed: <date>" suffix comes from the attribution page of the release used.
- "Obstacle data: FAA Digital Obstacle File, Federal Aviation Administration (aeronav.faa.gov)."

**CREDITS.md:** the `buildingOutlines.json` and `aerodromes.json.gz` section splits into `aerodromes.json.gz` (unchanged facts) and `building-types/` (sources, licences, recreate command), plus an Overture and an FAA paragraph.

## 9. Tests

**Build script:** `scripts/shipping/data-generation/test_build_building_types.py`, `unittest` over hand-built OSM XML (the `OsmXml` and `square` helpers move from `test_extract_airport_buildings.py` into `osm_fixtures.py` beside them), places as small GeoJSON written by the test, and DOF as a CSV string. Each case drives the function that owns the rule, no planet and no network:

- A fire-station node inside an untyped footprint gives that way `amenity=fire_station`; the same node 1 m outside gives nothing.
- A building with `building=hangar` (or `amenity=*`) and a hotel node inside gets no entry.
- A way and a relation with the same number get separate keys `w7` and `r7`.
- A grouping relation with a typed outline gets the outline's tags under `r<id>` (the outline-table cases carried over).
- A fire-station site holding a tagged fire station and an untyped shed leaves the shed untyped; an untyped building at least half the size of the site's largest building (typed ones counted) is typed, a smaller one is not.
- No landuse prior: a house-sized untyped building inside a `landuse=residential` area gets no entry.
- A shop node inside the fence gives nothing; outside it gives `building=retail`.
- Within a tier, a fire-station and a shop node in one footprint give the fire station, and the conflict is counted.
- Tier order: a node-in-footprint hint and a site-area hint on one building give the node's.
- A building outside the coverage polygon gets nothing; an airport without a boundary uses the 3 km circle and runs no inside rule.
- Output: sort-keyed, LF, trailing newline, `index.json` lists exactly the written ICAOs, a stale airport file is deleted.
- Overture (TC3D-429): a `hotel` place inside the fence gives nothing, outside it gives `tourism=hotel`; a `fire_station` place inside gives `amenity=fire_station`; a place 1 m outside every footprint gives nothing; a `parking` place in a 900 m² footprint gives nothing; a cargo-named place in a 1,600 m² footprint inside gives `building=warehouse`; a place under the confidence threshold, a crowded footprint and a hotel under its minimum area give nothing; `attribution` lists only datasets that produced an entry; `--overture-release latest` is refused.
- DOF (TC3D-430): `TANK` inside a footprint gives `man_made=storage_tank`; `TANK` 10 m away with accuracy `1A` joins, with `4D` does not; two footprints within 30 m give nothing; `TOWER` and `BLDG` give nothing. The size, height and stacked-tower limits of section 5 each have a case on both sides.

**App reader:** `services/BuildingTypeService.test.ts` (index loaded once; an ICAO not in the index resolves `null` with no fetch; a failed load rejects and the next call retries; a malformed file rejects with the ICAO in the message) and new cases in `utils/buildingStyle.test.ts`:

- An untyped feature whose key has a hint takes the hint's class.
- Own tags win over a hint.
- A hint beats the shape fallback inside the area (a 2,000 m² low building with a fire-station hint is not HANGAR once the tag rule exists; until then a hint whose tags no rule reads falls through to shape).
- A way and a relation with one number read different entries (`"way"` gives `w`, `"relation"` gives `r`; any other type gives no key).
- A building part reads its parent's (unprefixed) key when it has no tower tag or entry of its own; its `part#` tower tags win over its part key's hint, which wins over the inherited tags.
- Control towers: `man_made=tower` alone is no tower; the part under a tagged cab gets `building=tower_shaft` under its part key; in a tower relation the parts at the highest top get no entry and the lower untyped ones are shaft.
- No lookup set gives today's behaviour; the outline-table cases move to the lookup form.
- House rule: an untyped `building=yes` of 50 to 400 m² and at most 2 storeys outside every loaded boundary is HOUSE; 49 m², 401 m², 3 storeys, a building part, an own `name` or any business key (one case per key) is not.
- House rule storeys: tagged levels, else `round(height / 3 m)`; with neither, `cesium#estimatedHeight` of 8 m counts as low and 9 m does not.
- House rule fences: inside any loaded boundary, at an airport without a boundary, with no boundary data loaded and with no feature position, the rule gives nothing; a lookup hint beats it.

The CesiumViewer effect's ordering (one restyle after the load settles, none after a superseded airport) is pinned where that effect's other tests live, or by a headless check in step TC3D-431 (c) if it has none.

## 10. Steps

Each step lands on feat/osm-facades (or a child branch merged back before TC3D-226). The TC3D-218 tag-rule step should land first or alongside, or the fire-station, hotel and tank hints stay GENERIC.

### TC3D-431: pipeline, OSM context and the app reader

(a) Probe: headless at KSFO, check the ion tileset's `elementType` values for a way building, a multipolygon relation and a part of relation 15730419 against section 3 before the reader is written.

(b) Script and data: `scripts/shipping/data-generation/build-building-types.py` (stages 1 to 3 and 6, with the two-stage extract's `--region-batch` and `--batch`), `osm_fixtures.py`, `test_build_building_types.py`; `extract-airport-buildings.py` renamed `extract-aerodromes.py` without its outline code, its test file trimmed to match; generated `src/renderer/public/building-types/*.json`; `LICENSE-ODbL-1.0.txt`, `README.txt`; `biome.json` exclusion.

Proving: `pwsh -NoProfile -File tools/gate.ps1 run --log .tmp/bt-py.log --timeout 900 --slot light -- uv run --no-project --python 3.12 --with osmium --with shapely python -m unittest discover -s scripts/shipping/data-generation -p "test_*.py" -v`.

Then the data run: `pwsh -NoProfile -File tools/gate.ps1 run --log .tmp/bt-build.log --timeout 7200 --slot heavy -- uv run --no-project --python 3.12 --with osmium --with shapely python scripts/shipping/data-generation/build-building-types.py --planet <pbf> --osmium <exe> --work <dir> --dof <zip> --overture-release <id>`, whose report gives the per-airport and total sizes that section 3's hosting choice rests on.

(c) App: `services/BuildingTypeService.ts` and its test, `types/buildingTypes.ts`, `utils/buildingStyle.ts` (`setBuildingTypeLookup`, `elementKey`, `classifyFeature`, the house size rule in `classifyWithFallback`; `OUTLINE_TAGS` removed), `utils/buildingStyle.test.ts`, the airport effect in `components/CesiumViewer/CesiumViewer.tsx`; `src/renderer/data/buildingOutlines.json` deleted.

Proving: `pwsh -NoProfile -File tools/gate.ps1 run --log .tmp/bt-ts.log --timeout 900 --slot heavy -- pnpm vitest run src/renderer/utils/buildingStyle.test.ts src/renderer/services/BuildingTypeService.test.ts`, `pnpm run typecheck` and `pnpm biome check src/` through the gate, then headless at KSFO: relation 15730419's parts still TERMINAL, a house-sized `building=yes` west of the field in Millbrae decodes HOUSE, and a named shop of that size stays generic.

(d) Credits: `components/UI/SettingsAboutTab.tsx` and its tab in `SettingsModal.tsx` (after open question 4), `CREDITS.md`; docs: the "Outline fallback" and class-order paragraphs of `docs/architecture.md`'s OSM Buildings Facades section, and its Task Index row for building typing.

### TC3D-429: Overture places

Script stage 4 (download per bounding box into the work folder, cached by release; the join; the cargo rule's place-name half; attribution collection into `index.json`), its tests, regenerated data, `LICENSE-CDLA-Permissive-2.0.txt`, `LICENSE-Apache-2.0.txt`, `NOTICE-Foursquare.txt`, the Overture line in the About tab and `CREDITS.md`.

Proving: the unittest command above, then the data run of section 11, whose report counts Overture entries per airport.

### TC3D-430: FAA Digital Obstacle File

Script stage 5 (read the zip's CSV, filter by coverage polygon, the join with the accuracy rule), its tests, regenerated data, the FAA line in the About tab and `CREDITS.md`. Proving: the unittest command above, then the data run with `--dof <zip>`, whose report counts DOF entries (KSFO expected 1 to 6 tanks).

## 11. Owner answers

- OSM data: the build downloads the OSM planet to the H: drive and uses osmium-tool, installed for it (owner).
- Data run: `pwsh -NoProfile -File tools/gate.ps1 run --log .tmp/bt-build.log --timeout 7200 --slot heavy -- uv run --no-project --python 3.12 --with osmium --with shapely python scripts/shipping/data-generation/build-building-types.py --planet <pbf> --osmium <exe> --work <dir> --dof <zip> --overture-release <id>`. `uvx` fetches the pinned `overturemaps` CLI for the places download.
- Control towers get a new tower facade class with a look of its own, shaft and cab glazing, shown in a mock first: TC3D-432. The DOF `CTRL TWR` rows and OSM's control tower tags map to it (owner): `aeroway=tower` or `control_tower`, `building=control_tower`, `service=aircraft_control`, `tower:type=aircraft_control`, `air_traffic_control` or `airport_control`; the build script also counts `building:part=control_tower`. `man_made=tower` alone never counts, as it marks any mast; only a DOF `CTRL TWR` row in the footprint types such a building.
- Precedence: own tags, then the lookup, then the shape guess, then generic (owner).
- Index and keys: `index.json` is `{_meta, airports, attribution}`; keys are `w<id>` and `r<id>` from the tileset's `"way"` and `"relation"` (orchestrator).
- Site rule: the largest building in a site area is found counting typed buildings too; only untyped buildings at least half its size are typed from the site (owner).
- Hosting: bundled as designed; the total size measured in the planet run decides whether to stream from a CDN (owner).
- Hybrid: houses come from a runtime size rule, not the lookup; the lookup keeps evidence hints and drops the landuse priors (owner). The rule's storeys and where it runs are orchestrator decisions.
- House rule fences: the rule fires only for a building known to be outside every loaded boundary, and stays off at an airport without a boundary (owner).
- House rule excludes known businesses: a name or a business key keeps a building from HOUSE (owner).
- Credits: the About screen exists on main (TC3D-345, "Show the map data credits on the About screen"), landed after feat/osm-facades branched; the lookup's credit lines join it once the branch has main's changes (orchestrator).

## Pre-existing issues seen

- `hooks/useCesiumViewer.ts` shows Cesium's credit strip in the main view's bottom-right corner (insets and `ModelPreviewModal.tsx` hide theirs), so the app shows the on-screen credit for Cesium ion, Google and the OSM Buildings tileset (`showCreditsOnScreen`). TC3D-345 lists the credits on the About tab (`SettingsAboutTab.tsx`), and TC3D-433 added the strip; the lookup's credits follow the same path.

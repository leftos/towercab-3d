# Prior art: BeamNG.Earth (tecnagamer/beamng.earth)

Date: 2026-12-01

earth (code under MIT, `LICENSE`, "Copyright (c) 2026 TecnaGamer"). Read through the GitHub API at the default branch on the date above. drive driving game: a Python companion server (`server/`, with a Rust extension `native/earthfast`) runs on the player's PC, reads open data, builds meshes and textures, and sends them to a Lua mod in the game. md).

The relevance to TowerCab 3D: it solves, for a free open-source app, most of what we would need to leave Cesium ion's Bing imagery and to type airport buildings: an open imagery chain by region, colour matching across sources, a lidar-first terrain source (Mapterhorn), airport grading from OurAirports, procedural buildings from Overture with OSM tags joined in, a weekly planet build published as PMTiles on a CDN, and an on-screen credits overlay driven by what is visible.

## Summary table

| Area | What BeamNG.Earth does | Code / data licence | Reuse for TowerCab | Effort |
|---|---|---|---|---|
| Building geometry | Overture footprints and `building_part`s, predicted storeys and roofs, heightfield roofs on any outline, domes, spires, measured LoD2 roofs in DE/CH/EE/Vienna/NL/FR, night window maps | Code MIT; Overture ODbL/CDLA mix; LoD2 per state (DL-DE, CC BY 4.0) | Approach only for now (we draw Cesium OSM Buildings, not our own meshes); the roof kernel is portable if we ever generate airport buildings | Medium-high to port |
| Building typing | Overture `class` plus name matching ("terminal", "concourse", "hangar", "parking garage", church names); no aeroway or use classification | MIT | Confirms our planet-lookup plan is the right step; their name rules are a cheap fallback layer | Low (approach) |
| Landmarks / towers | Five hand-modelled landmarks keyed by OSM way id; 3dmr.eu glTF models placed by `3dmr=*` tag | MIT; 3dmr models per upload | Keyed-override pattern fits a per-airport control-tower model table | Low-medium |
| Streaming | Player's own server reads static immutable files: Cloudflare R2 + edge cache, 64-tile packs, PMTiles per zoom-12 tile, weekly GitHub Actions builds from the OSM planet, `cdn.json` kill switch | MIT | Strong prior art for publishing our per-airport building-type lookup as a PMTiles/JSON on R2 or GitHub Pages instead of shipping it | Low-medium |
| Terrain | Mapterhorn (Terrarium WebP, z12 global = Copernicus GLO-30, lidar to z18 in regions), read from regional PMTiles by range reads; AWS Terrain Tiles fallback; Canadian lidar feathered in | Mapterhorn per source (attribution page); Copernicus licence | Mapterhorn could replace Cesium World Terrain only with a custom terrain provider (heightmap, not quantized-mesh); airport grading is directly relevant | Medium (terrain), medium (grading) |
| Imagery | Regional open orthophoto chain (about 40 services), NAIP, USGS, own Sentinel-2 packs, EOX cloudless; seam colour matching and DEM-based deshadowing | Per service: public domain, CC BY 4.0, CC0, DL-DE, Etalab, OGL; EOX 2023 CC BY-NC-SA | Best available list of open imagery a free app may stream; usable as Cesium `UrlTemplate`/WMS/WMTS providers per region | Medium (chain), high (colour match) |
| Trees / land cover | ESA WorldCover classes, Meta/WRI canopy heights to tree points | CC BY 4.0 both | Data source for optional airport-area trees | Medium |
| Airports | OurAirports runways, runway-strip grading to ICAO limits, FAA/ICAO markings planned as decals; no taxiways, aprons, airport lighting or airport buildings beyond names | MIT; OurAirports public domain | Grading code is portable as an approach for flattening Cesium terrain under runways | Medium |
| Attribution | Per-tile source recording, an on-screen credits text listing the sources within about 2 km, plus a session attribution line | MIT | Model for our TC3D-433 credits: list only sources actually drawn | Low |

## 1. Buildings

### What they do

[`server/buildings.py`](https://github.com/tecnagamer/beamng.earth/blob/main/server/buildings.py) (about 450 KB, the largest module) turns Overture building footprints into meshes per 256 m road tile. The design summary is in [docs/ARCHITECTURE.md](https://github.com/tecnagamer/beamng.earth/blob/main/docs/ARCHITECTURE.md), section "Buildings". Overture rarely has heights or roofs (the doc measures heights on 2 % of footprints in Fells Point, 50-80 % in towns), so most attributes are predicted:

- **Heights and storeys** from class and footprint: sheds 1, row houses 2-4, houses 1-2, apartments 3-5; a mapped `height` or `num_floors` wins. ML-derived heights (Microsoft, listed in `ML_HEIGHT_SOURCES`) are dropped when they disagree with mapped floors.
- **Building parts**: a building with Overture `building_part`s is drawn as its parts, each from `min_height` to its top (podiums, setbacks, towers); parts without a height take the building's; raised parts get an underside. New York gets the city's measured massing (setbacks) as a separate dataset.
- **Roofs**: gabled/hipped for small near-rectangular houses, flat otherwise; mapped `roof:shape` is honoured. rs) builds pitched roofs on the footprint's own outline as the lower envelope of a few planes (gable, hip, half-hip, lean-to), ear-clipping the outline and cutting pieces along plane intersections; its header credits OSM2World's idea (MIT, "no code taken").

  rs) builds domes and onion domes; it ports Streets GL's `CurvedRoofBuilder` (MIT, licence text retained) with a polylabel-style pole of inaccessibility.
- **Tapering and tall shapes**: no general taper primitive for buildings (`native/earthfast/src/tapers.rs` is about road lane tapers). Tall slender shapes come from mapped parts: a pyramidal roof on a small footprint rising steeply becomes a spire (`SPIRE_MAX_M` 12 m, `SPIRE_PITCH` 89.5), slender steel parts become plain masts, and skillion parts give One World Trade Center's taper from afar.
0: eave height, roof rise, storeys, materials and use). py) to one record per building (position, roof type read from the faces, heights; no geometry) in z10 shards.
- **Regional styles**: `region_style(lat, lon)`, `brick_share` (75 % brick east of -95 and north of 36, 35 % South, 15 % West), siding in the US East/South vs stucco in the West, arid-West small-town rules, church towers by region (`STEEPLE_KIND`: slate spire in northern Europe/US, campanile around the Mediterranean). Tower facades by construction year from OSM `start_date` (pre-1940 masonry, 1940-70 mixed, else glass), joined by OSM way id from a weekly planet extract.
- **Facades and windows**: stock BeamNG trim sheets, one 256 px band per floor, whole bays per wall; shopfronts on ground floors along main streets; offices of 7+ storeys get curtain walls.
- **Night lighting**: [`tools/build_night_windows.py`](https://github.com/tecnagamer/beamng.earth/blob/main/tools/build_night_windows.py) bakes emissive maps for the window sheets in three night steps (evening, 23:15, 03:00), each window with its own hashed brightness and switch-off step; a later step lights a subset of the earlier one. Landmarks glow by material.
- **Determinism**: every random choice hashes the footprint's id or position, so the same building looks the same from any tile or anchor.

### Towers and landmarks

py) draws five landmarks (Eiffel Tower, Arc de Triomphe, Big Ben, Colosseum, Statue of Liberty) as procedural models from published dimensions, keyed by OSM way/relation id (`WAYS` dict, matched through Overture's `src_record`). eu), run by FOSSGIS), oriented to the OSM footprint via the OSM API, and procedural buildings under it are suppressed. Nothing specific to airport control towers.

### Building-type classification

There is no use classification beyond what the data says. The relevant code (`buildings.py`, the spec function around the `terminal` flag):

```python
terminal = any(w in name for w in ("terminal", "concourse"))
if "hangar" in name:
    cls = "hangar"
...
if terminal and (h is None ...): h, nf = 13.0, 2   # an airport terminal: two tall glass storeys
if cls == "hangar" and (h is None ...): h, nf = 12.0, 1
```

Hangars get a barrel-vault ("round") roof option and industrial materials; `hotel` is in `SHOP_CLASSES` and in the office/hotel glass-share rule. No fire station, control tower or aeroway-based logic; no spatial join with `aeroway=aerodrome`. The doc says "airport terminals / hangars / parking garages by name (Overture names them, no class)". 8) lists terminals, hangars, taxiways and aprons from Overture/OSM as later work, not done.

Comparison with our need: our planned per-airport lookup from the OSM planet (`building=*`, `aeroway=terminal|hangar|control_tower`, `amenity=fire_station`, `tourism=hotel`, `man_made=tower` + `tower:type`) is strictly richer than theirs. Their name-keyword rules are worth copying only as a fallback when tags are missing.

md) "Datasets on the CDN") is the same shape as our lookup and works with Cesium OSM Buildings, whose features carry the OSM element id.

### Reuse

Approach only while we keep Cesium OSM Buildings. The roof and dome kernels (Rust, MIT, numpy bindings) could be ported to TypeScript if we ever generate our own airport-building meshes: high effort. Night-window emissive maps are an idea for our facade shader (hashed per-window brightness and time steps): low-medium effort in GLSL.

## 2. Streaming

The design is in [docs/HOSTING.md](https://github.com/tecnagamer/beamng.earth/blob/main/docs/HOSTING.md) and [hosting/README.md](https://github.com/tecnagamer/beamng.earth/blob/main/hosting/README.md).

- **No application server.** Each player runs the companion server locally; it reads static immutable files from `tiles.tgforever.net` (a Cloudflare R2 bucket behind Cloudflare's edge cache) and falls back to the original open source for everything.
- **Precomputed, by public GitHub Actions** in a separate data repo: Sentinel-2 photo packs (by hand), Mapterhorn z0-12 repacked (per release), prebaked Overture input tiles "BNWT" (monthly, PMTiles v3 parts of at most 400 MB, about 200 GB per release), weekly OSM planet extracts (road tags, building years, building colours, railway tags, signs) as PMTiles, LoD2 roof shards, and signed "decision archives" (precomputed road plans for popular places, Ed25519-signed).

  Build jobs have no secrets; only small upload jobs hold the R2 token.
- **On demand**: 1 m aerial packs for a ~15 km zoom-11 cell are built by a small Linux box when a client anonymously asks (spool folder of empty files named `<x>_<y>`), then served to everyone. Everything else (meshes, grading, vegetation) is computed on the player's PC and cached on disk.
- **Tile scheme**: Web Mercator XYZ; a `.bngp` pack holds the 8 x 8 tiles of one zoom under a tile three zooms up (64 tiles a request, [`server/tilepack.py`](https://github.com/tecnagamer/beamng.earth/blob/main/server/tilepack.py)); PMTiles for vector-ish data; paths carry a release/generation key so files are immutable (`Cache-Control: immutable`, 30 days to 1 year), with only small manifests and index files short-lived. A 404 is remembered for 30 days.
- **Cost control**: R2 storage at $0.015/GB-month, reads $0.36/million past the free tier, egress free; packs keep request counts low; one switch file `cdn.json` in the data repo turns each dataset off within about an hour, because R2 has no spending cap (HOSTING.md "Costs" quotes these as list prices "at the time of writing").

Reuse for TowerCab: the per-airport building-type lookup is tiny next to their datasets. Their pattern scaled down fits: a scheduled GitHub Actions job in a public repo runs the planet extraction, writes one immutable JSON per airport (or one PMTiles keyed by zoom-12 tile) under a release key, publishes to GitHub Pages or R2, and the app fetches the airports it opens and caches them, shipping a fallback copy or none.

The kill switch and "manifest written last" rules are directly reusable. Effort: low-medium; no code port needed.

## 3. Terrain

com/attribution)): Terrarium-encoded WebP, global to z12 (which outside lidar areas is Copernicus GLO-30, a surface model), deeper to z16-z18 where national lidar exists. Earth does not blend them. md "Mapterhorn elevation"). md cites mapterhorn/mapterhorn#317).
- **Fallbacks**: AWS Terrain Tiles (Mapzen Terrarium), Copernicus GLO-30 past 85 degrees.
- **Own blending** ([`server/dem.py`](https://github.com/tecnagamer/beamng.earth/blob/main/server/dem.py)): Canada's HRDEM lidar is feathered into Mapterhorn over 60 m (`HRDEM_FEATHER_M`), and the distant terrain gets a bias grid from sparse lidar samples so Copernicus forest tops do not stand 5-18 m above lidar ground; Hong Kong and British Columbia lidar similarly.
py). 5-3 %), and a 20-250 m smoothstep blend; the longitudinal profile is the DEM's centreline median smoothed with a Whittaker smoother at the smallest lambda meeting the code's vertical-curve radius and grade limits; steep altiports (Courchevel, Lukla) keep their shape. Crossing runways are fitted longest first. Outside footprints the DEM is returned unchanged. Taxiways and aprons are not graded.

Reuse: Mapterhorn is a candidate open replacement for Cesium World Terrain, but Cesium needs a custom `TerrainProvider` decoding Terrarium heightmaps (Cesium has no built-in Terrarium provider; we would verify current CesiumJS support before deciding). Medium effort, plus Copernicus being a surface model (trees and buildings in the "ground") outside lidar areas.

The runway-grading algorithm is a good approach for our runway-bumpiness problem; in Cesium it would mean a custom terrain provider wrapping the source and modifying samples near runways, or clipping/terrain-modification features. Medium effort, approach port only (Python to TS).

## 4. Imagery

0). md):

| Region | Service | Licence as they record it |
|---|---|---|
| US lower 48 | USDA NAIP via USGS / USDA ImageServer | public domain |
| US states | Maryland 15 cm, NY, NJ, CT, MA, DC (CC BY 4.0), IN (CC0), OH (public domain), NC, PA, VA, DE, VT | mostly "free reuse", marked re-verify |
| Switzerland | swisstopo SWISSIMAGE, `wmts.geo.admin.ch` | open, attribution |
| France | IGN BD ORTHO, `data.geopf.fr` | Licence Ouverte / Etalab 2.0 |
| Spain | PNOA, `tms-pnoa-ma.idee.es` | CC BY 4.0 |
| Portugal | DGT 2018/2021 | CC BY 4.0 |
| Netherlands | PDOK | CC BY 4.0 |
| Luxembourg | geoportail.lu | CC0 |
| Austria | basemap.at | CC BY 4.0 |
| Czechia | ČÚZK | CC BY 4.0 |
| Poland | GUGiK Geoportal | free for any use |
| Germany | 15 state DOP services (Bavaria CC BY 4.0; NRW, Berlin DL-DE Zero; others DL-DE BY 2.0); Hamburg URL gone, MV watermarked | per state |
| Belgium, Estonia, Italy (South Tyrol, national 2012 layer) | Flanders, Maa-amet, others | open, per service |
| Japan | GSI seamless photo | attribution |
| Australia | NSW (CC BY 4.0), Tasmania; Victoria, Queensland pass tests | per state |
| Canada | Ontario (OGL-Ontario), BC LidarBC orthos (OGL-BC) | open government licences |
| Hong Kong | LandsD map API | free; asks for a logo on the map face |
| No free high-res | UK, Ireland, most of Latin America, Africa, Asia outside Japan/Taiwan | EOX fallback |

Their research rules out Esri World Imagery (needs an ArcGIS account, no offline export), Google, Bing, Mapbox and Maxar as defaults. Rule they follow: cache open imagery only on the user's disk, never ship it.

3x brighter and more neutral than EOX. md)): fits the sun's azimuth/elevation from the photo against a DEM hillshade per region, then relights cast and slope shadows with a guided-filter mask; gated off where the fit is poor. Both are behind flags, default off.

Reuse: the regional source list is directly usable as data: each source becomes a Cesium `UrlTemplateImageryProvider`, `WebMapTileServiceImageryProvider` or `WebMapServiceImageryProvider` limited to its coverage rectangle, stacked over a global fallback. Licences must be re-verified for a desktop app that also serves LAN browsers (several of their rows are marked "re-verify before release").

The global fallback is the hard part: EOX 2023 is non-commercial share-alike (acceptable for a free app, but share-alike affects derived tiles), and 10 m Sentinel-2 is far coarser than Bing near an airport, so outside the open-orthophoto regions TowerCab would lose detail. Colour matching and deshadowing are server-side numpy pipelines; porting them is high effort and only worth it once several sources are mixed.

Effort: medium for a regional chain, high for colour matching.

## 5. Trees, land cover, airports

- **Land cover**: ESA WorldCover 10 m 2021 (CC BY 4.0) per cell, picks ground materials and rock scatter.
- **Trees** ([`server/vegetation.py`](https://github.com/tecnagamer/beamng.earth/blob/main/server/vegetation.py)): local maxima of Meta/WRI CHMv2 canopy height (1.2 m, CC BY 4.0) become trees with height and crown radius; masked off roofs, roads, water and bridge decks; deciduous/conifer by regional mix and Köppen climate; orchards in rows. Deterministic by position hash.
csv` (public domain), refreshed weekly with generation folders and a last-good fallback; 668 surface strings classified; runway quality `surveyed`/`derived`/`arp`. py)): threshold stripes, designations, centreline, aiming point, touchdown zone, displaced thresholds, closed crosses, FAA vs ICAO style, class guessed from length/lighting/surface. md says the markings are not wired in game yet.

  Silent on taxiways, aprons (planned from Overture/OSM aeroway), airport lighting (only OurAirports' `lighted` flag), and airport buildings.

Reuse: OurAirports parsing and grading are of interest; markings matter less to us because imagery shows them. Tree placement from CHMv2 is a possible future data source around airfields: medium effort.

## 6. Attribution on screen

2 km to avoid flicker) plus the far field's sources, sent on change at most once a second. The mod draws one text line in a configurable screen corner, hidden in menus; the settings page shows the full session attribution. md's "Attribution" column. md "Data credits overlay".

Reuse: a direct model for TC3D-433's on-screen credits: credit only the providers whose tiles are on screen. In Cesium, `ImageryProvider.credit` and `CreditDisplay` already do much of this per visible tile. Low effort.

## Where the repo is silent

Airport building typing beyond name keywords; control tower models; fire stations; aprons, taxiways and airport lighting; Cesium or browser rendering (it targets a game engine, though `native/viewer` is a three.js web viewer); measured bandwidth per player.

## References

- [beamng.earth README](https://github.com/tecnagamer/beamng.earth/blob/main/README.md), [SOURCES.md](https://github.com/tecnagamer/beamng.earth/blob/main/SOURCES.md), [CREDITS.md](https://github.com/tecnagamer/beamng.earth/blob/main/CREDITS.md), [docs/ARCHITECTURE.md](https://github.com/tecnagamer/beamng.earth/blob/main/docs/ARCHITECTURE.md), [docs/HOSTING.md](https://github.com/tecnagamer/beamng.earth/blob/main/docs/HOSTING.md)
- [Mapterhorn attribution](https://mapterhorn.com/attribution); [OurAirports data](https://ourairports.com/data/); [3D Model Repository](https://3dmr.eu); [Streets GL](https://github.com/StrandedKitty/streets-gl) (MIT, dome builder source); [OSM2World](https://osm2world.org) (roof idea)

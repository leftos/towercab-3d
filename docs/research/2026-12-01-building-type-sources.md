# Building type sources for Cesium OSM Buildings (TC3D-218)

Research for TC3D-218 (Type OSM building parts from their outline, then by shape near the field). Question: which licensable sources can map a Cesium OSM Buildings feature (keyed by OSM element id) to a real-world use, so the facade shader can pick terminal, hangar, hotel, fire station/ARFF, and the other classes, instead of the generic look for `building=yes`.

Fetched 2026-12-01. Where a page could not be fetched, the claim is marked **unverified**.

## Key constraint: what a GPL-2.0 app can ship

- The app's code license (GPL-2.0) and a data file's license are separate; a data file shipped beside the code keeps its own license. Every source below is a data license, not a code license, so no GPL conflict arises from bundling the data as a separate file. (Reasoning, not a cited ruling.)
- ODbL 1.0 defines a "Produced Work" as "a work (such as an image, audiovisual material, text, or sounds) resulting from using the whole or a Substantial part of the Contents (via a search or other query)", and a "Collective Database" as a database "in unmodified form as part of a collection of independent databases": https://opendatacommons.org/licenses/odbl/1-0/
- The OSMF Produced Work guideline: "If the published result of your project is intended for the extraction of the original data, then it is a database and not a Produced Work", and a produced work's underlying derivative database must still be offered under ODbL (section 4.6): https://wiki.osmfoundation.org/wiki/Licence/Community_Guidelines/Produced_Work_-_Guideline
- Consequence: a shipped per-airport lookup `osm_id -> class` built from OSM tags (or from any ODbL source such as Overture buildings) is a Derivative Database, not a Produced Work. It must be offered under ODbL 1.0 with attribution.
  Shipping it as a separate data file under ODbL (for example `LICENSE-ODbL` beside it, plus a note that the build script and OSM extract recipe reproduce it) satisfies this. 
  The rendered view itself is a Produced Work needing only attribution. Mixing a CDLA/Apache/CC0/public-domain source into that lookup is fine (all are ODbL-compatible inputs); the result stays ODbL.
- OSM attribution: credit "OpenStreetMap" linked to openstreetmap.org/copyright; "© OpenStreetMap contributors" is the historical form; for an app it may go on a splash screen or pop-up: https://osmfoundation.org/wiki/Licence/Attribution_Guidelines

## Sources

### 1. OpenStreetMap itself (context tags around the building)

- License: ODbL 1.0, same as the tiles already shown; no new license burden, only the Derivative Database duty above. https://opendatacommons.org/licenses/odbl/1-0/
- Coverage: worldwide. Freshness: daily; the local planet extract is as fresh as its download date.
- Vocabulary: the richest of all for our classes: `aeroway=hangar|terminal|tower`, `amenity=fire_station` (and `fire_station:type` / ARFF tagging, unverified), `tourism=hotel|motel`, `amenity=school|townhall`, `shop=*`, `landuse=industrial|retail|residential`, `amenity=parking` + `parking=multi-storey`, `man_made=storage_tank`, `building=static_caravan`. Mapping to our classes is direct. (Tag list from OSM practice; not re-fetched today, unverified.)
- Join: by containment, offline with osmium: a POI node inside the footprint, or the footprint inside a site area (`amenity=fire_station` polygon, `aeroway=aerodrome`, `landuse=*`, `tourism=hotel` area). Output keyed by the building's own OSM way/relation id, which is what Cesium features carry.
- Accuracy near airports: high where a POI exists, because the gap is usually that the name/amenity sits on a node or site polygon rather than on the building. The `aeroway=aerodrome` polygon plus `landuse` gives a good prior (inside the aerodrome and large => hangar/warehouse). Unverified rate; measure on a few airports.

### 2. Overture Maps, places theme (POIs to join by point-in-polygon)

- License: "published under the CDLA Permissive 2.0 and Apache 2.0 licenses. It contains no OpenStreetMap data and carries none of the share-alike obligations of the Open Database License (ODbL)": https://docs.overturemaps.org/guides/places/
- Sources (November 2026): Meta ~61.3M (CDLA-P 2.0), BrightQuery ~16.8M, Foursquare 3.6M (Apache-2.0), AllThePlaces ~2.0M (CC0), Microsoft, PinMeTo, Uberall and others; ~88M total: https://docs.overturemaps.org/guides/places/
- Attribution lines per provider ("Data from Meta. Available under CDLA Permissive 2.0", same for Microsoft, PinMeTo, Krick, RenderSEO, DAC, BrightQuery, Birdeye, Uberall...): https://docs.overturemaps.org/attribution/ . Overture also suggests citing "Overture Maps Foundation, overturemaps.org" (same page).
- Coverage: worldwide. Freshness: monthly releases (docs show a November 2026 release, page updated Nov 18, 2026).
- Vocabulary: the Overture Place Categories taxonomy, ~2,300 hierarchical categories, exposed as `taxonomy` and `basic_category`; the old `categories` property was removed in the September 2026 release: https://docs.overturemaps.org/guides/places/ . Maps well to hotel, retail, office, school/civic, fire station, car rental/parking, FBO/aviation services (exact category ids unverified; use the Taxonomy Explorer linked from that page).
- Join: point-in-polygon against the OSM footprint, else nearest footprint within a small radius (places are points, often geocoded to the parcel or street, not the roof).
- Accuracy near airports: good for hotels, rental-car, retail and offices next to the field; weak for airside buildings (hangars, ARFF), which are rarely businesses with listings. Points of a large terminal resolve to many tenants (shops, restaurants); require a majority/size rule. Unverified.

### 3. Overture Maps, buildings theme (class/subtype, carries OSM ids)

- License: "Because it includes OpenStreetMap data, the buildings theme is published under the ODbL license": https://docs.overturemaps.org/guides/buildings/
- Sources: OSM has highest conflation priority, plus Esri Community Maps, IGN Spain, City of Vancouver, and ML roofprints (Microsoft, Google Open Buildings): same page. `building_part` comes only from OSM.
- Schema: `subtype` is "A broad classification of the current use and purpose of the building" and `class` "A more specific classification"; `sources[].record_id` holds the OSM id, e.g. `w519166507@1`: https://docs.overturemaps.org/schema/reference/buildings/building/
- Enum values of subtype/class: not fetched (page did not render); from memory subtype includes agricultural, civic, commercial, education, entertainment, industrial, medical, military, outbuilding, religious, residential, service, transportation, and class mirrors OSM `building=*` values (hangar, hotel, garage, ...). **Unverified.**
- Join: exact, by `sources[].record_id` = OSM way/relation id.
- Value for us: low. For OSM-sourced buildings the class is derived from the same OSM `building=*` tag we already read, so `building=yes` stays untyped.
  Its value is the Esri Community Maps CC BY inputs, which sometimes carry use attributes in the US (unverified), and as an id-keyed convenience. Same ODbL duty as OSM.

### 4. Foursquare Open Source Places (direct)

- License: Apache 2.0, "Copyright 2024 Foursquare Labs, Inc.": https://docs.foursquare.com/data-products/docs/access-fsq-os-places
- Coverage/size: "100M+ Global POIs", "1000+ Place categories", "200+ Countries & territories": https://opensource.foursquare.com/os-places/
- Freshness: periodic releases (cadence unverified).
- Join: point-in-polygon / nearest footprint, as for Overture places.
- Value: larger than the Foursquare slice inside Overture (3.6M), so it adds coverage, but overlaps Overture places heavily. Apache 2.0 needs the license text and notices kept with the redistributed data.

### 5. Wikidata

- License: structured data is "released into the public domain under Creative Commons Zero": https://www.wikidata.org/wiki/Wikidata:Licensing
- Coverage: worldwide but sparse: only notable items (terminals, control towers, big hotels, some fire stations). Join through `wikidata=Q...` tags on OSM elements, or coordinates (P625) by point-in-polygon. Type via P31 (instance of): airport terminal, air traffic control tower, hotel. Useful mainly as a confirming source for terminals and towers. No attribution required.

### 6. FAA data (US)

- Digital Obstacle File: "describes all known obstacles of interest to aviation users in the United States, with limited coverage of the Pacific, the Caribbean, Canada, and Mexico", updated every 56 days; latest release November 24, 2026: https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/dof/ . 
  Obstacle types include TANK, TOWER, BLDG, CTRL TWR, etc. (type list from the DOF ReadMe, not fetched: **unverified**). Join: nearest footprint to the point. Useful for storage tanks and the control tower.
- NASR (5010 data): 28-day subscription, current effective November 26, 2026: https://www.faa.gov/air_traffic/flight_info/aeronav/aero_data/NASR_Subscription/ . Carries airport-level facts such as ARFF index and FBO/hangar availability, not building geometry or positions (**unverified** field list). It tells us an ARFF station should exist, not which building it is.
- License: US federal government works are not subject to copyright (17 U.S.C. 105; not fetched, **unverified** that FAA states this on these pages). No attribution duty; a courtesy credit is fine.

### 7. USGS National Structures Dataset (US)

- Points for fire stations, EMS, law enforcement, schools, hospitals, post offices, government buildings. The USGS pages did not render (bot wall); license public domain as a USGS product, coverage US, update cadence: **all unverified**. Join: point-in-polygon/nearest footprint. Good candidate for fire stations off-airport; ARFF stations on the field are often missing or placed at the airport address (unverified).

### 8. HIFLD Open (US)

- The HIFLD Open portal pages returned no content (JavaScript-only). Reports that HIFLD Open was retired in 2025 with layers moved to other agencies are **unverified**; do not plan on it. Where a layer survives elsewhere (e.g. fire stations), it is US-federal public domain or carries its provider's terms; check each layer.

### 9. Microsoft and Google building footprints

- Microsoft: 1.4B footprints from Bing imagery, CDLA Permissive 2.0, last update 2026-11-12; attributes are height and confidence only, no use or type: https://raw.githubusercontent.com/microsoft/GlobalMLBuildingFootprints/main/README.md
- Google Open Buildings: CC BY 4.0 or ODbL at the user's choice: https://sites.research.google/gr/open-buildings/ . Footprints with confidence; no type (coverage is Africa, South/Southeast Asia, Latin America; not the US). 
- Value: none for typing. They could only feed the shape fallback with better outlines.

### 10. County assessor / parcel land use

- Land-use codes per parcel exist county by county under varied terms. National aggregates (Regrid, ATTOM, CoreLogic) are commercial licenses that forbid redistribution of derived data in free apps (Regrid licensing page did not render; **unverified**). No national, openly licensed aggregate was found. Not recommended.

### Other

- AllThePlaces (CC0, brand-location scrapes) already flows into Overture places (2.0M, CC0): https://docs.overturemaps.org/guides/places/ . Hotel and rental-car chains near airports are well represented there (unverified).

## Ranked recommendation

1. **OSM context tags, offline (first).** With osmium on the planet extract, for each airport bbox: collect buildings; assign class from (a) POI nodes inside the footprint, (b) enclosing site polygons (`amenity=fire_station`, `tourism=hotel`, `aeroway=*`, `landuse=*`), (c) inside `aeroway=aerodrome` as a prior for the shape fallback. Emit `airport -> {osmId: class}`. Same license we already ship under; biggest win for least work.
2. **Overture places (CDLA-P 2.0 / Apache 2.0 / CC0), offline.** Download the places GeoParquet for each airport bbox (DuckDB over S3), map `taxonomy`/`basic_category` to our classes, assign to the containing OSM footprint (else nearest within ~25 m, then only for large confident matches). Fills hotels, offices, retail, rental-car garages landside. Prefer it over raw Foursquare: one pipeline, already conflated, includes Foursquare.
3. **FAA DOF (public domain, US)**, offline: nearest-footprint join for tanks and the control tower; optionally NASR ARFF index to force one ARFF candidate near the field when OSM has `amenity=fire_station` inside the aerodrome.

Skip at runtime: all of these are bulk files; a runtime query would need a server and adds nothing over a shipped lookup. Overture buildings, Microsoft and Google footprints add no type signal beyond OSM. Wikidata is an optional cross-check.

The shipped lookup is an ODbL Derivative Database (because of rule 1): ship it as a separate data file under ODbL 1.0 with the build script, and keep the source attributions.

## Attribution text for the About screen's map data credits

- "Building types derived from © OpenStreetMap contributors, available under the Open Database License (openstreetmap.org/copyright)."
- "Contains Overture Maps Foundation places data (overturemaps.org): data from Meta, Microsoft, BrightQuery, Foursquare, PinMeTo, Uberall, DAC, Krick, Birdeye, RenderSEO and others, available under CDLA Permissive 2.0 and Apache 2.0; AllThePlaces data under CC0." (Use the exact per-provider lines from https://docs.overturemaps.org/attribution/ for the release used.)
- "Obstacle data: FAA Digital Obstacle File." (courtesy; public domain)
- Ship `LICENSE` texts for ODbL 1.0, CDLA-Permissive-2.0 and Apache-2.0 beside the lookup data.

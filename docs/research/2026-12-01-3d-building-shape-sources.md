# 3D building shape sources beyond Cesium OSM Buildings

Date: 2026-12-01

Question: which sources give better 3D building shapes (roofs, sculpted towers) than Cesium OSM Buildings (ion asset 96188, flat-topped prisms from OSM footprints and `building:part`), and which of them a free, open-source app (desktop plus LAN browsers) may ship or stream. Quotes are from the provider's own pages, fetched on the date above. Anything not fetched or not measured is marked so.

## Cesium OSM Buildings (baseline)

Cesium describes it as "derived from OpenStreetMap and contains over 350 million buildings with per-building metadata", and its height fallback as "When height data is not available, it is computed from the number of levels in the building, assuming a height of 3 meters per level and that all buildings have at least 1 level." (https://cesium.com/platform/cesium-ion/content/cesium-osm-buildings/). Roof shapes are not modelled.

The ion terms forbid offline copies: "You may not copy, store, or redistribute any portion of Cesium Data Output in, or for use in, an offline, disconnected, or local computer environment. However, client-side and proxy-based caching are allowed as long as it is a general caching mechanism for performance that caches other internet traffic as well, and not just Cesium Data Output." (https://cesium.com/legal/terms-of-service/, section 2.2.2).

## Google Photorealistic 3D Tiles (Map Tiles API)

Shape quality: photogrammetric meshes, so the KSFO tower's flare would appear as captured; buildings are not separate objects.

Access and sessions: "Access tiles by providing a root tileset URL to a compatible 3D Tiles renderer (like CesiumJS) and ensure the renderer supports copyright attribution. A single root tileset request allows for at least three hours of tile requests before requiring a new request." (https://developers.google.com/maps/documentation/tile/3d-tiles). Billing account and API key are required.

Quotas: "Photorealistic 3D Tiles Maximum 10,000 root tileset queries per day. This is calculated as the sum of all requests for all applications using the credentials of the same project. Timed session tokens allow for up to three hours of renderer tile requests from a single root tileset request. Unlimited renderer-originating tile requests per day." and "Rate limit is 12,000 queries per minute for the tile renderer." (https://developers.google.com/maps/documentation/tile/usage-and-billing).

Price (Enterprise SKU "Map Tiles API: Photorealistic 3D Tiles C6E1-98B2-DBD0", per 1,000 root requests): free usage cap 1,000; then $6.00 up to 100,000, $5.10 to 500,000, $4.20 to 1,000,000, $3.30 to 5,000,000, $2.40 above (https://developers.google.com/maps/billing-and-pricing/pricing). Only the root tileset request is billed per the usage page.

Caching: "Cache or store Google Maps Content only as expressly permitted under the Google Maps Platform Service Specific Terms. Don't export, extract, or scrape Google Maps Content for use outside the Services. For example, don't pre-fetch, index, store, or redistribute Google Maps Content outside the Services" and "Don't create content based on Google Maps Content. For example, don't trace or digitize features from satellite imagery, build 3D or terrain models"

(https://developers.google.com/maps/documentation/tile/policies).

Mixing with other data: "You may overlay your own 3D objects on Photorealistic 3D Tiles as long as the 3D objects aren't extracted, traced, or otherwise derived by hand or machine from Photorealistic 3D Tiles." and, on combining with your own models, "you must clearly state in your UI attribution string or user flow which part of the scene originates from Google Maps data."

Attribution: "You must aggregate, sort, and display in a line, all attributions for displayed tiles; usually along the bottom of the rendering." and for CesiumJS "you need to enable `showCreditsOnScreen`" (same policies page). The policies summary also says "You must display the Google logo and attribution on maps".

Open-source fit: the app cannot ship the tiles or a key; each user (or the project, paying) supplies a billed key, and an offline cache is not allowed. Cesium ion also resells it ("Google's Photorealistic 3D Tiles are available in over 2,500 cities and 49 countries", https://cesium.com/platform/cesium-ion/content/), under ion Appendix B-2 (not quoted here).

Airport coverage: unmeasured (needs a billed key; Google's coverage page URL https://developers.google.com/maps/documentation/tile/coverage returned 404 on this date).

## Our own tiles from OSM (Simple 3D Buildings, OSM2World)

Spec: "we describe the volume of a building using two types of areas: 1) building outlines ( building =* ) for the most general area of a complex building and 2) building parts ( building:part =* ) to describe sections of the building, especially those with different height or other attributes." and "When a building has any building:part =* areas, the building outline is not considered for 3D rendering" (https://wiki.openstreetmap.org/wiki/Simple_3D_Buildings).

Roof keys (`roof:shape`, `roof:height`) are defined there too; a flared tower can only be approximated by stacked parts with `min_height` and roof shapes (`dome`, `pyramidal`, etc.).

Tag usage worldwide (taginfo, data until 2026-11-30/12-01; https://taginfo.openstreetmap.org/api/4/key/stats?key=...): `building` 715,734,072 objects; `height` 28,404,098; `roof:shape` 9,926,922; `building:part` 4,979,654; `roof:height` 591,973. So about 1.4% of building objects carry a roof shape (ratio of the two counts, computed here, not a per-building measure).

Tools: OSM2World: "Export 3D models to glTF, glb, obj, and pov", "Support for over 250 OpenStreetMap keys and tags", "Generate models at different levels of detail", "All code and assets are openly licensed." (https://osm2world.org/). glTF output would still need tiling into 3D Tiles (e.g. a 3D Tiles tiler); that step's tooling was not researched here. OSM Buildings (osmbuildings.org) returned only a stub page; not assessed.

ODbL: shipping or streaming generated tiles. ODbL 1.0: "Conveying does not include interaction with a user through a computer network, or creating and Using a Produced Work, where no transfer of a copy of the Database or a Derivative Database occurs." and "4.3 Notice for using output (Contents). Creating and Using a Produced Work does not require the notice in Section 4.2.

However, if you Publicly Use a Produced Work, You must include a notice associated with the Produced Work reasonably calculated to make any Person that uses, views, accesses, interacts with, or is otherwise exposed to the Produced Work aware that Content was obtained from the Database" (https://opendatacommons.org/licenses/odbl/1-0/).

OSMF guideline: "If the published result of your project is intended for the extraction of the original data, then it is a database and not a Produced Work. Otherwise it is a Produced Work. However, if you publish a produced work, the underlying database has to be published as well (or alternations to the original database as is the case of derived databases), according to section 4.6 of ODbL." and "Database dumps are usually not Produced Works"

(https://osmfoundation.org/wiki/Licence/Community_Guidelines/Produced_Work_-_Guideline). The guideline names images as usual Produced Works and does not settle 3D tiles carrying per-building attributes; the safe reading is to treat tiles that keep OSM tags as a Derivative Database (ODbL share-alike, offer the source extract) and in all cases show "© OpenStreetMap contributors".

## Government LoD2 city models

Netherlands, 3DBAG: "3DBAG by 3D geoinformation research group and 3DGI is licensed under CC BY 4.0 ... You are free to copy, distribute, and adapt the 3DBAG data, as long as you, give credit to the 3D geoinformation group and 3DGI, provide a link to this license, indicate if you made any changes to the data." and "We require that you use the credit “© 3DBAG by tudelft3d and 3DGI”.

In digital media you must also provide a link to this copyright page." and "If you integrate the 3DBAG data in a browsable electronic map, the credit should appear in the bottom right corner of the map." (https://docs.3dbag.nl/en/copyright/). Formats listed: webservices, GeoPackage, FlatGeobuf, CityJSON, Wavefront OBJ, IFC; its viewer streams 3D Tiles. LoD2.2 for all ~10 million NL buildings (cited paper title).

Germany, state LoD2 (AdV standard; CityGML). NRW: "Beim LoD2 erfolgt die Modellierung zusätzlich mit einer Standarddachform." and "Die 3D-Gebäudemodelle werden über Online-Verfahren kostenfrei und zur Nutzung ohne Einschränkungen oder Bedingungen bereitgestellt." with licence "Datenlizenz Deutschland – Zero – Version 2.0" (https://www.bezreg-koeln.nrw.de/geobasis-nrw/produkte-und-dienste/3d-gebaeudemodelle).

Hessen (EDDF): "Das 3D-Gebäudemodell Level of Detail 2 (LoD2) enthält die Zuordnung von standardisierten und generalisierten Dachformen" and "Eine kostenfreie Selbstentnahme des 3D-Gebäudemodells LOD2 ... wird im Downloadcenter von Geodaten online angeboten." Format "CityGML Version 1.0" (https://hvbg.hessen.de/sites/hvbg.hessen.de/files/2026-05/produktblatt_3d-gebaeudemodell-bf.pdf).

The Hessen licence text was not fetched (unverified; the state's open-data portal https://gds.hessen.de/ is the place to confirm). States that use dl-de/by-2.0 require: "the name of the provider, the annotation "Data licence Germany – attribution – Version 2.0" or "dl-de/by-2-0" referring to the licence text ... and a reference to the dataset (URI)." (https://www.govdata.de/dl-de/by-2-0). Standard roof forms only: a sculpted tower stays generalised.

Switzerland, swissBUILDINGS3D 3.0 Beta: "a dataset containing buildings as 3D-models including roof geometries and roof overhangs" with roofs "manually extracted in 3D, using the photogrammetric method" and EGID-structured data in cantons including ZH (https://www.swisstopo.admin.ch/en/landscape-model-swissbuildings3d-3-0-beta). Terms: "The free geodata and geoservices of swisstopo may be used, distributed and made accessible.

Furthermore, they may be enriched and processed and also used commercially. A reference to the source is mandatory." with credit "©swisstopo" (https://www.swisstopo.admin.ch/en/terms-of-use-free-geodata-and-geoservices).

Japan, PLATEAU: "PLATEAUが提供する3D都市モデルやソフトウェアはすべてCC BY4.0等のオープンライセンスを採用しており、ご自由にダウンロード等して頂けます。 商用利用も可能です。" and the models are offered under "公共データ利用規約（第1.0版）、CC BY4.0、ODC BY、ODbLの各種オープンライセンス" (https://www.mlit.go.jp/plateau/faq/). Ota-ku (Haneda) datasets exist for 2023 and 2025: "3D都市モデル（Project PLATEAU）大田区（2025年度）" (https://www.geospatial.jp/ckan/dataset/plateau-13111-ota-ku-2025). Whether its LoD2 extent includes the RJTT tower: unmeasured.

Cesium ion also lists "Japan 3D Buildings" ("23 Million individual 3D building models in Japan").

New York City: "This three-dimensional (3-D) building massing model of New York City is one of the many digital tools provided by the Office of Technology and Innovation." Downloads in GML, Multipatch and DGN; first published 2016, updated 2023-03-02 (https://catalog.data.gov/dataset/3-d-building-model).

TUM published a CityGML LoD2 conversion as open data (https://www.asg.ed.tum.de/en/gis/news/article/improved-virtual-3d-city-model-of-new-york-city-in-citygml-lod2-available-as-open-data). Licence: NYC Open Data terms not fetched (unverified). Coverage of the JFK tower: unmeasured.

Other US cities and a national US source: none found in this pass. No national US LoD2 building model was found; USGS 3DEP (below) is the nationwide raw input.

## Lidar and ML building heights

USGS 3DEP / The National Map: "Map services and data downloaded from The National Map are free and in the public domain. There are no restrictions; however, we request that the following acknowledgment statement of the originating agency be included" (https://www.usgs.gov/faqs/what-are-terms-uselicensing-map-services-and-data-national-map). Point clouds would let us fit roof shapes ourselves (heavy pipeline; no ready-made US LoD2 derived dataset was found).

Microsoft Global ML Building Footprints: "We have detected 1.4B buildings from Bing Maps imagery between 2014 and 2024" and "The data is freely available for download and use under CDLA Permissive 2.0." The 2026-11-12 update "Added 76K building footprints and 76K height estimates derived from Vexcel imagery" (https://github.com/microsoft/GlobalMLBuildingFootprints). Footprints plus one height: prisms, not shapes.

Overture buildings: schema has `height` ("Height of the building or part in meters"), `roof_shape`, `roof_direction`, and "Fields such as height and num_floors allow the three-dimensional shape to be approximated" (https://docs.overturemaps.org/schema/reference/buildings/building/). "The building_part dataset comes from a single source, OpenStreetMap." (https://docs.overturemaps.org/guides/buildings/). Licence: "Buildings ...

License for theme: ODbL © OpenStreetMap contributors." (https://docs.overturemaps.org/attribution/). No shape gain over OSM for towers.

## Commercial 3D

Cesium ion partner data: "Available Partner Data: Google Photorealistic 3D Tiles Google Maps 2D Tiles Bing Maps Aerial Imagery Vexcel 3D Cities" (https://cesium.com/platform/cesium-ion/content/). Vexcel: "Vexcel provides off-the-shelf 3D models for cities across the globe" ("60+ Cities at Scale"), "packaged in the 3D Tiles OGC Community Standard" (https://vexceldata.com/products/3d-cities/); price and licence by demo request only.

Maxar Precision3D (incl. former Vricon): maxar.com/precision3d now lands on Vantor's "Vivid Features" page (footprints, roads, land cover); a current Precision3D product page and licence were not found (unverified). Aerometrex: "Access world-leading 3D models for planning and advanced visualisation" (https://aerometrex.com.au/), licence not public. None of these publishes terms allowing redistribution in a free app; all are sales-negotiated.

## Hand-made landmark models

Sketchfab: purchased assets under the "editorial" licence "(a) cannot be used for any commercial or promotional use; (b) cannot be used to suggest sponsorship, affiliation, or association with any person, brand" (https://sketchfab.com/licenses). Free downloads carry a per-model Creative Commons licence chosen by the author. CC BY 4.0 lets us "Share — copy and redistribute the material in any medium or format for any purpose, even commercially.

Adapt — remix, transform, and build upon the material" under "Attribution — You must give appropriate credit , provide a link to the license, and indicate if changes were made" (https://creativecommons.org/licenses/by/4.0/). Shippable licences for a GPL/MIT-style app: CC0, CC BY, CC BY-SA (share-alike on the model only); not NC (TowerCab is free, but NC complicates redistribution by others) and not ND if we must re-scale or re-texture.

A survey of which towers exist on Sketchfab was not done (unmeasured). A model only replaces the OSM tower if we hide the OSM part(s) by element id via 3D Tiles styling.

## Coverage sample

OSM counts within 3 km of each airport reference point (Overpass API, 2026-12-01; ways and relations): buildings / `building:part` / `roof:shape` / with `height` or `building:levels`. Tower = an object tagged `aeroway=control_tower`, `building(:part)=control_tower` or a control `tower:type` within 5 km (a miss means not tagged so, not absent).

| Airport | OSM bldgs / parts / roof:shape / height | OSM tower tagged | Gov. LoD2 | Google 3D |
|---|---|---|---|---|
| KSFO | 4015 / 72 / 46 / 235 | none found by tag | none found | unmeasured |
| KOAK | 5324 / 6 / 0 / 16 | none found | none found | unmeasured |
| KSJC | 13467 / 350 / 37 / 5619 | query failed | none found | unmeasured |
| KLAX | 16469 / 60 / 135 / 16126 | "LAX Control Tower", 85.8 m, building=control_tower | none found | unmeasured |
| KJFK | 3052 / 0 / 10 / 2802 | none found | NYC 3-D Building Model (extent at JFK unmeasured) | unmeasured |
| KORD | 1183 / 13 / 11 / 91 | none found | none found | unmeasured |
| KATL | 1980 / 15 / 30 / 68 | "Atlanta Tower", 121 m | none found | unmeasured |
| KDFW | 296 / 371 / 156 / 417 | Center and East towers 80 m roof:shape=dome; West tower | none found | unmeasured |
| KDEN | 157 / 1 / 2 / 13 | one unnamed, 99 m | none found | unmeasured |
| KSEA | 10608 / 9 / 4 / 88 | "SeaTac Control Tower", 71 m | none found | unmeasured |
| EHAM | 1319 / 59 / 10 / 222 | "Controltower Schiphol West", 60 m | 3DBAG (nationwide) | unmeasured |
| EDDF | 2284 / 258 / 367 / 445 | node only | Hessen LoD2 (statewide) | unmeasured |
| LSZH | 4235 / 56 / 250 / 451 | none found | swissBUILDINGS3D (canton ZH listed) | unmeasured |
| RJTT | 3681 / 66 / 81 / 1165 | 東京国際空港管制塔, 140 m | PLATEAU Ota-ku (tower inclusion unmeasured) | unmeasured |
| EGLL | 3628 / 16 / 8 / 207 | query failed | none found | unmeasured |

## Summary

| Source | Shape quality | Coverage | Format | Licence; free OSS app may ship / stream | Cost | CesiumJS effort |
|---|---|---|---|---|---|---|
| Cesium OSM Buildings (today) | Flat prisms | Global | 3D Tiles via ion | ODbL data, ion ToS; stream only, no offline copy | Free ion tier | Done |
| Google Photorealistic 3D Tiles | Photogrammetric mesh, best shapes | "over 2,500 cities and 49 countries" (Cesium page); airports unmeasured | 3D Tiles | Google ToS; stream only with key, no caching or derived models, Google logo plus credits | 1,000 root requests free, then $6.00 per 1,000 down to $2.40 | Low (one tileset URL) |
| Own OSM tiles with roofs (OSM2World) | S3DB roofs where tagged; ~1.4% of buildings have roof:shape | Global, mapper-dependent | glTF, then tile to 3D Tiles | ODbL; may ship and stream with attribution, share-alike on the derived data | Free; build and hosting | High (pipeline, tiling, hosting) |
| 3DBAG | LoD2.2 roofs | Netherlands | CityJSON, OBJ, GPKG, 3D Tiles service | CC BY 4.0; ship and stream with credit | Free | Medium |
| German state LoD2 | Standard roof forms | Per state (NRW, Hessen confirmed) | CityGML | NRW dl-de/zero-2.0; Hessen free download, licence unverified; ship OK where open | Free | Medium-high (CityGML to 3D Tiles) |
| swissBUILDINGS3D 3.0 Beta | Photogrammetric roofs with overhangs | Switzerland | Per swisstopo download | swisstopo OGD; ship with "©swisstopo" | Free | Medium-high |
| PLATEAU | LoD1-LoD2 (some LoD3) | Participating Japanese municipalities | CityGML; 3D Tiles on ion | CC BY 4.0 etc.; ship with credit | Free | Medium |
| NYC 3-D Building Model | Massing; LoD2 per TUM conversion | NYC | GML, Multipatch, DGN | NYC Open Data, terms unverified | Free | Medium-high |
| USGS 3DEP lidar | Raw points, shapes only after our own reconstruction | US (extent per project) | LAZ / point clouds | Public domain; ship anything | Free | Very high |
| Microsoft / Overture heights | Prisms | Global | GeoJSON / GeoParquet | CDLA-Permissive 2.0 / ODbL; ship OK | Free | High, no shape gain |
| Vexcel, Maxar/Vantor, Aerometrex | Photogrammetric | Selected cities | 3D Tiles (Vexcel) | Negotiated; no public terms allowing a free app | Sales quote | Low once licensed |
| Hand-made tower models | Exact per landmark | One model per airport | glTF | CC0 / CC BY / CC BY-SA shippable with credit; not editorial | Free (or artist time) | Low per model (place glTF, hide OSM part) |

Recommendation: for the tower cab, the visible win is the tower itself. Hand-placed CC BY / CC0 glTF tower models (or our own) over OSM, with the OSM parts hidden by id, give the KSFO case directly and ship freely. Google 3D Tiles gives the best whole-scene shapes but only as a per-user, billed, stream-only opt-in with Google attribution. Government LoD2 (3DBAG, swissBUILDINGS3D, PLATEAU, German states) is a regional upgrade for roofs, not for sculpted towers.

# Map provider attribution requirements (TC3D-433)

Date: 2026-12-01. All quotes were fetched from each provider's own page on this date. Context: TowerCab 3D hides Cesium's on-screen credit display (`creditContainer` is a detached div) and lists credits only on an About tab.

## 1. Cesium ion

Source: Cesium ion Terms of Service, section 2.2.3 "Attribution" (major update August 20, 2025), https://cesium.com/legal/terms-of-service/

> 2.2.3 Attribution. You must give proper acknowledgment of the copyright(s), trademarks and other proprietary notices of Cesium, including at a minimum making the "Cesium ion" logo prominently viewable to users, including on displays of output generated with use of the Licensed Services.
>
> You shall not remove a copyright notice, disclaimer or other form of attribution from any part of the Licensed Services.
>
> Without limiting the foregoing, the "Cesium ion" logo must be prominently displayed on the main application window of Your Application except that, for mobile applications and for immersive media like VR applications, it will be sufficient for You to display the logo on a splash screen, about page or other location where users would reasonably be expected to see it.

Source: Cesium Content Usage and Attribution Guide, https://cesium.com/learn/ion/content-usage-and-attribution-guide/

> You must prominently display the Cesium ion logo in software or content you create with Cesium ion. Cesium's client software, including CesiumJS, Cesium for Unreal, Cesium for Unity, and Cesium for Omniverse, correctly displays the Cesium logo. [...] It's ok to adjust the placement and presentation of the Cesium logo, but 'prominent' means your users are more likely than not to see it.

> If your software or content includes assets from Cesium ion's Asset Depot, you must display their data attribution. Cesium's client software displays data attribution by default, usually behind a link labeled 'Data attribution.'

- What: the "Cesium ion" logo, plus the data attribution of every ion asset used.
- Where: the logo on the main application window (a desktop app is not one of the mobile/VR exceptions, so an About page alone does not qualify). Data attribution may sit behind a "Data attribution" link, as CesiumJS does by default.
- Logo vs text: logo for Cesium; text for data attribution.
- Cesium's built-in display: yes, the guide says CesiumJS "correctly displays the Cesium logo" and data attribution by default. Hiding the credit container removes both.

## 2. Bing Maps imagery through Cesium ion

Source: Cesium ion Appendix B-1, Bing Maps Content - Third Party Terms, https://cesium.com/legal/terms-for-bing/ (incorporating Microsoft's end-user terms):

> 2. Bing Maps Content may be used only to access and display maps and related information.

> [you may not] (e) Change, obscure, or minimize any logo, trademark, copyright or other notice of Microsoft or its suppliers, or digital watermarks in the Content; except that we may make alternative logo, trademark and copyright attribution requirements available for use with small maps or on small devices; if available you will find them at this URL: https://www.microsoft.com/en-us/maps/mobile-brand-guidelines.

Source: Cesium's Bing Maps Imagery asset page, https://cesium.com/platform/cesium-ion/content/bing-maps-imagery/

> Attribution CesiumJS and other Cesium clients automatically display attribution. Do not remove or modify it.

Source: Content Usage and Attribution Guide (link above):

> You may not combine Bing Maps assets provided by Cesium ion with non-Bing maps or with non-Bing imagery, including Google Photorealistic 3D Tiles. Bing Maps is being retired, but Cesium ion will provide access to it at least through September 2026.

- What: the Microsoft/Bing logo and the copyright notices that come with the imagery (CesiumJS draws these from the imagery metadata).
- Where/when: the terms do not name a location; they forbid changing, obscuring or minimizing the notices that come in the Content. Cesium's asset page says not to remove Cesium's automatic attribution. Hiding it is, on the plain wording, "obscuring" those notices.
- Ambiguous: the Microsoft clause does not say "on the map", it says not to obscure or minimize notices "in the Content". Moving them to an About tab is not addressed explicitly; it is at best "minimizing".
- Also note: the "September 2026" availability horizon has passed as of this note's date; check whether ion still serves Bing. The no-mixing rule with Google 3D Tiles also applies.

## 3. Google Map Tiles API / Photorealistic 3D Tiles

Source: Map Tiles API Policies (last updated 2026-11-09), https://developers.google.com/maps/documentation/tile/policies

> You must include clear Google Maps attribution when displaying content from Google Maps Platform APIs in your app or website. Attribution should take the form of the Google Maps logo whenever possible. In cases where space is limited, the text Google Maps is acceptable.

> Minimum logo height: 16dp Maximum logo height: 19dp Minimum logo clear space: 10dp on left, right and top, 5dp on the bottom

> When you use the Map Tiles API to display Google Maps using a third-party renderer, you must not overlap or obscure the Google logo with any other logo, such as the renderer's logo. [...] No logo may overlap or obscure the data attribution provided by the API response.

> Data returned from the Map Tiles API requires the display of attribution and copyright information from the appropriate metadata or viewport information requests. You should display this information, in full as provided in the appropriate location, usually the bottom right corner of the displayed set of tiles, or in the 3D renderer view. [...]
>
> If it's infeasible to display data attributions in full due to viewport size constraints, consider adding a hover-over or clickable UI element labeled "Data sources", which opens within the map window to provide attribution information.

> When Google provides third-party attribution, only including "Google Maps" or the Google logo is not proper attribution.

> For Photorealistic 3D Tiles, attribution data is returned in each tile request. You must aggregate, sort, and display in a line, all attributions for displayed tiles; usually along the bottom of the rendering.

> If you're using CesiumJS as your renderer, then to display attributions, you need to enable showCreditsOnScreen in your rendering HTML.

> When you use Google Maps data as a basemap while overlaying your own map data, you must ensure your audience fully understands which portion of the map visualization is attributed to Google and which portions are attributed to your own map data.

Source: Cesium ion Appendix B-2, Google Maps Content - Third Party Terms (applies when Google tiles come through ion), https://cesium.com/legal/terms-for-google/

> 2. Attribution. You will display all attribution that (i) Google provides through the Google Maps Content (including branding, logos, and copyright and trademark notices); or (ii) is specified in the documentation for Google Maps Content. You will not modify, obscure, or delete such attribution.

- What: the Google Maps logo (text "Google Maps" only if space is limited), plus the per-tile copyright strings, aggregated, sorted and shown in one line.
- Where/when: in the map/3D view while the tiles are shown, "usually along the bottom of the rendering". The only fallback offered is a "Data sources" control "which opens within the map window". A separate About tab does not meet this.
- Built-in display: yes. Google names `showCreditsOnScreen: true` as the CesiumJS mechanism, and the Cesium guide says Cesium clients show the Google Maps logo.
- Consequence of hiding: hiding them breaks "You will not modify, obscure, or delete such attribution" (ion B-2). Neither page found here names a specific penalty beyond the agreement's general terms. Not researched: the Google Maps Platform ToS termination clause.
- Wording note: Google now asks for "Google Maps" rather than "Google"; existing "Google" attributions are accepted "for now".

## 4. OpenStreetMap / ODbL

Source: OSMF Attribution Guidelines (adopted 2021-06-25; page revision 14786, edited 10 September 2026), https://osmfoundation.org/wiki/Licence/Attribution_Guidelines

> Attribution must be presented to anyone who uses, views, accesses, interacts with, or is otherwise exposed to the map or produced work. The attribution format should not require individuals to interact with the map or produced work to see the attribution. Attribution must be placed in the vicinity of the produced work or in a location where customarily attribution would be expected by the users of the produced work.

> Attribution must be to "OpenStreetMap". Attribution must also make it clear that the data is available under the Open Database License. This may be done by making the text "OpenStreetMap" a link to openstreetmap.org/copyright [...] The historical forms of attribution "© OpenStreetMap contributors" or "© OpenStreetMap" are acceptable.

> Interactive maps For a browsable map (e.g., embedded in a web page or application), the credit should typically appear in a corner of the map. While the lower right corner is traditional, any corner of the map is acceptable. Alternatively, the attribution may be placed adjacent to the map or on a splash screen or pop-up shown when a user starts the app, device, website, etc.
>
> You may use a mechanism to fade/collapse the attribution under certain conditions: [...] automatically after five seconds. [...]
>
> If the attribution has been collapsed, the user must still be able to find the licence information if they look for it, for example from an '(i)' button in the corner of the map or an 'About' option in a menu.

> If attribution is presented to the user upon application startup, it does not need to be presented to the user every time the user looks at or interacts with the application.

> Computer games and simulations For video or computer games, attribution can be provided either by a splash screen on application startup, in the game view, during gameplay, on the credits page, in the menu, or in another suitable location.

> Databases You must include attribution to OpenStreetMap and either the text of the ODbL or a link to it as part of the database, derivative database, or database as part of a collective database. You must include the notices in a location (such as a relevant directory) where users would be likely to look for it, such as a readme file, or within the data or metadata.

Source: Cesium OSM Buildings asset page, https://cesium.com/platform/cesium-ion/content/cesium-osm-buildings/

> You must include the following attribution in any application that uses Cesium OSM Buildings: © OpenStreetMap contributors. This attribution is automatically included when using this asset in Cesium software.

- What: text "OpenStreetMap" (or "© OpenStreetMap contributors") linked to openstreetmap.org/copyright.
- Where/when (rendered buildings): a corner of or next to the map, or a startup splash/pop-up that may fade after five seconds, with the licence still findable via an (i) button or About menu. An About tab alone fails the "should not require individuals to interact" safe-harbour rule.
- Ambiguous: a tower-cab simulator could be read as the "Computer games and simulations" case, which lists "the credits page, in the menu" as acceptable. The guideline does not define "simulation". Under that reading an About tab could qualify. Relying on it is a judgement call; the guideline itself says it is a safe harbour, not the minimum.
- Shipped ODbL data file: attribution plus the ODbL text or a link, placed in the file's directory (a README), or in the data or metadata.
- Built-in display: Cesium shows "© OpenStreetMap contributors" automatically for OSM Buildings.

## 5. Cesium World Terrain

Source: https://cesium.com/platform/cesium-ion/content/cesium-world-terrain/

> Cesium World Terrain includes these data sources, which will automatically be displayed in the attribution list when using Cesium software.

| Source | Attribution |
| --- | --- |
| NZ 8m Digital Elevation Model (2012) | LINZ - Land Information New Zealand |
| DEM of Australia derived from LiDAR 5 Metre Grid | Based on Geoscience Australia material |
| LIDAR Composite DTM - 1m & 2m | © Environment Agency copyright and/or database right 2015. All rights reserved. |
| Digital Elevation Model over Europe (EU-DEM) | Produced using Copernicus data and information funded by the European Union - EU-DEM layers |
| CGIAR SRTM | © CGIAR-CSI |
| GTOPO30, SRTM, and National Elevation Dataset (NED) | Data available from the U.S. Geological Survey |

- Where: governed by the ion terms (section 1). The data attribution may sit behind Cesium's "Data attribution" link; the ion logo must still be on the main window.
- Built-in display: yes, automatic.

## 6a. Overture Maps (places)

Source: https://docs.overturemaps.org/attribution/

> If you are the author of a publication or research report that uses Overture data, you may choose to add the following citation, including the date the data were accessed: Overture Maps Foundation, overturemaps.org.

> Places: Data from Meta. Available under CDLA Permissive 2.0. Data from Microsoft. Available under CDLA Permissive 2.0. [...] Data from Foursquare. Copyright 2024 Foursquare Labs, Inc. All rights reserved. Available under Apache 2.0. Foursquare data was transformed to the Overture schema. Changed: 2026-03-18. NOTICE.txt. Data from AllThePlaces. Available under CC0 1.0.

Source: CDLA-Permissive-2.0, https://cdla.dev/permissive-2-0/

> 2.1. A Data Recipient may share Data, with or without modifications, so long as the Data Recipient makes available the text of this agreement with the shared Data.

> 3.1. This agreement does not impose any restriction or obligations with respect to the use, modification, or sharing of Results.

- CDLA-P-2.0 needs no on-screen credit. If the data is shipped, the licence text has to ship with it.
- Ambiguous: the places theme also includes Foursquare data under Apache 2.0. Apache 2.0 needs its licence and NOTICE file to go with any redistribution, so shipping any Foursquare-sourced rows brings that duty with it. The Overture citation is optional ("may choose").

## 6b. FAA Digital Obstacle File

Source: DOF page, https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/dof/ (no licence or attribution statement found on the page).

Source: 17 U.S.C. section 105, https://www.law.cornell.edu/uscode/text/17/105

> Copyright protection under this title is not available for any work of the United States Government [...]

- No attribution required. Crediting "FAA Digital Obstacle File" on the About page is a courtesy. Unverified: whether the DOF ReadMe PDF carries its own disclaimer.

## Summary

| Provider | Required credit | Where | Logo or text | About tab only enough? | Cesium built-in credits satisfy? |
| --- | --- | --- | --- | --- | --- |
| Cesium ion | "Cesium ion" logo, plus each asset's data attribution | Logo on the main application window; data attribution may be behind a "Data attribution" link | Logo | No, for a desktop app (About page allowed only for mobile/VR) | Yes |
| Bing via ion | Microsoft logo and copyright notices carried in the imagery | Not specified; must not be changed, obscured or minimized | Logo and text | No (on the plain reading); location not stated explicitly | Yes ("Do not remove or modify it") |
| Google Map Tiles / Photorealistic 3D | Google Maps logo (16-19dp) plus per-tile copyrights aggregated in one line | In the 3D view while tiles show, usually along the bottom; fallback is a "Data sources" control within the map window | Logo, plus text | No | Yes, with `showCreditsOnScreen: true` |
| OSM (OSM Buildings) | "OpenStreetMap" / "© OpenStreetMap contributors", linked to /copyright | Map corner or adjacent, or a startup splash that may fade, with licence findable later | Text | No under the interactive-map safe harbour; ambiguously yes if read as a "simulation" | Yes (automatic for OSM Buildings) |
| OSM (shipped ODbL file) | OSM attribution plus ODbL text or link | README in the file's directory, or in the data or metadata | Text | N/A (file-level notice) | N/A |
| Cesium World Terrain | LINZ, Geoscience Australia, Environment Agency, Copernicus EU-DEM, CGIAR-CSI, USGS | As for ion data attribution | Text | No (ion logo rule still applies) | Yes |
| Overture places | None on screen; CDLA text with shared data (Apache 2.0 NOTICE for Foursquare rows) | Alongside redistributed data | Text | Yes (optional citation) | N/A |
| FAA DOF | None (US Government work) | N/A | N/A | Yes (courtesy only) | N/A |

The binding sources (Cesium ToS 2.2.3, Google policies and ion B-2, Microsoft clause (e)) need credits visible in the main view. CesiumJS's built-in on-screen credit display meets every one of them. Hiding `creditContainer` and listing credits on an About tab meets only the OSM simulation reading, Overture and FAA.

## Cesium ion "Upgrade for commercial use." credit

The ion server adds this credit (non-collapsible, linking https://cesium.com/pricing/) to assets streamed on a Community (free) account. No Cesium page documents it, so which tiers get it rests on staff statements and the pricing page, not on a published rule.

### Which tiers get it

Pricing page (https://cesium.com/platform/cesium-ion/pricing/) lists the Community plan as:

> Free (individual) [...] For individual projects and evaluation. Personal and non-commercial use

Commercial, Premium and Custom are listed with "Commercial use within your organization". A Cesium Team member wrote about this text (https://community.cesium.com/t/credit-cesium-on-about-page/47065, post 3):

> "Upgrade for commercial use" : I believe this text is part of the credit that Cesium ion serves for Community (free) accounts rather than something you control separately [...] and I think it's tied to the plan rather than the logo.

- Unverified: that every paid tier drops it. Staff call it tied to the plan, but with "I believe", and no Cesium page says so. No account setting or token scope that removes it is documented anywhere.
- An app that calls no ion service shows no ion credits. A 2019 forum reply (https://community.cesium.com/t/8773) says "If you turn off all ion services, the message should disappear." Cesium staff confirmed this in 2025 (https://community.cesium.com/t/38283, post 4): "the ion logo should only be displayed when using data from ion".

### Must it stay on screen?

ToS 2.2.3 (https://cesium.com/legal/terms-of-service/):

> You shall not remove a copyright notice, disclaimer or other form of attribution from any part of the Licensed Services. Without limiting the foregoing, the "Cesium ion" logo must be prominently displayed on the main application window of Your Application [...]

- The ToS, the attribution guide (https://cesium.com/learn/ion/content-usage-and-attribution-guide/) and the pricing FAQ never name this credit. They do not say whether it counts as an "attribution" or "disclaimer" under 2.2.3, and they say nothing about collapsing it.
- On the plain reading, it is served as part of the Licensed Services' attribution, so the ban on removing "other form of attribution" plausibly covers it. Moving it into the collapsed list is not removal, so the text neither clearly allows nor clearly forbids that.
- The guide allows some placement freedom for the logo: "It's ok to adjust the placement and presentation of the Cesium logo, but "prominent" means your users are more likely than not to see it."
- Cesium staff on the forum read it more strictly (thread 47065, post 3): "you can adjust placement and styling as long as the credits stay visible during normal use." That is a forum reading about the credits as a whole, not a contract term.

### Is a free, open-source app allowed on Community?

Pricing FAQ, "When do I need a paid account with a commercial license?" (https://cesium.com/platform/cesium-ion/pricing/):

> If your company currently makes more than $50K in annual gross revenues or has raised funds in excess of $50K, or If you are working on a government project, or If you are working on funded educational research, or If you exceed the usage limits of the free community account

> The free community account can be used for Non-commercial personal projects, or Exploratory commercial or government development [...] or Unfunded educational activities

- In TowerCab 3D each user uses their own token, so the ion account holder is the individual controller. A hobby VATSIM controller with no revenue meets none of the paid-account triggers. "Non-commercial personal projects" covers them on the plain reading.
- The terms do not address an open-source distributor whose users bring their own tokens, and they do not say whether VATSIM counts as personal use. The ToS has no definition of "commercial".
- The ToS sublicensing note covers "your own solution that you make commercially available to other organizations". A free app in which each user holds their own ion account falls outside that note.
- Cesium staff answered the general question in https://community.cesium.com/t/21212, post 7: "If you are using the basemap from Cesium ion and your app is for commercial use, then yes [a subscription applies]."

### Staff statements about removing it

- Thread 47065, post 3 (quoted above): staff did not say it may be dropped. They described it as plan-bound and outside the developer's control.
- Thread 8773: the only removal route given is to stop using ion services.
- No staff statement anywhere permits hiding it while still on a Community account.

### Open-source or non-profit programme

- None is published. The pricing page and FAQ list no open-source, non-profit or hobby tier, and no special token arrangement.
- The FAQ offers only "If you are not sure if you need a free or paid account, contact our sales team." Unfunded educational use is the only carve-out named.
- The alternative is to fetch no ion assets at all (self-hosted terrain and imagery, `baseLayer: false`, `geocoder: false`, per thread 38283). Then no ion credit appears.

### Recommendation

Leave the credit on screen as CesiumJS shows it (`collapsible: false`). Collapsing it is not clearly forbidden, but it falls within the 2.2.3 ban on removing attribution on the plain reading, and Cesium staff read the credits as "visible during normal use". Users who move to a paid plan are expected to lose it, based on a staff belief, not a documented rule.

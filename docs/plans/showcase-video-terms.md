# Terms for a showcase video: what may be shown

Read on 2026-12-29. "Page says" is quoted from the source; "Conclusion" is my reading, not legal advice. Case judged: about 90 seconds of screen recordings of a free desktop app, on YouTube, linked in release notes, no advertising income.

## Verdicts

| Question | Verdict |
| --- | --- |
| 1. Bing imagery through Cesium ion | **Not stated** for online video. Cesium allows it; no Microsoft page read gives permission. Do not publish without a written yes. |
| 2. Cesium World Terrain, Cesium OSM Buildings, OpenStreetMap | **Allowed with credit** |
| 3. FSLTL models and liveries | Video: **not stated**. Use outside FSLTL and conversion: **not allowed** without permission per model. Leave them out. |
| 4. Music | **Allowed with credit** (or without, by track): five sources below |
| 5. Other imagery the app offers | Google only: **allowed with credit up to 30 seconds**, so **not allowed** for a 90-second video |

## What the app draws

- **Imagery:** starts on Bing Maps Aerial through Cesium ion, asset 2 (`createBingLayer` in `src/renderer/hooks/useImageryProvider.ts`; default `provider: 'cesium'` in `src/renderer/types/settings.ts`). It is not fetched with a Microsoft key.
- **Only other choice:** Google 2D satellite, straight from Google's Map Tiles API with the user's own key.
- **Terrain:** Cesium World Terrain (`useCesiumViewer.ts`). **Buildings:** Cesium OSM Buildings (`createOsmBuildingsAsync` in `CesiumViewer.tsx`), plus the project's own scenery models.
- **Aircraft:** built-in models from Flightradar24/fr24-3d-models (GPL-2.0), and FSLTL or AIG models converted from the user's simulator install.
- **Credits on screen:** a strip at the bottom right of the main view with the Cesium ion logo, ion's on-screen notices, "© OpenStreetMap contributors", Google's logo and copyright line when Google is on, and a "Data attribution" link. Insets show none.

## 1. Bing Maps imagery: not stated

### Cesium's layer: allowed with credit

- [Content Usage and Attribution Guide](https://cesium.com/learn/ion/content-usage-and-attribution-guide/) (undated, © 2026). Page says: "You may also create and publish renderings of your projects, such as videos, that include assets provided by Cesium ion. Some third-party data providers limit the use of renderings that include their data."
- [Cesium ion Terms of Service](https://cesium.com/legal/terms-of-service/), section 14 (major update 2025-08-20, minor 2025-08-27). Page says: "Cesium grants You a non-exclusive, non-transferable, worldwide license (a) during the Term of this SaaS MLA to integrate images and videos of Licensed Services into Promotional Materials".

  It goes on: "(b) to distribute and display Integrated Promotional Materials internally within Your organization and externally to third parties in perpetuity."
- Section 2.4 makes the user "responsible for ensuring Your compliance with such Third Party Terms", so Cesium's yes does not settle Microsoft's part.
- **Credit.** The guide says: "If you create static content like images or videos with Cesium ion Asset Depot assets, you must ensure the attribution details are visible; just showing the static \"Data attribution\" link text is insufficient."

  It accepts showing attribution at all times or listing "attribution details at the end of a video". It also asks for the Cesium ion logo, "prominently".

### Microsoft's layer: no permission found for this case

- [Appendix B-1, Bing Maps Content](https://cesium.com/legal/terms-for-bing/) (2025-08-20) binds ion users to Microsoft's end-user terms. Page says: "Bing Maps Content may be used only to access and display maps and related information."

  It bars "Use Content, including geocodes, other than in conjunction with the Application", and ends: "All rights [...] not specifically granted [...] are reserved by Microsoft and its suppliers." It does not mention video.
- [Bing Maps Broadcast Terms](https://www.bingmapsportal.com/terms/BroadcastTerms) (May 2018) is the one Microsoft page found that covers video. Page says media with the imagery "may be: a) recorded, distributed and redistributed online as part of television broadcasts and b) stored and distributed offline for television broadcast purposes only".

  And: "Additional rights may only be obtained by written agreement with Microsoft." It applies to holders of Microsoft's own broadcast key.
- [Bing Maps Print Rights](https://www.bingmapsportal.com/terms/PrintRights) (undated) covers screen shots: "You and your end users may print, save or use screen shots of the Content of the type 'Road Map', 'Aerial', and 'Streetside'". Video is not mentioned.

  With a paid licence, "use in an advertisement or press article about Company products" is a listed commercial purpose. Without one: "Prints may only be used for your personal and non-commercial use."

  Both groups may not "Alter a screen shot in any way except to resize the screen shot".
- [Bing Maps End User Terms](https://www.microsoft.com/en-us/maps/bing-maps/product/enduserterms) (2021-11-01), section 3(b), for the Bing Maps web services: "You may not modify, copy, distribute, transmit, display, perform, reproduce, publish [...] without the prior written approval from Microsoft."

  Whether this page binds ion users is unclear: the link Appendix B-1 gives now opens the Platform APIs terms (2024-04-01) instead.
- [Use of Microsoft copyrighted content](https://www.microsoft.com/en-us/legal/intellectualproperty/copyright/permissions) (undated) allows product screenshots "in videos", but not "screenshots that contain third-party content", and sends maps elsewhere: "Visit Bing Maps for information on licensing arrangements".

### Conclusion

- **May it be shown?** Cesium says yes. The Microsoft pages read give no right for an online video outside television, and reserve what they do not grant. Treat it as no until someone answers in writing.
- **Promotional or commercial?** No page defines either word. Cesium's own section 14 calls this kind of video "Promotional Materials". A showcase of a product for a release is best treated as promotional, even with a free app and no income.
- **Clip length:** none stated by Cesium or Microsoft. The 30-second limit in circulation is Google's (section 5).
- **Credit if permission comes:** the Bing logo and imagery copyright line unaltered on screen, and the full data attribution readable on screen or on an end card.
- **Who to ask:** Cesium sales or support first, as Bing's licensee; Microsoft at maplic@microsoft.com, an address the end-user terms give for map licensing. I did not test whether it is still read.
- **Bing is ending.** Cesium's guide says access runs "at least through September 2026", now past. A [Cesium staff post](https://community.cesium.com/t/bing-maps-end-of-life-timeline-in-cesium-ion/40002) (2025-04-15) gives 2028-06-30 as the latest possible end. I found no removal date.

## 2. Terrain, buildings and OpenStreetMap: allowed with credit

- **Terrain and buildings.** Both are "Cesium Global 3D Content" by [Appendix A](https://cesium.com/legal/cesium-global-3d-content-tos/) (2025-08-20, minor 2025-10-23), so the same two Cesium permissions apply: videos may be published, and promotional use is named. No clip length is stated.
- **Terrain sources.** The [Cesium World Terrain page](https://cesium.com/platform/cesium-ion/content/cesium-world-terrain/) (undated) lists credits by region. For the United States: "Data available from the U.S. Geological Survey"; for SRTM: "© CGIAR-CSI".
- **Buildings.** [Appendix B](https://cesium.com/legal/third-party-terms/) says: "Cesium OSM Buildings may include OpenStreetMap data which is provided under the Open Data Commons Open Database License (ODbL)".
- **OpenStreetMap.** [OSMF Attribution Guidelines](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines) (adopted 2021-06-25), "TV, film, or video productions".

  Page says: "For productions where an OpenStreetMap map is a major component of what is shown to users, the attribution should typically appear in a corner of the map, in addition to attribution in the end credits or description."

  Also: "When attributing via the end credits or the description, the URL to openstreetmap.org/copyright must be included." And: "As long as the credit is on screen long enough to be read, it does not have to remain in view".
- **Conclusion.** Record the main view with the credit strip visible and never crop it off, add an end card with the full list, and repeat it in the description. The guidelines make no split between commercial and non-commercial video.
- **Account.** Section 2.2 of the ion terms ties use to the plan. The [pricing page](https://cesium.com/platform/cesium-ion/pricing/) labels the free Community plan "Evaluation Only" and "Best for personal projects, education, and evaluating the platform." Check which plan records the video.

## 3. FSLTL models and liveries: leave them out

- **Source:** the COPYRIGHT entry of the FAQ on [fslivetrafficliveries.com](https://www.fslivetrafficliveries.com/) (undated, © 2026).

  "No elements of the FSLTL project, including but not limited to installer software, injector software, models and/or liveries, shall be uploaded or redistributed on any other site or media without the express permission of the FSLTL team."

  "FSLTL can grant no permission for their use outside of FSLTL with regard to these authorized model assets including modifications of the models themselves or conversions to other formats or uses."

  "Absent specific permission to do so per model, modification and conversion of the models included in FSLTL Base Models shall be considered prohibited."
- **Ownership.** The same FAQ says "FSLTL has full permissions for these models with the exception of FAIB", whose author they could not reach. FAIB made most of the Airbus narrow-body and Boeing 737, 747 and 767 models.
- **Repository.** [FSLiveTrafficLiveries/base](https://github.com/FSLiveTrafficLiveries/base) (pushed 2026-12-27, package 1.7.4) has no licence file, and its README says nothing on use.
- **Conclusion.** Pictures and video are not mentioned anywhere I read, and no credit wording is requested. But the footage would show converted models used outside FSLTL, which the text prohibits without permission per model.
- **Who to ask:** the FSLTL team on its [Discord](https://discord.gg/AqEz4mgGKd). By their own words they can answer only for models FSLTL made (listed: E170, E190, E75L); the rest belong to FAIB, TFS, FSPXAI, SBAI, UTT, OSP and others.
- **Beyond the video.** The same sentence covers the app's on-demand conversion of FSLTL models, not only the recording.
- **What can be shown instead:** the built-in models from [Flightradar24/fr24-3d-models](https://github.com/Flightradar24/fr24-3d-models) (GitHub reports GPL-2.0). The licence says: "The act of running the Program is not restricted, and the output from the Program is covered only if its contents constitute a work based on the Program (independent of having been made by running the Program)."

  Conclusion: allowed by my reading, since the GPL permits commercial use and I found nothing against showing the models; add a credit. The repository says nothing on video. Its README says it does not take airline liveries, so the aircraft will look plainer.

## 4. Music

No account was opened, nothing was bought, and no track was listened to: check mood and length by ear.

| Source | Price | Covers this video? | Content ID | Proof to keep |
| --- | --- | --- | --- | --- |
| [YouTube Audio Library](https://support.google.com/youtube/answer/3376882?hl=en) | Free | Yes, on YouTube. Credit only for Creative Commons tracks | "won't be claimed by a rights holder through the Content ID system" | Screenshot of the track's row with its licence type |
| [Scott Buckley](https://www.scottbuckley.com.au/library/using-this-music/) | Free with credit; web licence without credit [AUD 40 a track](https://www.scottbuckley.com.au/library/licensing/) | Yes, CC BY 4.0, "even for commercial use, as long as attribution is given" | Claims if the description has no credit when scanned | Track page saved as PDF, CC BY 4.0 text, the credit line |
| [Kevin MacLeod, incompetech](https://incompetech.com/music/royalty-free/faq.html) | Free with credit; paid licence without | Yes, CC BY 4.0: "for YouTube videos? Yes" | Music is registered; a missing credit can bring a claim, [released on dispute](https://incompetech.com/music/royalty-free/youtube-contentid.html) | Its FAQ asks for a print of the licence and of the track page |
| [Uppbeat](https://uppbeat.io/pricing) | Free tier with credit; Essentials USD 6.99 a month billed yearly | Yes for one person on their own channel, not paid advertising ([Basic License](https://uppbeat.io/uppbeat-basic-license)) | Possible; free users need the credit in the description, paid users safelist the channel | The generated credit, download record, licence as of that day |
| [Pixabay Music](https://pixabay.com/service/license-summary/) | Free, no credit needed | Yes, "for commercial or non-commercial purposes" ([terms](https://pixabay.com/service/terms/), 2026-10-20) | Possible: "Some contributors [...] register them with Content ID"; those tracks show a shield icon ([FAQ](https://pixabay.com/service/faq/)) | Licence certificate where offered, else track link and file name |

- **Scott Buckley's claim system:** the [release page](https://www.scottbuckley.com.au/library/copyright-claims-release/) says it "scans the description of videos using my music looking for a credit. If no credit is found, the system places a copyright claim on the video." Put the credit in before the first upload, even an unlisted one.
- **Use elsewhere:** YouTube's page confirms nothing for use off YouTube. If the same file may go on GitHub or a website, choose a CC BY track.
- **Conclusion:** Scott Buckley first, since his licence travels with the file; the YouTube Audio Library is safest against claims.

## 5. Other imagery

- **Google, as the app gets it: up to 30 seconds, with credit.** [Map Tiles API Policies](https://developers.google.com/maps/documentation/tile/policies) (updated 2026-12-19): "The promotional video must be no more than 30 seconds in length."

  It must also "be about the capabilities of your application(s)" and "be clearly marked, \"for promotional purposes only\"", keep the Google Maps logo and data credits, and come down on request.
- **Conclusion:** a 90-second video does not qualify. The limit is on the video, so 30 seconds of Google inside a longer one is not clearly allowed either.
- **A conflict to know:** Google's general [Geo Guidelines](https://about.google/brand-resource-center/products-and-services/geo-guidelines/) (undated) bar "Google Maps satellite view imagery" from "promotional films, advertisements or commercials". The Map Tiles policy is the specific one for this API.
- **A second risk:** the [Maps Platform terms](https://cloud.google.com/maps-platform/terms) (2026-08-26) bar use "with or near a non-Google Map". Whether OSM Buildings over Google imagery breaks this is not stated.
- **Not offered by the app today:**
  - [Sentinel-2](https://cesium.com/platform/cesium-ion/content/sentinel-2-imagery/) through ion is Cesium's own content, so section 2's permissions fit, but at 10 m it is too coarse for an airport.
  - NAIP aerial photos of the United States: the project's modelling README records them as public domain. USGS says of [The National Map](https://www.usgs.gov/faqs/what-are-terms-uselicensing-map-services-and-data-national-map): "free and in the public domain. There are no restrictions". It would need work in the app.

## Credits to print

For a video with ion terrain and buildings, built-in aircraft and a Scott Buckley track, at airports in the United States. Fill the brackets, and copy the full list from the app's "Data attribution" window for each place shown.

```text
Terrain and 3D buildings: Cesium ion, Cesium World Terrain, Cesium OSM Buildings - https://cesium.com
Terrain data: data available from the U.S. Geological Survey; © CGIAR-CSI
Buildings: © OpenStreetMap contributors, available under the Open Database License - https://www.openstreetmap.org/copyright
Imagery: [exact copyright line shown on screen, and any wording the permission asks for]
Aircraft models: FSLTL (FS Live Traffic Liveries) - https://www.fslivetrafficliveries.com
Aircraft models: Flightradar24/fr24-3d-models, from FlightGear and FGMEMBERS (GPL-2.0) - https://github.com/Flightradar24/fr24-3d-models
Tower cab interiors at KOAK, KSJC, KMRY, KSMF, KLAX and KSFO: DN, used with permission [keep only if shown]
Music: [Track Title] by Scott Buckley - released under CC-BY 4.0. www.scottbuckley.com.au
```

On screen as well: the Cesium ion logo and "© OpenStreetMap contributors" in the recorded strip, and an end card with the terrain, building and imagery lines.

## Decided

By the owner, on 2026-12-29, with these findings in hand:

- **Imagery:** the video shows Bing imagery, credited as section 1 says. No written permission is asked for.
- **Aircraft:** the owner has the FSLTL team's OK, so the app's conversion feature stays and the video shows FSLTL aircraft with credit. Section 3's "leave them out" does not hold.

By the orchestrator, open to the owner:

- **Music:** a Scott Buckley track with the credit in the description. The YouTube Audio Library is the fallback, if the video will live only on YouTube.

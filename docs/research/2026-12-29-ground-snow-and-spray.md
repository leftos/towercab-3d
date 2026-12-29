# Snow and standing water on airport ground, and what aircraft throw up

Sources for the TC3D-787 design. Labels: **tested** is a request made for this note, **stated** is what the linked page says, **derived** is arithmetic or judgement made here, **unconfirmed** is what no source settled.

## 1. Past weather reports

### aviationweather.gov

- **Request (tested):** `GET https://aviationweather.gov/api/data/metar?ids=KMSP&format=json&hours=24` returned a day of METARs and SPECIs, newest first. `ids` takes a comma list, `hours` is whole hours back, `date` is the end time. Formats: raw, decoded, json, geojson, xml, iwxxm ([OpenAPI file](https://aviationweather.gov/data/schema/openapi.yaml)).
- **Limits (stated):** up to the previous 30 days, 100 requests a minute, most endpoints return at most 400 entries, an undocumented parameter is an error, 204 means no data, and a custom user agent is asked for ([Data API](https://aviationweather.gov/data/api/)).
- **Browsers (stated and tested):** "Cross-origin resource sharing is not permitted at this time." A request with an `Origin` header came back with no `Access-Control-Allow-Origin`. The desktop host has to fetch it.
- **JSON fields (stated):** `obsTime`, `temp`, `dewp`, `wdir`, `wspd`, `visib`, `wxString`, `precip` (last hour), `pcp3hr`, `pcp6hr`, `pcp24hr` and `snow` (depth), all precipitation and depth in inches, plus `rawOb`.
- **Snow depth decoded (tested):** a KMSP report with `4/002` in its remarks came back with `"snow":2`. No field for `931` or `SNINCR` is in the schema; parse `rawOb` for those.
- **Batching:** six stations for 24 hours came back as 320 reports (tested), so one request holds about seven busy stations before the 400 cap (derived).

### Fallback: Iowa Environmental Mesonet

- **Request (tested):** `https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?station=ENGM&data=metar&hours=24&tz=Etc/UTC&format=onlycomma&report_type=3&report_type=4` returned raw METARs for Oslo, so it is not US only. Coverage of every world airport is unconfirmed.
- **Browsers (tested):** it answers `Access-Control-Allow-Origin: *`.
- **Limits (stated):** one request a second per address, 429 when exceeded, 503 under load; it also offers `p01i` and `snowdepth` columns ([help page](https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?help)).
- **US only, third choice (tested):** `https://api.weather.gov/stations/KMSP/observations` answers with `Access-Control-Allow-Origin: *`.

### VATSIM

- `metar.vatsim.net/<ICAO>` "Returns the current METARs"; its only query parameter is `format` ([VATSIM.dev](https://vatsim.dev/api/metar-api/get-metar/)). Adding `hours=24` still returned one report (tested). It sends `Access-Control-Allow-Origin: *` and allows ten minutes of caching.
- It offers nothing of the past. The host could only keep its own history from the moment it starts.

## 2. What a report says of snow on the ground

### United States remarks

From the [Federal Meteorological Handbook No. 1, 2019](https://www.icams-portal.gov/resources/ofcm/fmh/FMH1/fmh1_2019.pdf) unless linked otherwise. All come only from "designated stations", so a missing group never means bare ground.

| Group | Meaning | When |
| --- | --- | --- |
| `4/sss` | Total depth on the ground, whole inches; `4/021` is 21 in | 00, 06, 12, 18 UTC, when more than a trace lies |
| `SNINCR 2/10` | 2 in more in the past hour, 10 in on the ground | Next METAR after 1 in or more in an hour |
| `Prrrr` | Water equivalent since the last METAR, 0.01 in; `P0000` is less than 0.01 in | Hourly, left out when none fell |
| `6RRRR` | Water equivalent of 3 or 6 hours, 0.01 in; `60000` is a trace, `6////` not measurable | 3-hourly and 6-hourly |
| `7RRRR` | Water equivalent of 24 hours, 0.01 in | 12 UTC |
| `933RRR` | Water equivalent of the snow lying, 0.1 in | 18 UTC, at 2 in or more |
| `931nnn` | New snow in 6 hours, 0.1 in; `931037` is 3.7 in | 00, 06, 12, 18 UTC ([NASA TM-2014-218385](https://ntrs.nasa.gov/api/citations/20150000833/downloads/20150000833.pdf)) |

`931` does not appear in the 2019 handbook text; it is an NWS supplementary group. `6RRRR` and `Prrrr` overlap, so add up one or the other, never both.

### Intensity as a rate

- Rain: light up to 0.10 in/h (2.5 mm/h), moderate 0.11 to 0.30 in/h (to 7.6 mm/h), heavy above that ([FMH-1 table 8-1](https://www.icams-portal.gov/resources/ofcm/fmh/FMH1/fmh1_2019.pdf)).
- Snow, by visibility alone: light above 1/2 mile, moderate above 1/4 to 1/2 mile, heavy 1/4 mile or less (FMH-1 table 8-4). Whether other countries grade by the same visibility is unconfirmed.

### Runway state groups elsewhere

- ICAO says the state of the runway "has to be removed from the METAR by 4 November 2021" with the Global Reporting Format ([ICAO FAQ](https://www.icao.int/sites/default/files/SAM/Documents/GRF-Frequently-Asked-Questions_June-2021_1.0.pdf)).
- **Some still send it (tested):** Moscow UUEE carried `R24L/550336` in the current feed. London, Oslo, Zurich, Toronto and Sapporo did not, in the same 24 hours. Which other countries do is unconfirmed.
- The digits after the slash are deposit, extent, depth (two) and friction (two), from the [WMO Manual on Codes](https://www.metwatch.de/doc/pdf/WMO-306-ManualOnCodes_Vol_I1_AlphanumericCodes_2019.pdf):
  - Deposit: 0 clear and dry, 1 damp, 2 wet, 3 frost, 4 dry snow, 5 wet snow, 6 slush, 7 ice, 8 compacted snow, 9 frozen ruts.
  - Extent: 1 under 10%, 2 to 25%, 5 to 50%, 9 to 100%.
  - Depth: 00 under 1 mm, 01 to 90 in mm, 92 is 10 cm, then 5 cm steps to 98 (40 cm or more), 99 runway not operational.
  - Friction: 00 to 90 as hundredths, 91 poor to 95 good. `CLRD//` means contamination has gone, `R/SNOCLO` closed by snow.
- So `550336` reads wet snow on 26 to 50% of the runway, 3 mm deep, friction 0.36.

### Runway condition reports and NOTAMs

- The FAA form is `RWY 34 FICON 5/5/5 100 PCT WET PLOWED 50FT WID REMAINDER 4IN WET SN`, with snowbanks and berms in inches ([FAA examples](https://www.faa.gov/air_traffic/publications/atpubs/notam_html/appendix_a.html)). It would describe exactly what the picture needs.
- Access is not open: the FAA's NOTAM Management Service says to email it "to request access to the new NMS-API" ([NMS FAQ](https://www.faa.gov/about/initiatives/notam/faqs)). Terms, cost and use in a distributed app are unconfirmed.
- In Europe, SNOWTAMs are in the EUROCONTROL database, whose system interface is "available after signature of an EAD Agreement"; free EAD Basic is a consultation page ([EAD](https://www.eurocontrol.int/service/european-ais-database)).
- **Answer:** no open worldwide feed was found. The free machine-readable traces are the leftover METAR group and the US remarks.

## 3. Simple published models

### Water equivalent from a report without an amount

- Rasmussen and others define light, moderate and heavy snowfall as 0 to 1.0, 1.0 to 2.5 and above 2.5 mm/h of water, and find rate inversely proportional to visibility, with wide scatter ([Rasmussen 1999](https://journals.ametsoc.org/view/journals/apme/38/10/1520-0450_1999_038_1542_teosru_2.0.co_2.xml)).
- Formula: `S = 1.3 * C3 * Vt / Vis` in cm and seconds. Dry snow C3 = 0.017 g/cm2 and Vt = 100 cm/s; wet or rimed C3 = 0.072 and Vt = 200. The inputs are stated; the 1.3 is derived here from the paper's definitions, since the equation did not survive extraction.
- In practical units (derived): **dry `S = 0.8 / Vis`, wet `S = 6.7 / Vis`**, S in mm/h and Vis in km. Cap it, because fog also lowers visibility.
- At night the reported visibility is about twice the daytime one for the same snow; halve it first, or raise the intensity one step (stated).
- Warning from the paper: a visibility of 1 km can go with 0.05 to over 8 mm/h. A measured `P` or `6` group always wins.

### Depth of new snow

- **SNOW-17, NWS river forecasting:** density `rho = 0.05 + 0.0017 * (Ta + 15)^1.5` g/cm3 above -15 C, 0.05 at or below; depth in cm `H = 0.1 * P / rho`, P in mm of water ([Anderson 2006](https://www.weather.gov/media/owp/oh/hrl/docs/22snow17.pdf)).
- Snow-to-liquid ratio from it (derived): 0 C 6.7, -1 C 7.2, -3 C 8.3, -5 C 9.6, -10 C 14.5, -15 C 20.
- **NWS table, for comparison:** ratio 10 at 34 to 28 F, 15 at 27 to 20 F, 20 at 19 to 15 F, 30 at 14 to 10 F, 40 at 9 to 0 F ([NCEI table](https://www.ncei.noaa.gov/sites/default/files/2021-09/Estimating_the_Water_Equivalent_of_Snow.pdf)). A US climatology finds a mean of 13, not 10 ([Baxter 2005](https://journals.ametsoc.org/view/journals/wefo/20/5/waf856_1.xml)).
- Kuchera's `12 + 2 * (271.16 - Tmax)` (single slope below 271.16 K) needs the warmest temperature in the whole column, which a METAR lacks ([NOAA VLab](https://vlab.noaa.gov/web/forecast-guide/nwp-snow-accumulation-products)).

### Settling

- SNOW-17 per step: `rho2 = rho1 * ((e^(B*w) - 1) / (B*w)) * e^A`, w the water equivalent in cm, dt in hours, Ts the snow temperature (C).
- `B = 0.026 * dt * e^(0.08*Ts - 21*rho)` is compaction under its own weight; `A = 0.005 * c5 * dt * e^(0.10*Ts - 23*max(0, rho - 0.15))` is settling of fresh grains.
- **Two doubts in the source:** it prints c5 as 0 for dry snow, which would stop settling altogether, so 1 is assumed here, and 2 when wet; it lists a threshold of 0.15 and then says 0.20 fitted better.
- Result over 24 hours for 10 mm of water (derived): dry at -3 C keeps 90% of its depth, wet at 0 C keeps 83%. Over a one-day window settling is small next to the error in the snowfall.

### Melt

- **Degree-hours:** `M = Cm * (Ta - Tb)`, Tb about 0 C, Cm 1.8 to 3.7 mm per degree-day in rain-free weather ([USACE EM 1110-2-1406](https://pdhonline.com/courses/c299/ACE_EM_1110-2-1406.pdf)). That is 0.075 to 0.154 mm per degree-hour (derived).
- Its table 6-1 cases, in/F per day: 0.040 under cloud, 0.046 fresh snow in sun, 0.068 old snow in sun, 0.163 light rain with wind, 0.180 heavy rain with wind.
- **Rain on snow:** heat of the rain alone `0.0125 * Tr * Pr` mm; the whole, for open or partly forested ground, `M = (1.33 + 0.239*k*v + 0.0126*Pr) * Ta + 2.3` mm/day, v in km/h, Pr in mm/day, k = 1 on an open plain.
- The rain's own heat is small: 10 mm at 5 C melts 0.6 mm of water equivalent (derived). Wind and damp air do the melting.

### How much ground a depth covers

- `f = tanh(h / (2.5 * z0 * (rho / 100)^1.6))`, h in m, z0 = 0.01 m, rho in kg/m3 ([Niu and Yang 2007](https://doi.org/10.1029/2007jd008674)).
- For fresh snow (derived): 1 cm covers 38%, 2 cm 66%, 5 cm 96%. Old dense snow covers less at the same depth, which is the patchy look of a thaw. It was fitted to large river basins, so it is a shape to borrow, not a measurement of an airfield.

### Water on pavement

- **Gallaway:** `d = 0.01485 * T^0.11 * L^0.43 * I^0.59 * S^-0.42 - T`; d and texture depth T in mm, drainage length L in m, rain I in mm/h, slope S in m/m. The original is 0.00338 in inches and feet ([FHWA-RD-75-11](https://rosap.ntl.bts.gov/view/dot/41846/dot_41846_DS1.pdf)); the metric constant was checked by conversion.
- For L = 22.5 m, S = 1.5% (derived; both assumed values):

| Rain mm/h | d, T = 0.5 mm | d, T = 1.0 mm |
| --- | --- | --- |
| 2.5 | 0.03 mm | below the texture |
| 7.6 | 0.5 mm | 0.1 mm |
| 25 | 1.6 mm | 1.2 mm |
| 50 | 2.6 mm | 2.3 mm |

- EASA (CS-25 Amendment 2 text, an old edition; the current one was not compared) calls it standing water only above 3 mm; 3 mm or less is "wet" ([AMC 25.1591](https://www.easa.europa.eu/en/downloads/1565/en)). So a drained runway is shiny but rarely flooded even in heavy rain; standing water belongs in ruts, low spots and blocked edges.
- **Drying:** 5 minutes of run-off, then 31.6 minutes on average, 5 to 60 in all ([Harwood 1988, TRR 1172](https://onlinepubs.trb.org/Onlinepubs/trr/1988/1172/1172-004.pdf)).
- Its corrections, in minutes: below 67.5 F +3.7, above 82.5 F -3.0; humidity below 50% -4.5, above 82.5% +6.1; night or overcast +11.6, partly cloudy +5.6, clear -17.2; no wind +11.6, wind -11.6 (only where the sun figure is positive); asphalt +3.9, concrete -3.9.
- Drying waits while the dew point is within 2 F of the temperature. The tests ran at 60 to 90 F, so winter drying is an extrapolation.

## 4. What aircraft throw up

### Water and slush from the tyres

- **Where it goes:** most water leaves as a plume to each side; the "bow wave" ahead and "rooster tail" behind hold "much less water than the side plume" ([NASA TP-2718](https://ntrs.nasa.gov/api/citations/19870015025/downloads/19870015025.pdf)). Two wheels side by side also merge their inner waves into one straight centre plume ([NLR-TP-2001-204](https://reports.nlr.nl/server/api/core/bitstreams/42df8ba4-7e2a-41cf-a015-64de2d86d0ad/content)).
- **Angle at the tyre:** 43 degrees up from the horizontal seen from behind, and 11 degrees forward, unchanged by speed, load or depth over the tests, which ran at 40 to 80 ft/s (24 to 47 kt). Water left the footprint at about 66 ft/s at a tyre speed of 40 ft/s (NASA).
- **Height and time:** NASA's figure 11 has the 40 ft/s plume topping out near 2 m, about 3 m to the side, and landing within a second (read off the drawing). It "hovers" near the top.
- **Angle of the whole plume:** EASA gives "generally between 10 and 20 degrees", varying considerably with speed and depth. The two figures measure different things, so use 43 degrees at the wheel and a shallow plume behind it. This reading is derived.
- **Bow wave:** about 40 degrees at low speed, about 20 near the hydroplaning speed, and gone above it (NLR).
- **Hydroplaning speed:** `9 * sqrt(psi)` knots ([NASA, Horne](https://ntrs.nasa.gov/api/citations/19650025611/downloads/19650025611.pdf)). A 200 psi tyre gives 127 kt (derived).
- **When it starts:** no source gives one starting speed. NASA got strong spray at 24 kt in 15 mm of water, but "very little measurable spray" at 7.6 mm. NLR shows full nose and main gear plumes on a Citation at 80 kt. Fading in from about 20 to 30 kt is a design choice.
- **Fine mist off a merely wet runway:** no figure found; unconfirmed.
- **Nose and main gear:** the same plume per gear, the main gear's looking denser from the side because left and right overlap (NLR). On a bogie the leading wheels do most of it: true of dry snow by EASA, assumed here for water.

### Dry snow

- Tyres throw little: "the snow spray coming from the tyres is limited", and its speed and density are "much lower than" those of water spray ([AMC 25.1591](https://www.easa.europa.eu/en/downloads/1565/en)). The big white clouds are the engines' work.
- **What is loose enough:** dry snow starts to drift at a 10 m wind of 7.7 m/s on average (4 to 11), wet snow at 9.9 (7 to 14). For dry snow `U = 9.43 + 0.18*T + 0.0033*T^2` m/s, T in C ([Li and Pomeroy 1997](https://journals.ametsoc.org/view/journals/apme/36/3/1520-0450_1997_036_0205_eotwsf_2.0.co_2.xml)). Almost none moves after air above 5 C.
- The FAA agrees: dry snow on cold pavement "may be blown off by wind or airplane operations", wet snow "cannot be blown off the pavement" ([AC 150/5200-30D](https://www.faa.gov/documentLibrary/media/Advisory_Circular/150-5200-30D-chg-2-consolidated.pdf)).

### How far the engines reach

Boeing's still-air contours for the 737 MAX, read off the drawings, measured from the tail ([D6-38A004 section 6.1](https://www.boeing.com/content/dam/boeing/v2/airports/acaps/737MAX_RevK.pdf)):

| Thrust | 50 mph (22 m/s) | 35 mph (16 m/s) |
| --- | --- | --- |
| Idle | a few metres | about 20 m |
| Breakaway, one engine, 737-7 | about 25 m | about 50 m |
| Takeoff | 226 m | 336 m |

- The takeoff wake is roughly 10 to 15 m high at 135 m behind the tail. These are for an aircraft standing still, which Boeing calls conservative; crosswind carries the whole shape sideways.
- 16 m/s is twice the drifting threshold, so loose snow moves beyond even these lengths (derived).
- **How thick it gets:** at JFK in 1982 a commuter aircraft flew into a whiteout in the snow blown by a 747 turning off a taxiway 375 ft from the runway centreline ([NTSB NYC82FA021](https://data.ntsb.gov/carol-repgen/api/Aviation/ReportMain/GenerateNewestReport/71178/pdf)).
- A 2026 video of a Boeing 717 takeoff is described as a plume that "briefly swallowed the aircraft", fed by loose powder along the runway shoulders ([press report](https://monroecountyreporter.com/2026/01/18/delta-boeing-717-sends-towering-snow-plume-across-runway-during-winter-takeoff-at-rochester-airport/)). This also fits a cleared runway: the snow comes from the edges.
- Measured height, spread and lifetime of these clouds: none found; unconfirmed. Tune from video.

### Reverse thrust

- Boeing 737: "By 60 knots, start movement of the reverse thrust levers to be at the reverse idle detent before taxi speed", then stow ([FCOM in an NTSB docket](https://data.ntsb.gov/Docket/Document/docBLOB?FileExtension=.PDF&FileName=Attachment+9+-+Flight+Crew+Operations+Manual+-+Landing+Roll+Procedure-Master.PDF&ID=40452650)).
- Airbus A320 family: idle reverse at 70 kt, kept to taxi speed, then stowed. Full reverse is a must on a contaminated runway, while idle is allowed on a dry or wet one ([Hong Kong AAIA 04-2022](https://www.tlb.gov.hk/aaia/doc/Investigation%20Report%2004_2022.pdf)).
- Reverse kept "below 60 knots on powdery snow can result in the loss of forward visibility" (operator manual quoted in [KNKT 17.02.06.04](https://knkt.go.id/Repo/Files/Laporan/Penerbangan/2017/PK-GNK%20Preliminary%20Report.pdf)). So the cloud overtakes the aircraft as it slows.

## 5. How cleared pavement looks

- **Goal:** the whole primary runway bare. When snow falls faster than that allows, the centre first, "generally 100'" (30 m) wide for transport aircraft ([AC 150/5200-30D 4.2.2](https://www.faa.gov/documentLibrary/media/Advisory_Circular/150-5200-30D-chg-2-consolidated.pdf)).
- **Order of areas:** primary runway with its turnoffs and the taxiways to the terminal, parts of the ramp and emergency roads; then the rest. High-speed turnoffs get the same care as runways.
- **Method:** brooms while it is thin, then ploughs in echelon pushing one windrow, which a rotary plough casts over the edge lights. In calm wind the first pass runs from the centreline outward; in a crosswind they work across from the upwind side (figures 4-3 to 4-5).
- **Banks (figure 4-1, limits):** 6 in (0.15 m) at the edge lights, then rising. For design groups III and IV to 1 m at 10 m out and 3 m at 21 m; for V and VI to 1 m at 15 m and 4.2 m at 34 m.
- **Rhythm:** busy US airports should clear an inch from the priority areas in half an hour (table 1-1). Arlanda sweeps runway and taxiways every 25 to 60 minutes, 8 to 12 minutes for a runway, with 8 to 10 machines in formation ([Arlanda snow plan](https://www.swedavia.net/globalassets/dokument/arlanda/operations-dokument/airside-snowplan-arn-eng.pdf)).
- **Edges come later:** Oslo's phase 1 is the runway in use, its taxiways and only some exits; edge lights, shoulders, other exits and banks are phase 2, signs and safety areas phase 3. The full 45 m is always cleared; sweepers are 5.5 and 7.5 m wide ([Oslo snow plan](https://partner.avinor.no/siteassets/flyside/oslo-lufthavn/snow-plan/vd00929-plasstjeneste---vinterdrift---snow-plan-v2.2.pdf)).
- **Contrast:** albedo of fresh snow 0.75 to 0.95, old snow 0.4 to 0.7, asphalt 0.05 to 0.2, concrete 0.1 to 0.35, grass 0.16 to 0.26 ([Jacobson, Stanford](https://web.stanford.edu/group/efmh/jacobson/FAMbook/Chap10.pdf)). Fresh snow beside asphalt is thus roughly 4 to 19 times brighter (derived).
- No source describes the leftover look (streaks along the sweep, white in grooves and joints, dusting between passes). Check it against photographs.

## 6. Drawing it

### Snow cover and wet ground

- **Mask:** snow amount is sky exposure times slope, `cos(angle to up) + noise` with noise 0 to 0.4, zero for faces turned down; exposure comes from a depth map seen from above; the normal is roughened by noise, more for the highlight than the diffuse ([Real-time Rendering of Accumulated Snow](https://ep.liu.se/ecp/013/007/ecp01307.pdf)).
- **Edge melt:** compare the covered fraction from section 3 with a noise value per ground point, so thin snow breaks into patches as it melts (derived).
- **Sparkle:** a jittered grid whose cell grows in steps with distance; 2.4 ms on a PlayStation 3 at 720p, tiny on later cards ([Wang and Bowles 2016](https://doi.org/10.2312/sre.20161209)). At 100 to 2,000 m single glints are far below a pixel, so it can be left out (derived).
- **Wet ground:** `diffuse *= mix(1.0, mix(1.0, 0.2, porosity), wet)` and raise the gloss; worn asphalt of albedo 0.12 becomes 0.08 ([Lagarde](https://seblagarde.wordpress.com/2013/04/14/water-drop-3b-physically-based-wet-surfaces/)).
- **X-Plane 12** puts patches of packed snow on ramps rather than fresh white, because a ramp "will be soon be plowed", and lets snow build and melt only slowly ([Laminar](https://developer.x-plane.com/article/x-plane-12-flight-model-report/)).

### Plumes

- **Microsoft Flight Simulator** ships separate wheel effects for wet, snow and dust in up to three aircraft sizes, started per wheel contact point ([SDK](https://docs.flightsimulator.com/html/Content%5FConfiguration/VisualEffects/Visual_Effects_Landing_Templates.htm)).
- **Soft particles:** fade a sprite's alpha by the gap between it and the scene depth, which removes the hard line at the ground ([NVIDIA](https://developer.download.nvidia.com/whitepapers/2007/SDK10/SoftParticles_hi.pdf)).
- **Overdraw:** draw particles to a target of half size or less against a shrunken depth buffer, then upsample ([GPU Gems 3, chapter 23](https://developer.nvidia.com/gpugems/gpugems3/part-iv-image-effects/chapter-23-high-speed-screen-particles)).
- **Analytic volume:** fog in a sphere has a closed form that stops at the scene depth, with no marching ([Quilez](https://iquilezles.org/articles/spheredensity/)). Scaling space makes it an ellipsoid (derived).
- **Fit to distance (derived):** at 1,000 m with a 60 degree view 1,080 pixels high, 1 m is about 1 pixel. A 2 m tyre plume is 2 pixels; an engine cloud 15 m high and 200 m long is a clear shape. Detail pays only near the tower or zoomed in.

### What CesiumJS offers

Read in the 1.148.1 source on `main`; the project's own version may differ.

| Means | Good for | Limits |
| --- | --- | --- |
| `PostProcessStage` | Snow and wet ground; colour and depth textures, `textureScale` for a smaller target | Runs after translucent drawing, so it paints over plumes unless it excludes them; no normals, which must come from depth |
| `ParticleSystem` | A quick trial | Each particle is a JavaScript object and a billboard, updated on the CPU every frame; no soft fade in the billboard shader |
| `Primitive` with an `Appearance` | Plumes with own GLSL (`fragmentShaderSource` is public) | Soft fade reads `czm_globeDepthTexture`, which holds the globe and 3D Tiles only, not aircraft models |
| `CustomShader` | Snow on tiles or a model | Takes 3D Tiles, `Model` and voxels, not globe terrain |
| `GroundPrimitive` | Simple decals on terrain or tiles | "not meant for precisely mapping textures to terrain"; limited to five geometry types |
| `DrawCommand` | Full control, instancing | Private: staff say it may change "without warning" |

- Sources: [PostProcessStage](https://github.com/CesiumGS/cesium/blob/main/packages/engine/Source/Scene/PostProcessStage.js), [Scene](https://github.com/CesiumGS/cesium/blob/main/packages/engine/Source/Scene/Scene.js), [ParticleSystem](https://github.com/CesiumGS/cesium/blob/main/packages/engine/Source/Scene/ParticleSystem.js).
- Also: [AutomaticUniforms](https://github.com/CesiumGS/cesium/blob/main/packages/engine/Source/Renderer/AutomaticUniforms.js), [GroundPrimitive](https://github.com/CesiumGS/cesium/blob/main/packages/engine/Source/Scene/GroundPrimitive.js).
- More: [CustomShader guide](https://github.com/CesiumGS/cesium/blob/main/Documentation/CustomShaderGuide/README.md), [DrawCommand answer](https://community.cesium.com/t/has-the-cesium-drawcommand-been-removed-from-the-public-api/44135).
- Translucent entities are reported missing from the stage's depth texture ([forum](https://community.cesium.com/t/get-depth-value-of-transparent-colored-entites-in-post-processing/16340)), so a stage cannot tell a plume from the ground behind it.

## Recommendation

1. The desktop host fetches 24 hours from aviationweather.gov, falls back to the Iowa mesonet, and passes browsers a finished ground state.
2. Step the reports in time: measured water first, else intensity and visibility; SNOW-17 density, degree-hour melt, and `4/sss` or `SNINCR` overriding the sum when present.
3. Use one state for the airport: snow depth, density, wetness, loose or not. Read the old runway state group where it exists; skip NOTAMs.
4. Draw cover in one post-process stage, slope and noise masked, with coverage by `tanh`; no sparkle.
5. Mask pavement by its outlines: dark, faint streaks along its length, white edges, low banks. While heavy snow falls, dust it and clear it on a 30 to 45 minute cycle.
6. Draw engine clouds as a few soft ellipsoids or sprites per aircraft in a public `Primitive`, composited after the snow stage; only dry snow feeds them.
7. Tyre plumes: two low side sheets per gear, only in standing water or slush, faded in from about 25 kt.
8. Reverse: guess it from braking above 70 kt, fade by 60 kt, end at taxi speed, and let the cloud run forward past the wing as speed drops.
9. Tune cloud height and lifetime from video: no measurements were found.

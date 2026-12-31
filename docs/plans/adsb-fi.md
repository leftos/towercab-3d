# adsb.fi as a traffic source: spike

For TC3D-872 (Add free live real-world traffic from adsb.fi and other ADS-B sources). Nothing of the spike's code is in the repo; this page holds what it measured, what it saw, and what the feature would need.

## The answer

adsb.fi is good enough to draw live arrivals, departures and taxiing at a large airport with receivers nearby: a moving aircraft gives a new position every 2 s, about 1 s old, and the positions are smooth.

It is not good enough to show an airport completely: parked aircraft are mostly silent, reception on the ground is good at KSFO and KDEN but broken at KLAX and KBOS, and small fields may show nothing.

It needs its own adapter with its own height, heading and delay rules, because the RealTraffic mapping draws aircraft about 40 m above the runway and turns some parked ones on the spot.

## How it was measured

- One recorder, one request per 1.1 s, radius 10 NM, on 30 December 2026 from 18:34 to 19:01 Pacific time: KSFO for 10 minutes, then KLAX, KDEN, KBOS and KMRY for 4 minutes each.
- After it, a census of 20 airports: four requests each, radius 3 NM.
- This PC's clock ran 0.70 s ahead of two NTP servers (`time.cloudflare.com`, `time.google.com`), measured at the start; every age below has that taken off.
- The time of a position is `now - seen_pos`. A position counts as new when its latitude or longitude changed or its time moved on by 0.3 s or more.
- "On the ground" means `alt_baro` is `"ground"` and the aircraft is within about 2 NM of the airport's centre (4 NM at KDEN). "Low" is under 1,500 ft above the field.

Not measured: other hours and days, fog or rain, airports outside the United States beyond the census, RealTraffic itself for comparison, and a live run of the real app on the feed (the live behaviour below comes from the app's own code fed with the recording).

## Measurements

### How often a new position arrives, and how old it is

Seconds, per aircraft, vehicles left out. "Needed delay" is how far behind real time an aircraft has to be drawn so that the next position is there in time (95% of positions).

| Airport | State | Aircraft | Interval: median / 95% / longest | Age on arrival: median / 95% | Needed delay, 95% |
|---|---|---|---|---|---|
| KSFO | ground, standing | 23 | 4.9 / 10.1 / 101 | 1.6 / 2.6 | 12.2 |
| KSFO | ground, moving | 21 | 2.0 / 3.0 / 61 | 1.1 / 1.8 | 4.3 |
| KSFO | low | 14 | 2.0 / 2.4 / 2.5 | 1.0 / 1.5 | 3.6 |
| KSFO | above | 13 | 2.0 / 2.4 / 320 (left and came back) | 1.0 / 1.6 | 3.6 |
| KLAX | ground, standing | 22 | 5.1 / 29.9 / 60 | 1.7 / 2.9 | 31.6 |
| KLAX | ground, moving | 21 | 2.1 / 12.4 / 180 | 1.3 / 2.5 | 14.2 |
| KLAX | low | 7 | 2.0 / 5.6 / 18 | 1.0 / 1.9 | 7.2 |
| KLAX | above | 10 | 2.0 / 2.4 / 58 | 1.0 / 1.6 | 3.5 |
| KDEN | ground, standing | 52 | 4.9 / 14.3 / 134 | 1.6 / 2.8 | 15.5 |
| KDEN | ground, moving | 43 | 2.0 / 3.8 / 56 | 1.2 / 2.3 | 5.2 |
| KDEN | low | 17 | 2.0 / 2.6 / 14 | 1.0 / 1.9 | 4.0 |
| KDEN | above | 17 | 2.0 / 2.4 / 2.6 | 1.0 / 1.6 | 3.6 |
| KBOS | ground, standing | 8 | 4.8 / 24.6 / 145 | 1.5 / 2.6 | 26.4 |
| KBOS | ground, moving | 8 | 2.1 / 10.3 / 20 | 1.3 / 2.6 | 11.8 |
| KBOS | low | 3 | 2.0 / 2.4 / 26 | 0.9 / 1.5 | 3.6 |
| KBOS | above | 5 | 2.0 / 2.3 / 2.6 | 1.0 / 1.6 | 3.6 |
| KMRY | above (one aircraft passing) | 1 | 2.0 / 2.3 / 2.4 | 0.9 / 1.6 | 3.6 |

Share of time in which the next position has not arrived yet, for a fixed delay:

| State | Airport | 3 s | 4 s | 5 s | 6 s |
|---|---|---|---|---|---|
| Low | KSFO / KLAX / KDEN / KBOS | 7 / 27 / 15 / 13% | 0 / 16 / 5 / 6% | 0 / 12 / 4 / 6% | 0 / 9 / 3 / 6% |
| Ground, moving | KSFO / KLAX / KDEN / KBOS | 17 / 62 / 25 / 48% | 6 / 49 / 11 / 34% | 4 / 42 / 8 / 27% | 3 / 37 / 6 / 22% |

What is left at 5 s is lost reception, which no reasonable delay covers.

### The server

| Question | Measured |
|---|---|
| Caching | The body is a snapshot renewed every 2.0 s: `now` moved in steps of exactly 2 s at all five airports, `ctime` always equalled `now`, and `ptime` was 0 ms in the median (at most 3). At 1.1 s between requests, 45% of the answers were the same snapshot again |
| Age of a new snapshot when it arrived | 0.7 s median, 0.15 s at best, 1.2 s for 95% |
| Response time | about 200 ms median, 95% within 223 to 416 ms by airport, longest 1.3 s |
| Size | KSFO 17 KB of JSON, 4.2 KB on the wire; KDEN 33 KB and 7.0 KB |
| Errors and throttling | none: 1,410 recorded requests and 80 census requests, all status 200. No rate-limit header was seen |
| Order | no aircraft's position ever came back older than one already received |

### Aircraft on the ground

"Unbroken" means no gap over 15 s, among aircraft followed for a minute or more. "Vanished" gaps are over 30 s, the time after which the app drops an aircraft.

| Airport | Standing: heard, unbroken | Moved while recorded: heard, unbroken | Median longest gap: standing / moved | Gaps over 30 s per aircraft in 10 minutes |
|---|---|---|---|---|
| KSFO (10 min) | 9, 2 of 7 | 17, 9 of 17 | 15 / 11 s | 0.4 |
| KLAX (4 min) | 13, 0 of 11 | 19, 2 of 15 | 30 / 25 s | 1.6 |
| KDEN (4 min) | 28, 8 of 24 | 40, 23 of 39 | 15 / 10 s | 0.4 |
| KBOS (4 min) | 4, 1 of 3 | 8, 0 of 6 | 25 / 22 s | 1.7 |
| KMRY (4 min) | 0 | 0 | none | none |

An aircraft at a gate with its transponder off is not in the feed at all, so most gates look empty. The feed has nothing like RealTraffic's separate list of parked aircraft.

Census, mean of four looks within 90 s (aircraft on the ground, of those moving):

| Airports | On the ground (moving) |
|---|---|
| Large | KDFW 31 (17), KJFK 28 (15), KATL 26 (15), KSEA 21 (8), KORD 18 (12), RJTT 15 (11), YSSY 15 (8), KOAK 14 (1), EGLL 4 (1; about 03:00 local) |
| Middle | KSJC 8 (3), PHNL 7 (4), KPDX 6 (0), KSNA 5 (1), KSMF 2 (1), KVNY 2 (0) |
| Small | KPAO 0 or 1, KSQL 0, KAPC 0, KSTS 0, KSAC 0 |

The small fields were counted in the evening, so no reception and no traffic cannot be told apart. They need a look on a flying day before the app promises anything there.

### Smoothness

| Question | Measured |
|---|---|
| Speed between two positions against `gs` | ground: 0.5 kt off in the median, 95% within 2.3 to 3.1 kt; low: 3 to 4 kt, 95% within 9 to 19 kt |
| Jumps (off by over 15 kt and over 30%) | none in over 4,900 steps on the ground; 5 in 1,386 low steps, all at KLAX; 1 higher up, after 320 s without a position |
| Steps backward | 1 in over 4,900 on the ground, none low |
| Scatter of a standing aircraft | 95% within 1.2 to 1.8 m of its middle for a typical stand; the worst one moved 37 m (KDEN) |

### Fields

Share of new positions that carry the field, in the 10 NM around KSFO, which takes in KOAK. `r`, `t`, `flight`, `category`, `nic`, `gs` and `type` were there in 96 to 100% in every state and airport, but for standing aircraft at KLAX (`flight` 91%, `category` 93%).

| Field | Standing | Moving on the ground | Low | Above |
|---|---|---|---|---|
| `true_heading` | 85% | 89% | 23% | 5% |
| `mag_heading` | 0% | 1% | 0% | 0% |
| `track` | 13% | 23% | 100% | 100% |
| `alt_geom` | 0% | 12% | 100% | 100% |
| `baro_rate` | 11% | 16% | 96% | 92% |
| `geom_rate` | 0% | 0% | 4% | 8% |

- **Heading at a standstill** came with 86 of 97 standing aircraft as `true_heading` (KSFO 22 of 22, KLAX 16 of 19, KDEN 45 of 50, KBOS 3 of 6), in steps of 2.8 degrees. The other 11 had none (9), a magnetic one (1) or only a `track` (1).
- **On the ground a `track` can be left over from the air.** After a landing the feed goes on sending the last airborne `track`, `alt_geom` and `baro_rate`: on one aircraft the `track` stayed at 297 degrees while it turned off the runway to a heading of 228. 17 of 138 aircraft on the ground had a `track` over 20 degrees off their heading.
- **`alt_baro` is pressure altitude,** not height above sea level. At KSFO, with the altimeter at about 1008 hPa, aircraft rolling on the runway (13 ft) read 100 to 175 ft. `alt_geom` is height above the WGS84 ellipsoid, which is what the app draws in, and was within about 25 ft of the runway.
- **The ground flag comes late and leaves early.** Landing aircraft became `"ground"` between 40 and 99 kt, and departing ones lost it from 46 kt on, long before they lifted off. One slow Boeing 757 at KDEN flipped back and forth at 14 to 16 kt.
- There is no departure or arrival airport.

### What a tower view must filter or treat apart

| Seen | How to tell |
|---|---|
| Airport vehicles (4 at KSFO, 4 at KLAX, 2 at KDEN, about 9 at a time at YSSY) | `category` C1 or C2, mostly `type` `adsr_icao`, no aircraft type (once `t` was `SERV`). The "OPS" name test in `realTrafficStore.ts` misses those with other names |
| Targets without a name or a real address (2 near KSFO) | hex starts with `~`, `type` `adsb_other`, no `flight`, `t` or `category` |
| Helicopter (1 at KBOS) | `category` A7, with a normal `t` |
| MLAT, TIS-B, towers, test beacons | none in these recordings. The format has `type` `mlat`, `tisb_*` and categories C3 to C5 for them, so the filter should name them all the same |

## What it looks like in the app

Four minutes of the KSFO recording became version 2 replay files and were filmed at 14:00 daylight with the tracked film script, 30 frames a second. The clips are at normal speed.

| Clip | What it shows | Files |
|---|---|---|
| From the tower, 20 s, heights by the RealTraffic mapping | A Boeing 767 takes off beside a landing Embraer 175 while an A321 taxis. Both runway aircraft float above the runway | `X:/dev/towercab-3d.wt/_kept/adsb-fi/tower-realtraffic-mapping.mp4`, sheet `X:/dev/towercab-3d.wt/_kept/adsb-fi/tower-realtraffic-mapping-sheet.jpg` |
| The same 20 s, heights from `alt_geom` | Both stay on the runway, and the 767 lifts off where it should | `X:/dev/towercab-3d.wt/_kept/adsb-fi/tower-geom-mapping.mp4`, sheet `X:/dev/towercab-3d.wt/_kept/adsb-fi/tower-geom-mapping-sheet.jpg` |
| Close to a taxiing Embraer 175, 10 s | It follows the painted taxi line through a slight turn, with no slide and no jump | `X:/dev/towercab-3d.wt/_kept/adsb-fi/close-taxi.mp4`, sheet `X:/dev/towercab-3d.wt/_kept/adsb-fi/close-taxi-sheet.jpg` |

Motion read from the app's drawn aircraft while filming (335 of the 600 frames of the tower takes, 170 of the 300 of the close one, since the log cuts long lines):

| Aircraft | Speed from frame to frame against the reported one | Sideways | Turning | Height |
|---|---|---|---|---|
| Taxiing (Embraer 175) | 0.3 kt off, worst 9 kt | nose at most 2.6 degrees off its path (6.2 for the A321 in a bend) | at most 3 degrees a second | steady within 2 cm |
| Landing (Embraer 175), `alt_geom` | 2.7 kt off, worst 12 kt | at most 1.8 degrees | at most 3 degrees a second | on the ground throughout |
| Landing, RealTraffic mapping | the same | the same | the same | 34 to 42 m above the runway during the whole roll |
| Taking off (Boeing 767), `alt_geom` | 2.9 kt off, worst 12 kt | at most 1.8 degrees | none | on the ground, then a smooth climb |
| Taking off, RealTraffic mapping | the same | the same | none | jumps up 49 m within about 2 s at 93 kt, still in its roll |
| Parked | stands still (moves under 0.5 m) | none | none | steady |

**A film shows the best case.** An imported replay is drawn with no display delay and always has the next sample, so the 5 s delay written in the file changes nothing there. How the live app would draw the feed was therefore run separately: the same recordings went through the app's own timeline store and interpolation at 30 frames a second, each answer at the time it had arrived, over flat ground.

| KSFO, live | Every answer stored, as the RealTraffic store does | Each position once | Each position once, received a constant 2 s after it was observed |
|---|---|---|---|
| Time drawn past the newest position, taxi / air | 47% / 36% | 11% / 10% | 7% / 8% |
| Drawn speed against the reported one, 95% of frames, taxi / air | 8 / 111 kt | 4 / 38 kt | 3 / 28 kt |
| Behind real time, median, taxi / air | 2.3 / 2.4 s | 3.3 / 3.4 s | 4.6 / 4.4 s |

## Faults seen, and whether the app covers them

| Fault | Covered today? | What it needs |
|---|---|---|
| Aircraft float over (or sink under) the runway by the pressure error | No | Height from `alt_geom`; without it, `alt_baro` corrected with the METAR's altimeter setting. On the ground, the field's elevation, since the feed gives none |
| Repeated snapshots shorten the measured interval, so the delay falls too low and aircraft run past their data | No. The 5 s of `SOURCE_DISPLAY_DELAYS` only counts until intervals are measured | Store a position once, and give this source a fixed or minimum delay |
| Speed pulses: on approach an aircraft was drawn at half speed for 0.3 s, then about 13% fast | No: they come from the changing delay itself | The same fixed delay |
| After a reception gap the delay grows for that aircraft alone, to 22 s at the most, so two aircraft are shown at different moments (median difference among moving aircraft: 3 s at KSFO, 16 s at KLAX) | No, and it falsifies spacing on a runway | The same fixed delay for every aircraft of the source |
| Parked aircraft with only a `track` spin: two at KOAK turned 1,729 and 1,185 degrees in under 4 minutes | No | At a standstill keep the last heading unless `true_heading` is there |
| Left-over `track` after landing | No: the RealTraffic mapping would use it | On the ground, use `true_heading` as the direction, and `track` only without it |
| Aircraft vanish after 30 s without a new position and return (15 times on 10 of 33 aircraft in 4 minutes at KLAX, 3 times on 3 of 37 at KSFO) | Partly: a stopped vNAS aircraft is held, another source's is not | Hold a stopped aircraft for some minutes after its last position |
| Late ground flag | Yes, once the height is right: the ground blend kept both filmed aircraft on the runway | Nothing |
| Turns and steps of 2.8 degrees while taxiing | Yes | Nothing |
| Taxiing aircraft that falls silent | Partly: it is carried on straight for up to 30 s; the slow-down rule is for vNAS only | The slow-down rule for this source too |

The RealTraffic source probably has the first two faults now: its API document calls the altitude it sends standard-pressure altitude, and `RealTrafficService.ts` reads it as height above sea level. That was read, not measured.

## What the feature touches

### Requests go through the host

adsb.fi answers a request with an `Origin` header without any `Access-Control-Allow-Origin`, so a page cannot read it; the request has to be a Tauri command in the host.

The limit of one request per second counts per internet address, so everything on this PC shares it. That fits the present design: remote browsers never poll, but get the host's observations over `/api/observations/ws`, and insets get them from the main window. One limiter in Rust, beside the command, keeps it true whatever the pages do.

The host command (`src-tauri/src/adsb.rs`) keeps the starts of two requests at least 1.5 s apart, since a first request also spends time connecting. It refuses an answer that is not a 2xx, breaks off or is over 8 MiB, and gives up after 10 s. A 403 or 429 pauses it for 60 s, doubling at each further refusal up to 10 minutes until a 2xx; the answer to a request that started before the latest pause changes nothing.

The adapter (`services/adsbFeed.ts`) leaves out a broken record and a position over 60 s old, and does not send a position older than the one it last sent for that aircraft. An answer whose own time is no number, or lies more than 60 s from when this PC received it, is refused whole and changes nothing the adapter remembers, since the timeline draws by this PC's clock. A heading held for a standing aircraft is sent as true.

No `/api/adsb/*` route should be added to `server/proxy.rs`: it would let any device on the network spend the limit.

Best timing: one request every 2 s, sent about 0.2 s after the next snapshot is due (`now` plus 2 s). It halves the requests of the recording and gets each snapshot nearly as fresh as it can be.

### New files

| File | Why |
|---|---|
| `src-tauri/src/adsb.rs` | The command: builds the address, limiter, User-Agent, back-off on 429 and 403, radius and coordinate checks |
| `src/renderer/services/adsbFeed.ts` | Turns a readsb-style answer into observations: position time, heights, headings, filter, each position once. Pure functions, tested with made-up records |
| `src/renderer/stores/adsbStore.ts` | Polling, status, reference position; fills the timeline like `realTrafficStore.ts`, without a sign-in |
| `src/renderer/types/adsb.ts`, `src/renderer/constants/adsb.ts` | Record type, interval, radius, limits |

### Changed files

| File | Why |
|---|---|
| `src-tauri/src/lib.rs` | Module and command registration |
| `src-tauri/src/settings.rs` | The new settings group and its `FIELD_CLASSES`; the comment on `data_source` |
| `src-tauri/src/server/mod.rs`, `src-tauri/src/server/observations.rs` | `realtraffic_active` decides whether remote browsers follow the host's airport; it has to mean "a source around one airport" |
| `src/renderer/types/settings.ts`, `src/renderer/types/realtraffic.ts` | `DataSourceType` is defined in both |
| `src/renderer/types/aircraft-timeline.ts`, `src/renderer/constants/aircraft-timeline.ts` | A new `AircraftDataSource` and its delay |
| `src/renderer/stores/timeline/displayDelay.ts` | A fixed or minimum delay per source |
| `src/renderer/stores/timeline/sampleAdmission.ts`, `src/renderer/stores/timeline/motionPastSamples.ts` | Holding a stopped aircraft; slowing a silent taxiing one |
| `src/renderer/App.tsx` | Start-up choice of the source |
| `src/renderer/components/UI/settings/trafficSource.ts` | Starting and stopping on a switch |
| `src/renderer/components/UI/settings/registry/connections.ts` | Third choice, provider, receiver address, radius, hint text |
| `src/renderer/stores/airportStore.ts`, `src/renderer/hooks/useAirportSyncListener.ts` | Reference position and airport sync |
| `src/renderer/stores/globalSettingsStore.ts`, `src/renderer/stores/settingsStore.ts` | The list of allowed sources; defaults |
| `src/renderer/hooks/useRemoteObservations.ts`, `src/renderer/stores/remoteStatusStore.ts` | Source names a remote browser accepts |
| `src/renderer/utils/aircraft/runwayStay.ts` | `isReportedOften` names its sources |
| `src/renderer/components/UI/TopBar.tsx`, `src/renderer/components/UI/AirportSelector.tsx`, `src/renderer/components/UI/AircraftTimelineModal.tsx` | Label, count, status, favourites, colour |
| `src/renderer/services/DiagnosticService.ts`, `src/renderer/services/flatFileKeys.ts`, `scripts/dev/settingsView.ts` | Diagnostics, settings files, the dev API's view of the settings |
| `src/renderer/utils/mapCredits.ts`, `src/renderer/components/UI/settings/panels/AboutPanel.tsx` | Credit and link |
| `USER_GUIDE.md`, `docs/architecture/aircraft-timeline.md`, `docs/architecture/settings.md`, `docs/remote-server.md`, `docs/remote-sockets.md` | The source, its data flow and its sync |

### Where the code asks "vatsim or realtraffic"

| Place | Asks | A third source should |
|---|---|---|
| `App.tsx`, `trafficSource.ts` | realtraffic, else VATSIM | get its own branch; today it would start VATSIM |
| `airportStore.ts` (reference position, sync, remote request) | realtraffic, else VATSIM | act as RealTraffic does |
| `globalSettingsStore.ts` | is it one of two names | be in the list; today it is refused without a word and the old source stays |
| `TopBar.tsx` (connected, count, label) | realtraffic, else VATSIM | have its own; today it would read "VATSIM" |
| `AirportSelector.tsx` | favourites: VATSIM's, else RealTraffic's; "popular" only for VATSIM | share the real-world favourites |
| `useVatsimData.ts`, `useVnasEvents.ts`, `AircraftPanel.tsx`, `GlobalSearchPanel.tsx`, `VnasConnectionPanel.tsx`, `connections.ts` (YAAT) | is it VATSIM | need nothing: "no" is right |
| `RealTrafficLicensePanel.tsx`, `restartWait.ts`, `settingsImport.ts`, `connections.ts` (radius, parked) | is it RealTraffic | need nothing: these are about its licence and session |
| `runwayStay.ts` | vNAS or RealTraffic | be named |

### The same adapter for other sources

| | adsb.fi | adsb.lol | A user's own receiver |
|---|---|---|---|
| Address | `/api/v3/lat/{lat}/lon/{lon}/dist/{nm}` | `/v2/lat/{lat}/lon/{lon}/dist/{nm}` | `aircraft.json` of readsb, tar1090 or dump1090 |
| List and time | `ac`, `now` in ms | the same (one answer looked at) | `aircraft`, `now` in seconds |
| Renewed | every 2 s | not measured | once a second (readsb's documentation) |
| Type and registration | yes | yes | only when the receiver has an aircraft database |
| Radius | in the request | in the request | everything it hears: filter in the adapter |
| Limit | one request per second, no key | without a key 500 requests a day, 17 minutes at one per 2 s; a feeder's key 7,200, 4 hours | none |
| Licence | personal, non-commercial, credit and link | ODbL 1.0, with credit | the user's own data |

So the adapter takes a list of records and a time in seconds, and each provider is an address, a limiter and three small differences. A receiver's address is a new way to make the host call any address on the network, so it must be a field remote browsers cannot change (`HostPrivate` or `HostOwned` in `settings.rs`). An old dump1090 with other field names was not looked at.

## Decided

By the owner:

- **Build it** as one new traffic source, "ADS-B", beside VATSIM and RealTraffic, with a provider under it: adsb.fi first, the user's own receiver second (TC3D-874, Read live traffic from the user's own ADS-B receiver). It is described as traffic for large airports where receivers hear the ground, with no promise for small fields or full gates.
- **An aircraft that stood still stays shown for 5 minutes** after it goes silent, as it stood; a moving one 30 s. No source has this 5 minute hold today; stage 2 adds it.
- **adsb.fi is not asked first.** The app follows their terms, below.

By the orchestrator, open to the owner:

- **A fixed delay of 5 s for every aircraft of this source.** It covers nearly all approaches and 96% of taxi time at KSFO, and keeps aircraft shown at the same moment.
- **Airport vehicles are left out at first,** since the app has no model for them.
- **adsb.lol is not offered:** its free limit lasts minutes.
- **RealTraffic's height is a bug of its own** (TC3D-875, Draw RealTraffic aircraft at the right height when the pressure is not standard), after one recording of RealTraffic confirms it.

## Terms to follow

- adsb.fi: personal, non-commercial use only; no selling, renting or licensing of the data. It must be cited with a link to its home page, so the source's setting and the About panel both name it. Source: https://github.com/adsbfi/opendata.
- At most one request per second for each internet address; answers with status 400, 401, 403, 404 and 429 count too, and too many of them lead to a temporary block. The app stops for a while on 403 and 429 instead of trying again at once.
- The service comes without warranty and can be withdrawn, so the app must show plainly when it has no answer.
- A saved replay or diagnostic file made with this source holds its data, so the user guide says that it is for the user's own use.

# Pushback tug

The approved design of TC3D-363 (Draw a pushback tug hitched to an aircraft that is pushing back), built in the parts named under "Steps to build it".

Without a tug, an aircraft that is pushed back is drawn sliding backwards on its own. This design draws a tug at its nose for the push, lets it unhitch and drive off, and says when no tug may appear.

## Rulings it stands on

- Only an aircraft with vNAS or RealTraffic data gets a tug, never one seen only on VATSIM's feed.
- The tug is drawn wherever aircraft are drawn: the main view, insets, and browsers on other devices.
- No tugs from mods at first: one built-in tug in a few sizes.
- On by default, with a setting to turn it off.

## What a real pushback looks like

| Fact | Source |
|---|---|
| The tail leads. The tug is attached to or holds the nose gear and pushes from in front of the nose. | [SKYbrary, Pushback](https://skybrary.aero/articles/pushback) |
| Two kinds of tug: a tow bar between tug and nose gear, or a towbarless tug whose two low arms grip and lift the nose wheels. | The same page |
| A push goes no faster than walking pace: 5 km/h (2.7 kt) in Changi's ground safety manual. | [Singapore's report on a B737-800 pushback, 2015](https://skybrary.aero/sites/default/files/bookshelf/4202.pdf) |
| A pull forward after the push happens too, at up to 10 km/h (5.4 kt). | The same report |
| Nose gear angle on the A320: up to 95 degrees in a tow, 40 degrees when pushed with engines at idle. | [A320 towing training manual](https://studylib.net/doc/25344122/ata-09) (training use only) |
| B737-800, tow bar: brakes set, bar taken off and hooked behind the tug; the tug waits ahead of the aircraft in the crew's view, then goes beyond the wing tip. | [AAIB, EI-DYM, Liverpool 2011](https://assets.publishing.service.gov.uk/media/5422f8b540f0b6134200066b/Boeing_737-800__EI-DYM_10-11.pdf) |
| A320, towbarless: the tug let go and moved to the right of the nose, still in the taxi path, before it was meant to leave. | [AAIB, G-EUUF, Heathrow 2006](https://skybrary.aero/sites/default/files/bookshelf/805.pdf) |
| A turboprop can back off a stand on its own propellers. It is uncommon where tugs are available. | [ATR flight crew training manual](https://theairlinepilots.com/forumarchive/atr/fctm-norm-emer-proc.pdf); [pilots' answers](https://aviation.stackexchange.com/questions/67219/) |

Tow bar or not by class: both kinds serve narrow-bodies.

The [TLD TMX-150](https://aviaco-gse.com/ground-support-equipment/aircraft-pushback-tractors/tld-tmx-150-9) (tow bar, 4.50 x 2.00 x 1.99 m) and the [TLD TPX-100-E](https://aviaco-gse.com/ground-support-equipment/aircraft-pushback-tractors/tld-tpx-100-e) (towbarless, 6.69 x 2.50 x 1.85 m) both cover regional jets to the B757.

The [Goldhofer AST-1X](https://www.goldhofer.com/fileadmin/downloads/BRO_AT/Data_Sheets/DSH_AST-1X_EN.pdf) (towbarless, 9.49 x 4.50 m, [1.65 m high with the cab down](https://www.adv.aero/produkt/goldhofer-ast-1x-400/)) covers the A300 to the A380.

These are written procedures and accident reports. No video was watched for this draft; the picture page should be checked against one of each kind.

## Where the code stands

- **A push rule exists.** `isPushingBack` (`utils/aircraft/pushback.ts`) is true between 0.5 and 8 kt with the track more than 90 degrees off the heading. It is a one-frame test for the phase label and the wheel spin, with no memory, so it flickers where a tug may not.
- **The nose wheel is read from the model.** `ModelGroundData` holds the lowest point of the model, gear up and gear down, and the nose wheel with its steering ("Where the nose wheel is").
- **Aircraft are pooled primitives.** `useAircraftModels` poses up to `AIRCRAFT_POOL_SIZE` (100) `Cesium.Model` primitives in `preRender`; `utils/aircraft/modelPool.ts` holds the bookkeeping, and a hidden model skips most updates.
- **Every window works out motion itself.** Insets and remote browsers get raw observations and run the same timeline store and hook, so each works its tugs out from observations. A window that opens in mid-push lacks the earlier ones: a new inset is sent them (`aircraft-history`, `docs/inset-architecture.md`), and so is a browser that connects (`history`, `docs/remote-sockets.md`).
- **The drawn state has no source.** `InterpolatedAircraftState` does not say which feed drew it, and `TimelineInterpolationResult.source` is the newest report's, which reads `vatsim` just after a VATSIM report even while vNAS samples are drawn. The tug must look at the samples.
- **RealTraffic's heading may be its track.** With no true heading in the data, `RealTrafficService` uses the track and the sample carries `headingIsTrue: false`. The relay carries the flag to remote browsers. Its reports come 2 to 3 s apart, not every second.
- **Drawn motion runs behind.** A vNAS aircraft is drawn about 1.15 s late, so one newer sample is usually already known. The timeline keeps 5 minutes of samples, up to 400.
- **Flashing lamps and lights that come on after dusk** exist: `SceneryShaders` in `utils/sceneryLight.ts`, and `hooks/useLampFlash.ts`, which steps the lamps.

## Decisions

| Question | Decision |
|---|---|
| What decides | The aircraft's stored samples around the displayed instant, by a pure function with no memory between frames. |
| Start | 1 m pushed backwards on vNAS, 10 m on RealTraffic. |
| Stop | No backward step for 25 s, or 1 m forward. |
| Which aircraft | Fixed-wing types 19.5 m or longer, with vNAS or RealTraffic samples. |
| Sizes | A tow-bar tug under 48 m of aircraft length, a wide towbarless tug from 48 m. |
| Where it stands | At the nose wheel read from the model; it points along the path the nose wheel takes. |
| After the push | Waits hitched 25 s, lets go, drives about 30 m toward the stand side, fades. The tow-bar tug backs away; the low one drives off forward. |
| Aircraft moves early | The tug fades in 0.5 s, wherever it is. |
| Asset | Two models built here with scripted Blender. |
| Setting | One toggle, on, per device. |

## Detecting the push

**Memory would break on a seek.** A state machine stepped each frame needs rules for a scrub, a paused replay, a new inset and an aircraft first seen in mid-push. A function of the samples answers all four the same way: `tugStateAt(samples, displayTime)` finds the last push up to the displayed instant and says which phase that instant falls in.

It reads samples up to 1.5 s past the displayed instant, no further, also in a replay, so a replay shows what the live view showed.

**Classing a step.** For two neighbouring samples, the backward distance is the step's displacement against the mean of their two headings. A step is *backward* at 0.5 to 8 kt with a track over 90 degrees off, by the constants `isPushingBack` uses; *still* under 0.5 kt; else *forward*. Speeds and tracks come from the two positions, never from reported values.

**A push begins** when the backward distance of recent steps adds up to:

| Source | Distance | Window | Also needs |
|---|---|---|---|
| vNAS | 1 m | 10 s | Both samples vNAS |
| RealTraffic | 10 m | 20 s | Three backward steps in a row, both headings true |

**It ends** at the last backward step before 25 s without one, or before 1 m of forward movement. A driver who stops halfway and goes on within 25 s stays in one push.

How soon, worked out for a 2.7 kt push that picks up speed at 0.25 m/s²: 1 m is reached 3 s after the push starts, so the tug appears about 2 s into the drawn movement, when the aircraft has moved under half a metre. RealTraffic's 10 m takes about 10 s: its tug appears with the push well under way.

How often a parked aircraft would raise a false tug, worked out with random position noise:

| Source | Noise (standard deviation) | False tugs per aircraft and hour |
|---|---|---|
| vNAS, 1 m in 10 s | 5 cm | 0 |
| vNAS, 1 m in 10 s | 20 cm | 0.4 |
| RealTraffic, 6 m in 10 s, no run of steps needed | 2 m | 23 |
| RealTraffic, 10 m in 20 s, three steps in a row | 2 m | 0 |
| RealTraffic, 10 m in 20 s, three steps in a row | 3 m | 1.5 |

**Unmeasured:** no recorded push from either feed was found on this machine, so the real noise, the share of RealTraffic aircraft with a true heading and the speeds of simulator push tools are unknown. A recording in the release after the switch-on may move the thresholds.

### What must not be taken for a push

| Case | What happens |
|---|---|
| A stopped aircraft whose heading jitters | No displacement, so no backward distance. No tug. |
| A parked aircraft whose position jitters | Steps cancel out; see the table above. |
| A tow or pull forward, or a normal taxi | Forward steps. No tug, and one still hitched fades. |
| Backing off a stand under own power | Cannot be told from a push in this data. A tug is drawn. Accepted: it is uncommon. |
| Backing up on a runway | No tug begins on a runway, by the phase detector's runway test. |
| A helicopter moving backwards | Rotorcraft types are left out. |
| An aircraft in the air, or not in ground contact | No tug. |
| A simulator slewed backwards on the ground | Over 8 kt: no tug. Under it, a tug is drawn. Accepted. |
| RealTraffic with a heading taken from its track | Reads as forward motion. No tug: missed, never wrong. |
| A jump back when the feed changes | A step between two sources is never counted. |

### Seeks, replays and first sight

- **Scrub:** the phase follows from the displayed instant alone, forwards or backwards, and no fade plays on the frame after a jump.
- **Replay of the live buffer, and imported timelines:** the samples keep their source, so tugs appear as they did live. The old replay format marks every sample `replay`, with no source and VATSIM's 15 s spacing, and shows none.
- **First seen in mid-push:** a new inset or browser is sent the earlier samples, so it finds the same push. Any other window's tug fades in hitched once the samples received reach the distance. There is no need to have seen the aircraft stand first.
- **First seen after the push:** a new inset or browser is sent the samples while the tug is not gone for good. Any other window knows of no backward step, so no tug.

## Which aircraft, and which tug

Lengths come from `aircraft-dimensions.json`, helicopters and military types included.

| Length | Tug |
|---|---|
| Under 19.5 m | None: pushed by hand or a small tow bar |
| 19.5 to under 48 m | Tow-bar tug, 4.5 x 2.0 x 2.0 m |
| 48 m and over | Towbarless tug, 9.5 x 4.5 x 1.65 m |

- 19.5 m takes in the SF34, CL30 to CL60, F2TH, GLF and every airliner from the regional jets up, and leaves out the JS41, C680 and light jets. The issue asks for airliners and large business jets.
- No tug for a rotorcraft type, a tail-wheel type (a short list: the DC3 family) or a type the file does not know.
- **The nose decides the split.** Measured in the converted models, the underside from 0.6 m ahead of the nose wheel to the tip is 1.5 to 2.3 m above the ground on a CRJ7, E170 or MD-81 and 1.2 to 2.4 m on a B738: a 2 m high tug cannot stand under it.
- From 1.6 m ahead of the wheel it is 2.6 m or more on every wide-body looked at, so a 1.65 m high tug fits under the nose there. The B752 (47.3 m long) has 2.4 m and gets the tow-bar tug.

## Where the tug stands

### Where the nose wheel is

Read once per model file, beside the ground data, from the bytes already fetched for it:

1. **The wheel clip.** The node turned by a centre wheel clip (`c_tire`, `CENTER_WHEEL_ROTATION_ANGLE` and the like), placed with the gear down.
2. **The lowest centre part.** Without such a clip, the frontmost small part on the centreline that ends within 0.3 m of the model's lowest point.
3. **The nose tip.** Without either, 10.5% of the model's length behind its tip, the median of the models measured.

Of the 404 converted model files, rule 1 finds 368, rule 2 finds 36 and rule 3 none; 203 of them steer.

The 39 built-in models are old-format files whose axes and origins differ from one to the next, with no wheel clips, and the ones plotted for the picture page (A320, 777-200, 777-300, CRJ900) have no landing gear at all.

They never change, so a small table holds each one's nose wheel and tip, written by `scripts/dev/builtin-nose-wheels.ts`. It goes by the real distance from nose tip to nose gear, from the manufacturers' airport planning documents, as a share of the real length, applied to the model's length. The wheelbase is not used.

The citation, PA-28, helicopter and glider have no row and go by rule 3; the A300-600ST Beluga's row uses the 10.5% share, no figure being found. A mod's glTF 2.0 aircraft goes through the three rules, and an old-format one through rule 3.

The position is scaled by the model's own length scale. For an aircraft with no usable model yet, the tug waits until one is loaded.

### Hitched, going straight

- The nose tip is 2.2 m (CRJ7), 4.1 m (B738), 5.1 m (A320) and 5.9 m (B752) ahead of the wheel.
- **Tow-bar tug:** its hitch pin stands 0.4 m ahead of the nose tip. The bar runs from the nose wheel to the pin, so it is 2.6 to 6.3 m long: the middle of the bar is a node of its own, stretched to fit.
- **Towbarless tug:** its cradle sits on the nose wheel and its body runs forward under the nose. The nose is not lifted.
- **Height:** the wheels' ground height of the aircraft, plus the difference of the drawn terrain between tug and aircraft, held within 1 m.

### Through a curve

A pushed aircraft pivots near its main wheels, so its nose swings wide and the tug pushes at an angle. That angle is the direction the nose wheel is really moving in. For a B738 at 2.7 kt turning 3 degrees a second it is 30 degrees, and the tug's middle stands about 3.4 m off the aircraft's centreline.

- **The angles follow the distance pushed,** not the clock. The nose wheel's path is chained from the backward steps alone, so a pause holds the angles, and a creep forward or a jump neither turns the tug nor rolls its wheels.
- **The bar and the towbarless tug** point along that path: from where the nose wheel is to where it was 1 m of travel earlier, averaged over the last 1.25 m of travel.
- **The tow-bar tug** hangs on the bar's end and points along that end's path over its last 2 m, averaged the same way, so tug and bar bend against each other, as real ones do. It folds 15 degrees against its bar at most.
- The angles of bar and tug are held within 60 degrees of the centreline.
- The nose wheels turn to the bar's angle, or the low tug's, by the model's steering clip, and straighten as the tug fades. The clip's neutral is the middle of its sweep, or the first key of a clip that makes a full turn, whose other side is counted back from its last key. Many clips reach 90 to 180 degrees, so what draws them holds the wheel within 60.
- The bar and the low tug are blended in from straight over the first metre of travel, and the tow-bar tug's fold against its bar over the first 2 m.

For a model whose nose wheel comes from rule 3, everything is the same but the hitch point, which can be off by a metre or two. The tow-bar tug still clears the nose, because it is placed from the tip.

While hitched, the tug's position hangs on the pose the aircraft is drawn at that frame, so it never slides against the nose; only its angles and the roll of its wheels come from the samples. Once it lets go, it drives off from where the aircraft stood at that moment.

## Life cycle

| Phase | When | What is seen |
|---|---|---|
| Appearing | Push found, first 1 s | Fades in, already hitched |
| Hitched | To 25 s after the last backward step | Pushes, or stands with the aircraft |
| Letting go | Next 6 s | The tow-bar tug backs straight off by 6 m, the bar with it and swinging into line behind it. The low tug opens its gates, then drives 6 m straight ahead, cab first, and closes them once the nose wheel is clear |
| Leaving | About 20 s | The tow-bar tug backs through a quarter turn (radius 7.7 m), the low one curves forward through it (radius 10.5 m); then about 30 m to the side at up to 3 m/s |
| Gone | Last 1.5 s of leaving | Fades out |

- **The low tug never backs.** It leaves cab first, straight ahead, then curves forward toward the stand, and its gates are open before it moves.
- **The wheels roll** by the distance the nose wheel has been pushed, then by the distance the tug drives.
- **A second push starts anew:** its angles and the roll of the wheels grow from nothing, whatever the first push left.
- **Which side:** the side the push came from, where the stand is. After a straight push (under 5 m to either side) it is the aircraft's right, as in the Heathrow report.
- Real crews need longer than 25 s, but the aircraft may taxi at any time, and a tug that is late to leave gets driven through. The whole exit takes about 50 s after the stop.
- **Nothing tells the push beforehand.** The feeds carry no "about to push", so a tug that waits hitched before the push would have to stand at every parked airliner.

### When something is cut short

| What happens | Appearing or hitched | Letting go or leaving |
|---|---|---|
| The aircraft moves forward 1 m | Fades in 0.5 s | Fades in 0.5 s |
| It is pushed again | Stays hitched | The leaving tug fades in 0.5 s, then a new one appears hitched |
| Its samples stop | Stands with it, then the stop rule runs from its last backward step | Goes on leaving |
| Its feed is dropped, and it falls back to VATSIM's | Fades in 1 s | Goes on leaving |
| It is removed, or leaves the data radius | Goes with it at once | Goes with it at once |
| It leaves the camera's view | Not drawn; comes back in the phase the clock says | The same |
| It is too small on screen, or over the aircraft limit | Not drawn, as its aircraft is not | The same |
| The setting is turned off, or the airport changes | Gone at once | Gone at once |

vNAS often goes quiet for an aircraft that stands still, so silence after a push is the normal end and must not be read as lost data.

## Cost

- **Budget per tug:** 15,000 triangles and 600 KB at most, no textures ([brief](../modelling/briefs/pushback-tugs.md)).
- **As built:**

| Tug | Draw parts | Triangles | File |
|---|---|---|---|
| Tow-bar | 9 | 14,766 | 555 KB |
| Towbarless | 8 | 14,824 | 577 KB |

- **Twenty pushes at once:** up to 180 draw parts and about 300,000 triangles, once more for each pass of the shadow map. One built-in B738 is 145 parts and 25,000 triangles, so twenty tugs cost a little more than one such aircraft in draw calls and about twelve in triangles.
- **Pool:** 24 tugs per window, loaded at the first push rather than at the start, hidden and reused like the aircraft pool. Past 24, the nearest to the camera are drawn.
- **Working it out:** the push is searched again only when an aircraft gets a new sample, about once a second. Per frame only aircraft with a tug do any work.
- A window with no push loads no tug and does only the once-a-second search.
- **Frame time:** twenty hitched tugs (the scene `twenty`) took 0.2 ms median and 0.4 ms at the 95th percentile of page time a frame on the Windows builder, within the target of under 0.5 ms in the main view. The whole frame took about 2 ms more than with the tugs off; that difference was not traced.

## The model

| Route | For | Against |
|---|---|---|
| **Build two here, scripted Blender** (chosen) | Both kinds, one look, our own parts for bar, beacon and lamps, a budget we set, no licence question | Two modelling runs and an art review |
| [3DAssets Pushback Tug](https://3dassets.dev/assets/airport-terminal-and-ground-operations-pushback-tug-92c14e4b), [CC0](https://3dassets.dev/license) | Its site did not answer when the picture page was made. Free to ship with no credit; 5.32 x 2.76 x 2.53 m, 1,320 triangles, 56 KB | Tow-bar kind only, no bar; 14 draw parts; toy-like flat colours; 2.5 m high |
| [Polyfork Pushback Tug](https://polyfork.dev/asset/pushback-tug-8eab46), CC BY 4.0 for the file | 5.96 x 2.74 x 2.51 m, 2,579 triangles, 7 draw parts | Needs a credit; tow-bar kind only, no bar |
| [Aircraft tractor by propmaker1](https://sketchfab.com/3d-models/aircraft-tractor-lowpoly-model-2e9a078c365243c888f4c70f85be7b85), CC BY | 3,000 triangles | Needs a credit; not opened: Sketchfab wants a sign-in |
| [FlightGear's Goldhofert and Douglas tugs](https://gitlab.com/flightgear/fgdata/-/tree/next/Models/Airport/Pushback) | From the project our built-in aircraft come from, and this app is GPL-2.0 too | Detailed low tugs of 19,119 and 21,932 triangles, over the budget; company names on them; one credits another author, whose licence is unread |
| [Airport pushback tug by Pilot_WL](https://sketchfab.com/3d-models/airport-pushback-tug-d165180208494a90a604d3811c94a1a6) | Towbarless and detailed | **Out:** non-commercial licence, 54,100 triangles |

No free towbarless tug that the app may ship was found, and the towbarless kind is the one that fits under a wide-body's nose. The two are built here.

**The two models,** whose full specification is [the brief](../modelling/briefs/pushback-tugs.md):

- **Look:** the [look guide](../scenery-art-direction.md): plain, clean and in service, no logos. White body, dark bumper, one yellow accent, and dark see-through glass with seats and a steering wheel behind it.
- **Shape:** sized from the TLD TMX-150 and the Goldhofer AST-1X, but no copy of either. Metres, origin at the hitch on the ground, the hitch end facing the aircraft.
- **Parts:** each is a node: `tug`, `wheels_front` and `wheels_rear` in both, `bar_head`, `bar_tube` and `bar_eye` in the tow-bar tug, the gates `gate_left` and `gate_right` in the low one. Lamps use a `lamps` material, the beacon one named `beacon`.
- **Route:** `scripts/ground-vehicles/tugs.py`, run by `blender-job.ps1`. The files, `tug-towbar.glb` and `tug-towbarless.glb`, go to `src/renderer/public/` beside the built-in aircraft, so remote browsers and insets load them the same way.

## Night

- The tug takes the same light as the aircraft beside it, so the pair never looks lit by two suns.
- White head lamps, red tail lamps and a warm lamp band under the cab roof fade in after dusk on the scenery shader's curve, which is the building windows'. By day, and with Day and night light off, nothing glows.
- After dusk an amber beacon flashes once a second by the time of the drawn data: the wall clock while live, so that every window flashes together, and the replay's clock in a replay.
- One shader does both (`createTugShader`, `utils/sceneryLight.ts`); a beacon that also shows by day would need a change there.
- No light falls on the ground or the aircraft. The app has no lamps that light other things.

## The setting

- **Pushback tugs**, on, per device: `graphics.pushbackTugs`. Hint: "Draws a tug at the nose of airliners being pushed back. Needs vNAS or RealTraffic data."
- In the settings drawer: the field and its default in `types/settings.ts`, a higher `version` in `settingsStore.ts`, and one `deviceSetting` toggle in `components/UI/settings/registry/models.ts`, section "Look and motion", id `models.rendering.pushbackTugs`, with its `fileKeys`.
- A value stored by a development build, from before the row, is dropped, so the default applies.
- It belongs to no graphics quality level: it costs too little. Insets get it with the other graphics settings. No Rust change, since it is not a shared setting.

## How an agent checks it

- `window.__tc3d.tugs.state()` lists each tracked tug: callsign, phase and seconds into it, kind, source, the position and heading of its pin, angle to the aircraft, bar length (null for the low tug), opacity, how the nose wheel was found, and whether it is drawn.
- `tugs.why(callsign)` says whether an aircraft has a tug, and when it has none the first reason that holds: `settingOff`, `unknownCallsign`, `notDrawnInView`, `noPushFeed`, `dimensionsLoading`, `unknownType`, `noTugForType`, `tooShort`, `notMovingBack`, `headingNotTrue`, `notOnGround`, `onRunway`, `runwaysLoading`, `movedTooLittle`, `notNow`, `modelLoading` or `noseUnknown`.

  `TugsHandle` (`types/harness.ts`) says what each means.
- `perf().current.tugUpdate` and `perf().window.tugUpdate` give the tugs' own time a frame.
- The setting is on by default. Its row is "Pushback tugs" in Settings, Aircraft models, "Look and motion"; a script turns it off with `window.__tc3d.stores.settings.getState().updateGraphicsSettings({ pushbackTugs: false })`.
- **Traffic to look at:** `node scripts/dev/tugs/pushReplay.ts <scene> <out.json>` writes a replay file of made-up vNAS pushes at KSFO, which needs no login or live feed.

  The scene `flights` has five aircraft: a straight push, a 90 degree push each way, a push with a pause and a push cut short by a taxi. The scene `twenty` has twenty pushes at once.
- **An inset:** an imported replay never reaches it. Post the file's samples, stamped with the present time as each falls due, through `window.__tc3d.stores.aircraftTimeline.getState().addObservationBatch` in the main window.
- **Live:** a YAAT room pushes and pulls aircraft on command, at 5 kt.
- **Pictures:** `scripts/dev/stills/shoot.ts` gets a plan with a B738, an A320, a CRJ7 and a B77W, hitched straight and at 30 degrees, by day and at night.

## Tests

- **Rule** (`tests/motion/pushbackTug.test.ts`): each row of the two "not a push" and "cut short" tables; both thresholds from just under and just over; a pause of 24 s and of 26 s; the A320 of `sim.ts` through its curved push; a parked aircraft with noise.
- **No memory:** the state at an instant is the same whether reached by playing, by scrubbing back or by a first look, for every instant of a push.
- **Placement** (`utils/tugPlacement.test.ts`): heading north and pushed south puts the tug north of the nose, facing south; a turn puts it on the outer side; the hitch pin is never closer than 0.4 m to the nose tip going straight; neither angle passes 60 degrees, and the tow-bar tug never folds more than 15 against its bar.
- **Nose wheel:** a small glTF per rule, plus every row of the built-in table lying between the model's middle and its tip.
- **Pool:** a 25th push draws the nearest 24; turning the setting off frees all; a failed load leaves the aircraft drawn.
- **Relay:** `headingIsTrue` survives the trip to a remote browser, and a host that predates the field reads as not true for RealTraffic.
- No test waits on real time: the rule takes the time as an argument.

## Steps to build it

One issue a part, under TC3D-363; what waits on what is on the issues.

| Part | Issue | Files |
|---|---|---|
| The push rule and phases, with their tests | TC3D-928 | `utils/aircraft/pushbackTug.ts`, `constants/pushbackTug.ts`, `aircraftTimelineStore.ts` (reading a callsign's drawn samples), `tests/motion/pushbackTug.test.ts` |
| The nose wheel: three rules, the built-in table and its script, and which models can steer | TC3D-929 | `utils/gltf/groundDataComputation.ts`, `utils/gltf/types.ts`, `utils/gltfAnimationParser.ts`, `constants/builtinNoseWheels.ts`, `scripts/dev/` |
| Placement: where the tug stands, hitched and driving off, with its tests (part of TC3D-932) | TC3D-955 | `utils/tugPlacement.ts`, `utils/tugPlacement.test.ts`, `utils/aircraft/pushbackTug.ts`, `constants/pushbackTug.ts` |
| Drawing, switched off: pool, fades (part of TC3D-932) | TC3D-956 | `hooks/usePushbackTugs.ts`, `utils/tugPool.ts`, `utils/aircraft/pushbackTug.ts` (`hasBackwardStep`), `CesiumViewer.tsx`, `useAircraftModels.ts` (says which aircraft it drew) |
| The harness handle and its reasons, the tugs' timer, made-up pushes, the cost reading and first stills | TC3D-977 | `hooks/usePushbackTugs.ts`, `utils/tugReport.ts`, `utils/tugTracker.ts`, `utils/aircraft/pushbackTug.ts`, `useAgentHarness.ts`, `types/harness.ts`, `utils/performanceMonitor.ts`, `utils/frameStats.ts`, `types/performance.ts`, `scripts/dev/tugs/pushReplay.ts` |
| The nose wheels turn with the tug (part of TC3D-932) | TC3D-957 | `hooks/usePushbackTugs.ts`, `utils/noseWheelSteering.ts`, `utils/gltf/noseSteering.ts`, `utils/gltfAnimationParser.ts` (`poseClip`), `utils/aircraft/drawnAircraft.ts`, `CesiumViewer.tsx` |
| The relay carries `headingIsTrue` | TC3D-930 | `src-tauri/src/server/observations.rs`, `types/remote.ts`, `SettingsSharedWorkerService.ts`, `useRemoteObservations.ts`, their tests |
| The two tug models, by the modeller, then an art review | TC3D-931 | `scripts/ground-vehicles/`, `src/renderer/public/`, `CREDITS.md` |
| Night lights and beacon | TC3D-933 | `hooks/usePushbackTugs.ts`, `utils/sceneryLight.ts` |
| Record real pushes from vNAS and RealTraffic and set the thresholds from them; needs the owner's sign-in and live traffic | TC3D-934 | A dev script in `scripts/dev/`; this document |
| The setting, the user guide, the changelog; the tug is switched on | TC3D-935 | `types/settings.ts`, `settingsStore.ts`, `registry/models.ts`, `USER_GUIDE.md`, `CHANGELOG.md` |

The drawing part (TC3D-956) brings the setting's field, off, so users see nothing until the last part adds its row and turns it on.

## Risks

- **Real feeds may differ from the sums here.** The tug is switched on with the thresholds of this document, so on a noisy feed it may come late or not at all until the recording corrects them.
- **Simulator push tools are not real tugs.** Some turn an aircraft almost on the spot; the 60 degree limit then leaves the tug at an angle the movement does not match.
- **A fading model is drawn see-through** for about a second, and its far side may show through its near side.
- **Close neighbours:** the tug drives off without looking and can pass through another aircraft or a building.

## Terms

- *Bar*: the tow bar between a tug and the nose gear.
- *Hitch*: the point where the tug holds the aircraft, its nose wheel.
- *Push*: one unbroken pushback, pauses under 25 s included.
- *Towbarless tug*: a low tug that grips the nose wheels itself.

## The owner's choices

Made from the [picture page](canvases/tc3d-363-tug/index.html), whose recipe is beside it.

- **Which tugs:** two kinds, as in "Which aircraft, and which tug".
- **Where the models come from:** both are built here.
- **How the tug arrives:** it fades in, hitched, as the push begins.
- **How it leaves:** it waits 25 s, lets go, drives 30 m toward the stand and fades; the low tug goes cab first and never backs.
- **Which aircraft get one:** fixed-wing types from 19.5 m long.
- **The nose wheels turn with the tug** on models that have a steering clip (203 of the 404 converted model files); on the others they stay straight. Two A320s side by side may differ in that.
- **The recording of real pushes** comes in the release after the one that switches the tug on.

# Pushback tug

Status: design drafted for the owner, not started. TC3D-363 (Draw a pushback tug hitched to an aircraft that is pushing back). Nothing is built before the owner approves it; a picture page for the choices at the end comes next.

An aircraft that is pushed back is drawn today sliding backwards on its own. This design draws a tug at its nose for the push, lets it unhitch and drive off, and says when no tug may appear.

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
- **The gear code does not know where the wheels are,** contrary to the issue's sketch. `ModelGroundData` holds only the lowest point of the model, gear up and gear down. The wheel clips and node tree it reads do hold the position ("Where the nose wheel is").
- **Aircraft are pooled primitives.** `useAircraftModels` poses up to `AIRCRAFT_POOL_SIZE` (100) `Cesium.Model` primitives in `preRender`; `utils/aircraft/modelPool.ts` holds the bookkeeping, and a hidden model skips most updates.
- **Every window works out motion itself.** Insets and remote browsers get raw observations and run the same timeline store and hook, so a tug worked out from observations needs no new message to an inset.
- **The drawn state has no source.** `InterpolatedAircraftState` does not say which feed drew it, and `TimelineInterpolationResult.source` is the newest report's, which reads `vatsim` just after a VATSIM report even while vNAS samples are drawn. The tug must look at the samples.
- **RealTraffic's heading may be its track.** With no true heading in the data, `RealTrafficService` uses the track and the sample carries `headingIsTrue: false`. A remote browser marks every RealTraffic sample that way, since the relay does not carry the flag. Its reports come 2 to 3 s apart, not every second.
- **Drawn motion runs behind.** A vNAS aircraft is drawn about 1.15 s late, so one newer sample is usually already known. The timeline keeps 5 minutes of samples, up to 400.
- Flashing lamps and lights that come on after dusk exist on `feat/custom-scenery` (`SceneryShaders` in `utils/sceneryLight.ts`, `utils/lampFlash.ts`), not on `main`.

## Decisions

| Question | Decision |
|---|---|
| What decides | The aircraft's stored samples around the displayed instant, by a pure function with no memory between frames. |
| Start | 1 m pushed backwards on vNAS, 10 m on RealTraffic. |
| Stop | No backward step for 25 s, or 1 m forward. |
| Which aircraft | Fixed-wing types 19.5 m or longer, with vNAS or RealTraffic samples. |
| Sizes | A tow-bar tug under 48 m of aircraft length, a wide towbarless tug from 48 m. |
| Where it stands | At the nose wheel read from the model; it points along the path the nose wheel takes. |
| After the push | Waits hitched 25 s, backs off, turns, drives about 30 m toward the stand side, fades. |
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

**Unmeasured:** no recorded push from either feed was found on this machine, so the real noise, the share of RealTraffic aircraft with a true heading and the speeds of simulator push tools are unknown. Step 1 records some and may move the thresholds.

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
- **First seen in mid-push:** the tug fades in hitched once the samples received reach the distance. There is no need to have seen the aircraft stand first.
- **First seen after the push:** no backward step is known, so no tug.

## Which aircraft, and which tug

Lengths come from `aircraft-dimensions.json`, which has 394 types, helicopters and military ones included.

| Length | Types in the file | Tug |
|---|---|---|
| Under 19.5 m | 237 | None: pushed by hand or a small tow bar |
| 19.5 to under 48 m | 118 | Tow-bar tug, 4.5 x 2.0 x 2.0 m |
| 48 m and over | 39 | Towbarless tug, 9.5 x 4.5 x 1.65 m |

- 19.5 m takes in the SF34, CL30 to CL60, F2TH, GLF and every airliner from the regional jets up, and leaves out the JS41, C680 and light jets. The issue asks for airliners and large business jets.
- No tug for a rotorcraft type, a tail-wheel type (a short list: the DC3 family) or a type the file does not know. The last leaves out a few real airliners, such as the A3ST, until they are added.
- **The nose decides the split.** Measured in the converted models, the underside from 0.6 m ahead of the nose wheel to the tip is 1.5 to 2.3 m above the ground on a CRJ7, E170 or MD-81 and 1.2 to 2.4 m on a B738: a 2 m high tug cannot stand under it.
- From 1.6 m ahead of the wheel it is 2.6 m or more on every wide-body looked at, so a 1.65 m high tug fits under the nose there. The B752 (47.3 m long) has 2.4 m and gets the tow-bar tug.

## Where the tug stands

### Where the nose wheel is

Read once per model file, beside the ground data, from the bytes already fetched for it:

1. **The wheel clip.** The node turned by a centre wheel clip (`c_tire`, `CENTER_WHEEL_ROTATION_ANGLE` and the like), placed with the gear down.
2. **The lowest centre part.** Without such a clip, the frontmost small part on the centreline that reaches the ground.
3. **The nose tip.** Without either, 10.5% of the model's length behind its tip, the median of the models measured.

Measured over the 244 converted FSLTL and AIG models in this PC's two caches: rule 1 finds 223, rule 2 finds 20, and the one miss is a Cessna 170, a tail-wheel type. Where both rules answer (164 models) they differ by 3 mm in the median and 0.94 m at most. The B738's wheelbase comes out at 15.58 m.

The 39 built-in models are old-format files whose axes and origins differ from one to the next, with no wheel clips. They never change, so a small table holds each one's nose wheel and tip, measured once by a script. A mod's aircraft goes through the three rules.

The position is scaled by the model's own length scale. For an aircraft with no usable model yet, the tug waits until one is loaded.

### Hitched, going straight

- The nose tip is 2.2 m (CRJ7), 4.1 m (B738), 5.1 m (A320) and 5.9 m (B752) ahead of the wheel.
- **Tow-bar tug:** its bumper stands 0.4 m ahead of the nose tip. The bar fills the gap, so it is 2.6 to 6.3 m long: the middle of the bar is a node of its own, stretched to fit.
- **Towbarless tug:** its cradle sits on the nose wheel and its body runs forward under the nose. The nose is not lifted.
- **Height:** the wheels' ground height of the aircraft, plus the difference of the drawn terrain between tug and aircraft, held within 1 m.

### Through a curve

A pushed aircraft pivots near its main wheels, so its nose swings wide and the tug pushes at an angle. That angle is the direction the nose wheel is really moving in. For a B738 at 2.7 kt turning 3 degrees a second it is 30 degrees, and the tug's middle stands about 3.4 m off the aircraft's centreline.

- **The bar and the towbarless tug** point along the nose wheel's path: from where it is to where it was 1 m of travel ago, averaged over the last second.
- **The tow-bar tug** hangs on the bar's end and points along that end's path over its last 2 m, so tug and bar bend against each other, as real ones do.
- The angle is held within 60 degrees of the centreline.
- Before 1 m has been travelled the angle is blended in from straight. Once stopped it holds, since the look back runs along the path, not the clock.

Worked out with one sample a second, averaging keeps the angle within 2 degrees on average and turns it at 22 degrees a second at most. Without averaging it is 1.3 degrees and 51: a visible twitch at each sample. The largest error, about 21 degrees, comes at the final braking.

For a model whose nose wheel comes from rule 3, everything is the same but the hitch point, which can be off by a metre or two. The tow-bar tug still clears the nose, because it is placed from the tip.

The tug's position always hangs on the pose the aircraft is drawn at that frame, so it never slides against the nose. Only its angle comes from the samples.

## Life cycle

| Phase | When | What is seen |
|---|---|---|
| Appearing | Push found, first 1 s | Fades in, already hitched |
| Hitched | To 25 s after the last backward step | Pushes, or stands with the aircraft |
| Letting go | Next 6 s | Backs straight off by 6 m; the bar goes with it |
| Leaving | About 20 s | Backs through a quarter turn (radius 7.7 m; 10.5 m for the large one), then drives about 30 m to the side at up to 3 m/s |
| Gone | Last 1.5 s of leaving | Fades out |

- **Which side:** the side the push came from, where the stand is. After a straight push (under 5 m to either side) it is the aircraft's right, as in the Heathrow report.
- Real crews need longer than 25 s, but the aircraft may taxi at any time, and a tug that is late to leave gets driven through. The whole exit takes about 50 s after the stop.
- **Nothing tells the push beforehand.** The feeds carry no "about to push", so a tug that waits hitched before the push would have to stand at every parked airliner.

### When something is cut short

| What happens | Appearing or hitched | Letting go or leaving |
|---|---|---|
| The aircraft moves forward 1 m | Fades in 0.5 s | Fades in 0.5 s |
| It is pushed again | Stays hitched | The leaving tug fades in 0.5 s, then a new one appears hitched |
| Its samples stop | Stands with it, then the stop rule runs from its last backward step | Goes on leaving |
| It falls back to VATSIM's feed (30 s of vNAS silence, or the feed dropped) | Fades in 1 s | Goes on leaving |
| It is removed, or leaves the data radius | Goes with it at once | Goes with it at once |
| It leaves the camera's view | Not drawn; comes back in the phase the clock says | The same |
| It is too small on screen, or over the aircraft limit | Not drawn, as its aircraft is not | The same |
| The setting is turned off, or the airport changes | Gone at once | Gone at once |

vNAS often goes quiet for an aircraft that stands still, so silence after a push is the normal end and must not be read as lost data.

## Cost

- **Budget per tug:** 4 draw parts at most (body, glass, lamps, bar) and 5,000 triangles, no textures, under 200 KB.
- **Twenty pushes at once:** 80 draw parts and 100,000 triangles at the most, once more for each pass of the shadow map. One built-in B738 is 145 parts and 25,000 triangles, so twenty tugs cost about half of one such aircraft in draw calls and four in triangles.
- **Pool:** 24 tugs per window, loaded at the first push rather than at the start, hidden and reused like the aircraft pool. Past 24, the nearest to the camera are drawn.
- **Working it out:** the push is searched again only when an aircraft gets a new sample, about once a second. Per frame only aircraft with a tug do any work.
- A window with no push loads no tug and does only the once-a-second search.
- **Unmeasured:** the frame time. Step 4 reads it with twenty test pushes, through the harness's `perf`. The target is under 0.5 ms of page time in the main view.

## The model

| Route | For | Against |
|---|---|---|
| **Build two here, scripted Blender** (recommended) | Both kinds, one look, our own parts for bar, beacon and lamps, within budget, no licence question | Two modelling runs and an art review |
| [3DAssets Pushback Tug](https://3dassets.dev/assets/airport-terminal-and-ground-operations-pushback-tug-92c14e4b), [CC0](https://3dassets.dev/license) | Free to ship with no credit; 5.32 x 2.76 x 2.53 m, 1,320 triangles, 56 KB | Tow-bar kind only, no bar; 14 draw parts; toy-like flat colours; 2.5 m high |
| [Polyfork Pushback Tug](https://polyfork.dev/asset/pushback-tug-8eab46), CC BY 4.0 for the file | 5.96 x 2.74 x 2.51 m, 2,579 triangles, 7 draw parts | Needs a credit; tow-bar kind only, no bar |
| [Aircraft tractor by propmaker1](https://sketchfab.com/3d-models/aircraft-tractor-lowpoly-model-2e9a078c365243c888f4c70f85be7b85), CC BY | 3,000 triangles | Needs a credit; not opened: Sketchfab wants a sign-in |
| [FlightGear's Goldhofert and Douglas tugs](https://gitlab.com/flightgear/fgdata/-/tree/next/Models/Airport/Pushback) | From the project our built-in aircraft come from, and this app is GPL-2.0 too | An old format to convert; the files' own authorship and licence notes are unread |
| [Airport pushback tug by Pilot_WL](https://sketchfab.com/3d-models/airport-pushback-tug-d165180208494a90a604d3811c94a1a6) | Towbarless and detailed | **Out:** non-commercial licence, 54,100 triangles |

No free towbarless tug that the app may ship was found, and the towbarless kind is the one that fits under a wide-body's nose. The free models stay a fallback for the tow-bar tug, and the CC0 one can stand in while the code is built.

**Brief for the two models:**

- **Look:** `docs/scenery-art-direction.md` on `feat/custom-scenery`: plain, clean and in service, no logos. White body, dark glass and bumper, one yellow accent.
- **Shape:** sized from the TLD TMX-150 and the Goldhofer AST-1X, but no copy of either. Metres, origin at the hitch on the ground, the hitch end facing the aircraft.
- **Parts:** the tow-bar tug has `bar_head`, `bar_tube` and `bar_eye` as nodes of their own. Lamps use a `lamps` material, the beacon one named `beacon`.
- **Route:** a script under `scripts/ground-vehicles/`, run by `blender-job.ps1`. The files go to `src/renderer/public/` beside the built-in aircraft, so remote browsers and insets load them the same way.

## Night

- The tug takes the same light as the aircraft beside it, with the `aircraftNightVisibility` boost, so the pair never looks lit by two suns.
- Head lamps, tail lamps and a lit cab roof fade in after dusk on the scenery shader's curve, which is the building windows'. By day nothing glows.
- After dusk an amber beacon flashes once a second, on the wall clock, so that every window flashes together. `SceneryShaders` does both with `shaderFor(60)`; a beacon that also shows by day would need a change there.
- No light falls on the ground or the aircraft. The app has no lamps that light other things.

## The setting

- **Pushback Tugs**, on, per device: `graphics.pushbackTugs`. Hint: "Draws a tug at the nose of airliners being pushed back. Needs vNAS or RealTraffic data."
- With the settings drawer (`feat/settings-drawer`): the field and its default in `types/settings.ts`, a higher `version` in `settingsStore.ts`, and one `deviceSetting` toggle in `registry/models.ts`, section "Aircraft rendering", id `models.rendering.pushbackTugs`, with its `fileKeys`.
- Before the drawer is merged, the same field gets a row in `SettingsAircraftLabelsTab.tsx` and a line in `SettingsTreeBuilder.ts`. Building the row after the merge saves doing it twice.
- It belongs to no graphics quality level: it costs too little. Insets get it with the other graphics settings. No Rust change, since it is not a shared setting.

## How an agent checks it

- `window.__tc3d.tugs.state()` lists each tug: callsign, phase and seconds into it, kind, position, heading, angle to the aircraft, bar length, fade, how the nose wheel was found, and the source.
- `tugs.why(callsign)` says why an aircraft has no tug: too short, unknown type, VATSIM only, heading not true, on a runway, not moving back, or setting off.
- **Traffic to look at:** an imported replay file with vNAS samples, made from the motion suite's synthetic flights: a straight push, a 90 degree push each way, a push with a pause, a push cut short by a taxi. It needs no login or live feed.
- **Live:** a YAAT room pushes and pulls aircraft on command, at 5 kt.
- **Pictures:** `scripts/dev/stills/shoot.ts` gets a plan with a B738, an A320, a CRJ7 and a B77W, hitched straight and at 30 degrees, by day and at night.

## Tests

- **Rule** (`tests/motion/pushbackTug.test.ts`): each row of the two "not a push" and "cut short" tables; both thresholds from just under and just over; a pause of 24 s and of 26 s; the A320 of `sim.ts` through its curved push; a parked aircraft with noise.
- **No memory:** the state at an instant is the same whether reached by playing, by scrubbing back or by a first look, for every instant of a push.
- **Placement:** heading north and pushed south puts the tug north of the nose, facing south; a turn puts it on the outer side; the bumper is never closer than 0.4 m to the nose tip going straight; the angle never passes 60 degrees.
- **Nose wheel:** a small glTF per rule, plus every row of the built-in table lying between the model's middle and its tip.
- **Pool:** a 25th push draws the nearest 24; turning the setting off frees all; a failed load leaves the aircraft drawn.
- **Relay:** `headingIsTrue` survives the trip to a remote browser, and a host that predates the field reads as not true for RealTraffic.
- No test waits on real time: the rule takes the time as an argument.

## Steps to build it

Tool calls are a rough guess per implementer run.

| # | Step | Files | Calls |
|---|---|---|---|
| 1 | Record real pushes from vNAS and RealTraffic and set the thresholds from them. Needs the owner's sign-in and live traffic | A dev script in `scripts/dev/`; this document | 30 |
| 2 | The push rule and phases, with their tests | `utils/aircraft/pushbackTug.ts`, `constants/pushbackTug.ts`, `aircraftTimelineStore.ts` (reading a callsign's drawn samples), `tests/motion/pushbackTug.test.ts` | 60 |
| 3 | The nose wheel: three rules, the built-in table and its script | `utils/gltf/groundDataComputation.ts`, `utils/gltf/types.ts`, `utils/gltfAnimationParser.ts`, `constants/builtinNoseWheels.ts`, `scripts/dev/` | 50 |
| 4 | Drawing: placement, pool, fades, the harness, with the CC0 tug as a stand-in; the cost reading | `utils/tugPlacement.ts`, `hooks/usePushbackTugs.ts`, `CesiumViewer.tsx`, `useAircraftModels.ts` (says which aircraft it drew), `useAgentHarness.ts`, `types/harness.ts` | 90 |
| 5 | The relay carries `headingIsTrue` | `src-tauri/src/server.rs`, `types/remote.ts`, `SettingsSharedWorkerService.ts`, `useRemoteObservations.ts`, their tests | 25 |
| 6 | The two tug models, by the modeller, then an art review | `scripts/ground-vehicles/`, `src/renderer/public/`, `CREDITS.md` | 120 |
| 7 | Night lights and beacon | `hooks/usePushbackTugs.ts`, `utils/sceneryLight.ts` | 25 |
| 8 | The setting, the user guide, the changelog, a Task Index row | `types/settings.ts`, `settingsStore.ts`, `registry/models.ts`, `USER_GUIDE.md`, `CHANGELOG.md`, `docs/architecture/aircraft-drawing.md` | 30 |

- 2 and 3 can run side by side; 4 needs both. 5 stands alone.
- 6 and 7 need `feat/custom-scenery` on `main`: the Blender helpers and the light shader live there. 8 is best after `feat/settings-drawer`.
- Step 4 brings the setting's field, off, so users see nothing. Step 8 adds its row and turns it on.

## Risks

- **Real feeds may differ from the sums here.** Step 1 comes first for that reason.
- **Simulator push tools are not real tugs.** Some turn an aircraft almost on the spot; the 60 degree limit then leaves the tug at an angle the movement does not match.
- **A fading model is drawn see-through** for about a second, and its far side may show through its near side.
- **Close neighbours:** the tug drives off without looking and can pass through another aircraft or a building.

## Terms

- *Bar*: the tow bar between a tug and the nose gear.
- *Hitch*: the point where the tug holds the aircraft, its nose wheel.
- *Push*: one unbroken pushback, pauses under 25 s included.
- *Towbarless tug*: a low tug that grips the nose wheels itself.

## OPEN CHOICES FOR THE OWNER

The recommendation comes first in each. **[picture]** marks a choice to make from the picture page.

### 1. Which tugs **[picture]**

- **A. Two kinds:** a small tug with a tow bar up to the B757-200, a wide low towbarless one for wide-bodies. Worst case: two models to build, and an airport known for towbarless tugs shows tow bars on its A320s.
- **B. One tow-bar tug, scaled up for wide-bodies.** Worst case: at a B777 it looks like a toy blown up, with a cab door three metres high.
- **C. Towbarless for all, in two sizes.** Worst case: on a 737 or a regional jet its body cuts into the low nose.

### 2. Where the models come from **[picture]**

- **A. Build them here.** Worst case: about 120 agent calls and a second round after the art review.
- **B. Ship the free CC0 tug, and build only the wide-body one.** Worst case: the two look like they come from different games.
- **C. Convert FlightGear's tugs.** Worst case: old, coarse models that need as much work as new ones.

### 3. How the tug arrives **[picture]**

- **A. Fades in, hitched, as the push begins:** about 2 s in on vNAS, 10 s on RealTraffic. Worst case: on RealTraffic the aircraft slides alone for 10 s, then a tug appears at its nose.
- **B. Stands hitched at every parked airliner.** Worst case: tugs at 60 gates all evening, most of which never push, and three times the cost.
- **C. Vanishes and appears with no fade.** Worst case: it pops in and out in plain sight of the tower.

### 4. How the tug leaves **[picture]**

- **A. Waits 25 s, backs off, drives 30 m toward the stand, fades;** about 50 s in all. Worst case: it drives through a parked neighbour.
- **B. Fades in place 10 s after the stop.** Worst case: every push ends with a tug dissolving at the nose.
- **C. Stays at the nose until the aircraft taxis.** Worst case: it stands there for ten minutes, then vanishes as the aircraft rolls through it.

### 5. Which aircraft get one

- **A. 19.5 m and longer:** airliners, regional turboprops and large business jets. Worst case: a Challenger at a small field, moved by hand in real life, gets an airline tug.
- **B. Airliners only.** Worst case: a hand-kept list of types, and a Gulfstream slides back alone.
- **C. Every jet and twin turboprop from 13 m.** Worst case: a tug as big as the King Air it pushes.

### 6. Turn the nose wheels with the tug **[picture]**

- **A. Not in the first version:** the wheels stay straight. Worst case: close up in a tight turn, the bar stands 30 degrees off the wheels it is fixed to.
- **B. Turn them on models that can:** 144 of the 244 measured have a steering clip. Worst case: about 40 more agent calls, and two A320s side by side behave differently.

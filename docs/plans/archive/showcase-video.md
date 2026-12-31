# Showcase video for the next release: shot list

For TC3D-495 (Make a showcase video for the next release: buildings, weather and scenery). 15 shots, 90 seconds, approved by the owner (shot 5b was added at their wish). The video is finished: the cut, its takes and the text for YouTube lie in `X:/dev/towercab-3d.wt/_kept/showcase/`. Every shot but 13 stands in `scripts/dev/film/plans/showcase.json`, shot 13 is three stills of the desktop app, and the edit is built by a script ("The cut", below).

## 1. What is filmed and what is not

Taken from the "Unreleased" section of the changelog.

### Added

| Bullet | Filmed | Shot, or why not |
|---|---|---|
| KSFO, KLAX, KDEN, KOAK, KSJC, KSMF, KMRY, KRNO, KSTS … | Yes | Shots 1, 3, 4, 9, 10, 11, 14 |
| New Official scenery page in Mods and Scenery (desktop … | Yes | Shot 13 |
| Picking an airport that has official scenery now offers … | No | Shot 13 says the same thing |
| Scenery mods can replace an airport's generic 3D buildings … | No | For people who make scenery; shot 14 shows the result |
| A checker for scenery mods comes with the app … | No | A tool for people who make scenery |
| Rain now leaves droplets and running streaks on the … | Yes | Shot 7 |
| Click or tap an aircraft's label to follow it … | Yes | Shot 5 |
| New Graphics Quality choice at the top of Settings … | No | A menu; it cannot be read on a phone |
| Settings has a search field, and Changed lists every … | No | A menu |
| 3D Buildings can now draw only the airport's tower … | No | Switches; what they do is to draw less |
| The official scenery of Oakland, San Jose and Monterey … | Yes | Shots 2, 4, 7 |
| New Tower Cab From Outside setting shows the inside … | Yes | Shot 2 |
| Back to Cab, first in the Defaults menu and … | No | A button; one press, nothing new to see |
| New Building Detail setting under Settings → Scene; iPads … | No | Mostly for iPads and phones |

### Changed

| Bullet | Filmed | Shot, or why not |
|---|---|---|
| Settings is now a drawer at the right edge … | No | A menu; small text does not read in a video |
| Settings has new General, Connections, Traffic & Labels, Aircraft … | No | A menu |
| In Settings, a dot marks each page you changed … | No | A menu |
| Expert settings stay out of the way until you … | No | A menu |
| The Cesium token, Google Maps key and RealTraffic license … | No | Keys must never be near the camera |
| Mods moved from Settings to their own Mods and … | Yes | Shot 13, the page only |
| Tower mods no longer draw: turn yours into a … | No | A notice for people with old mods |
| Reposition now moves the cab of your own scenery … | No | For people who make scenery |
| The Mac app is now signed and notarized by … | No | An install matter; goes in the release notes |
| Fog, haze and smoke now each have their own … | Yes | Shot 6 |
| The app runs much smoother, most of all with … | No | Only a side by side with the old version would show it |
| With three or more insets open, they now take … | No | Shows only as a steadier picture |
| New installs and Reset now start with settings that … | No | Starting values; nothing to see |
| Edge smoothing, ambient occlusion, HDR and aircraft outlines now … | No | About not having to restart |
| Rain and snow now fall behind buildings and stay … | Yes | Shots 8 and 9 |
| Insets now show the reported rain, snow and lightning … | No | Small in the picture; shots 7 to 9 show the weather better |
| In rain the ground turns dark and wet, with … | Yes | Shot 8 |
| Weather quality now also sets how much rain and … | No | A choice between more and less snow and rain |
| The label of the aircraft you follow has a … | Yes | Shot 5 |
| The tower camera now stands at the real cab … | No | Seen in every cab shot, but no viewer can tell |
| Fog is now as thick as the reported visibility … | Yes | Shot 6 |
| A weather report that gives a vertical visibility (VV) … | No | The picture is only grey |
| The interpolated weather line now marks thunderclouds and towering … | No | A line of text |
| Clouds now billow with ragged edges (smooth at Low … | Yes | Shot 10 |
| Clouds now take the shape the report calls for … | Yes | Shots 10 and 11, the anvil in 11 |
| Clouds now take the light of the hour: cream … | Yes | Shot 10 |
| Clouds no longer shimmer, and at High Weather quality … | Yes | Shots 6 and 10 |
| Clouds now drift with the reported wind, faster the … | Yes | Shot 10 |
| Lightning now lights the clouds from inside and the … | Yes | Shot 11 |
| Lit windows on 3D buildings follow the airport's local … | Yes | Shot 12 |
| Lit windows on distant 3D buildings are brighter, so … | Yes | Shot 12 |
| Low terminal parts now draw as glass walls, not … | Yes | Shot 8 |
| Round control towers show a window strip on every … | No | No view of one has been picked yet; add to shot 8 if its airport has one |
| Exporting settings now also includes those shared with remote … | No | A file matter |

The walls by building type came with v0.3, so they have no bullet here. They are still seen, in shots 8 and 12.

## 2. The shots

- **Heights** are over the ground. The app's camera hook takes heights over the ellipsoid, a smooth model of the earth, so each one is converted when the plan is written.
- **Times** are the app's **Fixed Time**, which follows the sun at the airport's longitude. In winter that is close to the clock. In summer the clock is about an hour later.
- **Sunset** is worked out for the middle of January: about 17:00 in California and Reno, 16:25 in Seattle. If the filming moves, shots 8, 9, 10 and 12 move with the sun.
- **Forced weather** is set through the app's test hook, which holds clouds, rain, snow and wind. Visibility and fog are set again before every take.
- Every shot has one caption, low on the left. The airport's code stands small in a corner.

### Shot 1, 0:00 to 0:07 (7 s): "Airports as they stand today"

- **Place:** KSFO, from the airfield east of the terminals, looking at the tower and the International Terminal.
- **Camera:** One move. Start at 37.6185, -122.3745, about 870 m from the tower, where the "terminal" view of the comparison pictures stands (`terminal-day` in `scripts/dev/stills/plans/release.json`). Fly toward the tower and rise to 75 m over the ground, ending 500 m from it, aimed at 45 m up the tower all the way (heading about 251). About 45 m a second, slow at both ends.
- **Local time:** 08:00, low morning sun from behind the camera.
- **Weather:** Clear with a few clouds at 4,000 ft, 10 miles. Forced.
- **Traffic:** The San Francisco replay: aircraft at the gates, one taxiing.
- **What could go wrong:** Terminal 2 stands between the camera and the tower; check that the path clears it. Buildings may sharpen during the flight: fly the path once first, so they are loaded.

### Shot 2, 0:07 to 0:15 (8 s): "Inside the tower cab, by DN"

- **Place:** KSFO tower: first from outside, then from the controller's eye.
- **Camera:** One cut inside the shot. Outside, 3 s: from 40 m on bearing 110 at eye height, push in to 25 m. Inside, 5 s: eye still, 4 degrees down, turn from bearing 118 to 70, about 10 degrees a second. The brief of the cab names all of these views.
- **Local time:** 10:00.
- **Weather:** As shot 1.
- **Traffic:** The same replay. The inside half starts as UAL697 lifts off runway 1R.
- **What could go wrong:** The cab is still being built. The outside half needs **Tower Cab From Outside** on, and sky in the glass may hide the room; try bearings 20 and 200 too. The credit "Tower cab by DN" is the agreed wording.

### Shot 3, 0:15 to 0:20 (5 s): "KLAX's Theme Building, day and night"

- **Place:** KLAX, the Theme Building, from bearing 190, 110 m away, aimed at 18 m up.
- **Camera:** One drift of 3 m sideways over the 5 s, filmed as two takes of 2.75 s: day covers its first part, night its last, and both cover the 0.5 s in the middle where they dissolve.
- **Local time:** 11:00, then 19:30.
- **Weather:** Clear. Forced.
- **Traffic:** None.
- **What could go wrong:** The night picture known to look good is from bearing 320, 120 m. If the violet light is weak from bearing 190, shoot both from 320. The two takes must stand at the same places during the dissolve, or it jumps: change both paths together.

### Shot 4, 0:20 to 0:27 (7 s): "The tower cab, drawn around you"

- **Place:** Four cabs, 1.75 s each: KOAK, KSJC, KMRY, KSMF. The airport name stands small in a corner.
- **Camera:** Three cuts. Each from the controller's eye, 4 degrees down, turning 6 degrees: KOAK from bearing 160.7, KSJC from 336.6, KMRY from 97.6, KSMF from 2. These are the views the app opens with.
- **Local time:** 09:00, 11:00, 13:00, 15:00, so the light moves on with each cut.
- **Weather:** A different sky each: clear, few, scattered, broken. Forced.
- **Traffic:** None needed.
- **What could go wrong:** KSMF is still being built. Four cabs in 7 s may look alike; if so, let the last one tilt down to the desk. Turn the same way in all four.

### Shot 5, 0:27 to 0:33 (6 s): "Click a datablock to follow it"

- **Place:** KLAX, from 30 m south of the tower, outside the cab, at the height of the cab's eye, looking south-east. From the click on, 140 m from the aircraft.
- **Camera:** 14 degrees wide, 3.6 degrees down, turning right by a degree a second from heading 122.5, which brings the aircraft to the middle. After 1.5 s a cue does what a click on the datablock does, and the picture jumps to the app's own follow camera.
- **Follow camera:** Orbit mode, 8 degrees up, on the aircraft's left and 67 degrees round from straight behind. The sun is on that side, and the tower and the Theme Building pass behind the aircraft.
- **Local time:** 15:30.
- **Weather:** Clear. Forced.
- **Traffic:** The Los Angeles replay from second 68: CPA881 rolls on runway 25R and lifts off 4 s into the shot. Parked aircraft show no datablock.
- **What could go wrong:** Datablocks must show here, but no panels or buttons. The pointer is drawn in the edit, at a place written in the cut list: when the path, the start second or the datablock's size changes, read the place anew from the clip, 1.4 s into the take.

### Shot 5b, 0:33 to 0:37 (4 s): "Landing gear retracts after takeoff"

- **Place:** KLAX, 55 m from the aircraft of shot 5, just after it has left runway 25R.
- **Camera:** The app's own follow camera in orbit mode from the first frame on, 12 degrees below the aircraft and 44 degrees wide. It stands on the aircraft's left, the sunny side, 54 degrees round from straight behind, and drifts evenly to 46 degrees.
- **Local time:** 15:30.
- **Weather:** Clear. Forced.
- **Traffic:** The Los Angeles replay from second 74: CPA881 climbs out, and its gear starts to fold as it passes 150 ft over the ground, about half a second into the shot. No datablocks.
- **What could go wrong:** The gear folds fast at first and slowly at the end, so half a second in the start second changes the shot. From the side or from the front, an engine hides a main gear or the nose gear leaves the picture. A test picture holds the replay still, which keeps the gear down: judge the folding in a rendered clip.

### Shot 6, 0:37 to 0:42 (5 s): "Fog as thick as reported"

- **Place:** KSFO, from the start point of shot 1, looking at the tower and terminals.
- **Camera:** Still camera with a slow push of 20 m. The fog does the moving.
- **Local time:** 08:30.
- **Weather:** Fog. Visibility goes from 6 miles to 1 mile during the shot; broken cloud at 600 ft moves behind the tower. Cloud time runs about 20 times faster. Forced.
- **Traffic:** None.
- **What could go wrong:** The tower is about 870 m away, so at 1 mile it is pale and below that it is gone. Fog changes ease in, so start the change early. Fog forced by hand is lost when the next weather report loads; force it again just before.

### Shot 7, 0:42 to 0:47 (5 s): "Raindrops on the tower cab windows"

- **Place:** KSMF, inside the tower cab, looking north along the airfield (bearing 2).
- **Camera:** A slow turn of 10 degrees to the right over the 6 s of the take, slow at both ends; the cut shows its first 5 s.
- **Local time:** 14:00.
- **Weather:** Heavy rain, overcast at 2,000 ft, 4 miles, wind 160 at 15 kt. Forced. Let it rain for 30 s before the take.
- **Traffic:** None.
- **What could go wrong:** Fine drops can turn to mush in YouTube's compression: record and upload at 1440p or more. Droplets show only inside the cab, and only at Medium **Weather quality** or higher.

### Shot 8, 0:47 to 0:52 (5 s): "Rain turns the ground dark and shiny"

- **Place:** KSFO, the apron side of Terminal 2, about 360 m north-east of the tower.
- **Camera:** A low glide of 25 m, from 6 m to 4 m over the ground, along the glass front at 5 m a second, heading 189 and 8 degrees down.
- **Local time:** 16:45, just before sunset, with the windows lit.
- **Weather:** Moderate rain, overcast at 2,000 ft, 4 miles, wind 200 at 12 kt. Forced, with the ground held fully wet.
- **Traffic:** None.
- **What could go wrong:** From this low the satellite picture on the ground looks soft; the water hides some of it. Splashes and reflections show only near the camera.

### Shot 9, 0:52 to 0:58 (6 s): "Snow now falls behind buildings"

- **Place:** KRNO, 300 m from the tower on bearing 262, looking back at it.
- **Camera:** A slow rise from 5 m to 20 m, always aimed at the tower at 33 m up.
- **Local time:** 17:00, about sunset.
- **Weather:** Moderate snow, broken at 3,000 ft, 2 miles, wind 340 at 10 kt. Forced.
- **Traffic:** None.
- **What could go wrong:** Snow does not turn the ground white in the app, so keep the ground low in the picture. Flakes against a pale sky vanish; keep dark walls behind them.

### Shot 10, 0:58 to 1:04 (6 s): "Clouds turn orange at sunset"

- **Place:** KMRY, 300 m from the tower, on the side away from the sun, so the tower stands dark against it. In mid January that is bearing 60, looking 240.
- **Camera:** Still, aimed high, with two thirds of the picture sky. A slow push of 15 m.
- **Local time:** 16:22 to 16:52, the last half hour or so before sunset, run during the shot.
- **Weather:** Scattered at 4,000 ft and broken at 12,000 ft, wind 270 at 25 kt, 10 miles. Forced. Cloud time runs about 30 times faster.
- **Traffic:** None.
- **What could go wrong:** Known good views here are from bearings 22.6 and 262, not 60: test it. Hills or trees may stand in the way. Use High **Weather quality**, or cloud edges will not follow the tower cleanly.

### Shot 11, 1:04 to 1:10 (6 s): "Lightning lights the clouds from inside"

- **Place:** KDEN, the tented terminal with the tower beyond it: the `scenery-kden` view of the comparison pictures (39.846, -104.6677, heading 317).
- **Camera:** Still, tilted up 4 degrees, with a slow drift of 10 m to the right.
- **Local time:** 17:06.
- **Weather:** Thunderstorm: broken cumulonimbus at 4,500 ft, 10 miles, no rain at the camera. Forced, with flashes set off toward bearing 317 at 1, 4 and 5.2 s.
- **Traffic:** None.
- **What could go wrong:** The anvil may be too dark or too near to read. Avoid a fast flicker, for viewers who are sensitive to it.

### Shot 12, 1:10 to 1:19 (9 s): "Windows go dark late at night"

- **Place:** KLAX, above the tower, looking east to the hotels and offices of Century Boulevard (heading 82).
- **Camera:** Still, 40 m over the eye of the tower cab, 2 degrees down, 30 degrees wide. Only time moves.
- **Local time:** 16:54 to 03:00 in 8 s, then hold 1 s. A small clock in the corner shows the hour.
- **Weather:** Clear, no moving clouds. Forced.
- **Traffic:** None: aircraft would not match the clock.
- **What could go wrong:** Hand-made models keep their lights all night, so keep them out of the middle of the picture. The time slider moves in half hours; the shot list's clock sets it finer.

### Shot 13, 1:19 to 1:23 (4 s): "Official scenery, in Mods and Scenery"

- **Place:** The desktop app, on the **Official scenery** page, with KSMF in the picture.
- **Camera:** Three stills of the page, before the download, during it and after it. The edit zooms to the airport cards, and the pointer presses KSMF's download button.
- **Local time:** Any.
- **Weather:** Any.
- **Traffic:** None.
- **What could go wrong:** The page exists only in the desktop app: a browser does not show it. The airport must not be downloaded yet, and the packages must be published. Show no other settings page, since keys are kept there.
- **How to take it:** "Stills of shot 13", below.

### Shot 14, 1:23 to 1:30 (7 s): "San Francisco, lit at night"

- **Place:** KSFO, over the airfield on bearing 118 from the tower, looking back at it with the lit terminals behind.
- **Camera:** One pull back and up, slow at both ends: from 250 m away and 60 m high to 400 m and 75 m, in 5 s, about 30 m a second on average, aimed at 45 m up the tower. Then hold 2 s for the end title.
- **Local time:** 19:30.
- **Weather:** Clear with a few clouds, 10 miles. Forced.
- **Traffic:** The San Francisco replay, with one landing in the picture if it can be timed.
- **What could go wrong:** The red lamps burn steadily at KSFO, as far as any source shows, so do not wait for them to flash. The cab is meant to be dark. Dark blue areas turn blocky on YouTube: upload at high quality.

**Sum:** 7 + 8 + 5 + 7 + 6 + 4 + 5 + 5 + 5 + 6 + 6 + 6 + 9 + 4 + 7 = 90 seconds.

**If it must be shorter,** drop shot 13 and put its words on the end title: 86 seconds.

## 3. What has to exist before filming

**Builds**

- **A test build of the release's own commit.** The hook that sets camera, time and weather is not in the build people download. So the same code is built as the release is, with that hook left in by an optional flag ("Decided", below).
- Official scenery downloaded for KSFO, KLAX, KOAK, KSJC, KMRY, KSMF, KDEN and KRNO, in the released versions. The cabs of KSFO, KLAX and KSMF must be finished. If one is not, its shot falls back to KOAK's cab.

**Saved replays**

- The traffic comes from two YAAT scenarios beside the film script, not from live traffic: San Francisco for shots 1, 2 and 14, Los Angeles for shots 5 and 5b. How to record them, and the second at which each landing, takeoff and taxi comes, is in [their README](../../../scripts/dev/film/traffic/README.md).
- An export holds the whole replay buffer, so set **Replay Buffer Duration** to cover the take.
- Shot 5 follows CPA881, a Cathay 777, off runway 25R, from outside the cab: inside it, desks and window posts hide the roll.
- Before filming, look at the gates once more with the official scenery installed: the replays were checked against the generic buildings.

**Settings**

- **Graphics Quality** Ultra, or High if Ultra drops frames. **Weather quality** High. **3D Buildings** on for everything. **Tower Cab From Outside** and **Droplets on the glass** on.
- Nights are as dark as the app makes them when it is new (**Night Brightness**, 16%). No take changes that.
- Panels hidden in every shot but 13. Datablocks hidden in every shot but 5.

**Recording**

- **A small camera script.** `scripts/dev/film/film.ts` moves the camera along a path, runs the clock and marks the start and end of each take (`docs/DRIVING_CONVENTIONS.md`, "Film a take with the tracked script").
- **Drawn frame by frame on the Windows builder** (`film.ts --render 60`), so neither the owner's screen nor a fast graphics card is needed. Trials of shots 2, 5, 7 and 10 came out even, with airline liveries in 2 and 5. A take is 5 to 7 minutes of drawing.
- **Test stills of every start and end picture,** with the stills tool, before any filming. Shots 8, 10 and 12 need them most.

**Edit and publishing**

- Licensed music, and the licence kept with the project.
- Credits in the end title or the description: "Tower cab by DN", OpenStreetMap contributors, Cesium, and the imagery provider. The map credits are hidden together with the panels, so they must come back here. The lines to print are in [showcase-video-terms.md](showcase-video-terms.md), "Credits to print".

The comparison pictures of TC3D-652 (Compare each release in screenshots with the one before and with v0.2.0) share views with shots 1, 6 and 11. Good new views from this list can join that plan.

**Stills of shot 13**

The tools and the pictures lie in `X:/dev/towercab-3d.wt/_kept/showcase/`, in `shot-13-tools/` and `cut/shot-13/`.

1. Copy `film.conf.json` to `.tmp/routed/film-app/`. It gives the app the identifier `com.towercab.viewer.film`, a hidden window and no model converter.
2. Build it through the gate: `pnpm exec tauri build --debug --no-bundle --config src-tauri/tauri.dev.conf.json --config src-tauri/tauri.agent.conf.json --config .tmp/routed/film-app/film.conf.json`.
3. Save the registry key `HKCU\Software\Classes\tc3d` with `reg export`: every start of the app points the `tc3d:` links at itself.
4. Start it with `start.ps1 -Exe <tree>\src-tauri\target\debug\towercab-3d.exe -Port 9333`, which prints its process id.
5. Run `node drive.mjs 9333 steps.json` in the folder the pictures shall go to. It presses **Not now** (the copy gets no Cesium token), opens the page and downloads KSMF into the copy's own store.
6. Stop the app with the gate's `stop-tree <pid>`, bring the key back with `reg import`, and move the two folders named `com.towercab.viewer.film` under `%APPDATA%` and `%LOCALAPPDATA%` to the Recycle Bin.
7. Copy the three pictures to `.tmp/routed/film/showcase/`.

**The cut**

`scripts/dev/film/cut/cut.ts` builds the video from the takes. Every word and time stands in `scripts/dev/film/cut/showcase.json` beside it. A take whose clip is missing is filled with a slow push over its test picture, and the run names it.

The converted models, the replays and the music lie outside git: they go to `.tmp/routed/fsltl/`, `.tmp/routed/replays/` and `.tmp/routed/music/resolutions.mp3`. Film all takes, or some with `--only`, then build the cut:

```
pwsh -NoProfile -File scripts/dev/gate-with-ion-token.ps1 --log .tmp/film.log --timeout 14400 --slot heavy --env TC3D_MSFS_DIR=.tmp/routed/fsltl -- pnpm exec node scripts/dev/film/film.ts scripts/dev/film/plans/showcase.json --render 60
pwsh -NoProfile -File tools/gate.ps1 run --log .tmp/cut.log --timeout 3000 --slot heavy --os windows -- pnpm exec node scripts/dev/film/cut/cut.ts scripts/dev/film/cut/showcase.json
```

The video, a contact sheet and a report come to `.tmp/routed/film/showcase-cut/`.

## 4. The arc

It opens in the morning at San Francisco, flying in to the tower and then looking out from inside its cab. The middle goes from the finished airports into the weather, fog, rain, snow, sunset and storm, and then lets one night pass over a city as its windows go dark. The last picture is San Francisco's tower at night, red lamps lit, terminals glowing behind it, while the camera draws back.

## 5. Decided

By the owner:

- **The set of test pictures is approved** for filming.
- **The list stands as written.** Where a view looks poor in its test pictures, the fallback named with the shot is used: shot 8 stands at San Francisco for Seattle, shot 12 at Los Angeles for San Jose.
- **It is filmed from an optimized build of the release's exact code,** with the dev tools built in by an optional flag, since the installed app has no way to set camera path, time and weather. Filming starts once the code is locked and does not wait for the release.
- **The music is "Resolutions" by Scott Buckley** (free with credit, CC BY 4.0): calm, building slowly into the sunset shot. The cut runs 90 s from 0:11.4 of the track; the file and its sources lie in `X:/dev/towercab-3d.wt/_kept/showcase/music/`.
- **FSLTL aircraft are shown, with credit in the description.** The owner has the FSLTL team's OK, which their public terms ask for.
- **The map imagery is Bing,** as the app starts with, so that viewers see what they get. The owner decided this knowing that no Microsoft page read allows or forbids it ([showcase-video-terms.md](showcase-video-terms.md)).

By the orchestrator, open to the owner:

- **Shot 13 is taken in a copy of the desktop app with an identifier of its own,** so that its scenery store is empty and nobody's own store is touched.
- **Airlines whose type FSLTL lacks are drawn as the closest type of the same airline** (a United 737-800 for a 737 MAX 8). The owner sees them in the first renders.

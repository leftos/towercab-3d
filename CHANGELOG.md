# Changelog

All notable changes to TowerCab 3D will be documented in this file.

## [Unreleased]

### Added
- Press **B** for binoculars: the view zooms in on the aircraft you follow, or on the point under the mouse. Hold or tap; the wheel changes the strength.
- KIAD joins the official scenery with its real control tower, the old one of 1962 and the main terminal; you look out from the height of the new cab.
- KJFK joins the official scenery with its real control tower, the TWA Flight Center and the TWA Hotel with its parked Constellation, lit at night; you look out from the height of the tower's cab.
- A scenery mod can now replace one part of a map building whose outline covers several, and the rest stays; the modding guide shows how.
- When the report says so, drifting snow now streams low over the field with the wind, and blowing snow hides what stands in it.
- After snowfall, snow now lies on the ground and on level roofs, as deep as the airport's last reports make it; the control tower's roof turns white too.
- Lakes and rivers near airports with a tower now mirror the evening sky like the sea, and stay open water when snow lies.
- An aircraft that rejects its takeoff now raises its spoilers and opens its thrust reversers until it has slowed to 40 knots.
- A tug now pushes airliners back from the gate, with vNAS or RealTraffic data; **Pushback tugs** under Settings → Aircraft models switches it off.

### Changed
- Converted FSLTL and AIG models are now kept and reused after a restart without a cache folder of your own; Clear cache removes them.
- The size limit for converted models now always holds: those used longest ago are deleted first, never one that is on screen.
- A livery you have installed for an aircraft's registration, or its exact type and airline, now wins over a VMR rule; rules fill the gaps.
- Weather now loads with that of the stations around the airport, so an airport close by shows its own at once.
- Each device now keeps its own last view of every airport, insets included; a browser no longer takes over or replaces the desktop's.
- An airport you have no view of on this device now opens at its saved default view, also from the menu.
- Bookmarks and default views saved on one device now show on your other open ones at once, with no reload.
- Going back to the main menu now closes the insets; they come back when you choose the airport again.
- RealTraffic's real-world aircraft stop while you are in a vNAS session, and come back when you leave it.
- After a shower, wet runways and aprons now take on a little of the clearing sky's blue instead of a flat grey haze.
- Puddles on wet ground now grow with the rain of the last hours; after long or heavy rain they stand as large, shining pools.
- An airport picked from the main menu is now flown to, as from one airport to another; before, the view jumped there.
- Low clouds near the horizon at High **Weather quality** are now smooth, without the fine speckle.
- The performance monitor (**F1**) now also shows the slowest frames, your setup, settings and memory, and **Copy text** copies it all for a report.

### Fixed
- Runways at US airports now lie where the FAA says; at many airports the ends stood 15 m or more beside the real runway.
- A browser on another device now gets your converted aircraft models without a cache folder being chosen, and sees no other file in that folder.
- Clear cache now puts aircraft back to their built-in models at once, until their own liveries are converted again.
- After Clear cache or a new cache folder, browsers on other devices now drop the old models too, with no reload.
- The model cache's count and size in Settings now match what is on the disk, and Clear cache says when a model in use could not be deleted.
- Choosing another model cache folder now takes effect at once; aircraft used to keep models from the old one until a restart.
- A private aircraft whose own livery is not installed is now drawn as its own type, no longer in an airline's paint or as another type.
- The Fokker 50, 70 and 100, the CRJ1000, the Islander and the Beluga are now drawn by their real size.
- A livery whose paint is missing from your FSLTL or AIG folder is now passed over, and the aircraft wears another one.
- One failed conversion or a lost connection no longer hides a livery until you restart; another livery of the airline stands in meanwhile.
- Converted FSLTL and AIG models are still drawn when the Community folder cannot be reached, as with an unplugged drive; the app says so.
- A 777-300 without a model of its own is now drawn with one of its own length, not a 777-200's.
- A click in an inset now gives it the keyboard again, so its camera keys work at once.
- One tap on the + or - button of a touch screen now zooms by one step, not two.
- The server addresses in Settings can now also be copied in a browser on another device.
- The height shown in the top-down view is now really in feet; it was metres with the label ft.
- Saving a tower position with Shift now works, also from a browser, and the camera stands at the same place after a restart.
- **M** now turns the measuring tool on and off, as the keyboard help always said.
- Opening a replay file now shows every aircraft as the file has it; some kept their wheels, gear or label from what was on screen before.
- In an instant replay, aircraft no longer leap ahead where the data changed between VATSIM and vNAS; they catch up smoothly.
- An aircraft that left while you watched an instant replay is no longer shown standing there, or flying on, in the next one.
- Bookmarks and default views saved on one device no longer vanish when another device or tab saves later; reload tabs left open during the update.
- When the weather service is too busy to answer, the app now asks again after a minute instead of five.
- A browser on another device now gets the smooth vNAS positions also when you join or change a session after it connected.
- Phase labels such as Rolling and Roll Out now name the runway the aircraft is on, and its right end.
- Connecting to vNAS a second time now works also while an earlier sign-in is still open: when that one fails, the new one goes on.
- RealTraffic's aircraft now come back by themselves after a failed request, a lost session or a server that could not be reached.
- Closing an airport now stops loading RealTraffic's aircraft around it.
- A browser on another device can no longer change the desktop app's traffic source, radius and parked aircraft limit.
- A browser on another device now keeps your view when you reload the page, also for an airport picked from the menu.
- A browser on another device now reconnects by itself after a lost network, sleep or a restart of the desktop app.
- A RealTraffic aircraft shown in a browser on another device now faces the way its data says, also while it is pushed back.
- The official scenery of all ten airports now stands where the satellite picture has it, about 1.5 m further west.
- RealTraffic aircraft at airports near sea level, such as KSFO and KBOS, no longer jump up about 30 m when a report is late.
- Rain and snow no longer fall through the clear air above the clouds.
- An inset opened later now shows its clouds where the main view has them.
- An airport without a weather report no longer shows the rain, clouds and fog of the last airport you visited.
- An inset opened once traffic has loaded now draws each aircraft as its own type, not nearly all as Boeing 737s.
- Insets no longer keep old aircraft when you change the traffic source or open or close a replay file.
- A crafted link opened on your network can no longer run a stranger's web page as the app and read its settings.
- A scenery model that fails to load only in an inset is now listed under **Errors** on the **Mods and Scenery** screen.
- A mod whose manifest.json cannot be read is now listed under **Errors** too, with what is wrong and how to fix it.
- Mod models saved as .gltf with separate .bin and texture files now load in the desktop app.
- An airport picked while the camera is still flying is now the one you end at, in the view you left it in.
- Switching between 3D and the top-down view during a flight now takes effect at the landing.
- An aircraft followed during a flight no longer changes the view you come back to.
- Dragging the view while the camera flies to an airport no longer changes the view you saved there; the flight just goes on.
- A bookmark, a view reset or **Back to cab** used while the camera flies to an airport now takes effect at once and stays.

## [0.4.1-alpha] - 2027-01-02

### Highlights
- The new aircraft of FSLTL 1.7.4, such as its A321neo, 777-300ER and Embraers, no longer carry white boxes or float above the ground.
- FSLTL and AIG aircraft have all their wings, flaps and rudders in place, straight nose wheels, and their wheels on the ground.
- AIG's business jets and light aircraft no longer fly with chocks, open doors, stairs and tie-down ropes.
- Your FSLTL and AIG aircraft convert once more after this update, so some show a stand-in for a while.

### Changed
- Converted FSLTL and AIG models take up over a quarter less disk space, and their paint looks smoother from afar.

### Fixed
- The new aircraft of FSLTL 1.7.4, such as its A321neo, 777-300ER and Embraers, no longer carry white boxes or float above the ground.
- The Dash 8, A330, A380 and some other converted aircraft no longer stand up to 0.7 m above the ground.
- AIG's A380 has a wing on each side again, and its 787, A350, A330, 757 and 777 have all their flaps and slats in place.
- Rudders, elevators and ailerons of FSLTL and AIG aircraft no longer stand turned to one side.
- The nose wheel of FSLTL and AIG aircraft now stands straight; on more than a third of the models it was turned to one side.
- The wheels of FSLTL's new Twin Otter now turn as it taxis.
- AIG's business jets and light aircraft no longer fly with chocks, open doors, stairs and tie-down ropes.
- AIG's 787 no longer stands and flies with a flap on each wing turned up.
- FSLTL's Citation CJ4 and King Air 350 no longer carry a fuel hose and a power cable.
- AIG's Learjets are now drawn at their real size; they were up to 23% too large.
- Twelve FSLTL liveries, such as Volaris El Salvador and Sky Express, now show their paint instead of plain grey.
- AIG's Dash 8-311 and FSLTL's Bonanza now appear in their own paint; their models could not be converted before.
- Parts of FSLTL and AIG aircraft whose texture is missing are no longer bright magenta: solid parts are grey, see-through ones are left out.
- An airline's aircraft now wears its normal livery where you have it, not a special one that happened to come first, as with Air Serbia's A320.

## [0.4.0-alpha] - 2026-12-30

### Highlights
- Ten airports now have hand-made buildings and their real control towers, which you download on the new **Mods and Scenery** screen: KSFO, KLAX, KDEN, KOAK, KSJC, KSMF, KMRY, KRNO, KSTS and KAPC. At six of them you look out from inside the tower cab.
- The sky, sunsets, clouds and nights are drawn anew, and rain wets the ground and runs down the cab windows.
- Settings is now a drawer beside the live view, with a search field and one **Graphics quality** choice that sets every graphics setting at once.
- The app runs much smoother, most of all with insets open, and aircraft take off, land and taxi without stops and jumps.

### Added
- KSFO, KLAX, KDEN, KOAK, KSJC, KSMF, KMRY, KRNO, KSTS and KAPC have their real control towers, with landmarks such as KLAX's Theme Building and KDEN's tented terminal, modelled as they stand today and lit at night.
- New **Official scenery** page in **Mods and Scenery** (desktop app) downloads, updates and removes detailed airport buildings; a badge on the button counts updates.
- Picking an airport that has official scenery now offers the download in a banner, and the airport list marks those airports.
- Scenery mods can replace an airport's generic 3D buildings with hand-made models, lit after dusk and with flashing obstruction lights, in the main view and in insets.
- A checker for scenery mods comes with the app and finds faults before you load a mod; the modding guide now walks through making one.
- Rain now leaves droplets and running streaks on the tower cab windows; the new **Raindrops on the cab windows** switch turns them off.
- Click or tap an aircraft's datablock to follow it, in the main view and in insets.
- New **Graphics quality** choice at the top of Settings → Scene sets every graphics setting at once: Low, Medium, High or Ultra, with Custom for your own mix.
- Settings has a search field, and **Changed** lists every setting you changed, with a reset for each section.
- **3D buildings** can now draw only the airport's tower and its cab (**Tower cab only**), and **Buildings in insets** has its own switch.
- The official scenery of San Francisco, Oakland, San Jose, Monterey, Sacramento and Los Angeles draws the inside of the tower cab, by DN, around you.
- New **Tower cab from outside** setting shows the inside of a scenery's tower cab through its windows when you look at the tower from outside.
- **Back to cab**, first in the **Defaults** menu and as a button in the replay bar, puts you back inside the tower cab at airports whose view starts there.
- New **Hide datablocks behind buildings** setting, on by default, hides the datablocks of aircraft that stand behind buildings or terrain; the top-down view shows them all.
- New **Building detail** setting under Settings → Scene; iPads and phones start at Reduced, which draws distant walls without windows by day.

### Changed
- Settings is now a drawer at the right edge that you can resize: the view beside it stays live, and camera keys keep working.
- Settings has new General, Connections, Traffic & datablocks, Aircraft models, Scene (once Graphics), Weather, Camera & input and Storage & replay pages, where each setting you change gets a button that puts it back.
- In Settings, a dot marks each page you changed, links jump to its sections, and **Restart now** saves your changes and restarts the app.
- Advanced settings stay out of the way until you turn on **Show advanced**, and tags show what applies to all devices or needs a restart.
- The Cesium Ion token, Google Maps key and RealTraffic license key now show as dots until you press **Show**.
- Mods moved from Settings to their own **Mods and Scenery** screen in the bottom bar, which also says how to fix a mod that did not load.
- Tower mods no longer draw: turn yours into a scenery mod with the guide **Errors** links to. Camera views saved at its airport shift.
- **Reposition** now moves the cab of your own scenery mod, sets its camera and shows the result at once, without a restart.
- The Mac app is now signed and notarized by Apple, so it opens like any other app, without the Terminal command.
- Fog, haze and smoke now each have their own colour, no longer turn nearly black at sunrise, and take a soft rose tint toward a low sun.
- The app runs much smoother, most of all with insets open and while you turn the camera, because undrawn aircraft no longer take up time.
- With three or more insets open, they now take turns drawing when the main view cannot keep up, which keeps the main view smoother.
- Buildings now cast shadows on the ground at High and Ultra **Graphics quality**; the new **Building shadows** switch replaces **Aircraft Shadows Only**.
- Shadows now soften as the sun sinks and as clouds come, instead of going all at once at sunset; an overcast casts none.
- As the sun goes down, the ground, buildings, scenery, aircraft, tower cab, rain and snow now darken together, and heavy cloud dims them too.
- Nights are now dark for everyone: the new **Night brightness** slider replaces **Night-Time Darkening**, **Darkening Intensity** and **Aircraft Night Visibility**, and starts at 16%.
- 3D buildings now take their light from the airport's own sky: a wall no longer looks darker just for facing south, and buildings match the scenery models.
- New installs and **Reset** now draw darker shadows (50%); a **Shadow darkness** you already have stays as it is.
- New installs and **Reset** now start with settings that suit the device, with 3D buildings on for computers and iPads; your own settings stay as they are.
- Edge smoothing, ambient occlusion, HDR and aircraft outlines now take effect at once, without restarting the app.
- Rain and snow now fall behind buildings and stay out of the tower cab, follow the reported rate, fade in and out, and slow the app far less.
- Insets now show the reported rain, snow and lightning too, with fewer drops the smaller they are.
- In rain the ground turns dark and wet, with puddles, reflections and splashes near the camera; it dries within 10 minutes after the rain.
- **Weather quality** now also sets how much rain and snow is drawn: Medium draws 75% and Low 45% of what High draws.
- The datablock of the aircraft you follow has a dark blue box, and datablocks are spaced by their real size.
- The tower camera now stands at the real cab height at 292 US airports, mostly about 10 m lower; views you moved or saved stay as they were.
- Fog is now as thick as the reported visibility says: things farther away than that are practically gone, where before you saw well past it.
- A weather report that gives a vertical visibility (VV) now hides the sky in fog, instead of letting it show through overhead.
- The interpolated weather line now marks thunderclouds and towering clouds, as in SCT045CB.
- Clouds now billow with ragged edges (smooth at Low **Weather quality**), and drawing them slows the app far less.
- Clouds now take the shape the report calls for: flat low decks, separate fair-weather clouds, tall towering ones, and thunderclouds with an anvil.
- Clouds now take the light of the hour: cream under a low sun, orange at sunset, rose at dusk, with thin edges that glow toward the sun.
- Clouds no longer shimmer, and at High **Weather quality** their edges follow buildings, hills and aircraft exactly.
- The sun is now a smaller disc with a soft edge and a warm glow, without the green rim it had when low.
- The sky now goes from day through a deep orange and red sunset to night as a real one does, with a lighter noon blue.
- At night the brightest stars stand as clear points at their real places, in place of a dusty star picture.
- Far hills and buildings now fade into a haze in the colour of the sky behind them, instead of standing black against the evening glow.
- The sea now takes some of the evening sky's colour, instead of lying nearly black under a bright sunset.
- Clouds now drift with the reported wind, faster the higher they are, and stand still when it is calm.
- Lightning now lights the clouds from inside and the ground from its direction, every 4 to 12 seconds in a storm, instead of whitening the screen.
- Lit windows on 3D buildings follow the airport's local time: terminals stay lit, while homes, offices, schools and shops go mostly dark late at night.
- Lit windows are calmer: terminals and offices light whole stretches of a floor in one tone, and distant towns still glow at night.
- Low terminal parts now draw as glass walls, not skybridges, big hangars get taller doors, and lit entry doors glow down to the ground.
- Round control towers show a window strip on every side, and a tall wall next to a low part now has all its windows.
- Exporting settings now also includes those shared with remote browsers, except keys, tokens, the server settings, the YAAT address and Graphics backend.
- Settings, hints and messages now use plainer words, with one name for each thing; searching Settings for an old name still finds it.
- FSLTL and AIG aircraft are now shaded by the sun, with white paint that looks white by day and no glow at night; each converts again once.
- Buttons that cannot be used now say why when you point at them, such as **Look at RWY** without an airport.

### Fixed
- Importing settings now changes only what you ticked, and importing several airports keeps all of them.
- The tower and orbit cameras no longer jump up and stay there while the ground loads again after an airport switch or a flattening change.
- **Flattened airport runways** now also levels the taxiways and aprons it left out at almost every airport, and small airports with a single paved area.
- Runways whose data lacks a height, as at Chicago O'Hare, no longer sink into a deep trench with **Flattened airport runways** on.
- A settings file that cannot be read at start is no longer overwritten with defaults: the app waits and offers **Try again** or a fresh start.
- Datablock and traffic settings no longer go back to old values each time the app starts.
- A leader line length with a half in it no longer stops every shared setting from being saved.
- Aircraft no longer freeze when the PC clock is set back while vNAS updates are coming in.
- An aircraft no longer jumps back when one of its position updates arrives late.
- Aircraft no longer stand still for a moment at each position update, so takeoffs, landings and replays look smoother.
- A departure now climbs away from the runway evenly, instead of hanging back and then jumping up.
- A taxiing vNAS aircraft whose updates stop now slows to a stand within a few metres instead of sliding on for up to 30 seconds.
- A parked aircraft no longer jumps in heading or height when its next vNAS update comes late, or when it starts to move after a long silence.
- An aircraft that leaves vNAS coverage now eases onto its next VATSIM position over a few seconds instead of jumping there.
- Aircraft whose VATSIM updates come late now ease onto the new position instead of jumping to it.
- A helicopter hovering or creeping below 5 knots is now drawn at its reported height instead of on the ground.
- A moving aircraft no longer vanishes for up to 15 seconds when the vNAS connection drops.
- Live VATSIM aircraft no longer show up among the simulated ones in a YAAT or Sweatbox session.
- vNAS updates for your airport no longer stay missing after the CRC or YAAT session changes.
- When only the airport's vNAS updates fail to start, the app no longer says the sign-in failed.
- A departure slowing onto the runway no longer reads **Rollout** in the **Nearby aircraft** list with vNAS or RealTraffic; it reads **Lined up**, then **Rolling**.
- With VATSIM data alone, **Rollout** now appears just after the wheels touch down, no longer up to 8 seconds early or on a low pass.
- An aircraft still on the runway no longer reads **Climbing** or **Go-around** in the **Nearby aircraft** list.
- An old or foreign sign-in link no longer breaks a vNAS sign-in in progress; the app says so and keeps waiting for the right one.
- An aircraft you follow stays in view when it flies beyond the Traffic data radius.
- FSLTL is found again after its latest update, which renamed its rules files and made the app say **Not installed**.
- FSLTL and AIG models in a Community folder on a network share can now be converted.
- Starting the app or pressing **Clear Cache** no longer deletes `.glb` files in the model cache folder that TowerCab did not convert.
- Closing or reloading the page on another device now frees its place in the queue for converting aircraft models.
- Aircraft models converted by an older version of the app are now converted again when another device asks for them.
- Opening or using an inset no longer undoes views, bookmarks, datablock positions or settings you changed in the main window.
- Picking a different airport after a restart no longer resets the last airport's saved view and insets.
- Bookmarks and default views are now always kept after a restart, also when you change nothing else.
- The app no longer crashes at start when an airport's saved view names an inset that is gone.
- The Insets choices for Terrain quality and Map tiles in memory now take effect; they start at Same as main view, which looks the same as before.
- Changing Terrain quality and Map tiles in memory together now keeps both.
- Insets with 3D buildings on no longer reload them each time you change another setting.
- Map credits wrap instead of being cut off on narrow windows, and on touch screens the camera button moved to the right edge, clear of them.
- With Google imagery, the map now shows the copyright line for the area in view.
- When Google refuses your Maps key or cannot be reached, the app now tells you that it shows Bing imagery instead.
- Applying the suggested iPad or phone settings no longer turns 3D buildings off.
- An iPad mini is now offered the iPad settings, not the phone ones, and starts with Medium weather quality.
- Map credit links open once instead of twice, middle-clicked links open in your browser, and the data attribution window is centred.
- The ground no longer turns black for good when you press Clear cache a second time with Flattened airport runways on.
- The distant ground no longer turns speckled yellow for some minutes around sunset and sunrise.
- Broken cloud layers now hide aircraft behind them everywhere, not only away from airports, and clouds look the same with weather blended between stations.
- Rain, snow and storms now follow only the weather reported at the airport now, not the station's name, remarks, forecasts or blowing snow.
- A livery added to an FSLTL or AIG aircraft you already have now appears the next time you start the app.
- A browser on another device opened while the app is still listing FSLTL and AIG models now gets the rest once the list is complete.
- Datablocks no longer stay on the globe after you leave an airport.
- An aircraft no longer turns into another type after you look away and back.
- An aircraft's shadow on the ground is now drawn whole at every distance, so far aircraft keep theirs in wide views too.
- An inset now keeps following the aircraft you picked in it.
- Insets no longer freeze while their camera stands still, and they show the time of day you chose instead of the real time.
- Datablocks now hide exactly where the fog you see hides the aircraft, so clear days hide none; the **Visible fog** setting decides it.
- On clear days, datablocks now show out to your Traffic range, even when the aircraft itself is too small to see.
- Datablocks keep clear of the edges of the view itself, not of the whole window behind the top and bottom bars.
- Airports that report visibility in metres no longer get fog and hidden datablocks at six miles on clear days.
- Switching airports no longer lets a slow weather report for the old one replace the new airport's clouds, fog and rain.
- Weather around an aircraft you follow without an airport now updates every five minutes while the camera stays still.
- 3D buildings no longer look daylit at night: the sun stops lighting them once it sets, and they dim along with the ground.
- Raised building parts at an airport are no longer drawn as hangars, and hangars and garages show again on another device after a failed download.
- Skybridges and other raised building parts no longer glow along their underside at night.
- vNAS aircraft that go around after skimming the runway are no longer drawn a few metres too low for the rest of the climb.
- Stepping a replay back during a takeoff or landing no longer leaves the aircraft hanging at the height it had.
- Traffic updates that arrive while you watch an instant replay are no longer lost, and insets and other devices keep moving meanwhile.
- Aircraft that vNAS drops while you watch an instant replay no longer stand still for up to 30 seconds when you return to live.
- On insets and other devices, aircraft that vNAS drops now leave or carry on from VATSIM with the main view, not 30 seconds later.
- Instant and saved replays keep the vNAS track of aircraft that vNAS dropped, as when a training room ends, and take them away where they left.
- Instant replay and **Export replay** now reach back over the whole **Replay length**; before, traffic older than 5 minutes stood still and was left out of files.
- Instant and saved replays now show each aircraft only while it was there: those that left since are in them, and later arrivals are not.
- Arriving vNAS aircraft no longer flare about 4 feet too high or low when parked aircraft of their type report two different heights.
- An aircraft first seen by vNAS low over the ground no longer teaches others of its type a wrong height for landing.
- Older 747s, the Dreamlifter, the An-225 and C-5s on vNAS now rest on their wheels instead of hovering while parked.
- The keyboard shortcuts sheet now says what Q, E and the zoom keys really do, and no longer lists keys that do nothing.
- Insets now choose their cloud and fog detail by their share of the view, so a large inset no longer drops to a coarser level too early.
- An aircraft whose FSLTL or AIG model is still being converted is no longer drawn tail first.
- An aircraft drawn with the closest model of another type now has the right length and wingspan.
- AIG 787s and A380s and several FSLTL light aircraft now show their own livery instead of scrambled paint.
- Propellers of FSLTL and AIG aircraft are no longer solid black squares or discs.
- The camera that follows an aircraft no longer shakes when the app drops frames, which showed most behind a climbing departure.
- **Look at RWY** no longer stays off when you pick an airport before the runway data has loaded.
- A failed RealTraffic sign-in at start now says so instead of claiming to be connected.

### Removed
- The Theme, Cloud Opacity, Default FOV, Camera Speed, Disk Cache Size and Camera Near Plane settings are gone, since none of them changed anything.

## [0.3.1-alpha] - 2026-12-23

### Highlights
- FSLTL and AIG aircraft models convert again.

### Fixed
- FSLTL and AIG aircraft models convert again: in 0.3.0 every new conversion failed, leaving only models converted earlier.

## [0.3.0-alpha] - 2026-12-21

### Highlights
- 3D buildings now have detailed walls by type: fitted windows, varied night lights, hangar and fire station doors, and control towers with glazed cabs.
- Aircraft, buildings and terrain now correctly hide the clouds and fog behind them, and a new **Weather quality** setting suits slower devices.
- vNAS works on YAAT training servers, with or without CRC.
- vNAS aircraft rest on their wheels and touch down and lift off when the simulator's aircraft does, and FSLTL and AIG models deploy spoilers and reversers.

### Added
- New **Show Moon** setting under Settings → Graphics lets you hide the moon from the sky.
- vNAS works on YAAT training servers (YAAT1, YAAT Local): it joins your CRC session or, without CRC, your YAAT room, and moves to the room's airport.
- 3D buildings show detailed walls by type: framed windows fitted to each wall, lighter brick and render, varied night lights, garage decks, hangar and fire station doors.
- Control towers in the 3D buildings now draw as a concrete shaft with narrow windows and a glazed cab.
- Small homes around airports now draw as houses, and fire stations, hotels, shops and cargo sheds near the field are recognised from nearby map data.
- New **Weather quality** setting (Low, Medium, High) under Settings → Graphics; iPads and phones start lower, and small insets step down.
- New **About** tab in Settings lists the version and map data credits; required credits also show in a strip at the main view's bottom right.
- FSLTL and AIG aircraft now deploy spoilers and thrust reversers on landing, and their wheels turn as they roll.

### Changed
- 3D buildings and aircraft no longer have an olive-green cast on their walls and fuselages; their reflected ground light is now a neutral grey.
- Remote access accepts only devices on your local network, unless you turn on **Allow devices outside the local network** in Settings → Configuration.
- FSLTL and AIG model conversions now run at most two at a time and stop after five minutes; a browser connected to a busy desktop app waits and retries.
- Clouds and fog are now drawn with the scene's depth, so aircraft, buildings and terrain in front of a cloud deck or fog bank hide it correctly. They need the logarithmic depth setting on; with it off, no clouds or weather fog are drawn.
- Fog Intensity sets how thick the depth-drawn fog looks, and terrain in low visibility is no longer fogged twice.
- Weather fog now fades in as visibility drops from 10 to 8 miles, and eases over six seconds when visibility changes, instead of popping.
- Tower mod cabs now darken at night with the rest of the view and cast a shadow on the ground.
- Tower mod `rotation` now turns the cab clockwise, as documented; a cab with a rotation other than 0 may now face a different way.
- vNAS aircraft now rest on their wheels whichever simulator flies them, touch down and lift off with the simulator's aircraft, and raise their gear a few seconds after liftoff.

### Fixed
- Stale sun shadows no longer darken buildings and the ground at night, or flicker across walls after switching to a night time.
- Inset viewports work in installed versions again; the page they load was missing from release builds.
- FSLTL and AIG aircraft now use their own livery's textures instead of another livery's, and AIG models with many liveries convert again.
- Tower mod cabs no longer float about 30 m above their tower when the airport loads before the terrain.
- The remote access server no longer serves or writes files outside its own folders.
- Remote browsers no longer receive your stored keys and sign-ins, such as the RealTraffic key and vNAS login.
- Remote browsers no longer receive the host's folder locations (MSFS Community, model cache, VMR, FSLTL, mods, diagnostics) from its settings, lists or error messages.
- Aircraft that first appear no longer jump backwards or crawl in slow motion before settling into smooth motion.
- Aircraft in flight are no longer drawn 5 m above their reported altitude.
- Nose wheels no longer appear turned to full lock while the gear is down.
- Landing gear now extends and retracts at the right height at every airport, not only those near sea level.
- The flight phase badge now keeps pace with the aircraft you see: "Roll Out" only from touchdown to turn-off, and "Go Around" after a go-around.
- Aircraft passing over an airport at altitude are no longer labelled "Final" or "Short Final".
- Datablocks on iPads and other high-resolution screens now sit on their aircraft at full size, instead of half size and in the wrong place.
- VATSIM aircraft on iPads and other browsers now land, climb and push back as they do in the desktop app, instead of always counting as airborne.
- Tower and aircraft mod models now load on iPads and other browsers connected to the desktop app.
- Browsers connected to an installed desktop app now flatten the ground under taxiways and aprons, as the desktop app does.
- vNAS aircraft whose flight plan files a different type than the one they fly now keep the flown type's model, instead of swapping every few seconds.
- The MSFS model cache size limit, Unlimited included, now survives a restart instead of resetting and deleting converted models.
- Converting an FSLTL or AIG model can no longer read files from outside that model's own MSFS package.
- Mods you turn off in Settings → Mods stay off after a restart, and stay listed so you can turn them back on.
- Private aircraft now get their own registered FSLTL or AIG livery, and other aircraft of that type no longer borrow it.
- A model conversion cut short no longer leaves a broken model that never converts again.
- FSLTL and AIG liveries whose names contain dashes, slashes or other symbols now convert; every converted model converts again once after updating.
- vNAS no longer disconnects when it receives aircraft data it cannot read that contains non-English characters.
- An overcast now reaches the horizon and meets the distant haze in one grey, and broken layers beneath it no longer show bright horizon streaks.
- vNAS no longer writes your sign-in tokens or sign-in code into the log file or into connection error messages.
- vNAS: aircraft no longer linger in Nearby Aircraft after your CRC session ends, each update arrives once, and the connection status stays right through bursts of updates.
- vNAS aircraft now show a steady, correct ground speed, instead of one that jumped between updates or stayed above zero after a stop.
- Parked vNAS aircraft no longer vanish for a moment, or start their taxi in slow motion, after vNAS goes quiet.
- Stopped vNAS aircraft no longer creep or jump around vNAS silences, show their next move up to 20 s late, or play takeoff rolls fast.
- With weather effects on, the 3D view no longer redoes its setup every frame, which wasted processor time and memory.

### Removed
- The experimental VR mode and its VR button in the controls bar.

## [0.2.0-alpha] - 2026-06-12

### Highlights
- TowerCab 3D now runs on macOS (Apple Silicon).
- MSFS aircraft models (FSLTL/AIG) can be converted and used on macOS — copy them from a Windows MSFS install.

### Added
- TowerCab 3D is now available for macOS (Apple Silicon). FSLTL/AIG aircraft models can be converted and used on macOS too — copy them from a Windows MSFS install, since MSFS itself doesn't run on macOS. Builds are not yet notarized, so the first launch needs a right-click → Open to get past Gatekeeper.

## [0.1.3-alpha] - 2026-06-12

### Highlights
- Fixed the severe slowdown (1-2 FPS) where the app could render on the CPU instead of the GPU — it now uses Direct3D 11 and runs at full speed again.
- New **Graphics Backend** setting (Settings → Graphics) to choose the GPU rendering API, with a warning if the app falls back to software rendering.
- Performance Monitor (F1) now shows real GPU frame time and a breakdown of where idle time goes.

### Added
- New **Graphics Backend** setting under Settings → Graphics lets you choose the GPU rendering API — Direct3D 11 (recommended), Auto, OpenGL, Vulkan, or Direct3D 9. It shows which renderer is actually active and warns you if the app has fallen back to slow software rendering. Changing the backend takes effect after an app restart.
- The Performance Monitor (F1) now reports real GPU frame time for the scene and overlay, and splits idle time into GPU/display wait versus blocked main-thread work — making it much easier to tell whether a slowdown is the GPU, the CPU, or frame scheduling.

### Fixed
- Fixed a severe performance problem (1-2 FPS) where the app could render entirely on the CPU instead of the GPU. It now defaults to the Direct3D 11 graphics backend, restoring full GPU-accelerated performance. If a system still ends up on software rendering, the new Graphics Backend setting can switch APIs.

## [0.1.2-alpha] - 2026-05-08

### Highlights
- Modded tower cab interiors now respond to time of day with proper sun shadows and natural environment lighting.
- WASD in tower-cab repositioning mode now moves the cab relative to where the camera is facing.
- Fog and clouds no longer bleed through modded tower cab walls.

### Added
- Modded tower cab interiors now cast and receive sun-direction shadows that change with the time of day.
- Modded tower cab interiors now pick up environment lighting so glossy surfaces shade more naturally.

### Changed
- WASD in tower-cab repositioning mode is now camera-relative — keys move the cab relative to where the camera is facing.

### Fixed
- Fog and cloud weather effects no longer paint through modded tower cab walls.

## [0.1.1-alpha] - 2026-05-08

### Highlights
- Fixes the startup and 3D-globe crashes that prevented v0.1.0-alpha from working. v0.1.0-alpha has been removed from the releases page.

### Fixed
- App now starts up correctly. v0.1.0-alpha had a packaging issue that left some users with a blank screen on launch.
- 3D globe now loads without crashing. v0.1.0-alpha had a separate packaging issue that stopped satellite imagery from rendering a few seconds after launch.

## [0.1.0-alpha] - 2026-05-03

### Highlights
- **Keyboard shortcut cheatsheet** — press `?` (or the new top-bar `?` button) to open a searchable list of every keyboard shortcut, mouse gesture, and `.NN` bookmark command.
- **Refreshed visual identity** — new self-hosted Geist typeface across the UI (with slashed zeros so callsigns and ICAO codes don't blur 0/O), tighter modal corners, and a warmer taxiway-light amber.
- **Tablet-friendly Nearby Aircraft panel** — collapses into a thin edge-dock strip on windows 1100px or narrower, so it stops covering the airport.
- **Camera input axis inversion** — independently flip horizontal/vertical axes for mouse drag, touch drag, and keyboard arrows, with separate toggles for orbit mode and mouse-wheel zoom direction.

### Added
- Keyboard shortcut cheatsheet — press `?` or click the new `?` button in the top bar to open a searchable list of every keyboard shortcut, mouse gesture, and `.NN` bookmark command. A one-time tip appears after loading your first airport.
- `Ctrl+,` opens Settings (matches the convention used by VS Code and most desktop apps).
- ControlsBar buttons now show keyboard-shortcut hints in their hover tooltips (e.g., "Settings (Ctrl+,)", "Bookmark Manager (Ctrl+B)") so power-user shortcuts are discoverable without consulting the docs.
- A subtle hint above the bottom controls reminds you of the `.` command prefix and the `?` cheatsheet shortcut while an airport is selected.
- Camera input axis inversion settings — independently flip horizontal/vertical axes for mouse drag, touch drag, and keyboard arrow keys, with separate toggles for orbit follow mode and an option to invert mouse-wheel zoom direction. Configure under Settings > Controls > Camera > Invert Axes.
- The Nearby Aircraft panel now collapses into a thin edge-dock strip on tablet-sized windows (1100px or narrower) so it stops covering the airport. Tap the strip to expand. Drag the panel header to reposition it; pick which screen edge it docks to (Left or Right) under Settings > Aircraft & Labels > UI.
- Animations now honour the OS "reduce motion" accessibility preference — pulses, slide-ins, and spinning indicators stay still when it is enabled.
- Self-hosted Geist typeface (Geist Sans + Geist Mono) replaces the system font stack throughout the UI; slashed zeros prevent 0/O confusion in callsigns and ICAO codes.
- Subtle film-grain texture across the app for a warmer ambient feel; honours the OS "reduce transparency" accessibility preference.

### Changed
- The airport name stays visible (truncated) on very narrow windows instead of disappearing entirely below 600px, making it easier to confirm which airport is loaded on phones.
- Modal and dialog corners are slightly tighter for a more sober instrument-panel feel.
- The warning amber accent shifts to a saturated taxiway-light hue.

### Fixed
- Aircraft cards in the Nearby Aircraft panel now fill the full panel width.
- Cloud layers from METAR (FEW/SCT/BKN/OVC) now render correctly. Previously no cloud layers appeared at any airport.
- Camera now repositions correctly after terrain changes (e.g., toggling terrain flattening). Previously the camera stayed at the old height until another camera input nudged it.
- Toggling graphics settings (shadows, lighting, FXAA, fog, etc.) no longer destroys and recreates the entire 3D viewer. Previously each toggle caused a visible stutter, lost camera state, and re-downloaded terrain tiles.
- Model Matching table now refreshes as new aircraft models finish converting, instead of showing stale "converting..." entries.
- Settings tree leaf rows no longer reserve empty space where the chevron would be, fixing alignment of nested setting labels.
- Memory leak when switching airports — aircraft phase history is now cleared on airport switch.

## [0.0.46-alpha] - 2026-04-04

### Added
- Diagnostic exports now include recently removed aircraft (up to 5 minutes after disappearing), so aircraft that timed out before export are still captured
- vNAS can now connect to the Test server in addition to Live and Sweatbox 1/2

### Fixed
- VATSIM live data feed is no longer fetched when vNAS is connected to a non-Live environment (Sweatbox or Test), preventing data from different environments being blended together

## [0.0.45-alpha] - 2026-03-11

### Added
- Diagnostic export from the Aircraft Timeline modal saves raw timeline data for bug reproduction (Ctrl+Shift+D also works from remote browsers)
- Replay exports now preserve full observation fidelity instead of lossy 15-second snapshots

### Fixed
- Scrubbing the replay timeline now immediately moves aircraft to the correct position instead of requiring play to catch up

## [0.0.44-alpha] - 2026-02-14

### Fixed
- **Freighter models appearing invisible** - Some AIG freighter aircraft (e.g., UPS 757-200F) rendered with only cargo doors visible and no fuselage, wings, or engines. The converter was selecting the cargo door attachment model instead of the main aircraft model.

## [0.0.43-alpha] - 2026-02-14

### Added
- **URL bookmarks for remote browser access** - When accessing TowerCab 3D from a remote browser, you can now use URL parameters to auto-select an airport and camera bookmark (e.g., `/?airport=KJFK&bookmark=3`). The URL updates automatically when you switch airports or load bookmarks, so you can use your browser's bookmarks to save direct links to specific views.
- **Minimize to system tray** - When the remote browser server is running, closing the window now minimizes the app to the system tray instead of quitting, keeping remote clients connected. The tray icon lets you restore the window or quit. This behavior can be toggled in Settings > Remote Browser Access.

### Changed
- **"Airline Codes Only" mode hides GA tail numbers** - The airline datablock mode now hides registration/tail numbers for general aviation aircraft, showing only the aircraft type and flight data. This simulates what a controller can actually discern from the tower window: airline liveries and aircraft type, but not small tail numbers.

## [0.0.42-alpha] - 2026-02-12

### Added
- **Binoculars zoom** - Camera can now zoom up to 20x magnification (previously limited to 6x), simulating adjustable handheld binoculars. A magnification indicator (e.g., "10x") appears on screen when zoomed past normal vision. Zoom controls now use proportional scaling so fine adjustments are possible at extreme zoom levels.

### Fixed
- **More realistic aircraft pitch attitude** - Aircraft on approach now show a slight nose-up pitch instead of nose-down, matching real-world behavior where angle of attack keeps the nose above the flight path. The offset varies by speed: higher at approach speeds (~5°) and lower at cruise (~2°).
- **Landing flare no longer causes nose bouncing** - Fixed an issue where aircraft would oscillate their nose up and down several times after touchdown due to noisy altitude data re-triggering the flare logic.
- **Aircraft no longer pulled toward ground on approach** - When authoritative ground state data is available (vNAS, ADS-B), aircraft now follow their reported altitude on approach instead of being progressively blended toward the terrain surface. The progressive blending is still used for VATSIM HTTP data where altitude accuracy is lower.

## [0.0.41-alpha] - 2026-02-06

### Added
- **Git repository support for mods** - Mods can now be organized as git repositories in the `mods/` folder. When a folder contains a `.git` directory, TowerCab 3D will recursively scan for mods regardless of folder structure. This allows downloading entire mod repositories (e.g., a collection of airline livery aircraft) that don't follow the strict `mods/aircraft/{TYPE}/` or `mods/towers/{ICAO}/` structure.
- **Explicit mod type field** - Mod manifests can now include an optional `"type": "aircraft"` or `"type": "tower"` field. This is useful for mods in git repositories where the folder structure doesn't clearly indicate the mod type.
- **Git repository badges in Mods UI** - The Mods management screen now displays a git branch badge next to mods from repositories, showing the current branch name.
- **"Update All Repositories" button** - Added a button in Settings > Mods to git pull all mod repositories at once, making it easy to update all downloaded mod collections.
- **update-mods.ps1 script included in installer** - The installer now bundles an `update-mods.ps1` PowerShell script that updates all git repositories in the `mods/` folder. Users can run this script to update mods without opening the app.

## [0.0.40-alpha] - 2026-01-28

### Added
- **Cinematic orbit camera lag** - New "Camera Lag" setting in Settings > Camera > Orbit Camera adds a video game-style chase camera effect when following aircraft in orbit mode. The camera smoothly catches up to aircraft heading and altitude changes instead of being rigidly locked. Adjust from 0% (instant response) to 100% (maximum cinematic lag).

### Fixed
- **vNAS: Aircraft no longer float above terrain at certain airports** - Fixed aircraft appearing to hover above the ground at airports with significant geoid offsets (like KRNO). vNAS users now benefit from reliable ground detection using the simulator's AGL data, which isn't available in the public VATSIM data feed.

## [0.0.39-alpha] - 2026-01-27

### Added
- **In-app tower mod repositioning** - Reposition tower 3D models and set camera viewpoints directly in the app. Open Settings > Mods, click "Reposition" on a tower mod to start a two-step wizard: Step 1 adjusts the model position (WASD/QE to move, Z/X to rotate), Step 2 sets the default camera viewpoint. Press Tab during Step 1 to switch between model and camera controls for easier positioning. Changes are saved to the mod's manifest.json.
- **Fine camera control with Ctrl key** - Hold Ctrl while using WASD/QE/arrows/+- for precise 0.2x speed movement. Useful for fine-tuning camera positions. Works with Shift (Shift+Ctrl = normal speed).

### Changed
- **Reorganized tower mod manifest structure** - Tower mods now use `modelPosition` (with `lat`, `lon`, `height`, `rotation`) and `cameraPosition` (with `lat`, `lon`, `height`, `heading`) for cleaner configuration. The old fields (`position`, `heightOffset`, `cabPosition`, `cabHeading`) still work for backward compatibility.
- **MSFS model conversions now prioritize nearby aircraft** - When multiple aircraft need model conversion, aircraft closer to the camera are converted first. Previously conversions happened in request order, which could mean waiting for distant aircraft before nearby ones got their models.

### Fixed
- **Tower mod position and height now work correctly** - Fixed a bug where `heightOffset` was applied twice when using custom `position` in tower mod manifests, causing models to appear too high.
- **Ground aircraft no longer bank during turns** - Aircraft clamped to the ground now steer with yaw only (like real nosewheel/rudder steering) instead of banking when turning at speeds above 40 knots.
- **MSFS 2024 FROST materials no longer render as magenta** - Aircraft models with MSFS 2024's "FROST" effect material (ice/frost on surfaces) now render with a solid color sampled from the livery texture instead of showing magenta placeholder areas.
- **AIG livery matching now uses correct textures** - Fixed AIG aircraft showing wrong airline liveries (e.g., Alaska Airlines displaying American Airlines colors). The converter now prioritizes each livery's specific texture folder instead of picking alphabetically.
- **FSLTL livery folders now resolve correct model and textures** - Fixed FSLTL livery-only folders (those referencing a base model via model.cfg) showing white aircraft or wrong engine variant textures. Path resolution now correctly parses model.cfg to find the exact GLTF file and includes base model textures.
- **Installer now cleans up old bundled tower positions** - Upgrading from versions before 0.0.32-alpha no longer leaves stale tower position files in the mods folder that shadow updated bundled defaults.

## [0.0.38-alpha] - 2026-01-24

### Changed
- **Simplified aircraft panel delay indicator** - The delay indicator is now a colored dot (green for <3s, yellow for ≥3s) with the exact delay shown on hover. Aircraft type moved next to callsign for a cleaner layout.

### Fixed
- **Stopped aircraft now appear immediately with vNAS** - When loading into an airport, parked and stationary aircraft now appear instantly instead of waiting for a second position update. Since vNAS doesn't send updates for stopped aircraft, they previously had to wait for VATSIM's 15-second polling cycle. Now any aircraft with groundspeed below 2 knots renders immediately from a single observation.

## [0.0.37-alpha] - 2026-01-23

### Added
- **Mods management screen** - New "Mods" tab in Settings shows all installed tower models, aircraft models, VMR files, and tower positions with enable/disable controls. Displays mod details (name, author, version) and any loading errors.
- **Tower 3D model rendering** - Custom tower models placed in `mods/towers/{ICAO}/` are now rendered in the 3D view. Models are positioned using coordinates from tower-positions data or the mod's manifest.
- **Dynamic display delay** - Aircraft display delay is now calculated per-aircraft based on observation timing. vNAS aircraft (1Hz updates) now display with ~1.2s delay instead of the fixed 1.5s, while aircraft with irregular updates get appropriate delays automatically. Reduces perceived latency while ensuring smooth interpolation.
- **Per-aircraft delay indicators in timeline modal** - The Aircraft Timeline debug modal now shows each aircraft's current display delay as a white marker, with delay values displayed next to callsigns. Hover over observations to see detailed delay debug info including interval history.

### Changed
- **Outdated cached models are now automatically deleted** - When the model converter is updated, old cached models are now deleted from disk instead of being ignored. This frees up disk space and ensures models are re-converted with the latest converter on next use.

### Fixed
- **Idle aircraft no longer disappear when vNAS goes quiet** - Aircraft that stop moving (parked, holding) now remain visible when vNAS stops sending updates. Previously, aircraft would vanish for ~17 seconds before reappearing from VATSIM data. Now VATSIM observations are kept as a fallback and used seamlessly when vNAS data becomes stale (after 30 seconds of no updates).

## [0.0.36-alpha] - 2026-01-23

### Added
- **2D view defaults from vNAS** - Tower position files now include `view2d` settings (center, zoom range, rotation) sourced from vNAS tower cab configurations. 399 airports now have proper 2D view defaults.
- **Separate 3D and 2D camera state** - Camera settings (heading, pitch, zoom, position) are now saved separately for 3D and 2D view modes. Adjusting the camera in one mode no longer affects the other. Press T to toggle modes and your previous camera state for each mode is restored.

### Fixed
- **Default tower positions corrected for 40 airports** - The tower position algorithm now picks the control tower closest to the airport center when multiple candidates exist, instead of an arbitrary one. Fixes airports like KOAK, KJFK, KLAX, KORD, and others where the wrong building was selected.
- **FSLTL freighter variants now use correct liveries** - Freighter aircraft like B77LF and B744F now display their airline liveries instead of a generic white texture. The model converter now properly follows FSLTL's `base_container` configuration to find the correct model and textures.
- **Generic aircraft models now labeled as "fallback"** - When no airline-specific livery exists for an aircraft type (e.g., FedEx B77W), the model matching now correctly labels the generic white model as "fallback" instead of "exact". The system also tries harder to find a livery from a similar aircraft type before falling back to generic.

## [0.0.35-alpha] - 2026-01-22

### Added
- **Dockable runway panel** - The "Look at Rwy" dropdown now has a pin button that keeps it open after selecting a runway. When pinned, you can quickly switch between runway thresholds without reopening the menu each time.

### Changed
- **vNAS panel auto-closes after authentication** - The vNAS popup now automatically closes once the OAuth token arrives and connection is established, since no further user interaction is needed.

### Fixed
- **Scroll wheel zoom no longer overshoots** - A single scroll notch now changes FOV by ~5° instead of potentially zooming from minimum to maximum. The old velocity-based system caused runaway zoom; it's now a direct 1:1 mapping.

## [0.0.34-alpha] - 2026-01-15

### Added
- **Draggable Settings modal** - The Settings dialog can now be dragged by its title bar to any position on screen. Position is remembered across sessions.
- **Remote status indicator** - Remote browser clients now show a live connection status indicator in the top bar with "Live", "No data", or "Disconnected" states based on data freshness.
- **All LAN IP addresses shown** - Remote Browser Access settings now display all available local network IP addresses, making it easier to find the right address for connecting from other devices.

### Changed
- **Unified remote data streaming** - Remote browsers now receive all aircraft data (VATSIM, vNAS, RealTraffic) via a single WebSocket connection from the host. This replaces the previous approach where remote clients polled data sources directly, reducing bandwidth and ensuring consistent data across all connected devices.
- **Automatic vNAS for remote clients** - When the host has an active CRC session, remote browsers automatically receive 1Hz vNAS updates without any configuration. The host manages all subscriptions.
- **Remote configuration simplified** - Configuration settings tab in remote browsers shows a notice that settings are managed by the host application, reducing confusion about which device controls global settings.

## [0.0.33-alpha] - 2026-01-14

### Added
- **Look at Runway** - New dropdown button in the controls bar lets you quickly point the camera at any runway threshold. Calculates the correct heading and pitch angle from your tower position to the selected runway end.
- **Globe view when exiting airport** - Camera now smoothly flies out to a globe view showing Earth from space when leaving an airport, providing a "main menu" experience before the airport selector opens.
- **Customizable inset viewport graphics** - The "Enhanced Insets" toggle is now an expandable panel with individual settings for 3D buildings, shadows, silhouettes, MSAA quality, terrain detail, tile caching, and tile preloading. Fine-tune inset quality vs performance based on your GPU.
- **Skip generic VMR matches option** - New setting in MSFS Aircraft Models to prefer airline-liveried aircraft over generic white models. When enabled, VMR rules mapping to generic models (e.g., FSLTL_B738_ZZZZ) are skipped, allowing the system to find an actual airline livery and scale it instead.

### Changed
- **Reorganized controls bar** - "Set Default" and "To Default" are now in a single "Defaults" dropdown menu. Removed the Reset button to reduce clutter.
- **Increased replay buffer to 5 minutes for all data sources** - Previously vNAS 1Hz updates only kept 30 seconds of history; now all sources keep 5 minutes for consistent replay scrubbing

### Fixed
- **3D buildings now render correctly in inset viewports** - Insets now use isolated rendering contexts, fixing a Cesium bug that prevented 3D buildings from appearing in secondary viewports
- **Aircraft no longer flicker when clicking** - Removed Cesium's default click handlers that caused brief scene state changes during entity picking
- **Inset viewport settings now persist across app restarts** - Fixed viewport restoration when localStorage is cleared or on new browsers
- **RealTraffic session expiration handled gracefully** - API responses indicating session expiration now trigger proper reconnection instead of failing silently
- **Smoother vNAS groundspeed display** - Speed readings now use a 5-sample sliding window average, reducing oscillation caused by GPS jitter in 1Hz position updates
- **MSAA setting changes no longer crash the app** - Changing MSAA samples now shows a dialog explaining the change takes effect on next app start, instead of attempting a live viewer reload that caused crashes for some users

## [0.0.32-alpha] - 2026-01-11

### Fixed
- **Improved tower cab positioning accuracy** - Tower heights now correctly convert from MSL to ellipsoidal coordinates, fixing positioning errors of up to 100 meters in some locations

## [0.0.31-alpha] - 2026-01-10

### Added
- **Google Maps satellite imagery** as alternative to default Cesium Ion (Bing Maps)
  - Bring your own Google Maps API key in Settings → Configuration → Imagery Provider
  - Per-provider color adjustments (hue, saturation, brightness, contrast)
  - Each provider remembers its own color settings when switching

## [0.0.30-alpha] - 2026-01-10

### Added
- **vNAS Support**
  - Use your existing CRC session to receive 1Hz updates for aircraft within a 30nm radius of your current airport, if the airport is an included facility in your session
  - Lowers the display delay from 17 seconds for general VATSIM aircraft to 1.5 seconds for aircraft whose updates are delivered via vNAS
- **Terrain flattening for airport surfaces**
  - Flattens runways, taxiways, and aprons for smooth aircraft movement
  - Smooths out bumps and undulations that caused aircraft to appear jumpy while taxiing
  - Runway data from OurAirports, taxiway/apron polygons from X-Plane apt.dat (15,000+ airports)
  - Aircraft now pitch realistically on sloped runways instead of staying level
  - Toggle on/off in Settings → Graphics & Weather → Terrain
  - Configurable edge blend distance for natural terrain transitions
- **Tabbed Airport Selector**
  - Favorites (new!): Select airports to be stored as favorites for quick access
  - Recent: Last 10 airports you've selected
  - Popular: The airports across VATSIM with the most departures and arrivals at the moment
  - vNAS: The airports underlying the facility in your current CRC session that can receive 1Hz updates

### Fixed
- **Flight phase detection fixes and tuning**
- **White FSLTL aircraft with wrong engine variant** - Some aircraft (like B772, B77W) have multiple engine variants (GE, PW, RR). Liveries referencing the wrong variant would load without textures, appearing all white. Now correctly reads the model XML to find the right GLTF file.
- **vNAS aircraft no longer revert to old VATSIM positions when idle** - Parked aircraft receiving vNAS updates now stay at their last known position instead of jumping backward when vNAS stops sending updates to save bandwidth 

## [0.0.29-alpha] - 2026-01-07

### Added
- **AIG Models support** for Microsoft Flight Simulator aircraft
  - Use aircraft models from AIG (AI traffic add-on) alongside FSLTL
  - Configure priority order (FSLTL first vs AIG first) in Settings
  - Both model packs now use unified loading system
- **On-demand model conversion** - models load instantly without pre-conversion
  - Models are converted automatically when first needed by an aircraft
  - No more waiting for entire library to convert before using the app
  - Loading screen shows initialization progress while detecting available models
  - Aircraft with unknown type (N/A) now get airline-specific liveries when possible
- **Support for multiple VMR rules with priority order**
- **3D model preview in Model Matching dialog (F3)**
  - Click any aircraft row to see a rotating preview of its 3D model
  - Verify which model and livery is being used for each aircraft
  - Useful for debugging model conversions, scaling, and rotations
- **Converter version system** for MSFS models
  - Models are automatically re-converted when the converter is updated
  - Version number embedded in GLB metadata and checked on startup
  - Ensures you always have the latest conversion fixes without manual re-conversion or cache deletion

### Changed
- **Settings panel completely reorganized for better clarity**
  - New tab structure: Configuration, Aircraft & Labels, Graphics & Weather, Controls & Camera, Performance, Advanced
  - Aircraft-related settings now grouped together in one tab instead of scattered across 3 tabs
  - Keyboard shortcuts moved from Help to Controls & Camera for easier reference
  - Server settings integrated into Configuration tab
  - Clearer setting names: "Max Aircraft Count" (was "Max Aircraft Display"), "Visibility Range" (was "Max Nearby Aircraft Range")
  - Better section organization: "Datablocks & Labels", "Aircraft Rendering", "Display Limits"
  - All settings remain in the same locations in localStorage - no data loss

### Fixed
- **FSLTL generic models (fallback liveries) now load correctly**
  - Fixed parsing of models with empty texture fields

## [0.0.28-alpha] - 2026-01-03

### Added
- Advanced settings section with option to enable interpolation debug logging
  - Useful for diagnosing aircraft position issues (Settings → General → Advanced)

### Fixed
- More work to prevent aircraft snapping/jumping position every 15 seconds during flight
  - Fixed a timing discontinuity when old position data was pruned from memory

## [0.0.27-alpha] - 2026-01-01

### Changed
- Aircraft now removed from display after 30 seconds without updates (was 60 seconds)
- GA aircraft (N-numbers, registrations like C-XXXX, G-XXXX) now use Cessna 172 as fallback model instead of Boeing 737
  - Much more realistic representation for small private aircraft
  - Falls back to C172, C152, DA40, or TBM930 from FSLTL if available, otherwise built-in PA28

### Fixed
- Rain no longer stops after a few seconds when loading an airport with precipitation
- Rain intensity now properly reflects METAR light/moderate/heavy codes
  - Light rain (-RA) is now a gentle drizzle instead of a downpour

## [0.0.26-alpha] - 2026-01-01

### Fixed
- More work to smooth out aircraft interpolation and reduce snapping
  - Reworked algorithm to use present position as starting point towards new target when new observation arrives
  - Increased display delay buffer for VATSIM to 17s to reduce extrapolation frequency
- Camera no longer gets stuck panning if right-click release is missed during low framerate
- Aircraft no longer bounce pitch up and down after landing
  - Nosewheel lowering transition now blends to level instead of noisy vertical rate data

## [0.0.25-alpha] - 2025-12-30

### Fixed
- Reduced aircraft position snapping when VATSIM data updates

## [0.0.24-alpha] - 2025-12-30

### Added
- Smarter datablock layout algorithm that places labels at any angle and distance
  - Labels automatically find non-overlapping positions using a spiral search
  - Distance extends automatically when needed to avoid overlaps
  - Priority-based placement: followed aircraft > custom positions > closer aircraft > airborne

### Changed
- Tower follow mode max zoom increased from 5x to 10x
- Leader Line Length setting now supports 0.5 increments (0.5, 1.0, 1.5, 2.0, etc.)

### Fixed
- Auto-rearrange datablocks now respects your chosen leader line length setting
  - Previously added extra spacing on top of your setting, causing datablocks to spread too far apart

## [0.0.23-alpha] - 2025-12-30

### Added
- Mobile zoom buttons for touch devices
  - Plus/minus buttons appear next to the virtual joystick on mobile browsers
  - Works with all camera modes: zoom level (tower), distance (orbit), and FOV (free camera)
- Ground label filtering to reduce gate clutter
  - All: Show labels for all ground aircraft (default)
  - Moving Only: Show labels for aircraft above custom speed threshold
  - Active Only: Show labels for aircraft above 5 knots
  - None: Hide all ground traffic labels
  - Access via Settings > Display > Ground Labels
- Building quality setting for 3D OSM buildings
  - Low: Aggressive LOD reduction, minimal caching (saves memory on older devices)
  - Medium: Default Cesium behavior with 256MB cache
  - High: Keep detail longer with 512MB cache
  - Access via Settings > Graphics > Terrain

### Changed
- Display settings now sync across all connected devices
  - Datablock mode, label visibility distance, ground/airborne traffic toggles, leader distance, and default datablock direction are now shared
  - Provides consistent controller view when accessing from iPad or other browsers

### Fixed
- Aircraft no longer jump backward when switching data sources (e.g., vNAS → VATSIM after landing)
  - Previously, aircraft would teleport ~30 seconds back along their path when the data source changed
  - Each observation now stores its own display delay, preventing sudden position jumps during transitions

## [0.0.22-alpha] - 2025-12-29

### Added
- Responsive mobile-friendly UI for smaller screens and tablets
  - Controls bar adapts to screen size, hiding less-used buttons into flyout menus at narrower widths
  - Mobile tools flyout shows connectivity status and quick access to debug tools
  - Flyout menus for Search, Measure, Bookmarks, and other controls on compact layouts
- Remote client presence indicator
  - Desktop app shows monitor icon with count when browsers/tablets are connected via remote access
  - Helps track how many devices are viewing the tower

### Changed
- Global aircraft search (Ctrl+K) now sorts results by distance from camera when an airport is selected
  - Closest aircraft appear first, with distance shown in results (e.g., "12.3nm")
  - Selecting an aircraft within render range automatically uses tower follow mode
  - Aircraft beyond render range still use orbit follow mode
- Touch controls simplified to virtual joystick only; other tools now accessible via mobile flyout menu

### Fixed
- Fixed pinch-to-zoom breaking tower follow mode on mobile devices
  - Two-finger gestures no longer accidentally trigger camera rotation that breaks follow
- Fixed Babylon overlay not initializing on freshly connected remote browsers

## [0.0.21-alpha] - 2025-12-28

### Fixed
- Datablocks now display at correct positions on 4K and other high-DPI displays
  - Labels were appearing far from aircraft due to coordinate system mismatch
  - Cesium returns CSS pixels but Babylon GUI operates in device pixels
  - All screen coordinates now properly scaled by devicePixelRatio

## [0.0.20-alpha] - 2025-12-28

### Fixed
- Settings now automatically recovered on startup if lost during upgrade
  - Cesium token, FSLTL paths, and camera bookmarks are restored from browser storage
  - Only recovers missing settings; existing settings are not overwritten
  - Manual "Repair Settings" button available in Settings > Help if needed

## [0.0.19-alpha] - 2025-12-28

### Added
- RealTraffic API integration for real-world ADS-B traffic
  - See real aircraft at any airport worldwide
  - Switch between VATSIM and RealTraffic in Settings > General > Data Source
  - Requires a RealTraffic license key (subscription service)
  - ~2-3 second update intervals with ADS-B ground track for accurate taxi/pushback direction
  - Configurable query radius (10-200 NM)
  - Max Parked Aircraft setting (0-200) to include stationary aircraft at gates
    - Active aircraft get display priority; parked fill remaining slots
    - Set to 0 to disable parked aircraft
  - Auto-connects when switching to RealTraffic if license key is saved
- "Waiting for data updates..." overlay with spinner while loading initial aircraft data
  - Aircraft now spawn in individually once they have enough data to interpolate smoothly
  - Prevents jerky initial appearance when aircraft only have one data point
- Aircraft Timeline Debug Modal (F4) for visualizing observation data
  - DAW-style timeline showing when each aircraft position update was received
  - Color-coded markers by source: VATSIM (blue), vNAS (green), RealTraffic (orange), Replay (purple)
  - Latency lines showing delay between observation time and receipt time
  - Hover tooltips with detailed observation info including RealTraffic-specific fields
  - Filter dropdown to show all aircraft or only those within range
  - Zoom slider and auto-scroll toggle
  - Replay position indicator: purple playhead and "REPLAY" label show current position during playback
  - Display time line: dashed white vertical line shows where interpolated positions are rendered from
- Export/Import Settings Wizard with selective export
  - Tree view lets you choose exactly which settings and airports to export
  - Select individual categories (Graphics, Camera, Weather, etc.) or specific airports
  - Import wizard shows what's available in the file before importing
  - Merge mode preserves existing bookmarks while adding new ones

### Changed
- VATSIM data now polled every 1 second (down from 15 seconds) for lower latency
- Default shadow mode is now "Aircraft Shadows Only" for better performance
- Shadow Darkness slider now works intuitively: 0% = invisible, 100% = black
- Night darkening disabled by default (can be enabled in Settings > Graphics > Lighting)
- Follow mode zoom level no longer displayed in aircraft panel header
- Cesium Ion token is no longer included in exports (security improvement)
- Datablock leader lines now scale with aircraft wingspan for more proportional positioning
  - Small aircraft (GA planes) have shorter leader lines for better visual balance
  - Large aircraft (widebodies) have longer leader lines matching their size
- Replay mode now uses the unified timeline interpolation system
  - Smoother scrubbing through recorded data
  - Consistent interpolation behavior between live and replay modes
  - Buffer replay (Enter key) scrubs through existing timeline without reloading
- Replay exports now include extended ADS-B data when available
  - Ground track, on-ground status, roll angle, and vertical rate are preserved
  - Imported replays use this data for more accurate playback

### Fixed
- Orbit follow mode now remembers zoom distance and camera angle across app restarts
  - Previously reset to 500m default on every app launch
- Ground aircraft no longer bank/roll during turns
  - Aircraft on the ground now only yaw (rudder steering) as in real life
- Aircraft on takeoff or landing roll now correctly show "Rolling" or "Roll Out" phase
  - Previously showed "Taxi" because alignment was checked against the wrong runway threshold
  - Now properly detects alignment with either runway direction
- Crosswind approaches now correctly detected as "Final" even when aircraft is crabbing
  - Uses ground track instead of heading for approach detection
- Go-around detection now catches rejected landings during runway acceleration
  - Previously only detected once aircraft was airborne and climbing

## v0.0.18-alpha - 2025-12-28

### Fixed
- Remote browser access server now starts correctly on installed versions
  - The HTTP server was failing to find frontend assets in production builds
  - Settings > Server > Start Server now works as expected

## v0.0.17-alpha - 2025-12-27

### Added
- WASD keys now exit orbit mode while keeping camera pointed at the aircraft
  - Pressing any WASD key in orbit mode calculates heading/pitch from tower to aircraft
  - Camera remains at tower position looking at where the aircraft was
  - Provides a quick way to break out of orbit without snapping back to pre-follow view
- METAR overlay now displays interpolated weather in orbit follow mode without an airport selected
  - Shows blended weather data from nearby stations with flight category color coding
  - Displays source stations and their contribution weights
- Data source indicators in aircraft panels (pending vNAS integration)
  - Nearby Aircraft panel header shows "1s" (green) when receiving vNAS live updates, or "15s" when using standard VATSIM polling
  - Individual aircraft show a green dot next to their callsign when receiving 1Hz live updates
  - Flight Search panel (Ctrl+K) shows the same indicators in the footer and per-result
- Weather particle pre-warming for instant visibility
  - Rain/snow effects now appear immediately when switching from 2D to 3D view
  - Also pre-warms when camera jumps to a new location (flyTo, following new aircraft)
- Max framerate limiter in Settings > Graphics > Rendering
  - Limit rendering to 30, 60, 120, 144 FPS or unlimited
  - Reduces GPU usage and heat on high-refresh-rate displays
- Aircraft night visibility boost in Settings > Graphics > Lighting
  - Increases aircraft brightness at night to stay visible against darkened terrain
  - Adjustable from 1.0x (no boost) to 3.0x (very bright)
- Performance HUD improvements (F1)
  - Shows Cesium primitive count and tile loading status
  - More accurate Cesium render timing measurement
- Weather smoothing for gradual transitions
  - Fog and cloud layers now fade smoothly when METAR updates
  - Prevents abrupt weather changes when switching airports
- Clouds visible from above when flying above cloud layer
  - Camera flying above clouds sees white cloud tops instead of looking through them
  - Smooth transition between below-cloud and above-cloud views

### Changed
- FSLTL models now always preferred over built-in FR24 models
  - Previously, airlines without FSLTL liveries would fall back to built-in B738 instead of FSLTL generic B738
  - All FSLTL matching (exact, scaled, base livery) now happens before built-in model matching
- FSLTL VMR rules file now copied to output folder during conversion
  - Enables type aliasing (B38M→B738) and better matching without keeping source folder configured
  - App loads VMR from output folder first, falls back to source folder if not found
- Aircraft panel now hidden when no airport is selected and no flight is being followed
- 2D top-down view improvements
  - Aircraft models now display at full size (previously scaled to 50%)
  - Only aircraft cast shadows in top-down view (terrain shadows disabled for cleaner look)
- FSLTL settings panel reorganized to show converted models location first
  - Can now browse for a folder with previously converted models without setting up a source path
  - Conversion-related options (source folder, texture quality) shown below for new conversions
- Longer airport transition animation (5 seconds) for smoother terrain streaming
- Graphics settings reorganized into collapsible sections (Rendering, Model Appearance, Shadows)

### Fixed
- Fixed mouse wheel zoom being sluggish at low frame rates
  - Wheel impulse decay is now time-based instead of frame-based
  - Scrolling now feels equally responsive at 30 FPS as at 60 FPS
- Fixed follow mode not working for aircraft outside the current 200nm filter range
  - Now uses all pilots list instead of filtered aircraft states
- Fixed pushback detection being too restrictive
  - Aircraft moving sideways or backward now correctly detected regardless of speed
- Fixed aircraft orientation interpolation causing delayed pitch/roll response
  - Now uses smoothstep instead of smootherstep for more responsive transitions
- Fixed ground detection relying only on groundspeed
  - Now also considers altitude above ground (below 10m = on ground)
  - Fixes edge cases during takeoff roll and landing
- Fixed certain data not loading when the remote server functionality wasn't active

## [0.0.16-alpha] - 2025-12-27

### Added
- Collapsible settings sections
  - Each section in the Settings panel can now be expanded/collapsed
  - All sections collapsed by default for a cleaner overview of each tab
  - Click section header to expand and see the settings within
- Night-time imagery darkening
  - Satellite imagery automatically darkens at night based on sun position
  - Smooth transitions through civil, nautical, and astronomical twilight
  - Adjustable darkening intensity (0-100%) in Settings > Graphics > Lighting
  - Works in both real-time and fixed time modes
  - Babylon.js overlay lighting also dims for consistent weather appearance
- Back to Menu button in the control bar (arrow icon, next to Settings)
  - Returns to the airport selection screen with a confirmation prompt
  - Your camera position and settings for the current airport are saved automatically
- Controls are now disabled when no airport is selected
  - Reset View, Toggle 3D/2D, Set Default, To Default, Bookmarks, and Add Inset are disabled
  - Camera info shows "--" instead of values when no reference point exists
  - Keyboard shortcuts (T, r, R, Home) also respect these conditions
- Datablock font size setting in Settings > Display > Aircraft Display
  - Adjust font size from 8px to 20px (default: 12px)
  - Larger sizes are easier to read but may overlap more
- Datablock repositioning now works by clicking on the datablock label itself
  - Previously only clicking near the aircraft worked
  - Now you can press a direction key (1-9) and click directly on the datablock text
- Remote browser access (optional)
  - Access TowerCab from iPad or any browser on your local network
  - HTTP server can be started on port 8765 via the desktop app settings
  - All mods, models, and settings served from the host PC
  - Camera bookmarks and datablock positions now shared across all connected devices
- Touch controls for iPad Safari and mobile browsers
  - Single-finger drag rotates camera (3D/Tower mode) or pans map (top-down mode)
  - Two-finger pinch zooms in/out
  - Two-finger rotate twists the heading
  - Virtual joystick for WASD movement on touch devices
- Joystick Sensitivity setting in Settings > General > Camera
  - Controls virtual joystick movement speed on touch devices
  - Range 1-10, default 5
- Device optimization presets for touch devices
  - On first load, touch devices are prompted to apply optimized graphics settings
  - iPad/tablet preset reduces shadows, MSAA, and tile cache for smoother performance
  - Desktop preset keeps full quality settings
- Remote mode UI indicators
  - "Connected to [host]" badge shows connection status when accessing remotely
  - Reconnect button if connection is lost
  - FSLTL conversion panel shows read-only notice (conversion requires desktop app)
  - Update notifications hidden in remote mode (updates handled on host)
- Built-in Model Tint setting in Graphics options
  - Choose from White (original), Light Blue, Tan, Yellow, Orange, or Light Gray
  - Colored tints help built-in (FR24) aircraft stand out against satellite imagery
  - Default: Light Blue for better terrain contrast
- Aircraft Outlines option in Graphics settings (disabled by default)
  - Adds black edge outlines to built-in models using Cesium silhouette post-processing
  - High GPU cost (~20%) - use tint color instead for better performance
- App now ships with tower cab camera position defaults based on vNAS and FAA data
- Press Enter in airport picker to select the top result without tabbing
- Default datablock direction setting in Settings > Aircraft
  - Choose the default position (1-9 numpad style) for datablocks on new airports
  - Press 5+Enter to reset all datablocks to this default
  - Press 5+click on an aircraft to reset just that aircraft's datablock to the default
- Resizable aircraft panel
  - Drag the left edge to adjust width (180-500px)
  - Drag the bottom edge to adjust height (200-1200px)
  - Drag the corner to resize both dimensions
  - Touch-friendly handles with larger hit areas on tablets
- Shareable tower positions with "Save/Load App Default" buttons
  - Hold Shift to see buttons change from "Save/Load My Default" to "Save/Load App Default"
  - Shift+click "Save App Default" saves current view to `mods/tower-positions/{ICAO}.json`
  - Shift+click "Load App Default" loads from tower-positions folder or built-in defaults
  - Normal click saves/loads your personal default (stored locally)
  - Prompts for confirmation when overwriting existing app default
- Separate 3D and 2D view defaults for tower positions
  - Each airport can have independent settings for 3D tower view and 2D topdown view
  - Save/Load My Default (normal click) is now view-mode-specific
  - Save/Load App Default (Shift+click) is also view-mode-specific
  - If only 3D is defined, 2D mode uses 3D heading with default altitude
- Easy GitHub contribution for tower positions
  - After saving an App Default, a dialog offers to contribute to the project
  - Click "Contribute to GitHub" to open browser with file content pre-filled
  - No Git knowledge required - GitHub handles fork and PR automatically
  - Click "Don't Ask Again" to disable the prompt (can re-enable in settings later)
- Visual feedback on Save/Load Default buttons
  - Buttons briefly turn green and show "Saved!" or "Loaded!" when triggered

### Changed
- Model brightness and tint settings moved out of Shadows section in Advanced Graphics
  - Now always accessible even with shadows disabled
- Tower positions now stored as individual files per airport (`mods/tower-positions/KJFK.json`) instead of single `tower-positions.json`
  - Easier to share and accept contributions for specific airports
  - Legacy single-file format still supported for backward compatibility
- Default camera pitch changed from -15° to -10° for a more level view

### Fixed
- Fixed datablocks and leader lines stretching when resizing the window horizontally
- Fixed FSLTL models not matching when airline+type combination exists but VMR rule is missing
- Fixed aircraft with invalid/unknown type codes (e.g., A32N instead of A20N) now showing airline-specific livery instead of generic white B738
- Fixed tower positions not fully applying on first visit to an airport
  - 3D view now uses custom lat/lon/height from tower-positions
  - 2D view now uses custom center point and altitude from tower-positions
  - Previously only heading was applied; other settings required manual reset (Shift+Home)
- Fixed tower positions and mods not loading on app startup
- Fixed aircraft on takeoff roll showing no phase (yellow) instead of "Rolling"
  - Runway surface detection now works regardless of speed (V1/VR can exceed 150 kts)
- Fixed pushback aircraft incorrectly showing as "Taxi"
  - Lowered track-heading threshold from 120° to 90° to catch curved pushbacks
  - Fixed track calculation for very slow movement (was defaulting to heading)
- Fixed click-to-look not adjusting camera pitch to center the aircraft
  - Clicking on an aircraft in the panel now tilts the camera up/down to point at the aircraft
  - Previously only heading was adjusted; pitch stayed unchanged

## [0.0.15-alpha] - 2025-12-25

### Fixed
- Fixed numpy not being bundled properly in fsltl_converter.exe, leading to conversion failures

## [0.0.14-alpha] - 2025-12-25

### Added
- FSLTL Models toggle in Settings to enable/disable converted FSLTL aircraft models
  - Toggle only appears after models have been converted (not shown for new users)
  - Automatically enabled after a successful conversion
- "Distance (Camera)" sort option in aircraft panel - sorts by distance from your current camera position instead of the airport

### Changed
- Leader lines now have more separation from aircraft icons in 2D top-down view
- Increased terrain/imagery tile cache for smoother panning
  - Default cache raised from 500 to 2000 tiles (configurable up to 5000)
  - Tiles stay in memory longer when panning around the airport area

### Fixed
- Fixed camera zooming out when clicking follow on an aircraft
  - Camera now preserves your current zoom level when entering follow mode
- Fixed FR24 aircraft models floating above ground due to incorrect ground offset detection
- Fixed leader lines connecting from wrong corners on datablocks
- Fixed issue where FSLTL Converter would fail early with no indication that it failed and why
- Fixed flight phase detection for aircraft on runways
  - Aircraft crossing runways now show "Taxi" instead of incorrectly showing "Rolling"
  - Aircraft on early takeoff roll no longer incorrectly show "Pushback"
  - Go-arounds now correctly show "Rolling" (accelerating) instead of "Roll Out" (decelerating)
- Fixed aircraft jumping up in the air when accelerating past 40 knots on takeoff roll
  - Height offset now scales gradually from ground level to flying height based on actual altitude above ground
  - Transition now uses previous frame's corrected height as source for smooth animation

## [0.0.13-alpha] - 2025-12-25

### Added
- Datablock repositioning using numpad-style directions (1-9)
  - Press 1-9 then Enter to move all datablocks to that position (e.g., 9+Enter for top-right)
  - Press 1-9 then click an aircraft to move just that aircraft's datablock (SLEW mode)
  - Position 5 is excluded (center reference point only)
  - Global position saved per airport; per-aircraft overrides are session-only
- Leader Line Length setting (1-5) controls distance between datablocks and aircraft
- Auto-rearrange datablocks setting to prevent label overlaps (enabled by default)
- Setting to control whether followed aircraft is pinned to the top of the aircraft list (enabled by default)
- Smart sort for aircraft panel with flight phase detection
  - Automatically categorizes aircraft by phase: Short Final, Final, Rolling, Roll Out, Go Around, Lined Up, Hold Short, Pattern, Pushback, Taxi, Stopped, Climbing, Inbound
  - Shows associated runway when applicable (e.g., "Short Final 25L")
  - Distinguishes parallel runways (07L vs 07R) using lateral offset from centerline
  - Phase badges now display for all sort modes, not just Smart sort
- Go-around and missed approach detection
  - Detects aircraft that were recently on approach or landing roll and are now climbing aggressively
  - Highest priority in the list since it's an unexpected event requiring controller attention
- Click-to-look feature for aircraft panel
  - Click any aircraft in the list to smoothly pan the camera to center on it
  - Correctly calculates bearing from actual camera position (including WASD offsets)
- Aircraft with unknown type but known airline now show airline-specific liveries
  - Searches B738, A320, B739, A321, A319, B737, A20N, A21N, A19N, B38M, B39M, B73X for matching airline livery
  - Example: JetBlue flight with N/A type shows JBU A320 livery instead of generic white B738
- Added C400 (Cessna 400/Corvalis TT) to aircraft dimensions database
  - Now matches to similar-sized GA aircraft (P28A) instead of falling back to B738
- Improved aircraft model matching for airlines with limited liveries
  - Airlines now use their closest available aircraft type when an exact match doesn't exist (e.g., FedEx B738 uses FedEx B738F with scaling)
  - Freighter variant dimensions now resolve correctly (B738F uses B738 dimensions)
  - GA aircraft now match to similar-sized models with scaling instead of falling back to B738
- Follow mode UI now displays current zoom level (tower mode) or distance (orbit mode)
  - Shows numeric value with valid range for quick reference
  - Updated hints show "O to switch" between follow modes
- Orbit follow mode now remembers zoom distance and camera angle globally
  - Settings persist across aircraft, airports, and app restarts
  - New viewports automatically use your last-used orbit settings
- Dynamic ground clamping for aircraft models based on actual geometry
  - Aircraft now sit at the correct height on the ground based on their 3D model bounds
  - Accounts for landing gear animation state (gear up vs gear down)
  - Different aircraft types (A380 vs CRJ200) automatically get correct positioning
- FSLTL models are now auto-discovered from the output folder on startup
  - Point to any folder containing converted models and they'll be loaded automatically
  - No need to re-convert models when changing the output path
  - Changing the output folder in Settings immediately scans for existing models
- Custom tower cab positions: Define default camera positions for airports via mods/tower-positions.json
  - Specify latitude, longitude, height above ground, and initial heading per airport
  - Tower-positions.json provides "app default" positions (used on first airport visit or Shift+Home reset)
  - Optional meter-level position fine-tuning with positionOffset (latMeters/lonMeters)
- Tower mod manifest enhancements (cabPosition and cabHeading fields)
  - Tower mods can now specify camera position independently of 3D model placement
  - Meter-level position offset support (latMeters/lonMeters) for precision adjustments
  - cabPosition and cabHeading become the default when set (higher priority than tower-positions.json)
- Tower mod manifest position field improvements
  - Added absolute position field for 3D model placement (more intuitive than offset-only)
  - positionOffset now uses meter units (latMeters/lonMeters) instead of degrees for fine-tuning precision
- VMR (Visual Model Rules) file support for custom aircraft model matching
  - Define custom model rules in XML format (.vmr files) placed in mods/ folder
  - Support for airline-specific liveries using CallsignPrefix attribute
  - Support for model alternatives (fallback models with // separator)
  - Manifest.json support in model folders for scale and rotation offset customization
  - Pre-loading of manifests during startup for fast synchronous lookups

### Changed
- VMR rules now take highest priority in model matching (before FSLTL and built-in models)
- Model matching now validates file existence before returning model paths

### Fixed
- Aircraft no longer drift sideways during taxi and pushback
  - Ground movement now interpolates along actual direction of travel, not heading
  - Fixes unrealistic lateral sliding during pushback and turning taxi
  - Airborne aircraft still show realistic crosswind crab
- Weather effects (clouds, fog) now instantly hide/show when switching between 3D and 2D view modes
- FSLTL converter now reads model.CFG to find the correct base model variant
  - Fixes airline livery textures not loading (e.g., DAL A321 appearing white)
  - Sharklet vs non-sharklet variants now use correct texture filenames
- Camera no longer rubberbands or builds up momentum when hitting limits (pitch, zoom, distance, altitude)
- Orbit camera no longer clips through terrain when close to the ground
  - Camera automatically stays above terrain with minimum altitude
  - Pitch recalculates to keep aircraft in view when height-constrained
- Scroll wheel now responds immediately when changing direction (cancels existing momentum)
- VMR XML parsing now handles both self-closing tags and open/close tag formats

## [0.0.12-alpha] - 2025-12-24

### Added
- Shift+Home keyboard shortcut resets to app default view, ignoring any saved user default
- Named bookmarks: save bookmarks with custom names using `.XX.NAME.` format (e.g., `.01.1L/1R FINAL.`)
- Quick bookmark recall: Ctrl+0-9 instantly loads bookmarks 0-9
- Bookmark Manager (Ctrl+B): modal to view all 100 bookmarks, load, rename, and delete them with full keyboard navigation (arrow keys, Enter to load, R to rename, Del to delete)
- Auto-update support: app now checks for updates on startup and every 4 hours, with notification bar showing download progress and restart prompt
- Manual update check button in Settings > Help > Updates
- Version number now displayed in window title

### Changed
- Modals (Settings, Import, Model Matching) no longer close when clicking outside; use the X button or Escape key to close

## [0.0.11-alpha] - 2025-12-24

### Changed
- Shift+R and Home keys now reset to your saved default view for the airport instead of hardcoded app defaults

### Fixed
- FSLTL converter not found in installed builds (was looking in wrong directory)

## [0.0.10-alpha] - 2025-12-24

### Changed
- Overcast (OVC) cloud layers now use curved dome geometry instead of flat planes, creating a more realistic sky appearance with gradual darkening toward the horizon
- Model Matching panel: VMR-mapped matches (e.g., B753 mapped to B739/UAL) now show "vmr" instead of "exact"
- Model Matching panel: Scale column now only shows values for closest matches where scaling was applied

### Fixed
- Aircraft with unknown type (N/A) now use FSLTL B738 base model as fallback instead of built-in model

## [0.0.9-alpha] - 2025-12-24

### Added
- FSLTL aircraft model support: import airline-specific liveries from the FSLTL (FS Live Traffic Liveries) package
  - In-app conversion panel in Settings > General > FSLTL Aircraft Models
  - Select specific airlines and aircraft types to convert (saves disk space)
  - Texture quality options: Full 4K, 2K, 1K (recommended), 512px
  - Automatic model matching by airline ICAO code from callsign (e.g., UAL123 → United livery)
  - Fallback to base/generic liveries when airline-specific model unavailable
  - Converted models persist in IndexedDB registry for instant loading
  - Landing gear animations for FSLTL models: gear extends when descending below 2,000ft AGL, retracts when climbing above 500ft AGL

### Fixed
- Camera jitter when following aircraft in tower or orbit mode
- Weather interpolation no longer updates every 2 seconds with a stationary camera (fixed throttle logic that was causing cloud flickering)

## [0.0.8-alpha] - 2025-12-22

### Added
- Model brightness control: new Graphics > Model Brightness slider (50-300%) lets you brighten or darken aircraft models without overexposure. Values above 110% create a smooth glow/emissive effect
- Weather interpolation: weather effects now blend from the 3 nearest METAR stations based on camera position using inverse distance weighting, providing smoother weather transitions as you move between airports
- Auto-airport switching: optional setting to automatically switch to the nearest airport as you move the camera (disabled by default, enable in Settings > General > Camera)
- Weather effects
  - Rain and snow particle effects based on METAR precipitation codes (RA, SN, DZ, etc.)
  - Lightning flashes during thunderstorms (TS code in METAR)
  - Wind affects precipitation particles based on METAR wind direction and speed
  - Gusty conditions (G in METAR) cause periodic wind speed variations
  - Show Precipitation toggle, Precipitation Intensity slider, Show Lightning toggle
- Camera terrain collision: camera now stays at least 5 meters above terrain, preventing clipping through the ground
- Cloud layers now have soft fading edges that blend into the sky instead of hard square borders, and use noise to create distinct clouds dependent on cloud coverage
- Cloud layers slowly rotate to simulate wind drift, with different layers moving at slightly different speeds based on altitude
- Cloud layers transition smoothly when METAR updates: altitude changes animate gradually, coverage changes morph existing cloud patterns (FEW becoming SCT adds clouds to existing patches rather than regenerating), and unrelated layers crossfade elegantly
- METAR overlay display (Ctrl+M): shows raw METAR at top of screen, color-coded by flight category (green=VFR, blue=MVFR, red=IFR, purple=LIFR)
- Model matching debug modal (F3): shows all aircraft in data radius with their matched 3D model, match type (exact/mapped/closest/fallback), and scaling applied

### Changed
- Weather debug panel: Apply button now applies both precipitation and cloud settings together
- Weather debug panel: overridden settings are now protected from METAR auto-refresh until cleared

### Fixed
- Cloud layers now render correctly as horizontal layers at their METAR-reported altitudes (previously invisible due to camera sync issue)
- Fixed small dot appearing at center of screen (uninitialized leader line coordinates)
- Landing aircraft now smoothly lower nose after touchdown instead of snapping horizontal (nosewheel lowering transition over ~1 second)

## v0.0.7-alpha (2025-12-21)

### Added
- "Aircraft Shadows Only" graphics setting: renders only shadows cast by aircraft onto the ground, disabling expensive terrain and building self-shadowing for better performance
- Advanced shadow tuning settings: Shadow Depth Bias, Polygon Offset Factor, and Polygon Offset Units sliders for fine-tuning shadow quality
- Replay controls integrated into bottom bar: toggle between main controls and replay controls using the button on the far left
- Replay scrubbing: step backward/forward through 15-second snapshots, play at 0.5x/1x/2x/4x speed, or scrub the timeline
- Replays can be viewed from any airport location (aircraft are filtered by distance from current view)

### Fixed
- Reduced shadow banding artifacts with improved default bias values and OpenGL graphics backend
- Aircraft now smoothly transition from ground to airborne during takeoff instead of warping/jumping
- Datablock leader lines now correctly point to the aircraft's visual position on screen
- Switching to 2D mode while tower following no longer breaks aircraft centering (auto-switches to orbit follow)
- Switching to tower follow while in 2D mode now works correctly (auto-switches to 3D view)

### Changed
- Shadow sub-settings now shown as disabled (greyed out) instead of hidden when shadows are off
- Graphics settings tab no longer dims the viewport, allowing you to see changes in real-time
- Orbit follow mode now works in 2D top-down view: aircraft stays centered on screen while you can still rotate heading and adjust altitude
- Orbit camera settings (distance, heading, pitch) now persist when switching between followed aircraft
- Replay snapshots now use ~50% less memory (removed redundant previous state storage)

## v0.0.6-alpha (2025-12-21)

### Fixed
- Fixed infinite loop crash when using orbit follow mode or dragging inset viewports
- Aircraft list now shows the same aircraft as datablocks on the map
- Ground/airborne traffic toggles now affect both aircraft list and datablocks
- Shadow banding artifacts no longer visible (ambient occlusion disabled by default)
- Aircraft models now update smoothly at 60Hz instead of jerking once per second
- Aircraft models now render for all aircraft within the sphere radius, while datablocks are filtered separately (fixes missing aircraft models)
- Camera lag in orbit follow mode eliminated (removed smoothing that was causing 217ms delay)
- Aircraft banking direction now correct (left turn drops left wing, right turn drops right wing)
- Aircraft on the ground no longer bank when turning (yaw only below 40 knots groundspeed)
- Aircraft models no longer jitter when multiple viewports are active
- Landing aircraft no longer clip through the runway during rollout (terrain clamping now applies even at high speeds)

### Changed
- Panel filters (search, airport traffic, weather visibility) now affect both list and datablocks on the map
- Aircraft panel filters now persist across sessions
- Followed aircraft now pinned to the top of the Nearby Aircraft list for easier tracking
- Improved shadow quality at longer distances (default max range increased from 2km to 10km)
- Improved shadow rendering performance (reduced default shadow map resolution from 4096 to 2048)
- Shadow max distance can now be configured up to 20km for advanced users
- Aircraft pitch and roll now smoothly interpolated at 60Hz (prevents jumps when VATSIM data updates)
- Improved performance at busy airports by removing unused propeller animation code
- Datablock labels positioned closer to aircraft for better visibility

### Removed
- Removed "Shadow Cascades" setting from graphics options (not user-configurable)

### Added
- Landing flare emulation: aircraft now pitch nose-up when approaching the runway, simulating the flare maneuver pilots perform before touchdown
- Compass direction indicator in top bar showing current camera heading (N/NE/E/SE/S/SW/W/NW)
- Ambient occlusion (HBAO) is now a configurable graphics setting (disabled by default to prevent banding)
- Aircraft pitch and roll emulation: aircraft now tilt nose up/down during climbs and descents, and bank into turns based on physics
- New Display settings for orientation emulation with adjustable intensity (25%-150%)
- Performance monitoring HUD: Press F1 to show real-time FPS and frame timing diagnostics

## v0.0.5-alpha (2025-12-20)

### Fixed
- Save/Load Bookmark and Set Default/To Default buttons now work correctly (camera state was not being saved/restored properly due to internal store mismatch)

### Changed
- Windows installer now upgrades existing installations with fewer prompts (no scope or language dialogs)
- Nearby aircraft distance now uses 3D slant range (includes altitude difference from tower/camera) instead of surface distance only
- Renamed "Label Visibility Distance" setting to "Max Nearby Aircraft Range" for clarity
- Moved "Add Inset" button from floating position to the bottom controls bar (next to Measure)

## v0.0.4-alpha (2025-12-20)

### Added
- Browser mode: run `npm run serve` to launch the app in your default browser instead of as a desktop application (mods not supported in browser mode)
- Experimental Graphics settings in Settings modal:
  - MSAA samples (1x, 2x, 4x, 8x)
  - FXAA toggle
  - HDR toggle
  - Logarithmic depth buffer toggle
  - Ground atmosphere toggle
  - Globe lighting toggle
  - Shadow settings: enable/disable, map resolution (1K-8K), cascades, max distance, darkness, softness
- Automatic settings migration from previous Electron version on first launch
- Comprehensive Export/Import in Settings modal:
  - Exports global settings, per-airport camera bookmarks, default views, and viewport layouts
  - Import wizard lets you select which airports and settings to import
  - Merge or replace modes for combining with existing data
- GitHub Actions CI/CD for automated builds and releases

### Changed
- Migrated from Electron to Tauri 2 for smaller bundle size and better performance
- Application now uses native WebView2 on Windows instead of bundled Chromium

### Fixed
- Graphics settings now apply immediately without requiring app restart
- Changing MSAA samples no longer causes crash

## v0.0.3-alpha

### Added
- Non-uniform aircraft scaling: aircraft now scale separately for wingspan and length instead of using an averaged ratio, better representing relative sizes of different aircraft types
- Dynamic model switching: aircraft models now update in real-time when switching between aircraft types (e.g., following a B738 then switching to follow an A380)
- Multi-viewport system with inset viewports:
  - Click "Add Inset" button to create additional viewports overlaid on the main view
  - Each viewport has independent camera controls (heading, pitch, FOV, follow mode)
  - Click-to-activate system: cyan border indicates active viewport, keyboard/mouse controls affect only the active viewport
  - Inset viewports are draggable (via title bar) and resizable (via edges/corners)
  - Close button (×) to remove inset viewports
  - Performance warning at 3+ insets, severe warning at 6+ insets
  - Per-airport viewport layout persistence (inset positions/sizes saved per airport)
  - Each viewport can follow different aircraft independently
- Measuring tool for measuring distances on the terrain:
  - Click the Measure button in the controls bar to activate measuring mode
  - Click to set the first point, then see a live preview of the distance as you move your mouse
  - Click again to lock in the measurement; the line and distance label remain on screen
  - Add multiple measurements by clicking additional points while in measuring mode
  - Right-click on any measurement endpoint to remove that measurement
  - Distance shown in meters/feet for short distances, kilometers/nautical miles for longer distances
  - Dashed line visualization connects measurement points with distance labels at midpoints
- WebXR VR support foundation:
  - VR button appears in controls bar when a VR headset is detected (via Quest Link, SteamVR, or similar)
  - Dual-pass Cesium stereo rendering captures left/right eye views with proper frustum offsets
  - Babylon.js WebXR session displays Cesium terrain as background textures in VR
  - UI automatically hides when VR mode is active for immersive experience
  - Configurable IPD (interpupillary distance) for stereo separation

### Changed
- Top-down view scaling redesigned: aircraft stay at real-world scale when zoomed in (for accurate conflict assessment), only scaling up when zoomed out far enough that they'd become too small to see
- Aircraft rendering switched from Entity pool to Model primitives for improved performance and non-uniform scale support
- Status bar now displays total pilots on VATSIM network (previously showed only nearby aircraft)
- Global search (Ctrl+K) now searches all pilots on the network, not just nearby aircraft

### Fixed
- Cloud layers now hidden in 2D top-down view (prevents clouds from obscuring the entire view when looking straight down)
- Cloud ceiling culling disabled in 2D view (datablocks no longer hidden by cloud layers when in top-down mode)
- Aircraft now refilter immediately when changing airports (previously waited up to 3 seconds for next API poll)
- WASD diagonal movement now works correctly (e.g., W+A moves forward-left at proper speed)

## v0.0.2-alpha

### Added
- Version number now displayed in window title bar
- 39 aircraft 3D models from Flightradar24/fr24-3d-models (GPL-2.0, originally from FlightGear):
  - Airbus: A318, A319, A320, A321, A330-200/300, A340-300/600, A350, A380
  - Boeing: 737-600/700/800/900, 747-400/8, 757-200/300, 767-200/300/400, 777-200/300, 787-8/9
  - Regional: ATR 42, BAe 146, CRJ-700/900, A220-100/300, E170, E190, Q400
  - Other: Beluga, Citation, helicopter, PA-28, ASK-21 glider
- Aircraft type-based model selection - uses correct 3D model when available (e.g., B738 uses b738.glb)
- Dimension-based model matching for unknown aircraft types:
  - Finds closest matching model by FAA wingspan/length data
  - Applies calculated scale factor to match actual aircraft dimensions
  - Falls back to B738 at 1:1 scale only when no FAA dimension data available
- AircraftDimensionsService for FAA aircraft dimension lookups
- AircraftModelService for managing model selection and scaling logic
- Tabbed settings modal with 5 tabs: General, Display, Graphics, Performance, and Help
- Datablock display mode setting with three options:
  - Full: shows callsign, aircraft type, altitude, and speed
  - Airline Codes Only: shows only the airline ICAO code (e.g., "UAL" instead of "UAL123") for airline flights
  - None: hides labels entirely, showing only aircraft models
- New settings now accessible in the UI:
  - Theme (light/dark)
  - Default FOV and camera speed
  - Mouse sensitivity for right-click drag camera rotation
  - Max aircraft display limit
  - Show/hide ground and airborne traffic separately
  - In-memory tile cache size
  - Disk cache size
  - Aircraft data radius
- Weather effects section in Graphics tab with fog and cloud controls
- METAR-based weather visualization:
  - Cesium fog (reduces terrain/imagery draw distance based on visibility)
  - Babylon fog dome (visual fog wall at visibility distance with fresnel edge effect)
  - Cloud layer planes positioned at METAR-reported ceiling altitudes
  - Automatic 5-minute weather refresh from Aviation Weather API
- Weather-based datablock culling:
  - Datablocks hidden when aircraft is beyond reported visibility range
  - Datablocks hidden when BKN/OVC cloud layer is between camera and aircraft
  - Followed aircraft always visible regardless of weather
- Aircraft panel filters:
  - "Visible" filter to show only weather-visible aircraft
  - Airport traffic filter to show only aircraft departing/arriving at current airport
- Tunable weather settings:
  - Fog Intensity (0.5x-2.0x): controls fog dome opacity
  - Visibility Scale (0.5x-2.0x): multiplier for fog distance (2.0 = see twice as far as METAR)
- Settings modal removes blur on Graphics tab for real-time weather preview
- Nearest METAR mode for orbit following without airport:
  - When orbit-following aircraft without an airport selected, weather updates based on camera position
  - Automatically finds nearest METAR station within 100nm of current location
  - Position-based throttling to avoid excessive API requests (refetches when moving ~3nm)
  - Enables realistic weather when flying around globally

### Changed
- Aircraft rendering now uses type-specific 3D models instead of a generic fallback model
- Settings modal reorganized into tabs to reduce vertical scrolling
- Keyboard shortcuts moved to dedicated Help tab

### Fixed
- Aircraft models and datablocks now render correctly when using global search (Ctrl+K) to orbit an aircraft without an airport selected
- Ground aircraft at high-elevation airports (e.g., KRNO at 4,517ft) no longer appear floating; now uses altitude above ground level (AGL) instead of absolute altitude for ground detection
- Aircraft 3D models now face the correct direction (fixed 180° rotation issue from Flightradar24 models)
- Aircraft models no longer clip through ground (added 1m height offset)
- Applied muted gray color to aircraft models to hide UV test textures until airline liveries are implemented

## v0.0.1-alpha

- Initial Release
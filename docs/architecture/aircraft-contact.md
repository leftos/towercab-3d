# Ground contact, height and gear

When a drawn aircraft is on the ground and how high it is drawn: its learned resting height, contact and its hold, raised rests, hovering types, and the gear, spoilers, reversers and wheels that follow from contact. The heights it reads come from [aircraft-timeline.md](aircraft-timeline.md), and the models that show the result are in [aircraft-drawing.md](aircraft-drawing.md). Back to the [index](../architecture.md).

## Tasks

Files are in the order to read them, under `src/renderer/` except `tests/`, `scripts/`, `src-tauri/`, `docs/` and `USER_GUIDE.md`, which are at the repo root.

| Task | Files, in order | Deep doc |
|---|---|---|
| Change ground contact, drawn height or attitude of an aircraft | `hooks/useAircraftInterpolation.ts` → `hooks/interpolation/` (`timelineState.ts`, `groundContact.ts`, `correctHeight.ts`, `restOffset.ts`, `groundBlend.ts`, `clampTransition.ts`, `flareAttitude.ts`) → `utils/aircraft/` (`restingHeight.ts`, `raisedRest.ts`, `hoverContact.ts`) → `tests/motion/` | "Ground contact and gear" below |
| Change when an aircraft leaves or enters ground contact | `hooks/interpolation/groundContact.ts` (`updateContact`) → `contactFrame.ts` (`contactOverRest`), `typeRest.ts`, `laneB.ts` and `contactHold.ts` beside it → `utils/aircraft/raisedRest.ts` (`entersRaisedRest`, `leavesRaisedRest`) → `constants/aircraft-timeline.ts` (`CONTACT_ENTER_HEIGHT_METERS`, `CONTACT_EXIT_HEIGHT_METERS`, `DROP_CONTACT_*`) → `hooks/interpolation/hoverState.ts` and `utils/aircraft/hoverContact.ts` (hovering types) → `hooks/interpolation/correctHeight.ts` → `hooks/interpolation/groundBlend.ts` (a source without a height) → `tests/motion/contact.test.ts`, `tests/motion/laneB.test.ts`, `tests/motion/contactHold.test.ts`, `tests/motion/raisedRest.test.ts`, `tests/motion/helicopter.contact.test.ts` | "Ground contact and gear" below |
| Resting height: learning, type confirmation, very tall and rotorcraft types | `utils/aircraft/restingHeight.ts` → `constants/aircraft-timeline.ts` → `hooks/interpolation/typeRest.ts` (`typeRestConfirmed`, `contactRestFor`) → `hooks/interpolation/restOffset.ts` (`restOffsetTarget`) → `stores/timeline/settleRuns.ts` (`lastTwoHeightsEndingAt`) → `tests/motion/restingHeight.test.ts` and its siblings `restingHeight.*.test.ts` (by the flights they play; the rig is `restingHeightRig.ts`) → `tests/motion/laneB.test.ts` | "Ground contact and gear" below |
| How a helicopter or other hovering type is drawn (contact, height over terrain, terrain sampling) | `utils/aircraft/restingHeight.ts` (`isHoveringType`) → `utils/aircraft/hoverContact.ts` → `stores/timeline/motionPastSamples.ts` (`silenceAround`) → `stores/timeline/drawnHeight.ts` (`silentHoverHeight`) → `utils/aircraft/terrainSampling.ts` → `hooks/useGroundAircraftTerrain.ts` → `hooks/interpolation/hoverState.ts` (`trackHoverType`, `hoverContact`) → `hooks/interpolation/restOffset.ts` (`hoverRestOffset`) → `hooks/interpolation/terrainHeight.ts` (`terrainSampleFor`) → `tests/motion/helicopter.*.test.ts` on `helicopterRig.ts` | "Ground contact and gear" below |
| Change when spoilers and reversers deploy, or when a takeoff or a rejected one is told | `utils/surfaceAnimationController.ts` → `utils/aircraft/takeoffMotion.ts` → `utils/aircraft/takeoffSignals.ts` → `constants/flightPhase.ts` (`TAKEOFF_*`, `REJECTED_TAKEOFF_*`) and `constants/rendering.ts` (`SURFACE_*`, `REJECTED_TAKEOFF_*`) → `hooks/useAircraftModels.ts` (`takeoffSource`) → `tests/motion/` (`surfaceRule`, `takeoffMotion`, `takeoffSignals`, `rejectedTakeoff`) | "Ground contact and gear" below |

## Ground contact and gear

**Ground contact and gear.** vNAS observations carry the simulator's height above ground (`heightAboveGround`, metres, 1 Hz; built in `vnasStore.ts`, carried to remote browsers by the observation messages).

`stores/timeline/interpolateTimeline.ts` interpolates it to the displayed instant, between the two samples bracketing it, so after a parked silence the height stays at the held sample and moves to the first one after it only over the last `VNAS_CADENCE_MS` (1 s) before it (`bracketFraction`; `holdsUntilLastCadence` in `stores/timeline/vnasStillness.ts`); a late one is eased to instead ("Late samples after a stop" in [aircraft-timeline.md](aircraft-timeline.md)).

`updateContact` (`interpolation/groundContact.ts`) turns it into `inContact` per frame.

vNAS reports the height of a reference point, not of the wheels, so an aircraft standing still reads a steady height, its resting height R, which varies by type and by simulator.

`utils/aircraft/restingHeight.ts` learns R per aircraft (by normalized callsign) and per normalized aircraft type, each as the middle one of the last 9 vNAS samples of a fixed-wing type (a hovering type, below, never learns one) under 5 kt and from -3 to 16 ft, or to 25 ft for a very tall type (`VERY_TALL_TYPES`: MD11, B742, B743, B744, B748, B74S, BLCF, A388, A124, A225, C5, C5M; `RESTING_HEIGHT_MAX_TALL_SAMPLE_METERS`), 3 samples to learn.

A sample whose groundspeed is a seed (`groundspeedIsSeed`, **vNAS groundspeed** in [aircraft-timeline.md](aircraft-timeline.md)) teaches neither the aircraft's R nor its type's.

R is always a real sample, never a mean, since one type can rest at two heights, by simulator. An even count has two middle samples: the aircraft's own window takes the one on its newest sample's side, the type's window the one nearer the type's value in force, so two parked aircraft that report in turn do not flip it. One callsign holds at most `RESTING_HEIGHT_MAX_SAMPLES_PER_CALLSIGN` of its type's samples, so one parked aircraft cannot fill that window.

An aircraft's R is its own, else its type's until it has learned its own (`restingHeightSourceFor` says which).

`restingHeightFor` returns the height the parked tests and the flare take as it is: the raised rest (below) while the aircraft has one, else R.

The type table is kept for the session; an aircraft's own R is forgotten (`forgetCallsign`) when the store removes the aircraft, when the timelines are cleared, and when a source's named type changes from one real type to another (`isRestingTypeChange`: a case or whitespace difference, a placeholder, or a type named for the first time is no change).

The store remembers the last real type each source named (`reportedTypesByCallsign` in `stores/timeline/sampleAdmission.ts`; `namesType` skips missing and placeholder types, so a placeholder or null type keeps a source's remembered type and does not prevent a later forget).

Each source is compared with its own last type only. A new vNAS type (a simulator swap) always forgets. A VATSIM or RealTraffic type (a flight-plan refile) never forgets the R of an aircraft vNAS has named, and for an aircraft vNAS never named it forgets only when the same source names a new type, so alternating VATSIM and RealTraffic types forget nothing.

Every removal path, including dropping a source's last observations when the vNAS feed is dropped (hub disconnect, `dropSourceObservations`), forgets the aircraft's own R and its remembered types (`forgetAircraftRest`).

The aircraft's type, which picks the drawn model, the datablock type and the resting-height key, is the last type vNAS named, until vNAS names another type or the aircraft is removed.

The VATSIM or RealTraffic flight-plan type is drawn only for an aircraft vNAS has never named, so a parked aircraft does not flip after vNAS goes quiet. Insets and remote browsers receive, on the single vNAS path, the type vNAS sent rather than the drawn type.

Contact and the drawn height take its own R, or its type's R only once confirmed: two consecutive samples of the aircraft's own sit within 1 ft of the type's R and no more than 0.5 ft apart (`TYPE_REST_CONFIRM_MAX_OFFSET_METERS`, `TYPE_REST_CONFIRM_MAX_STEP_METERS`; `typeRestConfirmed` in `interpolation/typeRest.ts`, over `TimelineInterpolationResult.lastTwoHeights`, which the store fills with `lastTwoHeightsEndingAt` for aircraft without an own R). The confirmation is per callsign, type and height: it clears on a null height, a seek of more than 2 s beyond what the anchor's offset moved (`isSeek`), a playback mode change, removal, a type change, the type's R moving more than 1 ft from the confirmed value, or the aircraft climbing above 100 ft raw out of contact (`dropTypeRestConfirmation`). After that climb the drawn height eases up by R over 0.25 s. Until then nothing is taken off the drawn height and lane B decides contact; the flare still uses the type's R before confirmation. An arrival whose only R is its type's enters contact about 0.2 s after touchdown, when its first two samples at rest confirm it.

Once contact has an R (own or confirmed type), it is entered within 3 ft over R and left above 5 ft over R, and lane B's memory ends.

With neither, lane B decides (`DROP_CONTACT_*` in `constants/aircraft-timeline.ts`; `laneBContact` in `interpolation/laneB.ts`; tests in `tests/motion/laneB.test.ts`). Entry needs a run of at least 3 vNAS height samples (`DROP_CONTACT_SETTLE_MIN_SAMPLES`) spanning at least 2.5 s (`DROP_CONTACT_SETTLE_SPAN_MS`) and ending at the bracket's `after` sample, that moves 3 ft or less, at or below 16 ft, after a descent; the descent memory flips at a 3 ft move, and an aircraft first seen counts as after a descent. The store computes the run (`settleRunEndingAt`, delivered as `TimelineInterpolationResult.settleRun`) only for aircraft with no own R. The entry cap of 16 ft stays for every type.

On entry the aircraft gets a provisional resting height (R-hat), the second-lowest sample of the run, which follows the height down while in contact. Contact is left above R-hat + 5 ft and re-entered below R-hat + 3 ft, with no rate exit, so a bounce under 5 ft stays in contact. Out of contact the aircraft is drawn R-hat lower, a share that fades linearly from all of it at 25 ft raw to none at 100 ft (`DROP_CONTACT_REST_DROP_HEIGHT_METERS`), where R-hat is dropped. A discrete change of what is taken off (an R learned, R-hat taken or dropped, a switch to a source without height) eases over 0.25 s (`RESTING_HEIGHT_EASE_MS`) from what the old R took off on that frame, so a change between 25 and 100 ft does not jump the drawn height; the ease runs on accumulated forward frame time (a step back holds it), and a change of share regime starts it even when the value is unchanged.

The rule's per-aircraft memory (`sharedLaneBStateRef`) restarts as at first sight on a seek (`isSeek`): display time moving more than 2 s either way (`DROP_CONTACT_SEEK_MS`, e.g. a replay seek or a paused frame loop) beyond what `displayAnchorOffsetMs` moved, so a forward change of the anchor's offset over 2 s does not restart it.

The same seek also clears the contact hold below, with or without a learned R and on any switch into or out of replay or imported mode; the drawn resting offset (`sharedRestOffsetStateRef`) restarts with it, so an aircraft with no learned R is drawn at its raw height at once rather than easing a stale offset out.

A backward seek also restarts the drawn offset of an aircraft with a learned R; a forward one does not (hovering types, below, restart on either).

The drawn height eases across a change between clamped to the terrain and not (`hooks/interpolation/clampTransition.ts`), in one of three ways; an ease that starts while another runs takes the last drawn height as its source.

While an aircraft has no R, or only an unconfirmed type R, and on entering contact over a raised rest (below), it eases by a smoothstep over 1 s of elapsed display time (`DROP_CONTACT_EASE_MS`, `easesContactChange`, `transitionProgress`).

Else an aircraft that leaves the ground within 30 m (`LIFTOFF_EASE_MAX_GAP_METERS`) of the height it heads for follows that height at once, and only the gap from its last drawn height closes, by a smoothstep on frame time (`entry.timestamp`) from the last frame on the ground.

That liftoff ease takes 500 ms a metre of gap, from 250 ms to 3 s (`LIFTOFF_EASE_*`), and never draws under sampled terrain unless the height headed for is under it. Frame time back before its start drops it. Every other change eases by a fixed step per frame.

Display time that goes back before the start of the 1 s ease starts it anew from the last drawn height (`rewindEase`). More than `DROP_CONTACT_SEEK_MS` before the start it first had, in one step or many, that ease is dropped and the target drawn.

Frame time moving more than `DROP_CONTACT_SEEK_MS` either way drops any of the three, starts none and draws the target (`applyCorrectedHeight`); entering or leaving replay drops them too. `tests/motion/liftoffEase.test.ts` and `tests/motion/liftoffClimb.test.ts` cover the liftoff.

Contact hold (`contactHoldAt`, `startsHold` in `interpolation/contactHold.ts`; `heldOrRuledContact`, `startsInContact` in `groundContact.ts`; for an aircraft with a height, learned R or not): when an aircraft in contact first has its height go over the contact exit height, it stays in contact if the bracket's earlier sample is a still vNAS sample and the bracket moved under 500 m (`CONTACT_HOLD_MAX_ARM_STEP_M`; `TimelineInterpolationResult.bracketStartStopped`, `bracketStartsStopped` in `stores/timeline/vnasStillness.ts`).

A sample is still when its last step and the 3 s before it are under `STOPPED_SPEED_KTS`, or when its average speed from the previous stored vNAS sample is under it, however long the gap between them, and that sample was still, so stillness carries across a vNAS silence while that earlier sample is still stored (`isStillVnasSample`).

A burst of high vNAS heights (a simulator reposition or reload) then does not lift a parked aircraft, with or without VATSIM reports during a long silence, since the bracket holds the stopped sample until the last cadence.

While a height eases to a late sample ("Late samples after a stop" in [aircraft-timeline.md](aircraft-timeline.md)), also once a drop hold, a report or another bracket has taken that ease over, and on the frame it closes, the aircraft also counts as moving from a stop (`movesFromStop`), so the hold can start after that bracket has ended.

A single repeated position on a takeoff roll follows a moving sample, so it never arms the hold. A display-time move that the change of `displayAnchorOffsetMs` (display time less the frame's time) explains is not a seek and carries the hold: the drawn list switching source, the delay moving (a stopped aircraft's snap included), a carried anchor or a drop hold ([aircraft-timeline.md](aircraft-timeline.md)).

After a null height, an aircraft that was in contact at its last height and comes back on a stopped bracket start resumes in contact. It leaves contact once its height has stayed over the exit for 5 s of display time (`CONTACT_HOLD_MS`), then eases up as usual, except that the hold of an aircraft that may have a raised rest goes on while it is slow and low (`outlastsHold`, below); a height back under the exit ends the hold.

While held, lane B's memory is frozen but for its frame time, so the burst neither drops nor sets a provisional resting height.

A hovering type (below) is never held. A seek, a null height, a playback mode change and removal clear the hold. `tests/motion/contactHold.test.ts` covers it.

Raised rest (`utils/aircraft/raisedRest.ts`, pure rules; kept per callsign in `restingHeight.ts`, applied in `interpolation/groundContact.ts` and `restOffset.ts`): a simulator can report a parked aircraft tens of feet over its R for the rest of its taxi, so the height such an aircraft is seen standing or taxiing at is taken as what it rests at. Only a named fixed-wing type may have one (`mayHaveRaisedRest`): never a placeholder, a rotorcraft, or the generic `BALL`, `SHIP`, `UHEL` and `GYRO`.

Slow and low (`isSlowAndLow`) means a known speed under 25 kt (`RAISED_REST_MAX_SPEED_KTS`) at a raw height at or below 100 ft (`RAISED_REST_MAX_HEIGHT_METERS`).

It is taken (`takesRaisedRest`) from the shortest run of the drawn list that spans at least 5 s (`RAISED_REST_SPAN_MS`), ends where the settle run does, moves 3 ft or less and is slow and low throughout; the run's speed also counts the straight line from its oldest sample to its newest (`RaisedRestRun.maxSpeedKts`). The raised rest is the run's second-lowest sample.

The displayed height must also be raised (`isRaisedHeight`): over 5 ft above what the aircraft rests at so far (its raised rest, else R, else R-hat), or above 16 ft with none of them, so one is not ended and taken in turn. Taking one puts the aircraft in contact, ends a running contact hold and lane B's memory.

While it has one, contact is decided over it: entered below 3 ft over it, or up to 5 ft over it while slow and low (`entersRaisedRest`), and left above 5 ft over it only when not slow and low (`leavesRaisedRest`). In contact it follows the second-lowest of the last 3 samples down, never up (`loweredRaisedRest`).

It ends (`endsRaisedRest`, `updateRaisedRest`) once the raised rest itself has come down within 3 ft of the aircraft's R (own or confirmed type), when the height is over 200 ft above it (`RAISED_REST_FADE_END_METERS`), or when the type may no longer have one. A backward seek, a playback mode change, a type change and removal clear it; a forward seek and a null height keep it.

The drawn height takes off R (nothing without one) plus the raised rest's excess over R: all of the excess up to 50 ft over the raised rest (`RAISED_REST_FADE_START_METERS`), fading linearly to none at 200 ft (`raisedRestShare`), so a climb shows no jump. Taking or dropping one eases over `RESTING_HEIGHT_EASE_MS`, and entering contact over it eases over `DROP_CONTACT_EASE_MS` (`easesContactChange`). `tests/motion/raisedRest.test.ts` covers it.

Hovering types (`isHoveringType` in `utils/aircraft/restingHeight.ts`: the rotorcraft types and the generic `BALL`, `SHIP`, `UHEL` and `GYRO`) with a height above ground take none of the contact rules above and never teach a resting height. `utils/aircraft/hoverContact.ts` decides their contact from the steadiness of that height, not from speed. Its `HOVER_*` limits are estimates until a helicopter is recorded.

With an R (the height read standing on the gear), contact is entered below R + 0.5 ft and left above R + 1.5 ft. A steady run confirms R or moves it: at least 3 samples spanning 5 s, within 0.25 ft of each other, none over 16 ft or over 1.5 ft above R (before there is one, above the lowest height read). While there is no R, or only one from before a change of hovering type, 30 s of steadiness at or below 16 ft gives it. In contact R also follows a steady run down.

Samples 2 s or more apart have a silence between them (`HOVER_SILENCE_MIN_MS`). R read across one is open: it works at once, and stays open until 5 s of samples after it confirm it. A lift-off keeps it; a hover gives back the R before (`openRestAfter`). A steady run never crosses a dropout, a silence the aircraft moved through (`endsDropout`).

An aircraft first seen at or below 16 ft and under 5 kt stands on the ground until it rises 1.5 ft or moves half a foot within 5 s; any other starts out of contact. vNAS silence after a sample it stands after (`silenceAround` in `stores/timeline/motionPastSamples.ts`), at or below 16 ft, counts as steadiness, since vNAS sends nothing while nothing changes.

The next sample can show otherwise (`afterSilenceBefore`): one further off than the expected roll-out means a dropout, and an R that took the 30 s run stays only when the sample is level with it.

`HoverState` in `interpolation/hoverState.ts` keeps three things apart. The bounds are the samples at which the type changed, so a seek finds them again. The memory is what reading the samples up to display time gave, read again after a seek. The contact adds the silence since. A seek or other traffic (a playback mode change or loaded timelines, `noteOtherTraffic`) redraws the aircraft with no ease.

The state is dropped with the aircraft, with its hovering type, and on other traffic. A correction from one hovering type to another keeps what was learned; a change from a named type that does not hover starts afresh from the newest sample with a height. A null height ends contact and keeps the memory. Without a height above ground (VATSIM, RealTraffic) a hovering type is drawn like any other aircraft.

vNAS is as silent for a still hover at any height, so `heightAboveGroundAt` keeps the newest sample's height through the silence (`silentHoverHeight`) until a later report shows 5 kt or more, or lies 50 m or more away (`hasLeftHover`). While a report's altitude differs from that sample's by more than 25 ft, the height moves by that difference (`silentHeightAt`).

Out of contact it is drawn at terrain + height above ground - R (R taken as 0 before there is one) up to 100 ft, fading to the reported altitude by 300 ft; without a terrain sample R is taken off the reported altitude. The under-5 kt terrain clamp does not apply to it: contact alone says it is on the ground.

A step eases over `DROP_CONTACT_EASE_MS` (`isOtherHoverDrawing`): another R, a sample coming or going, display time passing the newest height sample either way, and past it each terrain sample that differs and each change of more than 5 ft in one frame in the height above ground (`HOVER_HEIGHT_STEP_METERS`).

Its terrain is sampled while its height above ground is under 300 ft, however high the ground is over the airport (`isTerrainSampled` in `utils/aircraft/terrainSampling.ts`). Samples arrive late, so each is paired with the source's ground of its instant (reported altitude less height above ground, from the observations), where that is the ground at the drawn place (`sourceGroundIsCurrent`). An unpaired one never replaces a paired one (`pairedTerrainAfter`).

Out of contact, `terrainSampleFor` moves the paired sample along by what the source's ground has changed since, so a late sample hides no hill. It does so only while the aircraft is drawn within 10 m of its bracket's position (`SOURCE_GROUND_MAX_OFFSET_METERS`; 2 m while held at its first sample). Farther off, and past the newest height sample (where that ground stands still), the newest terrain sample is used unshifted. The `tests/motion/helicopter.*.test.ts` files cover the hovering types.

In contact the aircraft sits on the sampled terrain; airborne it is drawn at the reported height (a hovering type as above). Lane C draws a vNAS aircraft R lower whenever it has an own or confirmed type R, on the ground and in the air, easing in over 0.25 s (`RESTING_HEIGHT_EASE_MS`) when R is first learned; a raised rest takes more off (above). `interpolatedAltitude` is the drawn height.

Datablocks and the Aircraft panel show `InterpolatedAircraftState.reportedAltitude` (also on the shared-worker DTO): the drawn height plus what was taken off it, scaled by one less the terrain blend weight (`groundBlendWeight`).

So out of contact it follows the source's altitude (plus the near-ground offset and any ease), and clamped to the terrain it is the drawn terrain height, not the source's altitude.

The vNAS 50/80 ft `onGround` flag stays on the observation for labels only: a vNAS observation without a height (old replays, the brief mixed VATSIM/vNAS window) gives no drawing ground flag (`drawingGroundFlag`), so the landing and departure blends apply. A source without a height takes `inContact` from the drawn result of those blends.

`useAircraftModels.ts` feeds `inContact` and the data-source time to `updateGearAnimation` (`utils/gearAnimationController.ts`; inputs typed in `types/gear.ts`). In contact the gear is down. After contact ends, the gear retracts on positive climb once the aircraft has been out of contact 2 s of data time, over 8 s with an ease-out; that retract fires once per contact, after which the gear holds and extends only when descending below 2000 ft. The 150 ft climb rule takes over once the aircraft passes 150 ft out of contact or after a backward seek in replay. An aircraft not in contact since it was drawn (an airborne spawn, a go-around without touchdown) uses the 150 ft rule. `tests/motion/` covers it (`contact`, `gearRule`, `heightAboveGround`, `heightlessVnas`, `restingHeight`).

Right after the gear, `useAircraftModels.ts` feeds `updateSurfaceAnimation` (`utils/surfaceAnimationController.ts`) and applies the pose with `applySurfaceAnimation` (`gearAnimationController.ts`), for FSLTL/AIG models only. The controller runs on the data-source time of the frame (`aircraft.timestamp`), so a paused replay stops the wheels and holds a reverser mid-travel; the gear's own transition stays on the wall clock.

`surfaceFrameFor` builds the controller's frame from the aircraft state (its data time, `isReplay`, type and contact inputs), so the replay flag always matches the frame's data, and from the takeoff signals (`takeoffSignalsFor`, below). A source with a height above ground (vNAS) uses the shared `inContact`. A source without one (VATSIM, RealTraffic) is in contact when the shared contact holds and either the blend weight did not come from the landing blend (`InterpolatedAircraftState.groundBlendDescending` false: the departure blend or the ground cases) or the aircraft is drawn fully on the terrain (`isDrawnOnTerrain` in `utils/aircraft/drawnContact.ts`, which the phase detector also reads: a weight of `DRAWN_ON_TERRAIN_BLEND_WEIGHT`, 0.99, or more). The landing case needs the stricter weight because the shared contact passes about 30 m up on a landing; the other cases do not, because on the rollout and taxi the weight falls below 0.99 whenever the reported altitude sits more than about 5 m above the sampled terrain.

Above 60 kt a source without a height is out of surface contact while it reports itself airborne in two consecutive samples (`InterpolatedAircraftState.reportedAirborne`, from RealTraffic's ground flag), so a low pass turns no wheel and deploys nothing, and one wrong sample changes nothing. At 60 kt or less the flag is not trusted, since some transponders report airborne while taxiing.

The rule keeps no state between frames, so first sight and a seek onto a rollout or taxi keep contact. The gear keeps the shared contact.

Spoilers deploy at a touchdown above 60 kt (`SURFACE_DEPLOY_MIN_GROUNDSPEED_KTS`) on every landing and stay out through the rollout. Reversers deploy 1.5 s after touchdown while the aircraft is above 60 kt and decelerating, and latch out until the rollout ends. Deceleration is the groundspeed change over a window of at least 0.5 s of data time (`SURFACE_DECELERATION_WINDOW_SECONDS`) measured by the controller itself, so it holds at low frame rates and in fast replay.

The rollout ends at 60 kt or when the groundspeed rises 10 kt above its minimum since touchdown (a touch-and-go). A touchdown is a contact after at least 2 s out of contact, so a contact flicker is not a second one.

In a takeoff (below), contact that comes back is a touchdown only once the aircraft slows or the takeoff has stalled, and none once it has gone on gaining speed for 2 s: the ground flag had flickered.

Wheels spin at groundspeed over a radius set by the type's wingspan (`wheelRadiusForWingspan`), backwards in a pushback, and coast linearly to zero over 5 s after liftoff. The pushback rule (`isPushingBack`, `utils/aircraft/pushback.ts`) is shared with the phase detector.

A seek snaps the spoilers and reversers to their targets and keeps the wheel phase. A step back in data time is a seek; so is a step forward of more than 5 s (`SURFACE_SEEK_SECONDS`) in replay, and a switch between replay and live; live, a longer forward gap just continues.

After a seek, or on first sight, an aircraft in contact deploys nothing for that rollout unless it then rejects a takeoff; one first seen out of contact is armed, so its next contact is a touchdown.

A takeoff is then judged from that frame alone: one gaining speed on a runway at 40 kt or more (`ROLL_CERTAIN_SPEED_KTS`) is taking off, while slowing tells nothing, so a replay sought into a rollout, a rejected one included, shows no spoilers or reversers.

`tests/motion/` covers it (`surfaceRule`, `surfaceScenario`, `surfaceClips`, `surfaceClipPlayback`, `takeoffMotion`, `takeoffSignals`, `rejectedTakeoff`).

Takeoffs and rejected takeoffs (`utils/aircraft/takeoffMotion.ts`, pure rules on data time; hovering types have none) are judged by the speeds the source reports around the drawn moment (`speedTrend`), never by the drawn speed. Without a measurement every state and hold stays as it is.

Reports up to 5 s apart are a dense feed, whose change must hold for 2 s (`TAKEOFF_HOLD_SECONDS`); a wider pair, as VATSIM's 15 s, is judged by itself and must change the speed by 15 kt at 1 kt/s or more (`SPARSE_PAIR_*`).

A takeoff begins in contact on a gain: 2 kt/s or more on a dense feed, or a sparse pair reaching 40 kt. It needs the aircraft on a runway and along it (`takeoffSignals.ts`: within 75 ft past the runway's width). An aircraft off the runways but at the selected airport begins none.

Where no runway is known (no airport or runway data, or more than 2.5 NM from every runway end, `TAKEOFF_AIRPORT_RANGE_NM`) it takes 60 kt (`TAKEOFF_CERTAIN_SPEED_KTS`). After a touchdown it takes 3 s, 40 kt and 10 kt over the lowest speed since.

It is over at a touchdown, after 30 s out of contact (a lift-off), or once stalled, gaining under 0.5 kt/s: for 2 s below 40 kt, 10 s at or above it, 20 s on a sparse feed.

It is rejected when it slows instead: by 1.5 kt/s held 2 s and 5 kt under its highest report, or over a sparse pair. A takeoff that never reported 60 kt just ends.

A rejection told above 50 kt (`REJECTED_TAKEOFF_DEPLOY_MIN_KTS`) deploys spoilers and reversers together, without the landing's 1.5 s delay. Both stow at 40 kt (`REJECTED_TAKEOFF_STOW_KTS`), after 2 s out of contact or on a 10 kt speed-up, and stay stowed. The rejection is over under 25 kt or after 2 s out of contact.

## File map

- `hooks/interpolation/`: the interpolation loop's per-frame modules
- `utils/aircraft/takeoffMotion.ts`: when an aircraft is taking off and when it has rejected its takeoff
- `utils/aircraft/takeoffSignals.ts`: what its reports and the airport's runways tell of a takeoff in one frame

## Tests

- `tests/motion/`: contact, resting height, raised rest, hovering types, gear and surfaces; `.claude/rules/motion-tests.md` has its rules.

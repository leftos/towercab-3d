# Aircraft timeline

How a traffic sample becomes the state an aircraft has in a frame: where samples come from, whose clock stamps them, which two samples a frame lies between, and how stops, silences, source changes and drops are drawn. It gives each frame one interpolated state per aircraft, which [aircraft-drawing.md](aircraft-drawing.md) draws. Replay, and how long samples are kept, is in [aircraft-replay.md](aircraft-replay.md). Back to the [index](../architecture.md).

## Tasks

Files are in the order to read them, under `src/renderer/` except `tests/`, `scripts/`, `src-tauri/`, `docs/` and `USER_GUIDE.md`, which are at the repo root.

| Task | Files, in order | Deep doc |
|---|---|---|
| Find your way in the aircraft timeline code | `stores/aircraftTimelineStore.ts` (the store's state, actions and broadcast callbacks), then in `stores/timeline/`: `storeState.ts` (the state and action types), `sampleAdmission.ts` (admitting a sample, reported types), `drawnSamples.ts` (which samples a frame draws from), `vnasStillness.ts` (still and stopped vNAS aircraft, cadence), `displayDelay.ts` (the display delay), `motionMath.ts` (interpolation, extrapolation, headings), `drawState.ts` (what earlier frames left), `sourceClock.ts` (the clock of a source drawn at one moment), `adsbStillness.ts` (stopped and silent ADS-B aircraft), `adsbReturn.ts` (near or far when heard again), `frameBracket.ts` (a frame's bracket), `sourceTurn.ts` (ADS-B's turn or another source's), `drawnTrack.ts`, `savedTracks.ts`, `loneReport.ts` (recordings), `sourceMetadata.ts` (each one's type and flight plan), `timelineSurvival.ts` (surviving a prune), `recordedTimelines.ts` (what a replay or saved file keeps), `sourceDropRemoval.ts` (source drops, removals), `heldLapses.ts` (left during a replay), `interpolateTimeline.ts` (one aircraft's drawn state for a frame), `frameClock.ts` (display time, bracket fractions, draw range), `motionPastSamples.ts` (motion past the newest sample), `reportDrawing.ts` (drawing toward a report, headings), `bracketGaps.ts` (gaps closed within a bracket), `heldPointDrawing.ts` (stopped and held points), `drawnHeight.ts` (height above ground), `settleRuns.ts` (height runs for contact and resting height) | "Aircraft Data Flow (VATSIM & RealTraffic)" below |
| A vNAS aircraft's bracket and the parked-silence hold | in `stores/timeline/`: `drawnSamples.ts` (`filterObservationsForSource`) → `interpolateTimeline.ts` (`interpolateTimeline`) → `frameClock.ts` (`bracketFraction`) → `drawnHeight.ts` (`heightAboveGroundAt`) → `vnasStillness.ts` (`holdsUntilLastCadence`), `stores/observationSearch.ts` (`findBracketingObservations`) → `utils/aircraft/reportEase.ts` → `hooks/interpolation/contactFrame.ts` (`isSeek`) → `hooks/interpolation/contactHold.ts` (`contactHoldAt`) → in `tests/motion/`: `contactHold.test.ts` → `parkedVnas.test.ts` → `reportEase.test.ts` | "Aircraft Data Flow (VATSIM & RealTraffic)" below |
| Where a drawn aircraft starts when it heads for its next report (no standing frame, no jump) | in `stores/timeline/`: `interpolateTimeline.ts` (`interpolateTimeline`) → `reportDrawing.ts` (`restartReason`, `arrivesAtBefore`) → `frameClock.ts` (`rampStartDisplayTime`) → `drawState.ts` (`lastDrawnDisplayTime`, `LAST_DRAWN_TIME_MAX_GAP_MS`) → in `tests/motion/`: `steadyMotion.test.ts` → `parkedVnas.test.ts` | "From one bracket to the next" below |
| A sample from arrival to the timeline (clocks, drops, ordering), and drawing past the last sample | `src-tauri/src/vnas/real_impl/convert.rs` (`From<&TowerCabAircraftDto>`) → `stores/vnasStore.ts` (`handleAircraftUpdate`, `nextGroundspeed`) → `stores/aircraftTimelineStore.ts` (`addObservation`, `addObservationBatch`) → in `stores/timeline/`: `sampleAdmission.ts` (`admitObservation`) → `timelineSurvival.ts` (`survivesPrune`) → `drawnSamples.ts` (`filterObservationsForSource`) → `sourceTurn.ts` (`isOthersTurnLive`) → `sourceClock.ts` (`noteAnswers`, `offsetAt`) → `motionPastSamples.ts` (`motionPastSample`) → `adsbStillness.ts` (`adsbSlowDown`, `outlastsAdsbSilence`) → `frameBracket.ts` (`frameBracket`) → `adsbReturn.ts` (`isFarReturn`) → `interpolateTimeline.ts` (`interpolateTimeline`) → `motionMath.ts` (`extrapolatePosition`) → `utils/aircraft/samplesEnd.ts` → `utils/aircraft/reportEase.ts` → `hooks/useAircraftInterpolation.ts` (the draw gate) → in `tests/motion/`: `samplesEnd.test.ts` → `reportEase.test.ts` → `vnasSilence.test.ts` → `clockStep.test.ts` → `adsbClock.test.ts` → `adsbSilence.test.ts` → `adsbReturn.test.ts` → `adsbRedraw.test.ts` → `adsbSources.test.ts` → `adsbRecordings.test.ts` → `tests/vnasSessionEnd.test.ts`, `tests/vnasStore.groundspeed.test.ts` at the repo root | "Aircraft Data Flow (VATSIM & RealTraffic)" below |
| Add or change a traffic source (polling, mapping, delay, start and stop, session hold, remote relay) | `stores/realTrafficStore.ts` → `services/realTrafficPoller.ts` ([realtraffic.md](realtraffic.md)) → `services/realTrafficObservations.ts` → `types/aircraft-timeline.ts` → `constants/aircraft-timeline.ts` → `components/UI/settings/trafficSource.ts` → `App.tsx` → `stores/airportStore.ts` → `hooks/useVnasEvents.ts` → `stores/globalSettingsStore.ts` → `components/UI/TopBar.tsx` → `hooks/useRemoteObservations.ts` → `stores/remoteStatusStore.ts` → `src-tauri/src/server/observations.rs` | "Aircraft Data Flow (VATSIM & RealTraffic)" below |
| Change the host's vNAS session (sign-in, connect, disconnect, forwarder, re-sync, subscribe claims, remote sync) | in `src-tauri/src/vnas/`: `types.rs` → `cells.rs` → `status_rules.rs` → `real_impl/auth.rs` → `real_impl/connect.rs` → `real_impl/session.rs` → `real_impl/subscribe.rs` → `real_impl/state.rs`, then `src-tauri/src/server/observations.rs` → `src-tauri/src/vnas/tests/` | "Contracts" below |

## Aircraft Data Flow (VATSIM & RealTraffic)

```
Data Source (VATSIM: 15s updates | RealTraffic: ~2-3s updates)
    ↓ [VATSIM: fetch every 1s | RealTraffic: one request per turn, realtraffic.md]
vatsimStore (VatsimService) OR realTrafficPoller (RealTrafficService)
    ↓ addObservationBatch()
aircraftTimelineStore
    └─ each aircraft's samples
         ↓
useAircraftInterpolation() [60 Hz singleton]
    ├─ Asks the timeline store for every aircraft's state each frame (getInterpolatedStates)
    └─ Returns: interpolatedAircraft Map
         ↓
         └──→ CesiumViewer (60Hz rendering)
                ├─ useAircraftModels
                │    └─ Updates Cesium.Model pool positions
                └─ useCesiumLabels
                     ├─ Leaves out aircraft behind buildings or terrain (useLabelOcclusion)
                     ├─ Projects labels with overlap detection
                     └─ useDatablockLayer draws labels and leader lines on a 2D canvas

Note: AircraftPanel uses useAircraftFiltering for 1Hz UI updates
```

**Sources and display delays.** The sources of a sample (`AircraftDataSource`) each have a starting delay in `SOURCE_DISPLAY_DELAYS`: `vatsim` 17 s, `vnas` 1.5 s, `realtraffic` 5 s, `adsb` (live ADS-B from adsb.fi) 5 s, `replay` 0 and `broadcast` (inset broadcasts) 50 ms.

No store feeds `adsb` yet: the `adsb_traffic` command (`src-tauri/src/adsb.rs`) and the adapter `adsbObservations` (`services/adsbFeed.ts`) have no caller in the app.

**Sample clocks.** A vNAS sample's `observedAt` is the host PC's clock on arrival (`From<&TowerCabAircraftDto>` in `vnas/real_impl/convert.rs`), a VATSIM report's is the feed's own time, a RealTraffic report's is its API's timestamp, an `adsb` sample's is the answer's time less the position's age (`seen_pos`), and `receivedAt` is the clock of the PC that stores either. An `adsb` sample also carries its answer's time (`answeredAt`).

When that clock steps back far enough that a new sample was received before the newest stored one of its source, `admitObservation` takes it and drops that source's samples observed at or after it. Every aircraft's drawn time goes back once by the step; a VATSIM aircraft's returns forward with its first report received after the step, since the reports received before it then count as late (below).

**The ADS-B clock.** An `adsb` aircraft (`FIXED_DELAY_SOURCES`) is drawn in live playback its fixed 5 s behind the feed's time, on one clock for the whole source (`stores/timeline/sourceClock.ts`), with no dynamic delay, extrapolation bump, stopped-delay snap or anchor carry.

The clock's offset is the largest among the answers of the last 60 s. It moves there at 20 ms a second, and snaps during the 5 s after the first answer, on a rise over 2 s, or when the PC's clock is set forward.

A snap is a seek for each aircraft drawn by the clock (`clockSnapped`, `priorOnClock`).

**Sample order.** A timeline holds its samples by `observedAt`, samples of one time in the order received (`insertByObservedAt`). A sample is late when one of its own source observed later was received before it (`onTimeGoingBack` in `stores/observationSearch.ts`); it takes its place by observed time, and the still-run starts of the samples observed after it, with their stop decisions for a vNAS sample, are made again (`forgetStopDecisionsAfter`).

The host's clock, which stamps a vNAS `observedAt`, can be set back while the storing page's clock has not stepped.

A second late vNAS sample in a row, observed after the first and with the same `observedAt - receivedAt` within `CLOCK_STEP_OFFSET_TOLERANCE_MS`, shows it (`hostClockStepStart`). Then the stored vNAS samples from before the step and the display-time anchor move onto the new clock (`onSteppedClock`, `delayOnSteppedClock`), so the aircraft is drawn on without a stand or a jump, and exports carry the moved times.

A drop hold's point does not move. Two really late vNAS samples with equal offsets read as such a step.

**vNAS groundspeed.** vNAS sends no groundspeed, so `vnasStore.ts` measures it (`nextGroundspeed`): the straight line from the sample at or just before `SPEED_SPAN_MS` (3 s) earlier.

`REPEAT_DELIVERY_MAX_MS` and `SPEED_GAP_MS` are in `constants/aircraft-timeline.ts`, read by `vnasStore.ts` and `stores/timeline/`. Overlapping subscriptions deliver a sample several times, some copies late, so a delivery that repeats a recorded position within `REPEAT_DELIVERY_MAX_MS` (0.9 s), or carries the newest sample's timestamp, changes nothing.

A still sample reads 0 under `STILL_SPEED_MAX_KTS`. Every delivery still reaches the timeline with its own time.

A gap of `SPEED_GAP_MS` (5 s) or a step back in time restarts the record from the timeline's last known speed, or 0, as a new record starts. A gap restart at exactly the last position reads 0 instead, which is measured.

A speed not measured from positions is a seed, and its observation carries `groundspeedIsSeed`: a new record's first sample, one earlier than the newest, a gap restart anywhere but the last position, and each delivery that keeps such a speed.

**Stopped vNAS aircraft.** vNAS sends nothing for an aircraft that stands still, so `stores/timeline/interpolateTimeline.ts` treats the silence after a stopped vNAS sample as parking (`isStoppedVnasSample` in `stores/timeline/vnasStillness.ts`).

A sample is stopped when the aircraft is on the ground (height above ground at most 5 ft over the aircraft's resting height, its raised rest while it has one, that 5 ft being the contact exit height, or at most 5 ft raw while it has neither; for a hovering type, at most 16 ft raw, `HOVER_MAX_REST_METERS`, since vNAS is as silent for a still hover) and its last step is under `STOPPED_SPEED_KTS` (2 kt), and either the step before it or its speed over `VNAS_STOP_WINDOW_MS` (3 s) is too.

A sample without a height is never held. A step here runs between samples at least `REPEAT_DELIVERY_MAX_MS` (0.9 s) apart, so copies of one sample never read as a stop.

Speeds are measured between vNAS samples, never taken from the reported groundspeed. The newest observation, if stopped, is held through the silence: no extrapolation, groundspeed 0, no ground track, vertical rate 0.

The display-delay statistics read the receive intervals between consecutive on-time (not late) samples.

Such an interval counts toward the display-delay statistics (`calculateObservationIntervals`, `carriesCadence`) only when both its samples are from one source, it is at most `VNAS_PREFERENCE_THRESHOLD_MS` (30 s), and it is at most `CADENCE_ANY_MOTION_MAX_MS` (3 s) or the aircraft moved across it: at least `STOPPED_SPEED_KTS` (2 kt) for vNAS and the other sources, `VATSIM_MOVING_MIN_SPEED_KTS` (5 kt) for two VATSIM reports, measured from the two positions and never from a reported groundspeed.

An interval between two sources never counts, and only the still intervals below depend on the aircraft's type or height. So a line-up wait, a stop the stop test misses, a keyboard stop, a crawl, a hold-short or stale VATSIM reports of a parked aircraft neither raise the delay toward its cap nor play the takeoff roll fast.

While the newest sample of the drawn list is stopped (`isNewestStill`), an interval between two vNAS samples it stood still across, up to 30 s, counts as `VNAS_CADENCE_MS` (1 s) whatever its length, since a parked aircraft's samples come at irregular gaps, and the measured target floors at that plus `DYNAMIC_DELAY_JITTER_BUFFER_MS` (about 1.15 s).

It stood still across two vNAS samples when they are less far apart than `STOPPED_SPEED_KTS` covers in the time between them or in `VNAS_STOP_WINDOW_MS`, whichever is shorter (`isStillVnasInterval`), so about 3 m at most: a slow taxi across a long gap does not read as parked. A hovering type's height must be level too, since climbing straight up is moving.

Stopped here means a stopped sample, or on the ground with a trailing run of still vNAS steps, however far apart in time, spanning at least `VNAS_STOP_WINDOW_MS`.

Once display time has reached where the aircraft came to rest (`stillRunStartAt`), the delay falls at `DYNAMIC_DELAY_STOPPED_DECREASE_RATE` instead of `DYNAMIC_DELAY_MAX_DECREASE_RATE` (100 ms/s), and at once when every counted interval was a still one. With no interval counting, the target delay stays at its last value, or at the source delay from first sight.

**From one bracket to the next.** Each time display time passes a sample, or a report's arrival prunes the oldest one, the way to the later sample starts anew (`restartReason`). Its start place and start time have to belong together, or the aircraft stands still for a frame or jumps.
A live aircraft starts where the last frame drew it, at the display time of that frame and at most this frame's own time back (`lastDrawnDisplayTime`), so a lag goes on closing evenly; one that stood exactly at a sample leaves it no earlier than that sample's time.

With an imported file open, an aircraft that was on its way to exactly the bracket's earlier sample starts at that sample (`arrivesAtBefore`). After a gap of over 250 ms between two frames (`LAST_DRAWN_TIME_MAX_GAP_MS`), or without a frame before, it starts now, and so stands for that one frame: a way begun long before a sample would be travelled at the wrong speed.

When a stopped aircraft is heard again, the bracket from the stopped sample to the first later one holds it where it was drawn (its stopped spot, or where VATSIM showed it during a vNAS silence) and moves it to that sample in position, height above ground, heading and track.

To a sample on time it moves only over the last `heldBracketMs` before it (1 s for vNAS, 3 s for ADS-B; `holdsUntilLastCadence`; `bracketFraction`, `rampStartDisplayTime`, `reconciliationFraction` in `stores/timeline/frameClock.ts`).

For ADS-B that takes a later sample over `ADSB_HOLD_MIN_GAP_MS` (5 s) after the stopped one.

While held it reports groundspeed 0, no track and vertical rate 0, as the parked hold does. After 30 s of vNAS silence the timeline draws the mixed list (every source, late reports left out), where a hovering type may keep its height ("Ground contact and gear" in [aircraft-contact.md](aircraft-contact.md)).

A moving vNAS aircraft that goes quiet is extrapolated or, when taxiing, slowed to a stand (below); VATSIM and RealTraffic aircraft extrapolate. `tests/motion/` covers it (`vnasSilence`, `parkedVnas`).

**Height past the last sample.** A vertical rate moves the extrapolated height only off the ground (`extrapolatePosition`), with no floor at 0 m above the ellipsoid, since the ground can lie below it.

**Height within a bracket.** Between two vNAS samples the altitude is a straight line, since samples 1 s apart carry a change of climb rate themselves.

Any other bracket blends that line toward a smoothstep, the more the climb rate changes at either of its ends (`phaseChangeBlend` in `stores/timeline/interpolateTimeline.ts`), so a level-off or the start of a climb is not a corner.

**Late samples after a stop.** A stopped vNAS aircraft whose next sample comes late, whose hold begins or ends, or that VATSIM drew meanwhile eases in heading and height straight to the later sample (`HoldGap.toLater`, `openLaterGap` in `utils/aircraft/reportEase.ts`). The ease waits while the bracket is held, turns at most 12 degrees a second, climbs or descends at most 4,000 ft/min and a new one takes at least 1 s. Carried onto the next sample, it closes no sooner than that sample.

A height more than 100 ft off is drawn there at once, and a sample more than 150 m away gets no ease. After a VATSIM report or with another gap still open, either case closes as under "Gaps between two reports" below.

The height above ground eases from its own last drawn value (`lastDrawnHeightM` in the delay state), and goes with the gap when a drop hold, a report or a plain bracket takes it over.

**Taxiing vNAS aircraft whose samples end.** A taxiing aircraft that goes quiet may have stopped without sending a still sample. Past its last sample it moves on for `SAMPLES_END_GRACE_MS` (1 s), slows over `SAMPLES_END_RAMP_MS` (3 s) and stands (`motionPastSample` in `stores/timeline/motionPastSamples.ts`; `utils/aircraft/samplesEnd.ts`). It reports the falling speed, then groundspeed 0, no track and vertical rate 0, with its heading unchanged.

It applies to a vNAS sample at resting height (the height test above), carried under `SAMPLES_END_MAX_SPEED_KTS` (30 kt) and not on a takeoff roll. The carried speed is the slower of the stored groundspeed and the last step. The stored one is used alone when a step is missing, or when the last step is over `SAMPLES_END_MAX_STEP_DROP_KTS` (10 kt) slower than the one before, read as a late repeat. Under `STOPPED_SPEED_KTS` the aircraft is held at its last sample.

The takeoff roll test compares the stored speed with that of the newest vNAS sample 3 to 6 s earlier, taken as 0 when vNAS was silent then or that sample was the first after `SPEED_GAP_MS` or more. A roll has gained `SAMPLES_END_MAX_GAIN_KTS` (4 kt) or more and its last step is faster than its stored speed. A roll, a faster or airborne aircraft, and one with no vNAS sample 3 s earlier are extrapolated at the stored speed for up to 30 s (`tests/motion/samplesEnd.test.ts`).

**ADS-B speed and direction.** `services/adsbFeed.ts` gives a record without a speed the one from the last position sent. That takes `ADSB_SPEED_MIN_INTERVAL_MS` (1 s) to `ADSB_SPEED_MAX_INTERVAL_MS` (10 s) between them: over that it is marked `groundspeedIsSeed`, and under it the last speed and its mark stay. With no position sent before, it is 0 and a seed.

An aircraft on the ground is pushed back when its step from a reference position points over 90 degrees from its nose. The reference stays until the aircraft is `ADSB_PUSHBACK_MIN_STEP_M` (3 m) away, and the last verdict holds until then. Over `ADSB_PUSHBACK_MAX_KTS` (10 kt), or with a reference older than `ADSB_PUSHBACK_REFERENCE_MAX_AGE_MS` (10 s), it goes forwards.

**Silent ADS-B aircraft.** ADS-B sends a standing aircraft's positions too, so silence is mostly lost reception, and only the last report makes one stopped (`isStoppedAdsb` in `stores/timeline/adsbStillness.ts`): on the ground, under `ADSB_MOVING_KTS` (1 kt), with a speed that is no seed.
It is held at that report as a parked vNAS aircraft is and stays for `ADSB_STOPPED_TIMEOUT_MS` (5 min) of silence; any other goes at 30 s (`outlastsAdsbSilence`). Silence counts from the last position's time on the source's clock, or from its receipt while that clock is unknown.

Past its last report a taxiing ADS-B aircraft, under `SAMPLES_END_MAX_SPEED_KTS` (30 kt), moves on for 3 s, slows over 5 s and stands (`adsbSlowDown`). It counts as on the ground when that report says so, or one up to 10 s older did and its type does not hover, and it is not slowed on a takeoff roll. At 30 kt or more on the ground it slows, after 1 s, by 3 kt a second, only when its speed has fallen since the report 2 to 6 s before. Everything else carries on as reported.

**An ADS-B aircraft heard again.** A live frame judges the new report near or far (`isRedrawnLive` in `stores/timeline/frameBracket.ts`) when the last one drew the aircraft from one sample alone or parked, or came too long before to be followed (`followsLiveFrame`). `isFarReturn` takes the way there, less what the new speed covers of the part ahead in the move's time (the time left, at most 3 s for a held bracket). Far is over the larger of `ADSB_REDRAW_MIN_M` (50 m) and that covered distance.

Far too: for one that was moving, a report over `ADSB_REDRAW_BEHIND_M` (10 m) behind it; in a held bracket, a height change faster than `REPORT_EASE_MAX_CLIMB_MPS`. A near aircraft moves there, with a heading ease where a held bracket would turn it too fast (`turnsTooFast`).

A far one is redrawn: on the straight line between the two samples, with the later one's heading at once, and `hooks/interpolation/playbackMode.ts` forgets its rates, bank and height ease (`restartWhenRedrawn`).

**ADS-B and another source under one callsign** are never drawn together (`samplesOfOneAircraft` in `stores/timeline/drawnSamples.ts`). Live draws (`isOthersTurnLive` in `stores/timeline/sourceTurn.ts`) the other source while it has a sample received in the last 30 s, and again once ADS-B's silence has ended while the other keeps the timeline; else ADS-B. Recordings read that ([aircraft-replay.md](aircraft-replay.md)).

A change between them is a seek (`clockTakenOver`, `restartWhenRedrawn`), which drops the heading and flight phase too, and each keeps its own type, squawk and flight plan (`sourceMetadata.ts`). The delay still ramps: ADS-B's 5 s holds at once, but giving way, it rises from there at `DYNAMIC_DELAY_MAX_INCREASE_RATE`, display time at half speed.

The draw range reads the drawn source's newest sample, a stale VATSIM report is judged without the ADS-B samples, and `survivesPrune` (`stores/timeline/timelineSurvival.ts`) judges ADS-B and the rest each by its own silence.

**Display time across source changes and drops.** Display time is anchored to the oldest on-time sample of the stored drawn list (`oldestOnTimeSample`; observed time plus the time since its receipt, less the delay); `displayAnchorOffsetMs` is display time less the frame's time. `adsb` hangs on its source's clock instead ("The ADS-B clock" above).

A mixed list leaves out every other source's late report (`withoutLateReports`: one received after a vNAS sample observed later than it), so a late report never moves a vNAS aircraft's display time back (a VATSIM one like that is not even stored: "Pruning" in [aircraft-replay.md](aircraft-replay.md)).

In live playback a backward change of the offset (a vNAS drop, the silence switch to VATSIM, a prune) is carried: display time runs at `DISPLAY_TIME_MIN_RATE` (half speed) or faster until the new lag is reached (`carriedAnchorOffset`), and a forward change is instant.

Buffer replay draws with the live delay state untouched (frozen delay, carried offset, hold, last drawn position and height above ground). An instant replay goes by its lag track instead ([aircraft-replay.md](aircraft-replay.md)), each frame from the bracket (`bracketPriorFrame`). The first live frame after it is a seek for every aircraft (`resumesLive`): each is drawn at its live position and heading, or a drop hold's point, at once.

The LIVE button (`goLive`) clears drawn positions and reconciliation, as a replay seek or step does; pressed in live it changes nothing. Of the delay state, exports carry only delay, target, interval history and bump.

**vNAS drop hold.** When the vNAS feed is dropped for an aircraft whose VATSIM pilot record is older (by observed time) than where it is drawn, the aircraft is held there instead of moving back to the record (`DropHold` in `DynamicDelayState`, from `dropHoldPoint`; `TimelineInterpolationResult.heldAtDrop`): the point is drawn first, display time freezes at the last drawn time while nothing newer is drawn, and the hold ends when a VATSIM report newer than the point is reached or 30 s (`VNAS_PREFERENCE_THRESHOLD_MS`) after the drop. A hold is never stored in the timeline and does not bump the delay.

A drop makes none when the last frame drew from ADS-B, and a drop of ADS-B leaves an earlier hold to an aircraft that was not.

**Host clock against VATSIM's.** A drop hold compares a time on the host's clock with VATSIM's ("Sample clocks" above), and the skew between them stands. A host clock ahead only lengthens a hold, which still ends within 30 s of the drop. Behind by more than the pilot record's age, no hold forms, and the aircraft steps back by at most the travel of that skew.

**Easing to a new report.** On a live frame, when the report an aircraft is extrapolated from changes, it starts where it was drawn and closes the gap at a constant rate on top of its motion (`utils/aircraft/reportEase.ts`; `drawFromReport` in `stores/timeline/reportDrawing.ts`): a vNAS aircraft moving onto its next VATSIM report does not jump.

A frame that comes more than `DROP_CONTACT_SEEK_MS` (2 s) before or after the last one, or the first back from buffer replay, is a seek: no gap opens, an open one closes at once, and the aircraft is drawn without it.

The horizontal gap closes at `REPORT_EASE_SPEED_SHARE` (a quarter) of the report's speed, taken as at least `REPORT_EASE_MIN_SPEED_MPS` (10 m/s), over 3 to 15 s (`REPORT_EASE_MIN_MS`, `REPORT_EASE_MAX_MS`). Height and heading close over that time or longer.

Height closes at no more than 4,000 ft/min (`REPORT_EASE_MAX_CLIMB_MPS`). Heading turns at no more than 630 (`REPORT_EASE_TURN_DEG_KT_PER_S`) divided by the report's knots, in degrees a second, never under 3 or over 12 (`turnLimitDegPerS`).

A gap over `REPORT_REDRAW_GAP_MS` (15 s of flight), with more than `REPORT_REDRAW_BEHIND_MS` (7.5 s of flight) of it behind the aircraft, or over 3,000 ft of height (`REPORT_REDRAW_HEIGHT_M`) is not closed: the aircraft is redrawn at the report.

**Gaps between two reports.** Where display time is between two samples after extrapolation, as when a new report is ahead of it, the position reconciles as in any bracket, and heading and height close on the bracket's own: heading over `REPORT_EASE_MIN_MS`, height by the later sample, each longer by its limit. A bracket held until its last cadence closes them on the later sample instead, as after a late one (above).

What is still open carries on into later brackets with the time it has left. A height gap over 3,000 ft draws the bracket's height at once while the heading eases (`openedBracketGap`, `withHeightRedrawn`).

**Gaps while parked or held.** An aircraft that parks (the parked-silence hold, above) goes on closing its heading and height onto the stopped sample's, reporting groundspeed 0, no track and vertical rate 0 (`parkedReconciliation`).

An aircraft that parks straight after a report opens a gap in heading and height onto the stopped sample. Over 3,000 ft it is redrawn at the sample's height, except during a drop hold's release. One that parks on its way to another sample, as VATSIM draws it between two reports, eases to the stopped one as to a late sample, with the same limits.

A drop hold's point takes the height above ground last drawn, if any. A drop hold that starts on a point the aircraft has not reached closes the height onto that point by the point's time, or longer at no more than 4,000 ft/min, whatever drew the aircraft before, and drops an open heading gap (`holdEaseFrom`, `heldHeightGap`).

When the earlier sample of a bracket is replaced under a gap with a height part, as when a hold expires before its next report, the height opens anew from where the aircraft was drawn (`withBracketGap`).

An expired drop hold's release is the same ease, over `DROP_HOLD_RELEASE_MS` (15 s). Neither it nor a gap opened while it is still closing has a redraw limit. A bracket never carries on an extrapolation's reconciliation: it starts a new one from where the aircraft was drawn. `tests/motion/reportEase.test.ts` covers this and the single report below.

**One report left.** An aircraft first seen with a single moving report is not drawn until it has a second, but one drawn in the frame before stays drawn when a vNAS drop leaves it one (`isLeftOut` in `stores/timeline/loneReport.ts`). At 30 kt (`SAMPLES_END_MAX_SPEED_KTS`) and over, the airborne included, it flies up to and on from that report.

Under 30 kt, a live VATSIM, RealTraffic or ADS-B aircraft with one report, or with display time not yet at its report, eases to the report and stands there (`waitsAtReport`); once there it reports groundspeed 0, no track and vertical rate 0 until the next report.

## Contracts

### Stores

The [index](../architecture.md) lists every store with its area.

```
vatsimStore
├─ allPilots, pilots: PilotData[] (every pilot; those near the reference position)
├─ referencePosition: {lat, lon} (for distance filtering; set by useReferencePosition: the tower, or the aircraft followed in orbit without an airport)
└─ Used by:
     ├─ useAircraftInterpolation (reference position)
     └─ AircraftPanel (pilot information)
```

```
vnasStore
├─ status: the host's `VnasStatus`; `state` and `sessionSerial` (which joined session it describes, null with none) come from `vnas-state-changed`, or from the status read of a page that missed it
├─ hostSessionKnown: whether a state event or a status read has told this page the host's session
├─ followPending: a joined session's follow has not started, so only the follow subscribes
├─ environmentReadFor: the serial of the last session whose own status read gave the store its environment
├─ lastUpdateTime: timestamp
├─ VATSIM feed: decided by the environment read for the joined session (`environmentReadFor`), whichever status read brings it. Outside Live it is stopped or its start held back; in Live it is started again when a session was why it was off
│  Until that read has come it stays as it was; a disconnect starts it. App start-up and the settings' data source switch start it through `startVatsimFeed()` in `useVnasEvents.ts`
│  An answer that arrives after the feed has stopped is dropped, neither shown nor recorded (`fetchData` in `vatsimStore.ts`)
├─ RealTraffic: held in every session, Live included: no request is made and no answer taken (`heldBySession` in `services/realTrafficConditions.ts`)
│  `useVnasEvents.ts` stops its polling on joining and starts it again on leaving, when it is the source and signed in
├─ A failed first airport subscribe after a sign-in shows "Could not get updates for <ICAO>: ..." and keeps the session
├─ A link `vnas_handle_oauth_callback` answers false (another sign-in's `state`, none pending or live, overtaken with no session live by then) or non-link text (`stores/vnasCallbackLink.ts`) shows an error; a pending sign-in stays pending (the page reads `disconnected` all through one, which announces no state)
├─ subscribeToFacility(icao): the only subscribe (additive, no replace variant). Concurrent callers for one facility share one in-flight promise (`inFlightSubscribes`), so airport load, session restore and the auto-subscribe effect send one hub subscribe
├─ handleSessionEnded(): clears the in-flight map, the per-aircraft maps, the facility lists and the session's vNAS timeline observations
└─ Used by:
     ├─ VnasService (session management)
     ├─ useVnasEvents (Tauri event listeners; each state goes through followSessionState, which calls handleSessionEnded at every state that ends the session in progress: disconnected, waitingForSession and subscribing; it also mirrors the host's `vnas-subscriptions-changed` list)
     └─ TopBar (connection status)
```

```
vNAS backend (src-tauri/src/vnas/, `vnas` feature)
├─ Subscribe claims: `StatusCell::claim_subscribe` grants a facility only for the held session the caller names by serial, with a token per claim; `finish_subscribe`, `fail_subscribe` and `release_claim` act only while that claim still owns the facility, so a subscribe from an ended session cannot clear a newer one's claim
│  `vnas_subscribe_facility` takes the `sessionSerial` the page held when it asked; a stale or missing one returns without error and without a hub call, and the joined session's follow subscribes
├─ One event forwarder per `vnas_connect`, started before the connect so no event is missed; a reconnect aborts and awaits the previous forwarder before the new receiver subscribes, so no event is emitted twice. After a successful connect the forwarder writes the status, as do subscribes and unsubscribes.
│  Each connect fences older writers: `begin_connect` checks the active-session guard, writes `Connecting` and bumps a connect epoch under the status lock, and that connect's later writes and its forwarder's carry the epoch (`if_epoch`), so a losing concurrent connect or a forwarder outliving a disconnect writes nothing. A connect that starts or fails ends a session still held first.
│  `begin_sign_in` and a disconnect's reset bump the epoch too (`fail_sign_in` writes only under its own); `vnas_disconnect` resets under the service lock, then tears down
│  When the receiver lags, the forwarder applies the events it still holds, then re-syncs once from the crate's `state()` and `joined_session()` (`resync_action`): a session the host does not hold is joined as `Subscribing`, the same one never moves backwards (only `Connected` not yet reached is written), and a crate forced-end reason is shown once.
│  With no crate session, `Subscribing` or `Connected` is a torn read and writes nothing, since that session's end is still queued; any other state ends the held session
│  A bare `SessionStateChanged(Subscribing)` (a join announces itself with `SessionJoined`) logs a warning. A failed connect before the install writes `Disconnected` with its error from the connect's own result
├─ The joined session's airports are cached in the host, so remote browsers may subscribe only to them: every session change clears the list, airports are stored only while their token is the host's joined session, and a remote subscribe is checked against the list and claimed under one lock (`claim_remote_subscribe`). An empty lookup answer keeps the list; a change reaches browsers with the subscriptions (`session_facilities`, `docs/remote-sockets.md`)
├─ Status, session, serial and claims share one lock (`StatusCell`); a `Disconnected`, `WaitingForSession` or `Subscribing` state (the hub drops a connection's subscriptions when its session changes) drops every subscription, in-flight claim and the stored session token and kind that `subscribe_towercab` names.
│  `announce` writes the remote caches and emits the events while the writer still holds that lock, so events leave in write order
│  The join step (`VnasEvent::SessionJoined`) stores the token and kind with `Subscribing`, and a subscribe names the token its claim read, with no lookup. A CRC join subscribes at once and its airports are filled in later from the Data API (`remember_session`, `sessionFacilities` in `vnasStore`); a room join awaits them, since its airports need no lookup
├─ `VnasStatus.lastSessionEnd` (`{ reason, forcible }`) records a server-ended session: a non-forcible end (a YAAT room closing) clears when the next session is joined, a forcible one (a kick) at the next connect, and a kick's reason is also shown as the status error. A subscribe that fails with a stale session or with no connection (a kick tore it down) is ignored, so it never overwrites that reason (`settle_subscribe_failure`)
├─ On a session change the host emits `vnas-state-changed` (`{ state, sessionSerial }`) first, then the cleared `vnas-subscriptions-changed` list (`session_change_events`), so the frontend has dropped the old session's airports and holds its subscribes (`canSubscribe`, until the joined session is followed) before the cleared list re-runs the subscribe effects.
│  A `vnas_get_status` snapshot does not write `state` or `sessionSerial`, and writes session fields only when its serial is the store's (`available` always; `environment` too, but a read of another session never replaces the held session's own)
│  The exception (`adoptHostSession`): a `disconnected` page that has not heard of the host's session (a webview reload), or a state no event announces, adopts both, and the caller resubscribes the airport in view
└─ Session end (server `HandleSessionEnded` or user disconnect) reaches the frontend as the disconnected state, or as waitingForSession when the connection stays (a YAAT room ending), or as subscribing when a room switch joins the next session at once; on a server end the crate has already torn the session down (see the crate's docs/ARCHITECTURE.md "Session teardown")
```

```
aircraftTimelineStore
├─ applySourceDrops(drops): takes drops already found, here, from the main window or from the host; sends them on to insets and remote browsers, then applies or holds them.
├─ removeAircraft(callsign), dropSourceObservations(source, callsigns?): held during a buffer replay, ignored with an imported file open (aircraft-replay.md).
│  An aircraft the latest VATSIM pilot list still reports (VATSIM polling, list younger than AIRCRAFT_TIMEOUT in constants/aircraft-timeline.ts) keeps its timeline, seeded with a VATSIM observation from that list (`pilotToTimelineEntry` in vatsimStore); otherwise a timeline left empty is removed like removeAircraft, and one holding other sources keeps them.
│  A drop of ADS-B takes the VATSIM seed only when no other source has samples left.
│  What it strips is kept for saved files and buffer replays ("What a saved file or a buffer replay holds of a dropped aircraft" in aircraft-replay.md)
└─ Used by:
     ├─ vnasStore (handleSessionEnded drops 'vnas' for all timelines; removeAircraft on a hub disconnect drops it for one)
     └─ AircraftTimelineModal (debug visualization)
```

### When VATSIM fails

```
VATSIM API Failure
    ├─ Retries with a growing wait (VATSIM_BACKOFF_MS in vatsimStore.ts: 1 s, 5 s, 15 s, 30 s, then every 60 s)
    └─ Shows connection status in TopBar
```

## File map

- `stores/aircraftTimelineStore.ts`: observation store: each aircraft's samples, actions and broadcasts
- `stores/aircraftRemovalListeners.ts`: subscribers told when the timeline drops aircraft; imports nothing
- `stores/observationSearch.ts`: searches of sample lists; imports no store
- `stores/timeline/`: parts of the observation store, each described in the first Tasks row; `sourceClock.ts`, `adsbReturn.ts`, `sourceTurn.ts`, `sourceMetadata.ts`, `savedTracks.ts` and `loneReport.ts` import no store
- `stores/realTrafficStore.ts`, `services/RealTrafficService.ts`, `services/realTraffic*.ts`, `src-tauri/src/realtraffic.rs`: RealTraffic, mapped in [realtraffic.md](realtraffic.md)
- `stores/vatsimStore.ts`
- `stores/vnasStore.ts`: vNAS connection state
- `hooks/useReferencePosition.ts`: the point VATSIM traffic is loaded around
- `src-tauri/src/adsb.rs`: the host command that fetches adsb.fi, with its request limiter
- `services/adsbFeed.ts`: turns an adsb.fi answer into observations, each position once
- `types/adsb.ts`: ADS-B records, adapter memory and context
- `constants/adsb.ts`: the ADS-B adapter's limits
- `types/aircraft-timeline.ts`: debug timeline snapshots
- `types/vatsim.ts`: Pilot, AircraftState, InterpolatedAircraftState
- `types/vnas.ts`: vNAS session types
- `constants/api.ts`: endpoints, poll intervals
- `constants/units.ts`: unit conversions, KNOTS_TO_MS

## Tests

- `tests/motion/`: what a frame draws from recorded and made-up traffic; `.claude/rules/motion-tests.md` has its rules.
- `tests/vnas*.test.ts`: the vNAS session, sign-in, subscriptions and groundspeed.

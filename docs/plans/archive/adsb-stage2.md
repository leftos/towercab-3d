# ADS-B stage 2: how the source is drawn

Design of TC3D-897 (ADS-B stage 2: draw the source with a fixed delay and hold silent aircraft), part of [adsb-fi.md](../adsb-fi.md).

Read against X:/dev/towercab-3d, main, 24ba5c07ef. ST = src/renderer/stores/timeline. SR = src/renderer. Nothing was run in the app: what the current code does is read from the source, and the distances are arithmetic.

**What the evidence is.** The recordings folder holds three films and their sheets, no raw answers. Feed figures below are the tables of docs/plans/adsb-fi.md, which I could not recompute. Figures are marked *published*, *measured* (that page) or *estimate* (mine).

## Answer first

1. **One clock for the source.** Display time = now + the source's shared clock offset - 5,000 ms. The offset is the largest (answer's own time - time received) of the last 60 s. A stall does not stop it.
2. **A silent taxiing aircraft** goes on for 3 s, slows over 5 s and stands (vNAS: 1 s and 3 s). It counts as moving, so it goes at 30 s.
3. **Rolls, flare, approach, hover** carry on at the last reported speed until 30 s. Only a rollout on the ground slows, by 3 kt a second.
4. **A return** is moved to when it is near, and redrawn when closing the gap would need an absurd speed.
5. **The altitude clamp goes entirely.** The terrain clamp in groundBlend.ts already keeps aircraft out of the ground.
6. **ADS-B samples are never mixed with another source's** under one callsign: the same name is usually another aircraft.

Four things in stage 1's adapter need a small change with this (listed under "Adapter changes"). Five questions are at the end.

## The physics that decides most of this

- **A stopped aircraft does not go silent, it goes slow.** ADS-B sends surface positions at 2 Hz while moving and 0.2 Hz while still (*published*: J. Sun, The 1090 Megahertz Riddle, table of transmission rates, https://mode-s.org/1090mhz/content/ads-b/1-basics.html).
  The spike agrees: a new position every 4.8 to 5.1 s standing and 2.0 to 2.1 s moving (*measured*, median).
- **So silence after a moving report is mostly lost reception, not a stop.** This is the opposite of vNAS, which sends nothing for a still aircraft. A braking aircraft normally tells us it stopped.
- **1 kt is a real boundary in the message.** Speed codes 1 to 8 cover "stopped" to under 1 kt, and code 0 is "speed not available" (*published*, same book, surface position). So "under 1 kt" is clean, and a missing speed is a real case.
- **The ground flag is late and early.** Arrivals turn to ground at 40 to 99 kt, departures lose it from 46 kt, and one Boeing 757 at KDEN flickered at 14 to 16 kt (*measured*).

## Rule 1: the display time

**Rule.** For a live frame whose drawn list is ADS-B: displayTime = now + offset(now) - 5,000 ms, with one offset for the whole source.

| Part | Ruling | Why |
|---|---|---|
| What is measured | answeredAt - receivedAt per answer. answeredAt is the feed's own "now", a new optional field on the observation | Position age (seen_pos) then plays no part, so an old first position moves nobody |
| Which value | The largest of the answers received in the last 60 s | The fastest answer is nearest the truth: snapshots arrive 0.15 s old at best, 0.7 s median, 1.2 s for 95% (*measured*). Lateness only ever makes the value smaller |
| Moving to a new value | 20 ms per second (*estimate*: 2%, under 3 kt at 140 kt) | The spike saw 13% speed pulses from a changing delay |
| Snap instead | In the first 5 s after the source's first answer, or when the new value is over 2 s larger | At the start aircraft are mostly still held at their first report. No answer can come early, so a big rise means a clock was set |
| Clock set forward | Two answers in a row, each over 2 s below the value and within 300 ms of each other: restart from them, by a snap | A frozen feed falls further behind with each answer, so it never gives two equal values. 300 ms is CLOCK_STEP_OFFSET_TOLERANCE_MS |
| No answers | Keep the last value. It never expires | See "Stall" |
| Field absent (a remote browser before stage 3 relays it) | Use observedAt, taking the largest of the samples received together | Coarser by the youngest position's age, still one clock |

**Clock error.** An error of this PC's clock cancels out: it is in both now and receivedAt. The spike's PC was 0.70 s ahead. Now - 5 s alone would have left 4.3 s of data, and a PC 10 s fast would extrapolate everything, always. Over 60 s the adapter refuses the answer (ADSB_MAX_CLOCK_GAP_S), so nothing is drawn at all: stage 3 must say so on screen.

**Result.** Aircraft stand about 5.15 s behind the truth. The spike's 5 s column then holds: no next position in time for 0 to 12% of low flight and 4 to 42% of taxi time.

**Polling.** Every 2 s against a 2 s snapshot can land anywhere in the snapshot's life. Polling 0.2 s after the next one is due, as the plan says, keeps the offset steady. Otherwise the window absorbs it, for all aircraft alike.

**Nothing else may move an ADS-B display time:** no target from intervals, no snap, no bump, and no half-speed carry (carriedAnchorOffset), which works per aircraft and would part old aircraft from new ones.

**Stall of 10 to 60 s and back.** The clock runs on, and each aircraft is drawn as if it alone were silent (rules 2 and 3).

- Freezing the clock instead would hang arrivals in the air, then need a catch-up.
- Moving aircraft go at 30 s, stopped ones stay to 5 min. adsb.rs pauses at least 60 s after a 403 or 429, so such a pause always empties the moving traffic.
- On return the offset is what it was, so nobody's clock jumps. New positions are about 4 s ahead of display time, and rule 4 closes the gaps.

**Where.** New ST/sourceClock.ts (state, noteAnswer, offsetAt as a pure read of now). Noted in storeUpdates and addObservation, emptied in clear. Read in frameTiming (ST/frameClock.ts:163), which already returns a stand-in anchor for replays; frameDisplayTime (185) skips the carry for it.
Fixed delay in calculateTargetDelay (ST/displayDelay.ts:68) and applyDelayTransition (185): current = target = 5,000, bump 0. Use a set FIXED_DELAY_SOURCES beside SOURCE_DISPLAY_DELAYS.

**Buffer replay** needs nothing: it draws from the lag live wrote down. Updates held during it reach the clock on release, in order of receipt.

## Rule 2: a silent taxiing aircraft

**Rule.** Past the last sample it carries its reported speed for **3 s**, slows evenly over **5 s**, and stands, heading unchanged. Distance = speed x 5.5 s.

| Last speed | Carried on | Braking | vNAS figures (1 s + 3 s) |
|---|---|---|---|
| 5 kt | 14 m | 0.5 m/s2 | 6 m |
| 10 kt | 28 m | 1.0 m/s2 | 13 m |
| 15 kt | 42 m | 1.5 m/s2 | 19 m, 2.6 m/s2 |
| 20 kt | 57 m | 2.1 m/s2 | 26 m, 3.4 m/s2 |
| 29 kt | 82 m | 3.0 m/s2 | 37 m, 5.0 m/s2 |

**Why not the vNAS times.** Display time passes the last sample only once a gap is over about 4 s, and the 95% gap of a moving aircraft is 3.0 s at KSFO but 12.4 s at KLAX (*measured*). At 15 kt after a 12.4 s gap the vNAS figures leave the aircraft 46 m behind and it then rushes at 38 kt to catch up. 3 s + 5 s leaves 23 m and 26 kt. Longer would run it off a taxiway bend, since it goes straight. The times are *estimates*.

**When it applies.** All of:
- the source is adsb and the reported speed is under 30 kt (SAMPLES_END_MAX_SPEED_KTS);
- the last sample is flagged ground, or its type does not hover and any ADS-B sample at most 10 s older was (the KDEN 757);
- it is not on a takeoff roll: it has not gained 4 kt or more, at 1.33 kt/s or more, on the newest ADS-B sample 2 to 6 s older. That is the vNAS rate (4 kt in 3 s). With no such sample it is taken as taxiing.

Use the reported speed, not measured steps: it was 0.5 kt off the steps in the median (*measured*), while steps 2 to 5 s apart are old. Under 2 kt it stands at its report, as travelPastSamplesEnd already does.

**What it counts as: moving.** "Stopped" is read from the last report, never from what we drew. So it goes at 30 s although it has been standing on screen since about 13 s. We do not know it stopped there, and a guessed place must not be kept for 5 minutes, perhaps in the middle of a taxiway.

**Pushback.** The adapter sends the nose heading as the direction on the ground, so a silent pushback at 3 kt would creep 8 m forward, into the stand. See "Adapter changes".

**Where.** taxiSpeedAtSamplesEnd and motionPastSample (ST/motionPastSamples.ts:83, 137): a branch by source, with the ADS-B tests in a new ST/adsbStillness.ts. travelPastSamplesEnd (SR/utils/aircraft/samplesEnd.ts:49) takes grace and ramp as required arguments. silenceAround also calls taxiSpeedAtSamplesEnd: it must keep the vNAS path only.

## Rule 3: silent on a roll, in the flare, on approach, in a hover

All go at 30 s. Until then:

| Phase at the last report | Drawn | Limit, and what a controller sees |
|---|---|---|
| Ground, 30 kt or more, the same speed as the report 2 to 6 s before, or rising | Constant speed, along the ground | Slower than the real one and never lifts off. When heard again it is redrawn in the air |
| Ground, 30 kt or more, fallen since the report 2 to 6 s before | 1 s on, then 3 kt a second slower until it stands | 1.5 m/s2, about autobrake 2 on a Boeing 737 (*estimate* from memory, not looked up). From 80 kt: 584 m by 30 s |
| Ground, 30 kt or more, no report 2 to 6 s before with a measured speed | Constant speed | Cannot tell a takeoff from a landing. Late rather than wrong |
| Airborne flag, any speed (approach, flare, climb) | Constant speed, track and vertical rate; the terrain stops the descent | A rollout still flagged airborne (above 40 to 99 kt) does not slow. From 110 kt it covers 1,415 m in 25 s and may pass the runway end |
| Hover or air taxi | The same: still if it was still | Gone at 30 s: a hover is never "stopped", since its flag says airborne |

**What the samples cannot tell apart:** a flare from a rollout with a late flag. alt_geom is within about 25 ft of the runway (*measured*), which is a whole flare. The runway's height and outline would separate them, but the timeline has neither. Do not guess from a falling speed: an aircraft slowing on approach would be braked in the air, which a controller notices first.

**No aircraft may hang in the air.** Extrapolation ends at 30 s (MAX_EXTRAPOLATION_TIME), and pruning runs only every 10 s (PRUNE_INTERVAL), so today an aircraft can go up to 40 s after its last data and freeze for its last 5 s. Stage 3's poll must call pruneStaleAircraft after every attempt, answered or not. Removal then comes at 30 to 32 s, 27 s past the sample.

**Count silence from the position's time,** not from its receipt: silence = now + offset - observedAt of the newest ADS-B sample. The adapter takes positions up to 60 s old, so a jet first heard with a 50 s old position would otherwise be flown on, freeze, and stay 30 to 40 s.

**Where.** motionPastSample for the drawing, survivesPrune (ST/sampleAdmission.ts:263) for the end.

## Rule 4: stopped aircraft, and how a silence ends

**The one test.** isStoppedAdsb(sample) = source adsb, onGround true, groundspeed under 1 kt, and no groundspeedIsSeed. It reads that sample alone. It is used in:
- survivesPrune: kept while silence is at most 300 s;
- the parked branch of interpolateTimeline (425-443), beside isStoppedVnasSample;
- keepDroppedRun and keepRemoved (ST/recordedTimelines.ts:60, 86), so a replay stands it too.

Do not put it in isNewestStopped (ST/vnasStillness.ts:113): that also drives the vNAS delay rules, and survivesPrune's rule for listed aircraft.

**A return.** Judged on the first bracket after a silence, when the last frame drew the aircraft from one sample alone or parked, or on a frame too long after the last one to follow it. A move already under way goes on through a short frame gap, and a redrawn aircraft is not judged again.

Let left = the time until display time reaches the new sample, about 4 s. The move takes left, or for a held bracket (below) the shorter of left and 3 s. Covered = what the new report's speed covers in that time, counting only the part of the gap that lies ahead along its track.

- **Far:** redrawn, when the distance from the drawn place, less covered, is over the larger of 50 m and covered.
- **Far, behind:** for one that was moving, a report more than 10 m behind the drawn place along the track. One that stood has the 50 m in every direction.
- **Far, height:** in a held bracket, a climb or descent faster than 4,000 ft/min over the move (200 ft in 3 s). Other brackets ease the height as before.
- **Near:** otherwise it moves there.
- Redrawn means put on the straight line between the two samples at display time, which gives its place and height only: it takes the new report's heading at once, and no rate, bank or height ease carries over.

| A stopped aircraft comes back | Drawn |
|---|---|
| Same spot (within 2 m) | Nothing to see |
| 5 m away | Stands until 3 s before the new sample, then moves there at 3.2 kt |
| 200 m away | Stands until the new sample arrives, then is on the new spot at once |
| Airborne, far off | The same, in the air |
| Airborne, near (a helicopter lifting) | Moves over the 3 s, height with it |

**A trap here.** After a 120 s silence display time is already 97% through the bracket, so the heading would jump 97% of the way in one frame. Position is safe, heading is not: startedLaterGap opens no ease unless the bracket "ramps" (ST/bracketGaps.ts:165-174).
So holdsUntilLastCadence has an ADS-B arm: the earlier sample is stopped, both are adsb, and they are over 5 s apart. Its length, from heldBracketMs, is 3 s for ADS-B and 1 s for vNAS. Where such a bracket would turn an ADS-B aircraft faster than the turn limit, the heading alone gets an ease.

**Flag and speed faults.**
- *Flag flickers while taxiing:* the 10 s look-back in rule 2 covers the slow-down. While reports come, the ground blend covers the height (within 25 ft).
- *Flag reads airborne at a standstill, then silence:* not stopped, so it goes at 30 s. That follows the settled test, and errs towards going.
- *Speed missing:* today the adapter writes 0, so an aircraft lost at 15 kt would stand for 5 minutes. See "Adapter changes".

**VATSIM or vNAS reports the same callsign:** rule 6.

**A ghost, by the owner's ruling.** An aircraft lined up and silent stands on the runway for up to 5 minutes. If it is heard again in the air, the same address gives the same name, so it is redrawn there and leaves no copy. Only one that is never heard again stays.

## Rule 5: the altitude clamp

**Rule.** In extrapolatePosition (ST/motionMath.ts:109-117): on the ground (onGround true) keep the sample's altitude, else altitude + rate x time. **No floor.**

- **0 m above the ellipsoid is no ground.** KSFO's runway is near -28 m and KBOS's near -22 m (*estimate* from the geoid), so the clamp lifts an aircraft there by that much. At KDEN, near +1,640 m, it never did anything.
- **No other constant works.** Dead Sea fields lie near -380 m above sea level (*estimate*).
- **The floor exists where terrain is known.** heightlessBlendWeight (SR/hooks/interpolation/groundBlend.ts:97) draws an aircraft on the terrain whenever that is higher than the reported height.
- **Without a terrain sample** an aircraft can be drawn under the ground for a moment. That is so today at every field above the ellipsoid.

**Who reaches it.** Only samples with a vertical rate: RealTraffic, adsb, and their replays and remote copies. VATSIM and vNAS send null (vatsimStore.ts:56, vnasStore.ts:1038) and stay exactly as they are.
**RealTraffic changes on purpose:** no jump up at low fields, and no drift from a left-over climb rate on the ground. It needs a changelog line.

## Rule 6: adsb and another source under one callsign

**It is seldom the same aircraft.** UAL123 on adsb.fi is a real flight; on VATSIM it is a pilot at home, perhaps on another continent. A bracket between the two would streak across the map. Only RealTraffic shows the same real aircraft.

**Rule.** A drawn list never holds adsb and another source. With both stored: the other source alone while it has a sample received in the last 30 s, else adsb alone, unless adsb's silence has ended first. The change is a redraw, never a glide.

- The fixed delay breaks nothing then: each list has its own clock. The change is a seek for position, heading and flight phase, but not for the delay: from adsb to VATSIM it still rises from 5 s toward VATSIM's at its rate limit of 500 ms a second, so display time runs at half speed, as from RealTraffic.
- **A drop of adsb never makes a drop hold** (dropHoldPoint, ST/sourceDropRemoval.ts:86). Else a real aircraft would be held 30 s, then glide for 15 s to its namesake, because a release has no redraw limit. No drop holds an aircraft last drawn from adsb.
- A drop of adsb removes adsb samples alone where another source has some left, seeds from VATSIM only where none remain, and keeps an earlier vNAS drop's hold on an aircraft not drawn from adsb.
- Each source is pruned by its own silence, the draw range reads the drawn source, and a VATSIM report is stale only against samples that are not adsb.
- Outside live the same rule goes by what live had received.
- Switching source in the settings clears all timelines (clearTraffic, trafficSource.ts:60), so there is no takeover there. Stage 3 must add adsb's stop to it.

**Where.** samplesOfOneAircraft and playedSamplesOfOneAircraft (ST/drawnSamples.ts). A list without an adsb sample returns before the new test.

## Adapter changes (SR/services/adsbFeed.ts, constants/adsb.ts)

1. **answeredAt** = nowSeconds x 1000 on each observation. Stage 3 relays it to remote browsers.
2. **A missing gs:** the speed from the remembered position to this one, measured when 1 to 10 s lie between them. Over 10 s it is a seed (groundspeedIsSeed); under 1 s the last speed stays. With none remembered, 0 with groundspeedIsSeed. A wrong "moving" costs 30 s, a wrong "stopped" 5 minutes.
3. **Pushback:** on the ground at 10 kt or less, judged from a reference position kept until the aircraft is 3 m away, at most 10 s old. A step from it that points over 90 degrees away from the heading makes groundTrack the opposite of the heading; the last verdict holds in between.
4. **ADSB_MEMORY_S from 300 to 360 s.** It equals the hold today, so an aircraft back in the last seconds of its hold could get another name and be drawn twice.

## Case table

**Axes.** Phase at the last report; silence; how it ends; field above or below the ellipsoid; whole feed or one aircraft.

**Reading it.** t = seconds since the last position's time. The rows assume an answer that takes 0 ms, so display time is exactly 5 s behind and "past" = t - 5; add 0.15 s live. A new position is received 1 s after its time. "Goes" = the first prune after that silence. Unless a row says otherwise, one silent aircraft and a stalled feed are drawn alike.

### Clock

| # | Test name | Case | Expected |
|---|---|---|---|
| K1 | two aircraft whose first positions are 0.2 s and 40 s old are drawn at one moment | Same answer | Equal displayTime every frame |
| K2 | a pruned oldest sample moves no display time | 6 min of samples | displayTime rises 1:1 across the prune |
| K3 | a PC clock 10 s fast, or 10 s slow, changes nothing drawn | receivedAt + or - 10 s | Same positions as with no error |
| K4 | the delay stays 5,000 through irregular intervals and a gap | Intervals 2, 5, 12 s | displayDelay 5,000, bump 0 |
| K5 | slower answers move the clock by at most 20 ms a second | Latency 0.2 to 1.2 s, for over 60 s | Rate of display time at least 0.98 |
| K6 | one answer 8 s late moves nothing | One late answer | Offset unchanged |
| K7 | a PC clock set forward 10 s is followed after two answers | Step mid-run | Back on the true moment, all aircraft alike |
| K8 | a PC clock set back 10 s is followed after one answer | Step mid-run | The same |
| K9 | a 40 s stall leaves the clock where it was | No answers, then normal | displayTime rises 1:1 throughout |
| K10 | an aircraft that comes into range has the display time of the others | Out of draw range 60 s | Equal displayTime |

### Silence

| # | Test name | Last report | Drawn | Goes |
|---|---|---|---|---|
| S1 | a stopped aircraft stands through its silence | Ground, 0 kt | In place, 0 kt, no track, not extrapolating | After 300 s: kept at 300.000 s, gone 1 ms later |
| S2 | 0.9 kt is stopped and 1.0 kt is not | Ground, 0.9 / 1.0 kt | Both stand at the report | 300 s / 30 s |
| S3 | a silent taxiing aircraft slows to a stand | Ground, steady 15 kt | t 8: 23 m, 15 kt. t 10.5: 38 m, 7.5 kt. From t 13: 42 m, 0 kt | 30 s, though standing |
| S4 | a taxi whose flag flickered off still slows | Airborne flag, 15 kt, ground 2 s before | As S3 | 30 s |
| S5 | a silent takeoff roll under 30 kt is not braked | Ground, 15 to 25 kt in 3 s | 25 kt; 322 m at t 30 | 30 s |
| S6 | a silent takeoff roll keeps its speed | Ground, 80 kt, gaining | 80 kt; 1,029 m at t 30 | 30 s |
| S7 | a silent rollout slows by 3 kt a second | Ground, 80 kt, falling | t 16: 50 kt, 376 m. t 30: 8 kt, 584 m | 30 s |
| S8 | a silent approach flies on down | 140 kt, -700 ft/min, 500 ft up | t 15: 720 m on, 117 ft lower. t 30: 1,801 m, 292 ft lower | 30 s |
| S9 | a silent flare ends on the runway | Airborne flag, 130 kt, -200 ft/min, 20 ft up | On the terrain from past 6 s, 130 kt | 30 s |
| S10 | a silent hover stays put and is not held | Helicopter, airborne flag, 0 kt, 0 ft/min | In place, at its height | 30 s |
| S11 | an aircraft with no speed ever given is not held | Ground, gs missing, first report | At its report | 30 s |
| S12 | a silent pushback goes on backwards | Ground, 3 kt, tail first | 8 m tail first | 30 s |
| S13 | an old first position counts as silence | Moving, position 50 s old on arrival | For at most one prune interval | First prune |
| S14 | a stall takes the moving aircraft and leaves the stopped | Whole feed, 60 s | S1, S3 and S8 side by side | Moving 30 s; stopped still there at 60 s |

### Ends of a silence

| # | Test name | Case | Drawn |
|---|---|---|---|
| R1 | back at the same spot after 120 s | Stopped, returns within 2 m | No frame moves faster than 1.5 kt |
| R2 | back 5 m away after 120 s | Stopped | Stands until 3 s before the sample, then 3.2 kt |
| R3 | back turned by 90 degrees after 120 s | Stopped, same place | No frame turns faster than the later gap's limit (12 degrees a second) |
| R4 | back 200 m away after 120 s | Stopped | Old spot, then in one frame 193 m on, 7 m more in 4 s. No glide |
| R5 | back airborne after 120 s | Stopped, returns 3 km off at 150 kt | Old spot, then redrawn in the air. No glide |
| R6 | a taxi back after 12 s catches up | 15 kt, 93 m on | Drawn at 42 m, closes 50 m in 4 s (24 kt) |
| R7 | a taxi back after 20 s is redrawn | 15 kt, 154 m on | From 42 m to 123 m in one frame, then 15 kt |
| R8 | an approach back after 20 s on its line | 140 kt, straight | No step |
| R9 | a stopped aircraft back at 299 s keeps its timeline and its name | Stopped | As R2; one aircraft, never two |
| R10 | a stopped aircraft back on its takeoff roll is redrawn | 62 kt, 256 m on after 16 s | Redrawn: the move takes 3 s, not the 4 s left |
| R11 | a helicopter back high is redrawn in the air | 300 ft up, 150 m away | Redrawn; 100 ft up and 30 m away moves there, height with it |
| R12 | a moving aircraft is never moved backwards | 15 kt, stopped 5 m on, drawn 42 m on | Redrawn at its place; 9 m behind moves, 11 m is redrawn |
| R13 | back turned by 30 degrees turns with the way there | Stopped | Turns over the 3 s |
| R14 | back 200 m away while no frame was drawn | Frames from 4.9 to 121.9 s missing | Redrawn on the first frame back |
| R15 | a short frame gap in the middle of its move | 0.5 s gap | The move goes on, not judged again |

### Height, sources, recording

| # | Test name | Case | Expected |
|---|---|---|---|
| H1 | an extrapolated descent goes below the ellipsoid | Field at -28.5 m, sample at +1.5 m, -700 ft/min, past 5 s | -16.3 m, not 0 |
| H2 | the same descent at a high field is unchanged | Field at +1,640 m | As before the change |
| H3 | a vertical rate on the ground moves no height | RealTraffic, ground, -600 ft/min, past 10 s | The sample's altitude |
| H4 | a parked aircraft below the ellipsoid is held at its height | Stopped at -28.5 m, 200 s | -28.5 m |
| X1 | vNAS wins over adsb under one callsign, with no streak | vNAS 5,000 km away | At vNAS from its first sample |
| X2 | adsb returns 30 s after the other source's last sample | vNAS ends | Redrawn at adsb |
| X3 | dropping adsb makes no drop hold | VATSIM lists the callsign | At VATSIM in the next frame |
| X4 | VATSIM is drawn throughout while it lists the callsign | adsb reports or goes silent | No jump; VATSIM reports are stored |
| X5 | a stopped adsb aircraft keeps its 5 minutes when another source ends | vNAS ends | In place until 300 s of adsb silence |
| X6 | dropping adsb leaves the drawn source | vNAS has samples, VATSIM lists it | vNAS samples only, no seed |
| P1 | a replay stands a stopped adsb aircraft to its end | Removed after 300 s | In place until then, absent after |
| P2 | adsb is labelled as a source that reports often | isReportedOften | true |

## What could change for the other sources, and the check

| Risk | Guard |
|---|---|
| vNAS slows by ADS-B's 3 s + 5 s | samplesEnd.test.ts unchanged and green; the times are required arguments, so each caller names its own |
| vNAS's held bracket becomes 3 s | parkedVnas.test.ts unchanged |
| A vNAS-only stopped aircraft held 5 minutes | vnasSilence.test.ts, "a held vNAS-only aircraft is still there at 29 s of silence and pruned at 35 s, as before the hold" |
| RealTraffic gets the hold, the slow-down, the fixed delay or the redraw | New: the same samples as S1, S3, K4 and R4 with source realtraffic draw and go as before. **No existing test found for this** |
| VATSIM's delay or drawing changes | delay.test.ts, vatsimTouchdown.test.ts, steadyMotion.test.ts unchanged |
| The filter changes a vNAS and VATSIM list | vnasSilence.test.ts and dropPlayback.test.ts unchanged |
| The clamp | H1 to H3; H1 also run as realtraffic |

The motion harness takes three sources (tests/motion/harness.ts:247), so it needs adsb. Do not run this beside TC3D-714 (splits the same files), as the issue says.

## Decisions on the open points

- **Slow-down times:** 3 s on, then 5 s slowing, as rule 2 gives them, and not vNAS's 1 s and 3 s.
- **A hovering helicopter drawn on the ground** under 5 kt is a fault of every source without a height above ground. It has its own issue and is no part of this stage.
- **A helicopter parked without a ground flag** goes at 30 s.
- **An outage** empties the moving traffic and leaves the parked aircraft. Stage 3 says on screen that adsb.fi does not answer, and separately that this PC's clock is over a minute off.
- **Three parts,** each landing on its own: the clock (rules 1 and 5; built), the silence (rules 2 and 3, the stopped test, adapter changes 2 to 4; built), then the returns and the mixing of sources (rules 4 and 6; built).

## Simplifications

- A silent aircraft goes straight on, never round a bend.
- A silent takeoff never lifts off, and a late-flagged rollout never slows.
- A standing aircraft still drifts by its position scatter, 1.2 to 1.8 m (*measured*; the worst 37 m at KDEN). Neither ruling asks for more. If it shows in the close view, hold a standing aircraft until it is 3 m away.

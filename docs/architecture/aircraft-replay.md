# Replay and kept traffic

What a buffer replay, an instant replay and a saved file show, what happens to live updates and source drops while one is watched, and how long samples are kept. The samples and how a frame is drawn from them are in [aircraft-timeline.md](aircraft-timeline.md). Back to the [index](../architecture.md).

## Tasks

Files are in the order to read them, under `src/renderer/` except `tests/`, `scripts/`, `src-tauri/`, `docs/` and `USER_GUIDE.md`, which are at the repo root.

| Task | Files, in order | Deep doc |
|---|---|---|
| Change what buffer replay, return to live or opening a file does to a drawn aircraft, or a source drop during replay | `stores/replayStore.ts` (`goLive`, `seekTo`, `stepForward`) → `stores/heldUpdates.ts` → `stores/aircraftTimelineStore.ts` (`keptForLater`, `dropSourceObservations`, `applySourceDrops`, `releaseHeldUpdates`, `clearInterpolationState`) → `stores/timeline/heldLapses.ts` → `stores/timeline/bracketGaps.ts` (`bracketPriorFrame`) → `stores/timeline/sourceDropRemoval.ts` (`applyDrops`) → `stores/timeline/displayDelay.ts` (`delayAfterFrame`, `resumesLive`) → `stores/timeline/drawState.ts` (`followsLiveFrame`) → `hooks/interpolation/playbackMode.ts` (`handlePlaybackModeChange`) → `utils/gearStates.ts` → `utils/gearAnimationController.ts` → `hooks/interpolation/hoverState.ts` (`noteOtherTraffic`) → `hooks/usePushbackTugs.ts` (`watchRecording`) → `services/SettingsSharedWorkerService.ts` (`broadcastSourceDrops`) → `workers/shared-data.worker.ts` → `hooks/useSharedWorkerConsumer.ts` → `tests/vnasSessionEnd.test.ts`, `tests/sourceDrops.test.ts` at the repo root → `tests/motion/reportEase.test.ts` → `tests/motion/reimport.test.ts` | "Live updates and drops during a replay" and "Opening a file" below |
| Change what an instant replay or a saved replay shows (which aircraft are there, when and where each is drawn, what a file holds) | `stores/displayLagLog.ts` → `stores/displayOffsets.ts` → `stores/recordedObservations.ts` → `stores/droppedSamples.ts` → `stores/observationSearch.ts` → `stores/timeline/recordedTimelines.ts` (`keepDroppedRun`, `keepRemoved`, `drawnTimelines`) → `stores/timeline/drawnSamples.ts` (`drawnList`) → `stores/timeline/sourceTurn.ts` (`isOthersTurnPlayed`) → `stores/timeline/sourceMetadata.ts` (`joinedMetadata`) → `stores/aircraftTimelineStore.ts` (`getRecordedTimelines`) → `stores/timeline/frameClock.ts` (`frameTiming`, `isAbsentFromRecording`) → `stores/replayStore.ts` (`exportReplay`) → `services/DiagnosticService.ts` → `types/aircraft-timeline.ts` → `tests/replayLag.test.ts`, `tests/replayPresence.test.ts`, `tests/replayBuffer.test.ts`, `tests/vnasSessionEnd.test.ts`, `tests/dropPlayback.test.ts` at the repo root → `tests/motion/adsbSources.test.ts` → `tests/motion/adsbRecordings.test.ts` | "Saved files and instant replays" below |
| Change what a recording of an ADS-B aircraft shows | `stores/drawnTrackLog.ts` → `stores/timeline/drawnSamples.ts` (`noteDrawnAircraft`, `noteDrawnFrame`, `playedSamplesOfOneAircraft`) → `stores/timeline/loneReport.ts` → `stores/timeline/drawnTrack.ts` (`trackedFrame`) → `stores/timeline/frameClock.ts` (`isAbsentFromRecording`) → `stores/timeline/savedTracks.ts` (`tracksOfFile`, `recordingFrom`) → `stores/timeline/sourceTurn.ts` (`isOthersTurnPlayed`) → `tests/motion/adsbDrawnTrack.test.ts` → `tests/motion/adsbFiles.test.ts` → `tests/motion/adsbRecordings.test.ts` | "Which aircraft live drew" below |
| Change how long recorded traffic is kept (live limits, replay buffer, held updates) | `constants/aircraft-timeline.ts` → `constants/replay.ts` (`KEPT_SAMPLES_MARGIN_MS`) → `stores/pruneObservations.ts` → `stores/droppedSamples.ts` → `stores/timeline/recordedTimelines.ts` (`keptLimit`, `keepPruned`) → `stores/aircraftTimelineStore.ts` (`pruneStaleAircraft`) → `stores/timeline/timelineSurvival.ts` → `stores/timeline/sourceDropRemoval.ts` (`removeTimelines`) → `stores/heldUpdates.ts` → `stores/timeline/heldLapses.ts` → `stores/olderUpdates.ts` → `stores/replayStore.ts` (`addSnapshot`) → `tests/replayBuffer.test.ts`, `tests/replayRelease.test.ts`, `tests/replayRelease.scenes*.test.ts` and `tests/replayLapse.test.ts` at the repo root | "How long traffic is kept" below |

## How long traffic is kept

**Pruning.** `pruneStaleAircraft` removes an aircraft 30 s (`AIRCRAFT_TIMEOUT`) after its last stored data, or two rounds + 5 s where that is longer and the data carries its poller's round (`silenceLimitMs` in `stores/timeline/silenceLimit.ts`).
An aircraft VATSIM still lists is kept longer: a VATSIM report observed no later than the newest stored sample is not stored (`isStaleVatsimReport`), but sets `lastListedAt`. While that is under 30 s old, a stopped aircraft (`isNewestStopped`) stays, and any other stays up to `LISTED_AIRCRAFT_TIMEOUT_MS` (60 s), long enough for VATSIM's next newer report (`survivesPrune`).
ADS-B samples keep a timeline through their own silence ("Silent ADS-B aircraft" in [aircraft-timeline.md](aircraft-timeline.md)), and other sources' samples beside them by the rules above.

Within a timeline, adding a sample drops those observed more than 5 minutes (`MAX_OBSERVATION_AGE_MS`) before it was received; where that leaves fewer than two, the two received last stay (`pruneObservations` in `stores/pruneObservations.ts`). An ADS-B sample also stays while it may still be drawn from (`isDrawnFrom`). What is pruned goes to the kept samples ("What a saved file or a buffer replay holds of a dropped aircraft", below), except in an inset.

## Live updates and drops during a replay

**Live updates during a buffer replay.** The timelines do not change while a buffer replay is watched: `addObservation` and `addObservationBatch` broadcast each update to insets and remote browsers as it arrives and hold it in `stores/heldUpdates.ts` (`keptForLater`). Each aircraft's held updates stay within the replay buffer's duration plus `KEPT_SAMPLES_MARGIN_MS` of its newest, never less than `MAX_OBSERVATION_AGE_MS`, except that two stay whatever their age.

`removeAircraft` during a buffer replay holds the removal in the same order (`holdRemoval`), and with an imported file open is ignored.

When `goLive` leaves a buffer replay, `releaseHeldUpdates` applies what is held, without broadcasting the updates again, and prunes stale aircraft at once. On the first frame after the replay, aircraft that only the replay drew are taken out (`removeReplayOnlyEntries` in `interpolation/playbackMode.ts`). `clear` discards everything held. While an imported file is open, live updates are refused: neither held nor broadcast.

**A source drop during a buffer replay.** `dropSourceObservations` settles at once whom it takes and their VATSIM seeds (`findDrops`). `applySourceDrops` sends the drops on to insets (`docs/inset-architecture.md`, "Source Drops") and remote browsers (`docs/remote-sockets.md`, "Source Drops"), and holds them among the updates in the order they came (`holdDrops`).

On the return to live, `releaseHeldUpdates` works in rounds (`takeHeldRounds`): each aircraft's updates up to its next drop, removal or silence longer than a moving aircraft's limit (`silenceLimitMs`), then those drops (`applyDrops`) and removals (`removeTimelines`). Updates the live limits would take out again by the end go straight to the kept samples (`takeOlderUpdates` in `stores/olderUpdates.ts`).

Each drop counts from its own time, so a drop hold still ends 30 s after the drop, and a recorded run ends at it. Removals are announced once, at the end, only for aircraft that did not come back. With an imported file open a drop is ignored.

**An aircraft that left during a buffer replay.** Nothing is pruned while one is open. On the return to live, `releaseHeldUpdates` removes each aircraft the prune would have taken (`survivesPrune`) by the first of its updates in a round, or by the return itself (`lapsesBefore` and `lapsesBy` in `stores/timeline/heldLapses.ts`).
Its run ends when live would have let it go (`keptUntil` in `stores/timeline/timelineSurvival.ts`: its silence limit after it was last heard (30 s or more), longer for a listed or a stopped ADS-B aircraft), also when its drop or removal came later. A recording has it absent from then, and one that came back starts a new presence. A sample the age limit took out of the held updates (`HeldRound.trimmed`) counts as heard.

**The delay state around a replay.** Buffer replay draws with the live delay state untouched (frozen delay, carried offset, hold, last drawn position and height above ground). An instant replay goes by its lag track instead ("Saved files and instant replays" below), each frame from the bracket (`bracketPriorFrame`). The first live frame after it is a seek for every aircraft (`resumesLive`): each is drawn at its live position and heading, or a drop hold's point, at once.

The LIVE button (`goLive`) clears drawn positions and reconciliation, as a replay seek or step does; pressed in live it changes nothing. Of the delay state, exports carry only delay, target, interval history and bump.

## Saved files and instant replays

**What a saved file or a buffer replay holds of a dropped aircraft.** `stores/droppedSamples.ts` keeps what left a live timeline: what the live limits prune, what a source drop strips, and every removed aircraft with the end it was removed at.

It is kept for the replay buffer's duration plus `KEPT_SAMPLES_MARGIN_MS` (`keptLimit`), untrimmed outside live playback; `clear` empties it. Of an aircraft's samples past that, the newest two of one presence stay, or with ADS-B samples the newest two of each source (`oldToKeep`). An inset, which opens no replay, keeps no pruned samples, and limits what source drops stripped to `MAX_OBSERVATION_AGE_MS`.

`getRecordedTimelines` merges it with the live timelines into one recorded list per aircraft, in stretches, one per presence (`stretchesOf` in `stores/recordedObservations.ts`). It leaves out other sources' late reports and those inside a vNAS run, never an ADS-B sample. With an imported file open it gives the file's timelines. A buffer replay draws from it (`drawnTimelines`). No live frame reads it.

The merged map is kept until the timelines map, `droppedRevision()` or `drawnTracksRevision()` changes; a prune, `goLive` from a replay (`releaseHeldUpdates`) and `clear` let it go. It holds copies of the samples, since stop decisions are cached per sample.

A replay export writes the recorded lists, from the buffer's duration plus `KEPT_SAMPLES_MARGIN_MS` before the newest sample received (`savedFrom`, `recordingFrom`); an open file is saved as loaded.

A diagnostic package writes each live timeline as it is, and the aircraft removed within `MAX_OBSERVATION_AGE_MS`. For one with a drawn track (below), or that a source drop took samples from, it writes the recorded list, limited to that age; with a drawn track, every sample of the presences since then stays, however old.

**When an instant replay draws an aircraft.** A live frame writes down how far display time lay behind now (`noteLag` in `stores/displayLagLog.ts`; not in an inset), and each recorded timeline carries a lag track made from that log (`lagTrackOf` in `stores/displayOffsets.ts`). A simple model of each source's lag fills only the stretches live did not draw; for `adsb` it counts from the least lag of the source's answers, as its clock does, not from the oldest on-time sample (`receiptLagMs`).

Where the lag live wrote down falls faster than 1 ms per ms (`DRAWN_LAG_MAX_FALL`), the track falls at that rate until it is down at live's, so the aircraft flies on faster instead of jumping. A step between two points at one time stays, and an aircraft with a drawn track keeps live's fall.

`frameTiming` reads the track in place of the anchor sample and the display delay. Where no drawn track (below) tells, an aircraft is absent before its stretch's first sample was received, and one first seen moving until its second report (`isAbsentFromRecording`, `playedFrom`).

The last sample of an ended run carries `sourceEnd { at, gone }`: `at` is when the run ended, later than the sample for an aircraft that stood, and `gone` says the aircraft was removed with it. For an ADS-B run, `isStoppedAdsb` says whether it stood, and the end is counted on the source's clock.

Import marks a timeline with tracks, with a `sourceEnd`, or with vNAS and another source, `drawnWhole` (in memory only; `importedPlayback`), as is every recorded one a buffer replay draws. It is drawn from all its samples, without the 30 s preference for vNAS, so it follows its vNAS track to the drop and then goes to the first VATSIM report.

The samples of an imported timeline with tracks stand as the file has them. Any other's are played on their observed times, each received when observed and without a delay (`playedOnObservedTime`). The time bar of an opened file spans the times live drew an aircraft with tracks at (`playedRange`), and the observed times of the others' samples.

Without a drawn track, a gone aircraft is not drawn past `at` (`isAbsentFromRecording`). One that came back reappears at its next sample: the bracket up to it holds the earlier one. A file without `sourceEnd` plays as any other recording, and the file version is the same with or without it.

**Opening a file.** On the first frame after a file is opened (`loads` in the timeline store), over another file, live traffic or an instant replay, `restartOnLoad` in `hooks/interpolation/playbackMode.ts` forgets what the loop keeps of every aircraft, the flight phases (`resetPhases`) and the gear, spoiler, reverser and wheel states (`clearAllGearStates` in `utils/gearStates.ts`).
Each aircraft starts as at first sight; label positions stay.

**Which aircraft live drew.** ADS-B and another source under one callsign are seldom one aircraft, so live writes down which one it drew, and a recording does not decide that again. This **drawn track** is kept for a callsign that has ADS-B samples, or had some (`isTrackedLive`, `stores/drawnTrackLog.ts`). The delay it was drawn with is the lag track (above).

A point of the drawn track (`DrawnPoint`) holds from its time to the next one: `adsb`, `other`, `undrawn` (there, but left out with a single moving report, `isLeftOut` in `stores/timeline/loneReport.ts`) or null (not there, which ends a presence).

The admission of a callsign's first ADS-B sample starts it. Each change of a live timeline with a track adds to it (a sample, a held update on the return to live, a drop, a prune, a removal), and so does each live frame, which looks at those callsigns alone (`noteDrawnFrame`). An inset writes nothing. It is trimmed with the kept samples, and `clear` empties it.

An instant replay, a saved file, a cut file and a diagnostic package read both tracks (`trackedFrame` in `stores/timeline/drawnTrack.ts`): which aircraft, in which presence, and when none. An aircraft is also absent once the samples of the one named are no longer kept. Before the first point, a list plays as it does without a drawn track.

A file has `lagTrack` and `drawnTrack` for such an aircraft only (`stores/timeline/savedTracks.ts`). When one is damaged or missing, neither is read, and the aircraft plays without them (`tracksOfFile`). A file cut with tracks cuts both at its start and keeps every sample of the presences since, as it is (`recordingFrom`); without tracks it cuts the samples (`samplesFrom`).

**ADS-B and another source in a recording.** They are never drawn together here either: the drawn track says which one a frame draws (`playedSamplesOfOneAircraft`). Where it tells nothing, the other source is drawn until ADS-B has a sample and for 30 s after each sample of that source was received, else ADS-B (`isOthersTurnPlayed` in `stores/timeline/sourceTurn.ts`).

`tests/motion/adsbRecordings.test.ts` and `tests/motion/adsbFiles.test.ts` compare live with the buffer replay, saved files and cut files.

Replay files and diagnostic packages also keep ADS-B's type, squawk and flight plan apart from the others' (`metadataBySource`). These and the tracks are optional, and the file version is the same with or without them.

Outside live, a frame of such a list, or of an ADS-B bracket, starts from the bracket, and one live redrew is held until its later sample was received, then drawn on the straight line (`wasRedrawn`).

## Contracts

### Stores

The [index](../architecture.md) lists every store with its area.

```
replayStore
├─ snapshots: VatsimSnapshot[] (15s intervals, limited by time and count; emptied when the traffic source changes)
├─ playbackMode: 'live' | 'replay' | 'imported'
├─ currentIndex, segmentProgress, isPlaying, playbackSpeed
└─ Used by:
     ├─ useAircraftDataSource (provides unified data for live/replay)
     ├─ useReplayPlayback (playback engine)
     ├─ useLabelOcclusion (a jump or mode change shows every label)
     ├─ ControlsBar (replay controls UI)
     └─ vatsimStore (adds snapshots on VATSIM updates)
```

## File map

- `stores/replayStore.ts`
- `stores/displayLagLog.ts`: how far display time lay behind in live frames; imports no store
- `stores/displayOffsets.ts`: the lag an instant replay draws with; imports no store
- `stores/drawnTrackLog.ts`: which aircraft of a callsign with ADS-B samples live drew; imports no store
- `stores/timeline/drawnTrack.ts`: what a replay reads of that
- `stores/timeline/savedTracks.ts`: both tracks of a file; imports no store
- `stores/timeline/loneReport.ts`: whether a single moving report is left out; imports no store
- `stores/droppedSamples.ts`: what left the live timelines, kept for saved files and buffer replays; imports no store
- `stores/heldUpdates.ts`: live updates, source drops and removals held during a buffer replay; imports no store
- `stores/timeline/heldLapses.ts`: the aircraft that left while a buffer replay was open
- `stores/olderUpdates.ts`: held updates that go past the timeline on the return to live; imports no store
- `stores/pruneObservations.ts`: what a live timeline keeps; imports no store
- `stores/recordedObservations.ts`: a recording's lists, stretch by stretch; imports no store
- `types/replay.ts`: replay snapshots, playback state
- `constants/replay.ts`: buffer size, snapshot interval

## Tests

- `tests/replay*.test.ts`, `tests/dropPlayback.test.ts`, `tests/sourceDrops.test.ts` and `tests/vnasSessionEnd.test.ts`: what a replay shows and holds, and source drops.
- `tests/motion/`: the first frames after a return to live or an opened file, and recordings of an ADS-B aircraft (`adsb*.test.ts`, on the rig in `adsbRig.ts`).

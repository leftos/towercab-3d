# Real-world traffic around several airports

Design of TC3D-880 (Load real-world traffic around the airport of every open window, with a setting for one shared airport). Every open window of the app and every browser on the network may have its own airport, and one poller in the desktop host loads real-world traffic around all of them.

## Rulings

By the owner:

- Several airports at once are allowed, each window its own; that is the default. A setting chooses one shared airport instead, where the last one picked in any window wins.
- No limit on their number. Airports that fit in one request are loaded together; each further one takes its turn, everyone's traffic gets later and choppier, and a message says so.
- **Hidden tabs:** a browser tab hidden for 5 minutes stops counting as watching its airport, and counts again as soon as it is shown.
- **One shared airport:** every change of airport in any window counts as a pick and moves all of them (the airport list, a link with an airport, a YAAT room, the tower wizard), but the automatic airport switch while following an aircraft does not. The setting holds for every traffic source, VATSIM included.
- **Replays:** a saved replay opened on the desktop no longer stops the live traffic of the browsers.
- It is built without a live check, since the owner's RealTraffic licence has lapsed. Ask the owner again before it is called proven.

By the orchestrator, open to the owner:

- When the setting is switched to one shared airport, the host's open airport wins, else the newest claim. Leaving an airport in one window closes it only there.
- One request reaches at most 200 NM each way for RealTraffic and never shrinks the user's own radius.
- The limit of parked aircraft counts per airport, so the total may pass it.
- The message about slower traffic gets a mock before it is built.

What the sources allow is in the research comment on TC3D-880.

Everything here comes from reading main cd3f8136d; nothing was run. Paths are under `X:/dev/towercab-3d`, with **SR** = `src/renderer` and **RS** = `src-tauri/src`.

- **Claim**: "this page watches airport X".
- **Turn**: one request plus the wait after it.
- **Round**: the time until every separate area has had its turn.

## Summary

Five rulings carry the design:

1. **A claim belongs to a socket, not to a browser.** It ends when the socket ends. That removes the two-tabs, new-id and reconnect cases.
2. **Nothing is stored per area.** Areas are regrouped from the wanted airports at each turn. All memory (last asked, parked list) is per airport.
3. **An answer is judged by what is wanted when it arrives**, aircraft by aircraft, not by the area it was asked for.
4. **The round travels on each sample.** Insets, browsers and the host then prune by the same number, with no second message to keep in step.
5. **One loop now serves everyone, so it may never die.** Today it can, in several ways.

The greatest risk is the socket's life, not the merging. Build that first.

### Corrections to the notes

| Note says | Code says |
|---|---|
| A tab left open across an update reloads (map) | I found no such code. The page reconnects after 3 s and keeps running its old script |
| A browser can change `dataSource` (map) | Not on screen: `SR/components/UI/settings/pageRules.ts:isReadOnly`. But every airport pick saves **all** settings from the page's old copy (`airportStore.ts:addToRecent` → `saveSettings`), and `realtraffic.dataSource`, `radiusNm` and `maxParkedAircraft` are `Public` (`RS/settings.rs:FIELD_CLASSES`). A pick can undo the host's stored choice |
| Allow 30 s for reconnects (research) | Not needed. Noticing a lost connection already takes about that long |

## 1. Actors

| Actor | May change | When | Never |
|---|---|---|---|
| Host window | Its own airport, source, sign-in, the setting | Any time | Another window's airport, in "own" mode |
| Insets | Nothing | - | Claim or ask. They get the main window's airport (`SR/hooks/useInsetStoreSync.ts`) |
| Browser page | Its own airport and its claim; in "shared" mode it may ask for a pick | On a change, and on **every** socket open | Poll, sign in, or decide the mode from its own settings copy |
| Relay socket (Rust) | Its own claim entry | Open, message, end | Decide what is polled |
| Poller (host page) | What is asked next, the parked lists, the published state | Each turn | Ask while held, or before the allowed time |
| Setting | Own or shared | Host only | Be written by a browser |
| vNAS session | Holds the poller | `isInSession` | Delete claims |
| Host asleep | Timers stop; the RealTraffic session dies after 120 s | - | End the loop for good |
| Page asleep or frozen | Sends nothing | - | Keep its claim beyond the missed pings |

## 2. Invariants

| # | Must always hold |
|---|---|
| I1 | Wanted airports = the host's own + one per live socket (own mode), or the one shared airport (shared mode). This is computed, never stored |
| I2 | One claim per socket, replaced by its next message and removed on every way out of the socket task |
| I3 | A page sends its claim on every open and every change. An unsent claim is never lost |
| I4 | While the source is on, not held, and something is wanted, exactly one of these is true: a request is in flight, or the timer is armed. Every answer arms the next turn, dropped ones included |
| I5 | No request for aircraft starts before one shared "not before" time. That time survives stop, start, area changes and a new sign-in. A sign-in does not wait; its answer starts the wait for the next traffic request |
| I6 | The next area is the one asked longest ago. A new airport goes first, but never two new ones in a row while an old one waits |
| I7 | An aircraft enters only if the source and sign-in are still those of the request, no session holds, and it lies in the box of an airport wanted **now** |
| I8 | A moving aircraft is not pruned for its round alone: the limit is the larger of 30 s and two rounds + 5 s |
| I9 | Active beats parked across all areas, not only within one answer |
| I10 | A window's airport changes only by its own user, or in shared mode by a newer published pick. Receiving a message never sends one |
| I11 | The stored published state equals the last one sent, and carries a rising version. Pages ignore older ones and reset at `init` |
| I12 | In a session nothing is asked and no answer is taken. Claims stay, so leaving resumes at once |

### How a claim ends

| Case | What happens |
|---|---|
| Tab closed or reloaded | The socket closes and the claim goes at once |
| Network lost, laptop asleep | The host pings every 10 s and closes after 3 unanswered. Count pings, not elapsed time, or the host's own sleep closes everyone |
| Laptop wakes | The page may still hold an open-looking socket. It must replace it when it becomes visible, comes online, or has heard nothing for 30 s |
| Two tabs of one browser | Two sockets, two claims. The same airport counts once |
| Reconnect | New socket, new claim. The old one lingers up to 30 s: harmless if the airport is the same, one extra area if not |
| Host restart | Claims are empty; pages reconnect after 3 s and claim again (I3) |
| Host page reload | Rust still holds the claims. The page registers its listener first, then reads the list |

- Browsers must answer a ping ([RFC 6455, 5.5.2](https://www.rfc-editor.org/rfc/rfc6455.html)), but page script cannot see pings ([WHATWG, section 5](https://websockets.spec.whatwg.org/)). So the host must also send an ordinary message about every 10 s for the page to judge by.
- Do not renew claims by a page timer: Chrome runs a long-hidden page's timers [once a minute](https://developer.chrome.com/blog/timer-throttling-in-chrome-88).

## 3. Sites

| Inv. | Site | Today | Must |
|---|---|---|---|
| I1 | `SR/stores/realTrafficStore.ts:referencePosition`, `setReferencePosition`, `nextFetchPosition` | One position | Read the wanted list |
| I1 | `SR/stores/airportStore.ts:selectAirport`, `deselectAirport` | Writes the position; closing leaves the old area polled | Write no traffic state |
| I1 | `SR/components/UI/settings/trafficSource.ts:pollRealTraffic`; `SR/App.tsx:startRealTraffic` | Sets the position; starts with none | Only switch the poller on |
| I2 | `RS/server/observations.rs:handle_observations_websocket` | No ping, ignores a server stop, ends its sending silently on lag | One loop like `presence.rs:relay_changes`, plus pings, a send time limit, and a guard that removes the claim |
| I2 | `RS/server/mod.rs:start_server` | A new channel per start; old sockets stay on the old one | Old sockets close at stop |
| I3 | `SR/hooks/useRemoteObservations.ts:connect`, `requestRemoteAirportChange` | Drops the message when not open | Send at open; replace the socket on wake, as `openPresence` does |
| I4 | `realTrafficStore.ts:fetchData`, `recordTraffic`, `handleFetchFailure`, `dropIfHeld`, `signInAgain` | Each path re-arms by itself; one failed re-sign-in stops polling until someone presses Connect | One "turn ended" step; retry the sign-in on network errors |
| I4 | `RS/realtraffic.rs:realtraffic_traffic`, `realtraffic_parked_traffic` | No time limit ([reqwest's default](https://docs.rs/reqwest/0.12/reqwest/struct.ClientBuilder.html)): one hung request stops all airports | 5 s connect, 10 s total, as in `adsb.rs:client` |
| I5 | `realTrafficStore.ts:scheduleNextFetch`, `startPolling`, `setTimeOffset`, `setReferencePosition`, `addParkedAircraft` | All but the first can ask at once | Pass through the "not before" time |
| I5 | `SR/services/RealTrafficService.ts:trafficRateLimit` and the store's copy | A wait raised by the parked answer never reaches the store's timer | One home |
| I7 | `realTrafficStore.ts:addToTimeline` | An answer after a switch to VATSIM still lands | Source and sign-in check, then the box check |
| I7 | `SR/stores/vatsimStore.ts:refilterPilots` | In RealTraffic mode, old VATSIM pilots can be added at an airport change | Nothing while VATSIM is not the source |
| I8 | `SR/stores/timeline/timelineSurvival.ts:survivesPrune` | Fixed 30 s, run separately by the host and each browser | Use the sample's round, for `realtraffic` and `adsb` only |
| I8 | `SR/types/aircraft-timeline.ts:AircraftObservation`; `SettingsSharedWorkerService.ts:toRemoteObservation`; `observations.rs:ObservationData`; `useRemoteObservations.ts:toTimelineObservation` | No round | Optional `roundMs`, the whole way |
| I9 | `realTrafficStore.ts:addParkedAircraft` | First 50 of the box, compared within one answer | List per airport, nearest first, dropped once seen active anywhere |
| I10 | `SR/hooks/useAirportSyncListener.ts`; `airportStore.ts:broadcastRealTrafficAirport` | Pulls browsers along | Delete; shared mode follows versions |
| I10 | `SR/App.tsx` (`?airport=`), `useAutoAirportSwitch.ts`, `useVnasEvents.ts:followJoinedSession`, `useTowerPositioningStart.ts` | All go through `selectAirport` | Change only this window; whether they count as picks is question 4 |
| I11 | `RS/lib.rs:broadcast_airport_sync` | Sends, stores nothing | Store and send under one lock |
| I12 | `realTrafficStore.ts:heldBySession`; `useVnasEvents.ts:applySessionToRealTraffic` | Right | Keep; publish "held" |
| I12 | `useRemoteObservations.ts`, `init` case | Ignores `disconnected`, so a page can stay "in session" after a reconnect | Apply every state |
| Setting | `RS/settings.rs:FIELD_CLASSES`, `merge_remote_write` | - | New field `HostOwned` in both; move the three `realtraffic` fields there too |
| Display | `SR/components/UI/TopBar.tsx`; `remoteStatusStore.ts:SOURCE_STALE_THRESHOLDS` | Count of the last answer; any area's data hides a failing one | Count for this window's airport; publish which airports fail |
| ADS-B | `SR/types/adsb.ts:AdsbFeedContext` | One field height and pressure per answer | Per aircraft, by nearest airport; one `memory` map for the whole source |

### Second homes that must go

- `realTrafficStore.referencePosition`, and its copy in `SR/types/realtraffic.ts:RealTrafficStoreState`.
- `ServerState.synced_airport` and `realtraffic_active`.
- `remoteStatusStore.syncedAirport` and `realtrafficActive`.
- `SelectAirportOptions.skipRealTrafficBroadcast`, and the empty `remote-airport-changed` event.
- The page's own `dataSource` as the judge of whether to ask.
- One of the two stored rate limits.

`vatsimStore.referencePosition` stays: it is what this window draws around.

## 4. Hard cases

| Case | Ruling |
|---|---|
| Area added while a request is in flight | Never a second request. It gets the next turn |
| Area dropped while in flight | Let the request end. I7 keeps what is still wanted, and the next turn is armed either way |
| Regrouped while in flight | The same rule; no area identity to compare |
| Session joined and left while in flight | The answer lands, as `tests/realTrafficSessionHold.test.ts` requires. So a session must not count as a new sign-in in I7 |
| Same aircraft in two areas | Both reports are stored and an older one takes its place by time (`insertByObservedAt`). ADS-B with one `memory` sends each position once |
| Parked in one area, moving in another | I9. Otherwise the parked list keeps re-feeding an hours-old position |
| Round gets longer | RealTraffic needs no new delay rule, since it measures. Going from 1 to 2 areas, everyone runs about 2 s past their data once, then moves at half speed for about 4 s (computed) |
| Round gets shorter | The delay falls 0.1 s per second, so from four areas to one takes over a minute at 1.1 times speed (computed) |
| ADS-B delay | The fixed 5 s must become 5 s + (round - 2 s), moved gradually in `sourceClock.ts` for all aircraft alike. One delay per aircraft would falsify spacing |
| 30 s prune | At 2.3 s a turn, one failed answer loses aircraft from 7 areas, and every round does from 14 (computed). I8 cures it |
| Delay cap | `DYNAMIC_DELAY_MAX_MS` (20 s) is reached at 9 areas (computed). Beyond that aircraft run past their data: accept |
| Parked per area | Keep today's order (straight after that airport's traffic), but once a minute per airport. Re-feed the list with each traffic answer. This sends fewer requests than today, so the 406 risk only falls |
| Own to shared | The host's open airport wins, else the newest claim. All pages move once. Claims are still kept |
| Shared to own | Nobody moves. All claim the same airport, then drift apart |
| Shared mode after a host restart | No shared airport is known yet, so the first claim becomes it. Otherwise the sky is empty |
| Old page, new host | Keep the name `set_airport`, now meaning a claim. The old page sends it on picks only, so it has no traffic after a reconnect until its next pick or a reload. Use a **new** message name to pages: old ones ignore it, and never get the message that starts their loop |
| Host closes its airport, a browser still watches | The host's airport leaves and polling goes on for the browser |
| Host follows an aircraft in orbit after closing its airport | Works today only because the old area stays polled. Keep the last airport wanted while such a follow lasts |
| Nobody watches | No requests. The RealTraffic session dies after 120 s and the next airport signs in again |
| Boxes across the 180° meridian | Never merge across it. Today's single box already runs past 180° there |

## 5. Risk and parts

| Risk | Why |
|---|---|
| 1. Claims against real sockets | A dead page slows everyone; a live page without a claim sees an empty sky |
| 2. The single loop | Any stall now hits every window |
| 3. No live proof | 406 on parked, the size and speed of a 200 NM answer, and far boxes in one session all stay unproven |
| 4. Motion | A shared prune and delay change touches every source's tests |

| Part | Content | Users see | Red-first proof |
|---|---|---|---|
| A. Socket | Ping, close on stop and lag, send limit, page replaces its socket on wake, `init` state | Browsers recover by themselves | Loopback socket tests in the style of `presence.rs:RelayClient` |
| B. Poller, one airport | Wanted list (host only), "not before", oldest first, answer check, time limits, parked per airport, sign-in retry, settings classes | A closed airport stops loading | Fake source, below |
| C. Round on samples | `roundMs`, prune, ADS-B delay | Nothing with one airport | `tests/motion`: rounds of 1, 2, 4, 7 and 14 areas |
| D. Claims | Claim list in Rust, merging, published state, the message; delete the old sync | Own airport per window | Page tests, then the app with two browsers |
| E. Shared mode | Setting, picks by version, for every traffic source | The choice | Both switches with three windows |
| F. Live traffic beside a replay | The host relays live reports to browsers while it plays a saved file itself | Browsers go on live | A fake source, a host in a replay, one browser |

- Part B is in the code, for the host's one airport: [realtraffic.md](../architecture/realtraffic.md).
- Part C is in the code: "The ADS-B clock" in [aircraft-timeline.md](../architecture/aircraft-timeline.md), "Pruning" in [aircraft-replay.md](../architecture/aircraft-replay.md).
- Order is A, B, C, D, E, F. A and B are independent and each cures faults that exist now.
- **D must delete the old sync in the same change.** A half-removed one starts the known loop.
- TC3D-898 (ADS-B stage 3) then reuses the poller with a 250 NM reach and adds the per-aircraft field height.

**The fake source, three layers:**

1. A strict pretend server behind `realTrafficService`. It refuses early requests, ends idle sessions, filters by box and answers late or never. A seeded random run of picks, closes, sleeps and sessions checks I1 to I12 after each event.
2. Rust loopback tests for sockets and claims.
3. A debug-build-only address override for `REALTRAFFIC_API_URL`, loopback only because the licence key is sent to it. Then run the real app with two browsers. `TC3D_AGENT_RUN` is the precedent.


## Not settled

- Whether each browser closes its socket by itself on waking. The design does not rely on it.
- What many far areas cost each browser: every page gets all areas' data. Unmeasured.

## Beside the path, for the plan

`RS/vnas/real_impl/subscribe.rs:unsubscribe_facility_internal` counts no other watchers. One browser leaving an airport ends its vNAS updates for the host and the other browsers too. The claim list from part D could cure it.

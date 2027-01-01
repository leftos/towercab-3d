# RealTraffic

How the desktop host signs in to RealTraffic, asks it for aircraft and puts them into the timeline. How a sample is drawn from there is in [aircraft-timeline.md](aircraft-timeline.md). Back to the [index](../architecture.md).

## Tasks

Files are in the order to read them, under `src/renderer/` except `tests/` and `src-tauri/`, which are at the repo root.

| Task | Files, in order | Deep doc |
|---|---|---|
| What is asked next, how long it waits, and when an answer counts | `services/realTrafficPoller.ts` → `services/realTrafficPace.ts` → `services/realTrafficConditions.ts` → `utils/trafficBox.ts` → `tests/realTrafficPoller.test.ts` → `tests/realTrafficRandom.test.ts` | "The poller" below |
| Sign-in, a lost session, and trying again | `services/realTrafficSignIn.ts` → `services/RealTrafficService.ts` → `src-tauri/src/realtraffic.rs` → `constants/realtraffic.ts` → `tests/realTrafficSignIn.test.ts` | "Sign-in" below |
| Parked aircraft | `services/realTrafficParked.ts` → `services/realTrafficPoller.ts` → `tests/realTrafficParked.test.ts` | "Parked aircraft" below |

## The poller

`realTrafficPoller` runs in the desktop host and makes one request at a time, for traffic or for parked aircraft. Each turn ends in one place, however the request ended, and arms the next.
So while the poller is on, signed in, not held by a vNAS session and some airport is wanted, either a request is in flight (`isLoading`) or a timer is armed (`pollingTimeout`).

**Wanted airports** are read at each use and never stored in the store (`wantedAirports`): the open airport, or the one last closed while the main view still follows an aircraft in orbit. With none, nothing is asked.

**One wait.** `realTrafficPace` holds the one time before which no request for aircraft starts: the server's last named wait, at least `REALTRAFFIC_MIN_POLL_INTERVAL`, after the last request ended. A stop, a start, an airport change and a new sign-in keep it. A sign-in does not wait; its answer starts the wait for the next traffic request.

**The round** is the time from one traffic request for an airport to the next for the same one, the longest among the airports (`roundMs` in `realTrafficPoller.ts`). Reports of traffic and parked answers carry it once some airport has had two requests. The times start over when the poller starts again, loses its session, or starts a turn more than 5 s late, as after a sleep. It lengthens how long a silent aircraft is kept (`stores/timeline/silenceLimit.ts`).

**An answer counts** only while its sign-in is still the current one, RealTraffic is the source and no vNAS session holds it (`heldBySession` in `realTrafficConditions.ts`). Of its aircraft, only those in the box of an airport wanted when it arrives enter the timeline (`isAroundWanted`).

A failed request leaves the poller running: a failed traffic request sets the store's `error`, a failed parked one is only logged. `realtraffic.rs` gives every request 5 s to connect and 10 s in all.

Switching the poller on again begins with a traffic request, and the parked lists from before are dropped (`forgetBeforeRestart`).

## Sign-in

`realTrafficSignIn` owns the user's sign-in and the app's own tries (`isRetrying` in the store). A later sign-in, a sign-out or a change of source ends the tries. `RealTrafficService` runs sign-ins and releases one after another, since the license has one session.

- A sign-in that could not reach the server, or met a status of 500 or above, is tried again after `REALTRAFFIC_SIGN_IN_FIRST_WAIT`, the wait doubling to `REALTRAFFIC_SIGN_IN_MAX_WAIT`.
- A refused first sign-in stops at once.
- Where the server may still hold a session (after a lost session, or for `REALTRAFFIC_REFUSED_TRIES` times `REALTRAFFIC_REFUSED_WAIT` after an answer was lost), a refused one is tried `REALTRAFFIC_REFUSED_TRIES` times, `REALTRAFFIC_REFUSED_WAIT` apart.
- A session the server no longer knows is replaced by itself with the stored license key (`replaceLostSession`).
- A try that comes due during a vNAS session waits for the session's end.

## Parked aircraft

RealTraffic lists parked aircraft in a request of their own. It is made at most once per `REALTRAFFIC_PARKED_INTERVAL` for an airport, in the turn after that airport's traffic, and not at all while `maxParkedAircraft` is 0.

`realTrafficParked` keeps a list per airport, nearest first, and every traffic answer gives the timeline the nearest `maxParkedAircraft` of each again. A parked report is left out while the aircraft is in the traffic, or when it has moved since.

A list unused for longer than `REALTRAFFIC_PARKED_MAX_GAP`, as after the computer slept, is dropped and asked for anew.

## Store

```
realTrafficStore (what the screen reads and the actions others call)
├─ status, error, isPro, isRetrying
├─ lastUpdate, totalAircraftFromApi
├─ isPolling, pollingTimeout, isLoading
└─ Used by:
     ├─ TopBar (connection status)
     └─ RealTrafficLicensePanel (sign-in status)
```

The traffic source, radius and parked limit are the host's own ([settings.md](settings.md)). A remote browser never asks RealTraffic; it receives the host's aircraft.

## File map

- `stores/realTrafficStore.ts`: connection state and the actions that start, stop, sign in and out
- `services/realTrafficPoller.ts`: the loop of turns
- `services/realTrafficPace.ts`: the shared time before which nothing is asked
- `services/realTrafficConditions.ts`: wanted airports, the source, the vNAS hold
- `services/realTrafficSignIn.ts`: the sign-in and its tries
- `services/realTrafficParked.ts`: the parked list of each airport
- `services/realTrafficObservations.ts`: aircraft into timeline observations
- `services/RealTrafficService.ts`: the API client, through the host commands
- `utils/trafficBox.ts`: the box asked for around an airport, and whether a position lies in it
- `src-tauri/src/realtraffic.rs`: the host commands that call the RealTraffic API
- `types/realtraffic.ts`, `constants/realtraffic.ts`: API types, waits and limits

## Tests

- `tests/realTraffic*.test.ts`: the poller, sign-in, parked aircraft and session hold, against the pretend server in `tests/pretendRealTraffic.ts` (set up by `tests/realTrafficRig.ts`).

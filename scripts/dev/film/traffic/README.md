# Traffic for the showcase video

`ksfo.json` and `klax.json` are YAAT scenarios. Played in a YAAT room and watched by TowerCab 3D, they give the two replay files of [the shot list](../../../../docs/plans/archive/showcase-video.md): San Francisco for shots 1, 2 and 14, Los Angeles for shots 5 and 5b.

Every movement is a preset command in the scenario, so nothing is typed while recording. A replay is untracked; the two in use lie in `X:/dev/towercab-3d.wt/_kept/showcase/replays/`.

The converted FSLTL models these two replays need lie in `X:/dev/towercab-3d.wt/_kept/showcase/fsltl/`, written by `scripts/dev/film/exportModels.ts`. FSLTL has no 737 MAX, E75L, 757-200 or A350-1000: those aircraft are drawn as the closest type of the same airline, which three models named with `--also` are there for.

## Record a replay

1. Build the server and the client in Release through the gate: `dotnet build -c Release src/Yaat.Server` in `yaat-server`, `dotnet build -c Release src/Yaat.Client` in `yaat`.
2. Start the server on port 5130 from `yaat-server/src/Yaat.Server`, with `ASPNETCORE_ENVIRONMENT=Development` and `ASPNETCORE_URLS=http://localhost:5130`: `bin/Release/net10.0/Yaat.Server.exe`.
3. Start TowerCab hidden: `pnpm run dev:vnas -- --agent` with `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222`. See [driving the app](../../../../docs/DRIVING_CONVENTIONS.md).
4. Start YAAT with the `yaat-client-driver` tool `launch_yaat`: `cloaked` true, a scratch `appDataDir`, and `audioOutputDevice` set to `CABLE Input (VB-Audio Virtual Cable)` for silence.
5. In YAAT, `connect` to `http://localhost:5130` and `create_room` `ZOA` (San Francisco) or `ZLA` (Los Angeles). To change rooms, use Room, Leave Room first.
6. `queue_file_pick` the scenario, then Scenario, Load Scenario, Local Files, Load File. Answer Replace if asked, and OK in Session setup. Do not press play yet.
7. In TowerCab, select the airport and sign in to YAAT Local with CID `0000001`. No CRC may be connected with that CID. Note the CID that was set before, and put it back afterwards.
8. `play` at rate 1. Export at 335 s of sim time for San Francisco, or 230 s for Los Angeles. The app keeps only the last five minutes, so do not wait.

## Export without a dialog

Run this in the page. It returns the text of the replay with only the YAAT aircraft in it:

```js
const create = URL.createObjectURL
const click = HTMLAnchorElement.prototype.click
let blob
HTMLAnchorElement.prototype.click = () => {} // no download
URL.createObjectURL = (b) => create.call(URL, (blob = b))
const { useReplayStore } = await import('/stores/replayStore.ts')
useReplayStore.getState().exportReplay()
URL.createObjectURL = create
HTMLAnchorElement.prototype.click = click
const replay = JSON.parse(await blob.text())
replay.timelines = replay.timelines.filter((t) => t.lastSource === 'vnas')
return JSON.stringify(replay)
```

Then cut every timeline to one stretch: 240 s for San Francisco, 190 s for Los Angeles. A parked aircraft is sampled only every 10 s, all in the same second, so start and end the cut on such a second. Otherwise the gates are empty when the replay starts.

## Cues

Seconds from the start of the replay.

| Moment                             | San Francisco           | Los Angeles             |
| ---------------------------------- | ----------------------- | ----------------------- |
| Taxiing aircraft nearest the tower | 165 (UAL2669)           | 29 (UAL2480)            |
| 1,000 m before touchdown           | 67 (UAL900, runway 28R) | none                    |
| Touchdown                          | 80                      | none                    |
| Start of the takeoff roll          | 150 (UAL697, runway 1R) | 40 (CPA881, runway 25R) |
| Lift-off                           | 178                     | 72                      |
| 1,500 ft over the ground           | 208                     | 102                     |

The app moves an imported replay only while its replay bar is open. A script that hides the bar must set `segmentProgress` (0 to 1) of the replay store itself.

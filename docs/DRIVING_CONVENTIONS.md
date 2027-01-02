# TowerCab 3D driving conventions

These are the rules for letting an agent drive the running TowerCab 3D app. Agents drive it through third-party `@playwright/mcp` servers declared in `.mcp.json`: `tauri-app` attaches to the desktop app's WebView2 over CDP (port 9222), `playwright` launches Edge against the Vite frontend alone, and `playwright-headless` runs headless Edge against `pnpm run vite:headless`, whose dev server answers `/api/*` itself.

The stills and film scripts drive Playwright's headless shell themselves, with Edge as its fallback (see app-stills-script).

Inside the page they call the dev-only `window.__tc3d` hook, installed by `src/renderer/hooks/useAgentHarness.ts` and typed by `AgentHarness` in `src/renderer/types/harness.ts`.

This file holds the launch recipes, the standing driving notes and the lessons behind them.

The comment under each heading (`<!-- rule: slug -->`, with `scope: project` when the rule means nothing outside this repo) is the rule's identity for the user-level `conventions-sync` skill, which trades driving lessons with the owner's other projects. A rule that describes something this repo does not do yet says so, and its work is in the plan.

This repo declines the whole Server plumbing section, because it builds no MCP server of its own; it also declines the rules about OS-level input (all its input is Playwright's CDP input) and those about hooks that are injected per run, served over a pipe or socket, or answer through a request dispatcher, because its hook is compiled into dev builds and called through CDP evaluate.

## Driving an app

### Drive the app from inside its webview
<!-- rule: drive-owned-app-in-process -->

Driving a desktop app from outside its process brings the window forward or moves the cursor: a survey in another project found no desktop-automation MCP server that drives from outside and fully avoids stealing focus, while the ones that never do run a hook inside the app.

TowerCab 3D is driven from inside: the `tauri-app` server attaches to the app's WebView2 over CDP, input is dispatched to the page through CDP rather than through the OS cursor and keyboard, and state is read and set through the dev-only `window.__tc3d` hook from `browser_evaluate`.

An app started without the debugging port cannot be attached; relaunch it with the port (see launch-isolated-lifecycle) rather than reaching for OS-level automation. A third-party app a check needs beside it (CRC, for vNAS work) is driven through its own startup hook the same way (see fenced-hook-for-third-party-app). The route is chosen per process by whether its hook answers.

The one check worth making outside the hook is on the app's own output: the unified log file (see unified-log-tail) is read from the shell, which still works while the page is paused in a debugger or before the hook has installed.
Source: the `tauri-app` entry in .mcp.json; `useAgentHarness` in src/renderer/hooks/useAgentHarness.ts; `set_webview2_args` in src-tauri/src/lib.rs; CLAUDE.md@10da63e "E2E testing via Playwright MCP"; a survey of desktop-automation MCP servers in another project. Seen: 0 here (seeded from yaat).

### Attach to the real app, and know what a frontend-only browser cannot see
<!-- rule: real-app-over-frontend-only -->

Drive the desktop app itself (WebView2 over CDP) for anything that touches the backend; a plain browser pointed at the dev frontend is a different app.

In towercab-3d the frontend-only server gets the SPA's HTML for every `/api/*` request but `/api/web-cache` (see web-download-cache), so mods, tower positions, METAR and saved global settings are missing and the Cesium token lasts only until reload; worse, a plain browser counts as remote mode (`isRemoteMode()`), so the app waits for a host and never polls VATSIM, and no aircraft appear until polling is started by hand from `browser_evaluate`.

The no-polling fact was written down long after the frontend-only route was first documented, in the commit that fixed a bug found while driving.

Write down, per driving route, exactly which subsystems are absent, so a run that "shows nothing" is not mistaken for a bug. This file holds that list for each route here (`playwright-headless` has no host WebSockets or aircraft feed, see headless-first-render-checks; `playwright` lacks every `/api/*` but `/api/web-cache`).

The frontend-only route: start `pnpm run vite:dev` (port 5173), navigate, and click "Not now" on the Cesium Ion token prompt (airports load from GitHub without the token). Start polling by hand with `(await import('/stores/vatsimStore.ts')).useVatsimStore.getState().startPolling()` from `browser_evaluate`.

TowerCab has no UI Automation route. Measured in another project, one would return none of the app's errors with the call (read its log instead), could not fill a native file picker, would reach only the app's own windows with posted input and no cloaked window, and would see nothing drawn on the WebGL canvas.
Source: CLAUDE.md@10da63e "E2E testing via Playwright MCP"; the `playwright` and `tauri-app` entries in .mcp.json; commits 0275468 (tauri-app server added), 46a4598 (remote-mode/no-polling note). Seen: twice (Wave 1 run moved to the real app; TC3D-5 fix).

### Run render-only checks headless against the dev server's `/api/*`, and keep the ion token out of the transcript
<!-- rule: headless-first-render-checks scope: project -->

A check that needs only the rendered scene runs in the `playwright-headless` server against `pnpm run vite:headless` (port 5174), which opens no window on the user's desktop and answers `/api/*` with the dev build's settings, mods and METAR. Use `tauri-app` only for what needs the real app: the Rust backend, host WebSockets, the tray, native dialogs. The headless page shows the host disconnected and writes nothing to disk.

The browser never holds the Cesium ion token (a placeholder plus a dev-server forwarder), and the agent never reads or prints the token, the Google Maps key or the settings file: no `/api/global-settings` read, no unfiltered network listing; `/api/dev-health` says whether a token is loaded. The recipe, defaults and the full list follow.

Recipe: start `pnpm run vite:headless` in the background (stop it when done), check `http://localhost:5174/api/dev-health`, then navigate to `http://localhost:5174/`. Headless Edge gets a real GPU with no extra flags. Playwright's headless shell does not: without the stills script's flags it draws on the Microsoft Basic Render Driver, so `playwright-headless` stays on Edge.

The dev API reads the desktop dev build's settings file (`%APPDATA%\com.towercab.viewer.dev\global-settings.json`) and the mods in the main checkout's `src-tauri/target/debug/mods` (found through git, so a worktree reads the same mods). It serves official scenery from the `scenery/` of the tree it runs in, as `mods/.official/{ICAO}/{version}`, the version in the airport's `manifest.json`.

`TC3D_SETTINGS_FILE`, `TC3D_MODS_DIR` and `TC3D_SCENERY_DIR` replace the three defaults. A settings file inside `server.fs.allow` or the project root makes the server refuse to start, since `/@fs/` would serve it.

Airline liveries need `TC3D_MSFS_DIR`, a folder of converted FSLTL models with a `manifest.json`; without it every aircraft is drawn with a built-in model. `scripts/dev/film/exportModels.ts` fills one from the desktop development build's conversion cache on this PC, with the models a replay's airlines and types need.

It reads each model's lights from the FSLTL package in the Community folder the desktop development settings name, writes them into the manifest's optional `lights` field, and prints the models whose lights it could not read:

`pnpm exec node scripts/dev/film/exportModels.ts --replay <replay.json> [--also <modelName>] --out <folder>`

For a run on the builder, put the folder under `.tmp/routed/`, name it with the gate's `--env TC3D_MSFS_DIR=<folder>`, and delete it after the run: it is large, and the models are never committed.

Lakes and rivers need `TC3D_WATER_DIR`, a folder of `water-{ICAO}.json.gz` files as `scripts/shipping/data-generation/build-water.py` cuts them; without it the dev server answers `/api/water/:icao` with 404. A debug build of the desktop app reads the folder too, in place of the published files.

On a machine without the settings file (the Windows gate builder) the token comes from `TC3D_ION_TOKEN`, which wins over the file's. A run that needs it goes through `pwsh -NoProfile -File scripts/dev/gate-with-ion-token.ps1 --log <log> --timeout <n> --slot heavy -- <command>`: it reads the token on this PC and forwards it by a bare `--env TC3D_ION_TOKEN`, printing it nowhere. Never write `TC3D_ION_TOKEN=<value>`, and never store the token in a file the run can reach.

`/api/dev-health` answers only `{ settings: found|missing|unreadable, ionToken: boolean, modsRoot: found|missing, sceneryRoot: found|missing }`, and the start-up log prints `mods root: found|missing; scenery root: found|missing`, never the paths.

The dev server answers `/api/global-settings` (the remote view), `/api/mods/*`, `/api/tower-positions`, `/api/tower-position-overrides`, `/api/airport-surfaces`, `/api/aerodromes`, `/api/water/:icao`, `/api/msfs/*` (from `TC3D_MSFS_DIR`), `/api/proxy` (METAR only: `https://aviationweather.gov/api/data/metar` with `format=json` given once) and `/api/web-cache` (see web-download-cache).

`PATCH /api/global-settings` is merged into a copy the server holds in memory until it stops (the settings file is never written), so a later load sees it; `POST /api/log` is accepted and dropped, and other writes get 405. The host WebSockets close at once.

The page points Cesium's ion server at the dev server's `/api/ion/` route (dev builds only), which forwards `GET /v1/assets/<id>/endpoint` to ion with the real token added server-side, so the browser holds only the per-asset tokens ion returns. With a fake or missing token the forwarder answers 401 (an ion token in the dev settings is required for terrain and imagery).

The headless page counts as a remote browser, so a reload of its address brings back the airport and the view its `localStorage` keeps of it (`viewport-store`), which beats the airport's saved default view. Under an address with a bookmark, the camera stored for that address (`tc3d-url-cam:{ICAO}:{slot}`) wins.

Only same-origin script calls are served: a request marked `Sec-Fetch-Mode: navigate` or `Sec-Fetch-Site: cross-site` gets 403 JSON (so opening an API URL with `browser_navigate` fails), a request without fetch metadata (curl, Node) is served, and the dev API answers loopback sockets only and checks `Host` and `Origin` itself.

The full transcript list: never read `/api/global-settings` or the localStorage blob (`browser_evaluate` of `fetch('/api/global-settings')`, `useGlobalSettingsStore.getState()`, a whole `stores.settings.getState()`, `Ion.defaultAccessToken`), and never `curl` the settings route.

Never list `browser_network_requests` unfiltered, call `browser_network_request` on an ion or `/api/global-settings` entry, or save either into the repository (Vite's `/@fs/` serves it); a console line located at a failed ion URL prints the URL. The Google key is served when Google is the imagery provider, as the desktop server serves it, so the same rules cover it.
Source: scripts/dev/devApi.ts; .mcp.json; the `vite:headless` script in package.json. Seen: documented.

### Stills, films and dev runs download the web through this machine's cache
<!-- rule: web-download-cache scope: project -->

Every Vite dev server here (`pnpm run dev`, `vite:dev`, `vite:headless`, the stills and film servers) keeps web downloads in a folder on its own machine, so a later run takes what is still fresh from disk. A film's own build goes through it too. Every other build, installed releases included, has no trace of it. A `compare.ts` build uses it only where the served tree's own `vite.config.ts` has it.

A page on `localhost` or `127.0.0.1` sends its GETs of listed addresses (`WEB_CACHE_ROUTES` in `scripts/dev/webCache/config.ts`: ion assets, Bing and Google map tiles, the airport and runway files) to `/api/web-cache/<host><path>`. The ion endpoint call, the rest of `api.cesium.com`, Google's session and viewport calls, Bing's metadata, VATSIM and METAR go out as before, and so does an image element's own download.

A reply is kept and reused as its own headers allow a private cache, and one whose time is up is asked about upstream before it is used. A plain reply that does not say where it ends is served and not kept. A fault of the cache costs a warning, never the download.

Read what a run cost from the line that ends it: stills and films print `[web-cache]` with hits, misses, MB from the cache and MB from the network, in all, then for the shared service, then by host, and a dev server prints the same when it closes. Stills and films wait a short while for uploads to the service before they print.

The shared part reads `not set`, or the hits, sent, not sent, waiting and time waited, or that the service was left and why. `GET /api/web-cache` gives a running server's counts as JSON: `hosts` (each with `hits`, `rechecked`, `misses`, `failed`, `cacheBytes`, `networkBytes`) and `shared` (`SharedCounts` in `scripts/dev/webCache/report.ts`, or null). The start line says whether the folder is the default or set, the limit and the size used.

The folder is `%LOCALAPPDATA%\tc3d-web-cache` on Windows and `~/Library/Caches/tc3d-web-cache` on a Mac; `TC3D_WEB_CACHE_DIR` names another. It must lie outside the repository and every folder the server serves, or the server refuses to start. The limit is 20 GB (`TC3D_WEB_CACHE_MAX_GB`), what was used longest ago goes first, and the disk is left at least 10 GB free. Deleting the folder empties the cache.

`TC3D_WEB_CACHE=off` runs without it. Each builder has its own folder.

The builders can also read and fill the PC's folder, through a service on the PC (`scripts/dev/webCache/shared/`). `TC3D_WEB_CACHE_URL` on a builder names it as `http://<the PC's tailnet address>:<port>`; anything but a tailnet address stops the server from starting. A run looks in its own folder first and keeps there what the service gives, and it uploads what it downloads in the background.

A service that does not answer, is slow, refuses the caller, has a clock too far from this machine's, speaks another version or is not this service is left for the rest of the run, with one warning, and the run goes on with its own folder.

The service listens on the PC's tailnet address, port 48765 unless `-Port` says otherwise. The builders' addresses, listed with `-Allow`, may read and write; the PC itself may only ask for the status, and a web page is refused. A scheduled task starts it at sign-in and starts it again if it ends. Its log is `service.log` in `%LOCALAPPDATA%\tc3d-web-cache-service`.

`pwsh -NoProfile -File scripts/dev/webCache/shared/register.ps1 -Address <the PC's tailnet address> -Allow <the builders' addresses>` on the PC puts it in place and renews it. It runs a copy of the files, so a change reaches the service only through this script, from a commit on `main`. A file the service comes to import goes into `files` in `shared/package.json`.

`-WhatIf` changes nothing and says what would happen. `-Remove` takes away the task and the copy, and leaves the log and the cache folder. On an error or Ctrl+C before the new service answers, the script goes back to the old one and prints what is there now; with no old service, a new task already registered stays.

A development page on this machine removes the tile service worker and its tiles, but one an earlier page registered may still serve the first load. Judge what the cache does after a reload.
Source: scripts/dev/webCache/; src/renderer/utils/webCacheShim.ts; src/renderer/main.tsx. Seen: documented.

### Take app stills with the tracked script
<!-- rule: app-stills-script scope: project -->

Stills of the running app come from `scripts/dev/stills/shoot.ts`, which reads a small JSON plan (`scripts/dev/stills/plans/example.json`; the fields are in `scripts/dev/stills/plan.ts`), starts its own dev server and headless browser (`session.ts`, whose page functions are in `page.ts`) and stops them. It runs on the Windows gate builder:

`pwsh -NoProfile -File scripts/dev/gate-with-ion-token.ps1 --log <log> --timeout 1200 --slot heavy -- pnpm exec node scripts/dev/stills/shoot.ts <plan.json> [--only <view>,<view>] [--out <folder>]`

A run on this PC goes through `tools/gate.ps1 run` with `--local` and a `--reason`.

The pictures and `report.json` come back to `.tmp/routed/stills/<plan name>/` unless `--out` names another folder; the selected views' old pictures and the old report are deleted first.

The browser is the newest Playwright headless shell (under `PLAYWRIGHT_BROWSERS_PATH`, else `%LOCALAPPDATA%\ms-playwright`), then the newest Chromium under `PLAYWRIGHT_BROWSERS_PATH`, then Edge. One that does not start is named on stderr and the next is tried.

`TC3D_BROWSER=<exe>` names the only browser to use, with no fallback. The run prints the browser it used, and `report.json` holds it as `browser`. Timings taken on Edge cannot be compared with timings from the shell, so a comparison stays on one browser: set `TC3D_BROWSER` for both runs.

Each view stands alone: settings and weather go back to the start-up state before it, and a `weather` block replaces the real weather whole (`thunderstorm: true` in it reports a thunderstorm, and `blowingSnow: "drifting"` or `"blowing"` drifting or blowing snow).

The ground is held as wet as the view's rain keeps it, or at the view's `wetness` (0 to 1). The picture waits for tiles, buildings, the test aircraft and the fog, and the camera and the canvas size are checked. A view that fails or never settles, or an uncaught error in the page, makes the run exit 1.

Snow and water on the ground are held too, so the live reports never show: at the view's `ground` block (`waterMm`, `depthMm`, `isLoose`, `wetness`, `standingMm`, all required), or bare and dry without one. `standingMm` is drawn as pools on wet ground; how wet it is comes from the view's rain or `wetness`, not from `ground.wetness`.

No field of view carries over: a camera given by its place (`lat`, `lon`, `heightM`) takes no `fov`, and its view starts at 60 degrees whatever the view before it had. To zoom it, give that view `"prepare": "window.__tc3d.camera.set({ fov: 15 });"` and `"waitMs": 3000`.

The first view of a run can be taken with CesiumJS's default sky light still on the models. When the light on models is what is judged, put a view ahead of the ones that count.

Loading an airport sets the clock back, so a `prepare` script or a driven check sets the time after the airport has loaded.

Edit no file of the tree while a routed run of it is going: wait until the run has ended.

`weatherStage.set({ camera: null })` releases a held camera but does not move it back. A check that returns to the cab sets the viewport store's position offsets.

`--cost` reads what a view costs in graphics time. It is a timing run that needs this PC, so it runs here (`--slot critical --alone --local` with a `--reason`) through `tools/gate.ps1 run`, not the token launcher: the script refuses `--cost` on a builder or with `TC3D_ION_TOKEN` set.

The token reaches only the script and its dev server, never the browser, git, a log, the report or a picture. Any other child process that the script or the dev server starts takes its environment from `withoutIonToken` (`scripts/dev/childEnv.ts`).
Source: scripts/dev/stills/shoot.ts; scripts/dev/stills/plan.ts; scripts/dev/stills/session.ts; scripts/dev/stills/page.ts; scripts/dev/childEnv.ts; scripts/dev/gate-with-ion-token.ps1. Seen: documented.

### Film a take with the tracked script
<!-- rule: app-film-script scope: project -->

A video take of the running app comes from `scripts/dev/film/film.ts`, which reads a JSON shot list (`scripts/dev/film/plans/example.json`; the fields are in `scripts/dev/film/filmPlan.ts`) and films its takes in its own headless browser, from an optimized build of the working tree that it makes first:

`pnpm exec node scripts/dev/film/film.ts <plan.json> [--only <take>,<take>] [--out <folder>] [--render <30|60>] [--pictures] [--dev-server] [--port <n>]`

That build is a release's in all but the test hook, which `TC3D_DEV_TOOLS=1` leaves in (`scripts/dev/devTools.ts`), and the web cache (web-download-cache); it goes to a folder of its own under `.tmp/tools-build/`, never to `dist/`, and is refused in CI, beside a signing variable and under Tauri. `--dev-server` films from a dev server instead.

`--pictures` takes pictures of each take's start, middle and end instead of running it. The output, with `takes.json`, goes to `.tmp/routed/film/<plan name>/` unless `--out` names another folder.

A take holds a stills view's fields, `seconds`, a `path` (`from` and `to` poses, an `ease` of `linear` or `smooth`, an optional `aim` point that sets heading and pitch), and optionally `clock` (hours run over the take), `cues` (JavaScript run in the page at a time `at`) and `rehearse` (one unmarked run first, so that what the path passes is loaded). A `camera`, a secret setting or `camera.enableAutoAirportSwitch` refuses the plan.

A take without a `ground` block holds the snow and water the app had when the film started, or bare, dry ground where it had no state.

A take with `replay` (`{"file": "<path from the repo's root>", "fromSeconds": <0 or more>}`) shows that replay through the app's own import and moves it frame by frame like the clock. The run refuses before it starts an absolute path, an unreadable file, a version other than 2, no timed samples, and a take that runs past the replay's end.

A replay starts and ends where the app plays it: for an aircraft with `lagTrack` and `drawnTrack`, at the times of their points, else at its samples' observed times.

**`--render` makes the clip itself, frame by frame,** at 30 or 60 frames a second on any machine, however slow. The page gets a clock of its own (`filmClock.ts`: `performance.now`, `Date`, frames, timers, CSS animations), held and stepped once a frame; a frame counts only once terrain, tiles, models and their textures have loaded. The result is an H.264 `<take>.mp4` beside `takes.json`.

`--render` can draw one frame several times at one clock time, until what it shows has loaded, so whatever advances per draw and not by time jumps in the clip.

Network answers, workers, GIFs and videos still run on real time. The size must be even in both directions, and no inset may be open. Before every take the script has CesiumJS work out the light on models anew, since one early render had a darker cab than the others.

Without `--render` the camera and the clock are driven inside the page on each drawn frame, in real time. A magenta slate then comes up before and after each take, `takes.json` holds the marks, and the script records nothing; recording is a separate tool.

Code in a plan (`prepare`, `cues`) reaches the app through `window.__tc3d.stores` and `window.__tc3d.helpers`: an optimized build has no source paths to import, and only `--dev-server` and `--port` do.

Cues carry whatever the script does not know (visibility, `window.__tc3d.lightning.trigger`, following), and one calls `window.__film.releaseCamera()` when the app's own camera takes over.

`--port` attaches to a running development build and never starts, resizes or closes it; its window must be at the plan's `size`.

The run then gives the app back as it was, which takes about 10 to 15 s. What could not be given back is named on stderr, and a second Ctrl+C skips the put-back. What a cue changes beyond settings (the datablock settings included), weather, views, the camera hold, the wet ground and the ground-snow hold (a replay the cue itself opens, the lightning clock) is the cue's own to put back.

A take with `replay` clears the traffic an attached app has recorded and any replay open in it, which cannot be given back; the run says so before it starts.

On the Windows gate builder it runs through the same launcher as stills (app-stills-script), with this command after the `--`.
Source: scripts/dev/film/film.ts; scripts/dev/film/filmPlan.ts; scripts/dev/film/filmApp.ts; scripts/dev/film/filmPage.ts; scripts/dev/film/filmTake.ts; scripts/dev/film/filmReplay.ts; scripts/dev/film/filmClock.ts; scripts/dev/film/filmRender.ts; scripts/dev/film/filmBuild.ts; scripts/dev/devTools.ts. Seen: documented.

### Cut the showcase video with the tracked script
<!-- rule: app-cut-script scope: project -->

The video made from filmed takes comes from `scripts/dev/film/cut/cut.ts`, which reads a JSON cut list (`scripts/dev/film/cut/showcase.json`; the fields are in `scripts/dev/film/cut/cutPlan.ts`) holding every text and time, and joins the takes with `ffmpeg` into one video with captions, a pointer, a clock, an end card and music:

`pnpm exec node scripts/dev/film/cut/cut.ts <cut.json> [--takes <folder>] [--out <folder>]`

On the Windows gate builder it runs as `pwsh -NoProfile -File tools/gate.ps1 run --log <log> --timeout 3000 --slot heavy --os windows -- <command>`, so every input, the music included, lies under `.tmp/routed/`.

The takes folder, `.tmp/routed/film/showcase/` unless `--takes` names another, holds what `film.ts` wrote. A take with no clip is filled with a slow push over its `--pictures` test picture and is named on the console and in the report.

A clip must be as long as `clipLeadSeconds`, the part's `seconds` and `clipTailSeconds` together, less `SHORT_FRAMES` (`cutPlan.ts`), or the cut refuses it as an older, shorter take. A part's `hold` may run into the tail, and raises the need only where it is longer than the tail.

The output folder, `.tmp/routed/film/showcase-cut/` unless `--out` names another, gets `showcase.mp4`, the contact sheet `showcase-sheet.jpg`, `titles.ass` and `cut-report.json`.
Source: scripts/dev/film/cut/cut.ts; scripts/dev/film/cut/cutPlan.ts; scripts/dev/film/cut/cutGraph.ts; scripts/dev/film/cut/cutTitles.ts; scripts/dev/film/cut/cutSound.ts. Seen: documented.

### Trial a CesiumJS shader change from a stills plan
<!-- rule: shader-trial-in-page scope: project -->

A plan's `prepare` script can swap globe shader text through `globe._surfaceShaderSet` and read exact floats back with `floatBitsToUint`. A changed built-in function needs a changed source text too, or the cached shader is used.

A post-process stage's shader is swapped by setting its `_fragmentShader`, then destroying and clearing its `_command`. Try a new loop first with `--use-angle=d3d11-warp` in place of `--use-angle=d3d11` (`APP_FLAGS` in `scripts/dev/stills/browser.ts`), where a runaway loop cannot reset a real card.

`isnan()` in a shader is compiled away on ANGLE D3D11; test the bits instead.

A `prepare` script hands numbers back through `console.warn`, which lands in `report.json` (up to 2,000 characters a line and 100 lines a view).

After `invalidateAllTiles` with a still camera, set `scene._globeHeightDirty = true` in each frame until the tiles are back, or CesiumJS may take the camera to be underground and draw a black sky.
Source: scripts/dev/stills/shoot.ts; ShaderSource.getCacheKey in @cesium/engine. Seen: 1.

### Compare builds with the compare script
<!-- rule: compare-builds-script scope: project -->

`scripts/dev/stills/compare.ts` takes the same views in several builds and joins them into one picture per view, the builds side by side with each build's label above its part and the view's caption below. The release views are in `scripts/dev/stills/plans/release.json`.

`pnpm exec node scripts/dev/stills/compare.ts <plan.json> --builds <label>=<tree>,... [--take <label>] [--only <view>,...] [--out <folder>]`

`--builds` names each build and the tree it is served from, in the order the parts stand; a release's labels are its versions. `--take` takes one build of that list, `--only` takes some views and `--out` names the output folder. Without `--take` every listed build is taken and joined.

A view's `since` names the first build in `--builds` that has it, and earlier builds do not take it. A `since` that names no listed build refuses the plan.

The output folder is `.tmp/routed/release-stills/`, or `.tmp/routed/release-stills/<label>/` with `--take`, unless `--out` names another. It holds `<view>--<label>.png` per picture, `report.json` and, once joined, `<view>.png`. A run first removes the old report and the selected views' old pictures; a full run also removes each build's `<label>/report.json`.

A view here takes no `prepare`, `wetness` or any other field of `plan.ts` that `compare.ts` does not name (the run refuses it as an unknown field), and it is always drawn in the 3D view. Take such views, and top-down ones, with `shoot.ts`.

Every build is served with its own Vite and this repo's dev API, so each tree needs `pnpm install`. Live traffic and weather are blocked, the page's date comes from the plan, and a build's dev server with no Cesium ion token stops that build.

On the Windows gate builder, take each build by itself. Make a worktree of its tag, copy `scripts/dev` of this repo to `<tag tree>/.tmp/routed/stills-tool/dev` and `scripts/scenery/publish/version.ts`, which the dev API imports, to `<tag tree>/.tmp/routed/stills-tool/scenery/publish/`, and run from this repo, with the paths after `--` read from the tag tree:

`pwsh -NoProfile -File scripts/dev/gate-with-ion-token.ps1 --cd <tag tree> --log <log> --timeout 1200 --slot heavy --os windows -- pnpm exec node .tmp/routed/stills-tool/dev/stills/compare.ts .tmp/routed/stills-tool/dev/stills/plans/release.json --builds <label>=.,<label>=.,<label>=. --take <label>`

Give every run the same plan file and the same list of labels. Copy each run's output folder from its tag tree to `<folder>/<label>/`, then join them on this PC with `pnpm exec node scripts/dev/stills/compare.ts --join <folder>`, which writes `<view>.png` and one merged `report.json` into `<folder>`. Reports of another plan, date or list of builds are refused.

The run and `--join` exit 1 when any picture has a problem (not taken, not settled, or the page not holding what the plan asks for) or an uncaught error of the page; `report.json` lists them per picture as `problems` and `thrown`.

A part of a view that a build does not have (a setting, a store, an airport's official scenery) is drawn without, listed as `missing` in `report.json`, and does not fail the run.
A build without `cesium.buildings3D` reads `cesium.show3DBuildings`, so a view that such a build takes gives both keys (`release.json` does), and each build lists the key it lacks as `missing`.
Source: scripts/dev/stills/compare.ts; scripts/dev/stills/serveTag.ts; scripts/dev/stills/plans/release.json. Seen: documented.

### Launch in the background with the debug port, start when the hook answers, and stop what you started
<!-- rule: launch-isolated-lifecycle -->

The agent may start the dev app itself, in the background, with `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9222'` (`pnpm --dir <tree> run dev -- --agent`, or `pnpm run dev:vnas -- --agent` the same way), and must stop it when finished. Name the tree with `--dir`: a Bash or PowerShell tool shell's working folder resets to the main checkout between calls, which once launched the main checkout's app instead of the worktree's.

Before this, app checks were listed in the plan as "Human: the user runs pnpm run dev"; the CDP attach turned them into agent-run "App check (tauri-app MCP)" lines. The app is ready when `window.__tc3d` exists on the attached page (the hook installs once the Cesium viewer exists), not when the process starts.

The app is single-instance, so a second launch only focuses the first window, and the debugging port is fixed: one driving agent at a time, and an app the user already had running is left alone.

In another project the driver server enforces that lock itself, at every site that launches, stops, adopts after a driver restart, first attaches to or drives the app, rather than leaving it to each agent's care. Not met here: nothing in the third-party `tauri-app` server or `pnpm run dev -- --agent` refuses a second driving agent, so each agent checks that port 9222 is free before it launches.

Isolated app data is not met yet: the dev build's own identifier (`com.towercab.viewer.dev`) keeps it apart from an installed release, but a driven run reads and writes the developer's own dev settings, bookmarks and WebView2 storage.

The rule is to point the app's data folder at a scratch folder the caller names, with no default, through an environment variable the app honours, and to write what the session needs into that folder's settings before the launch, so the developer's own data stays untouched.

Give driving tools absolute paths. In another project a driver server resolved relative paths against its own checkout, so screenshots landed in the main checkout and the wrong build was launched; its launch and log tools now refuse a relative path. The Playwright servers are third-party, so here the care stays with the agent: their run-code tool reads a script file only under `X:\dev\towercab-3d`, so a worktree session copies its script there first.

A stop has two traps. `CloseMainWindow()` cannot find a hidden window, so close a hidden agent app with `PostMessage(hwnd, WM_CLOSE)` or stop its process tree. And without `--agent` the window-state plugin saves the window's visible flag, so closing a window hidden with `SW_HIDE` makes the next launch start hidden: show it (`SW_SHOWNOACTIVATE`) before closing. With `--agent` no show step is needed, since the plugin does not save that window (see hidden-window-keeps-rendering).

Stop a server or browser by the process id recorded when it was started, never by matching a path or command line: agents working side by side share the session's scratch folder and the same tools, so a match by path also stops another agent's run.
Source: CLAUDE.md@10da63e "E2E testing via Playwright MCP" and "vNAS Integration"; docs/agents/orchestrator.md "App checks"; commit b39260a (plan wave lines rewritten from "Human:" to "App check"); `useAgentHarness` in src/renderer/hooks/useAgentHarness.ts; the single-instance plugin in `run()` in src-tauri/src/lib.rs; `identifier` in src-tauri/tauri.dev.conf.json; `get_global_settings_file` in src-tauri/src/settings.rs; docs/plans/canvases/tc3d-218-part-height/RECIPE.md. Seen: documented.

### Build before launch, and build before stopping on a restart
<!-- rule: build-before-launch -->

A launch builds what is stale before the app starts, and a red build refuses the launch. `pnpm run dev` does this for a launch: `scripts/shipping/build/dev-wrapper.js` rebuilds the frontend when a file under `src/renderer` or a build config is newer than `dist/index.html` (or the build mode changed), builds the model converter when it is missing, and exits non-zero on a failed build; `tauri dev` then compiles the Rust side before it opens a window.

Staleness is judged from what the output was built from, not from time alone: in another project a stamp held the output's size and write time and a hash of the tracked sources' paths, sizes and times, so an output another tool copied over still rebuilt and a non-compile change did not rebuild every run.

Under a red build, the startup errors a missing or stale build causes are symptoms: the result reports the build's own errors as the cause. A project can route the build through its own wrapper (here `tools/gate.ps1`).

A restart is not covered yet: the documented route stops the app and runs `pnpm run dev` again, so a red build leaves no app running at all. The rule is build first, then stop, then launch, so a red build leaves the old app running and its errors are read while it still runs.
Source: `needsRebuild()` and the frontend and converter build steps in scripts/shipping/build/dev-wrapper.js; CLAUDE.md@10da63e "E2E testing via Playwright MCP"; another project's decision record and changelog fixes. Seen: 0 here (seeded from godot-mcp).

### Test a real restart on a debug exe that carries the page
<!-- rule: restart-needs-bundled-page scope: project -->

A restart cannot be tested in a dev run: its page server ends with the app, so the restarted app has no page to load. Build a debug exe with the page inside it, routed to the gate builder: `pnpm exec tauri build --debug --no-bundle --config src-tauri/tauri.dev.conf.json --config src-tauri/tauri.agent.conf.json`.

`window.__tc3d` is missing in such an exe, since its frontend is a production build, so drive it through the page itself over CDP. Launch it with the debugging port in `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` and `TC3D_AGENT_RUN=1`, which the restarted app inherits. The restarted app is a new process, so the process id recorded at launch no longer names it.

Every start of the exe registers the `tc3d:` links to it, so the links open that build until another one starts and registers them.
Source: `restart_app`, `window_state_plugin` and the `register_all` call in src-tauri/src/lib.rs; the `import.meta.env.DEV` gate in src/renderer/hooks/useAgentHarness.ts; `build` in src-tauri/tauri.conf.json. Seen: measured.

### Start the app quiet and out of the user's way, set at window creation
<!-- rule: quiet-by-default -->

A default driving run should be unfocused, out of sight, click-through, silent and frame-capped, with a visible run only when the user wants to watch. This is met for agent runs: `pnpm run dev -- --agent` creates the window hidden and unfocused and keeps it frame-capped (see hidden-window-keeps-rendering). Sound is not handled yet.

Without `--agent`, `pnpm run dev` opens the window visible and focused on the user's desktop at 1600x900 (the `windows` entry in `src-tauri/tauri.conf.json` sets neither `focus` nor `visible`, and the window-state plugin restores the saved window with `show()` then `set_focus()`), so a visible run still starts with "hands off".

`--agent` adds `--config src-tauri/tauri.agent.conf.json` (the window entry with `visible: false, focus: false`; Tauri merges `--config` files in order) and sets `TC3D_AGENT_RUN=1`, which in debug builds keeps the window-state plugin off the main window (`window_state_plugin()` in `src-tauri/src/lib.rs`).

Each part has to be set when the window is created, because later is too late: measured in another project, Windows shows a new window about 0.9 s after start, before any app code runs, and clamps an off-screen initial position onto the primary screen, and un-focusing a window created focused did not give the focus back.

Showing a window without activating it still leaves it activatable: when the window in front of it is minimised, Windows hands the foreground to the next window in Z order, which can be the app, and only the `WS_EX_NOACTIVATE` style stops that; a window launched from a process that holds the foreground right (an agent's shell under the user's focused app) also paints above every window, so it goes to the bottom of the Z order before its first show.

Turn sound off through the platform rather than the app's own mute, so the mute stays testable and nothing leaks into saved settings, and cap the frame rate: a hidden window in another project kept VSync and drew at the monitor's 239 Hz.

With the screen asleep, a hidden window's VSync present blocked for hundreds of ms a frame (also measured in another project), so a quiet run turns VSync off and caps the rate. Out of sight must still render; the host already passes `--disable-renderer-backgrounding` and `--disable-backgrounding-occluded-windows` among its WebView2 flags.
Other ways out of sight, used in other projects: a hidden desktop the driver creates (`CreateProcessW` with `lpDesktop`), where screenshots, input and recording all work, and DWM cloaking set before the first show, with the app exiting when the cloak fails.

Keep real input out by the window never receiving it, not by swallowing it: an always-on swallow missed handlers that run before it and killed input the app synthesises itself.
Source: the `app.windows` entry in src-tauri/tauri.conf.json; `set_webview2_args` in src-tauri/src/lib.rs; CLAUDE.md@10da63e "E2E testing via Playwright MCP"; other projects' decision records and window timings measured with a 5 ms poller; Windows docs for WS_EX_NOACTIVATE. Seen: 0 here (seeded from godot-mcp, yaat).

### A hidden desktop window keeps rendering: launch with --agent and drive it over CDP
<!-- rule: hidden-window-keeps-rendering scope: project -->

The desktop dev app keeps drawing at its frame cap (60 fps measured; `__tc3d.perf().window.frameInterval` median about 17 ms) while its window is hidden: created hidden by `--agent`, hidden with `ShowWindow(hwnd, SW_HIDE)`, minimized, moved off-screen past every monitor, or covered.

Recipe: launch with `$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9222'; pnpm --dir <tree> run dev -- --agent`, drive over CDP and never call `page.bringToFront()`.

Measured over 4023 samples at 10 ms from launch to the end of the run, the window was never visible and never foreground; `frameInterval` median 16.70 ms, p95 17.10 at KOAK; CDP screenshots and input worked; the saved `.window-state.json` was byte-identical afterwards. Close it with `PostMessage(hwnd, WM_CLOSE)` or by stopping its process tree: `CloseMainWindow()` cannot find a hidden window. No show-before-close step is needed.

The rest of this rule is for hiding a window launched without `--agent`.

`document.visibilityState` stays `visible`, 100 ms timers keep pace, and CDP screenshots and CDP input (click, Escape) work without showing or focusing the window. No extra WebView2 flag is needed: the app already passes `--disable-renderer-backgrounding --disable-backgrounding-occluded-windows` (`set_webview2_args` in `src-tauri/src/lib.rs`) and wry never tells WebView2 the window is hidden; `--disable-features=CalculateNativeWinOcclusion` made no difference.

Use `SW_HIDE` (0): it is the only state with nothing on screen and no taskbar button. Recipe without `--agent`:
1. Check ports 9222 and 5173 are free.
2. Start a background poller (PowerShell) that finds the app's window and sends `ShowWindow(hwnd, SW_HIDE)` the moment it is visible. Find it by process, not by title alone: take the processes whose `Path` is under this tree's `src-tauri\target\`, enumerate the top-level windows (`EnumWindows`, `GetWindowThreadProcessId` equal to the process id, `GetWindow(hwnd, GW_OWNER)` null) and take the one whose `GetWindowText` starts with `TowerCab`.

   Import `user32.dll` through `Add-Type` (`EnumWindows`, `GetWindowThreadProcessId`, `GetWindow`, `GetWindowText`, `IsWindowVisible`, `ShowWindow`).
3. Launch with `$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9222'; pnpm run dev`.
4. Drive over CDP and never call `page.bringToFront()`.
5. Before closing, `ShowWindow(hwnd, SW_SHOWNOACTIVATE)` (4) then `CloseMainWindow()`: the window-state plugin saves the visible flag, so closing while hidden makes the next launch start hidden.

The other `ShowWindow` states, if a run wants one: `SW_SHOWMINNOACTIVE` (7) minimizes without activating; `SetWindowPos(hwnd, 0, x, y, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE)` with `x` past the virtual screen's right edge (`GetSystemMetrics` `SM_XVIRTUALSCREEN` 76 plus `SM_CXVIRTUALSCREEN` 78) moves it off-screen.

Make the process per-monitor DPI aware first (`SetProcessDpiAwarenessContext(-4)`) so rectangles are physical pixels. Save `GetWindowPlacement` before moving it, and restore it afterwards.

Without `--agent` this still needs "hands off" at launch: the window shows for a moment and can take the keyboard focus (3.9 s measured) until the poller hides it, because the window-state plugin restores the saved window with `show()` then `set_focus()`.

Wall time to budget: a fresh worktree takes about 5 minutes to set up (`pnpm install` 11 s, `vite:build` 31 s, a cold cargo build about 220 s through the gate); a launch to a responding `__tc3d` with KOAK selected takes 32 to 64 s.

This is the opposite of headless Edge over raw CDP, which needs `page.bringToFront()` to render (see headless-edge-quirks).
Source: spike TC3D-244 measurements; `set_webview2_args` in src-tauri/src/lib.rs; the spike's Win32 helper (FindWindow by process, ShowWindow constants) now described here. Seen: spike TC3D-244.

### Say "hands off" before driving the user's window
<!-- rule: say-hands-off-first -->

Tell the user "hands off" before driving the app window: the app runs on the user's own desktop and any mouse or keyboard input from them breaks a run. The orchestrator overlay's App checks (`docs/agents/orchestrator.md`) repeat it for every visible run.

A run the user's input cannot reach needs no warning: a `--agent` launch never shows or focuses the window (see quiet-by-default, hidden-window-keeps-rendering). A launch without `--agent` shows the window and can take the focus, so the warning stands until it is hidden; a launch that shows the window even briefly before hiding it still needs the warning.

Real OS input (`SendInput`, SendKeys) is where it bites: in another project a field's value gained stray letters in front of it because the user was typing during the run. CDP input never goes through the OS, but posted input is not fully out of reach either, since a UI framework may read Shift and Ctrl from the real keyboard (Avalonia does; it matters for CRC through the yaat client driver).
Source: CLAUDE.md@10da63e "E2E testing via Playwright MCP"; docs/agents/orchestrator.md "App checks"; commit b39260a (Wave 1 friction list). Seen: Wave 1 run (2026-09-27).

### Project world points to the page CSS pixels the input tools take, and judge visibility by that projection
<!-- rule: one-coordinate-space -->

Finding an object on screen took hand-written `Vector3.Project` math in Wave 1. The hook's `project(lat, lon, heightM)` returns a page CSS-pixel point (Cesium window coordinates offset by the canvas's `getBoundingClientRect()`), which feeds `browser_click` and friends directly, or null when the point cannot be projected.

Return the coordinates the input tool consumes, in the space it consumes them, not engine-local ones. Judge whether something is on screen by that projection and the pixels there, not by an engine's own visibility test: one reported the on-screen tower as not visible during Wave 1, so such a test is no evidence of visibility.

Read a label's place from `labelBounds` in `useDatablockPositionStore`, the boxes drawn on the last frame, in CSS pixels from the Cesium canvas's top-left (add the canvas's `getBoundingClientRect()` for page pixels). `window.__tc3d` does not expose this store: import `/stores/datablockPositionStore.ts` by its source path (see hook-over-scraping for the hot-update caveat), in the inset's own frame for an inset's labels.

An inset filters ground aircraft labels by its own mode, which by default shows crucial phases only. Before checking them, set Settings > Traffic & datablocks > Inset ground datablocks to All ground aircraft in the main window.
Source: `labelBounds` in src/renderer/stores/datablockPositionStore.ts; `publishClickAreas` in src/renderer/hooks/useDatablockLayer.ts; the ground label mode filter in src/renderer/hooks/useCesiumLabels.ts; `project` in src/renderer/hooks/useAgentHarness.ts; `AgentHarness.project` in src/renderer/types/harness.ts; CLAUDE.md@10da63e "E2E testing via Playwright MCP"; commit b39260a (MAIN.md friction list). Seen: Wave 1 run.

### Judge an action by its effect: read the value back
<!-- rule: check-action-effects -->

A tool that reported success is not proof the action worked. In another project a set-text call reported success on a folder box that reverted the path, and two save confirmations stacked up unseen while the agent concluded "save did nothing".

After an input, read the result back before judging it: the store value through `window.__tc3d.stores` or `camera.get()`, and a fresh accessibility snapshot for any dialog or panel the action may have opened. A target that vanished because the action closed it may be success. Not met: the driving notes and the app-check step do not ask for the read-back yet.

What a shader is being given is read from the stage itself: each pass of the weather stage (a composite in `viewer.scene.postProcessStages`) holds its uniforms in `_actualUniforms`. A function uniform sits there as the function, so call it, and copy the numbers out, since it may return a reused object.
Source: CLAUDE.md@10da63e "E2E testing via Playwright MCP"; docs/agents/orchestrator.md "App checks"; another project's driving friction log over three sessions. Seen: 0 here (seeded from yaat).

### Repeat a clear or reload at least twice in one page load
<!-- rule: repeat-clear-and-reload -->

A check of an action that clears or reloads something repeats the action at least twice in one page load, since the first press after a fresh load can pass while the second fails.

With flattening on, the first Clear terrain cache press drew 73 tiles and the second drew 0: the root tiles were loaded before the state that breaks them existed.
Source: `createFlatteningTerrainProvider` in src/renderer/terrain/FlatteningTerrainProvider.ts; `clearTerrainCache` in src/renderer/utils/terrainCache.ts; TC3D-591. Seen: 1 here.

### Wait on a condition after every action, never a sleep, and batch fixed sequences
<!-- rule: wait-for-conditions -->

After each action, wait for one condition that names the effect (a store value, a hook value, an element), polled inside the app, with a timeout that returns the last value seen rather than an error; never a fixed sleep. Not met: the hook has no wait primitive, so a run has only Playwright's `browser_wait_for` and the measured ~10 s airport-switch stall.

In another project, without such waits, hitting a given simulated second depended on tool-call latency, and a hand-written runner carried hard-coded 500 ms, 3000 ms and 8000 ms sleeps. Wait on the value needed, not "not empty" (a placeholder holds too early), and since timeouts stretch under load, hold for app time by counting the app's own frames, never by a timeout.

A wait on the app's output is checked outside the page, from the unified log (see unified-log-tail), so it works while the page is paused, and it starts from a point taken before the action (the log's length then), so a line written just before the wait still counts. Not met either: nothing waits on the log yet, so a run reads it after the fact.

A fixed sequence goes through one call, so nothing goes stale between round trips: one `browser_evaluate` or `browser_run_code_unsafe` call can run several hook calls with their waits.
Source: `AgentHarness` in src/renderer/types/harness.ts; CLAUDE.md@10da63e "E2E testing via Playwright MCP"; other projects' wait and batch tools and a driving friction log. Seen: 0 here (seeded from godot-mcp, yaat).

### Wait out heavy transitions before reading state
<!-- rule: wait-after-heavy-transition -->

An airport switch stalls page timers for about 10 s; wait before reading state, or the reads describe the old scene or a half-loaded one. The number is a measured stall from the Wave 1 run, not a settle time the app guarantees.

A pick from the globe flies to the airport too, for `AIRPORT_FLYTO_DURATION` (5 s): wait for `stores.viewport.getState().mainFlight === null` before setting or reading the camera. A run that needs no flight calls `stores.airport.getState().selectAirport(icao, { atOnce: true })`.

After a resize of the window or a viewport, let about 20 frames render before taking a still: the buffers are remade and the first frames after it show the old size or a half-built picture.
Source: CLAUDE.md@10da63e "E2E testing via Playwright MCP"; commit b39260a. Seen: Wave 1 run.

### Read and set state through the hook, never by scraping text, timed key presses or hashed module URLs
<!-- rule: hook-over-scraping -->

Before the hook existed, the Wave 1 run read the camera heading by scraping the `HDG` status-bar text and aimed the camera with timed arrow-key presses in a loop, which is slow and imprecise. The fix was a dev-only `camera.get()` / `camera.set({ heading, pitch, fov })` / `lookAt(lat, lon, altFt)` over the same store the UI uses. When a driving run needs a value the UI only renders as text, or a pose it can only reach by holding keys, that is a missing hook call, not a scripting problem.

Do not reach app internals by their bundler-hashed module URL either. In Wave 1 an engine object was reachable only by `import()` of its module at the exact Vite URL including `?v=<hash>`; the hash changes on every dependency re-optimize, and `performance.getEntriesByType('resource')` caps at 250 entries, so the URL had to be dug out of the console log each time.

Put live engine objects on the hook instead. (Importing a source module by its dev-server source path, such as `/stores/vatsimStore.ts`, is stable and is still the documented way to start VATSIM polling in the frontend-only browser.)

That holds only until a hot update. After Vite hot-reloads a module, a store imported by its source path can be a second, empty copy that the app does not use, so reads look blank and writes do nothing: restart the dev server after an edit, or go through `window.__tc3d.stores`.
Source: commit b39260a (docs/plans/MAIN.md Wave 1 friction list, the `import()` item); `stores` and `camera` in src/renderer/hooks/useAgentHarness.ts; CLAUDE.md@10da63e "E2E testing via Playwright MCP". Seen: Wave 1 run; led to commit 20ccd0b.

### Read and change settings through the registry handle
<!-- rule: settings-through-handle scope: project -->

To read, change or reset a setting the registry holds, use `window.__tc3d.settings` (`list()`, `get(id)`, `set(id, value, view?)`, `reset(id)`) in place of `stores.settings`: it covers device and shared settings, checks each value against its control, and reports a secret's value as null. Use the stores for what the registry does not list, such as what a custom panel holds.

`set` takes `view` `'inset'` for the inset half of a Main view/Insets pair; a slider whose min and step are whole takes whole numbers only. `set` and `reset` throw when a value is refused or cannot be saved. An entry's `blockedReason` says why a set value does nothing at the moment.

An inset frame refuses all four calls, so make them in the main window. A remote browser, which the frontend-only and headless pages count as, refuses to set or reset shared and desktop-only settings.
Source: `createSettingsHandle` in src/renderer/components/UI/settings/settingsHandle.ts; `SettingsHandle` in src/renderer/types/harness.ts. Seen: documented.

### Return nothing or a small plain value from an evaluate, never a live engine object
<!-- rule: evaluate-returns-plain-values -->

Playwright copies an evaluate's return value in full, so returning a live engine object (a tileset, the viewer, a scene, a whole store state) makes the page process walk its whole object graph. Write a call that only acts as a block with no `return`, and a call that reads as a small plain object of the values needed.

In the TC3D-376 mock run, `page.evaluate(() => window.__ftWrap())` returned the OSM buildings tileset 12 s after an airport was selected. At KHWD every probe after it timed out, the page process grew from 3.0 to 13.3 GB in about a minute and Edge killed it, while the GPU process stayed flat. At KVNY, with fewer tiles loaded, the same call took 11 s and returned. The same call written as a block returned in 12 ms.

A page that stops answering right after an evaluate is this problem until shown otherwise, not a stuck GPU.
Source: TC3D-384 repro (`.playwright-mcp/ft-init.js`, logs `ft-KHWD.log`, `ft-KOAK.log`). Seen: TC3D-376 mock run, every shot at KHWD, KSMF and KLAX.

### Force rare conditions through a dev-only control, and know what it replaces
<!-- rule: force-conditions-dev-panel -->

Do not wait for real weather to test weather rendering: the dev-only `WeatherDebugPanel` forces rain, snow and cloud layers (cover, base and CB or TCU), and `stores.weather.setState` does the same from `browser_evaluate`. Rain and snow build up over a few seconds, so wait before capturing them. Its Apply replaces all weather, clouds included, so a run that applies rain over an existing overcast loses the clouds.

A value forced with `setState` lasts only until the next METAR refresh writes over it, visibility included: force it again just before the still, and read it back. `stores.weather.getState().setDebugOverriding(true)` keeps refreshes from replacing the cloud layers, precipitation and wind; they still write the METAR and fog density, so visibility is forced again as above.

The fog's colour follows `currentMetar.obscuration` (`'fog'`, `'mist'`, `'haze'`, `'smoke'` or `null`): force it in the same `setState` as `visib`, keeping the rest of `currentMetar`. With weather interpolation on, `interpolatedWeather.obscuration` is read instead. A change eases in, so wait for it to finish before capturing.

A dev-only switch passed at launch turns on dev-only behaviour the normal build hides: `pnpm run dev -- --agent` sets `TC3D_AGENT_RUN=1`, which only debug builds read.
Source: CLAUDE.md@10da63e "E2E testing via Playwright MCP"; docs/plans/rendering-opportunities-design.md "Spike first?" under F1. Seen: Wave 1 run.

### Judge what is drawn from a page screenshot, and pass the app's clock to a hand-made render
<!-- rule: what-capture-misses -->

Rain, snow, the clouds, fog, lightning and wet ground are part of the Cesium frame, so a page screenshot shows them, as it shows the datablocks and leader lines on their own 2D canvas (`.datablock-canvas`). Rain and snow are drawn in the main view and in insets (fewer in a smaller inset), not top-down. The Cesium weather stage is drawn only in a view with a logarithmic depth buffer.

A render check that calls `viewer.scene.render()` to read pixels passes `viewer.clock.currentTime`: with no argument it renders at the wall clock, not the app's fixed clock, so sun and night lighting differ from the screenshot.
Source: `useCesiumPrecipitation` and `useCesiumWeatherStages` in src/renderer/hooks/; CLAUDE.md@10da63e "E2E testing via Playwright MCP". Seen: Wave 1 run.

### CDP emulation overrides last only for the call that sets them
<!-- rule: emulation-per-call -->

CDP `Emulation.*` overrides (for example `Emulation.setDeviceMetricsOverride` with `deviceScaleFactor: 2` to test high-DPI) last only for the `browser_run_code_unsafe` call that sets them. Set the override and take every measurement that depends on it inside that one call.
Source: CLAUDE.md@10da63e "E2E testing via Playwright MCP"; docs/plans/rendering-opportunities-design.md "Spike first?" under F3; commit b39260a. Seen: Wave 1 run (DPR 2 label bug verification).

### Record in app time with marks, and keep every drive replayable
<!-- rule: record-and-replay -->

Nothing here records a drive or replays one; the film script (app-film-script) only marks its takes.

The rule from another project: record on the app's own clock rather than wall time (its fixed-rate movie writer recorded a light scene at about 240 fps of wall time and a heavy one below 60), so gesture durations and waits count clip time; and cut start and stop marks into clips. The marks become MP4 clips when the run ends, keeping only the frames drawn while a tool call ran, so the wall time between agent calls is cut from the clip.

Record injected input on the app's single clock too (merging server-logged gestures with app-logged events put two clocks a round trip apart), streamed in small batches (every 250 ms or 100 events) so a capture survives a crash and replays through the input tool.

A random run draws from a seeded generator that is stable across runtime versions (SplitMix64, not a runtime's own seeded random), so a failing seed replays exactly.
Source: CLAUDE.md@10da63e "E2E testing via Playwright MCP"; commit 8d672dc (MAIN.md "Verification, every wave"); another project's architecture doc and changelog fixes. Seen: 0 here (seeded from godot-mcp).

### Record the window on a steady clock, never minimise it, and mark with the app's clock
<!-- rule: record-steady-never-minimize -->

There is no recorder here yet; the film script (app-film-script) marks each take for one. When the window is recorded: Windows Graphics Capture delivers a frame only when the window redraws (one in 20 s on a static tab in another project), so write frames on the recorder's own steady timer and let ffmpeg stamp each with its arrival time (`-fps_mode vfr`), so a clip whose recorder fell behind still plays in real time, and report the dropped frames at stop.

A minimised window stopped rendering in that project and restoring it took the foreground, so hide a recorded window by DWM cloaking instead (still captured at 30 fps there), never minimise it.

(This app's WebView2 keeps rendering when minimized or `SW_HIDE`-hidden, see hidden-window-keeps-rendering; whether Windows Graphics Capture can record it is not measured.) Each mark stores wall time, clip seconds and the app's own clock read through the hook, because live playback shifted the app's events 1-2 s against the wall clock in that project.
Source: CLAUDE.md@10da63e "E2E testing via Playwright MCP"; another project's recording code and measurements; Windows Graphics Capture and DWM cloaking docs. Seen: 0 here (seeded from yaat).

### Answer file dialogs before the action that opens them
<!-- rule: queue-file-answers -->

The folder and file pickers (`pick_folder` and `pick_files` through the Tauri dialog plugin) open native dialogs outside the webview, so a CDP attach cannot reach them and a run that hits one stops there. In another project posted typing left the native picker empty and real keys were refused because the picker held the foreground.

The rule: while an agent drives a dev build, the app opens no picker; the agent queues one answer (a path or a cancel) per dialog through the hook before the action, each dialog takes the oldest, and one opened on an empty queue fails at once. Not met yet.
Source: `pick_folder` and `pick_files` in src-tauri/src/files.rs; CLAUDE.md@10da63e "E2E testing via Playwright MCP"; another project's driving friction log and dialog-queue tool. Seen: 0 here (seeded from yaat).

### Name what the webview cannot reach, and the shell route for each
<!-- rule: name-out-of-reach-ui -->

A CDP attach reaches only the page. Say so explicitly for each native surface: the tray menu and native file dialogs are out of reach; deep links (`start tc3d://…`), single-instance behaviour and window state are exercised from the shell instead. An agent that does not know this burns turns trying to click a native dialog.

Where the app can avoid opening a native surface while an agent drives it, it does, and the hook answers in its place: a queued file pick for the folder and file pickers (see queue-file-answers, not met yet). A refused surface that still has a working route names that route beside the refusal.

The hook's own gaps are named the same way, each with its route. A setting it cannot change within one run is saved in the settings and the app relaunched: `renderingBackend` and `disabledMods`. A field it does not report is read from a screenshot or the log.

A surface the page's accessibility tree cannot see into (the Cesium canvas) is read with a screenshot and acted on by clicking at the point `window.__tc3d.project` returns. A hook that reads pixels, or gives the box of an aircraft's label, would be better still; `window.__tc3d` has neither yet.
Source: CLAUDE.md@10da63e "E2E testing via Playwright MCP"; `GlobalSettings` in src/renderer/types/settings.ts; `AgentHarness` in src/renderer/types/harness.ts. Seen: documented.

### Read the app's errors from the unified log, not the whole file
<!-- rule: unified-log-tail -->

Launched with a log path (`pnpm run dev -- temp/console.log`, which is resolved relative to `src-tauri/`, not the repo root, or `TOWERCAB_LOG_FILE`), the app writes Rust logs and the webview's console (forwarded through `log_from_frontend`, buffered to 50 lines or 2 s) into one file.

Agents read `temp/console.log` without pulling it all into context, and the app logs a `[Perf]` frame-timing line there only when FPS drops below 50, so a slowdown is diagnosable from the file. Allow for the 2 s flush before concluding a line is absent.
Source: CLAUDE.md@10da63e "Logs"; the usage comment of scripts/shipping/build/dev-wrapper.js; `MAX_BUFFER`, `FLUSH_INTERVAL` and `initFileLogging` in src/renderer/utils/fileLogger.ts; `init_logging` and `log_from_frontend` in src-tauri/src/lib.rs; the `[Perf]` frame-timing log in `CesiumViewer` (src/renderer/components/CesiumViewer/CesiumViewer.tsx); `NOISE_PATTERNS` in scripts/debugging/denoise-logs.cjs. Seen: documented.

### Profile one view at a time, and time a view with traffic in it
<!-- rule: profile-each-window-apart -->

A CPU profile of the page merges every window: the main view and each inset share one page thread, so a hot function shows once for all of them. Before profiling, wrap each window's `requestAnimationFrame` callback in a function with its own name (`main`, `inset 1`), and the time splits by view.

Time a view aimed at traffic. With four insets at Heathrow the same build ran at 55 to 58 fps facing away from the aircraft and 34 to 37 fps facing them. Compare two builds with the same views, the same traffic and the same number of insets. A check of pooled models needs an aircraft that wants `b738.glb` and enough turns to use every slot, and an inset check says whether the inset was opened before or after the traffic came.

For pushback tugs, `node scripts/dev/tugs/pushReplay.ts <flights|twenty> <out.json>` writes made-up pushes as a replay file, and `__tc3d.tugs` and `perf().window.tugUpdate` read them. An imported replay never reaches insets: to give one this traffic, post the file's samples, stamped with the present time as each falls due, through `__tc3d.stores.aircraftTimeline.getState().addObservationBatch` in the main window.

With three or more insets, read `window.__tc3d.insetTurns()` in the main window beside every frame rate: while `on` is true the insets draw by turns, so their rates and the main view's are not those of insets that all draw. It gives `on`, `active` (insets drawing), `fullMs` (the work of a main frame in which all draw, a lower bound on a screen faster than the cap), `mainIntervalMs` and `switches`; it is null in an inset's frame.

`docs/plans/canvases/tc3d-498-measure/measure.mjs` measures the branch with turns against a tree in which every inset always draws; `prepare.mjs` beside it writes the two trees' revisions. Both run from that folder or from a copy under `.tmp/routed/`.

The page thread's time a frame shows a gain that the 60 fps limit hides. It comes from a trace with the category `disabled-by-default-devtools.timeline` (its `RunTask` events) and a `performance.mark` at each main frame.

A timing run may also hold the Windows gate builder alone: `tools/gate.ps1 run --log <log> --slot critical --alone --os windows --reason "<why>" --timeout <at most 600> -- pnpm exec node .tmp/routed/<name>/<script>`. In a shared slot there the same view read twice as slow.

The app's own graphics-time reading (`shoot.ts --cost`, `window.__tc3d.perf()`) is too high on a card with little to do, since it also counts time spent waiting for the page: one view read 4.98 ms where the true figure was 3.3 ms. Queue about 10 ms of dummy drawing before each frame, outside the query, and compare only readings taken that way.

Record the processor load of other programs with every reading: in a scene of 20 ms a frame, each percent of it added about 0.3 ms. Let the two builds alternate within one run, and take the spread between two readings of the same build as the noise.

Two traps for a script that wraps the app: `scene.render` is already replaced on the instance (`utils/cesiumDebugPatch.ts`), so do not skip a scene that has its own; and a count of shown `Cesium.Model`s includes scenery and cab, so count aircraft among the pooled ones. The pushback tugs (`utils/tugPool.ts`) go through `skipUpdateWhileHidden` too, so leave out models loaded from `TUG_MODEL_URLS`.
Source: the inset timings in TC3D-498; the before-and-after timing in TC3D-790; the builder timings in TC3D-806; `AgentHarness.insetTurns` in src/renderer/types/harness.ts; `InsetTurnsState` in src/renderer/utils/insetTurns.ts. Seen: 2.

### Build the hook from a real run's friction list
<!-- rule: friction-log-per-session -->

The harness was specified line by line from the friction the first agent-driven app run hit (hash-pinned imports, scraped heading text, key-press steering, hand-written projection, screenshots missing rain), and those notes first lived only in a gitignored scratch file before being folded into the tracked plan item.

Record driving friction in the plan as it happens (an **add**, so it lands as a TC3D issue), with the tool, what happened against what was needed, and the workaround, and turn each item into a hook call or a documented driving note.
Source: commit b39260a ("fold the Wave 1 MCP friction notes (until now only in a gitignored scratch file) into the harness item"); commit 20ccd0b; CLAUDE.md@10da63e "Plan". Seen: once, led to the harness.

### Headless Edge over raw CDP: bring it to front, drop extensions, leave Vite alone
<!-- rule: headless-edge-quirks scope: project -->

Measured on headless Edge in checks driven over raw CDP (or `playwright-headless`); the stills script's headless shell was not measured for them:
- An agent without the `playwright-headless` tools drives the same pages from Node with the repo's Playwright library.
- Headless Edge renders at 1 fps until `page.bringToFront()` is called (headless only; a hidden desktop window is the opposite, see hidden-window-keeps-rendering).
- Launch it with `--disable-extensions`: even a fresh profile loaded extensions and logged about 88,000 "Unchecked runtime.lastError" lines in two minutes.
- Do not restart Vite while the page is open: its client threw "send was called before connect" about 295,000 times in seven minutes. Close the page first.
- Headless `requestAnimationFrame` runs at about 100 Hz while Cesium renders at 60, so a probe that steps once per frame across `perf()`'s 300-frame window steps on `scene.postRender` instead.
- Stopping the background `pnpm run vite:headless` shell leaves the `vite.js` node process listening on 5174; stop that process too.
- A facade check at the tower eye needs daylight: `updateCesiumSettings({ timeMode: 'fixed', fixedTimeHour: 13 })`.
- Building types and the sun follow the selected airport, so take a before and after pair of buildings with the airport they belong to selected.
- A building part's `cesium#latitude` / `cesium#longitude` are its parent building's, so they do not locate the part.
- To view a building from anywhere, `__tc3d.weatherStage.set({ camera: { lat, lon, heightM, heading, pitch } })` holds the camera there; `set({ camera: null })` releases it.
- Lightning is in the Cesium frame, so a page screenshot shows a flash. In the main window, `__tc3d.lightning.setClock(performance.now())` holds the flash and cloud-drift clock. With a thunderstorm active, `trigger(bearingDeg)` (or `null`) starts a flash that stays at its peak once a frame has run, `state()` reads it back (with a cumulonimbus drawn, the flash may have moved into a storm near that bearing), and `setClock(null)` releases the clock.
- Insets draw the main window's flashes, so trigger and hold them in the main window, which works with it top-down too (its own `state().strength` is then 0). In an inset frame `trigger` throws, `state()` gives the main storm and the strength the inset draws (bearing and next time `null`), and `setClock` holds only that frame's cloud drift.
- Wet ground is in the Cesium frame too. Rain forced with `setState` soaks the ground over about a minute, so `__tc3d.wetGround.hold(1)` sets the wetness at once (0 to 1; `null` returns it to the weather's).
- A second value, `wetGround.hold(1, 12)`, holds the standing water in millimetres (left out or `null`, the reports'), drawn as pools only on wet ground.
- `__tc3d.wetGround.setLook(look)` replaces the strengths (`null` returns to `WET_GROUND_LOOK`), `setSplashes(false)` turns the rain splashes off (on by default), and `state()` reads back the drawn, weather and held wetness, the look, `splashes` and `standingMm` (`drawn`, `weather`, `held`; `weather` is null where no report tells it). A `drawn` of 0 under a held value means wet ground is gated off, as at Low weather quality.
- A set look's `puddles` replaces the shine that otherwise rises with the standing water.
- Snow and water on the ground: `__tc3d.groundSnow.hold(state)` holds a state (`stationIcao`, `waterMm`, `depthMm`, `isLoose`, `wetness`, `standingMm`), which insets get too, and `state()` reads the one in force (held, else from the reports, else null); `hold(null)` returns to the reports'. The weather stage draws the snow of the state in force (`depthMm`), top-down included.
- Wet ground draws a ground state's `standingMm` as pools when its `stationIcao` is the airport on screen and the ground is wet; its `wetness` counts only as the least the film starts with at a place.
- Droplets on the cab glass: `__tc3d.cabGlass.hold(1)` sets their wetness at once, in dry weather too (0 to 1; `null` returns it to the weather's, which went on meanwhile), and `state()` reads back the drawn, weather and held wetness and `inCab`. A `drawn` of 0 under a held value means they are gated off (Low quality or a switch) or not drawn this frame, as outside the cab.
- Lamps: `await __tc3d.stageLamps(list, groupGains)` puts lamps (`StagedLamp`: `lat`, `lon`, `heightM` above the ground, `kind`, `heading` of the beam) in place of those there were, and `null` takes them away. The gains are for the runway's, the taxiways' and the aircraft's lamps, in this order, 1 where left out; no lamp is drawn top-down.
- `__tc3d.aircraft.list()` and `.get(callsign)` give the aircraft as drawn on the last frame: position, drawn and reported height, height above ground, ground contact, speed, heading and the instant shown. `phase` comes from the aircraft list's sort, which runs every second even while the list is hidden; it is null for an aircraft the list's filters leave out (label distance, traffic type, weather, search, airport, display limit) and while no airport is selected. Each inset's frame has its own.
- Some tileset features are duplicates with no vertices; pick the one that has geometry.
- `npm i` in a driver folder fails without a `package.json`; add one first.
- The sun direction is `viewer.scene.context.uniformState.sunDirectionWC`, not `scene.light.direction`.
- A fresh Edge profile opens an `edge://sync-confirmation-dialog` tab. Closing it stalled CDP on the debugging port, and the `tauri-app` calls attached there hung to their timeout. Leave the tab alone and drive the page's own tab, or use `playwright-headless`.
- A Node driver script ends with an explicit `process.exit()`: after printing that it was done, `ft-run.cjs` stayed alive until the gate killed it as stalled.
- The OSM Buildings tileset is ADD-refined: an airport's own terminals can sit in a coarse tile (SFO's in a depth-12 tile some 200 km across), so a check that picks tiles by their radius drops them. Pick features by their distance from the camera instead.
- The first page load after Vite sat idle once hung over 120 s waiting for `window.__tc3d`; a reload loaded in 4 s. Bound the wait and reload once before calling a run failed.
Source: headless checks of TC3D-244's session; the TC3D-376 mock runs; the TC3D-385 census. Seen: three times.

### Reset one-time UI flags through persisted state, then reload
<!-- rule: reset-flags-via-storage scope: project -->

First-launch tips and dismissed prompts are reset by editing the persisted Zustand blob (`localStorage['settings-store']`, `parsed.state.ui.<flag>`) from `browser_evaluate` and reloading with `browser_navigate`, not by wiping the profile.
In `tauri-app` a reload forgets the selected airport, so select it again before reading scene state. In a browser page the address keeps it (`?airport=`), and navigating to the bare address forgets it (see headless-first-render-checks).
Source: CLAUDE.md@10da63e "E2E testing via Playwright MCP"; commit 66062dd. Seen: documented, used for the keyboard cheatsheet tip.

### Know the two camera resets apart
<!-- rule: camera-reset-paths scope: project -->

Shift+Home resets the camera to the app default; the "Defaults" button restores the user's saved default. A run that wants a known pose uses Shift+Home (or `camera.set`), never "Defaults".

A test view is set with `camera.set` or the viewport store's `setHeading` and `setPitch`, not with drags: they add up, and a pitch that ends at -90 looks like the globe's.
Source: CLAUDE.md@10da63e "E2E testing via Playwright MCP"; commit b39260a. Seen: Wave 1 run.

### A second headless server needs `pnpm exec vite`, because `pnpm run` swallows the port
<!-- rule: second-headless-server-port scope: project -->

`pnpm run vite:headless -- --port N` still binds 5174: pnpm passes the `--` through to Vite, which stops reading arguments there. A second headless server (a debugger or implementer run beside the first) runs as `pnpm exec vite --mode headless --port N --strictPort`, and the dev API answers on that port.
Source: the `vite:headless` script in package.json. Seen: TC3D-375 debugger and implementer runs.

### `lookAt` aims the camera and does not move it
<!-- rule: lookat-aims-not-moves scope: project -->

`__tc3d.lookAt(lat, lon, altFt)` sets the tower camera's heading and pitch toward a point; the camera's position is unchanged. After ten `lookAt` calls the weather store's `cameraPosition` was the same, so a check that needs the camera to travel (a weather camera-position update, an auto-airport switch) must move it another way, and reads the value back to confirm.
Source: src/renderer/hooks/useAgentHarness.ts; `lookAtPosition` in src/renderer/stores/viewportStore.ts. Seen: TC3D-375 app check.

### The dev build reads its fixtures from the build folder
<!-- rule: dev-mods-in-target scope: project -->

The dev build reads mods from `src-tauri/target/debug/mods`; point `TC3D_MODS_DIR` at another folder for a headless run. A tower cab check needs no mod there: the cab comes with KOAK's scenery.

Official scenery is not in the mods folder: the headless dev server serves the tree's `scenery/` under the version in each airport's `manifest.json`, and the desktop dev app shows it only once published or after `node scripts/scenery/dev-store.ts put {ICAO}` (as version 0.0.0; installing the listed version replaces the dev copy).

A tower-cab check also needs 3D buildings set to All, because the mod draws no shaft. The mod's camera sits about 225 m NNE of the cab facing about 075, so the cab is behind the default view; aim at bearing about 203 to see it. Read the OSM shaft centroid live from the feature's `cesium#latitude` / `cesium#longitude` rather than hard-coding it; for a shaft that is a building part these are the parent building's, so take the centroid from its vertices.
Source: CLAUDE.md@10da63e "E2E testing via Playwright MCP"; commit b39260a. Seen: Wave 1 run; TC3D-244 checks.

### Drive a third-party app through a hook that fences itself, never through the owner's input
<!-- rule: fenced-hook-for-third-party-app -->

CRC, the controller client vNAS work checks against, is not ours: driven through UI Automation it would take the real mouse and keyboard from the user. The `yaat-client-driver` MCP's `crc_*` tools instead launch CRC with yaat's .NET startup hook, which drives it over a pipe: no real input, windows visible but never brought to the foreground, and the user's cursor snapshotted and restored around every input.

CRC can reach the live VATSIM network, so the hook checks before each input, in the same UI-thread operation, that CRC is connected only to a local test server (a local YAAT server), and refuses otherwise, so a driver can never type into a live session; if the check ever finds otherwise it breaches loudly (every window brought forward, every call refused). A local server port only one process can hold is checked before a server is started for a run, and another session's server is left alone.
Source: the yaat-client-driver MCP (`yaat-server/docs/client-driver-mcp.md`); docs/agents/orchestrator.md "App checks". Seen: 0 here (seeded from yaat).

### Log a live sampler's observations and delay state, and save them to disk before the app closes
<!-- rule: sampler-saves-before-close -->

A live check of the display delay (a parked aircraft, a vNAS silence) needs each observation's latitude, longitude, observed and received timestamps and source, plus the delay state (intervals, target and current delay) at every sample, or the rounds cannot be compared with a replay.

The sampler writes that log to a file under `.tmp/` as it runs and flushes it before the app or its window closes; samples held only in the page were lost with the window in the TC3D-373 round-3 run.

To name who writes a store, log `new Error().stack` in a zustand `subscribe` listener: it runs inside the write, so no code needs an edit.
Source: the TC3D-373 root-cause note (`.tmp/tc3d-373-371-rootcause.md`, "Lessons for the project's docs"). Seen: 1 here.

### Read `globe.getHeight` only near the camera
<!-- rule: get-height-near-camera scope: project -->

`viewer.scene.globe.getHeight` is right only where fine tiles are loaded, which is near the camera. Elsewhere, and while the tiles reload, it answers from coarse tiles that can be hundreds of metres off. Move the camera to the place and let the tiles load before comparing a height there.
Source: `fineGroundHeight` in src/renderer/utils/terrainCache.ts. Seen: once (terrain flattening checks).

### Record the page with `Page.startScreencast`
<!-- rule: record-page-with-screencast -->

To see something that lasts a few frames, such as the ground blinking out on a reload, open a CDP session in the run-code tool and use `Page.startScreencast`: it records the page at full speed, and each frame carries a timestamp. Acknowledge each frame with `Page.screencastFrameAck`, or the frames stop.
Source: the CDP Page domain. Seen: once (terrain flattening checks).

## App-side hook

### Gate the whole hook behind the bundler's dev flag
<!-- rule: dev-flag-gates-hook -->

The entire install body sits behind `HAS_DEV_TOOLS` (a dev server, or a build made with `TC3D_DEV_TOOLS=1`), so Vite drops it from release bundles; there is no runtime setting or query parameter that turns it on in a release. Every extension (`perf()` and `settings` exist; `cinematic` is planned) is specified as "dev-only like the rest".
Source: `HAS_DEV_TOOLS` in `useAgentHarness` (src/renderer/hooks/useAgentHarness.ts); the module comment of src/renderer/types/harness.ts; docs/plans/rendering-opportunities-design.md "Summary" (spike S0). Seen: documented.

### Put every path that activates the window behind one gate, pinned by source tests
<!-- rule: one-gate-source-pinned -->

The app brings its window forward from several places: the single-instance callback and the tray's Show item and left click each call `unminimize` and `set_focus`.

A driven run needs one gate that suppresses them all while an agent drives, and a source-scanning test that fails on any raw activate call outside it, because a UI framework activates windows too (in another project the framework activated a modal's owner after it closed and on any visible window-state change, found only by decompiling it). Not met: there is no gate and no such test; it follows quiet-by-default.
Source: the single-instance callback and the tray's `show` menu item and left-click handler in `run()` in src-tauri/src/lib.rs; another project's background-driving design and its source tests. Seen: 0 here (seeded from yaat).

### Install from the component that owns the viewer, and remove only your own instance
<!-- rule: install-owner-cleanup-own -->

The hook is installed by the viewer component that creates the Cesium viewer, keyed on its identity, and its cleanup deletes the global only if it is still the same object (`if (window.__tc3d === harness)`), so a remount or a second instance never deletes a newer harness.
Source: the effect and its cleanup in `useAgentHarness` (src/renderer/hooks/useAgentHarness.ts); the `useAgentHarness` call in `CesiumViewer` (src/renderer/components/CesiumViewer/CesiumViewer.tsx). Seen: documented.

### Merge inherited browser arguments in the native host instead of overwriting them
<!-- rule: merge-inherited-webview-args -->

The Tauri host set `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` for its own GPU flags and discarded whatever the launching shell had set, so `--remote-debugging-port` never reached WebView2 and CDP attach was impossible. The host now appends the inherited value to its own flags, less any inherited copy of those flags and any inherited `--use-angle`, which an earlier start of the app may have left there. Any app that sets its webview's browser arguments must preserve the caller's.
Source: `set_webview2_args` in src-tauri/src/lib.rs (its comment on keeping flags from the launching environment); commit 0275468. Seen: once, blocked the first CDP attach.

### Expose one typed window global, declared on Window
<!-- rule: one-typed-window-global -->

The hook is a single `window.__tc3d` object typed by an `AgentHarness` interface with a `declare global { interface Window { __tc3d?: AgentHarness } }`, so the shape is checked by the compiler, documented in one file, and reached from any CDP `browser_evaluate` without imports. It hands over the live Cesium viewer and the store hooks themselves (`.getState()` / `.setState()`), plus a few task helpers, rather than wrapping every engine call.

Each inset runs in its own frame with its own `window.__tc3d` (`iframe.contentWindow.__tc3d`), over that frame's viewer and stores.
Source: `AgentHarness` and the `declare global` `Window.__tc3d` in src/renderer/types/harness.ts; CLAUDE.md@10da63e "E2E testing via Playwright MCP". Seen: documented.

### Specify each feature's hook surface in its design
<!-- rule: design-names-hook-surface -->

New feature designs name the `window.__tc3d` calls that will let an agent verify them (`settings.list/get/set/reset` validated against the control's range, `cinematic.start/stop/state`, `camera.follow`; `perf()` is the model for a measurement call), with the type going into `types/harness.ts`; the hook grows with the features instead of after them.
Source: docs/plans/archive/settings-drawer.md "Agent handle"; docs/plans/cinematic-camera.md "Director runtime"; docs/plans/on-plane-cameras.md "Insets and the agent handle"; docs/plans/rendering-opportunities-design.md "Summary"; TC3D-92 and TC3D-55 in docs/plans/MAIN.md. Seen: four designs.

### Fail loudly when the hook's target is not ready
<!-- rule: hook-throws-when-unready -->

A helper whose target is absent throws a named error ("TowerCab agent harness: no lightning runs for this viewer") instead of returning empty data, so an agent that calls it too early gets a cause, not an empty answer.
Source: `lightningHandle` in src/renderer/hooks/useLightning.ts, `wetGroundHandle` in src/renderer/hooks/useGroundWetness.ts, `cabGlassHandle` in src/renderer/hooks/weather/cabGlass.ts. Seen: documented.

### Convert every hook write by its declared type and read it back
<!-- rule: verify-writes-read-back -->

`camera.set` hands its fields to the viewport store's `setHeading`, `setPitch` and `setFov` and returns nothing, and those setters normalise the heading and clamp pitch and FOV to their limits, so a value out of range is changed with no word to the caller; writes through `stores.*.setState` are not read back either.

The rule from another project, where setters given the wrong type changed nothing and logged nothing: the hook converts each value by its declared type, sets it, reads it back, and when the read-back differs puts the old value back and fails with the before and after values. Partly met: `settings.set` checks the value against its control, throws on a refusal or a failed save and returns the entry read back, but restores no old value; `camera.set` and `stores.*.setState` do none of this.
Source: `camera.set` in src/renderer/hooks/useAgentHarness.ts; `setHeading`, `setPitch` and `setFov` in src/renderer/stores/viewportStore.ts; docs/plans/archive/settings-drawer.md "Agent handle"; another project's decision record. Seen: 0 here (seeded from godot-mcp).

### Convert page pixels with the canvas's own backing-store ratio, not devicePixelRatio
<!-- rule: backing-store-ratio -->

A read of canvas pixels by hand maps page CSS pixels to buffer pixels with `canvas.width / canvas.clientWidth`, because the app sizes the buffer and that ratio can differ from `window.devicePixelRatio`.
Source: the drawing-buffer size check in scripts/dev/stills/page.ts. Seen: once (DPR 2 bug).

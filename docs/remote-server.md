# Remote server

This document covers the host's HTTP server: its endpoints and access checks, the global settings shared with remote browsers, and the CORS proxy. It is part of [Remote access architecture](./remote-access-architecture.md).

## HTTP Server (Rust)

The server is implemented in `src-tauri/src/server/` using **axum**. `mod.rs` holds `ServerState`, `start_server`, the router (`create_router`) and the shared error texts.

`access.rs` decides which clients and origins may connect, and `paths.rs` contains request paths. Each other module serves one group of endpoints. A log line's target carries the module's name.

### Server State

```rust
pub struct ServerState {
    pub app_handle: tauri::AppHandle,
    pub dist_path: PathBuf,
    pub observations_tx: broadcast::Sender<ObservationMessage>,
    pub connected_clients: AtomicUsize,
    pub observation_sockets: Arc<AtomicUsize>,
    pub synced_airport: RwLock<Option<String>>,
    pub realtraffic_active: RwLock<bool>,
    pub scenery_changes: broadcast::Sender<String>,
    pub stop_tx: watch::Sender<bool>,
}
```

### API Endpoints

| Route | Method | Purpose |
|-------|--------|---------|
| `/` | GET | Serve React app (index.html) |
| `/assets/*` | GET | Static assets (JS, CSS, images) |
| `/api/global-settings` | GET | Read the remote view of the global settings (see "Settings exposed to remote clients") |
| `/api/global-settings` | PATCH | Merge a remote browser's changes into the global settings, through `merge_remote_write`; tells the open pages of airport data in them (`settings/news.rs`); answers with the remote view of what was stored. `POST` and other methods get 405 |
| `/api/mods/discover` | GET | List every mod folder: `[{id, path, modType, problem, isGitRepo, repoName, official}]`; `path` is relative to the mods root (case kept, e.g. `mods/scenery/KOAK`), `id` is that path lowercased and is how `disabledMods` names the mod; `problem` says why a `modType` is `unknown`. Scenery installed in the store (`official: true`) follows the user's mods: `path` is `mods/.official/{ICAO}/{version}`, `id` is `mods/.official/{icao}` without the version |
| `/api/mods/aircraft` | GET | List aircraft mods: `[{name, manifest}]` (no `path`) |
| `/api/mods/file/*path` | GET | Serve any file under the mods root by its relative path (GLB models, manifests). A path under `.official/` comes from the scenery store instead, only as `{ICAO}/{version}/{manifest.json or model}` of a completely downloaded version; the list, unfinished files and a `.official` folder in the mods root are never served |
| `/api/mods/aircraft/*path` | GET | Serve a file from one aircraft mod |
| `/api/msfs/index` | GET | List the host's FSLTL and AIG source models from memory: `{fsltl, aig, totalCount, complete, communityReachable}`, each model only `{source, modelName, aircraftType, airlineCode, atcId}` (no folder or file paths). Only sources that are enabled and whose package is installed in the current Community folder are sent. `complete` is false until each of them has been listed in this session; meanwhile an unlisted one sends last session's models from its cache file, if any. While the Community folder cannot be reached, `communityReachable` is false and each enabled source sends only the models of its saved index that the host has converted ([Model Index Cache](msfs-model-index.md#model-index-cache)); `complete` is then true, unless the host cannot list its converted models. A browser with an incomplete list, or whose first request met a network error or a 5xx, asks again every 10 seconds for at most 15 minutes, then logs a line telling the user to reload. A corrupt cache file is a logged warning and an incomplete list; a failure answers `Failed to get model index`, with the detail in the host log |
| `/api/msfs/models` | GET | List the converted models in the host's cache folder that are TowerCab's own, undamaged and of the current converter version: each only `{model_key, file_name, file_size, converter_version}` (no file path); the GLB is `/api/msfs/{file_name}`, a sanitized name that is not the model key; a failure answers `Failed to list converted models`, with the detail in the host log |
| `/api/msfs/lights/:name` | GET | The light lines and datum of a converted model by its file name, `{lights, datum}`, read from its MSFS package ([Cache Integrity](msfs-model-index.md#cache-integrity)), with `Cache-Control: no-cache`. A name that is no current own model, and a package, aircraft folder or `systems.cfg` that is not there, answer the same 404; a failure answers `Could not read the lights of the model`, with the detail in the host log |
| `/api/msfs/*path` | GET | Serve a converted GLB by its file name, only one `/api/msfs/models` would list (`current_file` in `src-tauri/src/model_cache/index.rs`); every other name answers the same 404, so the answer never tells whether the folder holds such a file; a failure to read the folder answers `Failed to read the converted models`, with the detail in the host log |
| `/api/msfs/convert` | POST | Request on-the-fly conversion of a model by `model_name`, looked up in the host's model index (the sources `/api/msfs/index` sends) before anything waits; a model not found while one of them is not yet listed answers the same 503 as a refusal for load; `texture_scale` must be `full`, `2k`, `1k` or `512` (anything else is 400) but the conversion uses the host's `msfsModels.textureScale`. An undamaged own file of the current converter version already in the host's cache folder (chosen or default) is answered without converting; an outdated or damaged own file is converted again and replaced, and a file at that name that is not TowerCab's own fails the request and is left. Runs through the host's conversion owner (see `docs/msfs-model-index.md`, "Conversion Owner"): remote browsers share 1 of the 2 converter slots, 1 in flight per device (IP), at most 8 requests waiting, a wait of over 2 minutes or a run of over 5 minutes ends the request. A client that disconnects (tab closed or reloaded) cancels its conversion only while it is still queued, no other device waits for it and no host ever asked for it; a running one finishes. A refusal for load (busy, queue full, waited too long), or a cache folder that changed during the conversion, is HTTP 503 with `Retry-After: 30` and body `{"success":false,"error":"busy"}`; the browser retries up to 3 times. Any other failure answers `error: "Model conversion failed"`, with the detail in the host log |
| `/api/tower-positions` | GET | Read the tower positions, bundled and the user's own merged view by view; `view3dInherited` marks a `view3d` the user's own file lacks, and `bundledViewOrigin` is the bundled file's view origin where it has one |
| `/api/tower-positions/:icao` | PUT | Save `view3d`, `view2d` or both into the user's file, keeping its other view; answers what the file then holds. A file that does not parse is left and answers 409 with a text naming it, without host folders |
| `/api/tower-position-overrides` | GET | List the ICAO codes with a user tower position (`mods/tower-positions/`), as a JSON array |
| `/api/vmr-rules` | GET | Parse and serve VMR rules |
| `/api/airport-surfaces` | GET | The bundled airport taxiway and apron polygons, decompressed from `airport-surfaces.json.gz`; a missing file answers 404, a read failure `Could not load airport surfaces` |
| `/api/aerodromes` | GET | The bundled OSM aerodrome boundaries of towered airports, decompressed from `aerodromes.json.gz`; a missing file answers 404, a read failure `Could not load aerodromes` |
| `/api/water/:icao` | GET | The lakes and rivers around an airport, as JSON, with `Cache-Control: no-cache`; the first ask for an airport makes the host download its file (see "Lakes and rivers on the host" in [scenery-and-cab.md](architecture/scenery-and-cab.md#lakes-and-rivers-on-the-host)). None for the airport answers 404 `No lakes and rivers for this airport`, a failure `Could not load lakes and rivers` |
| `/api/observations/ws` | WS | Observations WebSocket |
| `/api/presence` | WS | Remote client presence tracking, official scenery change notices and saved airport data notices |
| `/api/proxy` | GET | CORS proxy (Aviation Weather) |
| `/api/log` | POST | Remote client logging endpoint |
| `/api/diagnostic` | POST | Save a diagnostic file on the host; answers `{filename}` only. A remote browser's "Diagnostic file saved" dialog reads "Saved on the host PC as:" and the file name |

Dev builds only: under `pnpm run vite:headless` (port 5174; never `pnpm run dev`, `vite preview` or a build) the Vite dev server answers a subset of this table itself, writing nothing to disk, for headless agent checks (`scripts/dev/devApi.ts`; recipe in `DRIVING_CONVENTIONS.md`, rule headless-first-render-checks).

It serves `/api/global-settings` GET and PATCH, the mod routes, `/api/tower-positions` GET, `/api/tower-position-overrides`, `/api/airport-surfaces`, `/api/aerodromes`, `/api/water/:icao` (from the folder `TC3D_WATER_DIR` only), `/api/proxy` and `/api/dev-health`.

From the folder `TC3D_MSFS_DIR` only, it also serves `/api/msfs/index`, `/api/msfs/models`, the model files and `/api/msfs/lights/:name`, which answers the `lights` of that file's entry in the folder's `manifest.json`, and 404 for an entry without them.

Official scenery comes from no store there: the mod routes list the airport folders of the serving tree's `scenery/` (or `TC3D_SCENERY_DIR`) under the version in each airport's `manifest.json`, and serve only `.official/{ICAO}/{version}/{manifest.json or model.glb}` of that version from it.

It differs from the desktop server: loopback sockets only (no private LAN ranges) with its own `Host` and `Origin` check, a 403 for `Sec-Fetch-Mode: navigate` and cross-site requests.

Further, `/api/proxy` is limited to the METAR URL, `PATCH /api/global-settings` merged into a copy held in memory until the server stops (the settings file is never written) and answered with the remote view, `POST /api/log` answered 204 and dropped, other writes 405, WebSocket upgrades under `/api/` closed, and the ion token replaced by a placeholder with `/api/ion/v1/assets/<id>/endpoint` forwarding to Cesium ion.

The desktop server is unchanged.

Separately, every Vite dev server here, `pnpm run dev` included, answers `GET /api/web-cache` and `/api/web-cache/<host><path>` for its own pages (`scripts/dev/webCache/plugin.ts`; rule web-download-cache in `DRIVING_CONVENTIONS.md`). Neither the desktop server nor a release has them.

### Request path containment

Every route that builds a file path from a request, except the MSFS model files, the MSFS lights and the water files, resolves it with `resolve_within` in `server/paths.rs` and refuses a path that leaves its root: through `..`, a drive prefix, a UNC path, an NTFS stream (`:`), a symlink or junction (a dangling one included), or a name Windows cannot hold (`< > " | ? *`, control characters). `\` separates components like `/`.

The static root (`dist`) is canonicalised once when the server starts; a missing `dist` fails the start.

- **Static files** (`/`, `/assets/*`, other paths): a refused path answers 404, never the SPA page. A missing file without a known asset extension still falls back to `index.html`.
- **Mod files** (`/api/mods/file/*`, `/api/mods/aircraft/*`): 403 for a refused path, 404 for a missing file.
- **MSFS models** (`/api/msfs/*path`): only a plain file name of a model a browser may see is served; anything else is 404 (see `model_cache::own_file`).
- **MSFS lights** (`/api/msfs/lights/:name`): the name is accepted as for the models. The package path comes from the settings and the model's `folderName`, never from the request, and each folder and cfg file read must resolve inside the package (`entry_inside` in `src-tauri/src/msfs/lights.rs`); a folder or file that is not there or leads outside answers 404.
- **Water files** (`/api/water/:icao`): the code must be three or four capitals or digits (`is_airport_code`) before it names a file; anything else answers 500 `Could not load lakes and rivers`.
- **`PUT /api/tower-positions/:icao`**: the code must be 3-4 ASCII letters, digits or `_` (e.g. `EK_2`), upper-cased to `<CODE>.json` in `tower-positions`; anything else is 400.
- **`POST /api/diagnostic`**: the filename must match `tc3d-diag-<middle>.tc3d-diag.json`, the middle made of ASCII letters, digits, `-`, `_` and `.`; anything else is 400.
- An I/O error while resolving a root or path answers 500 with the fixed text `Could not read the file` on every route above but the MSFS models, the MSFS lights and the water files, which answer their own fixed texts; the detail goes to the host log.

### Security

**Local Network Restriction:**

`auth_middleware` in `server/access.rs` runs before every handler and CORS answer. With `server.allowNonLocalClients` off (the default, `allow_non_local_clients` in Rust, read on every request so a change applies without a restart) it refuses with 403:
- a source IP that is not local (`is_local_network_ip`, below);
- a `Host` that is not a local name (`is_allowed_host`): a local-network IP literal, `localhost`, `*.local`, or a bare single-label name such as a Windows PC name (`DESKTOP-ABC`), with an optional port. A DNS-rebound page arrives under its own domain and is refused, as is a request without `Host`.

The settled rule for the open work in TC3D-217, not built yet: the private LAN suffixes `.lan`, `.home`, `.home.arpa`, `.internal`, `.fritz.box` and `.local` count as local host names only when the request's source IP is also local; from a non-local source they stay refused. There is no user-maintained allow-list.

With `allowNonLocalClients` on (Settings > Connections > "Allow devices outside the local network"), any source IP and any `Host` that is present are served; this is for VPN or internet access. The field defaults to off in both Rust and TypeScript, so existing settings files that held the old `requireLocalNetwork` value restrict by default and drop that key on the next host save.

**WebSocket Origin:** an upgrade (`/api/observations/ws`, `/api/presence`) is refused with 403 unless it has no `Origin` (a non-browser client), or an `http`/`https` `Origin` that is a local name (`is_local_host_name`) or equals the request's own `Host` (`is_same_origin`, the same-origin case that lets a VPN or internet client connect once non-local clients are allowed). This check applies whatever `allowNonLocalClients` says.

```rust
fn is_local_network_ip(ip: &IpAddr) -> bool {
    match ip {
        IpAddr::V4(ipv4) => {
            let octets = ipv4.octets();
            // 127.x.x.x (localhost)
            octets[0] == 127
            // 10.x.x.x (Class A private)
            || octets[0] == 10
            // 172.16.x.x - 172.31.x.x (Class B private)
            || (octets[0] == 172 && (16..=31).contains(&octets[1]))
            // 192.168.x.x (Class C private)
            || (octets[0] == 192 && octets[1] == 168)
            // 169.254.x.x (link-local)
            || (octets[0] == 169 && octets[1] == 254)
        }
        IpAddr::V6(ipv6) => {
            ipv6.is_loopback()
            || (ipv6.segments()[0] & 0xffc0) == 0xfe80  // fe80::/10 link-local
            || (ipv6.segments()[0] & 0xfe00) == 0xfc00  // fc00::/7 ULA
        }
    }
}
```

There is no bearer token or other credential: access is decided by the network rules above.

## Global Settings Sync

Settings are stored on the host and synced to remote clients:

### Settings Storage

**Host (Tauri):**
```
~/.config/towercab-3d/global-settings.json
```

The dev build keeps its own file in the `com.towercab.viewer.dev` app data folder (`%APPDATA%\com.towercab.viewer.dev\global-settings.json` on Windows), which `vite:headless` reads per request, never writes, and overrides with `TC3D_SETTINGS_FILE`.

**Remote (Browser):**
- Reads via `GET /api/global-settings`
- Writes via `PATCH /api/global-settings`, sending only what the page changed
- Local per-browser settings in `localStorage` (not synced)
- Loading sends no write: in remote mode `initializeGlobalSettings()` and the viewport and display migrations skip their writes, so an iPad opening the page never changes the host's settings

A host save that finds `global-settings.json` unparseable first copies it to `global-settings.json.corrupt-{unix seconds}` beside it, then replaces the file with the whole settings the desktop page sent with its changes (the vNAS tokens it held are lost). A missing file takes the whole settings too; otherwise only the changes are merged.

### Settings Flow

```
Host (Tauri)                            Remote (Browser)
     │                                        │
     │ User changes Cesium token              │
     │        ↓                               │
     │ globalSettingsStore.update()           │
     │        ↓                               │
     │ invoke('write_global_settings')        │
     │        ↓                               │
     │ File: global-settings.json             │
     │                                        │
     │                                        │ User changes a shared setting (e.g. bookmark)
     │                                        │        ↓
     │                                        │ globalSettingsStore.update()
     │                                        │        ↓
     │                                        │ PATCH /api/global-settings (changes)
     │                                        │        ↓
     │<─────────────────────────────────────────────────│
     │        ↓                               │
     │ Server merges, writes global-settings.json │
```

### What a save carries

A page sends the host only what it changed since the two last agreed (`stores/hostSettings.ts`, `stores/settingsChanges.ts`), so its save leaves alone what another page saved meanwhile. The desktop command is `write_global_settings { settings, changes }`, and a remote browser sends the changes as the `PATCH` body.

The host merges them in `with_changes` (`settings/changes.rs`): an object merges key by key, and anything else, null and lists included, replaces what is there. Of an airport, each bookmark slot merges by itself (null deletes it, a name alone renames it) and every other part, such as a default view, is replaced whole. An unknown key is ignored, and a value of the wrong type fails the save.

Bookmarks, default views and label positions reach other open pages without a reload: browsers over the presence socket ([remote-sockets.md](remote-sockets.md), "Presence Tracking"), the desktop page by the `shared-airports-changed` event after a browser's save. Other saved changes show only after a reload.

### Settings exposed to remote clients

Both directions go through `remote_view` (`settings.rs`) and `merge_remote_write` (`settings/changes.rs`), so a remote browser never reads a secret or changes what only the host should hold.

Host paths are not treated as secret, and converted GLBs embed their MSFS source folders (`gltfPath`, `textureDirs`); these responses still carry none: the shared settings, the MSFS model routes (`/api/msfs/index`, `/api/msfs/models`, `/api/msfs/lights/:name`, `/api/msfs/convert`), the mod routes (`/api/mods/*`), `/api/diagnostic`, `/api/airport-surfaces` or `/api/aerodromes`, nor any error body:

- **Read** (`remote_view`, used by the GET and by the PATCH's response): the settings with `realtraffic.licenseKey` and `vnasTokens` blanked, and `imagery.googleMapsApiKey` blanked unless `imagery.provider` is `google`. The Cesium ion token is kept: the remote viewer cannot start without it.

  The host-private paths are blanked too: `fsltl.sourcePath`/`outputPath` and `msfsModels.communityPath`/`cacheDirectory` are `null` and `msfsModels.vmrFiles` is `[]`, so the shared settings carry no folder or file path on the host. Fields are blanked, not removed, because several have no serde default.
- **Write** (`merge_remote_write`): the stored settings with the remote changes merged in, then every host-owned, host-private and secret field copied back from the stored file.

  Those are `server`, `renderingBackend`, `imagery.provider` and `imagery.googleMapsApiKey`, `fsltl.sourcePath`/`outputPath`, `msfsModels.communityPath`/`vmrFiles`/`cacheDirectory`, `msfsModels.enableFsltl`/`enableAig`/`cacheLimitMB`/`textureScale`, the whole `realtraffic` block (source, radius, parked limit and license key) and `vnasTokens`.

  The Cesium ion token is the one exception: a remote client may set it only while the host's is empty, and never overwrites one.
- Every field has a class in `FIELD_CLASSES`: **public** (remote clients see and change it), **host-owned** (they see it but never change it), **host-private** (a path on the host: they neither see nor change it) or **secret** (hidden unless they need it, never changed). A test in `settings.rs` walks every JSON path of a fully populated `GlobalSettings` and requires each to be classed, so a new field fails it until classified.
- `GET /api/global-settings` answers a 500 with exactly `Could not read the settings`, and `PATCH` with exactly `Could not save the settings`; the host log gets `[Server] Could not read the settings: <detail>` (or `Could not save ...`) at error level, since the detail can name the settings file's path.
- Every other remote-reachable 500 body is fixed text too, with the detail in the host log as `[Server] <message>: <detail>`. The texts: `/api/airport-surfaces` "Could not load airport surfaces"; `/api/aerodromes` "Could not load aerodromes"; the mod routes "Could not list mods"; `GET /api/tower-positions` "Could not read tower positions" and `PUT` "Could not save the tower position"; `/api/vmr-rules` "Could not read VMR rules"; `/api/water/:icao` "Could not load lakes and rivers".

  `/api/msfs/lights/:name` answers "Could not read the lights of the model".

  `/api/tower-position-overrides` answers "Could not list tower position overrides".

  `/api/diagnostic` answers "Could not save the diagnostic" (a remote browser shows it as the toast "Could not save the diagnostic"), and file serving and path checks "Could not read the file".
- `disabledMods` is a shared setting holding mod ids (`DiscoveredMod.id`, e.g. `mods/aircraft/b738`), never host paths. Saved absolute entries (a Windows drive, `\\?\`, UNC, or a macOS `/…` path) are rewritten to ids when the settings file is read and on a remote write; an entry with no `mods` folder or with `.`/`..` is dropped, logged once per process as `[Settings] Dropped <n> disabled-mod entries that name no mod folder`.

  The Mods and Scenery screen stores and compares ids. The desktop's `discover_all_mods` result gains `id` while its `path` stays absolute.
- A second test fills every path field with host paths and requires no string of the remote view to hold one or to look like an absolute path (a drive letter, `\\` or `/`); the `/api/msfs/index` and `/api/msfs/models` responses are checked the same way.

The host webview reads every field except `vnasTokens` (`read_global_settings` never returns them). Only Rust writes the tokens (`read_vnas_tokens` / `write_vnas_tokens`, used by `vnas/real_impl/auth.rs`): a host write keeps the tokens already in the file, and an empty ion token from the host keeps the stored one. `vnasTokens` is not in the TypeScript `GlobalSettings` type.

A settings export holds no keys or tokens and nothing from the `server` block, and an import takes nothing from that block, so an imported file cannot open the server to other networks.

## CORS Proxy

Browser security prevents direct cross-origin requests. The server provides one proxy:

| Endpoint | Proxies To |
|----------|------------|
| `/api/proxy?url=...` | Aviation Weather API (`aviationweather.gov` and its subdomains) |

The proxy refuses every other host with a 403.

An answer can never run as a page of the app: its type is `application/json` when the site sent JSON and `text/plain` otherwise, and every answer, errors included, carries `X-Content-Type-Options: nosniff` and `Content-Security-Policy: sandbox; default-src 'none'`.

RealTraffic has no proxy: signing in works only in the desktop app, and a remote browser receives the host's RealTraffic aircraft over `/api/observations/ws`.

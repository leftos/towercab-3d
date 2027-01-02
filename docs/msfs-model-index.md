# MSFS Model Index

How converted models are identified, indexed, converted on request, matched to aircraft and configured; the entry doc is [MSFS Model Conversion Pipeline](msfs-model-conversion.md).

## Embedded Source Metadata

Converted GLB files contain embedded source metadata in `asset.extras.towercab3d`:

```json
{
  "asset": {
    "version": "2.0",
    "extras": {
      "towercab3d": {
        "converterVersion": 14,
        "source": "aig",
        "liveryTitle": "AIGAIM_United Airlines Boeing 737 MAX 8",
        "folderName": "AIGAIM_AIA_B737-MAX8",
        "aircraftType": "B38M",
        "icaoAirline": null,
        "gltfPath": "X:/Games/.../AIA_737-8_MAX_MSFS_LOD0.gltf",
        "textureDirs": ["X:/Games/.../texture.UAL-United Airlines", ...],
        "aircraftFolder": null
      }
    }
  }
}
```

This metadata allows tracing a converted GLB back to its source files without needing filesystem access. The host source paths (`source`, `liveryTitle`, `gltfPath`, `textureDirs`) are what the app and `lookup_glb_source.py` read; the file name is only a name.

### Converter Version System

The `converterVersion` field tracks which version of the conversion logic was used. When conversion bugs are fixed (e.g., animation baking for misaligned parts), this version is incremented to invalidate old cached models:

**Version History:**
- **Version 1**: Initial version with source metadata embedding
- **Version 2**: Added animation baking for MSFS models (fixes misaligned flaps, slats, gear, spoilers, etc.)
- **Version 3**: Fixed steering animations by using identity quaternion frame instead of frame 0
- **Version 4**: Fixed model.cfg parsing to read GLTF filename from XML (fixes wrong engine variant textures causing white models)
- **Version 5**: Fixed base_container resolution for FSLTL freighter variants (e.g., B77LF, B744F)
- **Version 6**: Rust handles model.cfg parsing and hands the converter its resolved paths (fixes wrong engine variant for liveries)
- **Version 7**: FROST materials (MSFS 2024 GeoDecalFrosted) replaced with solid color sampled from livery texture
- **Version 8**: Exclude cargo/attachment GLTFs from model selection; fix single-digit LOD matching (fixes invisible hulls on freighter models)
- **Version 9**: The app hands over a JSON job; output names are a sanitized title plus a hash of it (every GLB converted earlier is converted again once)
- **Version 10**: Each material draws its own part of a mesh, normals are kept with the winding they belong to, see-through materials stay see-through, frost layers and parts the livery hides are left out
- **Version 11**: Skinned wings, flaps and slats stand where the aircraft has them; rudders, elevators and ailerons are neutral; a texture named with a folder path is read by its file name alone; a missing texture gives a grey part, or none where see-through; textures have mipmaps; unused data is left out
- **Version 12**: Nose wheels stand straight, posed from their steering clips
- **Version 13**: Left out on purpose: the hotfix of 0.4.0-alpha writes it, and its files count as outdated here
- **Version 14**: Parts MSFS marks invisible and vertices no triangle uses are left out; the Twin Otter's nose wheel is straight; sRGB block textures show their paint; AIG's chocks, stairs, ropes and covers are left out and its Learjets are drawn at their size

**Implementation:**
- Python converter: `CONVERTER_VERSION` constant in `convert_fsltl_batch.py`
- TypeScript frontend: `CONVERTER_VERSION` constant in `MSFSModelConversionService.ts`
- Rust owner and remote route: `CONVERTER_VERSION` constant in `conversion.rs`

All three must match; the Rust test `conversion::tests::converter_versions_match` checks it.

When the host first reads a cache folder, it deletes the converter's GLBs that have an old or missing converter version, that have no `source` or `liveryTitle` in their extras, or that are damaged, so the model is converted again once when it is next requested. Only files that are TowerCab's own are ever deleted (see [Cache Integrity](#cache-integrity)).

### Cache Integrity

- **Atomic GLB writes**: a converter writes only to the path its job names, in `.tc3d-staging` inside the cache folder. There it writes `.{name}.{pid}.tmp` and renames it into place, and at start it removes `.*.tmp` files older than one hour.
- **Publishing**: once the staged GLB passes "Verified output", `produce` in `src-tauri/src/model_cache/staging.rs` renames it to its name, so a failed or killed conversion never leaves a truncated GLB there.

  The rename replaces only TowerCab's own outdated or damaged file. A current own file stays and is the answer, before any converter starts or after it ends. Anything else at the name fails the conversion and is left as it is.

  A staged file is removed when its job ends, and one older than an hour before the next conversion. The staging folder stays, and a link in its place is refused. Its files are never listed or counted.
- **Atomic index writes**: `save_model_cache` in `src-tauri/src/msfs/cache.rs` writes the model index to a temp file in the cache folder and renames it over `{source}_model_cache.json`.
- **The cache folder**: `src-tauri/src/model_cache.rs` alone knows the folder in use: `msfsModels.cacheDirectory` when set, else `msfs_cache` in the app data folder. No command or route takes the folder, or a file's path, from its caller.
- **Cache generation**: `CacheGeneration` in `src-tauri/src/model_cache/generation.rs` is one number for the run of the app, starting at the start time in ms. It rises when the cache is cleared and when a settings write changes its folder, and for nothing else.

  The new number goes to the desktop window as the Tauri event `model-cache-generation` (`{ generation }`) and to remote browsers over the [observations socket](remote-sockets.md#model-cache-generation). `clear_converted_models` also answers with it, as `generation`, beside `notDeleted`, the number of own files it could not delete. It is compared by "is another", never by "is higher".

  On another number a page drops the converted models it knows and the blocks of failed conversions, then lists the converted models anew (`hostGeneration` in `services/MSFSModelConversionService.ts`). A list that does not come is asked for again after 5, 30 and 120 s (`loadListPatiently` in `services/hostModelCache.ts`).

  A browser only remembers the first number it hears; the desktop window takes its first as a change. The window's own clear counts the command's answer as heard. A queued conversion looks in memory again before it is sent.
- **Own files**: `own_file` in `model_cache.rs` is the one proof that a file may be deleted or shown to a browser. The file is a regular file (no link) directly in the folder, ends `.glb` in any case, embeds `asset.extras.towercab3d` and bears the name `output_file_name` derives from its source and title (compared without case).

  A file of converter version 8 or lower needs only the extras, its name following an older scheme. The start, the size limit and Clear Cache leave every other file, since a user may pick a folder that holds other models.
- **Damaged GLBs**: `model_cache.rs` compares the length in each own GLB's header with its file size. A mismatch, or a header that cannot be read, lists the GLB with no key or converter version (and logs a warning), so the host's sweep deletes it and the model is converted again. One too damaged for its JSON to be read cannot be told from a foreign file and stays, and converting its livery fails until the file is moved out of the cache folder.
- **Converted-model index**: `ModelCacheIndex` in `src-tauri/src/model_cache/index.rs`, held in Tauri managed state, remembers each own file of one folder with its size and modified time. The first list, find, serve or count of a folder scans it.

  A list, find, serve or lights lookup does not read a file again while its size and time are the same. A changed or missing file is proved on disk again, and so is one unknown to the index when it is found or served; a delete always proves the file.

  A list goes by the names in the folder and proves the files the index does not know, so a file copied in by hand is listed too.

  The conversion owner adds each model it publishes. A missing folder holds nothing and is scanned again at the next request; one that cannot be read at its scan is an error for list, find, serve, count and the lights lookup.
- **Time of last use**: the index holds when each own file was last used. A use is a find that answers with it, a browser's download, a publish, and the desktop page's report of what is on screen; a list is none, and neither is a lights lookup. A file with no saved time takes its modified time.

  The desktop page (`reportOnScreen` in `services/onScreenModels.ts`, never a remote browser) sends `report_models_on_screen` with the converted models its aircraft have, when that set changes; after a failed call it sends nothing for 5 s, then the set again. A report stamps the models in it and those that just left it.

  The times are saved in `model-cache-use.json` in the app data folder, by lower-case file name, never a path (`src-tauri/src/model_cache/stamps.rs`), so they survive a restart. Deleting a file or clearing the cache drops its time, and a scan of another folder drops the times of the one before.

  A saved file that is unreadable or of another layout version is ignored with a warning, and a failed save is written again by the next one.
- **Lights of a model**: the page may ask for the lights of a converted model by its file name alone, through the command `msfs_model_lights` or `GET /api/msfs/lights/:name` (`model_lights` in `src-tauri/src/msfs/lights.rs`). Only a current own file is answered (`peek_current`), and the lookup is no use of it. The answer is `{lights, datum}`: each `lightdef.N` value of `systems.cfg` and the `reference_datum_position` of `flight_model.cfg`, with no meaning given to them.

  Of what the GLB says, only `source` and `folderName` are used: the aircraft folder is found by that name in the source's package in today's Community folder, switched on or not. `gltfPath` is never followed, since the cache folder is the user's pick and resolving a network path already contacts that machine. Nothing read may resolve outside the package, and a value with a slash of either kind is left out, so no answer carries a path.

  The page (`aircraftLightsOf` in `services/aircraftLights.ts`) keeps the answer by model address. `utils/aircraft/lightLines.ts` gives the lines their meaning: a light at a position needs the datum, and its place is multiplied by the scale of the model's `model_scale` node. A missing or failed answer is asked for again after a minute, and at once after the model index is replaced.
- **Sweep**: after a scan of a folder the host deletes every outdated or damaged own file, whatever the size limit, then trims. One that cannot be deleted is logged and stays in the index.
- **Size limit**: the host alone keeps the own files of the folder in use within `msfsModels.cacheLimitMB`, in the default folder as in a chosen one (`src-tauri/src/model_cache/trim.rs`). It trims after a scan of a folder, after a conversion is published and when a settings write lowers the limit. A limit under 500 MB in the settings file counts as 500, and settings that cannot be read delete nothing.

  Outdated and damaged files go first, then the least recently used. What the desktop page last reported on screen, what was used since the trim began, the model just converted and a file rewritten since its proof stay, also when the folder then stays over the limit. A file that cannot be deleted is logged and passed over.

  Each file is chosen and deleted in one hold of the index's state, a `parking_lot` mutex released fairly between two deletions, so that a waiting lookup gets in and its use counts.

  Pages are told nothing of a trim: a converted model whose load fails is looked up on the host again ([Model Matching Flow](#model-matching-flow)). The frontend enforces no limit. `ModelCachePanel.tsx` shows the host's figures, read when it opens and after Clear cache: `model_cache_figures` answers `{count, bytes}` for the own files of the folder.
- **Index path form**: every path in the index is joined by name, as the `model.cfg` or `base_container` spells it, never resolved through junctions. Canonical paths serve only comparisons and the package rule. `normalize_path_string` turns `\\?\UNC\server\share` into `\\server\share`, so a Community folder on a network share works.
- **Index cache version**: `MODEL_CACHE_VERSION` in `src-tauri/src/msfs/cache.rs` names the cache format. The listing does not use a cache of another version and rebuilds it once with a full scan.

  The indexed contents match aircraft.cfg keys exactly (`atc_id_enable` does not overwrite `atc_id`, and `model = "X"` with spaces is read), and each livery lists only its own texture folders (see [Livery Texture Folder Order](msfs-conversion-steps.md#livery-texture-folder-order-fixed)).

  A livery without paint of its own is not in the index ([Model Index Cache](#model-index-cache)).

## Model Index Cache

`index_source` in `src-tauri/src/msfs/listing.rs` keeps one index per source (FSLTL and AIG), with a fingerprint per aircraft folder: the folder's own modification time and its `aircraft.cfg`'s modification time and size. The cache also records the package path and the `Airplanes` folder's modification time.

An `aircraft.cfg` livery that names a texture folder of its own (a non-empty `texture=`) is left out when that folder is missing or itself holds no picture (`dds`, `png`, `jpg`, `jpeg`, `bmp` or `tga`), so matching takes another livery or type rather than draw a grey aircraft. A folder that cannot be listed keeps its livery, with a warning in the host log.

Each fingerprint also holds the texture folders found without a picture, with their modification times. Each listing that has a held index looks at those times again.

`ModelIndexStore`, held in Tauri managed state, keeps each source's index in memory, with the cache file as its persistence. The file is read once, on first use; a file that is missing or cannot be parsed gives no index, and a corrupt one is logged as a warning. A read that fails is tried again on the next use.

One listing of a source runs at a time. It puts its index in memory first and then saves the file, and keeps it only when the listed package is the one in the Community folder the settings name. `plan_index` picks what a listing does:

- **Reuse**: nothing changed, so the cached models are returned.
- **Full scan**: there is no usable cache (none, unreadable, another version or another package), an aircraft folder was added or removed, or the `Airplanes` folder's time changed.
- **Partial re-index**: some folders' fingerprints changed. `scan_package` still reads every aircraft folder, but resolves liveries again only for the changed folders, the folders of their old and new ICAO types, and the folders that borrow a model or texture from them or name them (`base_container`, `model.cfg`). The other folders keep their cached models.

A livery added inside an existing aircraft folder appears on the next start when it changes that folder's fingerprint, as an edit to `aircraft.cfg` does. Paint put into a texture folder that was found empty changes that folder's time, so the next start notices it. An in-place edit of a `texture.cfg` or `model.cfg` alone changes no fingerprint and is not noticed.

A folder that could not be read in full (its listing, its `aircraft.cfg` or a `model.cfg`) is saved so that the next start reads it again. A missing or unlistable `Airplanes` folder, at any point of the scan, returns no models and saves nothing.

The Community folder is out of reach when it cannot be opened and listed (`community_in_reach` in `src-tauri/src/msfs/source.rs`). `list_fsltl_models`, `list_aig_models` and the remote index then give only the models of the saved index that have a converted GLB of the current converter version in the cache folder in use, none for a switched-off source, and leave the index as it is (`offered_models`).

`detect_msfs_installations` then reports `community_reachable` false and counts a source as found when it has such a model, switched off or not. An error of the converted models' list leaves both not found, and a browser's index incomplete.

While the folder is out of reach, the desktop page looks for a model's converted file on disk and, finding none, blocks it as after a failed conversion instead of converting (`convertUncached` in `services/MSFSModelConversionService.ts`); a browser asks the host all the same. `App.tsx` says so on the view once loaded, when a source is switched on.

The desktop page learns it from `detect_msfs_installations` (`services/msfsDetection.ts`), only at the start and when a folder is chosen, and counts a failed call as out of reach. A browser learns it from `communityReachable` in the host's index.

The saved index is then found by `spelled_path`, the package path as the settings spell it, since a mapped network drive that is away has no canonical path; a file without it is matched by its canonical `package_path`. A listing that reuses an index writes the spelled path into it when it differs.

## Conversion Owner

Every conversion, from the host window (`convert_msfs_model`) or a remote browser (`POST /api/msfs/convert`), runs through `ConversionOwner` in `src-tauri/src/conversion.rs`, held in Tauri managed state.

It owns the converter lookup (`find_converter`), the job writer, the output-name function, and the Windows job object that kills the converter's whole process tree. On other systems a kill ends only the converter's direct child, so a process it started can outlive the kill. There is no other way to start a converter: the batch start, cancel and progress commands, `get_converter_path` and their TypeScript wrappers are gone.

- **Job and result**: the owner writes a JSON job (`job.json`: version, source, texture scale, `gltf_path`, `texture_dirs`, and each livery's title and absolute output path, in the cache's staging folder) into a fresh `tc3d-convert-*` folder under the system temp folder and runs `fsltl_converter --job <job> --result <result>`.

  The converter writes a JSON result (a `title`, `path`, `ok` and `error` per livery, plus `errors`) and exits 0 when every livery converted, 1 when one failed, 2 when the job is invalid. The folder is removed after the run; a folder older than a day, left by a crash, is swept when an owner starts. The converter reconfigures stdout and stderr to UTF-8, so a title outside the ANSI code page does not fail a finished conversion.
- **Output names**: `conversion::output_file_name` is the one function naming a GLB: `{fsltl|aig}_{sanitized title}-{hash}.glb`. The title keeps `[A-Za-z0-9._-]`, every other character becomes `_`, runs of `_` collapse, edge `.`, `_` and `-` go, and it is cut at 80 characters; `hash` is the FNV-1a 32-bit hash of the unsanitized title as 8 hex digits, so titles that sanitize alike stay apart. The Python never names a file; it writes the `output` path it is given.

  The prefix is the model index's `source` for the livery, which `convert_msfs_model` takes as an argument (writing into the cache folder in use and answering with the GLB's path and `fileSize`); the owner refuses any source but `fsltl` and `aig`.
- **Folder changes**: the owner publishes only into the cache folder in use. It checks the request's folder when asked, before the converter starts and once it has ended; a folder out of use ends the job in `ConversionError::FolderChanged`, publishing nothing.

  `convert_msfs_model` then converts into the folder now in use, trying three folders at most before it fails. A remote request gets a 503.
- **Finding a cached GLB**: the file name cannot be read back as the title, so the app reads each GLB's embedded `source` and `liveryTitle`: `list_converted_models` lists the own files of the current converter version with the key `{source}_{liveryTitle}` from them, and `find_converted_model` (Tauri command; `source` must be `fsltl` or `aig`, else null) returns the undamaged own file under the name `output_file_name` gives, of any converter version, or null.

  `read_glb_extras` in `src-tauri/src/msfs/glb.rs` reads the JSON chunk at the length its header declares, and reads no extras from a chunk declaring more than 64 MiB or running past the end of the file.

- **Limits**: at most 2 converters at once in all; remote browsers share 1 of them, so the host always has a slot. A remote caller is allowed 1 conversion in flight per device (IP) and at most 8 remote requests waiting; a request past either is refused at once.
- **Timeouts**: a converter running past 5 minutes is killed (with its whole process tree on Windows, the direct child only elsewhere) and its callers get "timed out". A remote request waiting past 2 minutes for a slot is refused. The host has no queue wait, since its queue is the frontend's (2 at a time).

  A killed converter that has not ended within 10 s (`KILL_DEADLINE`) is given up: an error is logged and its slot is freed.
- **Shared jobs**: callers asking for the same output file (cache directory plus file name), host or remote, share one job; a job runs on a task the owner spawns. A host joining a remote browser's job promotes it and is never refused; a joining remote takes no remote slot.

  Closing or reloading a browser tab cancels its conversion only while it is still queued, no other device waits for it and no host ever asked for it. A running conversion finishes and leaves its model.
- **Verified output**: a conversion succeeds only when the staged file exists, passes the GLB check (`is_accepted_glb` in `src-tauri/src/msfs/glb.rs`: the header length matches the file size), embeds the requested `liveryTitle` and is of the current converter version.

  A staged file that passes after a timeout kill counts as success; otherwise the job reports the timeout. The file is then published ([Cache Integrity](#cache-integrity)), and a publishing failure fails the conversion.
- **Remote requests**: the model is looked up in the host's index first (enabled sources installed in the current Community folder, or [the converted ones](#model-index-cache) while it is out of reach), and an undamaged own file of the current converter version already in the cache folder is answered without a converter. An outdated or damaged own file is converted again and replaced; a file at that name that is not TowerCab's own fails the request and is left.

  A model not found while such a source is not yet listed in this session is HTTP 503 with `Retry-After: 30`. A refusal for load, or a cache folder changed during the conversion, is HTTP 503 with `Retry-After: 30`. Remote conversions always use the host's `msfsModels.textureScale`, whatever the request says.
- **Browser retries**: on a 503 the frontend re-queues that model after `Retry-After` seconds (30 when absent), up to 3 times, then gives up for now and pauses the host for 5 minutes. A remote browser converts 1 model at a time; the desktop converts 2.

  A lost connection (no answer, HTTP 502 or 504, or a body cut off) pauses the host for 30 seconds, doubling each further time up to 5 minutes until the host answers a conversion again (`HostPause` in `services/conversionFailures.ts`).

  During a pause the browser asks the host for no conversion and draws converted or built-in models. Neither a refusal nor a lost connection counts as a failure of the model.

## Model Matching Flow

`AircraftModelService.checkMsfsModel` tries, in the order `matchCandidates` in `utils/aircraft/matchModel.ts` gives them, the first that matches winning:

1. **Registration match**: the callsign equals a private livery's `atc_id` for the type.
2. **Type + airline**: an installed livery of the exact type and airline. Those a user VMR rule names come first, in the rule's order, then the others in index order. While one converts, a later one of these that is already converted is drawn.
3. **User VMR rules**: the rule's alternatives, the first one with a cached or convertible model. A converted GLB of a named model answers even when no source lists it or a source's conversion of it failed.
4. **Closest for the airline**: the airline's model closest in wingspan and length, with a scale factor.
5. **Generic**: the type's ZZZZ (no-airline) livery.
6. **Same type** (`sameType`): another livery of the exact type, at its own size. For an aircraft with no airline code, the plain livery (no airline code, no registration), then a private one. For a type without a known size, the type's first livery that is not private, then a private one. An aircraft that is both gets them in that order.
7. **Closest of any airline**: closest by size, skipping liveries registered to a private aircraft (no airline code, non-empty registration).

Within one source, when the first livery listed for a type and airline has a " - " suffix in its name, the one of that pair named without it moves to just before it (`plainBeforeSpecial`). This order also decides the stand-ins by size and the unknown-type fallback; VMR rules, the order of the sources and the limit of 3 below are unaffected.

A model from step 5 or 6 is reported as `fallback`, and as `pending` while it converts.

Of the exact type-and-airline liveries only the first 3 in step 2's order may be converted, whichever step finds them; any other is drawn only if already converted (`mayConvert` on each of `matchCandidates`' candidates).

A livery whose conversion fails is blocked for 10 minutes, twice as long after each further failure, and the match goes on to the next candidate (`ConversionFailures` in `services/conversionFailures.ts`). Dropping the converted models lifts every block. A cached answer that passed over a blocked livery is judged again when the block ends.

A successful conversion forgets that livery's failures, and a newly read model index clears them all; a remote browser counts the host's index as new when its model names differ.

While a better livery converts, a cache key that has had a model to draw, from any step or a built-in one, keeps it (`drawnAnswers`); only one that never had a model waits. The kept answer is dropped with the match cache, or once its converted file is gone.

An aircraft of unknown type with an airline callsign (not a GA one) gets the airline's narrowbody livery through the same blocks, conversion wait and kept answer (`unknownTypeModel`, `checkAirlineModel`), else B738; one without gets PA28 (GA) or B738.

The result is cached per callsign (`{type}@{CALLSIGN}`) for an aircraft with no airline code or with a private livery of its own, so it does not share a livery with others of its type.

A converted model that fails to load is forgotten, with the answers drawn from it, and looked up again (`modelLoadFailed` in `services/AircraftModelService.ts` and `services/MSFSModelConversionService.ts`). A second failed load in a row of the same address blocks the livery like a failed conversion (`FailedModelLoads` in `services/failedModelLoads.ts`).

With no MSFS match, `getModelInfo` goes on to custom VMR mods, the built-in mapped or direct model, the built-in closest by size, then PA28 (GA) or B738. Reloading the MSFS model index clears the cached matches, as does a drop of the converted models (Clear Cache or a change of cache folder), so aircraft are matched again.

Such a drop also puts an aircraft that drew a converted model back on its built-in one at once, until it has a model of its own again (`convertedFilesCleared`). A lookup or conversion asked before the drop is asked again, and none starts while the host deletes the files (`CacheGeneration` in `services/modelCacheGeneration.ts`).

Cesium keeps what it loads by address, so after the page's n-th drop of the converted models a converted model's address carries `?g={n}`.

## Settings (`GlobalSettings.msfsModels`)

- `communityPath`: the MSFS Community folder.
- `enableFsltl` / `enableAig`: turn each source on or off.
- `priority`: source priority order (`['fsltl', 'aig']`).
- `textureScale`: texture downscaling (`'full'` | `'2k'` | `'1k'` | `'512'`); remote conversions always use the host's.
- `cacheDirectory`: where converted GLB files are stored; unset or empty means `msfs_cache` in the app data folder. Models stay there across restarts either way.
- `cacheLimitMB`: the cache's size limit, null for none; the host deletes the least recently used models past it ([Cache Integrity](#cache-integrity)).

`enableFsltl`, `enableAig`, `textureScale` and `cacheLimitMB` are host-owned (a remote write keeps the host's values); `communityPath`, `cacheDirectory` and `vmrFiles` are host-private.

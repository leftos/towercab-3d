# Custom scenery: iconic US airports, a Bay Area showcase, and a scenery mod format for modders

Issue: TC3D-461 (Custom scenery for iconic airports).

## Context

Every airport's buildings come from OSM extrusions with a facade shader, so the fields controllers know best look generic, and a mod can only be one control tower per airport. For vNext we ship exterior models for the US airports listed on TC3D-461, and in building them define a `scenery` mod type, a guide, a worked example and a checker so modders can do the same.

### Owner decisions (interview, 2026-12-23)

- **Airports in this release:** KSFO, KLAX and KDEN, with a showcase of the San Francisco Bay Area and its neighbours: KOAK, KSJC, KSMF, KRNO, KMRY, KSTS and KAPC. KIAD and KJFK follow in the next one. Exteriors only.
- **Per airport:** the tower plus its signature building(s); everything else stays OSM. The showcase airports (KSFO and the seven around it) get a few more: key buildings and fixed landmarks such as a hangar, a garage, a beacon, a disused tower or museum aircraft on display. No jet bridges, light masts or signs.
- **Shipping:** nothing is bundled. The user downloads official scenery on demand inside the app (TC3D-550, Download official scenery mods from inside the app), from a signed list that can change at any time; a splash screen shown once links to the menu, which is part of a **Mods and Scenery** screen of its own. Updates come by a button, never by themselves. Publishing is in [scenery-publishing.md](../scenery-publishing.md). A user's own mod for the airport wins.
- **On demand only:** only the airport being shown has its models in memory.
- **Format:** a new `scenery` mod type (many models plus the OSM buildings they replace); it delivers TC3D-173 (Let mods override landmark buildings by OSM way id). A scenery mod may also hold the inside of the tower cab; the separate tower mod type is gone.
- **Order:** KSFO first; the others only after the owner approves KSFO. The shaded sides of models are lit right (TC3D-531) before the showcase airports are modelled. The owner approves each airport by itself.
- **Insets** draw scenery too. **Night:** lit after dusk. **Modder kit:** guide, example, checker.

## Models

| Airport | Tower | Signature building |
|---|---|---|
| KSFO | 2016 torch-shaped tower | International Terminal (winged roof) |
| KLAX | 1996 tower | Theme Building |
| KDEN | Tower | Jeppesen Terminal (tent roof) |
| KIAD | Current tower | Saarinen main terminal |
| KJFK | Current tower | TWA Flight Center |

The buildings of the showcase airports are chosen by the owner from a survey, and stand on each airport's issue (TC3D-542 to TC3D-549).

## Design

### Manifest

```json
{
  "type": "scenery", "name": "...", "author": "...", "version": "1.0.0",
  "airport": "KSFO",
  "models": [
    { "id": "tower", "role": "tower", "modelFile": "tower.glb", "scale": 1,
      "position": { "lat": 0, "lon": 0, "height": 0, "rotation": 0 },
      "replaces": ["way/123", "relation/456"],
      "flashingLight": { "material": "...", "flashesPerMinute": 30 } }
  ],
  "cameraPosition": { "lat": 0, "lon": 0, "height": 0, "heightAboveGround": 0, "heading": 0 }
}
```

- `position` places the model on the ground under it, and `cameraPosition` is the tower view. `role` is `tower`, `cab` or absent.
- A scenery's `cameraPosition` also takes an optional `heightAboveGround`, in meters above the ground drawn under its `tower` model, or its `cab` when it has no tower. It takes the place of `height` (over the field elevation) once that ground is known.
- A bad entry (missing file, unknown role, malformed OSM id) is listed as an error on the Mods and Scenery screen; it is never skipped silently.

### Behaviour

- **Precedence:** official scenery sits in `scenery/{ICAO}/` at the repo's root, tracked and not bundled with the app. A user's scenery mod replaces the official one whole; one that holds only a cab joins the airport's other scenery and gives it its cab and camera.
- **Hiding OSM buildings:** a `show` expression on the building style, built like `BuildingColour` and keyed by `elementKey()` in `utils/buildingStyle.ts` (parts carry their parent's key, so they hide too, and a part's own id hides that part alone). Each model lists the ids it replaces, and they are hidden only once that model can draw, so a failed model never leaves a hole. When a user's tower mod stands in for the `tower` model, that model's ids are hidden all the same.
- **When it draws:** in every viewport that draws 3D buildings. With **3D buildings** off, or an inset's buildings off, that viewport shows no scenery. Insets load no mods: the main window sends them the airport's scenery, with its own `tower` model even where a user's tower mod replaces it.
- **Night lights:** the glTF emissive channel means "lit at night". A small custom shader scales it from the sun elevation, on the facade night curve, so modders need no naming rules. Lamps burn steadily unless a model's optional `flashingLight` names a material that gives light: at night it is lit for the first half of each period, in step by the clock with every lamp of its rate, in the main view and insets. The rate is above 0 and at most 60.
- **View from inside the tower:** tower meshes are single-sided closed shells, so from the cab you see out through the glass and only the far window frames show. The checker rejects double-sided materials on a `tower` model.
- **Eye height changes at the fields listed on TC3D-461.** Bundled heights look like structure tops (KSFO 74.7 m), which would put the camera in or above the modelled roof. Each manifest sets `cameraPosition` to the real cab eye height, checked against sources, and a new airport gives both `height` and `heightAboveGround`. Views users saved themselves are untouched.
- **No airline logos or photo textures.** Photos are reference only. The exception is [another author's tower cab](../modelling/README.md#bringing-in-another-authors-tower-cab), which keeps a few of its small photographs after the checks there.

### Present-day accuracy (owner, 2026-12-23)

Every model shows the airport as it stands today. Each dossier cites dated, recent footage and imagery (the newest available, with its date), lists what was rebuilt, added or demolished around the building since older sources, and flags any part whose current state it could not confirm. Where an older source and recent footage disagree, the footage wins. The OSM ids and the satellite imagery under the model are checked against the same present-day state. Work under construction is modelled as it stands, and named in the dossier.

### Starting budgets, corrected from KSFO's measurements

At most 60k triangles per tower and 150k per building, textures 2048 px or smaller, 5 MB per GLB.

## Work

Linear: one parent, "Custom scenery for iconic airports", in `vNext`, with the items below as sub-issues and TC3D-173 moved under it. It adds to an already large `vNext`. Marker `branch: feat/custom-scenery`, draft PR into `main`.

**1. Format and loading** (implementer)
- Discovery: `src-tauri/src/mods.rs` (`parse_manifest_for_discovery`), `src-tauri/src/server.rs`, `scripts/dev/mods.ts`.
- Types and registry: `types/mod.ts`, `services/ModService.ts`, `utils/tauriApi.ts`; camera position in `stores/airportStore.ts`.
- Mods and Scenery screen: a Scenery section in `mods/YourModsPage.tsx` with the enable switch.

**2. Rendering** (implementer, after 1)
- New `hooks/useSceneryModels.ts`. The ground placement, night factor and load/cancel logic of `useTowerModel.ts` moves into a shared helper that both hooks use.
- The hide set in `buildingStyle.ts`, and the night-light shader.
- Insets load no mods; the main window sends them the airport's scenery over the shared-data worker (`modService.getInsetScenery`). A cab is drawn in the main view alone.

**3. Modelling setup**
- `librarian`: a KSFO dossier with cited dimensions, materials, coordinates, cab eye height and the OSM ids. It checks what each id covers: when one id spans more than the modelled building, the model covers the whole footprint.
- `art-director`: `docs/scenery-art-direction.md` (materials, detail by distance, night look, fit beside the OSM facades) and a brief per model.
- `docs/agents/modeller.md` and `docs/modelling/README.md`: how this repo runs headless Blender 5.3 through the gate, and the lessons page each run adds to. Build scripts live in `scripts/scenery/`; every GLB is produced by its script.

**4. KSFO** (`modeller`, one run per model, then art-director review)
- Tower and International Terminal, judged from the cab, from across the field and from close up, by day and night.
- **Stop for the owner:** stills and the running app, with remaining shortfalls listed. The look, budgets and manifest are settled here.

**5. The other airports** (after approval)
- A dossier and briefs per airport, then modellers in parallel, one worktree per airport with no shared files. Shared Blender helpers are settled in step 4 first.
- The owner reviews each airport as it is finished.

**6. Modder kit**
- `MODDING.md`: a Scenery section (format, finding OSM ids, scale, origin and axes, single-sided towers, night lights, budgets, testing, sharing), using KSFO as the walkthrough.
- `check_scenery.py`: standard-library Python, so it also runs in Blender's own Python. It checks manifest, files, triangles, textures, scale and double-sided towers, and is bundled beside `update-mods.ps1`. The airports listed on TC3D-461 must pass it.
- `USER_GUIDE.md`, `docs/architecture/scenery-and-cab.md` (Tasks row), `docs/remote-access-architecture.md`, changelog.

## Verification

- **Unit tests, red first:** manifest parsing and errors, precedence (user scenery, user tower, official, disabled), OSM id to `elementKey`, hiding only after load, night-light curve; Rust and dev-server discovery of `scenery`; the checker against deliberately broken mods.
- **Gates:** Biome, typecheck, vitest, clippy and cargo test, as in `docs/agents/orchestrator.md`.
- **In the app**, headless and then desktop with `--agent`, at each airport: models sit on the ground, no OSM building shows through, the cab view is clear, night lights fade in, an inset and a remote browser match the main view, and disabling the mod brings the OSM buildings back.
- **Performance:** frame time at KSFO, main view plus two insets, before and after.
- **Installer:** a production build contains no scenery; it downloads it from a published release.

## Risks

- **Weekly usage is at 80%** (Fable alone 5%). Ten models with render loops are the expensive part, so step 5 may have to wait for the weekly reset. A Fable pass on a model is asked for each time.
- **Likeness:** the Theme Building, TWA and the KDEN tents are curved shapes; expect more rounds than for the towers.
- **Repo size:** GLBs stay in git history, so only reviewed models are committed.

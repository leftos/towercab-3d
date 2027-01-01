# Custom scenery: look guide

How a modelled airport building looks in TowerCab 3D: its materials, its glass, what is modelled and what is painted, its lights at night, and how it meets the ground. It is for anyone building a scenery model, inside this project or not, and for the reviewer who judges it.

Status: **proposed**. The owner approves the look on the KSFO models; until then every number here is a target to build to, and a still that looks wrong while meeting its number is a reason to change the number.

The buildings around a model are drawn by the OSM facade shader (OSM: OpenStreetMap, the source of every ordinary building). Its look is [osm-facade-art-direction.md](osm-facade-art-direction.md). The approved scope and file format are in [plans/custom-scenery.md](plans/custom-scenery.md).

## 1. Fixed rules

- Exteriors only. No rooms, furniture or people. The exception is a tower cab, whose room is drawn: see [another author's tower cab](modelling/README.md#bringing-in-another-authors-tower-cab).
- The building as it stands today. Where sources disagree, recent dated footage wins.
- **A part or light with no recent proof is built in its last proven state** (proposed), and the brief gives the date of that proof. Work that is only planned or under contract is not built, however likely it is. The owner may rule otherwise for one building, and its brief then says so: the KLAX Theme Building is lit violet, as in 2016.
- No airline logos, no company logos, and no photographs used as textures. The airport's own logo is allowed where the real building carries one, and so is plain lettering that is part of the building (a terminal's name). Both are drawn as shapes. The owner allows one airline's name, the red "TWA" sign on KJFK's Flight Center, since it belongs to the landmark: plain upright letters, never the airline's own lettering. The exception is [another author's tower cab](modelling/README.md#bringing-in-another-authors-tower-cab), which keeps a few of its small photographs after the checks there.
- The glTF **emissive** channel (light a surface gives off by itself) means "lit at night". The app keeps it off by day and fades it in after dusk while Day and night light is on. Never use it to brighten a surface by day. A `"cab"` model (the room inside the control tower) is the exception: its emissive shows by day and night, unless it has a flashing light.
- Every material is **single-sided**: a face is drawn only from its front. A tower must be, so the controller sees out through the back of its walls.
- Budgets: 60,000 triangles for a tower, 150,000 for a building, textures 2048 px or smaller on a side, 5 MB per GLB.

## 2. Target look

**A clean, accurate architectural model under real daylight.** At 300 m it should pass for the real building in a photograph. At 20 m it should look well built and plain, not photographic.

- **Realism comes from proportion, silhouette and joint lines**, in that order. A wrong roof curve is a failure; a missing door handle is not.
- **Clean, in service.** The building looks maintained and a few years past its last wash. Weathering changes a surface by at most 6 L* (CIE lightness, 0 black to 100 white) and is never the first thing noticed.
- Allowed weathering: faint vertical streaks under ledges, slight darkening at the foot, small tone differences between panels (2 L* or less). Not allowed: rust runs, stains with hard edges, chipped paint, moss, scratches.
- **Colour comes from the real material.** Neutral materials stay under chroma 8 (CIE C*, distance from grey). Only a documented accent colour goes higher.
- **An accent is matched on the screen, not in the file** (proposed). Measure it in the newest daylight photo, in sun and in shade, and work the base colour back through the tone curve (section 3). In the app's still its chroma is no higher than the photo's plus 5. It has a material of its own, and no other surface borrows it.

### Beside the OSM buildings

A model has more shape than its neighbours. It must not also have more brightness, contrast or colour, or it looks pasted in. The facade shader's walls are pale, flat and slightly warm or neutral, with dark glass.

- **Same light.** In one still, the model's sunlit white or concrete wall is no more than 8 L* lighter than the lightest sunlit OSM wall facing the same way, and its shaded wall is no more than 10 L* darker than a shaded OSM wall, nor 10 L* lighter unless it is a white wall, which may stand out more.

  This is for upright walls: a face that leans up to the sun may be 12 L* lighter (proposed), and never over L* 80, but for a landmark's white shells, which may reach L* 83 there ([guide](modelling/README.md#traps)).
- **Same glass.** Terminal glass meets the facade guide's targets at noon: L* 45 to 62 with b* -4 to -12 at 1 km (b* is the blue to yellow axis; negative is blue), and L* 15 to 32 within 300 m.
- **Same foot.** The model darkens toward the ground as the OSM walls do (section 8).
- **Same far tone.** From 1.5 km the model is a pale, low-contrast shape known by its outline. If its colour or contrast finds the eye before its outline does, it is wrong.
- **Same windows** (proposed). A plain filler block that stands between OSM buildings carries their window grid, by day and lit at night. A blank wall is right only where a photo shows one.
- A signature building may be the best thing in the view. It earns that by silhouette, never by saturation or glow.

## 3. Materials

**PBR** (physically based rendering) describes a surface by base colour, roughness (0 mirror, 1 chalk) and metallic (0 or 1). Colours are sRGB hex. Pick one colour per real material from its row, or a sourced one within 5 L* of the row, and keep it across the model.

| Material | Base colour | Roughness | Metallic | Notes |
|---|---|---|---|---|
| White metal panel | `#E4E5E3` (`#D9DAD8` to `#EBEBE8`) | 0.40 to 0.55 | 0 | Paint covers the metal, so metallic is 0 |
| Grey painted panel | `#B9BDBF` (`#8F9498` to `#C3C5C6`) | 0.40 to 0.60 | 0 | Metallic-flake paint: roughness 0.35 to 0.45, still metallic 0 |
| Precast concrete, smooth | `#C9C5BC` (`#BDB8AE` to `#D4CFC4`) | 0.80 to 0.90 | 0 | Same tones as the OSM precast |
| Board-marked or raw concrete | `#B5B1A8` (`#A29E95` to `#BDB8AE`) | 0.85 to 0.95 | 0 | Board lines in the normal map |
| Painted or rendered shell concrete | `#E9E6DE` (`#DAD6CB` to `#EBEBE8`) | 0.70 to 0.85 | 0 | Smooth; a curved shell shows every facet |
| Clear glass (cab, shopfront) | `#161C20` (`#14191C` to `#2A3338`) | 0.08 to 0.15 | 0 | Section 4 |
| Coated or tinted glass | neutral `#2B3138`, blue-green `#1E3034`, bronze `#3A2E24` | 0.10 to 0.20 | 0 | Section 4 |
| Standing-seam roof, painted | `#C3C5C6` or the sourced colour | 0.85 to 0.95 | 0 | Raised seams every 0.4 to 0.6 m, in the normal map |
| Standing-seam roof, bare metal | `#A9ACAE` | 0.45 to 0.60 | 1 | Weathered zinc or aluminium, never mirror-like |
| Tensile fabric | `#E9E6DE` (`#DAD6CB` to `#F0F0EE`) | 0.75 to 0.90 | 0 | Stretched roof membrane; two skins, section 5 |
| Exposed steel, painted | sourced colour; white `#E4E5E3`, grey `#7F858A` | 0.45 to 0.60 | 0 | |
| Exposed steel, galvanised | `#9EA3A6` | 0.55 to 0.70 | 1 | Rails, ladders, masts |
| Stainless or anodised cladding | `#C3C5C6` | 0.35 to 0.50 | 1 | |
| Dark gaps, louvres, soffit recesses | `#3A3C3E` | 0.80 to 0.95 | 0 | The darkest opaque surface allowed |

- **White stops at `#F0F0EE`.** The app squeezes bright values, so a purer white loses its shading. **Black stops at `#14191C`**, and only for glass.
- **Metallic is 0 or 1.** A value between is allowed only where a texture blends across an edge.
- **Level surfaces are matt** (proposed). A roof, deck, box top or parapet top that faces the sky has roughness 0.85 to 0.95 and reflection 1, whatever its row says; the rows' figures are for walls. Seen at a low angle toward a low sun, a white roof of roughness 0.45 measured L* 93 and one of 0.65 still 88, beside concrete of 0.85 at 65. No level surface passes L* 80 in any still.
- Nothing but glass goes under roughness 0.35: a glossy wall shows the generic sky, not the airport.
- Use at most 12 materials per model. Each one costs a separate draw.

### The app's tone curve eats dark colours

The app maps light to the screen with Khronos PBR Neutral, which takes the lowest of the three channels off all three. For a colour whose lowest linear channel `m` is under 0.08, the screen shows `colour - m + 6.25 m²`. Two things follow:

- **A dark tint comes out darker and far stronger than it was made.** A warm glow of (0.020, 0.014, 0.008) reaches the screen as brown paint, `#1D1301`. Keep any light or colour under 0.08 nearly neutral: lowest channel at least 0.85 of the highest.
- **Work a dark colour out backwards,** from the screen colour wanted to the linear value that gives it, and write both in the brief. Blender's stills do not show this.
- **By day, start from this** (proposed): a sunlit wall reaches the curve at about 0.58 of its linear base colour. That gives back both sunlit walls measured at KSFO, L* 56 and 71. A photo's dark colour used as the base therefore comes out far too dark: a body seen as `#3B3E3F` needs a base near `#6A6D6E`.

### What the renderer ignores

CesiumJS reads glTF base colour, metallic-roughness, normal and emissive maps, vertex colours, texture transforms and `KHR_materials_specular`. These load but do nothing useful here, or stop the model loading:

- **The occlusion texture has no effect** on a lit material. Section 6 says where to put occlusion.
- **`KHR_materials_emissive_strength`** is not supported. Emissive tops out at 1.0, and section 7 is written for that.
- **`KHR_materials_transmission`, `KHR_materials_ior` and lights** (`KHR_lights_punctual`) are not supported. A file that lists an unsupported extension as *required* fails to load.

## 4. Glass

**Glass is an opaque, dark, smooth surface that reflects the sky.** It is never transparent, but for the two cases below. With glTF alpha mode `BLEND` the renderer draws both sides of a face, so a transparent cab window would tint the controller's own view, and panes would sort wrongly. Every glass material uses alpha mode `OPAQUE`.

The first exception is a tower's `cab_glass_clear`, the see-through copy of the cab panes that the app shows only while it draws the cab seen from outside ([MODDING.md](../MODDING.md#5-build-the-tower-the-camera-stands-in)). It uses alpha mode `BLEND` and stays single-sided.

The second, by the owner's choice, is the cab panes of the [pushback tugs](modelling/briefs/pushback-tugs.md), so that one can look into the cab. They use alpha mode `BLEND`, single-sided.

- Give glass its own material, shared with no other surface.
- Glass that lies open to the sky, such as a skylight, takes other values: [the guide's traps](modelling/README.md#traps).
- Set reflection strength with `KHR_materials_specular`: `specularColorFactor` 2 on all three channels for clear glass (8% reflected head-on) and 5.5 for coated glass (22%), as the OSM glass has. An index of refraction set in Blender has no effect, so check the exported file for the specular values.
- **By day** the pane shows three things: a dark interior, a vertical tone change and the reflected sky. Paint the tone change into the base colour, from `#14191C` at the sill to `#2A3338` at the head. It keeps a pane from reading as a flat navy tile.
- Large glass walls vary pane by pane: up to 3 L* in base colour, and up to 1 in 5 panes with a pale blind (`#6B6862`) over the top 20 to 60%. Cab glass has no blinds.
- **A tilted pane reflects what it faces.** Cab glass leans outward, so from the field it reflects ground and reads dark. That is correct; do not lighten it. Model the true lean angle.
- **A tint seen in dated photos** may go into the base colour, up to C* 15 and no lighter than `#2A3338`. Name the photo in the brief.
- **Frames and bars round the panes are geometry** in a dark matt paint wherever photos show dark frames round pale panes. A bar painted on the glass takes the glass's reflection and vanishes by day. Round panes that are dark too, or that are lit at night and seen from 1 km, bars under 0.10 m go on the glass picture instead: modelled, they break into crawling specks. Bars on the glass picture lose the glass's reflection through the picture's alpha channel (`specularTexture`), or they vanish by day.
- **Curtain strips may be lighter than tinted glass,** and tinted glass may carry its tint in the reflection (`specularColorFactor` by channel, `specularFactor` under 1), so that it goes dark at night.
- **Never paint** a sky, clouds, a horizon, a neighbouring building or a sun glint into glass.
- **By night** unlit glass is nearly black: L* 2 to 12 in the still. Lit glass is emissive (section 7).

### The cab from inside

The controller's eye is inside the tower model, so everything facing inward can block the view.

- Window glass is a single outward-facing surface with nothing behind it.
- **Mullions** (the bars between panes) and corner posts are closed boxes at their real width. They show from inside, as real ones do.
- The cab roof is a closed slab with a dark ceiling (`#3A3C3E`) no lower than the window heads. Without it, rooftop equipment shows through the roof when looking up.
- **No ledge at the sill.** The wall under the glass and the lowest edge of the glass use the same points, so no face of any width lies between them. A ledge 4 cm wide draws a hair-thin line across the whole airfield. Round walls under flat panes change to the panes' own corners before they reach the sill.
- **A real parapet outside the cab's glass counts as outside deck** (proposed): it may cross the view as a deck does, and the wall under the glass still meets the glass in the same points.
- **Posts and masts that stand in the controller's view** take their real colour from a photo: they are the nearest things on the screen.
- Model no cab floor, consoles, blinds or stairs.
- **Test:** from the manifest's `cameraPosition`, turn a full circle. Between 25° below and 15° above the horizon, only frames, outside railings and the outside deck may cross the view.

## 5. Geometry, texture, or left out

A model has one file and no **LOD** (level of detail: a simpler copy for far away). The same mesh is seen at 20 m and at 4 km, so every detail must read at its own range and disappear quietly beyond it.

At the default 60° view on a 1920 px wide window, one metre at distance `d` metres covers `1663 / d` pixels. Zoomed to 15° it covers about 4.4 times as many.

| View | Distance | Pixels per metre | What carries the building |
|---|---|---|---|
| Close, a camera flown up | 20 to 100 m | 83 to 17 | Edges, joints, frames, railings, material |
| Same field, from the cab | 100 to 1,500 m | 17 to 1.1 | Silhouette, glass against wall, roof edges, floor bands, shadow |
| Across the field | 1.5 to 4 km | 1.1 to 0.4 | Outline and two or three tones |

**The size test.** Measure how far a feature stands out from or sinks into its surface:

- **0.10 m or more: geometry.**
- **0.01 to 0.10 m: normal map** (a texture that bends the light to fake relief), unless it is on the outline as seen from the cab, where 0.05 m or more is geometry.
- **Under 0.01 m: base colour only**, or left out.
- **Exception, a repeated pattern of openings** (proposed): holes under 0.5 m, repeated by the hundred in a screen or grille, are drawn in a tile that wraps both ways, whatever their depth. Cut holes cost the whole budget and flicker once each is about a pixel wide. The opening is one flat tone with no light or shadow painted in it, on both faces of the wall.

| Feature | Close | Same field | Across the field |
|---|---|---|---|
| Overall form, roof curves, lean and taper | Geometry, main dimensions within 1% or 0.10 m of the source, whichever is larger | The same mesh | Must be recognised by outline alone |
| Roof edges, overhangs, parapets, soffits | Geometry with real thickness | Reads as a crisp line | Overhang shadow still reads |
| Cab frames, large mullions and fins | Geometry | Reads as a rhythm | Merges to a tone |
| Fine curtain-wall mullions (under 0.10 m deep) | Normal map and base colour | Reads as a faint grid | Gone |
| Panel joints, board marks, roof seams | Normal map and base colour | Faint to about 300 m | Gone |
| Catwalk railings | Posts and rails as geometry, 0.05 to 0.08 m thick | A light line | Gone |
| Doors and garage doors | Recess as geometry if 0.10 m or more | Tone only | Gone |
| Antennas, masts, rooftop plant over 1 m | Simple closed shapes | Silhouette | Tall masts only |
| Lettering | Raised geometry if over 1 m tall, else base colour | Readable only if it is in reality | Gone |

**Left out at every distance:** interiors, bolts, handles, cables under 0.05 m, hoses, small signs, bird spikes, people, vehicles, jet bridges that move, plants, pavement and kerbs beyond the building's own steps and ramps. A tower cab is the exception for interiors: see [another author's tower cab](modelling/README.md#bringing-in-another-authors-tower-cab).

### Mesh rules

- **Curves:** where straight segments stand in for a curve, the middle of each is at most 0.06 m from the true curve, which is one pixel at 100 m. A 10 m radius needs about 30 segments for a full circle. Shade curved shells smooth, with hard edges only where the building has them. That goes for the inner face of a round parapet too: flat faces there show as facets.
- **Edges:** corners seen at close range get one narrow bevel (0.02 to 0.05 m) or a hard edge, not both kinds mixed on one element.
- **Thin things need two skins.** A canopy, fin or fabric roof is a closed shape with real thickness (at least 0.05 m), because the back of a single face is invisible.
- **Rail infill** (mesh, glass or balusters) is left out, or one flat closed panel. Nothing thinner than 0.05 m is modelled: it flickers as the camera moves.
- **Thin whips and antenna frames may flicker at 1 km**, and are exempt from row 9 of the review checklist. A frame thick enough to hold steady there would be about three times too heavy at 40 m, and a whip heavier still.
- **No faces in the same plane.** Layers sit at least 0.02 m apart, or 0.05 m on faces wider than 20 m; otherwise they flicker against each other.
- **No hidden level face close behind an outer wall** (proposed). Seen almost edge-on it comes through the wall as a line or a row of dashes.

  A roof deck begins 0.6 m or more behind the outer face, its parapet's inner face leaning if need be. A wide deck falls a little toward its middle and a ceiling rises to a point, so that the near half turns away from a viewer at its own height. A shallow slot in a thin wall is a flush dark cell, not a recess. A sloped face must fall away more steeply than the highest view that matters looks down on it, or it still draws a line.

  The cause is the app's 4x anti-aliasing: a pixel's depth is taken at its middle, so a face seen nearly edge-on that only clips the pixel gets a depth metres too near (measured at KSMF and KMRY). It shows while its angle to the line of sight, in radians, is above 0 and under d / (2 f b): d the distance, b how far behind the wall it begins, f 1663 pixels for a 60 degree view and 7292 for 15.

  Turn the face away from the viewer, or begin it further back; a gentle slope just behind a rim is the worst case. Behind a rim comes a steep drop, then a deck that begins 1.5 m behind the outer face.
- Spend triangles on the outline first. On a tower, about half the budget belongs to the cab, its roof and its deck.

## 6. Textures

- **Trim sheets** come first: one texture holding strips of joints, edges, vents and frames that many surfaces share. **Tiling textures** cover large walls. An **atlas** (one texture packed with unique pieces) is for lettering and one-off parts. No texture is unwrapped to a whole building.
- **Texel density** (texture pixels per metre of surface): 128 on walls, roofs and trim, never under 64 or over 256. Lettering uses 256. A 2048 px texture at 128 covers 16 m, and neighbouring surfaces stay within a factor of 2 of each other.
- **A tile must not show as a pattern.** No single mark in it may be picked out at 300 m, where a large wall shows many repeats. Break up walls longer than three repeats with vertex colour.
- Dimensions are powers of two. At most six images per model, at most two of them 2048 px. A small file is not a small texture: every 2048 px image takes about 22 MB of graphics memory once loaded.
- Draw joints as soft lines, never pure black. On white and pale walls a joint is 0.92 times the wall's colour and 0.03 m wide, in the base colour only. An upright joint with a photo as its source may be drawn at 0.88 of the wall and 0.04 m wide. In a still from 250 m or more, no row of pixels along a joint is more than 3 L* darker than the panel beside it.
- **A large plain wall has a tile of its own that wraps both ways,** never a strip of the trim sheet. As the renderer shrinks a sheet, each strip's edges mix with the gutter and its neighbours: on the first terminal that drew a line 7 to 14 L* dark at every cut in the wall. On a sheet, fill each gutter with its own strip's edge colour, half to each side.
- Normal maps use the glTF (OpenGL, green up) direction at strength 1.0 or less, with no large shapes painted in.
- Every texture is drawn, generated, or under a licence that allows redistribution, with its source recorded beside the model.

### Light and shadow in textures

- **No baked sunlight, cast shadow, highlight or sky colour.** The app draws the sun and real shadows for the hour, and a painted shadow is wrong for most of the day.
- **Ambient occlusion** (the soft darkening in corners that light reaches badly) goes into vertex colour or base colour, since the occlusion texture is ignored.
- It multiplies the colour by no less than 0.75, and by no less than 0.60 inside deep recesses and under soffits. It fades out within 1.5 m of the corner that causes it.
- **Test:** seen without lighting, no one can tell from the base colour where the sun is.

## 7. Night

The facade shader's lit windows set the scale. A model joins them; it does not outshine them. The app draws every light of a scenery model but red lamps, flashing lamps and a cab's at 0.65 of the value painted, so keep to the levels below and do not make up for it. Values are linear light, as glTF stores `emissiveFactor`; an emissive *texture* is sRGB, so use the hex column there.

| Light | Linear at full | Used for |
|---|---|---|
| Warm, 2700 K | (1.0, 0.70, 0.40) | Lobbies, older interiors |
| Neutral, 3500 K | (1.0, 0.84, 0.64) | Public halls |
| Cool, 4500 K | (0.82, 0.88, 1.0) | Offices, concourses, workspaces |

| Part | Level (multiplies the colour above) | Texture hex at that level |
|---|---|---|
| Terminal glass, lit | 0.45 to 0.80, average 0.60 | At 0.60: warm `#CBAD86`, neutral `#CBBCA7`, cool `#BAC0CB` |
| Office or shaft windows, lit | 0.40 to 0.80 | As above |
| Entrance canopy underside | up to 0.80 | Neutral |
| Cab glass | (0.044, 0.041, 0.038) at the sill to (0.030, 0.028, 0.026) at the head, joints 0 | `#3B3937` to `#302F2D`; on screen about `#211D18` to `#16120E` |
| Fabric roof lit from inside | 0.05 to 0.20 | Brightest near the masts or base, as footage shows |
| Floodlit wall or shaft | 0.05 to 0.25 of the wall's own colour; for coloured light, compare luminance, not each channel (proposed). Where one light falls on two paints, the limit counts on the lighter one, and a dated film decides how light the darker one looks | Only where footage shows floodlighting |
| Everything else | 0 | |

- **A terminal is about 85% lit**, evenly, in runs of whole bays: a glowing ribbon, not a checkerboard. Mix about 20% warm, 40% neutral and 40% cool unless footage shows one colour.

  The generic OSM terminal is lit about 60%, in long stretches of one tone with dark stretches between them, at 0.55 of the facade's base (`FACADE_LIGHTS`, `LIT_BASE`), so this share and section 7's terminal glass level stand above it.
- **A dark run is one storey high at most** (proposed), and a dark line at each floor parts the storeys, so that a tall wall reads as level ribbons. Blocks of dark bays over several storeys read as a chessboard from the tower.
- **A wing whose night look is an estimate stays under the part the building is known by** (proposed): its lit panes are at most 3 L* over that part in the same still, even where that takes a level under the table's.
- **Vary each pane:** 1.0 at the head falling to 0.65 at the sill, for ceiling light. Frames stay dark, and this grid is most of what reads at night.
- **The cab is dark.** Controllers work in dim light, so its glass barely glows. A bright cab is the commonest mistake. The glow is nearly neutral, a little stronger at the sill where the desk lamps are, and the joints between panes stay black in the glow image: without them the band reads as one painted ring.
- **Unlit walls take the ground's bluish tint at night,** like the concrete beside them: a white wall at L* 11 to 17 and a grey one at 6 to 13, both with C* within 3 of that concrete's; (proposed) a wall whose own paint is warm, C* 5 to 8 in the file, may reach C* 7, and one whose paint is over C* 8 by source may reach the chroma of a dated night photo plus 5.

  A face the controller looks at from the cab stays under C* 7, except a small piece of a sourced accent paint: over a roof no more than 1.5 m high in sight, before or beside a wall no more than 50 pixels in either direction from the cab at 60 degrees. It keeps its paint, up to C* 20 at night, if it is darker than what is beside it. That is the app's light to get right. Never warm a wall's base colour to cancel a blue night.
- **Floodlighting is painted as a soft gradient** from the lamp outward, since models carry no lights. It has no hard edge, and no pool of light is painted on the ground.
- **A wall lamp that burns is a hanging lens** of at least 0.4 m, dark by day, with a soft wash on the wall behind it. A lens that only looks down is not seen from the cab, which then shows a grey patch instead of a light.
- An accent colour (a lit crown or a coloured band) is allowed only from footage. Where the real one changes colour, use the one it shows most often.
- **Obstruction lights** (red warning lamps for aircraft) go where the real ones are. Each is a closed lens 0.5 m across, larger than life so it survives at 1 km, with base colour `#C4756F` (proposed, first used at KOAK) and emissive (1.0, 0.05, 0.02). The earlier `#5A1512` turns nearly black by day; a model that has it takes the new colour when it is next built (TC3D-592 for KSFO, KLAX and KDEN).

  By day the sunlit half measures L* 30 to 45 (proposed). They flash where the real ones flash, and burn steadily where no source shows it. All of them share one material named `obstruction_light`, used on nothing else, so the app can find them; the model itself holds no animation.
- Street lamps, apron masts and signs that are not on the building are left out.
- **By day** nothing glows. Judge every model at noon with its lights authored, to prove it.

## 8. Meeting the ground

The app sets the model's origin on the terrain at one point. The terrain elsewhere under the building can be higher or lower, and it changes with the terrain quality setting.

**That terrain is not the real ground** (proposed). With terrain flattening on, the default, the app levels the airport between its runway thresholds, which can lift or lower a building by metres, and the field elevation does not follow it. So a new tower gives `cameraPosition.heightAboveGround`, which stands the eye on the ground the app draws under the tower, and `cameraPosition.height`, over the field elevation, for until that ground is known.

`height` is worked out from the drawn ground, then measured there. The eye must stay between sill and window heads with flattening on and off, at either number.

- **Origin:** the centre of the footprint at finished ground level, height 0. Where the ground slopes, set the manifest's `height` so the side the controllers see meets the ground correctly; the skirt covers the rest.
- **Skirt** (wall carried on below ground so no gap shows): every outside wall, column and stair continues straight down below height 0, by 3 m on a tower and 5 m on a building.
- Where the terrain under the footprint varies by more than 3 m, the skirt is that variation plus 2 m. State the depth in the model's notes.
- The skirt uses the wall's own material, darkened as below, with no detail. It has no plinth or step that would show as a ledge if the ground is low.
- **Keep the first 0.5 m above ground plain.** Doors run straight down into the skirt, and no sill, lettering or trim depends on the exact ground line.
- **Contact darkening**, in vertex colour, matches the OSM walls: 0.84 at height 0, rising to 1.0 at 1.4 m, with a further 0.7 in the bottom 0.15 m and on the whole skirt.
- No ground plate, pavement, grass or painted shadow around the base. The satellite image is the ground.
- The model covers the whole footprint of every OSM building it replaces, so no bare patch or old roof outline is left beside it.
- **Look at what the app draws before counting on a neighbour.** The app leaves out some outlines that OSM holds, mostly those that also have building parts. Before a brief says a building hides a wall or carries a tower, find it in a still from straight above with the model switched off.
- **Close the ground under an overhang.** The satellite image shows the real roof there, as a bright band inside the shade. A recess open at the front gets a floor 0.3 m up, in the dark-gap row's colour since the app's shadows can let sun in there (L* 30 at most, proposed), out to the building's edge, with its front face running down as the skirt.

  The same goes for the strip outside a wall under an overhanging cap or eave (proposed): the floor stays within the overhang, and its top falls outward from the wall.
- Small OSM roofs that really stand on a raised road the app does not draw are hidden with the model.

## 9. Review checklist

Judge stills from the running app, not from Blender: its lighting and tone differ. Set 3D buildings to All, turn on shadows and lighting, hide the interface, and keep the default 60° view unless the row says otherwise.

**Stills to take**, each with OSM buildings in frame: close (40 m), same field (300 m and 1 km), across the field (3 km), and 1 km zoomed to 15°. Take each at noon, with the sun under 10° high, and at full night at the default Night brightness. For a tower, add a full turn from its own cab at noon and at night.

Measure L*, b* and C* as medians over a patch of one surface, never over a whole still. A scenery model takes no shadow (only a tower cab does), so **Building shadows** does not change its walls.

| # | Check | Pass |
|---|---|---|
| 1 | Outline at 3 km, filled in flat grey | Someone who knows the airport names the building |
| 2 | Proportions against dated footage from the same angle | Main heights and widths within 1% or 0.10 m, whichever is larger |
| 3 | Current state | Every part matches the newest cited footage; unconfirmed parts are listed |
| 4 | Sunlit and shaded walls beside OSM walls | Within 8 and 10 L*; a shaded white wall may be lighter by more (section 2) |
| 5 | Neutral surfaces | C* under 8; no accent without a source |
| 6 | Weathering | 6 L* or less; not noticed first |
| 7 | Glass at noon | Within the L* and b* targets; no flat navy, no painted sky |
| 8 | Curves at 100 m | No visible corners on the outline, no shading creases |
| 9 | Small detail at 1 km, two stills with the camera moved 1 m | Nothing flickers, breaks up or turns to dashes; thin whips and antenna frames are exempt (section 5) |
| 10 | Large walls at 300 m | No repeating mark |
| 11 | Low sun | No shadow or highlight that disagrees with the sun; no level surface over L* 80 |
| 12 | Noon with lights authored | Nothing glows |
| 13 | Night, beside lit OSM windows | Average lit pane no brighter than theirs; frames dark; unlit glass L* 2 to 12; unlit walls within section 7 |
| 14 | Night, the cab | L* 5 to 13 and C* under 8; every joint seen at 60 m; darker than any lit terminal window |
| 15 | Night, obstruction lights | Red, visible at 1 km, in the documented places |
| 16 | Ground line, all the way round | No gap, no floating edge, no buried door |
| 17 | Replaced OSM buildings | None shows through; no uncovered patch |
| 18 | View from the cab, at the set eye height and 1 m above and below | Only frames, railings and deck cross the view (section 4); no line at the sill |
| 19 | Logos and photographs | No photographs, no airline or company logos; the airport's own logo only where the building has it. [A tower cab](modelling/README.md#bringing-in-another-authors-tower-cab) keeps a few checked photographs |
| 20 | Budgets, single-sided materials, opaque glass (section 4 has the exceptions), no required unsupported extension | All met |

A finding names the row it fails, the still and the part. A row that could not be checked is reported as unchecked, never as passed.

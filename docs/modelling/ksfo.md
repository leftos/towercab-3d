# KSFO: what the models taught

Lessons met while building this airport's models. The facts are in the [dossier](dossiers/ksfo.md); what holds for every model is in [the guide](README.md).

## Control tower

Built by `scripts/scenery/ksfo/tower.py`: 20,100 triangles, 1.0 MB, 8 materials, 5 images. The foot is a skirt 3 m deep, hidden inside the Terminal 2 block.

### Measuring the real tower

- **Check a brief's numbers against each other before building.** The first notch table put the glass ribbon up to 0.5 m in front of the shell's edge between 20 and 43 m, though the text said it was set back. Nobody sees that until the two are worked out at the same height.
- **Solve the camera of a photo instead of scaling the photo by eye.** The lidar gave two circles that every photo shows, the crown rim and the cab roof rim. Fitting them to their pixels gives the camera's place, direction and lens to a few centimetres. After that any pixel can be followed back to the shell. It corrected the flare by up to 0.8 m in diameter, the slots by 1 m in height and the panel count from 88 to 60.
- **Read the raw lidar, not only its roofs.** Two ring joints stick out of the skin just enough to be caught, so the file holds two complete outlines of the shaft with its notch, at 29.5 and 44.5 m. They also fixed the height of a ring at 2.49 m.
- **A tilted roof does not mean tilted windows.** The first fascia hung parallel to the roof rim and looked too deep beside the August 2025 photo. Three solved photos show its lower edge level.
- **Blend the still over its photo** at half strength. Side by side, a slot 1 m too high passed; blended, it showed at once.
- **Go by a photo that looks straight at a place before guessing what is there.** The first build had a tenth slot at bearing 234 and twelve whips spaced evenly round the rim. One dusk photo from the south-west shows plain skin there, and the masts in their real, uneven places.
- **A solved camera also tells how good a table is.** Seen from the dusk photo's own camera, seven of the eight masts stand within 0.45 m of the real ones and their tops within 0.1 m. The one at bearing 90 cannot be picked out: panel aerials stand where it should show.
- A cropped or straightened photo has its lens centre outside the middle of the picture. The June 2025 photo fitted to 5 pixels with the centre fixed and to 2.4 with it free.

### Building it

- **Name points on the skin by panel and ring, not by angle and height.** The mesh then runs along the leaning joints, a slot is simply a column of cells left out, and one texture tile is one panel everywhere.
- **Let the joints lean with real height.** Where the top two rings tilt, a lean taken from the ring's number put a visible kink in every joint.
- **Two surfaces that meet need the same points on their shared edge.** The skin is cut along the notch where joints cross it; the cheek is built from those same crossings. The report of open edges in `tower_measures.json` found every miss.
- **A level deck inside a leaning wall comes out through the wall** where the wall is tallest. The cab roof deck showed as a black crescent on the fascia until the inner wall leaned in too.

- **A ledge 4 cm wide crosses the controller's view.** The sill between the drum and the glass showed as a thin arc 7 degrees below the horizon, all the way round, though every ray cast from the eye had missed it. The glass now starts 2 cm above the ledge, so the ledge slopes away, and the script checks each face near the glass instead of casting rays.

- **Test a flat piece against a round one at its corners, not on the middle line.** The strip from the ribbon reached the cab drum in the middle and stopped a metre short at both sides. Its end now follows the drum, and the script looks for the gap at five places.
- **The inside of a round parapet needs its own normals,** pointing at the axis. With flat faces both parapets showed facets from the controller's eye, 10 m away.
- **A small part in a trim-sheet material needs its texture spot set.** A box made without one takes the middle of the sheet, which here is the cheek's ribs. The masts are pinned to the dark strip, and the script reads the colours back out of the GLB.

### Blender 5.3 and glTF

- Specular IOR Level 1.0 on the Principled shader leaves the exporter as `KHR_materials_specular` with a colour factor of 2, which is the look guide's clear glass. The GLB read back from disk confirms it.
- The Khronos PBR Neutral view transform turned the slots and the ceiling almost black, darker than their base colour. The stills use Standard.

### Still open

- Whether the red lamps flash, and where the second one sits. The one at bearing 218 is seen lit. Their material is `obstruction_light`.
- The shell's highlight and the green-blue of the cab glass, in the app. In Blender's stills the glass mostly mirrors the plain grey ground, and the shell looks flatter than in the photos.

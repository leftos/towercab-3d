# Rain and snow in Cesium: mock record

Issue: TC3D-151 (Draw rain and snow in Cesium, depth-aware). The page held stills and short clips from the app at the KSFO tower, looking at a building about 210 m away, drawn by the spike on the branch `spike-tc3d-151`, with the old Babylon rain and snow beside them.

**How should rain look?** A: the old look, bright dashes that jump about 15 m between frames. B: real speed, 4 to 7 m/s, with streaks of 14 to 23 cm. C: twice real speed.

**Answer:** B.

**How should light, moderate and heavy rain differ?** A: by the real rain rate, drops 1 to 4 to 9. The other lane was the old fixed steps, 1 to 15 to 50.

**Answer:** A.

**Which snow?** A: small flakes, about 12 mm, 80% solid. B: large flakes, about 22 mm, 95% solid.

**Answer:** B.

**In dense fog, do the drops fade?** A: full strength. B: fading at 30 times the app's fog density.

**Answer:** A.

**How do rain and snow start and stop?** A: at once. B: building up over 4 seconds and thinning out over 5.

**Answer:** B.

**Does lightning light the rain?** A: no. B: the flash is added to the drops.

**Answer:** B.

Every lane's constants, the technique and the measurements are in the spike's comment on the issue.

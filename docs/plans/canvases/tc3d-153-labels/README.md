# Aircraft labels on a 2D layer: mock record

Issue: TC3D-153 (Draw datablocks and leader lines on a 2D layer). The page drew twelve labels with the real layout code over stills of KSFO from the cab, by day and by night.

**How should the followed aircraft's label look?** A: cyan text and border on the black box of every label. B: the same on a dark blue box, `rgba(0,50,80,0.85)`. C: B at 1.2 times the size.

**Answer:** B.

**Outline and box of ordinary labels?** A: no outline, box at 85% black. B: a thin dark outline on the same box, which hardly shows. C: the outline on a box at 50% black, where green text loses contrast over a bright sky.

**Answer:** A.

**Label spacing?** A: every label spaced as if it were 90 by 36 px. B: each label's real measured size.

**Answer:** B.

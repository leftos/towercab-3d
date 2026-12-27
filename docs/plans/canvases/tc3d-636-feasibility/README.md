# TC3D-636 feasibility: pictures and trial scripts

The record is [the research note](../../../research/2026-12-26-us-airports-and-runways-feasibility.md); `index.html` shows its pictures. The scripts are the trials' own, kept as starting points and not maintained:

- `eyes/`: `download.py` fetches a square of each laser survey, `analyze.py` finds the roof and the eye; `fields.csv` has the result for every covered field (`eye_app` is the height to ship, `roof_lat` and `roof_lon` the position, `clear` and `why` the rule).
- `data/`: `parser_fixed.py`, the pavement parser with both halves of its fix; the counts of missing runway heights and the comparison of height sources.
- `buildings/survey_airport.py`: one airport's survey and OpenStreetMap footprints to a scenery folder.
- `ground/`: the airfield surface with the fix for insets, and the change to the app the trial made.
- `lights/`: the light positions of KSFO, and both ways of drawing them.

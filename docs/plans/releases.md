# Release plan

The owner's plan for the open release and the one after it. Linear's release placeholders (`vNext`, `vNext+1`) are the record of each release's issues (`linear release status towercab-3d`); this file holds each cut's theme and reasoning, and the lists below are the issues each slot held when the plan was made.

| Release | Theme | Contents |
|---|---|---|
| `vNext` | Live traffic and CRC in the cab, snow and water, a new airfield ground, no Babylon, and most open faults | ADS-B traffic (TC3D-872, 874, 875, 670, 815); CRC on the cab monitors (TC3D-727, 725, the trial first); snow and standing water (TC3D-786, 795, 796, 797, 798, 799, 800, 801, 497, 606, 809); airfield surface (TC3D-210, 562, 563, 564, 593, 738, 708, 581, 516); drop Babylon (TC3D-155, 156, 157, 158); remote access (TC3D-176, 175, 232, 231, 187, 178, 216, 217, 243, 559, 596, 601, 664, 514, 555, 627, 669, 705, 775); KJFK and KIAD models (TC3D-469, 470, 653, 656); aircraft models (TC3D-853, 854, 855, 858, 866, 496, 594, 617, 805, 598, 597); motion and replay (TC3D-523, 524, 654, 665, 666, 704, 707, 711, 734, 758, 759, 760, 802, 807, 810, 817, 865, 869, 363, 703, 733, 828, 829, 813, 814, 756); insets (TC3D-615, 479, 489, 491, 492, 494, 499, 522, 527, 659, 765, 803, 811, 532, 480); small faults (TC3D-473, 476, 515, 521, 528, 529, 530, 589, 590, 603, 626, 633, 640, 493, 706, 712, 741, 755, 757, 789, 808, 838, 839, 862, 863, 867, 856, 688, 871, 812); tooling and draw cost (TC3D-502, 735, 736, 782, 616) |
| `vNext+1` | Generated airports and buildings, night lights, scenery polish | Generated US airports (TC3D-642, 643, 644); buildings from the OSM planet (TC3D-168, 169, 170); aircraft and airport lights (TC3D-870, 71); scenery polish (TC3D-739, 592, 508, 533, 595, 631, 710, 744, 751, 752, 761, 762, 764, 771, 777, 779, 785, 840, 724, 355, 510) |
| unplaced | Everything else | Trees and roof props (TC3D-171, 172), photorealistic tiles (TC3D-174), the rest of the design track, cameras, vNAS crate hardening, docs, tooling, dependency PRs and singles, until a slot frees |

Upkeep (TC3D-860, 864, 714) runs beside `vNext` and never holds its cut.

An issue joins a later slot with `linear release add towercab-3d --slot K <ID>`, and leaves every release with `linear release remove`.

## Rules

- A review finding booked while an item is built joins `vNext+1`, unless it blocks a `vNext` item's merge or is a security or data-loss bug; those join `vNext`.
- Urgent and High issues still join `vNext` through `linear sync-priority`, as `docs/plan-operations.md` gives it.
- Every release's GitHub notes show its major visual changes in screenshots beside the same view in the release before it and in v0.2.0-alpha (the `prepare-release` skill, Step 8). For v0.3 they stand in the v0.3.0-alpha notes, linked from v0.3.1-alpha's.
- A release cut moves every slot down one (`vNext+1` becomes `vNext`, and so on), so the plan above shifts with it.

# TC3D-432 mock: a tower facade look (settled)

Question: which look should control towers near the field get (KSFO, KOAK, KSJC; 400 m and 100 m; 12:00 and 22:00)?

- Lane A: grey concrete shaft with narrow vertical window strips, a glazed cab band over the top 4.5 m with thin mullions over a 1 m dark catwalk band; dark green-grey tinted glass, the cab glowing dim warm at night.
- Lane B: the same shaft and cab with blue-green reflective glass that picks up the sky; the cab dark at night.

Answer (owner): lane B. Also, an untagged building part directly under a tower cab part of the same building (KSFO's shaft, way 462265110) is typed as the tower's shaft by the lookup build. Recorded on TC3D-432.

Rebuild: `RECIPE.md` beside this file with `prototype.patch` (class TOWER 15, `u_towerVariant` 1 for lane B); the stills were never committed.

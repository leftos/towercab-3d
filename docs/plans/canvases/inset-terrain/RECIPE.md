# TC3D-501 inset terrain comparison: rebuild recipe

`index.html` compares one inset drawn with the main view's terrain and cache values, as today, with its own default settings and with the medium step. `shoot/shoot-inset.mjs` holds the lanes and views and sets the two globe values by hand after the inset loads, failing if the app overwrites them.

Rebuild the pictures with steps 1, 2, 4, 6, 7 and 8 of `../graphics-ultra/RECIPE.md`; step 6 needs that page's stills (step 3) too. They live in the untracked `.tmp/mocks/inset-terrain-src/`, and the review copy in `.tmp/mocks/inset-terrain/` embeds them.

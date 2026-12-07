# Liminal Spaces Game: the fresh scene (7 Dec 2026)

Step 1 of the build order in the brief (`claude/new-game-brief.md` in the Claude Project). Matt connected the folder to build to: `C:\Users\matt_\AppData\Roaming\creator-hub\Scenes\Github\LiminalSpacesGame`, a git repository whose remote is `github.com/bigyellowfishes/LiminalSpacesGame`. That folder is now the only source of truth. The old scene, `Scenes\Liminal Space Test`, was read and not changed.

**Nothing here has been seen in the Explorer.** It has passed the type check, the SDK build and a check of 200 generated malls.

## What is in the folder

- `src/`: the old scene's code, cut down and changed as below.
- `tools/`: checks that run without the game, and the asset copy. They live in the scene folder this time so they cannot be lost with a chat.
- `scene.json`, `package.json`, `tsconfig.json`, `main.crdt`, `.dclignore`, `.gitignore`, `README.md`, `AGENTS.md`, `CLAUDE.md`.
- `Design/`: Matt's GDD (already there) and this file.
- **Not yet there: the models and textures.** See "Assets" below.

## What changed from Liminal Space Test

**Places.** `places.ts` went from 45 kinds of place to five builders: `food_court`, `unfinished_wing`, `toilets`, `unfinished_room` (new: the unfinished builder at shop-unit size, so it can also take rooms upstairs) and `empty_unit`, plus the stairwell. All other frontage is shuttered units. The car park is out until the garage is built as its own section.

**How many of each.** The old rule was one of each kind per mall. With five kinds that would leave almost nothing to walk into, so a kind may now repeat. Counts follow the length of shop frontage (`PLACES_PER_FRONT` in `config.ts`). Over 200 malls: 1 food court, 2 sets of bathrooms, 2 unfinished wings, about 10 unfinished rooms (4 to 13), about 3 empty units (0 to 8), 2 stairwells. About 20 fitted rooms a mall, where the old mall had 37.

**Concourse.** Gone: the fountain and its palms, the grotto, the stage, the spring display, the Christmas tree, kiosks and carts, the information desk, the clock post, directory totems, kiddie rides, the photo booth, capsule machines, cash machines, sign stands, hanging banners, and the glass lift in the atrium. Kept: benches, bins, floor planters on the centre line, the big planter with seats round it, balcony trough planters, vending machines, posters, wall signs, wall clocks, fire extinguishers, lift doors in walls, escalator pairs, stairwells. The ticket, screen and parking signs went with their places.

**Vending machines.** Drawn 20% bigger than every other prop: 2.22 m tall and 1.12 m wide. One table in `fit.ts` (`BIGGER`) sets it, and the scene, the layout and the checks all read sizes from there. A pair stands side by side with 10 cm between. About 5 a mall.

**Food court.** Built to the "more liminal" proposal in the brief, for Matt to judge: every outlet has its shutter down except one on the back wall, whose header is lit over a bare counter with no till; no trays, sauces or drinks machine; one four-seat table at the middle of every module of the open floor. The room is bigger: at least 8 by 7 modules, and it grows into spare building (8 by 14 in several test malls, with 60 tables). It is not thinned by the abandoned strip, because the even grid is the point.

**Bathrooms.** Layout unchanged. The models are the old ones until they are remade.

**Items.** They still work. With the shops gone each remaining place has a stand-in mix (food in the food court, ammo and the odd gun in unfinished rooms, and so on). About 49 items a mall, where the old mall had about 115, because there are fewer rooms. This needs Matt's decision on where items come from.

**Pieces.** `pieces.ts` went from 566 entries to 146: the ones the game can place, found by building 120 malls and each place on its own, plus a few the code names. The old generator for that file is lost, so it is now kept by hand.

**A fault fixed on the way.** The stairwell meant to stop creatures walking into its stair shaft, but passed mall coordinates where room coordinates were wanted. It blocked one module somewhere else in the mall instead and left the stair open. Now and then the blocked module was in a link corridor, which cut a whole wing off from creatures and from items (in the old scene too). Found because the check reported unfinished rooms that could not be walked to.

**Numbers.** Triangles: average 0.41 million, heaviest of 200 malls 0.67 million, against a guide of 1.44 million for 12 by 12 parcels. That headroom is what the mid poly models will use.

## Assets

The scene needs 206 model files and their textures from the old scene's `assets` folder, plus the item models, the creature, two screen overlays, the thumbnail and `assets/scene/main.composite`. `tools/assets.json` lists them and `tools/copy_assets.py` copies them, with each model's `.bin` and textures, and changes nothing in the old scene.

They have **not** been copied yet. Blender was not running on Matt's machine, and without it files can only cross about 50 at a time. With Blender open it is one step:

```
python tools/copy_assets.py "<old scene folder>" "<this folder>"
```

Until then the scene builds but shows no models.

## Tools

Run from the scene folder after `npm install`.

- `node tools/audit.mjs 200`: builds that many malls and every place on its own. Reports places per mall, any piece that should never appear (fountain, palm, cash machine, seasonal and the rest), rooms that cannot be walked to, vending machines standing in each other, items and triangles per mall. `--used file.json` writes the list of pieces the game can place.
- `node tools/room.mjs toilets 3`: what one kind of place holds in the first few malls.
- `node tools/plan.mjs 5`: the ground floor of mall 5 as text.
- `python tools/prune_pieces.py`: rebuilds `pieces.ts` from a full table and a used list.

## To check in the Explorer

- The food court: does one lit outlet and an even field of tables read as liminal, or as too bare?
- The vending machines at the new size, beside a shop door.
- The big planter with seats round it: say if its plant reads as a palm. It could not be told from the files.
- Whether about 20 rooms and about 49 items a mall is enough. Both are dials in `config.ts` and `items.ts`.
- Everything listed as unchecked in the old notes still applies (the lift wall facing, the dummy doors, the lamp that follows the player).

## Before publishing

`scene.json` still names the World `bigyellowfishes.dcl.eth`, as the old scene did. Publishing this scene there replaces whatever that World holds now. Change the name first if that is not wanted.

## Not done

- The mid poly bathroom models, and the Blender builder that makes them (step 2). The old builder is lost.
- The vending machine remade to the new standard (it is the old model, scaled).
- The parking garage as its own section, and whether creatures climb stairs.
- More kinds of unfinished room. Today there is one builder at two sizes, and empty units.
- The rest of the GDD's systems (`claude/game-build.md`): saving, the stock market, the quota, upgrades.

## Added later on 7 Dec

**Models copied.** With Blender open, `tools/copy_assets.py` brought 384 files (18.5 MB) across from the old scene. None missing. The scene has its models.

**Wall finish test (dev panel).** Matt asked to try KitBash wall textures from the dev panel, fifteen of them, and said "remember liminal". The fifteen are plain, pale, institutional surfaces: painted yellow (his pick, Washington DC kit), plain and chipped paint, pale plasters, grey and shuttered concrete, white blockwork, white square tiles, white paint with rust runs, a cream woven covering, green paint with a band, and two flat greys. Brick, marble and wood were left out. The list is `src/mall/walls.ts`.

- How it works: the fifteen wall-coloured models of the building (walls, shopfront surrounds, columns, balcony edges, vaults) were rewritten so their plaster is a node of its own, `Wall_Plaster`, with texture coordinates in metres. `< Wall`, `Wall >` and `Size` in the dev panel put a material on that node while the game runs (the SDK's `GltfNodeModifiers`). Nothing is rebuilt and only the player pressing sees it. With the test off the models look as before.
- Textures are in `assets/mall/walls` (30 files, 3.7 MB). `tools/walls/make_walls.py` made them and split the models.
- **Not seen in the Explorer.** If pressing the buttons changes nothing, the Explorer is not honouring the override on a named node, and the fallback is one model file per finish.
- Only materials already downloaded in Cargo can be used. Two of Matt's examples were not on disk: Unpainted Drywall Panel (Work Zone) and Dirty Ceramic White Tiles (American Neighborhoods). Once downloaded they can be added with one line each.
- Not covered: pieces of the old kit that are wall-coloured but not in the building shell (the lift door walls), and room liners.

**Bathroom fittings, first three to the new standard.** `tools/models` is the new builder, kept in the scene folder: `kitlib.py` (shapes), `materials.py` (aged ceramic, chrome, plastic), `bathroom.py` (the models), `studio.py` (renders beside a 1.9 m figure), `export.py` (bakes one texture atlas for a set and writes the game files).

- Built and rendered: a close-coupled toilet (3,954 triangles), a bowl urinal with its flush pipe, trap and screen (2,300), and a run of three wall-hung basins under a mirror with taps, traps and soap dispensers (8,526). Real sizes. No part looks inwards. Renders are in `tools/models/renders`.
- **Not in the game yet.** The texture bake finished, then Blender stopped answering during the export step and did not come back. The old bathroom models are still the ones in the scene and nothing is half written. The bake also came out too dark and grainy. Both are dealt with in `export.py` (it now writes the model files itself and does not use Blender's exporter), but that has not been run.
- Still to make for the bathroom: cubicles, hand dryer, baby change, sanitary bin, grab rails.

## 14:40, 7 Dec: fittings in the game, standard agreed, wall test reworked

**The standard.** Matt on the three bathroom fittings: "Bathroom models are great, this is your standard from now on." Every model from here is made the same way: `tools/models`, real sizes, lofted and rounded shapes, real fittings, aged materials, one baked texture atlas per set.

**The three fittings are in the scene.** `assets/mall/kit/toilets_toilet_pan.gltf`, `toilets_urinal.gltf` and `toilets_basin_run_2m.gltf` are the new models, sharing `T_Bathroom_BaseColor.jpg` and `T_Bathroom_ORM.jpg` (2048 px). `pieces.ts` has their new sizes and triangle counts, they are no longer shrunk by `fit.ts`, and urinals now stand at 0.8 m centres. Average mall 0.56 million triangles. Not seen in the Explorer.

- Blender had frozen in its own glTF exporter. `export.py` now writes the `.gltf` and `.bin` itself.
- The first bake was dark and grainy because the models being copied were left visible and shadowed their own copy. They are hidden during the bake now.
- Cubicles, hand dryer, baby change and sanitary bin are still the old models.

**Wall finish test reworked.** Matt reported the texture swap did not work in the Explorer, so the override on a named node is not honoured. Each of the 15 wall pieces now has a real model per finish beside it (`<piece>_t01.gltf` to `_t15.gltf`, 225 files, sharing three small `.bin` files per piece), with the textures as `wall_NN_color.jpg` and `wall_NN_normal.jpg` in `assets/mall`. `< Wall` and `Wall >` change which file each wall piece loads. The `Size` button is gone. `python tools/walls/make_walls.py variants <scene folder>` rebuilds them. The copies of the textures in `assets/mall/walls` are no longer used by the game.

## 14:55, 7 Dec: Matt's review of the wall finishes

He went through the fifteen by number. Seven were dropped: painted yellow metal, chipped ochre paint, grey concrete, cast concrete panels, shuttered concrete, white paint with rust runs, and the cream woven covering. Eight are left, renumbered 1 to 8 in the dev panel:

| Now | Was | His note | What was done |
|---|---|---|---|
| 1 Light painted wall | 2 | good large, but lighter | lightened; repeat 4 m by 5 m |
| 2 Cream plaster | 4 | make it cream | recoloured cream |
| 3 Off-white plaster | 5 | good | unchanged |
| 4 White blockwork | 9 | good small | repeat 1 m by 1.25 m |
| 5 White square tiles | 10 | good large | repeat 2 m by 2.5 m (was 1.33 by 1.25) |
| 6 Pale green with a red band | 13 | only large; red good, the rest lighter | green lightened, band kept; repeat 4 m by 5 m |
| 7 Yellow | 14 | try in yellow | recoloured a mustard yellow |
| 8 Pale yellow | 15 | could be yellow | recoloured a pale yellow |

"Large" was taken as twice the repeat it had and "small" as half, kept to sizes that still meet at the joints between wall pieces. That makes the tiles slightly taller than wide, about 22 by 28 cm.

The recolouring is done by `tools/walls/make_walls.py` from the KitBash originals, so every change is one line in its `WALLS` list. 120 finish models now (15 pieces by 8). The seven dropped finishes and the unused `assets/mall/walls` folder were removed from the scene folder.

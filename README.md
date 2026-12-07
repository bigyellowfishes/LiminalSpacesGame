# Liminal Spaces Game

A Decentraland SDK7 scene. You live behind the walls of a dead mall and carry what you find home to sell, before the mall changes and takes it back. The design is in `Design/gdd.md`; what has been built so far is in `Design/build-notes.md`.

Started on 7 Dec 2026 from the code of the earlier scene, Liminal Space Test, with the place list cut to: the starting area (apartment and hotel corridor), the concourse, a food court, bathrooms and unfinished rooms. Everything else along the concourse is a shuttered unit.

## Run it

Open the folder in the Creator Hub and press Preview, or from the command line:

```
npm install
npm run start
```

## Where things are

- `src/mall/config.ts`: every dial (sizes, how many places, how sparse, creatures, the dev panel).
- `src/mall/layout.ts`: builds a mall from a seed. `src/mall/places.ts`: what goes inside each kind of place.
- `src/mall/pieces.ts`: the models the game uses. `src/mall/fit.ts`: how big each is drawn.
- `src/mall/scene.ts`, `net.ts`, `server.ts`: the scene, and the server that keeps every player in the same mall.
- `src/mall/items.ts`, `game.ts`: items, the backpack, selling.
- `tools/`: checks that run without the game. `node tools/audit.mjs 40` builds 40 malls and reports what is in them and anything wrong. `node tools/room.mjs toilets` lists what a place holds. `node tools/plan.mjs 5` draws mall 5 as text.
- `tools/copy_assets.py` and `tools/assets.json`: bring the models this scene needs across from the old scene.

// Wall finishes to try from the dev panel (Matt, 7 Dec 2026): KitBash surfaces, chosen to be liminal, which
// here means plain, pale and institutional. Nothing decorative.
//
// Each wall-coloured model of the building (walls, shopfront surrounds, columns, balcony edges, vaults) has a copy per
// finish beside it: <piece>_t01.gltf upwards, with the finish as an ordinary glTF material and its textures as
// wall_NN_color.jpg and wall_NN_normal.jpg in the same folder. The dev panel swaps which file each wall piece loads.
// tools/walls/make_walls.py makes all of it: add a line to its WALLS list and to this one to try another surface.
// (A first version re-skinned the plain models while the game ran, with GltfNodeModifiers. The Explorer did not show it.)
//
// wide and high are the size of one repeat in metres. They divide a 4 m module and a 5 m storey exactly, so the finish
// carries on across the joints between pieces.
export type WallFinish = { name: string; file: string; wide: number; high: number; rough: number; from: string }

// Matt's review of the first fifteen (7 Dec 2026) left these eight. Changes he asked for: 1 lighter and at a large
// repeat, 2 made cream, 4 at a small repeat, 5 at a large repeat, 6 large with the green lightened and the red band
// kept, 7 and 8 turned yellow.
export const WALLS: WallFinish[] = [
  { name: 'Light painted wall', file: 'wall_01', wide: 4.0, high: 5.0, rough: 0.8, from: 'KB3D_SIR_PaintedWall' },
  { name: 'Cream plaster', file: 'wall_02', wide: 2.0, high: 2.5, rough: 0.85, from: 'KB3D_SIS_ConcreteWhiteInterior' },
  { name: 'Off-white plaster', file: 'wall_03', wide: 2.0, high: 2.5, rough: 0.85, from: 'KB3D_SIS_ConcreteWhite' },
  { name: 'White blockwork', file: 'wall_04', wide: 1.0, high: 1.25, rough: 0.8, from: 'KB3D_SIS_BetonBlocks' },
  { name: 'White square tiles', file: 'wall_05', wide: 2.0, high: 2.5, rough: 0.3, from: 'KB3D_SIN_CeramicWall' },
  { name: 'Pale green with a red band', file: 'wall_06', wide: 4.0, high: 5.0, rough: 0.6, from: 'KB3D_SIR_MetalPaintedYellow' },
  { name: 'Yellow', file: 'wall_07', wide: 2.0, high: 2.5, rough: 0.7, from: 'KB3D_AMC_GlassBrick' },
  { name: 'Pale yellow', file: 'wall_08', wide: 2.0, high: 2.5, rough: 0.7, from: 'KB3D_SIS_WoodWhite' }
]


// Pure layout generator: no engine imports, so it can be run and tested outside Decentraland.
//
// Coordinates are local to the mall grid: x runs east, z north, y up, 4 m cells.
// Every kit piece faces local +Z at yaw 0 (Blender -Y), and yaw is clockwise seen from above.
import {
  ATRIUM_CHANCE,
  BASE_CEILING,
  CONCOURSE_STOCK,
  CYCLE_SECONDS,
  DARK_CHANCE,
  FOG_CHANCE,
  MAX_FLOORS,
  MONSTERS,
  MONSTER_CELLS_EACH,
  MONSTER_HOME_TILES,
  MONSTER_MAX_PER_LEVEL,
  MONSTER_PATROL_SPEED,
  MONSTER_SPAWN_CLEAR_TILES,
  PROP_SCALE,
  ROOM_STOCK,
  PLACES_PER_FRONT,
  ROOM_STRIP,
  SHUT_FAR,
  SHUT_NEAR,
  STRANGENESS,
  STRANGE_START,
  WALL_COLOURS
} from './config'
import { PIECES, PieceName } from './pieces'
import { ANCHORS, DOOR_SIGN_UP, EXTRA, K_DOOR, PLACES, Room, UNITS } from './places'
import { drawnBox, fitOf, fitShift } from './fit'

export type Placement = { piece: PieceName; x: number; y: number; z: number; yaw: number }
export type LightSpot = { x: number; y: number; z: number }
/** One monster: where it lives and the route it wanders while nobody is about. */
export type Patrol = {
  /** Floor it lives on, 0 is the ground. */
  level: number
  /** Centre of its home area, in metres. */
  homeX: number
  homeZ: number
  /** x, z pairs in metres, one per step, each a module away from the last, all inside the home area. */
  path: number[]
}
export type Layout = {
  seed: number
  unit: string
  /** Storeys in the tallest part of the mall, 1 to 4. Other parts may be lower. */
  floors: number
  /** Wall colour for this instance, an index into the exported colour variants. */
  wall: number
  /** Lighting for this instance: flat bright fluorescent light, or (if enabled in config) fog or pitch black. */
  mood: Mood
  /** Row of the base room on the west edge. It never moves: the mall changes around it. */
  baseK: number
  cells: number[][]
  /** Storeys over each module, [i][k]. */
  heights: number[][]
  /** Strangeness of each module, [i][k], 0 by the base room door to 1 at the far end of the mall. See config.ts. */
  strange: number[][]
  /** The base room shell. The door leaves, button and signs are added by the scene code. */
  base: Placement[]
  placements: Placement[]
  lights: LightSpot[]
  patrols: Patrol[]
  /** What a monster needs to find its way about and to see. */
  nav: Nav
  /** Every unit that was fitted out, for the log and for testing. */
  rooms: RoomNote[]
  /** Centrepieces standing in the concourse. */
  features: string[]
  /** Places that found no site in this mall. */
  missing: string[]
}
/** from and to are the first and one past the last of its entries in placements. */
export type RoomNote = { place: string; level: number; unit: number; i0: number; k0: number; w: number; d: number; front: number; full: number; from: number; to: number }

/** One escalator as a monster uses it: either way, whichever way the steps run. */
export type EscalatorLink = {
  /** The model's origin (its foot end) and facing, as placed. */
  x: number
  y: number
  z: number
  yaw: number
  /** [level, i, k] of the floor module at its foot, the module its foot stands in, and the one at its head. */
  bottom: [number, number, number]
  foot: [number, number, number]
  top: [number, number, number]
}

/** Everything is indexed [level][i][k]. Side bits are 1 north, 2 east, 4 south, 8 west. */
export type Nav = {
  /** A floor a monster may stand on: concourse, walkways and the inside of shops. Never the base room or its doorstep. */
  floor: boolean[][][]
  /** Sides it can walk out through. */
  link: number[][][]
  /** Something stands in the middle of this module. Monsters go round it when they can. */
  rough: boolean[][][]
  /** How far the floor of this module is above the storey it belongs to: cinema tiers, the pool deck. */
  raise: number[][][]
  /** Open air: the floors above, plus the open concourse rising past the upper levels. */
  space: boolean[][][]
  /** Sides that block the view: solid walls and closed shutters. Glass and railings do not. */
  opaque: number[][][]
  /** Sides nothing can reach through: the same, plus glass. A railing still does not count. */
  shut: number[][][]
  escalators: EscalatorLink[]
}

export type Mood = 'bright' | 'fog' | 'dark'

/** Places that are not stripped by ROOM_STRIP, and loose pieces that always stay. */
const STRIP_SPARED = ['toilets', 'stairwell', 'food_court']
const STRIP_KEPT = /^Shop_Counter$|^Shared_Counter_Service|Outlet_Counter|Concession_Counter|Bar_Counter|Diner_Counter|Dispensary_Counter|Teller_Counter|^Signage_|Menu_Board|Rate_Board|Poster|Pit_Wall|Ball_Pit_Fill|Aisle_Light/
export const CELL = 4
/**
 * The player's home, on the west edge where the base room used to be. See design/gdd.md.
 *
 * A hotel corridor runs east along the base row for HOME_CELLS modules and ends at the lift doors onto the mall, which
 * begins at module HOME_CELLS. Numbered doors line both sides. Only the first door from the lifts opens: the player's
 * apartment is behind it, north of the corridor.
 *
 * The apartment sits inside HOME_BLOCK, a block of modules kept clear of the mall for good. Its outside walls never
 * move. The apartment takes HOME_ROOM of it today; a bigger room (an upgrade) takes more of the block by moving the
 * inside walls. Both are in modules: i0 is the first column, w the width, d the depth north of the corridor.
 */
export const HOME_CELLS = 6
export const HOME_BLOCK = { i0: 2, w: 3, d: 3 }
export const HOME_ROOM = { i0: 3, w: 2, d: 2 }
/** The corridor module whose north door is the player's. */
export const HOME_DOOR = 4

/** Whether a point, in mall coordinates, is at home: in the corridor or anywhere in the apartment block. */
export function atHome(x: number, z: number, D: number): boolean {
  const z0 = baseRow(D) * CELL
  if (x < HOME_CELLS * CELL && z > z0 && z < z0 + CELL) return true
  return x > HOME_BLOCK.i0 * CELL && x < (HOME_BLOCK.i0 + HOME_BLOCK.w) * CELL && z >= z0 + CELL && z < z0 + CELL + HOME_BLOCK.d * CELL
}
export const STOREY = 5
/** Columns are exactly a storey tall. Sunk this far, their tops stay inside the floor above instead of flickering on its surface. */
const COLUMN_SINK = 0.03
/**
 * Walls, shopfronts and room liners that are a whole storey high. Their tops would lie in the same plane as the top of
 * the floor above (a flat strip that flickers across an upper walkway), so they are set down by COLUMN_SINK like the
 * columns: the bottom goes just under the floor finish and the top ends inside the slab above.
 */
const FULL_HEIGHT = new Set<string>(
  (Object.keys(PIECES) as PieceName[]).filter((n) => !n.startsWith('Column') && PIECES[n].box[1] < 0.3 && PIECES[n].box[4] > 4.97 && PIECES[n].box[4] <= 5.02)
)
export const T_BASE = 0
export const T_HALL = 1
export const T_SHOP = 2
const T_OUT = -1

/** Perimeter walls sit this far inside the boundary so nothing pokes out of the parcels. */
const INSET = 0.22

const HANGING_SIGNS: PieceName[] = [
  'Signage_Hanging_Exit',
  'Signage_Hanging_Exit',
  'Signage_Hanging_Toilets',
  'Signage_Hanging_Food_Court',
  'Signage_Hanging_Closed',
  'Signage_Hanging_To_Let',
  'Signage_Hanging_Staff_Only'
]
const POSTERS: PieceName[] = ['Signage_Poster_A', 'Signage_Poster_B', 'Signage_Poster_C', 'Signage_Poster_D', 'Signage_Poster_Lightbox_A', 'Signage_Poster_Lightbox_B', 'Signage_Poster_Lightbox_C', 'Signage_Poster_Lightbox_D']
const WALL_SIGNS: PieceName[] = ['Signage_Arrow_Left', 'Signage_Arrow_Right', 'Signage_Arrow_Up', 'Signage_Wall_Exit', 'Signage_Wall_Toilets', 'Signage_Wall_Food_Court', 'Signage_Wall_To_Let']
const CORRIDOR_CLUTTER: PieceName[] = ['Service_Corridor_Roll_Cage', 'Service_Corridor_Mop_Bucket', 'Service_Corridor_Wheelie_Bin', 'Shared_Box_Stack', 'Shared_Pallet']
/** The sign over the door of a place that has a door rather than a shopfront. */
const DOOR_SIGNS: { [place: string]: PieceName } = { stairwell: 'Signage_Wall_Exit', toilets: 'Signage_Wall_Toilets' }

/** Triangles in the monster model, counted against the scene budget. */
export const MONSTER_TRIS = 5866

type Dir = { dx: number; dz: number }
const NORTH: Dir = { dx: 0, dz: 1 }
const EAST: Dir = { dx: 1, dz: 0 }
const SOUTH: Dir = { dx: 0, dz: -1 }
const WEST: Dir = { dx: -1, dz: 0 }
const DIRS: Dir[] = [NORTH, EAST, SOUTH, WEST]

/** Yaw that points a piece's front along d. */
function yawOf(d: Dir): number {
  return d.dz === 1 ? 0 : d.dx === 1 ? 90 : d.dz === -1 ? 180 : 270
}

/** Local +X of a piece at this yaw, as (x, z). */
function rightOf(yaw: number): { x: number; z: number } {
  const r = (yaw * Math.PI) / 180
  return { x: Math.round(Math.cos(r)), z: -Math.round(Math.sin(r)) }
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Row of the base room for a grid this deep: the middle of the west edge, never a corner. */
export function baseRow(D: number): number {
  return Math.max(1, Math.min(D - 2, Math.floor(D / 2)))
}

/**
 * The player's home for a grid this deep: the corridor, its doors and the apartment. It is the same for every mall, so
 * the scene builds it once. The lift doors at the east end of the corridor are added by the scene, which opens and
 * shuts them.
 */
export function baseRoom(D: number): Placement[] {
  const z0 = baseRow(D) * CELL
  const zc = z0 + 2
  // The corridor's north wall line, which is also the apartment's south wall.
  const zn = z0 + CELL
  const out: Placement[] = []
  const add = (piece: PieceName, x: number, y: number, z: number, yaw: number) => {
    // A fitting that fit.ts resizes is moved so that the point it shrinks about stays put, as put() does in a mall.
    const fit = fitOf(piece)
    if (fit) {
      const [ox, oy, oz] = fitShift(fit)
      const r = (yaw * Math.PI) / 180
      x += Math.cos(r) * ox + Math.sin(r) * oz
      z += -Math.sin(r) * ox + Math.cos(r) * oz
      y += oy
    }
    out.push({ piece, x, y, z, yaw })
  }
  const roof = (cx: number, cz: number, ceiling: boolean) => {
    if (ceiling) add('Ceiling_Downlights', cx, BASE_CEILING, cz, 0)
    // A solid slab above the ceiling, which is only a face: without it a jump carries the player up through it.
    add('Floor_Upper_A', cx, BASE_CEILING + 0.42, cz, 0)
  }

  // ---- The corridor: carpet, plain walls, a door to every module but the last, which is the lift lobby.
  let number = 2
  add('Wall_Solid', INSET, 0, zc, 90)
  for (let m = 0; m < HOME_CELLS; m++) {
    const cx = m * CELL + 2
    add('Hotel_Floor_Carpet', cx, 0, zc, 0)
    roof(cx, zc, true)
    for (const north of [true, false]) {
      const z = north ? zn : z0
      const yaw = north ? 180 : 0
      const mine = north && m === HOME_DOOR
      // No door where the wall backs onto the player's own apartment, and none in the lift lobby.
      const backsOntoRoom = north && m >= HOME_ROOM.i0 && m < HOME_ROOM.i0 + HOME_ROOM.w
      const door = mine || (m < HOME_CELLS - 1 && !backsOntoRoom)
      add(door ? 'Wall_Doorway' : 'Wall_Solid', cx, 0, z, yaw)
      if (!door) continue
      add(mine ? 'Signage_Number_1' : (`Signage_Number_${number++}` as PieceName), cx, 0, z, yaw)
      // The player's own door is hung by the scene, which opens and shuts it.
      if (!mine) {
        // Every other door is shut for good. A leaf hangs from its origin and reaches one metre along local -x.
        add('Door_Leaf', cx + 1, 0, z, 0)
        add('Door_Leaf', cx - 1, 0, z, 180)
      }
    }
    // A wall lamp on each side between one door and the next.
    if (m > 0) {
      add('Hotel_Wall_Sconce', m * CELL, 0, zn, 180)
      add('Hotel_Wall_Sconce', m * CELL, 0, z0, 0)
    }
  }
  // The drop-off, against the wall of the lift lobby, just past the player's door.
  add('Service_Corridor_Roll_Cage', (HOME_DOOR + 1) * CELL + 0.7, 0, zn - 0.66, 180)

  // ---- The block the apartment sits in. Its outside walls never move.
  const bx0 = HOME_BLOCK.i0 * CELL
  const bx1 = bx0 + HOME_BLOCK.w * CELL
  const bz1 = zn + HOME_BLOCK.d * CELL
  for (let n = 0; n < HOME_BLOCK.d; n++) {
    add('Wall_Solid', bx0, 0, zn + n * CELL + 2, 90)
    add('Wall_Solid', bx1, 0, zn + n * CELL + 2, 270)
  }
  for (let n = 0; n < HOME_BLOCK.w; n++) add('Wall_Solid', bx0 + n * CELL + 2, 0, bz1, 180)

  // ---- The apartment: the part of the block in use. Its inside walls are the ones a bigger room would move.
  const rx0 = HOME_ROOM.i0 * CELL
  const rx1 = rx0 + HOME_ROOM.w * CELL
  const rz1 = zn + HOME_ROOM.d * CELL
  for (let n = 0; n < HOME_ROOM.d; n++) if (rx0 > bx0) add('Wall_Solid', rx0, 0, zn + n * CELL + 2, 90)
  for (let n = 0; n < HOME_ROOM.d; n++) if (rx1 < bx1) add('Wall_Solid', rx1, 0, zn + n * CELL + 2, 270)
  for (let n = 0; n < HOME_ROOM.w; n++) if (rz1 < bz1) add('Wall_Solid', rx0 + n * CELL + 2, 0, rz1, 180)
  for (let i = 0; i < HOME_BLOCK.w; i++)
    for (let n = 0; n < HOME_BLOCK.d; n++) {
      const cx = bx0 + i * CELL + 2
      const cz = zn + n * CELL + 2
      const inRoom = cx > rx0 && cx < rx1 && cz < rz1
      if (inRoom) add('Shared_Floor_Carpet_Grey', cx, 0, cz, 0)
      // The unused part of the block is closed in on top as well.
      roof(cx, cz, inRoom)
    }
  // It starts with just a bed and a computer: the bed in the far corner, head to the wall, the computer beside it.
  add('Furniture_Showroom_Bed', rx0 + 1.35, 0, rz1 - 1.1, 90)
  // The desk's working side, with the screen and keyboard, is its local -z: it faces into the room.
  add('Shared_Desk_Computer', rx1 - 2.4, 0, rz1 - 0.58, 0)
  return out
}

/**
 * only: the dev library (dev menu). Builds a short concourse outside the base room door with just this one place on
 * it, open and at the stock it would have by the door. No monsters, no centrepieces, no loose furniture.
 */
export function generateLayout(seed: number, W: number, D: number, only?: string): Layout {
  if (only !== undefined && !(only in PLACES)) only = undefined
  const rnd = mulberry32(seed)
  const chance = (p: number) => rnd() < p
  const int = (n: number) => Math.floor(rnd() * n)
  const pick = <T>(a: T[]): T => a[int(a.length)]
  const weighted = <T>(table: [T, number][]): T => {
    let total = 0
    for (const [, w] of table) total += w
    let r = rnd() * total
    for (const [name, w] of table) {
      r -= w
      if (r < 0) return name
    }
    return table[0][0]
  }

  /** Shuffles in place. (Sorting with a random comparison gives different orders on different engines.) */
  const shuffle = <T>(a: T[]): T[] => {
    for (let n = a.length - 1; n > 0; n--) {
      const m = int(n + 1)
      const t = a[n]
      a[n] = a[m]
      a[m] = t
    }
    return a
  }

  const placements: Placement[] = []
  const lights: LightSpot[] = []
  const put = (piece: PieceName, x: number, y: number, z: number, yaw: number) => {
    const info = PIECES[piece]
    if (FULL_HEIGHT.has(piece)) y -= COLUMN_SINK
    // A wall-mounted prop is modelled a little in front of its origin, which is on the wall line. Drawn
    // bigger it would stand off the wall, so it is set back by the difference.
    if (info.grow && info.box[2] >= 0.1 && info.box[2] <= 0.3) {
      const back = info.box[2] * (PROP_SCALE - 1)
      const r = (yaw * Math.PI) / 180
      x -= Math.sin(r) * back
      z -= Math.cos(r) * back
    }
    // A fitting whose size is corrected by fit.ts is moved so that the point it shrinks about stays put.
    const fit = fitOf(piece)
    if (fit) {
      const [ox, oy, oz] = fitShift(fit)
      const r = (yaw * Math.PI) / 180
      x += Math.cos(r) * ox + Math.sin(r) * oz
      z += -Math.sin(r) * ox + Math.cos(r) * oz
      y += oy
    }
    placements.push({ piece, x, y, z, yaw })
  }
  /** Props are drawn this much bigger than modelled. Spacings between them grow to match. */
  const S = PROP_SCALE
  const grid = <T>(value: T): T[][] => {
    const g: T[][] = []
    for (let i = 0; i < W; i++) {
      g.push([])
      for (let k = 0; k < D; k++) g[i].push(value)
    }
    return g
  }

  // ---------------------------------------------------------------- zoning
  const structured = only === undefined && Math.min(W, D) >= 6
  const cells = grid(T_SHOP)
  /** Single storey wing: tunnels and the shop corridors they lead to. */
  const low = grid(false)
  /** Blank-walled link between the main mall and a wing. */
  const tunnel = grid(false)

  // The base room is fixed half way up the west edge. Only the mall around it changes.
  const baseK = baseRow(D)
  /** The first module of the mall, outside the lift doors at the end of the hallway. */
  const DOOR_I = Math.min(HOME_CELLS, W - 2)
  for (let i = 0; i < DOOR_I; i++) cells[i][baseK] = T_BASE
  // The apartment block is kept clear of the mall, whatever size the room inside it is.
  for (let i = HOME_BLOCK.i0; i < HOME_BLOCK.i0 + HOME_BLOCK.w; i++)
    for (let k = baseK + 1; k <= baseK + HOME_BLOCK.d; k++) if (i < DOOR_I - 1 && k < D - 1) cells[i][k] = T_BASE
  cells[DOOR_I][baseK] = T_HALL
  const typeAt = (i: number, k: number) => (i < 0 || k < 0 || i >= W || k >= D ? T_OUT : cells[i][k])

  /** A big site: everything is spaced out so that the blocks between concourses are deep enough for large rooms. */
  const big = Math.min(W, D) >= 40
  const wingCols = big ? 16 : 8
  const hasWing = structured && W >= 14 && chance(0.8)
  const mainW = hasWing ? W - wingCols : W
  if (hasWing) for (let i = mainW; i < W; i++) for (let k = 0; k < D; k++) low[i][k] = true

  if (only !== undefined) {
    // The library: a concourse three modules wide, just long enough for the place at its largest.
    const size = PLACES[only].size
    const long = Math.min(W - DOOR_I - 2, Math.max(size[2], size[0]) + (only in ANCHORS ? 3 : 0) + 2)
    for (let i = DOOR_I; i < DOOR_I + long; i++) for (let k = Math.max(1, baseK - 1); k <= Math.min(D - 2, baseK + 1); k++) cells[i][k] = T_HALL
  } else if (!structured) {
    const total = W * D - 1
    const target = Math.max(3, Math.min(total - 2, Math.round(total * (0.45 + rnd() * 0.23))))
    const halls: [number, number][] = [[DOOR_I, baseK]]
    const carve = (i: number, k: number, d: Dir, len: number) => {
      for (let s = 1; s <= len; s++) {
        const ni = i + d.dx * s
        const nk = k + d.dz * s
        const t = typeAt(ni, nk)
        if (t === T_OUT || t === T_BASE) return
        if (t === T_SHOP) {
          if (halls.length >= target) return
          cells[ni][nk] = T_HALL
          halls.push([ni, nk])
        }
      }
    }
    carve(DOOR_I, baseK, EAST, 1 + int(Math.max(1, W - 2)))
    for (let guard = 0; halls.length < target && guard < 600; guard++) {
      const [i, k] = pick(halls)
      carve(i, k, pick(DIRS), 1 + int(3))
    }
  } else {
    // Planned mall: a wide concourse running north to south past the base room door, cross arms heading
    // east (one of them straight ahead of the door), a second concourse joining them and an open court.
    const fill = (i0: number, k0: number, i1: number, k1: number) => {
      for (let i = Math.max(1, i0); i <= Math.min(mainW - 1, i1); i++)
        for (let k = Math.max(0, k0); k <= Math.min(D - 1, k1); k++) if (cells[i][k] === T_SHOP) cells[i][k] = T_HALL
    }
    // On a big site the main concourse stands well in from the west edge, with rooms on both sides of it.
    const spine0 = big ? 8 + int(3) : DOOR_I
    const spine = spine0 + (mainW >= 8 ? 2 : 1)
    fill(spine0, 0, spine, D - 1)
    const arms: number[] = []
    const arm = (k: number) => {
      const width = (big ? 3 : 2) + (chance(0.4) ? 1 : 0)
      // The arm ahead of the base room door always starts at the door. Others may start at the main concourse.
      const from = !big || arms.length === 0 || chance(0.5) ? DOOR_I : spine0
      fill(from, k, Math.round(mainW * (0.55 + rnd() * 0.45)) - 1, k + width - 1)
      arms.push(k)
      return width
    }
    arm(Math.max(0, baseK - 1))
    for (let k = big ? 8 + int(5) : int(3); k + (big ? 8 : 1) < D; ) {
      if (Math.abs(k - baseK) > (big ? 10 : 4)) k += arm(k)
      k += big ? 9 + int(6) : 3 + int(4)
    }
    if (arms.length >= 2 && chance(0.6)) {
      const c = big ? spine + 9 + int(Math.max(1, mainW - spine - 20)) : spine + 3 + int(Math.max(1, mainW - spine - 5))
      fill(c, Math.min(...arms), c + 1, Math.max(...arms) + 1)
    }
    if (chance(0.65)) {
      const size = big ? 6 + int(4) : 4 + int(3)
      const ck = Math.max(0, pick(arms) - 1)
      const ci = spine + 1 + int(Math.max(1, mainW - spine - size - 1))
      fill(ci, ck, ci + size - 1, ck + size - 1)
    }

    if (hasWing) {
      // A two-cell corridor of shops along the east side, reached only through tunnels.
      const corridor = W - wingCols / 2
      const ends = big ? 7 : 1
      for (let i = corridor; i <= corridor + 1; i++) for (let k = ends; k <= D - 1 - ends; k++) cells[i][k] = T_HALL
      const rows = arms.slice().sort(() => rnd() - 0.5).slice(0, 1 + int(2))
      for (const row of rows) {
        const k = Math.max(ends, Math.min(D - 1 - ends, row))
        for (let i = corridor - 1; i >= mainW; i--) {
          cells[i][k] = T_HALL
          tunnel[i][k] = true
        }
        for (let i = mainW - 1; i >= 1 && cells[i][k] !== T_HALL; i--) cells[i][k] = T_HALL
      }
    }
  }

  // Anything not connected to the door goes back to being shops.
  const reached = new Set<string>([`${DOOR_I},${baseK}`])
  const queue: [number, number][] = [[DOOR_I, baseK]]
  while (queue.length > 0) {
    const [i, k] = queue.pop() as [number, number]
    for (const d of DIRS) {
      const id = `${i + d.dx},${k + d.dz}`
      if (typeAt(i + d.dx, k + d.dz) !== T_HALL || reached.has(id)) continue
      reached.add(id)
      queue.push([i + d.dx, k + d.dz])
    }
  }
  for (let i = 0; i < W; i++)
    for (let k = 0; k < D; k++)
      if (cells[i][k] === T_HALL && !reached.has(`${i},${k}`)) {
        cells[i][k] = T_SHOP
        tunnel[i][k] = false
      }

  const inGrid = (i: number, k: number) => typeAt(i, k) !== T_OUT
  const isTunnel = (i: number, k: number) => inGrid(i, k) && tunnel[i][k]
  /** A hall with shopfronts beside this cell (tunnels have blank walls, so they do not count). */
  const hasFrontage = (i: number, k: number) =>
    DIRS.some((d) => typeAt(i + d.dx, k + d.dz) === T_HALL && !isTunnel(i + d.dx, k + d.dz))

  // ---------------------------------------------------------------- heights
  // The main building is cut into zones with a different number of storeys each, so one mall has low
  // ceilinged stretches and tall atriums side by side. The wing is always a single storey.
  const H = grid(1)
  if (structured) {
    const pool = [1, 2, 3, 4].filter((f) => f <= MAX_FLOORS)
    // How many different heights: usually two or three.
    const variety = Math.min(pool.length, weighted<number>([[1, 1.5], [2, 4.5], [3, 4]]))
    const picked = pool.slice().sort(() => rnd() - 0.5).slice(0, variety)
    // More often than not one of them is a single storey.
    if (variety > 1 && picked.indexOf(1) < 0 && chance(0.6)) picked[0] = 1
    picked.sort((a, b) => a - b)
    // Bands across the building, bands along it, or one band and two quarters.
    const cuts = weighted<string>([['x', 3], ['z', 3], ['corner', variety === 3 ? 3 : 0]])
    const third = (span: number) => Math.round(span * (0.28 + rnd() * 0.1))
    const half = (span: number) => Math.round(span * (0.38 + rnd() * 0.24))
    const cx1 = variety === 3 && cuts === 'x' ? third(mainW) : half(mainW)
    const cx2 = Math.round(mainW * (0.62 + rnd() * 0.1))
    const cz1 = variety === 3 && cuts === 'z' ? third(D) : half(D)
    const cz2 = Math.round(D * (0.62 + rnd() * 0.1))
    const zoneOf = (i: number, k: number) => {
      if (variety === 1) return 0
      if (cuts === 'x') return i < cx1 ? 0 : variety === 2 || i < cx2 ? 1 : 2
      if (cuts === 'z') return k < cz1 ? 0 : variety === 2 || k < cz2 ? 1 : 2
      return i < cx1 ? 0 : k < cz1 ? 1 : 2
    }
    // Two times in three the zone outside the base room door is the lowest: a quiet start under a low ceiling.
    const rest = picked.slice()
    const first = chance(0.66) ? (rest.shift() as number) : rest.splice(int(rest.length), 1)[0]
    rest.sort(() => rnd() - 0.5)
    const doorZone = zoneOf(DOOR_I, baseK)
    const heights: number[] = []
    for (let z = 0; z < variety; z++) heights.push(z === doorZone ? first : (rest.shift() as number))
    for (let i = 0; i < mainW; i++) for (let k = 0; k < D; k++) H[i][k] = heights[zoneOf(i, k)]
  } else if (only === undefined && chance(ATRIUM_CHANCE)) {
    for (let i = 0; i < W; i++) for (let k = 0; k < D; k++) H[i][k] = Math.min(2, MAX_FLOORS)
  }
  let floors = 1
  for (let i = 0; i < W; i++) for (let k = 0; k < D; k++) floors = Math.max(floors, H[i][k])

  const heightAt = (i: number, k: number) => (inGrid(i, k) ? H[i][k] : 0)
  /** Open concourse at this level: a hall on the ground, the air above one higher up. */
  const hallAt = (i: number, k: number, level: number) => typeAt(i, k) === T_HALL && H[i][k] > level
  const roofed = (i: number, k: number) => {
    const t = typeAt(i, k)
    return t === T_SHOP || t === T_BASE
  }
  /** A walkway could run here on an upper level: built over, within one cell of the open concourse (diagonals included). */
  const couldWalk = (i: number, k: number, level: number) => {
    if (level < 1 || !roofed(i, k) || H[i][k] <= level) return false
    for (let di = -1; di <= 1; di++) for (let dk = -1; dk <= 1; dk++) if (hallAt(i + di, k + dk, level)) return true
    return false
  }
  // Walkways are only built where an escalator leads: see the planning below.
  const keep: boolean[][][] = []
  for (let level = 0; level < floors; level++) keep.push(grid(false))
  const walkAt = (i: number, k: number, level: number) => level >= 1 && level < floors && inGrid(i, k) && keep[level][i][k]

  // ---------------------------------------------------------------- style for this instance
  const wallColour = int(WALL_COLOURS)
  const moodRoll = rnd()
  const mood: Mood = moodRoll < DARK_CHANCE ? 'dark' : moodRoll < DARK_CHANCE + FOG_CHANCE ? 'fog' : 'bright'

  const palettes: [PieceName, number][][] = [
    [
      ['Storefront_Glass', 3],
      ['Storefront_Framed', 2],
      ['Storefront_Shutter', 3],
      ['Wall_Solid', 1]
    ],
    [
      ['Storefront_Shutter', 6],
      ['Wall_Solid', 1],
      ['Storefront_Glass', 2]
    ],
    [
      ['Storefront_Glass', 5],
      ['Storefront_Framed', 3],
      ['Storefront_Shutter', 1]
    ]
  ]
  const palette = pick(palettes)
  const outerWall: [PieceName, number][] = [
    ['Wall_Solid', 3],
    ['Storefront_Shutter', chance(0.5) ? 2 : 0]
  ]
  const floorPattern = int(3)
  const neon = chance(0.4)
  const columns = chance(0.8)

  // One roof treatment for the whole mall, laid out on a regular grid.
  const roofStyle = int(4)
  const roofFor = (i: number, k: number, lit: boolean): PieceName => {
    const onGrid = i % 2 === 1 && k % 2 === 1
    if (!lit) return 'Ceiling_Flat'
    if (roofStyle === 0) return onGrid ? 'Ceiling_Skylight' : 'Ceiling_Flat'
    if (roofStyle === 1) return 'Ceiling_Downlights'
    // Glazed pyramids over the tall parts of the concourse.
    if (roofStyle === 3) return H[i][k] >= 2 ? 'Atrium_Glass_Roof_Pyramid' : onGrid ? 'Ceiling_Skylight' : 'Ceiling_Flat'
    return onGrid ? 'Ceiling_Skylight' : 'Ceiling_Downlights'
  }

  // ---------------------------------------------------------------- what is in the mall
  // Every kind of place appears once at most. Each is a rectangle cut out of the map at a random size and
  // site, the ones that need the most room choosing first. Some of the ordinary places are held back for
  // the rooms upstairs. Whatever frontage is left over is shuttered or blank: units that closed for good.
  type UnitInfo = {
    /** The kind of place, or '' for a closed unit with nothing in it. */
    place: string
    /** Compass side the way in is on, or -1 where any side that faces a walkway will do. */
    front: number
    style: 'shop' | 'open' | 'door'
    /** One of the big places: only its front is open to the mall. */
    anchor: boolean
    /** Whether it can be walked into at all. */
    walkIn: boolean
    /** A way in has already been made. */
    opened: boolean
    /** How much of its stock is still there, 0 to 1. */
    full: number
    look: PieceName
  }
  const unit = grid(-1)
  const units: UnitInfo[] = []
  /** Size of each ground floor unit: modules along its front, then front to back. */
  const unitSize: number[][] = []
  /** The module in the front left corner of each sited place, as you walk in. */
  const unitCorner: number[][] = []
  const hallSide = (i: number, k: number, di: number) => {
    const ni = i + DIRS[di].dx
    const nk = k + DIRS[di].dz
    return typeAt(ni, nk) === T_HALL && !tunnel[ni][nk]
  }
  const glassy: PieceName[] = ['Storefront_Glass', 'Storefront_Framed']
  const newInfo = (place: string, front: number): UnitInfo => {
    const anchor = place in ANCHORS
    const look = weighted(palette)
    return {
      place,
      front,
      style: PLACES[place].front,
      anchor,
      // The big places are always open. A few of the ordinary ones are locked up with the lights on.
      walkIn: only !== undefined || anchor || PLACES[place].front === 'door' || chance(0.85),
      opened: false,
      // Most places still have their stock. Some are half stripped.
      // In the library a place is shown fully fitted, so every piece it can hold is there to look at.
      full: only !== undefined ? 1 : (chance(0.6) ? 0.8 + rnd() * 0.2 : 0.3 + rnd() * 0.3) * ROOM_STOCK,
      look: glassy.indexOf(look) < 0 ? pick(glassy) : look
    }
  }
  /** A unit that closed for good: shutters down or bricked up, nothing inside. */
  const shell = (front: number): UnitInfo => ({
    place: '',
    front,
    style: 'shop',
    anchor: false,
    walkIn: false,
    opened: false,
    full: 0,
    look: chance(0.75) ? 'Storefront_Shutter' : 'Wall_Solid'
  })

  const fronts: [number, number, number][] = []
  for (let i = 0; i < W; i++)
    for (let k = 0; k < D; k++) if (cells[i][k] === T_SHOP) for (let di = 0; di < 4; di++) if (hallSide(i, k, di)) fronts.push([i, k, di])
  /** Cuts a rectangle for a place out of the map, somewhere along the concourse. */
  const site = (name: string): boolean => {
    const [w0, d0, w1, d1] = PLACES[name].size
    for (let attempt = 0; attempt < 140; attempt++) {
      // Start generous and settle for less.
      const ease = Math.max(0, 1 - attempt / 70)
      const [ci, ck, f] = pick(fronts)
      const wide = w0 + Math.round((w1 - w0) * rnd() * ease)
      const deep = d0 + Math.round((d1 - d0) * rnd() * ease)
      const off = int(wide)
      if (unit[ci][ck] >= 0) continue
      // Back from the frontage, and to the right as you walk in.
      const dv = DIRS[(f + 2) % 4]
      const du = DIRS[(f + 3) % 4]
      const zone = H[ci][ck]
      const taken: [number, number][] = []
      let facing = 0
      let fits = true
      for (let a = 0; a < wide && fits; a++)
        for (let b = 0; b < deep && fits; b++) {
          const i = ci + du.dx * (a - off) + dv.dx * b
          const k = ck + du.dz * (a - off) + dv.dz * b
          if (typeAt(i, k) !== T_SHOP || unit[i][k] >= 0 || H[i][k] !== zone) fits = false
          else {
            taken.push([i, k])
            if (b === 0 && hallSide(i, k, f)) facing++
          }
        }
      // Most of the front has to be on the concourse.
      if (!fits || facing < Math.max(Math.min(2, wide), Math.ceil(wide * 0.6))) continue
      for (const [i, k] of taken) unit[i][k] = units.length
      units.push(newInfo(name, f))
      unitSize.push([wide, deep])
      unitCorner.push([ci - du.dx * off, ck - du.dz * off])
      return true
    }
    return false
  }
  /** Places that have not found a site yet. */
  let waiting: string[] = []
  if (fronts.length > 0) {
    if (only !== undefined) {
      let sited = false
      for (let n = 0; n < 6 && !sited; n++) sited = site(only)
      if (!sited) waiting.push(only)
    } else {
      // What this mall holds (Matt, 7 Dec 2026): one food court, bathrooms, and unfinished rooms and empty units along
      // the rest of the concourse. Unlike the old mall a kind of place may appear more than once, because there are
      // only a few kinds and the unfinished rooms are the main thing left to walk into. The counts follow the length
      // of shop frontage, so a small mall is not crowded and a big one is not bare. PLACES_PER_FRONT in config.ts.
      const n = fronts.length
      const plan: string[] = ['food_court', 'toilets']
      if (n >= PLACES_PER_FRONT.toilets) plan.push('toilets')
      for (let c = 0; c < 1 + Math.floor(n / PLACES_PER_FRONT.unfinished_wing); c++) plan.push('unfinished_wing')
      for (let c = 0; c < Math.round(n / PLACES_PER_FRONT.unfinished_room); c++) plan.push('unfinished_room')
      for (let c = 0; c < Math.round(n / PLACES_PER_FRONT.empty_unit); c++) plan.push('empty_unit')
      // The ones that need the most room choose first, more or less, so the small ones do not take their sites.
      const need = plan.map((name) => PLACES[name].size[0] * PLACES[name].size[1] * (0.6 + rnd() * 0.8))
      const order = plan.map((_, c) => c).sort((x, y) => need[y] - need[x])
      for (const c of order) {
        const name = plan[c]
        // Some ordinary places are kept for upstairs, if the mall has an upstairs.
        if ((floors > 1 && name in UNITS && chance(0.3)) || !site(name)) waiting.push(name)
      }
    }
  }
  // Then every place spreads into whatever solid building lies behind and beside it, a row at a time and
  // turn about, so nothing is cramped while there is room going spare. The big places may outgrow their
  // usual size. The ordinary ones stop at theirs: nobody wants toilets the size of a food court.
  for (let round = 0; round < 6; round++)
    for (let u = 0; u < units.length; u++) {
      const info = units[u]
      const size = PLACES[info.place].size
      const mostWide = size[2] + (info.anchor ? 3 : 0)
      const mostDeep = size[3] + (info.anchor ? 3 : 0)
      const dv = DIRS[(info.front + 2) % 4]
      const du = DIRS[(info.front + 3) % 4]
      const zone = H[unitCorner[u][0]][unitCorner[u][1]]
      const [wide, deep] = unitSize[u]
      const at = (a: number, b: number): [number, number] => [unitCorner[u][0] + du.dx * a + dv.dx * b, unitCorner[u][1] + du.dz * a + dv.dz * b]
      const spare = (a: number, b: number) => {
        const [i, k] = at(a, b)
        return typeAt(i, k) === T_SHOP && unit[i][k] < 0 && H[i][k] === zone
      }
      const take = (a: number, b: number) => {
        const [i, k] = at(a, b)
        unit[i][k] = u
      }
      if (deep < mostDeep) {
        let free = true
        for (let a = 0; a < wide; a++) if (!spare(a, deep)) free = false
        if (free) {
          for (let a = 0; a < wide; a++) take(a, deep)
          unitSize[u][1]++
        }
      }
      if (unitSize[u][0] < mostWide) {
        // To the right on even rounds, to the left on odd ones.
        const column = round % 2 === 0 ? unitSize[u][0] : -1
        let free = true
        for (let b = 0; b < unitSize[u][1]; b++) if (!spare(column, b)) free = false
        if (free) {
          for (let b = 0; b < unitSize[u][1]; b++) take(column, b)
          if (column < 0) unitCorner[u] = at(-1, 0)
          unitSize[u][0]++
        }
      }
    }

  // Left over frontage: closed units, cut big enough that one can be reopened for a place still waiting.
  for (let i = 0; i < W; i++)
    for (let k = 0; k < D; k++) {
      const zone = H[i][k]
      const freeShop = (a: number, b: number) => typeAt(a, b) === T_SHOP && unit[a][b] < 0 && H[a][b] === zone
      if (!freeShop(i, k) || !hasFrontage(i, k)) continue
      const maxWide = 2 + int(4)
      const maxDeep = 2 + int(3)
      let wide = 1
      while (wide < maxWide && freeShop(i + wide, k)) wide++
      let deep = 1
      for (; deep < maxDeep; deep++) {
        let rowFree = true
        for (let a = 0; a < wide; a++) if (!freeShop(i + a, k + deep)) rowFree = false
        if (!rowFree) break
      }
      // The way in is on the side with the most concourse along it.
      let front = 0
      let most = -1
      for (let di = 0; di < 4; di++) {
        let count = 0
        for (let a = 0; a < wide; a++) for (let b = 0; b < deep; b++) if (hallSide(i + a, k + b, di)) count++
        if (count > most) {
          most = count
          front = di
        }
      }
      for (let a = 0; a < wide; a++) for (let b = 0; b < deep; b++) unit[i + a][k + b] = units.length
      units.push(shell(front))
      unitSize.push(front % 2 === 0 ? [wide, deep] : [deep, wide])
      unitCorner.push([i, k])
    }
  // What the rooms upstairs are is settled further down, once it is known which of them get built.
  const upperUnits = new Map<string, UnitInfo>()
  const infoAt = (u: number, level: number): UnitInfo => {
    if (level === 0) return units[u]
    const id = `${u},${level}`
    let info = upperUnits.get(id)
    if (!info) {
      info = shell(-1)
      upperUnits.set(id, info)
    }
    return info
  }
  /** Modules with something in the middle of the floor, and ones a monster cannot stand in at all. */
  const roughShop = new Set<string>()
  const blocked = new Set<string>()
  const raised = new Map<string, number>()
  /** Modules that are not floor but can be seen and reached into: an open lift car. */
  const hollow = new Set<string>()
  const unitAt = (i: number, k: number) => (typeAt(i, k) === T_SHOP ? unit[i][k] : -1)

  /** What stands between a unit and the concourse or walkway outside it. di is the side of the unit that faces out. */
  const frontPiece = (u: number, di: number, level: number): PieceName => {
    const info = infoAt(u, level)
    if (info.place === '') return info.look
    const isFront = info.front < 0 || info.front === di
    // Round the side, a big place is blank wall. A shop has windows, but its way in is at the front.
    if (!isFront) return info.anchor || info.style !== 'shop' ? 'Wall_Solid' : info.look
    if (info.style === 'open') return 'Storefront_Open'
    if (info.style === 'door') {
      if (!isFront || info.opened || !info.walkIn) return 'Wall_Solid'
      info.opened = true
      return 'Wall_Doorway'
    }
    if (info.look === 'Wall_Solid') return info.look
    const shutter = info.look === 'Storefront_Shutter'
    if (info.walkIn && (!info.opened || chance(0.4))) {
      info.opened = true
      return shutter ? 'Storefront_Shutter_Open' : 'Storefront_Open'
    }
    return !shutter && chance(0.25) ? 'Storefront_Door' : info.look
  }

  // Edge of cell (i,k) on side d. facing 'in' turns the front toward the cell, 'out' away from it.
  const edge = (i: number, k: number, d: Dir, facing: 'in' | 'out', inset = 0) => ({
    x: i * CELL + 2 + d.dx * (2 - inset),
    z: k * CELL + 2 + d.dz * (2 - inset),
    yaw: facing === 'in' ? yawOf({ dx: -d.dx, dz: -d.dz }) : yawOf(d)
  })
  // What stands on each side of each module, for the monsters: 1 solid, 2 glass (seen through, not walked through), 3 open.
  const sideKind = new Map<string, number>()
  const WALK_THROUGH: PieceName[] = ['Storefront_Open', 'Storefront_Shutter_Open', 'Wall_Doorway', 'Lifts_Doors_Wall_Open']
  const doorways = new Set<string>()
  const SEE_THROUGH: PieceName[] = ['Storefront_Glass', 'Storefront_Framed', 'Storefront_Door']
  const noteSide = (level: number, i: number, k: number, di: number, kind: number) => {
    sideKind.set(`${level},${i},${k},${di}`, kind)
    sideKind.set(`${level},${i + DIRS[di].dx},${k + DIRS[di].dz},${(di + 2) % 4}`, kind)
  }
  const wall = (piece: PieceName, i: number, k: number, d: Dir, y: number, inset = 0) => {
    const e = edge(i, k, d, 'in', inset)
    put(piece, e.x, y, e.z, e.yaw)
    const level = Math.round(y / STOREY)
    const di = DIRS.indexOf(d)
    noteSide(level, i, k, di, WALK_THROUGH.indexOf(piece) >= 0 ? 3 : SEE_THROUGH.indexOf(piece) >= 0 ? 2 : 1)
    if (piece === 'Wall_Doorway') {
      doorways.add(`${level},${i},${k},${di}`)
      doorways.add(`${level},${i + d.dx},${k + d.dz},${(di + 2) % 4}`)
    }
    return e
  }
  // The base room is walled on three sides and open at the door.
  // Home is walled all round. The one way out is the lift doors at the east end of the corridor.
  for (let i = 0; i < W; i++)
    for (let k = 0; k < D; k++) {
      if (cells[i][k] !== T_BASE) continue
      for (let di = 0; di < 4; di++) {
        const d = DIRS[di]
        const lift = k === baseK && i === DOOR_I - 1 && d === EAST
        noteSide(0, i, k, di, lift || typeAt(i + d.dx, k + d.dz) === T_BASE ? 3 : 1)
      }
    }
  const clerestory = () => (chance(0.7) ? 'Wall_Clerestory_Arch' : 'Wall_Solid_3m') as PieceName

  // ---------------------------------------------------------------- upper walkways and the escalators to them
  // Floor by floor: find each separate stretch of walkway the floor above could have, and run an escalator up
  // to it from somewhere that can already be reached. A stretch nothing leads to is not built at all, so
  // there is never a balcony you can see but not get to.
  const landings = new Map<string, number>()
  const escalatorLinks: EscalatorLink[] = []
  const noProps = new Set<string>([`${DOOR_I},${baseK}`, `${DOOR_I + 1},${baseK}`])
  const underEscalator = new Set<string>()
  const usedRun = new Set<string>()
  for (let level = 0; level < floors - 1; level++) {
    const up = level + 1
    if (!structured && !chance(0.65)) break
    const part = grid(-1)
    const parts: [number, number][][] = []
    for (let i = 0; i < W; i++)
      for (let k = 0; k < D; k++) {
        if (part[i][k] >= 0 || !couldWalk(i, k, up)) continue
        const cellsHere: [number, number][] = [[i, k]]
        part[i][k] = parts.length
        for (let n = 0; n < cellsHere.length; n++) {
          const [ci, ck] = cellsHere[n]
          for (const d of DIRS) {
            const ni = ci + d.dx
            const nk = ck + d.dz
            if (!inGrid(ni, nk) || part[ni][nk] >= 0 || !couldWalk(ni, nk, up)) continue
            part[ni][nk] = parts.length
            cellsHere.push([ni, nk])
          }
        }
        parts.push(cellsHere)
      }
    // Every place an escalator could go: it rises along three cells of open concourse to a walkway above a shop.
    const optionsFor = (wanted: (n: number) => boolean) => {
      const options: { i: number; k: number; d: Dir }[] = []
      for (let i = 0; i < W; i++)
        for (let k = 0; k < D; k++) {
          if (cells[i][k] !== T_SHOP || !couldWalk(i, k, up) || !wanted(part[i][k])) continue
          for (const d of DIRS) {
            let ok = true
            let bypass = true
            for (let s = 1; s <= 3; s++) {
              const ni = i + d.dx * s
              const nk = k + d.dz * s
              if (!hallAt(ni, nk, up) || usedRun.has(`${ni},${nk},${level}`)) ok = false
              if (level === 0 && noProps.has(`${ni},${nk}`)) ok = false
              if (typeAt(ni + d.dz, nk + d.dx) !== T_HALL && typeAt(ni - d.dz, nk - d.dx) !== T_HALL) bypass = false
            }
            const fi = i + d.dx * 4
            const fk = k + d.dz * 4
            if (level === 0) {
              // On the ground the escalator runs along a concourse, never across it.
              if (structured && (!bypass || typeAt(fi, fk) !== T_HALL)) ok = false
            } else if (typeAt(fi, fk) !== T_SHOP || !walkAt(fi, fk, level)) {
              // Higher up it crosses the open concourse from a walkway that can already be reached.
              ok = false
            }
            if (ok) options.push({ i, k, d })
          }
        }
      return options
    }
    // Map rule M19: escalators always come as a pair side by side in one module, one running up and one running down.
    // (The second argument is no longer used; callers still draw it so that a seed gives the same mall as before.)
    const build = (o: { i: number; k: number; d: Dir }, _second: boolean) => {
      // Which side the one going up is on.
      const side = chance(0.5) ? 1 : -1
      const di = DIRS.indexOf(o.d)
      // 0: the whole width of the module is open at the landing, because the pair fills it.
      landings.set(`${o.i},${o.k},${di},${up}`, 0)
      if (level > 0) landings.set(`${o.i + o.d.dx * 4},${o.k + o.d.dz * 4},${(di + 2) % 4},${level}`, 0)
      const e = edge(o.i, o.k, o.d, 'out')
      const r = rightOf(e.yaw)
      for (const s of [side, -side]) {
        const x = e.x + o.d.dx * 12 + r.x * s
        const z = e.z + o.d.dz * 12 + r.z * s
        put(s === side ? 'Escalator' : 'Escalator_Down', x, level * STOREY, z, e.yaw)
        escalatorLinks.push({
          x,
          y: level * STOREY,
          z,
          yaw: e.yaw,
          bottom: [level, o.i + o.d.dx * 4, o.k + o.d.dz * 4],
          foot: [level, o.i + o.d.dx * 3, o.k + o.d.dz * 3],
          top: [up, o.i, o.k]
        })
      }
      for (let s = 1; s <= 3; s++) {
        const id = `${o.i + o.d.dx * s},${o.k + o.d.dz * s}`
        usedRun.add(`${id},${level}`)
        usedRun.add(`${id},${up}`)
        underEscalator.add(id)
        if (level === 0) noProps.add(id)
      }
    }
    // Biggest stretches first. The escalator that opens a stretch up always runs upward.
    const order = parts.map((_, n) => n).sort((a, b) => parts[b].length - parts[a].length)
    const opened: number[] = []
    const most = structured ? 5 : 1
    for (const n of order) {
      if (opened.length >= most) break
      if (parts[n].length < 3) continue
      const options = optionsFor((p) => p === n)
      if (options.length === 0) continue
      build(pick(options), false)
      opened.push(n)
      for (const [i, k] of parts[n]) keep[up][i][k] = true
    }
    // Sometimes a second one into a stretch that already has one, and that one may run down.
    if (structured && opened.length > 0 && chance(0.7)) {
      const options = optionsFor((p) => opened.indexOf(p) >= 0)
      if (options.length > 0) build(pick(options), chance(0.6))
    }
  }

  // ---- strangeness (config.ts): walking distance from the base room door, along the concourse, scaled to 0..1
  const strange = grid(0)
  {
    const dist = grid(-1)
    let start: [number, number] | undefined
    for (let i = 0; i < W; i++)
      for (let k = 0; k < D; k++)
        if (typeAt(i, k) === T_HALL && (!start || Math.abs(i - DOOR_I) + Math.abs(k - baseK) < Math.abs(start[0] - DOOR_I) + Math.abs(start[1] - baseK))) start = [i, k]
    const queue: [number, number][] = start ? [start] : []
    if (start) dist[start[0]][start[1]] = 0
    let far = 1
    // Along the concourse first, then outwards into everything that stands beside it.
    for (const hallOnly of [true, false]) {
      if (!hallOnly) for (let i = 0; i < W; i++) for (let k = 0; k < D; k++) if (dist[i][k] >= 0) queue.push([i, k])
      for (let n = 0; n < queue.length; n++) {
        const [i, k] = queue[n]
        for (const d of DIRS) {
          const ni = i + d.dx
          const nk = k + d.dz
          if (!inGrid(ni, nk) || dist[ni][nk] >= 0 || (hallOnly && typeAt(ni, nk) !== T_HALL)) continue
          dist[ni][nk] = dist[i][k] + 1
          if (hallOnly) far = Math.max(far, dist[ni][nk])
          queue.push([ni, nk])
        }
      }
      queue.length = 0
    }
    const span = Math.max(1, far * 0.85 - STRANGE_START)
    for (let i = 0; i < W; i++) for (let k = 0; k < D; k++) strange[i][k] = dist[i][k] < 0 ? 0 : Math.max(0, Math.min(1, (dist[i][k] - STRANGE_START) / span)) * (only !== undefined ? 0 : STRANGENESS)
  }
  const strangeAt = (i: number, k: number) => (inGrid(i, k) ? strange[i][k] : 0)
  // ---- map rules (claude/map-rules.md)
  /**
   * The middle of the mall: the module of its tall concourse that is nearest to all the rest of the tall concourse (or of
   * all the concourse, in a mall of one storey). It is always a module of the concourse itself, never a shop between two wings.
   */
  const mid = (() => {
    for (const tall of [true, false]) {
      const cs: [number, number][] = []
      for (let i = 0; i < W; i++) for (let k = 0; k < D; k++) if (typeAt(i, k) === T_HALL && !tunnel[i][k] && (!tall || H[i][k] >= 2)) cs.push([i, k])
      if (cs.length === 0) continue
      let best = cs[0], least = Infinity
      for (const [i, k] of cs) {
        let sum = 0
        for (const [a, b] of cs) sum += Math.abs(a - i) + Math.abs(b - k)
        if (sum < least) { least = sum; best = [i, k] }
      }
      return { i: best[0], k: best[1] }
    }
    return { i: W / 2, k: D / 2 }
  })()
  const fromMid = (i: number, k: number) => Math.abs(i - mid.i) + Math.abs(k - mid.k)
  /** Lifts and the other things that belong at the heart of a mall go within this many modules of its middle. */
  const CENTRAL = Math.max(4, Math.round((W + D) / 12))
  const runOf = (i: number, k: number, di: number, dk: number) => {
    let n = 0
    while (typeAt(i + di * (n + 1), k + dk * (n + 1)) === T_HALL && !tunnel[i + di * (n + 1)][k + dk * (n + 1)]) n++
    return n
  }
  /**
   * Where the centre line of the concourse is, for a module that lies on it: the offset from the middle of the module
   * (nothing, or half a module where the concourse is an even number of modules wide), which way is across, and the width.
   */
  const centreLine = (i: number, k: number): { x: number; z: number; acrossX: boolean; w: number } | undefined => {
    const a = runOf(i, k, -1, 0), b = runOf(i, k, 1, 0), c = runOf(i, k, 0, -1), d = runOf(i, k, 0, 1)
    const acrossX = a + b <= c + d
    const lo = acrossX ? a : c, hi = acrossX ? b : d
    const w = lo + hi + 1
    if (lo === hi) return { x: 0, z: 0, acrossX, w }
    if (hi === lo + 1) return { x: acrossX ? 2 : 0, z: acrossX ? 0 : 2, acrossX, w }
    return undefined
  }
  // ---------------------------------------------------------------- stairwells (map rule M20)
  // An enclosed stair inside the building: a closed unit on the concourse becomes its lobby, with the stair in the two
  // modules behind the front one. It climbs to every walkway that runs over that front module, and a door on each
  // walkway leads into the shaft. Up to two a mall, the first as near the middle as there is room for.
  /** Modules a stair shaft passes through, and the top level it reaches. Nothing else is built in them upstairs. */
  const shaft = new Map<string, number>()
  /** Sides of walkway modules that have a door into a shaft: level, i, k, side. */
  const stairDoor = new Set<string>()
  if (floors > 1) {
    const options: { u: number; i: number; k: number; di: number; top: number }[] = []
    for (const [i, k, di] of fronts) {
      const u = unit[i][k]
      if (u < 0 || units[u].place !== '') continue
      let top = 0
      while (top + 1 < floors && keep[top + 1][i][k]) top++
      if (top < 1) continue
      const d = DIRS[di]
      let ok = true
      for (const s of [1, 2]) {
        const bi = i - d.dx * s
        const bk = k - d.dz * s
        if (!inGrid(bi, bk) || cells[bi][bk] !== T_SHOP || unit[bi][bk] !== u || H[bi][bk] <= top) ok = false
        else for (let l = 1; l <= top; l++) if (couldWalk(bi, bk, l)) ok = false
      }
      if (ok) options.push({ u, i, k, di, top })
    }
    options.sort((a, b) => fromMid(a.i, a.k) - fromMid(b.i, b.k) || a.i - b.i || a.k - b.k)
    const built: { u: number; i: number; k: number }[] = []
    for (const o of options) {
      if (built.length >= 2) break
      if (built.some((b) => b.u === o.u || Math.abs(b.i - o.i) + Math.abs(b.k - o.k) < 10)) continue
      const d = DIRS[o.di]
      units[o.u] = { place: 'stairwell', front: o.di, style: 'door', anchor: false, walkIn: true, opened: false, full: 1, look: 'Wall_Solid' }
      for (const s of [1, 2]) shaft.set(`${o.i - d.dx * s},${o.k - d.dz * s}`, o.top)
      for (let l = 1; l <= o.top; l++) stairDoor.add(`${l},${o.i},${o.k},${(o.di + 2) % 4}`)
      built.push(o)
    }
  }

  // Strangeness at each unit: the lowest along its frontage. Further out, more ordinary shops have their shutters down
  // for good and whatever is still open has less left in it. The big places and the stairwells are left alone.
  {
    const at: number[] = units.map(() => 2)
    for (const [i, k, di] of fronts) {
      const u = unit[i][k]
      if (u >= 0) at[u] = Math.min(at[u], strangeAt(i + DIRS[di].dx, k + DIRS[di].dz))
    }
    units.forEach((info, u) => {
      const sv = at[u] > 1 ? 0 : at[u]
      if (info.place === '' || info.place === 'stairwell') return
      info.full *= 1 - 0.6 * sv
      // Shut shops: a good share of them from the first step (config.ts), nearly all by the far end.
      if (only === undefined && !info.anchor && info.style === 'shop' && chance(SHUT_NEAR + (SHUT_FAR - SHUT_NEAR) * sv)) {
        info.walkIn = false
        info.look = 'Storefront_Shutter'
      }
    })
  }

  // Upper rooms: the deep part of a shop unit whose front is on a walkway that was built.
  const liveUnits: Set<number>[] = []
  for (let level = 0; level < floors; level++) {
    const live = new Set<number>()
    for (let i = 0; i < W; i++) for (let k = 0; k < D; k++) if (keep[level][i][k] && unit[i][k] >= 0) live.add(unit[i][k])
    liveUnits.push(live)
  }
  const roomAt = (i: number, k: number, level: number) =>
    level >= 1 && level < floors && typeAt(i, k) === T_SHOP && unit[i][k] >= 0 && H[i][k] > level && !couldWalk(i, k, level) && liveUnits[level].has(unit[i][k]) && !shaft.has(`${i},${k}`)

  // Upstairs a unit loses the strip its walkway runs over. What is left is cut into rectangles, and the
  // places still waiting for a site take the rooms they fit in. The rest of the rooms stay shut.
  /** Per level: [unit, i, k, modules east, modules north] for every rectangle of room. */
  const upperParts: number[][][] = [[]]
  const fitsIn = (name: string, a: number, b: number) => {
    const size = PLACES[name].size
    return (size[0] <= a && size[1] <= b) || (size[0] <= b && size[1] <= a)
  }
  {
    const rooms: number[][] = []
    for (let level = 1; level < floors; level++) {
      const done = grid(false)
      const parts: number[][] = []
      for (let i = 0; i < W; i++)
        for (let k = 0; k < D; k++) {
          if (done[i][k] || !roomAt(i, k, level)) continue
          const u = unit[i][k]
          const mine = (a: number, b: number) => inGrid(a, b) && !done[a][b] && roomAt(a, b, level) && unit[a][b] === u
          let wide = 1
          while (mine(i + wide, k)) wide++
          let deep = 1
          for (; ; deep++) {
            let rowFree = true
            for (let a = 0; a < wide; a++) if (!mine(i + a, k + deep)) rowFree = false
            if (!rowFree) break
          }
          for (let a = 0; a < wide; a++) for (let b = 0; b < deep; b++) done[i + a][k + b] = true
          parts.push([u, i, k, wide, deep])
          rooms.push([level, u, wide, deep])
        }
      upperParts.push(parts)
    }
    shuffle(rooms)
    const still: string[] = []
    for (const name of waiting) {
      if (!(name in UNITS)) {
        still.push(name)
        continue
      }
      // The smallest room it fits in, and nothing wildly too big for it: the vast rooms over the big places stay shut.
      const size = PLACES[name].size
      let n = -1
      for (let r = 0; r < rooms.length; r++) {
        const area = rooms[r][2] * rooms[r][3]
        if (upperUnits.has(`${rooms[r][1]},${rooms[r][0]}`) || !fitsIn(name, rooms[r][2], rooms[r][3]) || area > size[2] * size[3] * 2) continue
        if (n < 0 || area < rooms[n][2] * rooms[n][3]) n = r
      }
      if (n < 0) still.push(name)
      else upperUnits.set(`${rooms[n][1]},${rooms[n][0]}`, newInfo(name, -1))
    }
    // Anything still waiting reopens a closed unit on the ground floor, if one is big enough.
    waiting = []
    for (const name of still) {
      const size = PLACES[name].size
      let found = -1
      for (let u = 0; u < units.length && found < 0; u++) if (units[u].place === '' && size[0] <= unitSize[u][0] && size[1] <= unitSize[u][1]) found = u
      if (found < 0) waiting.push(name)
      else units[found] = newInfo(name, units[found].front)
    }
  }

  // ---------------------------------------------------------------- vault over the tallest part
  const vaulted = new Set<string>()
  const vaultY = STOREY * floors + 3
  const open = (i: number, k: number) => inGrid(i, k) && H[i][k] === floors && (hallAt(i, k, floors - 1) || walkAt(i, k, floors - 1))
  if (floors >= 2 && chance(structured ? 0.75 : 0.5) && (W >= 3 || D >= 3)) {
    for (let attempt = 0; attempt < 30 && vaulted.size === 0; attempt++) {
      const alongZ = W >= 3 && (D < 3 || chance(structured ? 0.75 : 0.5))
      const across = alongZ ? mainW : D
      const along = alongZ ? D : mainW
      if (across < 3) continue
      const a = int(across - 2)
      const len = structured ? 3 + int(Math.min(along - 2, 10)) : 1 + int(Math.min(3, along))
      if (len > along) continue
      const start = int(along - len + 1)
      let clear = true
      for (let s = start; s < start + len; s++)
        for (let c = a; c < a + 3; c++) if (!(alongZ ? open(c, s) : open(s, c))) clear = false
      if (!clear) continue
      const mid = a * CELL + 6
      for (let s = start; s < start + len; s++) {
        for (let c = a; c < a + 3; c++) vaulted.add(alongZ ? `${c},${s}` : `${s},${c}`)
        if (alongZ) put('Vault_12m', mid, vaultY, s * CELL + 2, 0)
        else put('Vault_12m', s * CELL + 2, vaultY, mid, 90)
        if (s % 3 === 1) lights.push({ x: alongZ ? mid : s * CELL + 2, y: vaultY + 1, z: alongZ ? s * CELL + 2 : mid })
      }
      const lo = start * CELL + 0.04
      const hi = (start + len) * CELL - 0.04
      if (alongZ) {
        put('Vault_End', mid, vaultY, lo, 0)
        put('Vault_End', mid, vaultY, hi, 180)
      } else {
        put('Vault_End', lo, vaultY, mid, 90)
        put('Vault_End', hi, vaultY, mid, 270)
      }
    }
  }

  // ---------------------------------------------------------------- railings need end posts
  const posts = new Set<string>()
  const openEnds: { x: number; y: number; z: number }[] = []
  const key = (x: number, z: number) => `${Math.round(x * 100)},${Math.round(z * 100)}`
  const railing = (piece: 'Railing_4m' | 'Railing_1m', x: number, y: number, z: number, yaw: number) => {
    put(piece, x, y, z, yaw)
    const half = piece === 'Railing_4m' ? 2 : 0.5
    const r = rightOf(yaw)
    posts.add(`${key(x + r.x * half, z + r.z * half)},${y}`)
    openEnds.push({ x: x - r.x * half, y, z: z - r.z * half })
  }

  const columnAt = new Set<string>()
  // Upper walkways: columns that carry each balcony edge down to the floor below, and the few corners
  // that must stay clear because an escalator arrives there.
  const propAt = new Set<string>()
  const noPropAt = new Set<string>()
  /** Concourse cells with something standing in the middle: monsters walk round them. */
  const cluttered = new Set<string>()

  // ---------------------------------------------------------------- things standing in the concourse
  /** Whether the links out to the wing are service corridors: blockwork, pipes overhead, a lamp every other module. */
  const backOfHouse = chance(0.6)
  const features: string[] = []
  if (shaft.size > 0) features.push('stairwell')
  /** Grid corners that a centrepiece sits on, so no free-standing column goes there. */
  const noColumn = new Set<string>()
  if (structured) {
    const core = new Set<string>()
    const ringed = new Set<string>()
    const plain = (i: number, k: number) => typeAt(i, k) === T_HALL && !tunnel[i][k] && !usedRun.has(`${i},${k},0`)
    const clear = (i: number, k: number) => {
      const id = `${i},${k}`
      return plain(i, k) && !noProps.has(id) && !underEscalator.has(id) && !core.has(id) && !ringed.has(id) && Math.abs(i - DOOR_I) + Math.abs(k - baseK) >= 4
    }
    const spots: [number, number][] = []
    for (let i = 1; i < W - 1; i++) for (let k = 1; k < D - 1; k++) if (plain(i, k)) spots.push([i, k])
    shuffle(spots)
    /** Takes a block of n by n free modules that has open concourse all the way round it. */
    const claim = (n: number, want?: (i: number, k: number) => boolean, central = false): [number, number] | undefined => {
      for (const [i, k] of central ? spots.slice().sort((p, q) => fromMid(p[0], p[1]) - fromMid(q[0], q[1])) : spots) {
        if (want && !want(i, k)) continue
        let ok = true
        for (let a = -1; a <= n && ok; a++)
          for (let b = -1; b <= n && ok; b++) {
            const inside = a >= 0 && b >= 0 && a < n && b < n
            if (inside ? !clear(i + a, k + b) : !plain(i + a, k + b) || core.has(`${i + a},${k + b}`)) ok = false
          }
        if (!ok) continue
        for (let a = -1; a <= n; a++)
          for (let b = -1; b <= n; b++) {
            const id = `${i + a},${k + b}`
            if (a >= 0 && b >= 0 && a < n && b < n) {
              core.add(id)
              noProps.add(id)
              cluttered.add(id)
            } else ringed.add(id)
          }
        if (n === 2) noColumn.add(`${i + 1},${k + 1}`)
        return [i, k]
      }
      return undefined
    }
    /** Places pieces about a point, turned together by a number of quarter turns. */
    const group = (X: number, Z: number, turn: number) => (piece: PieceName, lx: number, lz: number, yaw = 0, y = 0) => {
      const c = [1, 0, -1, 0][turn]
      const sn = [0, 1, 0, -1][turn]
      put(piece, X + lx * c + lz * sn, y, Z - lx * sn + lz * c, (yaw + turn * 90) % 360)
    }
    const scale = spots.length / 150
    const times = (base: number) => Math.floor(base) + (chance(base - Math.floor(base)) ? 1 : 0)

    // The concourse has no centrepieces in this game (Matt, 7 Dec 2026: no fountains, palms or anything themed, and
    // nothing that was not on his list). What stands in the open floor is the big planter with seats round it.
    const single: [PieceName, number, string][] = [['Atrium_Planter_Bench', times(scale * 1.5), 'planter']]
    for (const [piece, count, name] of single)
      for (let n = 0; n < count; n++) {
        const c = claim(1, piece === 'Atrium_Planter_Bench' ? (i, k) => { const m = centreLine(i, k); return !!m && m.x === 0 && m.z === 0 } : undefined)
        if (!c) break
        put(piece, c[0] * CELL + 2, 0, c[1] * CELL + 2, int(4) * 90)
        features.push(name)
      }
  }

  // ---------------------------------------------------------------- cells
  for (let i = 0; i < W; i++) {
    for (let k = 0; k < D; k++) {
      const t = cells[i][k]
      const cx = i * CELL + 2
      const cz = k * CELL + 2
      const isHall = t === T_HALL
      const h = H[i][k]
      const single = h === 1
      const inUnit = t === T_SHOP && unit[i][k] >= 0
      const vault = vaulted.has(`${i},${k}`)

      // ---- ground floor
      if (isHall) {
        const accent = floorPattern === 1 ? (i + k) % 2 === 0 : floorPattern === 2 ? chance(0.25) : false
        if (tunnel[i][k] && backOfHouse) put('Service_Corridor_Floor_Lined', cx, 0, cz, 90)
        else put(accent && !tunnel[i][k] ? 'Floor_Tile_B' : 'Floor_Tile_A', cx, 0, cz, 0)
      }
      // The units lay their own floors and ceilings when they are fitted out, further down.

      // Ceiling over a single storey concourse.
      if (single && isHall) {
        const c = roofFor(i, k, !tunnel[i][k])
        put(c, cx, STOREY, cz, 0)
        if (c === 'Ceiling_Skylight') lights.push({ x: cx, y: STOREY - 0.6, z: cz })
        const along = typeAt(i + 1, k) === T_HALL || typeAt(i - 1, k) === T_HALL ? 90 : 0
        if (tunnel[i][k] && backOfHouse) {
          // Services overhead, and no light but a caged lamp every other module.
          const run = weighted<PieceName>([['Service_Corridor_Pipe_Run_4m', 3], ['Service_Corridor_Cable_Tray_4m', 2], ['Service_Corridor_Duct_4m', 2]])
          put(run, cx, STOREY - 0.02, cz + 1.1, 0)
          if (chance(0.5)) put('Service_Corridor_Cable_Tray_4m', cx, STOREY - 0.02, cz - 1.3, 0)
        } else if (!tunnel[i][k] && chance(0.045)) {
          put(pick(HANGING_SIGNS), cx, STOREY - 0.02, cz, along)
        }
      }

      /** Blank walls of this concourse cell, for things that hang on or stand against a wall. */
      const blank: { d: Dir; e: { x: number; z: number; yaw: number } }[] = []
      // Sides of this hall cell with a shop window or a way in: benches keep clear of them.
      const entrances: Dir[] = []
      for (const d of DIRS) {
        const ni = i + d.dx
        const nk = k + d.dz
        const n = typeAt(ni, nk)
        if (isHall) {
          if (n === T_OUT) {
            const piece = tunnel[i][k] ? 'Wall_Solid' : weighted(outerWall)
            const e = wall(piece, i, k, d, 0, INSET)
            if (piece === 'Wall_Solid') blank.push({ d, e })
          } else if (n === T_SHOP) {
            const u = unit[ni][nk]
            // Now and then a blank wall is a lift that stopped coming, and one of those has its doors open on
            // an empty car. Only where there is nothing behind the wall: the back of a service corridor, or a
            // unit that has been bricked up.
            const liftWall = (): PieceName => {
              const piece: PieceName = chance(0.4) ? 'Lifts_Doors_Wall_Open' : 'Lifts_Doors_Wall'
              const e = wall(piece, i, k, d, 0)
              features.push('lifts')
              put('Signage_Number_1', e.x + rightOf(e.yaw).x * 1.6, 0, e.z + rightOf(e.yaw).z * 1.6, e.yaw)
              if (piece === 'Lifts_Doors_Wall_Open') {
                put('Lifts_Car_Interior', e.x, 0, e.z, e.yaw)
                // A monster cannot follow into the car, but it can see in and reach in.
                hollow.add(`0,${ni},${nk}`)
                blocked.add(`0,${ni},${nk}`)
              }
              return piece
            }
            if (tunnel[i][k] || u < 0) {
              if (u < 0 && fromMid(i, k) <= CENTRAL && chance(tunnel[i][k] ? 0.2 : 0.15)) liftWall()
              else blank.push({ d, e: wall('Wall_Solid', i, k, d, 0) })
            } else if (units[u].look === 'Wall_Solid' && units[u].style === 'shop' && fromMid(i, k) <= CENTRAL && chance(0.5)) {
              liftWall()
            } else {
              const piece = frontPiece(u, (DIRS.indexOf(d) + 2) % 4, 0)
              const e = wall(piece, i, k, d, 0)
              if (piece !== 'Storefront_Shutter' && piece !== 'Wall_Solid') entrances.push(d)
              if (piece === 'Storefront_Shutter' && chance(0.12)) put('Signage_Wall_Closed', e.x, 0, e.z, e.yaw)
              if (piece === 'Wall_Doorway') put(DOOR_SIGNS[units[u].place] ?? 'Signage_Wall_Staff_Only', e.x, DOOR_SIGN_UP, e.z, e.yaw)
              if (piece === 'Wall_Solid') blank.push({ d, e })
              if (columns) {
                const e = edge(i, k, d, 'in')
                const r = rightOf(e.yaw)
                for (const s of [-2, 2]) columnAt.add(key(e.x + r.x * s, e.z + r.z * s))
              }
            }
          }
        } else if (inUnit) {
          if (n === T_OUT) wall('Wall_Solid', i, k, d, 0, INSET)
          else if (n === T_SHOP) {
            // Party wall only where the unit ends.
            const other = unit[ni][nk]
            if (other !== unit[i][k] && (other < 0 || d === NORTH || d === EAST)) wall('Wall_Solid', i, k, d, 0)
          }
        }
      }
      if (isHall && tunnel[i][k] && backOfHouse) {
        // Service corridor: painted blockwork, a trolley rail, and whatever got left in it.
        for (const b of blank) {
          put('Shared_Liner_Blockwork', b.e.x, 0, b.e.z, b.e.yaw)
          put('Service_Corridor_Bumper_Rail_4m', b.e.x, 0, b.e.z, b.e.yaw)
        }
        if (blank.length > 0) {
          const b = pick(blank)
          const r = rnd()
          if ((i + k) % 2 === 0) put('Service_Corridor_Bulkhead_Light', b.e.x, 0, b.e.z, b.e.yaw)
          else if (r < 0.12) put('Service_Corridor_Electrical_Cabinet', b.e.x, 0, b.e.z, b.e.yaw)
          else if (r < 0.2) put('Shared_Fire_Extinguisher', b.e.x, 0, b.e.z, b.e.yaw)
          else if (r < 0.45)
            put(pick(CORRIDOR_CLUTTER), cx + b.d.dx * 1.3 + (rnd() - 0.5) * 2 * Math.abs(b.d.dz), 0, cz + b.d.dz * 1.3 + (rnd() - 0.5) * 2 * Math.abs(b.d.dx), int(4) * 90)
        }
      }

      // Props on the concourse floor. Big malls stay emptier.
      if (isHall && !tunnel[i][k] && !noProps.has(`${i},${k}`)) {
        const r = rnd() * (structured ? 2.4 : 1)
        let benchSide: Dir | undefined
        let benched = false
        // Emptier with distance: by the far end there is nothing left on the concourse at all.
        const calm = only !== undefined ? 0 : (1 - strangeAt(i, k)) * CONCOURSE_STOCK
        if (r < 0.22 * calm * 0.8) {
          // Benches sit against the side of the concourse, backs to the wall, facing across it.
          const sides = DIRS.filter((d) => typeAt(i + d.dx, k + d.dz) !== T_HALL && entrances.indexOf(d) < 0)
          if (sides.length > 0) {
            const d = pick(sides)
            benchSide = d
            put('Bench', cx + d.dx * (1.75 - 0.4 * S), 0, cz + d.dz * (1.75 - 0.4 * S), yawOf({ dx: -d.dx, dz: -d.dz }))
            benched = true
            // A bin stands at the end of a bench, not on its own in the middle of the floor.
            const bx = cx + d.dx * (1.75 - 0.4 * S) + d.dz * 1.65
            const bz = cz + d.dz * (1.75 - 0.4 * S) + d.dx * 1.65
            if (chance(0.5) && !noProps.has(`${Math.floor(bx / CELL)},${Math.floor(bz / CELL)}`)) put('Bin', bx, 0, bz, 0)
          }
        }
        // Blank walls collect posters, signs and the machines that stand in dead corners.
        const walls = blank.filter((b) => b.d !== benchSide)
        if (walls.length > 0 && chance(0.4 * (only !== undefined ? 0 : 0.5 + 0.5 * CONCOURSE_STOCK))) {
          const b = pick(walls)
          const side = rightOf(b.e.yaw)
          // A point this far out from the wall and this far along it.
          const at = (out: number, slide: number) => ({ x: b.e.x - b.d.dx * out + side.x * slide, z: b.e.z - b.d.dz * out + side.z * slide })
          const stand = (piece: PieceName, slide: number) => {
            const p = at(0.2 - drawnBox(piece)[2], slide * S)
            put(piece, p.x, 0, p.z, b.e.yaw)
          }
          // No cash machines, kiddie rides, photo booths or carts (Matt, 7 Dec 2026). Vending machines stay.
          const what = weighted<string>([['poster', 6], ['sign', 3], ['clock', 1], ['extinguisher', 1.5], ['vending', 3]])
          if (what === 'poster') put(pick(POSTERS), b.e.x + side.x * (rnd() - 0.5) * 2, 0, b.e.z + side.z * (rnd() - 0.5) * 2, b.e.yaw)
          else if (what === 'sign') put(pick(WALL_SIGNS), b.e.x, 0, b.e.z, b.e.yaw)
          else if (what === 'clock') put('Shared_Wall_Clock', b.e.x, 0, b.e.z, b.e.yaw)
          else if (what === 'extinguisher') put('Shared_Fire_Extinguisher', b.e.x + side.x * 1.5, 0, b.e.z + side.z * 1.5, b.e.yaw)
          else {
            // Side by side with a hand's width between them: the machines are drawn 20% bigger than life (fit.ts).
            const pitch = (drawnBox('Shared_Vending_Machine')[3] - drawnBox('Shared_Vending_Machine')[0] + 0.1) / S
            stand('Shared_Vending_Machine', -pitch / 2)
            if (chance(0.5)) stand('Shared_Vending_Machine', pitch / 2)
            features.push('vending')
          }
        }
        // Plants are always down the middle of the concourse, one every third module, never against a shopfront. Where
        // the concourse is three modules wide or more the planter has a bench either side, facing the shops, and a bin.
        const m = centreLine(i, k)
        if (m && m.w >= 2 && !benched && !cluttered.has(`${i},${k}`) && (m.acrossX ? k : i) % 3 === 1 && chance(0.8 * calm)) {
          const ni = i + (m.x > 0 ? 1 : 0), nk = k + (m.z > 0 ? 1 : 0)
          const free = (a: number, b: number) => typeAt(a, b) === T_HALL && !tunnel[a][b] && !noProps.has(`${a},${b}`)
          if (free(ni, nk)) {
            const X = cx + m.x, Z = cz + m.z
            put('Planter_Floor', X, 0, Z, 0)
            cluttered.add(`${i},${k}`)
            cluttered.add(`${ni},${nk}`)
            if (m.w >= (m.x || m.z ? 4 : 3)) {
              const ax = m.acrossX ? { dx: 1, dz: 0 } : { dx: 0, dz: 1 }
              const out = 0.58 * S + 0.1 + 0.36 * S
              for (const side of [-1, 1]) put('Bench', X + ax.dx * side * out, 0, Z + ax.dz * side * out, yawOf({ dx: ax.dx * side, dz: ax.dz * side }))
              put('Bin', X + ax.dz * (0.58 * S + 0.5), 0, Z + ax.dx * (0.58 * S + 0.5), 0)
            }
          }
        }
      }

      if (single) continue

      // ---- upper floors of this zone
      for (let level = 1; level < h; level++) {
        const y = level * STOREY
        const walk = walkAt(i, k, level)
        const room = roomAt(i, k, level)
        // The floor above closes this one in, unless nothing is built there: then it gets a ceiling of its own.
        const coveredAbove = walkAt(i, k, level + 1)
        const inShaft = (shaft.get(`${i},${k}`) ?? 0) >= level
        // The top of a stair shaft is closed with a ceiling.
        if (inShaft && shaft.get(`${i},${k}`) === level) put('Ceiling_Flat', cx, y + STOREY - 0.4, cz, 0)
        if (walk) {
          put('Floor_Upper_A', cx, y, cz, 0)
          if (level + 1 < h && !coveredAbove) put('Ceiling_Flat', cx, y + STOREY - 0.4, cz, 0)
        }
        for (let di = 0; di < 4; di++) {
          const d = DIRS[di]
          const ni = i + d.dx
          const nk = k + d.dz
          const n = typeAt(ni, nk)
          // Nothing out there at this height: the edge of the scene, or a lower part of the mall.
          const shut = n === T_OUT || heightAt(ni, nk) <= level
          const inset = n === T_OUT ? INSET : 0
          if (isHall) {
            // The open concourse rises past lower neighbours and past shops with no balcony: blank wall.
            if (shut) wall('Wall_Solid', i, k, d, y, inset)
            else if (n !== T_HALL && !walkAt(ni, nk, level)) wall('Wall_Solid', i, k, d, y)
            // Where the lower neighbour is a concourse whose ceiling is at this height, there is an opening
            // under the wall. The balcony band carries on across the top of it.
            if (n === T_HALL && heightAt(ni, nk) === level) {
              const e = edge(ni, nk, { dx: -d.dx, dz: -d.dz }, 'out')
              put('Balcony_Fascia', e.x, y, e.z, e.yaw)
              if (neon) put('Neon_Strip', e.x, y, e.z, e.yaw)
            }
          } else if (walk) {
            if (shut) wall(weighted(outerWall), i, k, d, y, inset)
            else if (hallAt(ni, nk, level)) {
              const e = edge(i, k, d, 'out')
              put('Balcony_Fascia', e.x, y, e.z, e.yaw)
              if (neon) put('Neon_Strip', e.x, y, e.z, e.yaw)
              const landingSide = landings.get(`${i},${k},${di},${level}`)
              if (level >= 2 && walkAt(i, k, level - 1)) {
                // On the first floor this edge sits on the shopfronts. Higher up there is only a railing
                // beneath it, so a column at each end carries it down to the walkway below.
                const r = rightOf(e.yaw)
                for (const s of [-2, 2]) propAt.add(`${key(e.x + r.x * s, e.z + r.z * s)},${level - 1}`)
              }
              if (landingSide !== undefined) {
                // Where an escalator lands, the corner beside it stays clear.
                const r = rightOf(e.yaw)
                // A pair of escalators (0) takes the whole edge: no railing, and both corners stay clear.
                for (const c of landingSide === 0 ? [-1, 1] : [landingSide]) noPropAt.add(`${key(e.x + r.x * 2 * c, e.z + r.z * 2 * c)},${level}`)
                if (landingSide !== 0) {
                  for (const off of [0.5, 1.5]) railing('Railing_1m', e.x - r.x * off * landingSide, y, e.z - r.z * off * landingSide, e.yaw)
                }
              } else {
                railing('Railing_4m', e.x, y, e.z, e.yaw)
                // No planters hanging over an escalator or the doors.
                if (!underEscalator.has(`${ni},${nk}`) && !noProps.has(`${ni},${nk}`) && chance(0.35)) {
                  put('Planter_Wall', e.x + d.dx * 0.4, y - 0.28, e.z + d.dz * 0.4, e.yaw)
                }
              }
              // Outside corner: fill the notch where this fascia meets the next one round.
              const d2 = DIRS[(di + 1) % 4]
              if (hallAt(i + d2.dx, k + d2.dz, level)) {
                const sx = d.dx + d2.dx
                const sz = d.dz + d2.dz
                const cornerYaw = sx < 0 ? (sz > 0 ? 0 : 270) : sz > 0 ? 90 : 180
                const vx = cx + sx * 2
                const vz = cz + sz * 2
                put('Balcony_Fascia_Corner', vx, y, vz, cornerYaw)
                if (neon) put('Neon_Corner', vx, y, vz, cornerYaw)
              }
            } else if (!walkAt(ni, nk, level)) {
              // Back of the walkway: a shop where a unit runs deep enough, otherwise a closed front.
              const u = unitAt(ni, nk)
              // A door into a stair shaft, where one comes up behind this walkway.
              const stair = stairDoor.has(`${level},${i},${k},${di}`)
              const piece = stair ? 'Wall_Doorway' : u >= 0 && roomAt(ni, nk, level) ? frontPiece(u, (di + 2) % 4, level) : weighted(outerWall)
              const e = wall(piece, i, k, d, y)
              if (stair) put('Signage_Wall_Exit', e.x, y + DOOR_SIGN_UP, e.z, e.yaw)
              else if (piece === 'Wall_Doorway') put(DOOR_SIGNS[infoAt(u, level).place] ?? 'Signage_Wall_Staff_Only', e.x, y + DOOR_SIGN_UP, e.z, e.yaw)
            }
          } else if (room) {
            if (shut) wall('Wall_Solid', i, k, d, y, inset)
            else if (!walkAt(ni, nk, level) && (!roomAt(ni, nk, level) || unit[ni][nk] !== unit[i][k])) {
              // Party wall where the unit ends, or where the room next door was never built.
              if (!roomAt(ni, nk, level) || d === NORTH || d === EAST) wall('Wall_Solid', i, k, d, y)
            }
          } else if (inShaft) {
            // The walls of a stair shaft, wherever a room, a walkway or the concourse does not already put one there.
            if (shut) wall('Wall_Solid', i, k, d, y, inset)
            else if (n !== T_HALL && !walkAt(ni, nk, level) && !roomAt(ni, nk, level) && !shaft.has(`${ni},${nk}`)) wall('Wall_Solid', i, k, d, y)
          }
        }
      }

      // ---- the band under the roof, and the roof, over whatever is open on the top floor of this zone
      if (!isHall && !walkAt(i, k, h - 1)) continue
      const bandY = h * STOREY
      for (const d of DIRS) {
        const ni = i + d.dx
        const nk = k + d.dz
        const n = typeAt(ni, nk)
        const nh = heightAt(ni, nk)
        if (n === T_OUT) wall(clerestory(), i, k, d, bandY, INSET)
        else if (nh > h) {
          // A taller neighbour closes this side with its own wall, unless nothing is built there at this height.
          if (!hallAt(ni, nk, h) && !walkAt(ni, nk, h) && !roomAt(ni, nk, h)) wall(clerestory(), i, k, d, bandY)
        } else if (nh < h || !(n === T_HALL || walkAt(ni, nk, h - 1))) wall(clerestory(), i, k, d, bandY)
      }
      if (!vault) {
        const c = roofFor(i, k, isHall)
        put(c, cx, h * STOREY + 3, cz, 0)
        if (c === 'Ceiling_Skylight') lights.push({ x: cx, y: h * STOREY + 3 - 0.6, z: cz })
      }
    }
  }

  // Free-standing columns on a regular grid wherever a single storey hall is at least two cells wide.
  const lowHall = (i: number, k: number) => typeAt(i, k) === T_HALL && !tunnel[i][k] && H[i][k] === 1
  for (let i = 2; i < W; i += 2)
    for (let k = 2; k < D; k += 2) {
      if (!lowHall(i, k) || !lowHall(i - 1, k) || !lowHall(i, k - 1) || !lowHall(i - 1, k - 1)) continue
      if (i <= DOOR_I + 2 && Math.abs(k - baseK) <= 1) continue
      if (noColumn.has(`${i},${k}`)) continue
      put('Column', i * CELL, -COLUMN_SINK, k * CELL, 0)
    }

  for (const end of openEnds) {
    const id = `${key(end.x, end.z)},${end.y}`
    if (posts.has(id)) continue
    posts.add(id)
    // An end on the boundary is already buried in the outer wall.
    if (end.x <= 0.01 || end.z <= 0.01 || end.x >= W * CELL - 0.01 || end.z >= D * CELL - 0.01) continue
    put('Railing_Post', end.x, end.y, end.z, 0)
  }

  // Columns under the upper balconies. These hold the building up, so they are never trimmed.
  propAt.forEach((id) => {
    if (noPropAt.has(id)) return
    const [x, z, level] = id.split(',').map(Number)
    // On the boundary the outer wall already carries the edge, and a column would poke out of the scene.
    if (x <= 0 || z <= 0 || x >= W * CELL * 100 || z >= D * CELL * 100) return
    put('Column', x / 100, level * STOREY - COLUMN_SINK, z / 100, 0)
  })

  // Columns where storefront runs meet, kept off the boundary and off the base room.
  columnAt.forEach((id) => {
    const [x, z] = id.split(',').map((v) => Number(v) / 100)
    if (x <= 0 || z <= 0 || x >= W * CELL || z >= D * CELL) return
    if (x <= DOOR_I * CELL && z >= baseK * CELL && z <= (baseK + 1) * CELL) return
    put('Column', x, -COLUMN_SINK, z, 0)
  })

  // ---------------------------------------------------------------- inside the units
  // Each unit is fitted out as the place it was given, now that every wall round it is known. A unit nobody
  // can see into (all blank wall and shutters) is left as an empty shell.
  const rooms: RoomNote[] = []
  const kindAt = (level: number, i: number, k: number, di: number) => {
    const id = `${level},${i},${k},${di}`
    const kind = sideKind.get(id)
    return kind === undefined ? 0 : kind === 3 && doorways.has(id) ? K_DOOR : kind
  }
  /** The side of a rectangle of modules with the most of something along it, or -1 if it has none. */
  const bestSide = (i0: number, k0: number, wI: number, dI: number, worth: (i: number, k: number, di: number) => number) => {
    let side = -1
    let best = 0
    for (let di = 0; di < 4; di++) {
      let score = 0
      const along = di % 2 === 0 ? wI : dI
      for (let n = 0; n < along; n++) score += worth(di === 1 ? i0 + wI - 1 : di === 3 ? i0 : i0 + n, di === 0 ? k0 + dI - 1 : di === 2 ? k0 : k0 + n, di)
      if (score > best) {
        best = score
        side = di
      }
    }
    return side
  }
  /** Openings count for most, then glass. */
  const lookIn = (level: number) => (i: number, k: number, di: number) => {
    const kind = kindAt(level, i, k, di)
    return kind >= 3 ? 10 : kind === 2 ? 1 : 0
  }
  const fitOut = (level: number, u: number, i0: number, k0: number, wI: number, dI: number, joined = false) => {
    const info = infoAt(u, level)
    // Closed for good: nothing inside it.
    if (info.place === '') return
    let front = info.front
    if (front < 0) front = bestSide(i0, k0, wI, dI, lookIn(level))
    // Part of a bigger room, with no way in of its own: it is entered from the part next to it.
    if (front < 0 && joined) front = bestSide(i0, k0, wI, dI, (i, k, di) => (unitAt(i + DIRS[di].dx, k + DIRS[di].dz) === u && roomAt(i + DIRS[di].dx, k + DIRS[di].dz, level) ? 1 : 0))
    if (front < 0) return
    const y = level * STOREY
    const room = new Room({
      i0,
      k0,
      wI,
      dI,
      front,
      y,
      // A single storey unit goes up to the roof. Anywhere else there is a ceiling under the slab above.
      height: level === 0 && H[i0][k0] === 1 ? STOREY : STOREY - 0.4,
      full: info.full,
      rnd,
      kind: (i, k, di) => kindAt(level, i, k, di),
      inset: (di) => {
        const i = di === 1 ? i0 + wI : di === 3 ? i0 - 1 : i0
        const k = di === 0 ? k0 + dI : di === 2 ? k0 - 1 : k0
        return typeAt(i, k) === T_OUT ? INSET : 0
      },
      put,
      wall: (piece, i, k, di, kind) => {
        const e = edge(i, k, DIRS[di], 'in')
        put(piece, e.x, y, e.z, e.yaw)
        noteSide(level, i, k, di, kind === K_DOOR ? 3 : kind)
      },
      mark: (i, k, di, kind) => noteSide(level, i, k, di, kind),
      lift: (i, k, h) => raised.set(`${level},${i},${k}`, h),
      block: (i, k) => blocked.add(`${level},${i},${k}`),
      rough: (i, k) => roughShop.add(`${level},${i},${k}`),
      ceilingNeeded: (i, k) => (level === 0 ? H[i][k] === 1 || !walkAt(i, k, 1) : !walkAt(i, k, level + 1)),
      shaft: (i, k) => shaft.get(`${i},${k}`) ?? 0
    })
    if (!joined && !room.visible()) return
    const from = placements.length
    ;(PLACES[info.place] ?? EXTRA[info.place]).build(room)
    if (only === undefined && ROOM_STRIP > 0 && STRIP_SPARED.indexOf(info.place) < 0) strip(from, y)
    rooms.push({ place: info.place, level, unit: u, i0, k0, w: wI, d: dI, front, full: info.full, from, to: placements.length })
  }
  /**
   * Abandoned for twenty years: takes most of the loose contents of the room just built back out (ROOM_STRIP in
   * config.ts). from is the room's first entry in placements.
   */
  function strip(from: number, floorY: number) {
    const all = placements.splice(from)
    type Item = { p: Placement; loose: boolean; hung: boolean; x0: number; z0: number; x1: number; z1: number; area: number; holds: boolean; keep: boolean }
    const items: Item[] = all.map((p) => {
      const info = PIECES[p.piece]
      const b = drawnBox(p.piece)
      const r = (p.yaw * Math.PI) / 180
      const c = Math.abs(Math.cos(r))
      const s = Math.abs(Math.sin(r))
      const hx = (Math.max(Math.abs(b[0]), Math.abs(b[3])) * c + Math.max(Math.abs(b[2]), Math.abs(b[5])) * s)
      const hz = (Math.max(Math.abs(b[0]), Math.abs(b[3])) * s + Math.max(Math.abs(b[2]), Math.abs(b[5])) * c)
      // Loose: a prop or a fitting. The shell and the big built-in pieces are neither, and always stay.
      const loose = info.grow || fitOf(p.piece) !== null
      // Things that hang from the ceiling (lights, banners) hold nothing up.
      const hangs = b[4] <= 0.02
      return { p, loose, hung: hangs && p.y - floorY > 3, x0: p.x - hx, z0: p.z - hz, x1: p.x + hx, z1: p.z + hz, area: 4 * hx * hz, holds: loose && !hangs, keep: !loose || hangs || STRIP_KEPT.test(p.piece) }
    })
    for (const it of items) {
      if (it.keep) continue
      it.keep = !chance(ROOM_STRIP)
    }
    // Whatever stands on or in a bigger piece shares its fate.
    const fate = items.map((it) => it.keep)
    items.forEach((it, n) => {
      // A light on the ceiling stays whatever is under it. A thing hung lower down hangs from a prop.
      if (!it.loose || it.hung) return
      let under: Item | undefined
      for (const o of items) if (o !== it && o.holds && o.area > it.area * 1.05 && it.p.x > o.x0 && it.p.x < o.x1 && it.p.z > o.z0 && it.p.z < o.z1 && (!under || o.area > under.area)) under = o
      if (under) fate[n] = under.keep
    })
    items.forEach((it, n) => {
      if (fate[n]) placements.push(it.p)
    })
  }
  const bounds = units.map(() => [W, D, -1, -1])
  for (let i = 0; i < W; i++)
    for (let k = 0; k < D; k++) {
      const u = unitAt(i, k)
      if (u < 0) continue
      const b = bounds[u]
      b[0] = Math.min(b[0], i)
      b[1] = Math.min(b[1], k)
      b[2] = Math.max(b[2], i)
      b[3] = Math.max(b[3], k)
    }
  bounds.forEach((b, u) => {
    if (b[2] >= 0) fitOut(0, u, b[0], b[1], b[2] - b[0] + 1, b[3] - b[1] + 1)
  })
  for (let level = 1; level < floors; level++) {
    // If any part of a room can be seen into, all of it is fitted out.
    const seenInto = new Set<number>()
    for (const [u, i, k, wide, deep] of upperParts[level]) if (bestSide(i, k, wide, deep, lookIn(level)) >= 0) seenInto.add(u)
    for (const [u, i, k, wide, deep] of upperParts[level]) fitOut(level, u, i, k, wide, deep, seenInto.has(u))
  }

  // ---------------------------------------------------------------- monsters
  // Each monster has a home area on one floor, well away from the base room, and wanders inside it.
  // The whole wander is worked out here from the seed, so every player sees it in the same place.
  const patrols: Patrol[] = []
  const openGrid: boolean[][][] = []
  const navGrid: boolean[][][] = []
  for (let level = 0; level < floors; level++) {
    const o = grid(false)
    const n = grid(false)
    for (let i = 0; i < W; i++)
      for (let k = 0; k < D; k++) {
        // The doorstep of the base room is out of bounds to monsters on the ground floor.
        o[i][k] = level > 0 ? walkAt(i, k, level) : typeAt(i, k) === T_HALL && Math.abs(i - DOOR_I) + Math.abs(k - baseK) > 1
        n[i][k] = o[i][k] && (level > 0 || (!cluttered.has(`${i},${k}`) && !usedRun.has(`${i},${k},0`)))
      }
    openGrid.push(o)
    navGrid.push(n)
  }
  if (MONSTERS && only === undefined) {
    const mrnd = mulberry32((seed ^ 0x5bd1e995) >>> 0)
    const mint = (n: number) => Math.floor(mrnd() * n)
    // Enough steps to last a whole cycle. Past the end a monster walks its route backwards.
    const steps = Math.min(3000, Math.ceil((CYCLE_SECONDS * MONSTER_PATROL_SPEED) / CELL) + 8)
    const clear = Math.min(MONSTER_SPAWN_CLEAR_TILES, Math.floor(Math.max(W, D) * 0.45))
    const fromDoor = (c: [number, number]) => Math.sqrt((c[0] - DOOR_I) * (c[0] - DOOR_I) + (c[1] - baseK) * (c[1] - baseK))
    for (let level = 0; level < floors; level++) {
      const walkable = navGrid[level]
      const all: [number, number][] = []
      for (let i = 0; i < W; i++) for (let k = 0; k < D; k++) if (walkable[i][k]) all.push([i, k])
      // Homes go beyond the clear distance from the door. A scene too small for that uses its far end.
      let candidates = all.filter((c) => fromDoor(c) >= clear)
      if (candidates.length < 4) {
        candidates = all.slice().sort((a, b) => fromDoor(b) - fromDoor(a))
        candidates = candidates.slice(0, Math.ceil(candidates.length / 4))
      }
      if (candidates.length === 0) continue
      const count = Math.max(1, Math.min(Math.round((MONSTER_MAX_PER_LEVEL * W * D) / 784), Math.round(all.length / MONSTER_CELLS_EACH)))
      const homes: [number, number][] = []
      for (let m = 0; m < count; m++) {
        // Of a handful of random spots, the one furthest from the other monsters on this floor
        // whose surroundings give it room to wander.
        let home: [number, number] | undefined
        let area: [number, number][] = []
        let best = -1
        for (let tries = 0; tries < 24; tries++) {
          const c = candidates[mint(candidates.length)]
          let score = 99
          for (const h of homes) score = Math.min(score, Math.abs(c[0] - h[0]) + Math.abs(c[1] - h[1]))
          if (score <= best) continue
          // Everything within the home distance on foot.
          const dist = grid(-1)
          dist[c[0]][c[1]] = 0
          const reach: [number, number][] = [c]
          for (let n = 0; n < reach.length; n++) {
            const [ci, ck] = reach[n]
            if (dist[ci][ck] >= MONSTER_HOME_TILES) continue
            for (const d of DIRS) {
              const ni = ci + d.dx
              const nk = ck + d.dz
              if (!inGrid(ni, nk) || !walkable[ni][nk] || dist[ni][nk] >= 0) continue
              dist[ni][nk] = dist[ci][ck] + 1
              reach.push([ni, nk])
            }
          }
          if (reach.length < 4) continue
          best = score
          home = c
          area = reach
        }
        if (!home) continue
        homes.push(home)
        const inArea = new Set<string>()
        for (const c of area) inArea.add(`${c[0]},${c[1]}`)
        let [ci, ck] = home
        let heading = -1
        const path: number[] = [ci * CELL + 2, ck * CELL + 2]
        for (let s = 0; s < steps; s++) {
          // Mostly straight on, sometimes a turn, and now and then it doubles back.
          let sum = 0
          const weights = DIRS.map((d, di) => {
            if (!inArea.has(`${ci + d.dx},${ck + d.dz}`)) return 0
            const w = heading < 0 ? 1 : di === heading ? 6 : di === (heading + 2) % 4 ? 0.1 : 1.5
            sum += w
            return w
          })
          if (sum === 0) break
          let r = mrnd() * sum
          let go = 0
          for (let di = 0; di < 4; di++) {
            if (weights[di] === 0) continue
            go = di
            r -= weights[di]
            if (r < 0) break
          }
          heading = go
          ci += DIRS[go].dx
          ck += DIRS[go].dz
          path.push(ci * CELL + 2, ck * CELL + 2)
        }
        if (path.length >= 4) patrols.push({ level, homeX: home[0] * CELL + 2, homeZ: home[1] * CELL + 2, path })
      }
    }
  }

  // Nothing is trimmed to fit a triangle budget: every place the mall was given is built in full.

  const base = baseRoom(D)

  // ---------------------------------------------------------------- what the monsters know of the building
  const nav: Nav = { floor: [], link: [], rough: [], raise: [], space: [], opaque: [], shut: [], escalators: escalatorLinks }
  const hasFloor = (level: number, i: number, k: number) => {
    if (!inGrid(i, k) || blocked.has(`${level},${i},${k}`)) return false
    const t = cells[i][k]
    // The base room and its doorstep are out of bounds.
    if (level === 0) return (t === T_HALL && Math.abs(i - DOOR_I) + Math.abs(k - baseK) > 1) || (t === T_SHOP && unit[i][k] >= 0)
    return walkAt(i, k, level) || roomAt(i, k, level)
  }
  const hasSpace = (level: number, i: number, k: number) => {
    if (!inGrid(i, k)) return false
    if (hollow.has(`${level},${i},${k}`)) return true
    if (level === 0) return cells[i][k] === T_HALL || cells[i][k] === T_BASE || (cells[i][k] === T_SHOP && unit[i][k] >= 0)
    return hasFloor(level, i, k) || hallAt(i, k, level)
  }
  for (let level = 0; level < floors; level++) {
    const floorHere = grid(false)
    const linkHere = grid(0)
    const roughHere = grid(false)
    const raiseHere = grid(0)
    const spaceHere = grid(false)
    const opaqueHere = grid(0)
    const shutHere = grid(0)
    for (let i = 0; i < W; i++)
      for (let k = 0; k < D; k++) {
        floorHere[i][k] = hasFloor(level, i, k)
        spaceHere[i][k] = hasSpace(level, i, k)
        raiseHere[i][k] = raised.get(`${level},${i},${k}`) ?? 0
        roughHere[i][k] = level === 0 ? cluttered.has(`${i},${k}`) || usedRun.has(`${i},${k},0`) || roughShop.has(`0,${i},${k}`) : roughShop.has(`${level},${i},${k}`)
        for (let di = 0; di < 4; di++) {
          const kind = sideKind.get(`${level},${i},${k},${di}`)
          if (kind === 1) opaqueHere[i][k] |= 1 << di
          if (kind === 1 || kind === 2) shutHere[i][k] |= 1 << di
          if (floorHere[i][k] && hasFloor(level, i + DIRS[di].dx, k + DIRS[di].dz) && (kind === undefined || kind === 3)) linkHere[i][k] |= 1 << di
        }
      }
    nav.floor.push(floorHere)
    nav.link.push(linkHere)
    nav.rough.push(roughHere)
    nav.raise.push(raiseHere)
    nav.space.push(spaceHere)
    nav.opaque.push(opaqueHere)
    nav.shut.push(shutHere)
  }

  return {
    seed,
    strange,
    unit: String(1000 + (seed % 9000)),
    floors,
    wall: wallColour,
    mood,
    baseK,
    cells,
    heights: H,
    base,
    placements,
    lights,
    patrols,
    nav,
    rooms,
    features,
    missing: waiting
  }
}

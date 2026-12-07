// The things a player collects for Liminance, and where they lie in a mall. See design/gdd.md.
//
// Nothing here touches the engine: the same function gives every player the same items for the same mall, because it
// works only from the layout, which comes from the seed.
import { CELL, HOME_CELLS, Layout, STOREY } from './layout'
import { drawnBox } from './fit'

export type ItemKind = 'record' | 'tape' | 'food' | 'clothing' | 'jewellery' | 'ammo' | 'gun'

export type ItemInfo = {
  /** What the player reads when they look at it. */
  name: string
  src: string
  /** Cash paid for one. Fixed for now: the shared stock market in the design is not built yet. */
  value: number
  /** Width, height and depth of the box a click has to hit, in metres. Bigger than the model, which is small. */
  hit: [number, number, number]
}

export const ITEMS: { [K in ItemKind]: ItemInfo } = {
  record: { name: 'Records', src: 'assets/mall/items/record.glb', value: 12, hit: [0.45, 0.25, 0.45] },
  tape: { name: 'Video tape', src: 'assets/mall/items/tape.glb', value: 8, hit: [0.35, 0.3, 0.3] },
  food: { name: 'Food', src: 'assets/mall/items/food.glb', value: 5, hit: [0.35, 0.4, 0.3] },
  clothing: { name: 'Clothing', src: 'assets/mall/items/clothing.glb', value: 15, hit: [0.45, 0.25, 0.4] },
  jewellery: { name: 'Jewellery', src: 'assets/mall/items/jewellery.glb', value: 60, hit: [0.35, 0.25, 0.3] },
  ammo: { name: 'Ammo', src: 'assets/mall/items/ammo.glb', value: 25, hit: [0.35, 0.25, 0.3] },
  gun: { name: 'Gun', src: 'assets/mall/items/gun.glb', value: 120, hit: [0.4, 0.25, 0.35] }
}

/** How many things a new player's backpack holds. Backpack space is the one upgrade that is kept (design/gdd.md). */
export const BACKPACK_START = 3

type Mix = [ItemKind, number][]
/** What lies about in a place nobody has matched below: a bit of everything, guns rarely. */
const ANYWHERE: Mix = [
  ['food', 4],
  ['tape', 3],
  ['record', 3],
  ['clothing', 3],
  ['jewellery', 1],
  ['ammo', 1],
  ['gun', 0.4]
]
/**
 * What each kind of place is good for. The first of each is what you go there for.
 * The new game (7 Dec 2026) has only a few kinds of place and the shops that items were tied to are gone, so this is
 * a stand-in until Matt decides where each kind of item comes from.
 */
const FOUND_IN: { [place: string]: Mix } = {
  food_court: [['food', 10]],
  unfinished_wing: [['ammo', 4], ['gun', 1], ['tape', 2], ['food', 2]],
  unfinished_room: [['ammo', 3], ['record', 3], ['tape', 3], ['clothing', 2]],
  empty_unit: [['clothing', 4], ['record', 3], ['tape', 3], ['jewellery', 2]],
  toilets: [['jewellery', 3], ['clothing', 2], ['food', 1]]
}

export type ItemSpot = { id: number; kind: ItemKind; x: number; y: number; z: number; yaw: number }

/** A small seeded random number source, so every player's game picks the same spots. */
function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Thin flat pieces that an item may lie on top of. Everything else in a room is something to keep clear of. */
const UNDERFOOT = /Floor|Ceiling|Carpet|Rug|Liner|Light|Glow|Downlight|Skylight/

/**
 * Where the items lie in this mall. Only in fitted-out places a player can walk into from the lift doors, only on
 * plain floor, and never inside a piece of furniture. Bigger places hold more.
 */
export function itemSpots(layout: Layout): ItemSpot[] {
  const nav = layout.nav
  const levels = nav.floor.length
  const W = layout.cells.length
  const D = layout.cells[0].length
  const id = (level: number, i: number, k: number) => (level * W + i) * D + k

  // Everywhere that can be walked to from outside the lift doors.
  const reached = new Set<number>()
  const queue: [number, number, number][] = []
  const visit = (level: number, i: number, k: number) => {
    if (level < 0 || level >= levels || i < 0 || k < 0 || i >= W || k >= D) return
    if (!nav.floor[level][i][k] || reached.has(id(level, i, k))) return
    reached.add(id(level, i, k))
    queue.push([level, i, k])
  }
  for (let i = HOME_CELLS; i < Math.min(W, HOME_CELLS + 4); i++) for (let k = Math.max(0, layout.baseK - 3); k <= Math.min(D - 1, layout.baseK + 3); k++) visit(0, i, k)
  const SIDES: [number, number, number][] = [
    [1, 0, 1],
    [2, 1, 0],
    [4, 0, -1],
    [8, -1, 0]
  ]
  while (queue.length > 0) {
    const [level, i, k] = queue.shift() as [number, number, number]
    for (const [bit, di, dk] of SIDES) if (nav.link[level][i][k] & bit) visit(level, i + di, k + dk)
    for (const e of nav.escalators) {
      if (e.bottom[0] === level && e.bottom[1] === i && e.bottom[2] === k) visit(e.top[0], e.top[1], e.top[2])
      if (e.top[0] === level && e.top[1] === i && e.top[2] === k) visit(e.bottom[0], e.bottom[1], e.bottom[2])
    }
  }

  const out: ItemSpot[] = []
  layout.rooms.forEach((room, index) => {
    const rnd = seeded(layout.seed * 31 + index * 7919 + 17)
    const mix = FOUND_IN[room.place] ?? ANYWHERE
    let weight = 0
    for (const m of mix) weight += m[1]
    const pickKind = (): ItemKind => {
      let r = rnd() * weight
      for (const m of mix) {
        r -= m[1]
        if (r <= 0) return m[0]
      }
      return mix[0][0]
    }
    // What stands in the room, as rectangles on the floor with a little room round them.
    const blocks: [number, number, number, number][] = []
    for (const p of layout.placements.slice(room.from, room.to)) {
      if (UNDERFOOT.test(p.piece)) continue
      const b = drawnBox(p.piece)
      if (p.y + b[1] > room.level * STOREY + 2.4) continue
      const r = (p.yaw * Math.PI) / 180
      const c = Math.abs(Math.cos(r))
      const s = Math.abs(Math.sin(r))
      const hx = Math.max(Math.abs(b[0]), Math.abs(b[3])) * c + Math.max(Math.abs(b[2]), Math.abs(b[5])) * s + 0.3
      const hz = Math.max(Math.abs(b[0]), Math.abs(b[3])) * s + Math.max(Math.abs(b[2]), Math.abs(b[5])) * c + 0.3
      blocks.push([p.x - hx, p.z - hz, p.x + hx, p.z + hz])
    }
    // Sparse on purpose: a handful to a room, each one alone on the floor.
    const want = Math.max(1, Math.min(5, Math.round(room.w * room.d * 0.12 * (0.6 + rnd() * 0.8))))
    const placed: [number, number][] = []
    for (let n = 0, tries = 0; n < want && tries < want * 25; tries++) {
      const x = room.i0 * CELL + 0.7 + rnd() * (room.w * CELL - 1.4)
      const z = room.k0 * CELL + 0.7 + rnd() * (room.d * CELL - 1.4)
      const i = Math.floor(x / CELL)
      const k = Math.floor(z / CELL)
      if (i < 0 || k < 0 || i >= W || k >= D) continue
      if (!reached.has(id(room.level, i, k)) || nav.raise[room.level][i][k] !== 0) continue
      if (blocks.some((b) => x > b[0] && x < b[2] && z > b[1] && z < b[3])) continue
      // Not on top of each other.
      if (placed.some((q) => (q[0] - x) * (q[0] - x) + (q[1] - z) * (q[1] - z) < 1.2 * 1.2)) continue
      placed.push([x, z])
      out.push({ id: out.length, kind: pickKind(), x, y: room.level * STOREY + 0.02, z, yaw: Math.floor(rnd() * 360) })
      n++
    }
  })
  return out
}

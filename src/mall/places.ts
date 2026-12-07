// What goes inside the rooms of the mall: 50-odd kinds of place from the modular kit, from a card shop to a
// cinema. Pure code with no engine imports, like the layout generator that calls it.
//
// Every room is dressed in its own local frame: u runs along the front (the side the entrance is on), v runs
// from the front to the back wall, both in metres from the front left corner as you walk in. A piece's
// "face" is the way its front points: 0 to the back wall, 1 to the right, 2 to the entrance, 3 to the left.
import { PROP_SCALE } from './config'
import { drawnBox } from './fit'
import { PIECES, PieceName } from './pieces'

/** Furniture-sized props are drawn this much bigger than they are modelled. Spacings between them grow to match. */
const S = PROP_SCALE
/** A piece's bounds as it is drawn: scaled if it is a prop or a fitting. See fit.ts. */
const BOX = drawnBox
/** Centre to centre of urinals along a wall: the bowl and elbow room. */
const URINAL_PITCH = () => BOX('Toilets_Urinal')[3] - BOX('Toilets_Urinal')[0] + 0.15

const CELL = 4
/** Sides of a room. */
export const FRONT = 0
export const RIGHT = 1
export const BACK = 2
export const LEFT = 3
/** What stands on a module edge: nothing (same room), a solid wall, glass, or an opening. */
export const K_NONE = 0
export const K_SOLID = 1
export const K_GLASS = 2
export const K_OPEN = 3
/** An opening that is a doorway in a wall rather than a missing wall. */
export const K_DOOR = 4

type P = PieceName
/** A weighted choice of pieces. */
type Mix = [P, number][]

/** What the layout generator gives a room so it can be dressed. */
export type RoomIO = {
  /** World rectangle in modules, and which compass side (0 north, 1 east, 2 south, 3 west) the entrance faces. */
  i0: number
  k0: number
  wI: number
  dI: number
  front: number
  y: number
  /** Clear height to the ceiling. */
  height: number
  /** 0 to 1: how much of its stock the place still has. */
  full: number
  rnd: () => number
  kind: (i: number, k: number, di: number) => number
  /** How far the wall on a compass side sits inside the grid line (the scene's outer walls are inset). */
  inset: (di: number) => number
  put: (piece: P, x: number, y: number, z: number, yaw: number) => void
  /** Builds a wall on a module edge inside the room and records it for the monsters. */
  wall: (piece: P, i: number, k: number, di: number, kind: number) => void
  /** Records something already standing on a module edge, without building anything. */
  mark: (i: number, k: number, di: number, kind: number) => void
  /** Raises the floor the monsters walk on in one module (tiers, decks). */
  lift: (i: number, k: number, h: number) => void
  /** Stops monsters walking into a module, or makes them go round it if they can. */
  block: (i: number, k: number) => void
  rough: (i: number, k: number) => void
  /** Whether a module needs its own ceiling piece (false under an upper floor slab). */
  ceilingNeeded: (i: number, k: number) => boolean
  /** The top level a stair shaft through this module reaches, or 0 where there is none. */
  shaft: (i: number, k: number) => number
}

const DX = [0, 1, 0, -1]
const DZ = [1, 0, -1, 0]

export class Room {
  /** Size in modules: W along the front, D front to back. */
  W: number
  D: number
  y: number
  h: number
  full: number
  private dv: number
  private du: number
  private ax: number
  private az: number
  private taken: number[][] = []
  constructor(readonly io: RoomIO) {
    this.dv = (io.front + 2) % 4
    // Looking in from the entrance, "right" is a quarter turn clockwise from the way you are facing.
    this.du = (this.dv + 1) % 4
    const side = io.front % 2 === 0
    this.W = side ? io.wI : io.dI
    this.D = side ? io.dI : io.wI
    this.ax = (DX[this.du] + DX[this.dv] > 0 ? io.i0 : io.i0 + io.wI) * CELL
    this.az = (DZ[this.du] + DZ[this.dv] > 0 ? io.k0 : io.k0 + io.dI) * CELL
    this.y = io.y
    this.h = io.height
    this.full = io.full
  }
  rnd = () => this.io.rnd()
  chance = (p: number) => this.io.rnd() < p
  int = (n: number) => Math.floor(this.io.rnd() * n)
  pick<T>(a: T[]): T {
    return a[this.int(a.length)]
  }
  mix(m: Mix): P {
    let total = 0
    for (const [, w] of m) total += w
    let r = this.rnd() * total
    for (const [p, w] of m) {
      r -= w
      if (r < 0) return p
    }
    return m[0][0]
  }
  wx(u: number, v: number) {
    return this.ax + DX[this.du] * u + DX[this.dv] * v
  }
  wz(u: number, v: number) {
    return this.az + DZ[this.du] * u + DZ[this.dv] * v
  }
  /** World module under a local module. */
  cell(cu: number, cv: number): [number, number] {
    return [Math.floor(this.wx(cu * 4 + 2, cv * 4 + 2) / CELL), Math.floor(this.wz(cu * 4 + 2, cv * 4 + 2) / CELL)]
  }
  /** Compass direction of a side or a face. */
  dirOf(side: number) {
    return [this.io.front, this.du, this.dv, (this.du + 2) % 4][side]
  }
  yaw(face: number) {
    return [this.dv, this.du, this.io.front, (this.du + 2) % 4][face] * 90
  }
  len(side: number) {
    return side === FRONT || side === BACK ? this.W : this.D
  }
  /** The module behind segment n of a side. */
  private segCell(side: number, n: number): [number, number] {
    return side === FRONT ? [n, 0] : side === BACK ? [n, this.D - 1] : side === LEFT ? [0, n] : [this.W - 1, n]
  }
  seg(side: number, n: number): number {
    const [cu, cv] = this.segCell(side, n)
    const [i, k] = this.cell(cu, cv)
    return this.io.kind(i, k, this.dirOf(side))
  }
  inset(side: number) {
    return this.io.inset(this.dirOf(side))
  }
  /** Any way to see into the room: without one there is no point dressing it. */
  visible(): boolean {
    for (let s = 0; s < 4; s++) for (let n = 0; n < this.len(s); n++) if (this.seg(s, n) >= K_GLASS) return true
    return false
  }

  // ---- raw placement
  put(piece: P, u: number, v: number, face = 2, up = 0) {
    this.io.put(piece, this.wx(u, v), this.y + up, this.wz(u, v), this.yaw(face))
  }
  free(b: number[], inside = true) {
    if (inside && (b[0] < 0.1 || b[1] < 0.1 || b[2] > this.W * 4 - 0.1 || b[3] > this.D * 4 - 0.1)) return false
    for (const t of this.taken) if (b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1]) return false
    return true
  }
  reserve(u0: number, v0: number, u1: number, v1: number) {
    this.taken.push([u0, v0, u1, v1])
  }
  /** Floor area a piece covers when it stands at (u, v) with this face, with a little breathing room. */
  footprint(piece: P, u: number, v: number, face: number, pad = 0.06): number[] {
    const b = BOX(piece)
    const fu = [0, 1, 0, -1][face]
    const fv = [1, 0, -1, 0][face]
    // The piece's own +x in room terms: a quarter turn clockwise from its front.
    const xu = fv
    const xv = -fu
    const us = [b[0], b[3]].flatMap((x) => [b[2], b[5]].map((z) => u + xu * x + fu * z))
    const vs = [b[0], b[3]].flatMap((x) => [b[2], b[5]].map((z) => v + xv * x + fv * z))
    return [Math.min(...us) - pad, Math.min(...vs) - pad, Math.max(...us) + pad, Math.max(...vs) + pad]
  }
  /** Stands a piece on the floor if nothing is in the way. */
  prop(piece: P, u: number, v: number, face = 2, up = 0): boolean {
    const b = this.footprint(piece, u, v, face)
    if (!this.free(b)) return false
    this.taken.push(b)
    this.put(piece, u, v, face, up)
    return true
  }
  /**
   * The pay point: a counter with a till on it, standing off a side wall near the way in, with room for staff
   * behind it and for a queue in front. Called before the walls are filled so that it always finds a place.
   * See claude/mall-areas.md: every place that sells or serves has one, front left as you walk in.
   */
  payPoint(counter: P = 'Shop_Counter', till: P | null = 'Shared_Till', allowBack = true): boolean {
    const b = BOX(counter)
    const half = (b[3] - b[0]) / 2
    const deep = b[5] - b[2]
    const W = this.W * 4
    const D = this.D * 4
    const staff = 0.9 * S
    const queue = 1.0 * S
    const sides = this.doorU() < 4.5 ? [RIGHT, LEFT] : [LEFT, RIGHT]
    const tries: [number, number, number, number[]][] = []
    for (const side of sides)
      for (const v of [2.7 + half, 4.4 + half, 6.2 + half]) {
        if (v + half > D - 0.3) continue
        const u = side === LEFT ? 0.25 + staff + deep / 2 : W - 0.25 - staff - deep / 2
        if (u + deep / 2 + queue > W - 1 || u - deep / 2 - queue < 1) continue
        tries.push([u, v, side === LEFT ? 1 : 3, side === LEFT ? [0.1, v - half - 0.1, u + deep / 2 + queue, v + half + 0.1] : [u - deep / 2 - queue, v - half - 0.1, W - 0.1, v + half + 0.1]])
      }
    // Or facing the way in, just past the landing strip and to one side of it.
    for (const du of this.doorU() > W / 2 ? [-1, 1] : [1, -1]) {
      const u = this.doorU() + du * (2 + half)
      const v = 2.6 + deep / 2
      if (u - half > 0.4 && u + half < W - 0.4) tries.push([u, v, 2, [u - half - 0.1, 2.5, u + half + 0.1, v + deep / 2 + staff]])
    }
    // Failing that, across the back.
    if (allowBack) tries.push([W / 2, D - 0.25 - staff - deep / 2, 2, [W / 2 - half - 0.1, D - 0.25 - staff - deep - queue, W / 2 + half + 0.1, D - 0.1]])
    for (const [u, v, face, zone] of tries) {
      if (!this.free(zone, false)) continue
      this.taken.push(zone)
      this.put(counter, u, v, face)
      if (till) this.put(till, u + [1, 0, -1, 0][face] * 0.5 * S, v - [0, 1, 0, -1][face] * 0.5 * S, (face + 2) % 4)
      return true
    }
    return false
  }
  /** One wall-mounted piece, on the first solid stretch of wall with room for it. A place gets one of each sign. */
  wallOnce(piece: P, sides: number[] = [BACK, LEFT, RIGHT], off = 0): boolean {
    for (const side of sides)
      for (let n = 0; n < this.len(side); n++) {
        if (this.seg(side, n) !== K_SOLID) continue
        const [u, v, face] = this.onWall(side, n, off, 0)
        const foot = this.footprint(piece, u, v, face, 0)
        if (!this.free(foot, false)) continue
        this.taken.push(foot)
        this.put(piece, u, v, face)
        return true
      }
    return false
  }
  /** Hangs a ceiling piece. */
  hang(piece: P, u: number, v: number, face = 2, drop = 0.02) {
    this.put(piece, u, v, face, this.h - drop)
  }

  // ---- floors and ceilings
  floor(piece: P, cu: number, cv: number, face = 2, up = 0) {
    this.put(piece, cu * 4 + 2, cv * 4 + 2, face, up)
  }
  floors(piece: P) {
    for (let cu = 0; cu < this.W; cu++) for (let cv = 0; cv < this.D; cv++) this.floor(piece, cu, cv)
  }
  ceilings(piece?: P) {
    for (let cu = 0; cu < this.W; cu++)
      for (let cv = 0; cv < this.D; cv++) {
        const [i, k] = this.cell(cu, cv)
        if (piece) this.hang(piece, cu * 4 + 2, cv * 4 + 2)
        else if (this.io.ceilingNeeded(i, k)) this.hang('Ceiling_Flat', cu * 4 + 2, cv * 4 + 2, 2, 0)
      }
  }
  /** A light fitting over every nth module. */
  lights(piece: P, every = 2, drop = 0.03) {
    for (let cu = 0; cu < this.W; cu++) for (let cv = 0; cv < this.D; cv++) if ((cu + cv) % every === 0) this.hang(piece, cu * 4 + 2, cv * 4 + 2, 1, drop)
  }

  // ---- walls
  /** Where a piece that belongs on a wall goes: segment n of a side, off metres along from its middle. */
  private onWall(side: number, n: number, off: number, out: number): [number, number, number] {
    const t = n * 4 + 2 + off
    const ins = this.inset(side) + out
    if (side === FRONT) return [t, ins, 0]
    if (side === BACK) return [t, this.D * 4 - ins, 2]
    if (side === LEFT) return [ins, t, 1]
    return [this.W * 4 - ins, t, 3]
  }
  /** A wall-mounted piece (its origin is on the wall line, like the wall itself). */
  edge(piece: P, side: number, n: number, off = 0, up = 0) {
    const [u, v, face] = this.onWall(side, n, off, 0)
    this.put(piece, u, v, face, up)
  }
  /** Covers every solid wall with a liner. */
  liner(piece: P) {
    const doorway = `${piece}_Doorway`
    for (let s = 0; s < 4; s++)
      for (let n = 0; n < this.len(s); n++) {
        const kind = this.seg(s, n)
        if (kind === K_SOLID) this.edge(piece, s, n)
        else if (kind === K_DOOR && doorway in PIECES) this.edge(doorway as P, s, n)
      }
  }
  /** Stands a free-standing piece with its back to a wall. */
  against(piece: P, side: number, n: number, off = 0, gap = 0.2): boolean {
    const [u, v, face] = this.onWall(side, n, off, gap - BOX(piece)[2])
    return this.prop(piece, u, v, face)
  }
  /**
   * Fills the solid stretches of a side with pieces from a mix, side by side. Wall-mounted pieces and
   * free-standing ones can share a mix. fill is the share of slots that still have something in them.
   */
  wallRun(side: number, mix: Mix, fill = this.full, gap = 0.08) {
    for (let n = 0; n < this.len(side); n++) {
      if (this.seg(side, n) !== K_SOLID) continue
      let t = -2
      for (let guard = 0; guard < 12; guard++) {
        const piece = this.mix(mix)
        const b = BOX(piece)
        const width = b[3] - b[0]
        // A piece as wide as the module goes dead centre. Anything else keeps clear of the corners.
        const whole = width >= 3.9
        const lead = whole ? 0 : t === -2 ? 0.06 : gap
        if (t + lead + width > (whole ? 2.06 : 1.96)) break
        const off = t + lead - b[0]
        if (this.chance(fill)) {
          if (isEdgePiece(piece)) {
            const [u, v, face] = this.onWall(side, n, off, 0)
            const foot = this.footprint(piece, u, v, face, 0)
            if (this.free(foot, false)) {
              this.taken.push(foot)
              this.put(piece, u, v, face)
            }
          } else this.against(piece, side, n, off)
        }
        t += lead + width
      }
    }
  }
  /** Keeps the floor clear just inside every way in. */
  clearEntrances(depth = 2.4) {
    for (let s = 0; s < 4; s++)
      for (let n = 0; n < this.len(s); n++) {
        if (this.seg(s, n) < K_OPEN) continue
        const [u, v] = this.onWall(s, n, 0, 0)
        if (s === FRONT || s === BACK) this.reserve(u - 1.6, s === FRONT ? 0 : v - depth, u + 1.6, s === FRONT ? depth : v)
        else this.reserve(s === LEFT ? 0 : u - depth, v - 1.6, s === LEFT ? depth : u, v + 1.6)
      }
  }
  /** Middle of the first way in on the front, or of the front if it has none. */
  doorU(): number {
    for (let n = 0; n < this.W; n++) if (this.seg(FRONT, n) >= K_OPEN) return n * 4 + 2
    return this.W * 2
  }

  // ---- patterns
  /** A grid of pieces across the floor. */
  rows(mix: Mix, du: number, dv: number, face: number, fill = this.full, u0 = 1.2, v0 = 2.6, u1 = this.W * 4 - 1.2, v1 = this.D * 4 - 1.4): number {
    let count = 0
    const nu = Math.max(1, Math.floor((u1 - u0) / du) + 1)
    const startU = (u0 + u1) / 2 - ((nu - 1) * du) / 2
    for (let a = 0; a < nu; a++)
      for (let v = v0; v <= v1 + 0.001; v += dv) if (this.chance(fill) && this.prop(this.mix(mix), startU + a * du, v, face)) count++
    return count
  }
  /** A few things dotted about the middle of the floor. */
  scatter(mix: Mix, perCell: number) {
    const tries = Math.round(this.W * this.D * perCell * (0.4 + this.full * 0.6))
    for (let n = 0; n < tries; n++) this.prop(this.mix(mix), 1 + this.rnd() * (this.W * 4 - 2), 1.2 + this.rnd() * (this.D * 4 - 2.4), this.int(4))
  }
  /** Places a piece the room cannot do without: the first free spot, working forward from the middle of the back. */
  must(piece: P, face = 2): boolean {
    for (let v = this.D * 4 - 1.3; v >= 3.2; v -= 0.9)
      for (let n = 0; n * 0.9 < this.W * 2; n++)
        for (const sign of n === 0 ? [0] : [-1, 1]) {
          const u = this.W * 2 + sign * n * 0.9
          if (u > 1 && u < this.W * 4 - 1 && this.prop(piece, u, v, face)) return true
        }
    return false
  }
  /** A run of counter units across the room, facing the entrance, with a gap at one end to get behind it. */
  bar(piece: P, v: number, face = 2, from = 0.5, to = this.W * 4 - 1.5) {
    const b = BOX(piece)
    const width = b[3] - b[0]
    // Units butt up against each other, so each is checked against what was there before the run began.
    const before = this.taken.slice()
    const clear = (f: number[]) => !before.some((t) => f[0] < t[2] && f[2] > t[0] && f[1] < t[3] && f[3] > t[1])
    for (let u = from - b[0]; u + b[3] <= to; u += width) {
      const f = this.footprint(piece, u, v, face, 0)
      if (!clear(f)) continue
      this.taken.push(f)
      this.put(piece, u, v, face)
    }
  }
  /** An inside wall on the edge of a local module. */
  partition(piece: P, cu: number, cv: number, side: number, kind: number) {
    const [i, k] = this.cell(cu, cv)
    this.io.wall(piece, i, k, this.dirOf(side), kind)
  }
  mark(cu: number, cv: number, side: number, kind: number) {
    const [i, k] = this.cell(cu, cv)
    this.io.mark(i, k, this.dirOf(side), kind)
  }
  lift(cu: number, cv: number, h: number) {
    const [i, k] = this.cell(cu, cv)
    this.io.lift(i, k, h)
  }
  block(cu: number, cv: number) {
    const [i, k] = this.cell(cu, cv)
    this.io.block(i, k)
  }
  rough(cu: number, cv: number) {
    const [i, k] = this.cell(cu, cv)
    this.io.rough(i, k)
  }
}

/** Wall-mounted pieces are modelled a wall's half thickness in front of their origin, which goes on the wall line. */
function isEdgePiece(piece: P): boolean {
  const b = PIECES[piece].box
  return b[2] >= 0.1 && b[5] - b[2] < 0.7
}

// ---------------------------------------------------------------- rooms inside a unit

/** Stands a piece with its back to a side wall at v metres from the front, without checking the floor is free. */
function sidePut(R: Room, piece: P, side: number, v: number, gap = 0.2) {
  const out = R.inset(side) + gap - BOX(piece)[2]
  R.put(piece, side === LEFT ? out : R.W * 4 - out, v, side === LEFT ? 1 : 3)
}

type Inner = { u0: number; u1: number; v0: number; v1: number; right: boolean; door: number; seal: () => void }
/**
 * Walls off modules in a back corner of a unit as a room of its own, reached through one doorway. Returns its
 * rectangle in metres, or null when the unit is too small or that corner has a window or door in its outside walls.
 * window: the room has a glass front and its doorway in the side, so it can be watched from the unit (a creche sleep room).
 * Call seal() once the room is furnished: it keeps everything else out of it and clear of its doorway.
 * See claude/area-research-2.md.
 */
function backRoom(R: Room, preferRight: boolean, wide = 1, minW = 3, minD = 3, window = false): Inner | null {
  const W = R.W
  const D = R.D
  if (W < Math.max(minW, wide + 2) || D < minD) return null
  for (const right of [preferRight, !preferRight]) {
    const c0 = right ? W - wide : 0
    let solid = R.seg(right ? RIGHT : LEFT, D - 1) === K_SOLID
    for (let cu = c0; cu < c0 + wide; cu++) if (R.seg(BACK, cu) !== K_SOLID) solid = false
    if (!solid) continue
    // The doorway is in the module nearest the middle of the unit.
    const dc = right ? c0 : c0 + wide - 1
    for (let cu = c0; cu < c0 + wide; cu++) {
      if (window) R.partition('Storefront_Glass', cu, D - 2, BACK, K_GLASS)
      else R.partition(cu === dc ? 'Wall_Doorway' : 'Wall_Solid', cu, D - 2, BACK, cu === dc ? K_DOOR : K_SOLID)
    }
    R.partition(window ? 'Wall_Doorway' : 'Wall_Solid', right ? c0 - 1 : c0 + wide - 1, D - 1, RIGHT, window ? K_DOOR : K_SOLID)
    const u0 = c0 * 4
    const u1 = (c0 + wide) * 4
    const v0 = (D - 1) * 4
    const seal = () => {
      R.reserve(u0 - 0.3, v0 - (window ? 0.3 : 1.7), u1 + 0.3, D * 4)
      if (window) R.reserve(right ? u0 - 1.7 : u1, v0 + 0.8, right ? u0 : u1 + 1.7, D * 4 - 0.8)
    }
    return { u0, u1, v0, v1: D * 4, right, door: dc * 4 + 2, seal }
  }
  return null
}

function foodCourt(R: Room) {
  // More liminal (Matt, 7 Dec 2026). Outlets line the back wall and both sides, and every one has its shutter down but
  // one, whose header is still lit over a bare counter. Nothing stands on the floor but one even grid of bolted-down
  // tables, a table to a module, in a room far bigger than that many tables needs. No trays, sauces or drinks machines.
  R.floors('Floor_Tile_A')
  R.ceilings('Shared_Ceiling_Tile_Light')
  R.clearEntrances(1.6)
  const names: P[] = ['Food_Court_Outlet_Header_A', 'Food_Court_Outlet_Header_B', 'Food_Court_Outlet_Header_C', 'Food_Court_Outlet_Header_D', 'Food_Court_Outlet_Header_E', 'Food_Court_Outlet_Header_F', 'Food_Court_Outlet_Header_G']
  const outlet = (cu: number, cv: number, side: number, lit: boolean) => {
    if (R.seg(side, side === BACK ? cu : cv) !== K_SOLID) return
    R.edge('Food_Court_Outlet_Backwall', side, side === BACK ? cu : cv)
    if (!lit) {
      R.partition('Storefront_Shutter', cu, cv, side === BACK ? FRONT : side === LEFT ? RIGHT : LEFT, K_SOLID)
      return
    }
    // Counter and lit header across the mouth of the outlet, one module in from the wall. Two counters end to end
    // fill the mouth; the second sits a hair back and down so that the two tops do not flicker where they meet.
    const face = side === BACK ? 2 : side === LEFT ? 1 : 3
    const u = side === LEFT ? 3.2 : side === RIGHT ? R.W * 4 - 3.2 : cu * 4 + 2
    const v = side === BACK ? R.D * 4 - 3.2 : cv * 4 + 2
    const along = side === BACK ? [1, 0] : [0, 1]
    const half = (BOX('Food_Court_Outlet_Counter_2m')[3] - BOX('Food_Court_Outlet_Counter_2m')[0]) / 2
    const off = Math.min(half, 2 - half)
    R.put('Food_Court_Outlet_Counter_2m', u - along[0] * off, v - along[1] * off, face)
    R.put('Food_Court_Outlet_Counter_2m', u + along[0] * off + (side === BACK ? 0 : side === LEFT ? -0.003 : 0.003), v + along[1] * off + (side === BACK ? 0.003 : 0), face, -0.002)
    R.put(R.pick(names), u, v, face)
    R.rough(cu, cv)
  }
  const mouths: [number, number, number][] = []
  for (let cu = 0; cu < R.W; cu++) mouths.push([cu, R.D - 1, BACK])
  for (let cv = 1; cv < R.D - 1; cv++) mouths.push([0, cv, LEFT], [R.W - 1, cv, RIGHT])
  // The one that is lit is on the back wall where it can be seen from the way in, if the back wall has an outlet at all.
  const real = mouths.filter((m) => R.seg(m[2], m[2] === BACK ? m[0] : m[1]) === K_SOLID)
  const backs = real.filter((m) => m[2] === BACK)
  const lit = backs.length > 0 ? R.pick(backs) : real.length > 0 ? R.pick(real) : undefined
  for (const m of mouths) outlet(m[0], m[1], m[2], m === lit)
  // The tables: one at the middle of every module of the open floor, clear of the way in, of the side outlets and of
  // the row in front of the back counters.
  for (let cu = 1; cu < R.W - 1; cu++) for (let cv = 1; cv < R.D - 2; cv++) R.prop('Food_Court_Table_Fixed_4', cu * 4 + 2, cv * 4 + 2, 0)
  R.hang('Signage_Hanging_Food_Court', R.doorU(), 2, 2, 0)
}

function stairwell(R: Room) {
  // An enclosed stair behind a door off the concourse (map rule M20): a lobby across the front, the dog-leg stair in the
  // two modules behind it, one flight of the model for every storey it climbs. The layout says which column the shaft is in.
  R.liner('Shared_Liner_Blockwork')
  R.floors('Floor_Concrete')
  let col = -1
  let top = 0
  for (let cu = 0; cu < R.W; cu++) {
    const [i, k] = R.cell(cu, 1)
    if (R.io.shaft(i, k) > 0) {
      col = cu
      top = R.io.shaft(i, k)
    }
  }
  const inShaft = (cu: number, cv: number) => cu === col && (cv === 1 || cv === 2)
  for (let cu = 0; cu < R.W; cu++)
    for (let cv = 0; cv < R.D; cv++) {
      if (inShaft(cu, cv)) continue
      R.hang('Shared_Ceiling_Tile', cu * 4 + 2, cv * 4 + 2)
      if ((cu + cv) % 2 === 0 || cv === 0) R.hang('Shared_Ceiling_Strip_Light', cu * 4 + 2, cv * 4 + 2, 1, 0.03)
    }
  R.clearEntrances()
  if (col >= 0) {
    const u = col * 4 + 2
    // The top landing of each flight ends on the line of the walkway floor above the lobby.
    for (let l = 0; l < top; l++) R.put('Stairwell_Stair_Switchback', u, 7.8, 2, l * 5)
    R.put('Stairwell_Landing_Guard', u, 7.8, 2, (top - 1) * 5)
    R.reserve(col * 4, 4, col * 4 + 4, 12)
    // Monsters do not climb stairs. (Until 7 Dec 2026 this passed mall coordinates where room coordinates were wanted,
    // so it blocked a module somewhere else in the mall, now and then one that cut a wing off, and left the stair open.)
    for (const cv of [1, 2]) R.block(col, cv)
  }
  R.wallOnce('Shared_Fire_Extinguisher', [LEFT, RIGHT])
  R.hang('Signage_Hanging_Exit', R.doorU(), 2, 2, 0)
  if (R.chance(0.5)) R.prop('Shared_Wet_Floor_Sign', R.doorU() + 1.2, 2.6, 2)
}

function toiletsSingle(R: Room) {
  // A room too small to divide: cubicles down one side, basins down the other, tiled from floor to ceiling.
  R.floors('Shared_Floor_Tile_Small')
  R.ceilings('Shared_Ceiling_Tile_Light')
  R.liner('Shared_Liner_Tile')
  R.clearEntrances(1.6)
  // A terrace of cubicles down the left wall, a few with the door left open. Each has its own pan.
  let last = 0
  const pitch = 1.03 * S
  for (let v = 2.2 + 0.7 * S; v < R.D * 4 - 0.6 * S; v += pitch) {
    if (R.seg(LEFT, Math.floor(v / 4)) !== K_SOLID) continue
    R.put(R.chance(0.3) ? 'Toilets_Cubicle_Open' : 'Toilets_Cubicle', 0.95 * S + R.inset(LEFT), v, 1)
    R.put('Toilets_Toilet_Pan', 0.52 * S + R.inset(LEFT), v, 1)
    last = v
  }
  if (last > 0) {
    R.put('Toilets_Cubicle_End_Panel', 0.95 * S + R.inset(LEFT), last + pitch / 2, 1)
    R.reserve(0, 2.3, 1.9 * S, last + 0.6 * S)
  }
  // Basins and mirrors down the right wall, with the dryers or the baby change beside them, never over them.
  for (let n = 0; n < R.D; n++) {
    if (R.seg(RIGHT, n) !== K_SOLID) continue
    R.edge('Toilets_Basin_Run_2m', RIGHT, n, -0.6)
    if (n % 2 === 0) for (const off of [1.05, 1.6]) R.edge('Toilets_Hand_Dryer', RIGHT, n, off)
    else R.edge('Toilets_Baby_Change', RIGHT, n, 1.35)
  }
  // Urinals along the back, clear of the cubicles and the basins.
  const perModule = Math.floor(4 / URINAL_PITCH())
  for (let n = 0; n < R.W; n++)
    if (R.seg(BACK, n) === K_SOLID)
      for (let i = 0; i < perModule; i++) {
        const off = (i - (perModule - 1) / 2) * (4 / perModule)
        if (n * 4 + 2 + off > 2.1 * S + 0.5 && n * 4 + 2 + off < R.W * 4 - 1.3) R.edge('Toilets_Urinal', BACK, n, off)
      }
  R.prop('Toilets_Sanitary_Bin', R.W * 4 - 0.5, R.D * 4 - 0.5, 2)
  if (R.chance(0.5)) R.prop('Shared_Wet_Floor_Sign', R.W * 2, R.D * 2, R.int(4))
  for (let n = 0; n < R.W; n++) if (R.seg(FRONT, n) >= K_OPEN) R.chance(0.5)
}

/** How far a sign over a doorway is lifted, so that it clears the door frame instead of sitting on it. */
export const DOOR_SIGN_UP = 0.3

function toilets(R: Room) {
  // Women's and men's rooms side by side behind a shared lobby, with an accessible toilet and baby change between them.
  // Nothing inside can be seen from the concourse: each room is reached through a doorway off the lobby, and the men's
  // doorway opens onto the basins, not the urinals. See claude/area-review.md.
  const W = R.W
  const D = R.D
  if (W < 3 || D < 3) return toiletsSingle(R)
  R.floors('Shared_Floor_Tile_Small')
  R.ceilings('Shared_Ceiling_Tile_Light')
  R.liner('Shared_Liner_Tile')
  R.clearEntrances(1.6)
  const women = Math.ceil((W - 1) / 2)
  const acc = women
  const xA0 = women * 4
  const xA1 = xA0 + 4
  const e = Math.floor(R.doorU() / 4)
  // The doorway to each room is in the module furthest from the way in off the concourse.
  const wd = women === 1 || e !== 0 ? 0 : 1
  const md = W - acc - 1 === 1 || e !== W - 1 ? W - 1 : W - 2
  for (let cu = 0; cu < W; cu++) {
    const door = cu === wd || cu === md || cu === acc
    R.partition(door ? 'Wall_Doorway' : 'Wall_Solid', cu, 0, BACK, door ? K_DOOR : K_SOLID)
    // The pictogram goes over the door it belongs to: beside the door it ran into the next wall or a column.
    if (cu === wd || cu === md) R.io.put(cu === wd ? 'Signage_Toilet_Women' : 'Signage_Toilet_Men', R.wx(cu * 4 + 2, 4), R.y + 0.72, R.wz(cu * 4 + 2, 4), R.yaw(2))
  }
  // The accessible room is one module deep. What lies behind it belongs to the women's room.
  R.partition('Wall_Solid', women - 1, 1, RIGHT, K_SOLID)
  R.partition('Wall_Solid', acc, 1, BACK, K_SOLID)
  for (let cv = 1; cv < D; cv++) R.partition('Wall_Solid', acc, cv, RIGHT, K_SOLID)
  const pitch = 1.03 * S
  const end = D * 4 - 0.72
  /** A terrace of cubicles against the left or right wall of the room, each with its pan, closed off at both ends. */
  const terrace = (right: boolean, from: number, to: number) => {
    const at = (d: number) => (right ? W * 4 - d - R.inset(RIGHT) : d + R.inset(LEFT))
    const face = right ? 3 : 1
    let first = 0
    let last = 0
    for (let v = to; v >= from; v -= pitch) {
      R.put(R.chance(0.3) ? 'Toilets_Cubicle_Open' : 'Toilets_Cubicle', at(0.95 * S), v, face)
      R.put('Toilets_Toilet_Pan', at(0.52 * S), v, face)
      if (!last) last = v
      first = v
    }
    if (last) for (const v of [first - pitch / 2, last + pitch / 2]) if (v < D * 4 - 0.3) R.put('Toilets_Cubicle_End_Panel', at(0.95 * S), v, face)
  }
  /** A wall fitting on an inside wall that runs front to back at u = x, on its left (-1) or right (1) side. */
  const fit = (piece: P, x: number, v: number, side: number) => R.put(piece, x - side * 0.02, v, side > 0 ? 1 : 3)
  // Women: basins by the door, cubicles down the outside wall.
  fit('Toilets_Basin_Run_2m', xA0, 5.55, -1)
  fit('Toilets_Hand_Dryer', xA0, 7.3, -1)
  terrace(false, women >= 2 ? 5.3 : 7.9, end)
  if (D >= 3) fit('Toilets_Basin_Run_2m', xA1, 8 + (D - 2) * 2, -1)
  R.put('Toilets_Sanitary_Bin', 0.4 + R.inset(LEFT), 4.5, 1)
  // Accessible toilet and baby change.
  R.put('Toilets_Toilet_Pan', xA0 + 2.7, 8 - 0.2 - 0.3 * S, 2)
  fit('Toilets_Baby_Change', xA0, 6.3, 1)
  fit('Toilets_Hand_Dryer', xA0, 4.75, 1)
  fit('Toilets_Basin_Run_2m', xA1, 6.1, -1)
  // Men: basins by the door, then the urinals, with the cubicles at the far end where they do not face them.
  const cubicles = D >= 4 ? 2 : 1
  fit('Toilets_Basin_Run_2m', xA1, 5.55, 1)
  fit('Toilets_Hand_Dryer', xA1, 7.3, 1)
  terrace(true, end - (cubicles - 1) * pitch - 0.01, end)
  for (let v = 8.1; v + 0.6 < end - (cubicles - 1) * pitch - 0.72 - 0.3; v += URINAL_PITCH() - 0.1) fit('Toilets_Urinal', xA1, v, 1)
  R.reserve(0, 4, W * 4, D * 4)
  if (R.chance(0.5)) R.prop('Shared_Wet_Floor_Sign', R.doorU() + 1.2, 2.6, R.int(4))
}

function unfinished(R: Room) {
  // The extension nobody finished: bare floor, stud walls where rooms were going to be, a hoarding at the way in.
  R.floors('Floor_Concrete')
  for (let cu = 0; cu < R.W; cu++) for (let cv = 0; cv < R.D; cv++) if (R.chance(0.55)) R.hang('Unfinished_Wing_Ceiling_Grid_Open', cu * 4 + 2, cv * 4 + 2, 2, 1.05)
  R.ceilings()
  R.clearEntrances()
  let gap = false
  for (let n = 0; n < R.W; n++) {
    if (R.seg(FRONT, n) < K_OPEN) continue
    // One way in is left clear. The rest are boarded.
    if (!gap) {
      gap = true
      R.prop('Unfinished_Wing_Cone', n * 4 + 1, 0.8, 0)
      continue
    }
    R.io.put(R.chance(0.3) ? 'Unfinished_Wing_Hoarding_Door' : 'Unfinished_Wing_Hoarding', R.wx(n * 4 + 2, 0.5), R.y, R.wz(n * 4 + 2, 0.5), R.yaw(2))
    R.mark(n, 0, FRONT, K_GLASS)
  }
  for (let cu = 0; cu < R.W - 1; cu++)
    for (let cv = 1; cv < R.D; cv++) {
      if (!R.chance(0.22)) continue
      const sheet = R.chance(0.3)
      R.partition(sheet ? 'Unfinished_Wing_Polythene_Sheet' : R.chance(0.5) ? 'Unfinished_Wing_Stud_Wall' : 'Unfinished_Wing_Stud_Wall_Part_Boarded', cu, cv, RIGHT, sheet ? K_SOLID : K_GLASS)
    }
  R.scatter(
    [
      ['Unfinished_Wing_Scaffold_Bay', 2],
      ['Unfinished_Wing_Plasterboard_Stack', 2],
      ['Unfinished_Wing_Cement_Bags', 2],
      ['Unfinished_Wing_Cable_Drum', 1],
      ['Unfinished_Wing_Wheelbarrow', 1],
      ['Unfinished_Wing_Work_Light', 2],
      ['Empty_Unit_Step_Ladder', 1],
      ['Empty_Unit_Paint_Tins', 1],
      ['Unfinished_Wing_Cone', 2]
    ],
    0.6
  )
}

function emptyUnit(R: Room) {
  R.floors('Floor_Concrete')
  R.ceilings()
  R.clearEntrances()
  for (let n = 0; n < R.W; n++) if (R.seg(FRONT, n) === K_GLASS && R.chance(0.6)) R.put('Empty_Unit_Window_Paper', n * 4 + 2, 0, 2)
  R.prop('Signage_To_Let_Board', R.doorU() + 1.4, 0.7, 2)
  R.wallRun(BACK, [['Empty_Unit_Shelving_Wreck', 1]], 0.35)
  R.scatter([['Empty_Unit_Dust_Sheet_Pile', 2], ['Empty_Unit_Step_Ladder', 1], ['Empty_Unit_Paint_Tins', 1], ['Empty_Unit_Trestle_Table', 1], ['Shared_Box_Stack', 1]], 0.35)
  R.hang('Empty_Unit_Bare_Bulb', R.W * 2, R.D * 2, 2, 0)
}

/** How big a place wants to be, how it meets the mall, and how to dress it. */
export type PlaceDef = {
  /** Smallest and largest size in modules: along the front, then front to back. */
  size: [number, number, number, number]
  /** shop: glass, shutters and open fronts. open: no front at all. door: a blank wall with one doorway. */
  front: 'shop' | 'open' | 'door'
  build: (R: Room) => void
}
const big = (w0: number, d0: number, w1: number, d1: number, front: PlaceDef['front'], build: (R: Room) => void): PlaceDef => ({ size: [w0, d0, w1, d1], front, build })

/**
 * The places of the new game (Matt, 7 Dec 2026): the food court, bathrooms and unfinished rooms. Everything else along
 * the concourse is a shuttered unit. The parking garage is its own section and is not sited here.
 *
 * Places that need a large space of their own, cut out of the map before the ordinary units.
 */
export const ANCHORS: Record<string, PlaceDef> = {
  food_court: big(8, 7, 11, 9, 'open', foodCourt),
  unfinished_wing: big(5, 5, 8, 7, 'open', unfinished)
}

/** The ordinary places. These can also take a room upstairs. */
export const UNITS: Record<string, PlaceDef> = {
  toilets: big(3, 3, 4, 3, 'door', toilets),
  unfinished_room: big(3, 3, 5, 5, 'open', unfinished),
  empty_unit: big(3, 3, 5, 4, 'shop', emptyUnit)
}

export const PLACES: Record<string, PlaceDef> = { ...ANCHORS, ...UNITS }

/** Places the layout puts in by rule, not by the usual siting: they are not in PLACES, so nothing else ever sites one. */
export const EXTRA: Record<string, PlaceDef> = { stairwell: big(1, 3, 1, 3, 'door', stairwell) }

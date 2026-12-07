// Sizes of props and fittings.
//
// Furniture-sized props are scaled by the scene (grow in pieces.ts, PROP_SCALE in config.ts). Some fittings could not
// be scaled that way when props were enlarged to 1.35 times life size, because they sit on a wall or keep a 4 m
// length, so the enlargement was built into their models instead. This table brings those models to the same size
// as everything else: each is scaled by PROP_SCALE / 1.35 about the point that has to stay put (the wall face, the
// floor, or the middle of a sign).
//
// 23 Nov 2026, Matt: "make everything 25% smaller", props and fittings only. PROP_SCALE went from 1.35 to 1.0125,
// so everything here is drawn at 0.75 of its modelled size. The building is untouched.
import { PROP_SCALE } from './config'
import { PIECES, PieceName } from './pieces'

/**
 * Props drawn bigger than the rest. Matt, 7 Dec 2026: vending machines "need to be 20% bigger". At 1.2 a machine
 * stands 2.22 m, a touch over a shop door. Every other prop is real size.
 */
const BIGGER: { [piece: string]: number } = { Shared_Vending_Machine: 1.2 }
/** How much bigger than its model a furniture-sized prop is drawn: PROP_SCALE, times its entry in BIGGER if it has one. */
export function propScale(piece: PieceName): number {
  return PROP_SCALE * (BIGGER[piece] ?? 1)
}

/** The enlargement that is built into the models listed below. */
const BAKED = 1.35
const K = PROP_SCALE / BAKED
/** Where the face of a wall, or of its liner, stands in front of the wall line. */
const WALL_FACE = 0.19

export type Fit = { scale: [number, number, number]; pivot: [number, number, number] }

/** Fixed to a wall and enlarged in every direction: shrinks towards the wall face and the floor. */
// The urinal and the basin run were remade at real size on 7 Dec 2026 (tools/models), so they are no longer listed.
const FITTINGS: PieceName[] = ['Toilets_Hand_Dryer', 'Toilets_Baby_Change']
/** Standing on the floor and enlarged in every direction: shrinks towards its origin. */
const STANDING: PieceName[] = []
/** Signs and panels up a wall, enlarged about their own middle: shrink about it, so they stay at the same height. */
const SIGNS = /^(Signage_(Number|Arrow|Toilet|Parking|Wall|Poster)_?|Service_Corridor_Bulkhead_Light$)/
/** Wall units that keep their 4 m length and were made taller and deeper: shrink in height and depth only. */
const WALL_UNITS: PieceName[] = []
/** Free-standing screens that keep their length and were made taller: shrink in height only. */
const SCREENS: PieceName[] = ['Unfinished_Wing_Hoarding', 'Unfinished_Wing_Hoarding_Door']
/** Balcony railings keep their length and were made taller: back down to a real 1.1 m or so. */
const RAILINGS: PieceName[] = ['Railing_1m', 'Railing_4m', 'Railing_Post']

const fits: { [piece: string]: Fit | null } = {}
/** How a piece whose enlargement is built into its model is brought to prop scale, or null for every other piece. */
export function fitOf(piece: PieceName): Fit | null {
  let f = fits[piece]
  if (f === undefined) {
    const b = PIECES[piece].box
    f = null
    if (Math.abs(K - 1) > 0.001 && !PIECES[piece].grow) {
      if (FITTINGS.includes(piece)) f = { scale: [K, K, K], pivot: [0, 0, WALL_FACE] }
      else if (STANDING.includes(piece)) f = { scale: [K, K, K], pivot: [0, 0, 0] }
      else if (SIGNS.test(piece)) f = { scale: [K, K, K], pivot: [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, WALL_FACE] }
      else if (WALL_UNITS.includes(piece)) f = { scale: [1, K, K], pivot: [0, 0, b[2]] }
      else if (SCREENS.includes(piece) || RAILINGS.includes(piece)) f = { scale: [1, K, 1], pivot: [0, 0, 0] }
    }
    fits[piece] = f
  }
  return f
}

const boxes: { [piece: string]: number[] } = {}
/** A piece's bounds about its origin as it is drawn, [x0, y0, z0, x1, y1, z1]. */
export function drawnBox(piece: PieceName): number[] {
  let b = boxes[piece]
  if (!b) {
    const info = PIECES[piece]
    const f = fitOf(piece)
    if (info.grow) b = info.box.map((v) => v * propScale(piece))
    else if (f) b = info.box.map((v, n) => f.pivot[n % 3] + (v - f.pivot[n % 3]) * f.scale[n % 3])
    else b = info.box
    boxes[piece] = b
  }
  return b
}

/** How far a fitted piece's origin moves, in its own frame, so that its pivot stays where it was. */
export function fitShift(f: Fit): [number, number, number] {
  return [f.pivot[0] * (1 - f.scale[0]), f.pivot[1] * (1 - f.scale[1]), f.pivot[2] * (1 - f.scale[2])]
}

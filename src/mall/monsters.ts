// Monsters.
//
// Each one wanders a home area until it SEES a player (a clear line of sight, not through solid walls).
// It then chases whichever visible player is nearest on foot, into shops and up or down escalators.
// When it loses sight of them it runs to where it last saw them. If nobody is in view there it walks home,
// and if it spots anyone on the way it is off again.
//
// How that works with several players:
//   The wander is never sent over the network. Its route comes from the mall's seed and its place on the
//   route from the mall's age, which the Multiplayer Server shares, so every player works out the same spot.
//   A chase belongs to the player being chased: their game decides what the monster can see and where it
//   last saw them. The server only records who each monster is after (the nearest claimant wins) so that
//   everybody else sees it chasing that player too.
//   Each player checks their own distance to every monster, so what you see is what kills you.
import { Animator, Entity, GltfContainer, PlayerIdentityData, Transform, VisibilityComponent, engine } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import {
  DEATH_FADE_SECONDS,
  ESCALATOR_PLAYER_SPEED,
  MONSTER_CHASE_SPEED,
  MONSTER_HIDE_DISTANCE,
  MONSTER_KILL_RADIUS,
  MONSTER_NOTICE_PAUSE,
  MONSTER_PATROL_SPEED,
  MONSTER_SCALE,
  MONSTER_SIGHT_TILES
} from './config'
import { CELL, Layout, Nav, Patrol, STOREY } from './layout'

const SRC = 'assets/mall/wraith.glb'
// Ground each clip covers per second at normal playback and scale 1, measured from the planted foot.
const WALK_CLIP = 1.34
const RUN_CLIP = 3.98
const SCREAM_SECONDS = 2.8
/** Speed on the walk home after a chase: quicker than the wander, so it catches its route up. */
const RETURN_SPEED = Math.max(MONSTER_PATROL_SPEED * 2, 2.5)
/** On an escalator it is held to about the pace of a player riding one. */
const RAMP_SPEED = ESCALATOR_PLAYER_SPEED + 0.3
const SIGHT = MONSTER_SIGHT_TILES * CELL
/** Height of its eyes. */
const EYE = Math.min(1.55 * MONSTER_SCALE, 4.2)
const FAR = 1e9

type Mode = 'patrol' | 'notice' | 'chase' | 'search' | 'return'
type Point = { x: number; y: number; z: number }
/** Somewhere a monster can head for: a spot on a floor or on an escalator. */
type Spot = { node: number; x: number; y: number; z: number }
type Monster = {
  entity: Entity
  index: number
  patrol: Patrol
  x: number
  y: number
  z: number
  /** Floor it is on (while on an escalator, the one it left). */
  level: number
  /** Where it is in the route map. */
  node: number
  yaw: number
  placed: boolean
  shown: boolean
  mode: Mode
  noticeFor: number
  /** The local player is the one it is after. */
  mine: boolean
  confirmed: boolean
  claim: number
  claimWait: number
  beat: number
  /** The local player is in its sight right now. */
  seeing: boolean
  lastSeen?: Spot
  /** Seconds spent looking round at the last place it saw someone. */
  looked: number
  rest: number
  fallback: number
  fallbackWait: number
  /** Seconds spent reaching across a gap at someone, and how long before it tries that again. */
  leaned: number
  leanRest: number
  anim: string
  animSpeed: number
}

/** One chase as the server records it. */
export type Chase = {
  readonly monster: number
  readonly player: string
  /** Walking distance from the monster to that player, in tenths of a floor module. */
  readonly dist: number
  /** It has lost sight of them and is heading for the spot below. */
  readonly search: boolean
  readonly x: number
  readonly y: number
  readonly z: number
}

/** What the scene tells the monsters each frame. */
export type MonsterFrame = {
  /** The local player in mall coordinates, if known. */
  me?: Point
  /** The local player's address. */
  myId: string
  /** false while the local player cannot be hunted: in the base room, doors locked, or just respawned. */
  huntable: boolean
  /** The server's list of chases. undefined when running single player. */
  chases?: readonly Chase[]
  /** Tells the server what this player's game has decided about a monster. */
  send: (kind: 'aggro' | 'search' | 'release', monster: number, dist: number, at?: Point) => void
}

const monsters: Monster[] = []
let nav: Nav | undefined
let W = 0
let D = 0
let levels = 1
let originX = 0
let originZ = 0

// Age of the current mall in seconds: where every monster is along its wander.
let time = 0
let serverAge = -1
let sinceServer = 0
let blackout = 0

// ---------------------------------------------------------------- the route map
// One point in the middle of every floor module, joined to its neighbours wherever there is no wall,
// plus four points up each escalator.
let cells = 0
let px = new Float32Array(0)
let py = new Float32Array(0)
let pz = new Float32Array(0)
let adj: number[][] = []
let cost: number[][] = []
const fields = new Map<number, Float32Array>()

const cellI = (x: number) => Math.max(0, Math.min(W - 1, Math.floor(x / CELL)))
const cellK = (z: number) => Math.max(0, Math.min(D - 1, Math.floor(z / CELL)))
const idOf = (level: number, i: number, k: number) => (level * W + i) * D + k
const levelOf = (node: number) => Math.floor(node / (W * D))

/** The floor module under a point, or -1 where there is no floor a monster can use. */
function cellNode(level: number, x: number, z: number): number {
  if (!nav || level < 0 || level >= levels || x < 0 || z < 0 || x >= W * CELL || z >= D * CELL) return -1
  const i = cellI(x)
  const k = cellK(z)
  return nav.floor[level][i][k] ? idOf(level, i, k) : -1
}

function join(a: number, b: number, c: number) {
  adj[a].push(b)
  cost[a].push(c)
  adj[b].push(a)
  cost[b].push(c)
}

function buildRoutes(map: Nav) {
  cells = levels * W * D
  const total = cells + map.escalators.length * 4
  px = new Float32Array(total)
  py = new Float32Array(total)
  pz = new Float32Array(total)
  adj = []
  cost = []
  for (let n = 0; n < total; n++) {
    adj.push([])
    cost.push([])
  }
  const steps = [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0]
  ]
  for (let level = 0; level < levels; level++)
    for (let i = 0; i < W; i++)
      for (let k = 0; k < D; k++) {
        if (!map.floor[level][i][k]) continue
        const id = idOf(level, i, k)
        px[id] = i * CELL + 2
        // Tiers and decks stand above the storey they are on.
        py[id] = level * STOREY + map.raise[level][i][k]
        pz[id] = k * CELL + 2
        for (let di = 0; di < 4; di++) {
          if ((map.link[level][i][k] & (1 << di)) === 0) continue
          const ni = i + steps[di][0]
          const nk = k + steps[di][1]
          // Stepping into a module with something in the middle of it costs extra, so routes go round.
          adj[id].push(idOf(level, ni, nk))
          cost[id].push(map.rough[level][ni][nk] ? 7 : 1)
        }
      }
  map.escalators.forEach((e, index) => {
    const base = cells + index * 4
    const r = (e.yaw * Math.PI) / 180
    // Distances along the escalator from its foot, and the height there.
    const stops = [
      [-0.4, 0],
      [1.6, 0],
      [10.26, STOREY],
      [11.7, STOREY]
    ]
    stops.forEach(([along, rise], n) => {
      px[base + n] = e.x - Math.sin(r) * along
      py[base + n] = e.y + rise
      pz[base + n] = e.z - Math.cos(r) * along
    })
    join(base, base + 1, 0.35)
    join(base + 1, base + 2, 2.5)
    join(base + 2, base + 3, 0.35)
    // On and off at the foot: from the module in front of it, or failing that the one its foot stands in.
    const onFloor = ([level, i, k]: [number, number, number]) => level < levels && i >= 0 && k >= 0 && i < W && k < D && map.floor[level][i][k]
    const first = onFloor(e.bottom) ? e.bottom : onFloor(e.foot) ? e.foot : undefined
    if (first) join(base, idOf(first[0], first[1], first[2]), 1)
    const [level, i, k] = e.top
    if (level < levels && i >= 0 && k >= 0 && i < W && k < D && map.floor[level][i][k]) join(base + 3, idOf(level, i, k), 0.6)
  })
}

/** Walking distance from everywhere to one point of the route map, in floor modules. */
function field(goal: number): Float32Array {
  const cached = fields.get(goal)
  if (cached) return cached
  if (fields.size > 160) fields.clear()
  const dist = new Float32Array(px.length).fill(FAR)
  dist[goal] = 0
  const queue = [goal]
  for (let n = 0; n < queue.length; n++) {
    const a = queue[n]
    const here = dist[a]
    const next = adj[a]
    for (let e = 0; e < next.length; e++) {
      const b = next[e]
      // The cost of walking from b to a, which is the way a monster will be going.
      const back = adj[b].indexOf(a)
      if (back < 0) continue
      const d = here + cost[b][back]
      if (d < dist[b] - 0.001) {
        dist[b] = d
        queue.push(b)
      }
    }
  }
  fields.set(goal, dist)
  return dist
}

/** Where a player is in the route map: on a floor, on an escalator, or nowhere a monster can go. */
function spotOf(p: Point): Spot | undefined {
  if (!nav) return undefined
  for (let index = 0; index < nav.escalators.length; index++) {
    const e = nav.escalators[index]
    const r = (e.yaw * Math.PI) / 180
    const dx = p.x - e.x
    const dz = p.z - e.z
    const across = dx * Math.cos(r) - dz * Math.sin(r)
    const along = -(dx * Math.sin(r) + dz * Math.cos(r))
    if (Math.abs(across) > 0.8 || along < 0 || along > 11.9) continue
    const rise = Math.max(0, Math.min(STOREY, (along - 1.6) * Math.tan(Math.PI / 6)))
    const above = p.y - (e.y + rise)
    if (above < -0.6 || above > 2.4) continue
    const base = cells + index * 4
    const node = along < 1 ? base : along < 6 ? base + 1 : along < 11 ? base + 2 : base + 3
    return { node, x: e.x - Math.sin(r) * along, y: e.y + rise, z: e.z - Math.cos(r) * along }
  }
  const level = Math.max(0, Math.min(levels - 1, Math.floor((p.y + 0.6) / STOREY)))
  const node = cellNode(level, p.x, p.z)
  return node < 0 ? undefined : { node, x: p.x, y: py[node], z: p.z }
}

// ---------------------------------------------------------------- sight

const STEP_BIT: { [key: string]: number } = { '0,1': 1, '1,0': 2, '0,-1': 4, '-1,0': 8 }

/** One sideways step between neighbouring modules on a level: is there air on the far side and nothing in the way? */
function seeAcross(walls: number[][][], level: number, i: number, k: number, ni: number, nk: number): boolean {
  const map = nav as Nav
  if (ni < 0 || nk < 0 || ni >= W || nk >= D || !map.space[level][ni][nk]) return false
  return (walls[level][i][k] & STEP_BIT[`${ni - i},${nk - k}`]) === 0
}

/**
 * A clear line between two points: no solid wall, shutter, floor or ceiling in the way. For sight, glass and
 * railings do not count. With reach set, glass counts as well: an arm goes over a railing but not through a window.
 */
export function clearLine(a: Point, b: Point, reach = false): boolean {
  const map = nav
  if (!map) return false
  const walls = reach ? map.shut : map.opaque
  const dx = b.x - a.x
  const dy = b.y - a.y
  const dz = b.z - a.z
  const length = Math.sqrt(dx * dx + dy * dy + dz * dz)
  const count = Math.max(1, Math.ceil(length / 0.25))
  let level = Math.floor(a.y / STOREY)
  let i = cellI(a.x)
  let k = cellK(a.z)
  if (level < 0 || level >= levels) return false
  for (let n = 1; n <= count; n++) {
    const t = n / count
    const ni = cellI(a.x + dx * t)
    const nk = cellK(a.z + dz * t)
    const nl = Math.floor((a.y + dy * t) / STOREY)
    if (nl < 0 || nl >= levels) return false
    if (ni !== i || nk !== k) {
      if (ni !== i && nk !== k) {
        // Cut across a corner: it must be open round one side or the other.
        const viaI = seeAcross(walls, level, i, k, ni, k) && seeAcross(walls, level, ni, k, ni, nk)
        const viaK = seeAcross(walls, level, i, k, i, nk) && seeAcross(walls, level, i, nk, ni, nk)
        if (!viaI && !viaK) return false
      } else if (!seeAcross(walls, level, i, k, ni, nk)) return false
      i = ni
      k = nk
    }
    if (nl !== level) {
      // Up or down a storey: only through the open concourse, never through a floor.
      const upper = Math.max(nl, level)
      if (!map.space[nl][i][k] || map.floor[upper][i][k]) return false
      level = nl
    }
  }
  return true
}

function eyesOn(m: Monster, p: Point): boolean {
  return clearLine({ x: m.x, y: m.y + EYE, z: m.z }, { x: p.x, y: p.y + 0.9, z: p.z })
}

/** Can it get a hand on them: nothing but a railing or open air between the two. */
function inReach(m: Monster, p: Point): boolean {
  return clearLine({ x: m.x, y: m.y + 1.4, z: m.z }, { x: p.x, y: p.y + 0.9, z: p.z }, true)
}

// ---------------------------------------------------------------- setting up

export function clearMonsters() {
  for (const m of monsters) engine.removeEntity(m.entity)
  monsters.length = 0
  fields.clear()
}

/** Replaces the monsters with one per home area in this mall. ox and oz are where the mall sits in the scene. */
export function spawnMonsters(mall: Layout, ox: number, oz: number) {
  clearMonsters()
  nav = mall.nav
  W = mall.cells.length
  D = mall.cells[0].length
  levels = mall.nav.floor.length
  originX = ox
  originZ = oz
  time = 0
  buildRoutes(mall.nav)
  mall.patrols.forEach((patrol, index) => {
    const entity = engine.addEntity()
    Transform.create(entity, {
      position: Vector3.create(ox + patrol.path[0], patrol.level * STOREY, oz + patrol.path[1]),
      scale: Vector3.create(MONSTER_SCALE, MONSTER_SCALE, MONSTER_SCALE)
    })
    // No collision: a monster kills by getting close, it never blocks the way.
    GltfContainer.create(entity, { src: SRC, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
    const walk = MONSTER_PATROL_SPEED / (WALK_CLIP * MONSTER_SCALE)
    Animator.create(entity, {
      states: [
        { clip: 'Walking', playing: true, loop: true, speed: walk },
        { clip: 'Running', playing: false, loop: true, speed: 1 },
        { clip: 'Zombie_Scream', playing: false, loop: false, speed: 1 }
      ]
    })
    VisibilityComponent.create(entity, { visible: true })
    monsters.push({
      entity,
      index,
      patrol,
      x: patrol.path[0],
      y: patrol.level * STOREY,
      z: patrol.path[1],
      level: patrol.level,
      node: Math.max(0, cellNode(patrol.level, patrol.path[0], patrol.path[1])),
      yaw: 0,
      placed: false,
      shown: true,
      mode: 'patrol',
      noticeFor: 0,
      mine: false,
      confirmed: false,
      claim: 0,
      claimWait: 0,
      beat: 0,
      seeing: false,
      looked: 0,
      rest: 0,
      fallback: -1,
      fallbackWait: 0,
      leaned: 0,
      leanRest: 0,
      anim: 'Walking',
      animSpeed: walk
    })
  })
}

/**
 * Moves the mall's age on. age is the server's figure (whole seconds, refreshed every few seconds) or
 * undefined when running single player. Small differences are eased out, big ones are jumped.
 */
export function tickMonsterClock(dt: number, age?: number) {
  if (age === undefined) {
    time += dt
    return
  }
  if (age !== serverAge) {
    serverAge = age
    sinceServer = 0
  } else {
    sinceServer += dt
  }
  const target = serverAge + sinceServer
  const error = target - time
  time = Math.abs(error) > 2 ? target : time + dt + error * Math.min(1, dt * 2)
}

/** Where a monster is on its wander at this age, and which way it is heading (degrees). */
export function patrolPoint(patrol: Patrol, age: number): { x: number; z: number; yaw: number } {
  const path = patrol.path
  const segments = path.length / 2 - 1
  // There and back again once the route runs out.
  let u = ((Math.max(0, age) * MONSTER_PATROL_SPEED) / CELL) % (segments * 2)
  let forward = true
  if (u > segments) {
    u = segments * 2 - u
    forward = false
  }
  const s = Math.min(segments - 1, Math.floor(u))
  const f = u - s
  const x0 = path[s * 2]
  const z0 = path[s * 2 + 1]
  const dx = path[s * 2 + 2] - x0
  const dz = path[s * 2 + 3] - z0
  const way = forward ? 1 : -1
  return { x: x0 + dx * f, z: z0 + dz * f, yaw: (Math.atan2(dx * way, dz * way) * 180) / Math.PI }
}

// ---------------------------------------------------------------- moving

function face(m: Monster, yaw: number, rate: number, dt: number) {
  const diff = ((yaw - m.yaw + 540) % 360) - 180
  const step = rate * dt
  m.yaw += Math.abs(diff) <= step ? diff : Math.sign(diff) * step
}

/** Moves straight toward a point. Returns the distance that was left before the move. */
function stride(m: Monster, tx: number, ty: number, tz: number, speed: number, dt: number, turn: number): number {
  const dx = tx - m.x
  const dy = ty - m.y
  const dz = tz - m.z
  const gap = Math.sqrt(dx * dx + dy * dy + dz * dz)
  if (gap > 0.02) {
    const step = Math.min(gap, speed * dt)
    m.x += (dx / gap) * step
    m.y += (dy / gap) * step
    m.z += (dz / gap) * step
    if (dx * dx + dz * dz > 0.0004) face(m, (Math.atan2(dx, dz) * 180) / Math.PI, turn, dt)
  }
  return gap
}

const MOVING = 0
const ARRIVED = 1
const BLOCKED = 2

/**
 * Takes a monster one frame toward a spot, round the walls and over the escalators.
 * BLOCKED means there is no way there on foot.
 */
function travel(m: Monster, goal: Spot, speed: number, dt: number, turn: number): number {
  // On a floor, which module it is in follows from where it stands. On an escalator it goes point to point.
  if (m.node < cells) {
    const here = cellNode(m.level, m.x, m.z)
    if (here >= 0) m.node = here
    // Its feet follow the floor of the module it is in, up the tiers of a cinema or down into a pool.
    const drop = py[m.node] - m.y
    const most = 4 * dt
    m.y += Math.abs(drop) <= most ? drop : Math.sign(drop) * most
  }
  const onRamp = m.node >= cells
  const sameRamp = onRamp && goal.node >= cells && Math.floor((m.node - cells) / 4) === Math.floor((goal.node - cells) / 4)
  // In the same module, or the next one with nothing between, or on the same escalator: straight at it.
  if (m.node === goal.node || sameRamp || (!onRamp && goal.node < cells && adj[m.node].indexOf(goal.node) >= 0)) {
    const pace = onRamp || goal.node >= cells ? Math.min(speed, RAMP_SPEED) : speed
    const gap = stride(m, goal.x, goal.y, goal.z, pace, dt, turn)
    return gap < 0.3 ? ARRIVED : MOVING
  }
  const f = field(goal.node)
  let hop = -1
  let best = FAR
  const next = adj[m.node]
  for (let e = 0; e < next.length; e++) {
    const d = cost[m.node][e] + f[next[e]]
    if (d < best) {
      best = d
      hop = next[e]
    }
  }
  if (hop < 0) return BLOCKED
  const ramp = onRamp || hop >= cells
  const pace = ramp ? Math.min(speed, RAMP_SPEED) : speed
  const gap = stride(m, px[hop], py[hop], pz[hop], pace, dt, turn)
  // Stepping on, along or off an escalator happens point by point.
  if (ramp && gap <= pace * dt + 0.05) {
    m.node = hop
    if (hop < cells) m.level = levelOf(hop)
  }
  return MOVING
}

/** The floor module nearest a point, out of those it can walk to within a given distance. */
function nearestReachable(m: Monster, p: Point, within: number): number {
  const f = field(m.node)
  let best = -1
  let bestGap = FAR
  for (let n = 0; n < cells; n++) {
    if (f[n] > within) continue
    const dx = px[n] - p.x
    const dy = (py[n] - p.y) * 2
    const dz = pz[n] - p.z
    const gap = dx * dx + dy * dy + dz * dz
    if (gap < bestGap) {
      bestGap = gap
      best = n
    }
  }
  return best
}

/** Goes to a floor module and, once in it, leans toward someone as far as the module allows. */
function closeIn(m: Monster, node: number, target: Point, dt: number) {
  if (node < 0) return
  if (m.node !== node) {
    travel(m, { node, x: px[node], y: py[node], z: pz[node] }, MONSTER_CHASE_SPEED, dt, 540)
    return
  }
  const i = cellI(m.x)
  const k = cellK(m.z)
  const tx = Math.max(i * CELL + 0.3, Math.min(i * CELL + CELL - 0.3, target.x))
  const tz = Math.max(k * CELL + 0.3, Math.min(k * CELL + CELL - 0.3, target.z))
  stride(m, tx, m.y, tz, MONSTER_CHASE_SPEED, dt, 540)
  face(m, (Math.atan2(target.x - m.x, target.z - m.z) * 180) / Math.PI, 540, dt)
}

/**
 * Runs at someone. A player who is close by but a long walk away (the far side of a railing, out on an
 * escalator) is reached for across the gap first, and only then chased the long way round. Somebody it
 * cannot walk to at all, behind glass say, it gets as near to as it can and waits.
 */
function hunt(m: Monster, target: Point, spot: Spot | undefined, dt: number) {
  const flat = Math.sqrt((target.x - m.x) * (target.x - m.x) + (target.z - m.z) * (target.z - m.z))
  const close = m.node < cells && flat < 5 && Math.abs(target.y - m.y) < 2.6
  const longWay = !spot || field(spot.node)[m.node] > 9
  if (m.leanRest > 0) m.leanRest -= dt
  m.fallbackWait -= dt
  if (close && longWay && m.leanRest <= 0) {
    if (m.fallbackWait <= 0 || m.fallback < 0) {
      m.fallbackWait = 0.4
      m.fallback = nearestReachable(m, target, 3)
    }
    closeIn(m, m.fallback, target, dt)
    // Not within reach after all: stop pawing at them and go round.
    m.leaned += dt
    if (m.leaned > 2.5) {
      m.leaned = 0
      m.leanRest = 5
    }
    return
  }
  if (!close) m.leaned = 0
  if (spot && travel(m, spot, MONSTER_CHASE_SPEED, dt, 540) !== BLOCKED) return
  if (m.node >= cells) return
  if (m.fallbackWait <= 0 || m.fallback < 0) {
    m.fallbackWait = 0.5
    m.fallback = nearestReachable(m, target, FAR / 2)
  }
  closeIn(m, m.fallback, target, dt)
}

function setAnim(m: Monster, clip: string, speed: number) {
  if (m.anim === clip && Math.abs(m.animSpeed - speed) < 0.01) return
  const restart = m.anim !== clip
  m.anim = clip
  m.animSpeed = speed
  const animator = Animator.getMutable(m.entity)
  for (const state of animator.states) {
    state.playing = state.clip === clip
    if (state.clip === clip) {
      state.speed = speed
      state.shouldReset = restart
    }
  }
}

function release(m: Monster, frame: MonsterFrame) {
  if (!m.mine) return
  m.mine = false
  m.confirmed = false
  m.seeing = false
  m.lastSeen = undefined
  m.looked = 0
  frame.send('release', m.index, 0)
}

/** Other players in the scene, by address, in mall coordinates. */
function otherPlayers(): Map<string, Point> {
  const found = new Map<string, Point>()
  for (const [entity, identity] of engine.getEntitiesWith(PlayerIdentityData, Transform)) {
    const p = Transform.get(entity).position
    found.set(identity.address.toLowerCase(), { x: p.x - originX, y: p.y, z: p.z - originZ })
  }
  return found
}

// ---------------------------------------------------------------- every frame

/** Runs every monster for one frame. Returns true when one has reached the local player. */
export function updateMonsters(dt: number, frame: MonsterFrame): boolean {
  if (blackout > 0) blackout = Math.max(0, blackout - dt)
  if (!nav) return false
  const me = frame.me
  const myId = frame.myId.toLowerCase()
  const online = frame.chases !== undefined
  const mySpot = me && frame.huntable ? spotOf(me) : undefined
  let others: Map<string, Point> | undefined
  let caught = false

  for (const m of monsters) {
    const ghost = patrolPoint(m.patrol, time)
    const home = m.patrol.level * STOREY
    if (!m.placed) {
      m.placed = true
      m.x = ghost.x
      m.z = ghost.z
      m.yaw = ghost.yaw
    }
    if (m.rest > 0) m.rest -= dt
    if (m.claimWait > 0) m.claimWait -= dt

    // ---- what the server says about this monster
    let entry: Chase | undefined
    if (frame.chases) for (const c of frame.chases) if (c.monster === m.index) entry = c
    const holder = entry ? entry.player.toLowerCase() : ''
    if (online) {
      if (m.mine) {
        if (holder === myId && myId !== '') m.confirmed = true
        else if (holder !== '' || m.confirmed) {
          // A nearer player has taken it, or the server has called the chase off.
          m.mine = false
          m.confirmed = false
          m.seeing = false
        } else {
          m.claim += dt
          if (m.claim > 3) m.mine = false
        }
      } else if (holder === myId && myId !== '') {
        // The server has handed it to this player.
        m.mine = true
        m.confirmed = true
        m.seeing = false
        m.beat = 0
      }
    }

    // ---- can it see the local player, and how far away on foot are they
    let iSee = false
    let myWalk = FAR
    if (me && frame.huntable) {
      const dx = me.x - m.x
      const dy = me.y - m.y
      const dz = me.z - m.z
      const range = m.mine && m.seeing ? SIGHT + CELL * 1.5 : SIGHT
      if (dx * dx + dy * dy + dz * dz <= range * range && eyesOn(m, me)) {
        iSee = true
        const walk = mySpot ? field(mySpot.node)[m.node] : FAR
        // Somebody who cannot be walked to still counts, a long way behind anyone who can.
        myWalk = walk < FAR ? walk : 500 + Math.sqrt(dx * dx + dz * dz) / CELL
      }
    }

    // ---- putting in a claim: it is free, it has lost whoever it was after, or this player is clearly nearer
    if (!m.mine && iSee && m.rest <= 0 && m.claimWait <= 0) {
      const free = holder === ''
      if (free || (entry && (entry.search || myWalk * 10 + 15 < entry.dist))) {
        m.claimWait = 0.5
        frame.send('aggro', m.index, Math.round(myWalk * 10))
        if (free) {
          m.mine = true
          m.confirmed = !online
          m.claim = 0
          m.beat = 0
          m.seeing = false
        }
      }
    }

    // ---- this player is the one it is after: their game decides what it knows
    if (m.mine && me) {
      if (!frame.huntable) release(m, frame)
      else if (iSee) {
        m.lastSeen = mySpot ?? { node: -1, x: me.x, y: me.y, z: me.z }
        m.looked = 0
        m.beat += dt
        if (!m.seeing || m.beat >= 1) {
          m.beat = 0
          frame.send('aggro', m.index, Math.round(myWalk * 10))
        }
        m.seeing = true
      } else if (!m.lastSeen || m.lastSeen.node < 0) {
        // Out of sight with nowhere to look for them.
        release(m, frame)
      } else {
        // Out of sight: it makes for the last place it saw them.
        m.beat += dt
        if (m.seeing || m.beat >= 1) {
          m.beat = 0
          frame.send('search', m.index, 0, { x: m.lastSeen.x, y: m.lastSeen.y, z: m.lastSeen.z })
        }
        m.seeing = false
      }
    } else if (m.mine) release(m, frame)

    // ---- what it does this frame
    let chasing: Point | undefined
    let chasingSpot: Spot | undefined
    let searching: Spot | undefined
    if (m.mine && me) {
      if (m.seeing) {
        chasing = me
        chasingSpot = mySpot
      } else searching = m.lastSeen
    } else if (entry && holder !== myId) {
      if (entry.search) {
        const spot = spotOf({ x: entry.x, y: entry.y + 0.1, z: entry.z })
        searching = spot
      } else {
        if (!others) others = otherPlayers()
        chasing = others.get(holder)
        chasingSpot = chasing ? spotOf(chasing) : undefined
      }
    }

    if (chasing) {
      if (m.mode === 'patrol' || m.mode === 'return') {
        m.mode = MONSTER_NOTICE_PAUSE > 0 ? 'notice' : 'chase'
        m.noticeFor = MONSTER_NOTICE_PAUSE
      } else if (m.mode === 'search') m.mode = 'chase'
      if (m.mode === 'notice') {
        // Stops, turns on the player and screams.
        m.noticeFor -= dt
        face(m, (Math.atan2(chasing.x - m.x, chasing.z - m.z) * 180) / Math.PI, 360, dt)
        setAnim(m, 'Zombie_Scream', Math.min(2.5, SCREAM_SECONDS / MONSTER_NOTICE_PAUSE))
        if (m.noticeFor <= 0) m.mode = 'chase'
      } else {
        hunt(m, chasing, chasingSpot, dt)
        setAnim(m, 'Running', MONSTER_CHASE_SPEED / (RUN_CLIP * MONSTER_SCALE))
      }
    } else if (searching) {
      m.mode = 'search'
      const there = travel(m, searching, MONSTER_CHASE_SPEED, dt, 540)
      if (there === MOVING) setAnim(m, 'Running', MONSTER_CHASE_SPEED / (RUN_CLIP * MONSTER_SCALE))
      else {
        // Nobody here. A moment to look round, then home.
        setAnim(m, 'Walking', 0.01)
        m.looked += dt
        if (m.mine && m.looked > 0.8) release(m, frame)
      }
    } else {
      if (m.mode === 'chase' || m.mode === 'notice' || m.mode === 'search') m.mode = 'return'
      if (m.mode === 'return') {
        // Walks back to where its wander has got to, then carries on with it.
        const node = cellNode(m.patrol.level, ghost.x, ghost.z)
        const there = node < 0 ? BLOCKED : travel(m, { node, x: ghost.x, y: home, z: ghost.z }, RETURN_SPEED, dt, 240)
        setAnim(m, 'Walking', RETURN_SPEED / (WALK_CLIP * MONSTER_SCALE))
        if (there !== MOVING) m.mode = 'patrol'
      }
      if (m.mode === 'patrol') {
        m.x = ghost.x
        m.y = home
        m.z = ghost.z
        m.level = m.patrol.level
        m.node = Math.max(0, cellNode(m.level, m.x, m.z))
        face(m, ghost.yaw, 240, dt)
        setAnim(m, 'Walking', MONSTER_PATROL_SPEED / (WALK_CLIP * MONSTER_SCALE))
      }
    }

    const t = Transform.getMutable(m.entity)
    t.position = Vector3.create(originX + m.x, m.y, originZ + m.z)
    t.rotation = Quaternion.fromEulerDegrees(0, m.yaw, 0)

    if (!me) continue
    const dx = me.x - m.x
    const dz = me.z - m.z
    const dy = me.y - m.y
    const flat = dx * dx + dz * dz

    // Out in the fog: not worth drawing.
    const show = flat + dy * dy < MONSTER_HIDE_DISTANCE * MONSTER_HIDE_DISTANCE
    if (show !== m.shown) {
      m.shown = show
      VisibilityComponent.getMutable(m.entity).visible = show
    }

    // Within reach with nothing solid between: over a railing counts, through a wall or a window does not.
    if (flat < MONSTER_KILL_RADIUS * MONSTER_KILL_RADIUS && dy > -1.5 && dy < 3 && inReach(m, me)) caught = true
  }
  return caught
}

/** The local player has died or been sent home: every monster after them lets go. */
export function dropChases(frame: MonsterFrame) {
  for (const m of monsters) {
    release(m, frame)
    m.rest = 3
  }
}

export function startBlackout() {
  blackout = DEATH_FADE_SECONDS
}

/** 0 to 1: how black the screen is after a kill. It holds, then clears over the last half second. */
export function blackoutAlpha(): number {
  return Math.min(1, blackout / 0.5)
}

/** For tests and logging: where each monster is and what it is doing. */
export function monsterInfo(): { level: number; x: number; y: number; z: number; yaw: number; mode: string; mine: boolean; seeing: boolean; node: number }[] {
  return monsters.map((m) => ({ level: m.level, x: m.x, y: m.y, z: m.z, yaw: m.yaw, mode: m.mode, mine: m.mine, seeing: m.seeing, node: m.node }))
}

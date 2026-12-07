// Client side of the generated mall: builds the layout for the server's seed and follows its hourly cycle.
import {
  Animator,
  AvatarLocomotionSettings,
  AvatarModifierArea,
  AvatarModifierType,
  ColorGradient,
  EnvironmentFog,
  Skybox,
  Sun,
  CameraModeArea,
  CameraType,
  ColliderLayer,
  EasingFunction,
  Entity,
  GltfContainer,
  InputAction,
  LightSource,
  Physics,
  TextAlignMode,
  TextShape,
  Transform,
  Tween,
  engine,
  executeTask,
  pointerEventsSystem
} from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { movePlayerTo } from '~system/RestrictedActions'
import { getSceneInformation } from '~system/Runtime'
import {
  BASE_CEILING,
  CYCLE_SECONDS,
  DOOR_MS,
  ESCALATOR_MAX_PUSH,
  ESCALATOR_PLAYER_SPEED,
  ESCALATOR_PUSH,
  ESCALATOR_PUSH_DOWN,
  ESCALATOR_STEP,
  ESCALATOR_SPEED,
  BLACK_FOG,
  BRIGHT_LEVEL,
  BRIGHT_TINT,
  FOG_AMBIENT,
  FOG_DENSITY,
  FOG_STRENGTH,
  FOG_TILES,
  MOODS,
  TORCH_INTENSITY,
  FORCE_FIRST_PERSON,
  LOCK_SECONDS,
  LOCK_TO_REGEN,
  MAX_CELLS,
  MAX_LIGHTS,
  MONSTERS,
  SERVER_WAIT_SECONDS,
  PROP_SCALE,
  USE_LIGHTS
} from './config'
import { getPlayer } from '@dcl/sdk/players'
import { MallItems, MallState, MonsterChases, PHASE_LOCKED, room } from './net'
import { applyTaken, clearItems, dropAtBeacon, dropOff, gameSystem, passOut, sellAtComputer, spawnItems } from './game'
import { CELL, HOME_CELLS, HOME_DOOR, HOME_ROOM, Layout, Mood, Placement, STOREY, atHome, baseRoom, baseRow, generateLayout } from './layout'
import { PIECES, PieceName } from './pieces'
import { PLACES } from './places'
import { fitOf, propScale } from './fit'
import { WALLS } from './walls'
import { dev } from './dev'
import { MonsterFrame, clearMonsters, dropChases, spawnMonsters, startBlackout, tickMonsterClock, updateMonsters } from './monsters'

const SOLID = ColliderLayer.CL_PHYSICS | ColliderLayer.CL_POINTER

// Where the mall sits in the scene and how many 4 m cells it covers. Set from the parcels at start.
let originX = 0
let originZ = 0
let cellsX = 4
let cellsZ = 4

const generated: Entity[] = []
// The base room is built once, when the scene starts. Only the mall beyond its door is ever rebuilt.
const baseEntities: Entity[] = []
let liftOpen: Entity | undefined
/** How many of the server's taken items this client has already removed, or -1 after a rebuild. */
let takenApplied = -1
let homeLamp: Entity | undefined
// The player's own apartment door: two leaves, shut until the player opens them.
const homeDoor: { entity: Entity; shut: number; open: number }[] = []
let homeDoorOpen = false
/** The apartment door shuts itself once the player is this far from it, in metres. */
const HOME_DOOR_SHUTS_AT = 4
let liftShut: Entity | undefined
/** Where the lift wall that is not showing waits. */
const LIFT_HIDDEN = -60
let baseK = 1
let wallColour = 0
let homeRetry = 0
// Escalators in the current mall, in mall coordinates, for carrying the player up.
const escalators: { x: number; y: number; z: number; yaw: number; up: boolean }[] = []
let torch: Entity | undefined
let rideEntity: Entity | undefined
let riding = false
let rideUp = true
let rideForce = ESCALATOR_PUSH
// The force that carries a standing rider at the speed of the steps is not the same going up as going down (one works
// against the slope, the other with it), so each direction remembers its own.
let learnedUp = ESCALATOR_PUSH
let learnedDown = ESCALATOR_PUSH_DOWN
// The correction: how big the next change to the force is, which way the last one went, and how many in a row went that way.
let rideStep = ESCALATOR_STEP
let rideSign = 0
let rideRun = 0
// Last measured speed along the escalator, for the dev menu.
let rideSpeed = 0
let rideWindow = 0
let rideFrom: { x: number; y: number; z: number } | undefined
// A full-size mall is a couple of thousand models, so it is built over several frames.
let pending: Placement[] = []
const SPAWN_PER_FRAME = 120
let current: Layout | undefined
let signEntity: Entity | undefined
let timerEntity: Entity | undefined

type DoorState = 'closed' | 'opening' | 'open' | 'closing'
let doorState: DoorState = 'closed'
let doorTimer = 0
let sendHomeCooldown = 0

// What the server last told us, and how this client is running.
let online = false
let offline = false
let waitedForServer = 0
let builtSeed: number | undefined
/** The library place the standing mall was built as, or '' for the whole mall. */
let builtOnly = ''
let countdown = 0
let lastServerSeconds = -1
let lastSignText = ''
let offlineLockedFor = -1
// Offline only: a seed the dev menu asked for, used once in place of a random one.
let offlineWantedSeed = 0

const yaw = (deg: number) => Quaternion.fromEulerDegrees(0, deg, 0)
const propSize = (piece: PieceName) => {
  const s = propScale(piece)
  return Vector3.create(s, s, s)
}
/** Fittings whose enlargement is built into the model are drawn smaller to match the props. See fit.ts. */
const fitScale = (piece: PieceName) => {
  const f = fitOf(piece)
  return f ? Vector3.create(f.scale[0], f.scale[1], f.scale[2]) : Vector3.One()
}
const at = (x: number, y: number, z: number) => Vector3.create(originX + x, y, originZ + z)

/** Every wall-coloured piece standing: its plain file and the file in the mall's own colour. */
const walls = new Map<Entity, { plain: string; own: string }>()

/** The model of a wall piece in the finish the dev panel is trying: <piece>_tNN.gltf beside the plain one (walls.ts). */
const finished = (plain: string) => plain.replace(/\.(glb|gltf)$/, `_t${dev.wall < 10 ? '0' : ''}${dev.wall}.gltf`)

function spawn(p: Placement, colour = wallColour): Entity {
  const piece = PIECES[p.piece]
  const entity = engine.addEntity()
  Transform.create(entity, { position: at(p.x, p.y, p.z), rotation: yaw(p.yaw), scale: piece.grow ? propSize(p.piece) : fitScale(p.piece) })
  // Wall colour: tinted models have one file per colour, and one per finish while the dev panel is trying finishes.
  const own = piece.tinted && colour > 0 ? piece.src.replace(/\.(glb|gltf)$/, `_w${colour}.$1`) : piece.src
  GltfContainer.create(entity, {
    src: piece.tinted && dev.wall > 0 ? finished(piece.src) : own,
    visibleMeshesCollisionMask: piece.collider === 'mesh' ? SOLID : 0,
    invisibleMeshesCollisionMask: piece.collider === 'own' ? SOLID : 0
  })
  if (piece.tinted) walls.set(entity, { plain: piece.src, own })
  if (p.piece === 'Escalator' || p.piece === 'Escalator_Down') {
    Animator.create(entity, { states: [{ clip: 'Run', playing: true, loop: true }] })
    escalators.push({ x: p.x, y: p.y, z: p.z, yaw: p.yaw, up: p.piece === 'Escalator' })
  }
  return entity
}

function pointLight(x: number, y: number, z: number, intensity: number, range: number): Entity {
  const entity = engine.addEntity()
  Transform.create(entity, { position: at(x, y, z) })
  LightSource.create(entity, {
    type: LightSource.Type.Point({}),
    color: Color3.create(0.96, 0.98, 1),
    intensity,
    range
  })
  return entity
}

/** Throws the current mall away and builds a new one behind the door. The base room is left exactly as it is. */
export function regenerate(seed?: number, only?: string) {
  // The mall is changing. Anyone still out in it passes out and loses what they are carrying.
  const before = playerLocal()
  if (current !== undefined && before && !inBaseRoom(before)) passOut()
  clearItems()
  for (const entity of generated) {
    walls.delete(entity)
    engine.removeEntity(entity)
  }
  generated.length = 0
  escalators.length = 0

  const layout = generateLayout(seed ?? Math.floor(Math.random() * 2147483647), cellsX, cellsZ, only)
  current = layout
  builtSeed = layout.seed
  builtOnly = only ?? ''
  dev.library = builtOnly
  wallColour = layout.wall
  const doorZ = baseK * CELL + 2
  let tris = 0
  for (const p of layout.placements) tris += PIECES[p.piece].tris
  // Nearest the door first, so what the player sees when it opens is already there.
  const doorX = HOME_CELLS * CELL
  const fromDoor = (p: { x: number; z: number }) => (p.x - doorX) * (p.x - doorX) + (p.z - doorZ) * (p.z - doorZ)
  pending = layout.placements.slice().sort((a, b) => fromDoor(a) - fromDoor(b))
  spawnPending(SPAWN_PER_FRAME * 2)

  applyMood(layout.mood)

  if (MONSTERS) spawnMonsters(layout, originX, originZ)
  else clearMonsters()

  // The things to collect. Picking one up tells the server, which takes it away for everyone.
  const itemCount = spawnItems(layout, originX, originZ, (id) => {
    if (online) room.send('takeItem', { seed: layout.seed, id })
  })
  takenApplied = -1
  console.log(`[mall] ${itemCount} items to collect`)

  if (USE_LIGHTS && layout.mood !== 'dark') {
    // Nearest skylights to the door first: the renderer only draws a few lights at once.
    const spots = layout.lights
      .slice()
      .sort((a, b) => fromDoor(a) - fromDoor(b))
      .slice(0, Math.max(0, MAX_LIGHTS - 1))
    for (const s of spots) generated.push(pointLight(s.x, s.y, s.z, 12000, 16))
  }

  if (signEntity !== undefined) TextShape.getMutable(signEntity).text = `UNIT ${layout.unit}`
  lastSignText = ''
  // Anyone who is not in the base room when a new mall is built is brought back to it.
  homeRetry = 4
  console.log(
    `[mall] unit ${layout.unit} (${layout.floors} floors, wall colour ${layout.wall}), seed ${layout.seed}: ${layout.placements.length} models, ${tris} triangles, ${layout.patrols.length} monsters`
  )
  // What this mall has in it, so a place can be found again from its seed.
  const places: string[] = []
  for (const room of layout.rooms) if (places.indexOf(room.place) < 0) places.push(room.place)
  console.log(`[mall] ${layout.rooms.length} units fitted out as ${places.length} kinds of place: ${places.sort().join(', ')}`)
}

const flat = (r: number, g: number, b: number): ColorGradient => ({ keys: [{ time: 0, color: Color4.create(r, g, b, 1) }] })

/** Sets the sky, sun and fog for this mall. The sky colours are also the ambient light indoors. */
function applyMood(mood: Mood) {
  if (!MOODS) return
  if (mood === 'bright') {
    // Flat, shadowless, over-saturated fluorescent light: the sky colours are the ambient light indoors.
    const [r, g, b] = BRIGHT_TINT
    const k = BRIGHT_LEVEL
    Skybox.createOrReplace(engine.RootEntity, {
      skyColors: {
        zenith: flat(r * k, g * k, b * k),
        horizon: flat(r * k, g * k, b * k),
        nadir: flat(r * k * 0.8, g * k * 0.8, b * k * 0.8)
      },
      clouds: { opacity: 0 },
      stars: { brightness: 0 }
    })
    Sun.createOrReplace(engine.RootEntity, { intensity: 0, visible: false })
    EnvironmentFog.createOrReplace(engine.RootEntity, { color: flat(r * 0.8, g * 0.8, b * 0.8), density: 0.006 })
  } else if (mood === 'fog') {
    const dim = flat(FOG_AMBIENT, FOG_AMBIENT, FOG_AMBIENT * 1.05)
    Skybox.createOrReplace(engine.RootEntity, {
      skyColors: { zenith: dim, horizon: dim, nadir: dim },
      clouds: { opacity: 0 },
      stars: { brightness: 0 }
    })
    Sun.createOrReplace(engine.RootEntity, { intensity: 0.1, visible: false })
    EnvironmentFog.createOrReplace(engine.RootEntity, { color: flat(0.3, 0.31, 0.33), density: FOG_DENSITY })
  } else {
    const black = flat(0, 0, 0)
    Skybox.createOrReplace(engine.RootEntity, {
      skyColors: { zenith: black, horizon: black, nadir: black },
      clouds: { opacity: 0 },
      stars: { brightness: 0 }
    })
    Sun.createOrReplace(engine.RootEntity, { intensity: 0, visible: false })
    EnvironmentFog.createOrReplace(engine.RootEntity, { color: black, density: 0.02 })
  }

  // The torch: a spot light fixed to the camera, only lit in the pitch black malls.
  if (torch === undefined) {
    torch = engine.addEntity()
    Transform.create(torch, { parent: engine.CameraEntity, position: Vector3.create(0.25, -0.15, 0.2) })
    LightSource.create(torch, {
      type: LightSource.Type.Spot({ innerAngle: 22, outerAngle: 50 }),
      color: Color3.create(1, 0.95, 0.85),
      intensity: TORCH_INTENSITY,
      range: 30,
      active: false
    })
  }
  LightSource.getMutable(torch).active = mood === 'dark'
}

function spawnPending(count: number) {
  for (const p of pending.splice(0, count)) generated.push(spawn(p))
}

function setDoor(open: boolean) {
  // The door stays shut until the mall behind it has finished building.
  if (open && pending.length > 0) return
  if (open && (doorState === 'open' || doorState === 'opening')) return
  if (!open && (doorState === 'closed' || doorState === 'closing')) return
  // The lift doors: the open wall and the shut wall swap places.
  const zc = baseK * CELL + 2
  if (liftOpen !== undefined) Transform.getMutable(liftOpen).position = at(HOME_CELLS * CELL, open ? 0 : LIFT_HIDDEN, zc)
  if (liftShut !== undefined) Transform.getMutable(liftShut).position = at(HOME_CELLS * CELL, open ? LIFT_HIDDEN : 0, zc)
  doorState = open ? 'opening' : 'closing'
  doorTimer = 0
}

function playerLocal(): { x: number; y: number; z: number } | undefined {
  const t = Transform.getOrNull(engine.PlayerEntity)
  if (!t) return undefined
  return { x: t.position.x - originX, y: t.position.y, z: t.position.z - originZ }
}

/** Anywhere at home: in the corridor or the apartment. */
function inBaseRoom(p: { x: number; y: number; z: number }): boolean {
  return p.y < BASE_CEILING && atHome(p.x, p.z, cellsZ)
}

/** The middle of the apartment, in mall coordinates. */
function apartmentCentre(): { x: number; z: number } {
  return { x: (HOME_ROOM.i0 + HOME_ROOM.w / 2) * CELL, z: (baseK + 1 + HOME_ROOM.d / 2) * CELL }
}

/**
 * Home has one lamp, because only a few lights are drawn at once. It hangs in the apartment while the player is
 * there and follows them along the corridor when they are in it.
 */
function homeLampSystem() {
  const p = playerLocal()
  if (!p) return
  // The apartment door swings shut behind the player, so it has to be opened every time.
  const dx = p.x - (HOME_DOOR * CELL + 2)
  const dz = p.z - (baseK + 1) * CELL
  if (homeDoorOpen && dx * dx + dz * dz > HOME_DOOR_SHUTS_AT * HOME_DOOR_SHUTS_AT) setHomeDoor(false)
  if (homeLamp === undefined) return
  const inCorridor = p.z < (baseK + 1) * CELL
  const c = apartmentCentre()
  const x = inCorridor ? Math.max(2, Math.min(HOME_CELLS * CELL - 2, p.x)) : c.x
  const z = inCorridor ? baseK * CELL + 2 : c.z
  Transform.getMutable(homeLamp).position = at(x, BASE_CEILING - 0.5, z)
}

/** Opens or shuts the player's apartment door. Each player has their own: nobody else sees it move. */
function setHomeDoor(open: boolean) {
  if (open === homeDoorOpen) return
  homeDoorOpen = open
  for (const leaf of homeDoor) {
    const from = Transform.get(leaf.entity).rotation
    Tween.setRotate(leaf.entity, from, yaw(open ? leaf.open : leaf.shut), DOOR_MS, EasingFunction.EF_EASEOUTQUAD)
  }
}

function sendHome() {
  executeTask(async () => {
    await movePlayerTo({
      // In the middle of the apartment, looking at its door.
      newRelativePosition: at(apartmentCentre().x, 0, apartmentCentre().z),
      cameraTarget: at(HOME_DOOR * CELL + 2, 1.6, (baseK + 1) * CELL)
    })
  })
}

function setTimerText(text: string) {
  if (timerEntity === undefined || text === lastSignText) return
  lastSignText = text
  TextShape.getMutable(timerEntity).text = text
}

function clock(seconds: number): string {
  if (seconds > 90) return `CLOSES IN ${Math.ceil(seconds / 60)} MIN`
  return `CLOSES IN ${Math.max(0, Math.ceil(seconds))}`
}

let myAddress = ''
/** The local player's address, which is how the server names whoever a monster is chasing. */
function playerId(): string {
  if (myAddress === '') myAddress = getPlayer()?.userId ?? ''
  return myAddress
}

function serverChases() {
  for (const [, value] of engine.getEntitiesWith(MonsterChases)) return value.chases
  return []
}

/** Shared state from the Multiplayer Server, or undefined while it has not arrived. */
function serverState() {
  for (const [, state] of engine.getEntitiesWith(MallState)) return state
  return undefined
}

function mallSystem(dt: number) {
  if (pending.length > 0) spawnPending(SPAWN_PER_FRAME)
  if (doorState === 'opening' || doorState === 'closing') {
    doorTimer += dt * 1000
    if (doorTimer >= DOOR_MS) doorState = doorState === 'opening' ? 'open' : 'closed'
  }

  // ---- work out the phase, from the server or from the single player fallback
  let locked = false
  const state = offline ? undefined : serverState()
  if (state) {
    online = true
    locked = state.phase === PHASE_LOCKED
    if (state.secondsToLock !== lastServerSeconds) {
      lastServerSeconds = state.secondsToLock
      countdown = state.secondsToLock
    } else {
      countdown = Math.max(0, countdown - dt)
    }
    // Rebuild whenever the server's seed differs from the mall this client has built.
    // Rebuild too when the dev library changes: one place on its own, for everyone, or back to the mall.
    const only = state.only || ''
    if (state.seed !== builtSeed || only !== builtOnly) regenerate(state.seed, only === '' ? undefined : only)
    // Items that anyone has picked up in this mall are gone here too.
    for (const [, items] of engine.getEntitiesWith(MallItems)) {
      if (items.seed !== builtSeed || (items.only || '') !== builtOnly || items.taken.length === takenApplied) continue
      applyTaken(items.taken as number[])
      takenApplied = items.taken.length
    }
  } else if (!online && !offline) {
    waitedForServer += dt
    locked = true
    setTimerText('CONNECTING')
    if (waitedForServer > SERVER_WAIT_SECONDS) {
      offline = true
      countdown = CYCLE_SECONDS - LOCK_TO_REGEN
      regenerate()
      console.log('[mall] no Multiplayer Server state, running single player')
    }
  } else if (offline) {
    // Same cycle, driven locally.
    if (offlineLockedFor < 0) {
      countdown -= dt
      if (countdown <= 0) offlineLockedFor = 0
    } else {
      locked = true
      const before = offlineLockedFor
      offlineLockedFor += dt
      if (before < LOCK_TO_REGEN && offlineLockedFor >= LOCK_TO_REGEN) {
        dev.library = ''
        regenerate(offlineWantedSeed > 0 ? offlineWantedSeed : undefined)
        offlineWantedSeed = 0
      }
      if (offlineLockedFor >= LOCK_SECONDS) {
        offlineLockedFor = -1
        countdown = CYCLE_SECONDS - LOCK_SECONDS
        locked = false
      }
    }
  } else {
    locked = true
  }

  if (online || offline) setTimerText(locked ? 'LOCKED' : clock(countdown))

  // ---- doors follow the phase
  if (locked) setDoor(false)
  else setDoor(true)

  const p = playerLocal()

  // Monsters walk on whether or not anyone is watching. Their place comes from the mall's age.
  let caught = false
  let frame: MonsterFrame | undefined
  if (MONSTERS && (online || offline)) {
    tickMonsterClock(dt, state ? state.age : undefined)
    const now: MonsterFrame = {
      me: p,
      myId: playerId(),
      // Nobody is hunted in the base room, behind locked doors or while a new mall is still going up.
      huntable: !!p && !locked && homeRetry <= 0 && pending.length === 0 && !inBaseRoom(p) && !dev.ghost,
      chases: state ? serverChases() : undefined,
      send: (kind, monster, dist, at) => {
        if (!online) return
        if (kind === 'aggro') room.send('monsterAggro', { monster, dist })
        else if (kind === 'search' && at) room.send('monsterSearch', { monster, x: at.x, y: at.y, z: at.z })
        else room.send('monsterRelease', { monster })
      }
    }
    frame = now
    caught = updateMonsters(dt, now)
  }
  if (!p) return

  // While the doors are locked nobody may be out in the mall: back to the base room.
  sendHomeCooldown -= dt
  if (locked && (online || offline) && !inBaseRoom(p) && sendHomeCooldown <= 0) {
    sendHomeCooldown = 1
    // The mall is changing with the player still in it: they pass out and wake at home with nothing.
    passOut()
    sendHome()
    return
  }

  // Dev menu: a player who cannot be killed is caught and nothing happens. Each catch is counted once.
  if (caught && frame && frame.huntable && dev.invulnerable) {
    if (!sparedLast) dev.spared++
    sparedLast = true
    caught = false
  } else sparedLast = false

  // Caught by a monster: blackout, then wake up in the base room. The base room itself is always safe.
  if (caught && frame && frame.huntable) {
    console.log('[mall] caught by a monster')
    // Everything carried stays where the player fell, under their beacon.
    dropAtBeacon(p.x, p.y, p.z)
    dropChases(frame)
    startBlackout()
    homeRetry = 4
    sendHomeCooldown = 1
    sendHome()
    return
  }

  if (ESCALATOR_PUSH > 0) escalatorRide(p, dt)

  // Just after a rebuild (or on arrival): keep trying until the player is standing in the base room.
  if (homeRetry > 0) {
    homeRetry -= dt
    if (inBaseRoom(p)) homeRetry = 0
    else if (sendHomeCooldown <= 0) {
      sendHomeCooldown = 1
      sendHome()
    }
  }
}

/**
 * Carries a player standing on an escalator along at the speed of the steps. The push is a force, so a few
 * times a second the player's real speed along the slope is measured and the force trimmed to match.
 * Walking the wrong way is met with the hardest push, and nobody jogs or sprints on the steps.
 */
function escalatorRide(p: { x: number; y: number; z: number }, dt: number) {
  if (rideEntity === undefined) return
  let push: Vector3 | undefined
  for (const e of escalators) {
    const r = (e.yaw * Math.PI) / 180
    const dx = p.x - e.x
    const dz = p.z - e.z
    const across = dx * Math.cos(r) - dz * Math.sin(r)
    const along = -(dx * Math.sin(r) + dz * Math.cos(r))
    const height = e.y + (along - 1.6) * Math.tan(Math.PI / 6)
    if (Math.abs(across) > 0.55 || along < 1.3 || along > 10.3 || Math.abs(p.y - height) > 0.9) continue
    const way = e.up ? 1 : -1
    push = Vector3.create(-Math.sin(r) * 0.866 * way, 0.5 * way, -Math.cos(r) * 0.866 * way)
  }
  if (push && (!riding || push.y > 0 !== rideUp)) {
    riding = true
    rideUp = push.y > 0
    rideForce = rideUp ? learnedUp : learnedDown
    rideStep = ESCALATOR_STEP
    rideSign = 0
    rideRun = 0
    rideWindow = 0
    rideFrom = p
    Physics.applyForceToPlayer(rideEntity, push, rideForce)
    AvatarLocomotionSettings.createOrReplace(engine.PlayerEntity, {
      jogSpeed: ESCALATOR_PLAYER_SPEED,
      runSpeed: ESCALATOR_PLAYER_SPEED
    })
  } else if (push && rideFrom) {
    rideWindow += dt
    // The player's position does not update every frame, so speed is taken over a third of a second.
    if (rideWindow >= 0.3) {
      const along = ((p.x - rideFrom.x) * push.x + (p.y - rideFrom.y) * push.y + (p.z - rideFrom.z) * push.z) / rideWindow
      const error = ESCALATOR_SPEED - along
      rideSpeed = along
      if (Math.abs(error) < 0.07) {
        // Travelling at the speed of the steps: this is the force to start the next ride this way with.
        if (rideForce > 0.5) {
          if (rideUp) learnedUp = rideForce
          else learnedDown = rideForce
        }
      } else {
        // Too slow (or walking the wrong way): push harder. Too fast: ease off. How strongly a push moves a player is
        // not known in advance, so the change starts big and halves every time it overshoots, and grows again if the
        // same correction is needed three times running. That settles on the right force whatever it turns out to be.
        const sign = error > 0 ? 1 : -1
        if (rideSign !== 0 && sign !== rideSign) {
          rideStep = Math.max(0.5, rideStep / 2)
          rideRun = 0
        } else if (++rideRun >= 3) {
          rideStep = Math.min(ESCALATOR_STEP * 2, rideStep * 1.5)
          rideRun = 0
        }
        rideSign = sign
        const next = Math.max(0, Math.min(ESCALATOR_MAX_PUSH, rideForce + sign * rideStep))
        if (next !== rideForce) {
          rideForce = next
          Physics.applyForceToPlayer(rideEntity, push, rideForce)
        }
      }
      rideWindow = 0
      rideFrom = p
    }
  } else if (riding && !push) {
    riding = false
    rideFrom = undefined
    Physics.removeForceFromPlayer(rideEntity)
    AvatarLocomotionSettings.deleteFrom(engine.PlayerEntity)
  }
}

let sparedLast = false

/** Dev menu: lock the doors and build a new mall now, without the countdown. */
/** Dev menu: a new mall straight away. With a seed, that exact mall; without, a random one. */
export function devReroll(seed = 0) {
  const wanted = seed > 0 && seed <= 2147483647 ? Math.floor(seed) : 0
  if (online) room.send('devRegenerate', { now: true, seed: wanted })
  else if (offline && offlineLockedFor < 0) {
    offlineWantedSeed = wanted
    offlineLockedFor = LOCK_TO_REGEN - 0.001
  }
}

/**
 * Dev menu: try the next or the previous wall finish (0 is the mall's own wall colour). Only this player sees it, and
 * nothing is rebuilt: each wall piece loads its model in that finish where it stands.
 */
export function devWall(step: number) {
  dev.wall = (dev.wall + step + WALLS.length + 1) % (WALLS.length + 1)
  for (const [entity, files] of walls) {
    const want = dev.wall > 0 ? finished(files.plain) : files.own
    const model = GltfContainer.getMutable(entity)
    if (model.src !== want) model.src = want
  }
}

/**
 * Dev menu: plain white light. The Decentraland sky tints everything by the time of day (purple at night) and its sun
 * throws shadows across the walls, which makes a finish look wrong when it is not. On: a neutral grey sky, which is
 * also the light indoors, and no sun. Off: back to the scene's usual light. Only this player sees it.
 */
export function devFlatLight() {
  dev.flatLight = !dev.flatLight
  if (dev.flatLight) {
    const white = flat(0.82, 0.82, 0.82)
    Skybox.createOrReplace(engine.RootEntity, { skyColors: { zenith: white, horizon: white, nadir: white }, clouds: { opacity: 0 }, stars: { brightness: 0 } })
    Sun.createOrReplace(engine.RootEntity, { intensity: 0, visible: false })
  } else {
    Skybox.deleteFrom(engine.RootEntity)
    Sun.deleteFrom(engine.RootEntity)
    if (current) applyMood(current.mood)
  }
}

export function devWallName(): string {
  return dev.wall === 0 ? 'Walls: as built' : `Walls ${dev.wall}/${WALLS.length}: ${WALLS[dev.wall - 1].name}`
}

/** Dev menu: what to show about the mall that is standing. */
/** Dev menu: how strange the mall is where the player is standing (0 by the base room, 1 at the far end). */
function strangeHere(layout: Layout): string {
  const p = Transform.getOrNull(engine.PlayerEntity)?.position
  if (!p) return ''
  const i = Math.floor((p.x - originX) / 4)
  const k = Math.floor((p.z - originZ) / 4)
  const v = layout.strange[i]?.[k]
  return v === undefined ? 'Strangeness here: outside the mall' : `Strangeness here: ${v.toFixed(2)}`
}

export function devStatus(): { mall: string; place: string; busy: boolean; ride: string; strange: string } {
  const layout = current
  if (!layout) return { mall: 'no mall yet', place: '', busy: true, ride: '', strange: '' }
  const rooms = devRooms()
  const room = dev.place >= 0 ? rooms[dev.place] : undefined
  return {
    mall: dev.library !== '' ? `LIBRARY: ${dev.library.replace(/_/g, ' ')}   seed ${layout.seed}` : `UNIT ${layout.unit}   seed ${layout.seed}`,
    place: room ? `${room.place.replace(/_/g, ' ')}  (${dev.place + 1} of ${layout.rooms.length})` : `${layout.rooms.length} places`,
    busy: pending.length > 0 || doorState !== 'open',
    strange: strangeHere(layout),
    // What the escalator is doing to this player: the push in use and the speed it is giving (the steps run at 0.48).
    ride: riding
      ? `Escalator ${rideUp ? 'up' : 'down'}: push ${rideForce.toFixed(1)}, speed ${rideSpeed.toFixed(2)} m/s`
      : `Escalator: not riding (learned up ${learnedUp.toFixed(1)}, down ${learnedDown.toFixed(1)})`
  }
}

/** Dev library: every kind of place, in alphabetical order. */
export const LIBRARY: string[] = Object.keys(PLACES).sort()

/** Dev library: builds one place on its own outside the base room door. Online, for everyone in the scene. */
export function devLoadPlace(name: string) {
  if (LIBRARY.indexOf(name) < 0) return
  if (online) room.send('devLibrary', { place: name, reroll: false })
  else if (offline) regenerate(current ? current.seed : undefined, name)
}

/** Dev library: a different version of the place that is showing (another size and another roll of what is in it). */
export function devRerollPlace() {
  if (builtOnly === '') return
  if (online) room.send('devLibrary', { place: builtOnly, reroll: true })
  else if (offline) regenerate(undefined, builtOnly)
}

/** Dev library: back to the whole mall, the one this seed gives. */
export function devLeaveLibrary() {
  if (builtOnly === '') return
  if (online) room.send('devLibrary', { place: '', reroll: false })
  else if (offline) regenerate(current ? current.seed : undefined)
}

let devRoomsOf: Layout | undefined
let devRoomList: Layout['rooms'] = []
/** The fitted-out units in a fixed order: by kind of place, ground floor first. */
function devRooms() {
  if (!current) return []
  if (devRoomsOf !== current) {
    devRoomsOf = current
    devRoomList = current.rooms.slice().sort((a, b) => (a.place < b.place ? -1 : a.place > b.place ? 1 : a.level - b.level))
    dev.place = -1
  }
  return devRoomList
}

/** Dev menu: puts the player outside the way in to the next (or previous) place, facing it. */
export function devGoToPlace(step: number) {
  const layout = current
  const rooms = devRooms()
  if (!layout || rooms.length === 0 || pending.length > 0) return
  dev.place = (((dev.place < 0 && step < 0 ? 0 : dev.place) + step) % rooms.length + rooms.length) % rooms.length
  const r = rooms[dev.place]
  const dx = [0, 1, 0, -1][r.front]
  const dz = [1, 0, -1, 0][r.front]
  const nav = layout.nav
  // The modules along the front of the unit. Stand outside one that can be walked through if there is
  // one, or failing that one that can at least be seen through.
  const along = r.front % 2 === 0 ? r.w : r.d
  let best = -1
  let bestScore = -1
  for (let n = 0; n < along; n++) {
    const i = r.front === 1 ? r.i0 + r.w - 1 : r.front === 3 ? r.i0 : r.i0 + n
    const k = r.front === 0 ? r.k0 + r.d - 1 : r.front === 2 ? r.k0 : r.k0 + n
    const bit = 1 << r.front
    const score = (nav.link[r.level][i][k] & bit ? 4 : 0) + (nav.opaque[r.level][i][k] & bit ? 0 : 2) + (n === Math.floor(along / 2) ? 1 : 0)
    if (score > bestScore) {
      bestScore = score
      best = n
    }
  }
  const i = r.front === 1 ? r.i0 + r.w - 1 : r.front === 3 ? r.i0 : r.i0 + best
  const k = r.front === 0 ? r.k0 + r.d - 1 : r.front === 2 ? r.k0 : r.k0 + best
  const cx = i * CELL + 2
  const cz = k * CELL + 2
  const y = r.level * STOREY
  executeTask(async () => {
    await movePlayerTo({
      newRelativePosition: at(cx + dx * 3.6, y + 0.2, cz + dz * 3.6),
      cameraTarget: at(cx - dx * 4, y + 1.6, cz - dz * 4)
    })
  })
}

/**
 * Builds the player's home: the hotel corridor, its doors, the apartment and the lift doors. Called once: it stays put, in the kit's
 * plain wall colour, whatever mall is outside. See design/gdd.md.
 */
function buildBaseRoom() {
  baseK = baseRow(cellsZ)
  const zc = baseK * CELL + 2
  const doorX = HOME_CELLS * CELL
  for (const p of baseRoom(cellsZ)) {
    const entity = spawn(p, 0)
    baseEntities.push(entity)
    // Where what the player has collected is sold and handed over.
    if (p.piece === 'Shared_Desk_Computer')
      pointerEventsSystem.onPointerDown({ entity, opts: { button: InputAction.IA_POINTER, hoverText: 'Computer: sell to Liminance', maxDistance: 4 } }, () => sellAtComputer())
    if (p.piece === 'Service_Corridor_Roll_Cage')
      pointerEventsSystem.onPointerDown({ entity, opts: { button: InputAction.IA_POINTER, hoverText: 'Drop-off', maxDistance: 4 } }, () => dropOff())
  }

  // The player's apartment door: a leaf hangs from its origin and reaches one metre along local -x. Shut, the two
  // meet in the middle of the doorway. Open, both swing back into the apartment. Clicking either leaf works it.
  const doorCx = HOME_DOOR * CELL + 2
  const doorZ = (baseK + 1) * CELL
  for (const h of [
    { x: doorCx + 1, shut: 0, open: 90 },
    { x: doorCx - 1, shut: 180, open: 90 }
  ]) {
    const entity = spawn({ piece: 'Door_Leaf', x: h.x, y: 0, z: doorZ, yaw: h.shut }, 0)
    baseEntities.push(entity)
    homeDoor.push({ entity, shut: h.shut, open: h.open })
    pointerEventsSystem.onPointerDown({ entity, opts: { button: InputAction.IA_POINTER, hoverText: 'Door', maxDistance: 4 } }, () => setHomeDoor(!homeDoorOpen))
  }

  // The lift doors at the end of the hallway, facing the mall. One wall has its doors open and one has them shut:
  // whichever is not wanted waits out of sight below the floor.
  liftOpen = spawn({ piece: 'Lifts_Doors_Wall_Open', x: doorX, y: LIFT_HIDDEN, z: zc, yaw: 90 }, 0)
  liftShut = spawn({ piece: 'Lifts_Doors_Wall', x: doorX, y: 0, z: zc, yaw: 90 }, 0)
  baseEntities.push(liftOpen, liftShut)

  // Other players are hidden inside the apartment, so it feels like your own.
  const centre = apartmentCentre()
  const privacy = engine.addEntity()
  Transform.create(privacy, { position: at(centre.x, BASE_CEILING / 2, centre.z) })
  AvatarModifierArea.create(privacy, {
    area: Vector3.create(HOME_ROOM.w * CELL, BASE_CEILING, HOME_ROOM.d * CELL),
    modifiers: [AvatarModifierType.AMT_HIDE_AVATARS],
    excludeIds: []
  })
  baseEntities.push(privacy)

  // Text on the hallway side of the lift wall. A TextShape reads from its local -Z side, so it is turned to face west.
  const text = (x: number, y: number, z: number, value: string, size: number) => {
    const entity = engine.addEntity()
    Transform.create(entity, { position: at(x, y, z), rotation: yaw(90) })
    TextShape.create(entity, {
      text: value,
      fontSize: size,
      textColor: Color4.create(0.12, 0.12, 0.12, 1),
      textAlign: TextAlignMode.TAM_MIDDLE_CENTER
    })
    baseEntities.push(entity)
    return entity
  }
  // Unit number over the lift doors, with the countdown to the next change under it.
  signEntity = text(doorX - 0.21, 3.15, zc, 'UNIT ----', 2.6)
  timerEntity = text(doorX - 0.21, 2.8, zc, '', 1.1)

  // One lamp for the whole of home. homeLampSystem moves it to wherever the player is.
  if (USE_LIGHTS) {
    homeLamp = pointLight(centre.x, BASE_CEILING - 0.5, centre.z, 9000, 12)
    baseEntities.push(homeLamp)
  }
}

/** Reads the scene's parcels so the mall fills whatever rectangle of land the scene has. */
async function readSceneBounds() {
  try {
    const info = await getSceneInformation({})
    const scene = JSON.parse(info.metadataJson).scene as { parcels: string[]; base: string }
    const parse = (s: string) => s.split(',').map((v) => parseInt(v.trim(), 10))
    const [baseX, baseY] = parse(scene.base)
    const parcels = scene.parcels.map(parse)
    const minX = Math.min(...parcels.map((p) => p[0]))
    const maxX = Math.max(...parcels.map((p) => p[0]))
    const minY = Math.min(...parcels.map((p) => p[1]))
    const maxY = Math.max(...parcels.map((p) => p[1]))
    const cols = maxX - minX + 1
    const rows = maxY - minY + 1
    if (parcels.length !== cols * rows) {
      console.log('[mall] parcels are not a full rectangle, using the base parcel only')
      return
    }
    originX = (minX - baseX) * 16
    originZ = (minY - baseY) * 16
    cellsX = Math.min(MAX_CELLS, cols * 4)
    cellsZ = Math.min(MAX_CELLS, rows * 4)
  } catch (error) {
    console.log('[mall] could not read scene parcels, using one parcel', error)
  }
}

export function startMall() {
  executeTask(async () => {
    await readSceneBounds()

    rideEntity = engine.addEntity()

    if (FORCE_FIRST_PERSON) {
      const area = engine.addEntity()
      Transform.create(area, { position: at(cellsX * 2, 20, cellsZ * 2) })
      CameraModeArea.create(area, {
        area: Vector3.create(cellsX * CELL, 44, cellsZ * CELL),
        mode: CameraType.CT_FIRST_PERSON
      })
    }

    if (BLACK_FOG) {
      // Exponential fog: fog = 1 - e^(-density * distance). Solve for the density that reaches
      // FOG_STRENGTH at the chosen distance.
      const density = -Math.log(1 - FOG_STRENGTH) / (FOG_TILES * CELL)
      EnvironmentFog.createOrReplace(engine.RootEntity, { color: flat(0, 0, 0), density })
    }

    buildBaseRoom()
    engine.addSystem(mallSystem)
    engine.addSystem(homeLampSystem)
    engine.addSystem(gameSystem)
  })
}

/** Seed of the mall currently on the other side of the door. */
export function currentSeed(): number | undefined {
  return current?.seed
}

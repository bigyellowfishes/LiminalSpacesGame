// Runs only on the Multiplayer Server. It owns the mall's seed and the hourly cycle:
//   doors lock (clients send anyone still in the mall back to the base room)
//   LOCK_TO_REGEN seconds later the seed changes and every client rebuilds
//   LOCK_SECONDS after locking the doors open again on the new mall
import { Entity, engine } from '@dcl/sdk/ecs'
import { syncEntity } from '@dcl/sdk/network'
import { CYCLE_SECONDS, DEV_MENU, LOCK_SECONDS, LOCK_TO_REGEN, TEST_BUTTON, TEST_BUTTON_SECONDS } from './config'
import { MallItems, MallState, MonsterChases, PHASE_LOCKED, PHASE_OPEN, room } from './net'
import { PLACES } from './places'

const newSeed = () => Math.floor(Math.random() * 2147483647)

let state: Entity
let toLock = CYCLE_SECONDS - LOCK_TO_REGEN
let lockedFor = 0
let reseeded = false
// A seed the dev menu asked for, used once in place of a random one.
let wantedSeed = 0
// Seconds since the current seed was set. Clients place the monsters from it.
let age = 0
// Which player each chasing monster is after, and how long since that player's game last said so.
type ChaseRecord = { player: string; quiet: number; dist: number; search: boolean; x: number; y: number; z: number }
const chases = new Map<number, ChaseRecord>()

function publishChases() {
  const list: { monster: number; player: string; dist: number; search: boolean; x: number; y: number; z: number }[] = []
  chases.forEach((c, monster) => list.push({ monster, player: c.player, dist: c.dist, search: c.search, x: c.x, y: c.y, z: c.z }))
  MonsterChases.getMutable(state).chases = list
}

function endAllChases() {
  if (chases.size === 0) return
  chases.clear()
  publishChases()
}

/** A chase whose player has gone quiet (left, crashed, lost connection) is called off. */
function chaseSystem(dt: number) {
  const stale: number[] = []
  chases.forEach((c, monster) => {
    c.quiet += dt
    if (c.quiet > 4) stale.push(monster)
  })
  if (stale.length === 0) return
  for (const monster of stale) chases.delete(monster)
  publishChases()
}

/** A different mall has different items: the list of what has been taken starts again whenever the mall changes. */
function itemsSystem() {
  const s = MallState.get(state)
  const items = MallItems.get(state)
  if (items.seed === s.seed && items.only === s.only) return
  const m = MallItems.getMutable(state)
  m.seed = s.seed
  m.only = s.only
  m.taken = []
}

function publish() {
  const whole = Math.max(0, Math.ceil(toLock))
  // Coarse updates most of the hour, per second for the final minute.
  const shown = whole > 60 ? Math.ceil(whole / 10) * 10 : whole
  const current = MallState.get(state)
  if (current.secondsToLock !== shown) MallState.getMutable(state).secondsToLock = shown
}

function cycleSystem(dt: number) {
  age += dt
  const shownAge = Math.floor(age / 5) * 5
  if (MallState.get(state).age !== shownAge) MallState.getMutable(state).age = shownAge
  const current = MallState.get(state)

  if (current.phase === PHASE_OPEN) {
    toLock -= dt
    if (toLock <= 0) {
      const s = MallState.getMutable(state)
      s.phase = PHASE_LOCKED
      s.secondsToLock = 0
      lockedFor = 0
      reseeded = false
      endAllChases()
      console.log('[mall server] doors locked')
      return
    }
    publish()
    return
  }

  lockedFor += dt
  if (!reseeded && lockedFor >= LOCK_TO_REGEN) {
    reseeded = true
    const seed = wantedSeed > 0 ? wantedSeed : newSeed()
    wantedSeed = 0
    age = 0
    endAllChases()
    const s = MallState.getMutable(state)
    s.seed = seed
    s.age = 0
    console.log(`[mall server] new seed ${seed}`)
  }
  if (lockedFor >= LOCK_SECONDS) {
    toLock = CYCLE_SECONDS - LOCK_SECONDS
    const s = MallState.getMutable(state)
    s.phase = PHASE_OPEN
    s.secondsToLock = Math.ceil(toLock / 10) * 10
    console.log('[mall server] doors open')
  }
}

export function startMallServer() {
  state = engine.addEntity()
  MallState.create(state, { seed: newSeed(), phase: PHASE_OPEN, secondsToLock: Math.ceil(toLock / 10) * 10, age: 0, only: '' })
  MonsterChases.create(state, { chases: [] })
  MallItems.create(state, { seed: MallState.get(state).seed, only: '', taken: [] })
  syncEntity(state, [MallState.componentId, MonsterChases.componentId, MallItems.componentId])

  // The test button on the wall of the base room: the doors lock a few seconds from now, then the usual
  // cycle follows (new mall, doors open again).
  room.onMessage('testRegenerate', () => {
    if (!TEST_BUTTON || MallState.get(state).phase !== PHASE_OPEN) return
    toLock = Math.min(toLock, TEST_BUTTON_SECONDS)
    publish()
    console.log('[mall server] test button pressed')
  })
  // The dev menu: the doors lock and the mall changes at once.
  room.onMessage('devRegenerate', (data) => {
    if (!DEV_MENU || MallState.get(state).phase !== PHASE_OPEN) return
    wantedSeed = data.seed > 0 ? Math.floor(data.seed) : 0
    const s = MallState.getMutable(state)
    // A new mall always means the whole mall: it ends the library.
    s.only = ''
    s.phase = PHASE_LOCKED
    s.secondsToLock = 0
    lockedFor = LOCK_TO_REGEN
    reseeded = false
    endAllChases()
    console.log(`[mall server] dev menu asked for ${wantedSeed > 0 ? `seed ${wantedSeed}` : 'a new mall'}`)
  })

  // The dev library: one place on its own, for everyone at once. It changes straight away, without the doors
  // locking first; each player's game brings them back to the base room when it rebuilds. It stays until
  // somebody goes back to the mall or asks for a new mall, through the hourly change too.
  room.onMessage('devLibrary', (data) => {
    if (!DEV_MENU) return
    const place = data.place in PLACES ? data.place : ''
    const s = MallState.getMutable(state)
    if (place === s.only && !data.reroll) return
    s.only = place
    if (data.reroll) s.seed = newSeed()
    age = 0
    s.age = 0
    endAllChases()
    console.log(`[mall server] dev library: ${place === '' ? 'back to the mall' : place}`)
  })

  // An item picked up by one player is gone for everyone. The first to say so has it.
  room.onMessage('takeItem', (data) => {
    const items = MallItems.get(state)
    if (data.seed !== items.seed || data.id < 0 || data.id > 4095 || items.taken.length >= 4096) return
    if (items.taken.indexOf(data.id) >= 0) return
    MallItems.getMutable(state).taken = items.taken.concat([data.id])
  })

  // A monster goes after whichever player who can be seen is nearest it on foot. Each player's game says
  // when the monster can see them and how far away they are; the server only picks between them.
  room.onMessage('monsterAggro', (data, context) => {
    const from = context?.from
    if (!from || data.monster < 0 || data.monster > 255) return
    if (MallState.get(state).phase !== PHASE_OPEN) return
    const chase = chases.get(data.monster)
    if (!chase) {
      chases.set(data.monster, { player: from, quiet: 0, dist: data.dist, search: false, x: 0, y: 0, z: 0 })
      publishChases()
    } else if (chase.player === from) {
      chase.quiet = 0
      // Only re-send the list when something worth knowing has changed.
      if (chase.search || Math.abs(chase.dist - data.dist) >= 10) {
        chase.search = false
        chase.dist = data.dist
        publishChases()
      }
    } else if (chase.search || data.dist + 15 < chase.dist) {
      // It had lost sight of the other player, or this one is clearly nearer: it switches.
      chases.set(data.monster, { player: from, quiet: 0, dist: data.dist, search: false, x: 0, y: 0, z: 0 })
      publishChases()
    }
  })
  room.onMessage('monsterSearch', (data, context) => {
    const chase = chases.get(data.monster)
    if (!chase || chase.player !== context?.from) return
    chase.quiet = 0
    if (chase.search && chase.x === data.x && chase.z === data.z) return
    chase.search = true
    chase.x = data.x
    chase.y = data.y
    chase.z = data.z
    publishChases()
  })
  room.onMessage('monsterRelease', (data, context) => {
    const chase = chases.get(data.monster)
    if (!chase || chase.player !== context?.from) return
    chases.delete(data.monster)
    publishChases()
  })

  engine.addSystem(cycleSystem)
  engine.addSystem(itemsSystem)
  engine.addSystem(chaseSystem)
  console.log('[mall server] started')
}

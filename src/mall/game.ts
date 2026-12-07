// The player's side of the collecting game: what they carry, what they have sold and their cash. See design/gdd.md.
//
// The loop: find an item in the mall, take it, carry it home, sell it on the computer, drop it off in the corridor.
// Nothing is the player's until it is home.
//
// What is not built yet, and so is fixed or missing here: the shared stock market (prices are fixed), the quota,
// the cost of a respawn, beacons that other players can raid, upgrades, and saving cash between visits.
import { ColliderLayer, Entity, GltfContainer, InputAction, Material, MeshCollider, MeshRenderer, Transform, engine, pointerEventsSystem } from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { BACKPACK_START, ITEMS, ItemKind, ItemSpot, itemSpots } from './items'
import { Layout } from './layout'

/** One thing in the backpack. sold is the price agreed at the computer, or 0 while it has not been sold. */
type Carried = { kind: ItemKind; sold: number }

export const game = {
  cash: 0,
  backpack: [] as Carried[],
  /** How many things the backpack holds. */
  space: BACKPACK_START,
  /** A line of news for the player, shown for a few seconds. */
  message: '',
  messageFor: 0
}

/** Shows the player one line for a few seconds. */
export function say(text: string) {
  game.message = text
  game.messageFor = 5
}

const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`

/** The line at the top of the screen. */
export function hudLine(): string {
  const owed = game.backpack.reduce((sum, c) => sum + c.sold, 0)
  return `BACKPACK ${game.backpack.length}/${game.space}     ${money(game.cash)}${owed > 0 ? `     DROP OFF: ${money(owed)}` : ''}`
}

// ------------------------------------------------------------------ items lying in the mall

type Lying = { spot: ItemSpot; model: Entity; hit: Entity }
const lying = new Map<number, Lying>()
let originX = 0
let originZ = 0
let tellServer: (id: number) => void = () => {}

function removeLying(id: number) {
  const it = lying.get(id)
  if (!it) return
  pointerEventsSystem.removeOnPointerDown(it.hit)
  engine.removeEntity(it.hit)
  engine.removeEntity(it.model)
  lying.delete(id)
}

/** Takes every item out of the mall, when the mall is about to be rebuilt. */
export function clearItems() {
  for (const id of Array.from(lying.keys())) removeLying(id)
  clearBeacon()
}

/**
 * Lays out the items for a newly built mall. ox and oz are where the mall's corner is in the scene. took is told
 * the id of each item this player picks up, so that the server can take it away for everyone else.
 */
export function spawnItems(layout: Layout, ox: number, oz: number, took: (id: number) => void): number {
  clearItems()
  originX = ox
  originZ = oz
  tellServer = took
  for (const spot of itemSpots(layout)) {
    const info = ITEMS[spot.kind]
    const model = engine.addEntity()
    Transform.create(model, { position: Vector3.create(ox + spot.x, spot.y, oz + spot.z), rotation: Quaternion.fromEulerDegrees(0, spot.yaw, 0) })
    GltfContainer.create(model, { src: info.src, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
    // The model is small, so a bigger unseen box takes the click.
    const hit = engine.addEntity()
    Transform.create(hit, { parent: model, position: Vector3.create(0, info.hit[1] / 2, 0), scale: Vector3.create(info.hit[0], info.hit[1], info.hit[2]) })
    MeshCollider.setBox(hit, ColliderLayer.CL_POINTER)
    pointerEventsSystem.onPointerDown({ entity: hit, opts: { button: InputAction.IA_POINTER, hoverText: `Take ${info.name.toLowerCase()}`, maxDistance: 3.5 } }, () => take(spot.id))
    lying.set(spot.id, { spot, model, hit })
  }
  return lying.size
}

/** Items that somebody, anybody, has picked up are gone from this player's mall too. */
export function applyTaken(ids: number[]) {
  for (const id of ids) removeLying(id)
}

function take(id: number) {
  const it = lying.get(id)
  if (!it) return
  if (game.backpack.length >= game.space) {
    say(`Your backpack is full (${game.space} of ${game.space}). Take it home.`)
    return
  }
  game.backpack.push({ kind: it.spot.kind, sold: 0 })
  removeLying(id)
  tellServer(id)
  say(game.backpack.length >= game.space ? `${ITEMS[it.spot.kind].name}. Backpack full: take it home.` : `${ITEMS[it.spot.kind].name}. Nothing is yours until it is home.`)
}

// ------------------------------------------------------------------ at home: the computer and the drop-off

/** The computer in the apartment: sells what is in the backpack to Liminance. The cash comes at the drop-off. */
export function sellAtComputer() {
  const unsold = game.backpack.filter((c) => c.sold === 0)
  if (game.backpack.length === 0) {
    say('LIMINANCE: You have nothing to sell. Bring me things from the mall.')
    return
  }
  if (unsold.length === 0) {
    say('LIMINANCE: Already sold. Leave them at the drop-off in the corridor.')
    return
  }
  let total = 0
  for (const c of unsold) {
    c.sold = ITEMS[c.kind].value
    total += c.sold
  }
  say(`LIMINANCE: ${unsold.length} ${unsold.length === 1 ? 'item' : 'items'} sold for ${money(total)}. Leave ${unsold.length === 1 ? 'it' : 'them'} at the drop-off in the corridor.`)
}

/** The drop-off in the corridor: hands over what has been sold, and pays for it. */
export function dropOff() {
  const sold = game.backpack.filter((c) => c.sold > 0)
  if (sold.length === 0) {
    say(game.backpack.length === 0 ? 'Nothing to drop off.' : 'Sell them on the computer in your apartment first.')
    return
  }
  let total = 0
  for (const c of sold) total += c.sold
  game.cash += total
  game.backpack = game.backpack.filter((c) => c.sold === 0)
  say(`Dropped off. +${money(total)}`)
}

// ------------------------------------------------------------------ losing it

/** The mall changed while the player was out in it: they pass out, wake at home, and what they carried is gone. */
export function passOut() {
  if (game.backpack.length === 0) return
  const n = game.backpack.length
  game.backpack = []
  say(`You passed out. The ${n === 1 ? 'thing' : `${n} things`} you were carrying ${n === 1 ? 'is' : 'are'} gone.`)
}

let beacon: { entity: Entity; hit: Entity; items: Carried[] } | undefined

function clearBeacon() {
  if (!beacon) return
  pointerEventsSystem.removeOnPointerDown(beacon.hit)
  engine.removeEntity(beacon.hit)
  engine.removeEntity(beacon.entity)
  beacon = undefined
}

/**
 * Caught by a creature at this spot, in mall coordinates: everything carried stays there under a beacon, and the
 * player can go back for it. For now only the player who dropped it can see the beacon; in the design anyone can
 * take from it.
 */
export function dropAtBeacon(x: number, y: number, z: number) {
  if (game.backpack.length === 0) return
  const items = (beacon ? beacon.items : []).concat(game.backpack)
  clearBeacon()
  game.backpack = []
  const entity = engine.addEntity()
  Transform.create(entity, { position: Vector3.create(originX + x, y + 0.9, originZ + z), scale: Vector3.create(0.12, 1.8, 0.12) })
  MeshRenderer.setCylinder(entity)
  Material.setPbrMaterial(entity, { albedoColor: Color4.create(1, 0.75, 0.2, 1), emissiveColor: Color4.create(1, 0.75, 0.2, 1), emissiveIntensity: 4 })
  const hit = engine.addEntity()
  Transform.create(hit, { position: Vector3.create(originX + x, y + 0.6, originZ + z), scale: Vector3.create(0.9, 1.2, 0.9) })
  MeshCollider.setBox(hit, ColliderLayer.CL_POINTER)
  pointerEventsSystem.onPointerDown({ entity: hit, opts: { button: InputAction.IA_POINTER, hoverText: 'Take back your things', maxDistance: 3.5 } }, () => takeFromBeacon())
  beacon = { entity, hit, items }
  say(`You dropped ${items.length === 1 ? 'what you were carrying' : `${items.length} things`}. Your beacon marks the spot.`)
}

function takeFromBeacon() {
  if (!beacon) return
  while (beacon.items.length > 0 && game.backpack.length < game.space) game.backpack.push(beacon.items.shift() as Carried)
  if (beacon.items.length === 0) {
    clearBeacon()
    say('You have your things back.')
  } else say(`Your backpack is full. ${beacon.items.length} still at the beacon.`)
}

/** Runs every frame. */
export function gameSystem(dt: number) {
  if (game.messageFor > 0) {
    game.messageFor -= dt
    if (game.messageFor <= 0) game.message = ''
  }
}

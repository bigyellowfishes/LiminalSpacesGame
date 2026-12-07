// Shared between the Multiplayer Server and every client. Must be imported at module load.
import { Schemas, engine } from '@dcl/sdk/ecs'
import { isServer, registerMessages } from '@dcl/sdk/network'
import { AUTH_SERVER_PEER_ID } from '@dcl/sdk/network/message-bus-sync'

export const PHASE_OPEN = 0
export const PHASE_LOCKED = 1

/** One entity carries this. The server writes it, clients only read it. */
export const MallState = engine.defineComponent('mall::State', {
  seed: Schemas.Int,
  phase: Schemas.Int,
  /** Whole seconds until the doors lock. Refreshed every 10 s, every second in the last minute. */
  secondsToLock: Schemas.Int,
  /** Whole seconds since this mall's seed was set, refreshed every 5 s. Monsters are placed from it. */
  age: Schemas.Int,
  /** Dev library: the one place that is built in place of the mall, for everyone. Empty for the whole mall. */
  only: Schemas.String
})

/** On the same entity: which player each chasing monster is after. Monsters not listed are at home. */
export const MonsterChases = engine.defineComponent('mall::MonsterChases', {
  chases: Schemas.Array(
    Schemas.Map({
      monster: Schemas.Int,
      player: Schemas.String,
      /** Walking distance from the monster to that player, in tenths of a floor module. */
      dist: Schemas.Int,
      /** It has lost sight of them and is making for the spot below, in mall coordinates. */
      search: Schemas.Boolean,
      x: Schemas.Float,
      y: Schemas.Float,
      z: Schemas.Float
    })
  )
})

/**
 * On the same entity: the items that have been picked up in this mall, by anyone. An item that is taken is gone for
 * everybody until the mall changes. ids are positions in the list itemSpots() gives for the mall.
 */
export const MallItems = engine.defineComponent('mall::Items', {
  /** The mall these belong to: its seed and its library place ('' for the whole mall). */
  seed: Schemas.Int,
  only: Schemas.String,
  taken: Schemas.Array(Schemas.Int)
})

if (isServer()) {
  MallItems.validateBeforeChange((value) => value.senderAddress === AUTH_SERVER_PEER_ID)
  MallState.validateBeforeChange((value) => value.senderAddress === AUTH_SERVER_PEER_ID)
  MonsterChases.validateBeforeChange((value) => value.senderAddress === AUTH_SERVER_PEER_ID)
}

export const room = registerMessages({
  /** Client to server: the test button was pressed. */
  testRegenerate: Schemas.Map({ pressed: Schemas.Boolean }),
  /** Client to server: the dev menu asked for a new mall straight away. seed is the mall wanted, or 0 for any. */
  devRegenerate: Schemas.Map({ now: Schemas.Boolean, seed: Schemas.Int }),
  /** Client to server: the dev library. place is the one place to build for everyone, or empty to go back to the mall. reroll asks for a different version of it. */
  devLibrary: Schemas.Map({ place: Schemas.String, reroll: Schemas.Boolean }),
  /** Client to server: I picked up this item in the mall with this seed. */
  takeItem: Schemas.Map({ seed: Schemas.Int, id: Schemas.Int }),
  /** Client to server: this monster can see me, and I am this far from it on foot. Repeated every second while it can. */
  monsterAggro: Schemas.Map({ monster: Schemas.Int, dist: Schemas.Int }),
  /** Client to server: it has lost sight of me and is heading for where it last saw me. Repeated every second. */
  monsterSearch: Schemas.Map({ monster: Schemas.Int, x: Schemas.Float, y: Schemas.Float, z: Schemas.Float }),
  /** Client to server: it has given up on me. */
  monsterRelease: Schemas.Map({ monster: Schemas.Int })
})

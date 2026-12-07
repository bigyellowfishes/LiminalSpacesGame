import {} from '@dcl/sdk/math'
import { engine } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
import { setupUi } from './ui'
// Shared state and messages must be defined at module load, on the server and on clients.
import './mall/net'
import { startMall } from './mall/scene'
import { startMallServer } from './mall/server'


export function main() {
    // The Multiplayer Server owns the mall's seed and the hourly regeneration cycle.
    if (isServer()) {
        startMallServer()
        return
    }

    // Screen overlay (CRT scanlines). Switch it off with CRT_EFFECT in src/mall/config.ts
    setupUi()

    // The player's apartment and corridor, and the generated mall beyond the lift doors.
    // Settings live in src/mall/config.ts
    startMall()
}

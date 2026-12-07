import ReactEcs, { Button, Input, Label, ReactEcsRenderer, UiEntity } from "@dcl/sdk/react-ecs"
import { Color4 } from "@dcl/sdk/math"
import { BODYCAM_LENS, CRT_EFFECT, DEV_MENU } from "./mall/config"
import { blackoutAlpha } from "./mall/monsters"
import { game, hudLine } from "./mall/game"
import { dev } from "./mall/dev"
import { LIBRARY, devGoToPlace, devLeaveLibrary, devLoadPlace, devReroll, devRerollPlace, devFlatLight, devStatus, devWall, devWallName } from "./mall/scene"


export function setupUi() {
    ReactEcsRenderer.setUiRenderer(uiMenu, { virtualWidth: 1920, virtualHeight: 1080 })
}

const PANEL = Color4.create(0.05, 0.05, 0.07, 0.88)
const ON = Color4.create(0.15, 0.55, 0.25, 1)
const OFF = Color4.create(0.22, 0.22, 0.26, 1)
const ACTION = Color4.create(0.2, 0.32, 0.6, 1)
const WHITE = Color4.White()
const DIM = Color4.create(0.75, 0.75, 0.8, 1)

/** One row of the dev menu: a switch that shows whether it is on. */
const Switch = (props: { label: string; on: boolean; flip: () => void }) => (
    <Button
        value={`${props.label}:  ${props.on ? 'ON' : 'off'}`}
        fontSize={20}
        color={WHITE}
        uiTransform={{ width: '100%', height: 46, margin: { top: 8 }, pointerFilter: 'block' }}
        uiBackground={{ color: props.on ? ON : OFF }}
        onMouseDown={props.flip}
    />
)

/** A button that does something once. */
const Action = (props: { label: string; width: number | `${number}%`; run: () => void }) => (
    <Button
        value={props.label}
        fontSize={20}
        color={WHITE}
        uiTransform={{ width: props.width, height: 46, margin: { top: 8 }, pointerFilter: 'block' }}
        uiBackground={{ color: ACTION }}
        onMouseDown={props.run}
    />
)

/** The number typed into the seed box, or 0 if it is not a usable seed. */
const typedSeed = () => {
    const n = Math.floor(Number(dev.seed.replace(/[^0-9]/g, '')))
    return n > 0 && n <= 2147483647 ? n : 0
}

/** Testing menu, on the right of the screen. Switch it off with DEV_MENU in src/mall/config.ts */
const DevMenu = () => {
    const status = devStatus()
    return (
        <UiEntity
            uiTransform={{
                positionType: 'absolute',
                position: { right: 24, top: 300 },
                width: 360,
                flexDirection: 'column',
                alignItems: 'flex-end',
                pointerFilter: 'none'
            }}
        >
            <Button
                value={dev.open ? 'DEV  (close)' : dev.invulnerable || dev.ghost ? 'DEV  *' : 'DEV'}
                fontSize={18}
                color={WHITE}
                uiTransform={{ width: dev.open ? 150 : 90, height: 38, pointerFilter: 'block' }}
                uiBackground={{ color: dev.invulnerable || dev.ghost ? ON : PANEL }}
                onMouseDown={() => { dev.open = !dev.open }}
            />
            {dev.open && (
                <UiEntity
                    uiTransform={{
                        width: '100%',
                        flexDirection: 'column',
                        padding: { top: 6, bottom: 14, left: 14, right: 14 },
                        margin: { top: 6 },
                        pointerFilter: 'block'
                    }}
                    uiBackground={{ color: PANEL }}
                >
                    <Label value={status.mall} fontSize={18} color={DIM} textAlign="middle-left" uiTransform={{ width: '100%', height: 34 }} />
                    <Switch label="Cannot be killed" on={dev.invulnerable} flip={() => { dev.invulnerable = !dev.invulnerable }} />
                    <Switch label="Monsters ignore me" on={dev.ghost} flip={() => { dev.ghost = !dev.ghost }} />
                    <Switch label="Body camera lens" on={dev.lens} flip={() => { dev.lens = !dev.lens }} />
                    <Switch label="Plain white light" on={dev.flatLight} flip={() => devFlatLight()} />
                    {dev.invulnerable && (
                        <Label value={`Caught and spared: ${dev.spared}`} fontSize={16} color={DIM} textAlign="middle-left" uiTransform={{ width: '100%', height: 28, margin: { top: 4 } }} />
                    )}
                    <Action label={status.busy ? 'New mall  (wait for the doors)' : 'New mall now'} width="100%" run={() => devReroll()} />
                    {/* Seed chooser: type a seed and press Enter or the button to build that exact mall. */}
                    <UiEntity uiTransform={{ width: '100%', flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Input
                            placeholder="seed number"
                            placeholderColor={DIM}
                            color={WHITE}
                            fontSize={20}
                            textAlign="middle-left"
                            uiTransform={{ width: '58%', height: 46, margin: { top: 8 }, pointerFilter: 'block' }}
                            uiBackground={{ color: OFF }}
                            onChange={(value) => { dev.seed = value }}
                            onSubmit={(value) => { dev.seed = value; if (typedSeed() > 0) devReroll(typedSeed()) }}
                        />
                        <Action label={typedSeed() > 0 ? 'Load seed' : 'Type a seed'} width="38%" run={() => { if (typedSeed() > 0) devReroll(typedSeed()) }} />
                    </UiEntity>
                    <UiEntity uiTransform={{ width: '100%', flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Action label="<  Place" width="48%" run={() => devGoToPlace(-1)} />
                        <Action label="Place  >" width="48%" run={() => devGoToPlace(1)} />
                    </UiEntity>
                    <Label value={status.place} fontSize={16} color={DIM} textAlign="middle-left" uiTransform={{ width: '100%', height: 28, margin: { top: 6 } }} />
                    {/* Library: build one place on its own outside the base room door. Only this player sees it. */}
                    <Label value="LIBRARY: one place on its own" fontSize={16} color={DIM} textAlign="middle-left" uiTransform={{ width: '100%', height: 28, margin: { top: 10 } }} />
                    <UiEntity uiTransform={{ width: '100%', flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Action label="<" width="14%" run={() => { dev.pick = (dev.pick + LIBRARY.length - 1) % LIBRARY.length }} />
                        <Action label={`Load ${LIBRARY[dev.pick].replace(/_/g, ' ')}`} width="68%" run={() => devLoadPlace(LIBRARY[dev.pick])} />
                        <Action label=">" width="14%" run={() => { dev.pick = (dev.pick + 1) % LIBRARY.length }} />
                    </UiEntity>
                    {dev.library !== '' && (
                        <UiEntity uiTransform={{ width: '100%', flexDirection: 'row', justifyContent: 'space-between' }}>
                            <Action label="Another version" width="48%" run={() => devRerollPlace()} />
                            <Action label="Back to the mall" width="48%" run={() => devLeaveLibrary()} />
                        </UiEntity>
                    )}
                    {/* Wall finish test: fifteen KitBash surfaces to try on the walls where they stand. Only this player sees it. */}
                    <Label value={devWallName()} fontSize={16} color={DIM} textAlign="middle-left" uiTransform={{ width: '100%', height: 28, margin: { top: 10 } }} />
                    <UiEntity uiTransform={{ width: '100%', flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Action label="<  Wall" width="48%" run={() => devWall(-1)} />
                        <Action label="Wall  >" width="48%" run={() => devWall(1)} />
                    </UiEntity>
                    <Label value={status.ride} fontSize={16} color={DIM} textAlign="middle-left" uiTransform={{ width: '100%', height: 28, margin: { top: 2 } }} />
                    <Label value={status.strange} fontSize={16} color={DIM} textAlign="middle-left" uiTransform={{ width: '100%', height: 28, margin: { top: 2 } }} />
                </UiEntity>
            )}
        </UiEntity>
    )
}

// draw your UI here
export const uiMenu = () => (
    <UiEntity uiTransform={{ width: '100%', height: '100%', positionType: 'absolute', position: { top: 0, left: 0 }, pointerFilter: 'none' }}>
        {CRT_EFFECT && (
            // Full-screen overlay: scanlines and vignette. It takes no clicks.
            <UiEntity
                uiTransform={{ width: '100%', height: '100%', positionType: 'absolute', position: { top: 0, left: 0 }, pointerFilter: 'none' }}
                uiBackground={{ textureMode: 'stretch', texture: { src: 'assets/mall/ui/crt.png' } }}
            />
        )}
        {BODYCAM_LENS > 0 && dev.lens && (
            // The dark rim of a wide body camera lens. It takes no clicks.
            <UiEntity
                uiTransform={{ width: '100%', height: '100%', positionType: 'absolute', position: { top: 0, left: 0 }, pointerFilter: 'none' }}
                uiBackground={{ textureMode: 'stretch', texture: { src: 'assets/mall/ui/lens.png' }, color: Color4.create(1, 1, 1, BODYCAM_LENS) }}
            />
        )}
        {/* What the player carries and their cash, top centre, with a line of news under it. It takes no clicks. */}
        <UiEntity
            uiTransform={{ positionType: 'absolute', position: { top: 28, left: 0 }, width: '100%', flexDirection: 'column', alignItems: 'center', pointerFilter: 'none' }}
        >
            <UiEntity uiTransform={{ width: 760, height: 46, pointerFilter: 'none' }} uiBackground={{ color: Color4.create(0.05, 0.05, 0.07, 0.72) }}>
                <Label value={hudLine()} fontSize={22} color={Color4.White()} textAlign="middle-center" uiTransform={{ width: '100%', height: '100%' }} />
            </UiEntity>
            {game.message !== '' && (
                <UiEntity uiTransform={{ width: 1100, height: 44, margin: { top: 8 }, pointerFilter: 'none' }} uiBackground={{ color: Color4.create(0.05, 0.05, 0.07, 0.6) }}>
                    <Label value={game.message} fontSize={20} color={Color4.create(1, 0.86, 0.45, 1)} textAlign="middle-center" uiTransform={{ width: '100%', height: '100%' }} />
                </UiEntity>
            )}
        </UiEntity>
        {blackoutAlpha() > 0 && (
            // Blackout after a monster catches the player.
            <UiEntity
                uiTransform={{ width: '100%', height: '100%', positionType: 'absolute', position: { top: 0, left: 0 }, pointerFilter: 'none' }}
                uiBackground={{ color: Color4.create(0, 0, 0, blackoutAlpha()) }}
            />
        )}
        {DEV_MENU && <DevMenu />}
    </UiEntity>
)

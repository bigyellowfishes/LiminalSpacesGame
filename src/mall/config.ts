// Tunables for the generated mall. Change these and save; the preview reloads.

/** Force first person inside the scene. The kit is built at real-world scale, which reads cramped in third person. */
export const FORCE_FIRST_PERSON = true

/** Largest grid the generator will fill, in 4 m cells per side (48 = twelve parcels, 192 m). */
export const MAX_CELLS = 48

/** Door swing time in milliseconds. */
export const DOOR_MS = 700

/** Real point lights under skylights. They are an accent only: the Low graphics preset draws none. */
export const USE_LIGHTS = false
export const MAX_LIGHTS = 5

/** Force a ride up starts with. The scene then corrects it a few times a second until a player standing still
 *  travels at the speed of the steps, and remembers the answer for the next ride. 0 turns the ride off (the steps
 *  still animate). Tuned from Matt's report on 17 Nov that 5 rising to 24 gave no push or a slow one. */
export const ESCALATOR_PUSH = 20
/** Force a ride down starts with: the slope helps, so less is needed. */
export const ESCALATOR_PUSH_DOWN = 12
/** Speed of the steps along the slope, in metres per second (set by the model's animation). */
export const ESCALATOR_SPEED = 0.48
/** Hardest the escalator ever pushes, reached only if nothing less moves the player. */
export const ESCALATOR_MAX_PUSH = 120
/** How much the force changes at each correction to begin with. It halves each time the correction overshoots. */
export const ESCALATOR_STEP = 6
/** Fastest a player can move under their own steam while on an escalator (normal jog is 8). */
export const ESCALATOR_PLAYER_SPEED = 3

/** Height of the base room ceiling in metres. */
export const BASE_CEILING = 3.6

/** Most storeys a mall can have (1 to 4). Big malls pick anything up to this each time. */
export const MAX_FLOORS = 4

/** Number of wall colours exported with the kit. Each mall uses one throughout. */
export const WALL_COLOURS = 5

/** Small scenes only: chance of two storeys instead of one (0 to 1). */
export const ATRIUM_CHANCE = 0.7

// ---- Shared mall cycle (Multiplayer Server) ----

/** Seconds between regenerations. */
export const CYCLE_SECONDS = 3600

/** Seconds between the doors locking (everyone is sent back to the base room) and the new mall being built. */
export const LOCK_TO_REGEN = 5

/** Seconds the doors stay locked in total before they reopen on the new mall. */
export const LOCK_SECONDS = 15

/** Testing only: the red button brings the next cycle forward. Set to false before going live. */
export const TEST_BUTTON = true

/** When the test button is pressed, the doors lock this many seconds later. */
export const TEST_BUTTON_SECONDS = 5

/**
 * Testing only: a DEV button on screen that opens a small menu. From it a player can make themselves
 * unkillable, make the monsters ignore them, build a new mall straight away and jump from place to place.
 * Every player sees it while this is on. Set to false before going live.
 */
export const DEV_MENU = true

/**
 * Body camera lens: the dark, rounded rim of a wide lens drawn round the edge of the screen, 0 (off) to 1.
 * It is a picture laid over the screen. A scene cannot bend the image like a real fisheye lens, widen the
 * field of view, or add blur and bloom: Decentraland does not let scenes run their own shaders.
 */
export const BODYCAM_LENS = 0.9

/**
 * How much bigger than real life the furniture-sized props are drawn: chairs, tables, counters, shelving,
 * machines, signs. 1 is real size. The building itself, and anything that has to fit its 4 m grid, is never
 * scaled (see grow in pieces.ts). Fittings whose size is built into their model follow this through fit.ts.
 *
 * It was 1.35 from 17 Nov 2026 (the bin was the yardstick). On 23 Nov Matt asked for everything 25% smaller,
 * props and fittings only: 1.35 x 0.75 = 1.0125.
 */
export const PROP_SCALE = 1.0125

/** If no server state arrives within this many seconds, the scene runs single player. */
export const SERVER_WAIT_SECONDS = 10

// ---- Black fog ----

/** Black fog that swallows everything beyond a set distance, in every direction including up and down. */
export const BLACK_FOG = true

/** How far a player can see, in 4 m floor modules. 6 = 24 m. */
export const FOG_TILES = 6

/** How black the fog is at that distance (0 to 1). Higher also darkens nearer things, because the fog builds up gradually. */
export const FOG_STRENGTH = 0.97

// ---- Mood (switched off) ----

/** The scene sets its own light. false leaves the normal Decentraland sky and time of day. */
export const MOODS = false

/** Bright malls (the default): flat fluorescent light with a strong colour cast, like the classic backrooms photo. */
export const BRIGHT_TINT: [number, number, number] = [1, 0.9, 0.5]
/** How strong that light is. Above 1 over-exposes, which is part of the look. */
export const BRIGHT_LEVEL = 1.15

/** Chance (0 to 1) that a mall is pitch black with a torch, or thick fog, instead of bright. Both off for now. */
export const DARK_CHANCE = 0
export const FOG_CHANCE = 0

/** Fog malls: how thick the fog is (0.05 hides things about 40 m away) and how bright the dim ambient light is. */
export const FOG_DENSITY = 0.05
export const FOG_AMBIENT = 0.1

/** Pitch black malls: brightness of the torch on the camera, in candela. */
export const TORCH_INTENSITY = 20000

/** Scanlines and a dark vignette over the whole screen, like an old CRT. */
export const CRT_EFFECT = false

// ---- Monsters ----

/** Monsters wander a home area on every floor and chase any player they see, into shops and up escalators.
 *  When one loses sight of its player it goes to where it last saw them, then gives up and walks home. false removes them. */
export const MONSTERS = true

/** One monster for every this many walkable floor modules on a floor (always at least one per floor). */
export const MONSTER_CELLS_EACH = 60

/** Most monsters on any one floor of a 7 by 7 parcel mall. A bigger mall gets more in proportion to its area. */
export const MONSTER_MAX_PER_LEVEL = 3

/** Size of the monster. 1 is 1.7 m tall, 1.2 is just over 2 m, 1.8 is about 3 m and 2.4 is just over 4 m. */
export const MONSTER_SCALE = 1.8

/** Speed while wandering its home area, in metres per second. */
export const MONSTER_PATROL_SPEED = 1

/** Speed while chasing. Players walk at 1.5, jog at 8 (the default) and sprint at 10. */
export const MONSTER_CHASE_SPEED = 7

/** How far a monster wanders from where it spawned while nobody is about, in 4 m floor modules of walking distance. */
export const MONSTER_HOME_TILES = 4

/** No monster spawns within this many floor modules of the base room door. Smaller scenes use less. */
export const MONSTER_SPAWN_CLEAR_TILES = 10

/** How far a monster can see, in floor modules (5 = 20 m, a little inside the fog). It spots any player in
 *  that range with nothing solid in the way: walls and closed shutters block its view, glass and railings do not.
 *  Once it is chasing it sees a module and a half further, so a player on the edge of its sight is not lost at once. */
export const MONSTER_SIGHT_TILES = 5

/** Seconds it stands and screams after noticing a player, before it runs. 0 skips the scream. */
export const MONSTER_NOTICE_PAUSE = 1

/** A player this close to a monster (metres, on the same floor) is killed and sent back to the base room. */
export const MONSTER_KILL_RADIUS = 2

/** Monsters further away than this are not drawn. Keep it beyond the fog distance. */
export const MONSTER_HIDE_DISTANCE = 36

/** Seconds the screen stays black after a kill. 0 turns the blackout off. */
export const DEATH_FADE_SECONDS = 1.5

/**
 * Strangeness: the mall is an ordinary dead mall near the base room and drifts further from ordinary with every step away
 * from it. One number per module, 0 at the base room door rising to 1 at the far end, turns several dials at once: fewer
 * props on the concourse, emptier rooms, more shops shuttered. STRANGENESS scales the whole effect (0 turns it off, 1 is
 * full). STRANGE_START is how many modules (4 m each) you walk from the door before anything changes.
 */
export const STRANGENESS = 1
export const STRANGE_START = 6

/**
 * How liminal the mall is from the first step: empty floors and shut shops. Set on 23 Nov 2026 after Matt said the
 * mall had gone the wrong way and needed "more space and closed". All three are 0 to 1.
 *
 * ROOM_STOCK: how much of its furniture and stock a place keeps. 1 is a fully fitted room, 0.5 leaves about half.
 * SHUT_NEAR and SHUT_FAR: the share of ordinary shops with the shutter down for good, by the base room door and at
 * the far end of the mall. The big places (cinema, pool, food court and so on) are never shuttered.
 * CONCOURSE_STOCK: how much loose furniture stands on the concourse (benches, bins, planters, machines, sign stands).
 */
export const ROOM_STOCK = 0.5
/**
 * Abandoned twenty years ago (Matt, 23 Nov 2026: "make every area way more sparse", halls and corridors are fine as
 * they are). Once a place has been fitted out, this share of its loose contents is taken away again, at random:
 * furniture, shelving, machines, fittings. 0 leaves the room as fitted, 0.75 leaves one thing in four.
 * What always stays: the building, floors, ceilings and lights, counters, signs on the walls, and big built-in
 * pieces. Anything standing on or in a piece goes with it (a till with its counter, a pan with its cubicle).
 * Cinema seats go a block at a time. Toilets and stairwells are left alone. The dev library shows places unstripped.
 */
export const ROOM_STRIP = 0.7
export const SHUT_NEAR = 0.4
export const SHUT_FAR = 0.95
export const CONCOURSE_STOCK = 0.4

/**
 * How much of each kind of place a mall gets, by the length of its shop frontage in 4 m modules. Bathrooms: a second
 * set once the frontage reaches this many modules. The others: one for every this many modules of frontage (the
 * unfinished wing always gets one, plus one more for each this many). Lower numbers mean more places and fewer
 * shuttered units. Set on 7 Dec 2026 for the new place list; tune after walking the mall.
 */
export const PLACES_PER_FRONT = { toilets: 160, unfinished_wing: 220, unfinished_room: 30, empty_unit: 45 }

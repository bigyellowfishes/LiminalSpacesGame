// Switches for testing, flipped from the dev menu on screen (DEV_MENU in config.ts).
// They only change this player's own game: nobody else's monsters or doors are affected by the first two.
export const dev = {
  /** The panel is showing. */
  open: false,
  /** Monsters still see and chase this player, but catching them does nothing. */
  invulnerable: false,
  /** Monsters do not notice this player at all. */
  ghost: false,
  /** The body camera lens rim is showing. */
  lens: true,
  /** How many times a monster has caught this player while they could not be killed. */
  spared: 0,
  /** Which fitted-out unit the "next place" button last went to. */
  place: -1,
  /** What has been typed into the seed box. */
  seed: '',
  /** Dev library: which place the picker is showing, as an index into the list of places. */
  pick: 0,
  /** Dev library: the one place that is built in place of the mall, or '' for the whole mall. */
  library: '',
  /** Wall finish test: 0 leaves the mall's own wall colour, 1 to 15 is a line of WALLS in walls.ts. */
  wall: 0,
  /** Plain white light with no sun and no shadows, for judging colours. Off leaves the scene's usual light. */
  flatLight: false
}

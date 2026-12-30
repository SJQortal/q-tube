// When Lite's loading screen has the game (components/BlocksGame.tsx). Until somebody chooses in
// Settings it goes by the node: one that fetches a whole video first makes for a long wait, and has
// it; one that plays a video while it fetches it starts soon, and has not. Pure, so it can be
// tested on its own (scripts/test-wait-game.mjs).

/** `choice`: of Settings, null without one. `loadsWhole`: the node is known to fetch all of a video first. */
export const hasWaitGame = (choice: boolean | null, loadsWhole: boolean): boolean => choice ?? loadsWhole;

/**
 * The choice in settings that were kept. Before format 3 the game was off until it was turned on, and
 * all settings were kept whenever one was changed: off was no choice there.
 */
export function gameChoice(saved: { v?: unknown; waitGame?: unknown }): boolean | null {
  if (typeof saved.waitGame !== 'boolean') return null;
  return saved.waitGame || Number(saved.v ?? 1) >= 3 ? saved.waitGame : null;
}

// Player-relative scale. The campus, terrain, props and baked data are authored in real metres
// and stay untouched; the player, weapons, robots and everything that moves with them are sized
// by K = 1 / SCALE, so buildings, roads and surroundings read SCALE times larger in play.
export const SCALE = 1.5, K = 1 / SCALE;

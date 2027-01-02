// Multiplayer foundation: network limits, FFA rules and validated spawn points shared by the
// Node server and the browser client. Single-player balance stays in src/; nothing here touches it.
export const MP = Object.freeze({
  VERSION: 1,
  NAME: 'saintgits-fps-multiplayer',
  PATH: '/ws',
  HEALTH_PATH: '/health',
  MAX_PLAYERS: 10,
  TICK_RATE: 20,                 // server snapshots per second
  TICK_MS: 50,
  INPUT_HZ: 30,                  // keep a fresh pose available for each 20 Hz snapshot
  PING_INTERVAL_MS: 1000,
  HEARTBEAT_MS: 1000,
  RESUME_MS: 20000,
  STALE_MS: 6000,
  NAME_MAX: 16,
  CODE_LEN: 4,
  MAX_PAYLOAD: 16 * 1024,
  MAX_ROOMS: 500,
});

export const FFA = Object.freeze({
  id: 'ffa',
  name: 'Free-for-All',
  maxPlayers: 10,
  minPlayers: 1,                 // the host can start alone to test movement; guests must be ready
  moods: Object.freeze(['morning', 'evening', 'monsoon']),
  defaultMood: 'morning',
  // Ten campus spawn points in three.js world metres. Each was snapped to a walkable nav node,
  // checked against the collision BVH for a standing capsule, and path-connected to the rest.
  // Yaw faces the middle of the campus so nobody spawns staring at a wall.
  spawns: Object.freeze([
    { name: 'Front lawn', x: 121.7, y: -7.33, z: -18.1, yaw: 1.856 },
    { name: 'West lawn', x: 19.7, y: -0.9, z: -60.1, yaw: -2.551 },
    { name: 'Basketball court', x: 40.1, y: -0.14, z: 40.1, yaw: -0.461 },
    { name: 'Volleyball court', x: 169.7, y: -12.2, z: -48.1, yaw: 1.984 },
    { name: 'College ground', x: 179.9, y: -13.56, z: 50.3, yaw: 1.174 },
    { name: 'Applied Sciences', x: 123.5, y: -11.6, z: 95.9, yaw: 0.585 },
    { name: 'Library front', x: -4.3, y: -1.71, z: 89.9, yaw: -0.621 },
    { name: 'Hostel lawn', x: -30.1, y: 0.3, z: -139.9, yaw: -2.569 },
    { name: 'Workshop yard', x: 23.9, y: -13.2, z: 160.1, yaw: -0.222 },
    { name: 'Quad', x: 55.1, y: -1.17, z: 8.3, yaw: -0.533 },
  ].map(Object.freeze)),

  // Fourteen weapon chests in three.js world metres, each snapped to walkable ground. Every
  // match gives each chest exactly one random gun (the server rolls it and reveals it on open).
  chests: Object.freeze([
    { id: 'c0', name: 'Front lawn', x: 88.1, y: -4.592, z: -24.1 },
    { id: 'c1', name: 'West lawn', x: 16.7, y: 0, z: -9.1 },
    { id: 'c2', name: 'Amphitheatre', x: -7.9, y: 0.75, z: -10.9 },
    { id: 'c3', name: 'CLC Terrace', x: -37.9, y: 4.9, z: 29.9 },
    { id: 'c4', name: 'CLC lawn', x: -48.1, y: 17.7, z: -7.3 },
    { id: 'c5', name: 'Workshop north', x: 10.1, y: -12.95, z: 151.7 },
    { id: 'c6', name: 'Workshop south', x: 52.1, y: -13.416, z: 146.3 },
    { id: 'c7', name: 'Applied Sciences', x: 105.5, y: -11.6, z: 109.1 },
    { id: 'c8', name: 'Admin block', x: 133.1, y: -7.89, z: -7.9 },
    { id: 'c9', name: 'College ground north', x: 139.1, y: -11.55, z: -61.9 },
    { id: 'c10', name: 'College ground west', x: 169.7, y: -13.125, z: 20.3 },
    { id: 'c11', name: 'Basketball court', x: 56.9, y: -2.601, z: -51.1 },
    { id: 'c12', name: 'Hostel lawn', x: -24.1, y: 0.075, z: -111.7 },
    { id: 'c13', name: 'Main gate', x: 13.7, y: -4.866, z: 106.1 },
  ].map(Object.freeze)),

  // ---- Stage 4 combat rules (server-authoritative; the client may not change these) ----
  killLimit: 30,            // first player to reach this many kills wins the match
  timeLimit: 600,           // seconds; standings decide the winner when the clock expires
  health: 100,
  carryLimit: 2,            // guns a player may carry at once (the pistol counts); extras require a swap
  respawnMs: 3000,          // dead players wait this long before respawning
  protectMs: 2000,          // spawn protection: no damage dealt or taken
  hsMult: 1.5,              // headshot damage multiplier
  rewindMaxMs: 200,         // lag compensation clamps the rewind to this window
  rewindRejectMs: 300,      // shots older than this are rejected outright
  histMs: 700,              // per-player position history kept for rewinding
  fireRateMax: 40,          // fire packets per second per player (legitimate peak ~11.5)
  fireBurst: 60,            // fire token-bucket burst
});

// Playable area: matches Player BOUND in src/player.js (map y in [-202, 202] becomes world z in [-202, 202]).
export const WORLD = Object.freeze({ x0: -108, x1: 212, z0: -202, z1: 202, yMin: -60, yMax: 300 });

// Standing eye height (1.64 * K, K = 1 / 1.5). Only used as the initial snapshot value before a
// client's first input packet arrives; after that the client's own eye value is relayed.
export const STAND_EYE = 1.64 * 2 / 3;

export const LIMITS = Object.freeze({
  MAX_H_SPEED: 14,               // generous ceiling for sprint 4.73 / slide 6.53 m/s
  MAX_VY: 30,
  MIN_STEP: 2,                   // metres always allowed between two accepted packets
  STEP_SLACK: 1.5,               // extra metres on top of MAX_H_SPEED * dt
  STATE_MIN_MS: 20,              // at most 50 state packets per second per player
  MAX_DT_MS: 500,                // distance check allowance caps out after a long stall
  MSG_RATE: 300,                 // control messages per second per connection
  MSG_BURST: 600,
  ROOM_IDLE_MS: 30 * 60 * 1000,
  CLOCK_SAMPLES: 6,
});

// The free-for-all "mode": no enemies, no objectives — the round runs as long as the room does.
// It satisfies the same interface the loop and HUD expect from RelayRun/HoldOut/Walk
// (id, update, stats) so the single-player pipeline keeps driving the match untouched.
// Combat itself is server-authoritative (see src/mp/session.js); this class only owns the
// mode's HUD label and its end-of-match stats rows.
import { FFA } from '../../shared/config.js';

export class MpMatch {
  constructor(G, info = {}) {
    this.G = G; this.id = 'ffa'; this.info = info; this.t = 0;
    G.hud.target(null);
    G.hud.score(null);
    G.hud.objective('Free-for-all', `${info.players?.length || 1} in room ${info.room || '—'} · first to ${FFA.killLimit} kills`);
    G.audio.level = 0;
  }
  update(dt) { this.t += dt; this.G.audio.level = 0; }
  stats() {
    const t = Math.round(this.t);
    return [
      ['Room', this.info.room || '—'],
      ['Players', String(this.info.players?.length || 1)],
      ['Time', `${(t / 60) | 0}:${String(t % 60).padStart(2, '0')}`],
    ];
  }
}

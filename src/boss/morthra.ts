// Morthra — Gardienne des Cryptes : la faux et les âmes (téléportation, crânes qui vous suivent, tombes, rappel)
import { audio } from '../audio';
import { BOSS_AI } from '../balance';
import { TAU, angleTo, rand } from '../math';
import type { BulletOpts } from '../types';
import { A, Boss, type Gen, type PatternDef } from './base';

const MO = BOSS_AI.guardians[0];
export class Morthra extends Boss {
  name = 'Morthra';
  title = 'Gardienne des Cryptes';
  feminine = true;
  protected shotColor = '#c58cff';
  protected shotShape: BulletOpts['shape'] = 'skull';
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 0, s, tier); }

  protected patterns(): PatternDef[] {
    return [
      { id: 'reap', w: MO.w.reap, range: 'near', run: () => this.reap() },
      { id: 'blink', w: MO.w.blink, range: 'far', run: () => this.blink() },
      { id: 'souls', w: MO.w.souls, range: 'far', run: () => this.souls() },
      { id: 'graves', w: MO.w.graves, range: 'far', run: () => this.graves() },
      { id: 'summon', w: MO.w.summon, run: () => this.summonPattern() },
      { id: 'recall', w: MO.w.recall, p2: true, run: () => this.recall() },
    ];
  }

  private *reap(): Gen {
    const g = this.g;
    const R = MO.reap;
    const reps = this.ph(R.reps);
    for (let i = 0; i < reps; i++) {
      yield* this.during(R.approach * this.k, (dt) => {
        this.face = this.angP();
        if (this.distP() > R.closeIn) this.stepTo(g.player.x, g.player.y, R.stepSpeed, dt);
      });
      this.face = this.angP();
      const d = R.windup * this.k;
      this.raise = 1;
      g.zone('cone', this.x, this.y, R.coneR, { ang: this.face, w: R.coneW, delay: d, dmg: A.reap.dmg, color: '190,90,255', follow: this, by: this.name, onBoom: () => { audio.play('swingHeavy'); g.shake(6, 0.15); } });
      yield d;
      this.raise = -1;
      yield R.recover * this.k;
      this.raise = 0;
    }
  }

  private *blink(): Gen {
    const g = this.g;
    const B = MO.blink;
    const n = this.ph(B.reps);
    for (let i = 0; i < n; i++) {
      audio.play('doom', 0.5);
      yield* this.during(B.vanish, (dt) => { this.hidden = Math.min(1, this.hidden + dt / B.vanish); });
      const p = g.player;
      for (let k = 0; k < 14; k++) {
        const a = p.facing + Math.PI + (k ? rand(-B.behindSpread, B.behindSpread) : 0);
        const tx = p.x + Math.cos(a) * B.behind;
        const ty = p.y + Math.sin(a) * B.behind;
        if (g.room!.isFree(tx, ty, this.r)) { this.x = tx; this.y = ty; break; }
      }
      g.fx.burst(this.x, this.y - 40, 24, '#b56cff', 260, 3, 0.5);
      this.face = this.angP();
      this.raise = 1;
      const d = B.windup * this.k;
      g.zone('cone', this.x, this.y, B.coneR, { ang: this.face, w: B.coneW, delay: d, dmg: A.blinkSlash.dmg, color: '190,90,255', follow: this, by: this.name, onBoom: () => audio.play('swingHeavy') });
      yield* this.during(B.appear, (dt) => { this.hidden = Math.max(0, this.hidden - dt / B.appear); });
      this.hidden = 0;
      yield Math.max(0.05, d - B.appear);
      this.raise = -1;
      yield B.recover * this.k;
      this.raise = 0;
    }
  }

  /** A fan of homing skulls, aimed where the player is heading; phase 2 sends a second, tighter fan. */
  private *souls(): Gen {
    const g = this.g;
    const S = MO.souls;
    const n = this.ph(S.skulls);
    const volleys = this.ph(S.volleys);
    this.raise = 1;
    for (let v = 0; v < volleys; v++) {
      const base = this.lead(this.x, this.y - 60, S.speed, S.lead);
      const spread = S.spread[Math.min(v, S.spread.length - 1)];
      for (let i = 0; i < n; i++) {
        const a = base + (i - (n - 1) / 2) * spread;
        g.addBullet(this.x, this.y - 60, a, S.speed, A.souls.dmg, '#c58cff', S.r, { turn: S.turn, life: S.life, shape: 'skull' });
        audio.play('shoot');
        yield S.gap;
      }
      yield S.between * this.k;
    }
    this.raise = 0;
    yield S.end;
  }

  private *graves(): Gen {
    const g = this.g;
    const G = MO.graves;
    const boom = (x: number, y: number) => () => {
      g.fx.burst(x, y, 12, '#efe6d0', 260, 3, 0.5, 'shard', false);
      for (let i = 0; i < 4; i++) g.fx.particle({ x: x + rand(-25, 25), y, vy: -220, color: '#e8dcc4', size: 4, life: 0.4, kind: 'shard', glow: false });
    };
    if (this.phase === 2) {
      for (let i = 0; i < G.ring; i++) {
        const a = (i / G.ring) * TAU;
        const x = this.x + Math.cos(a) * G.ringDist;
        const y = this.y + Math.sin(a) * G.ringDist;
        g.zone('circle', x, y, G.ringR, { delay: G.ringDelay, dmg: A.graves.dmg, color: '215,200,255', by: this.name, onBoom: boom(x, y) });
      }
    }
    this.raise = 1;
    const count = this.ph(G.count);
    for (let i = 0; i < count; i++) {
      // alternate between the player's spot and where they are running to
      const { x, y } = this.predict(G.lead[i % 2]);
      g.zone('circle', x, y, G.r, { delay: G.delay, dmg: A.graves.dmg, color: '215,200,255', by: this.name, onBoom: boom(x, y) });
      yield G.gap * this.k;
    }
    this.raise = 0;
    yield G.end;
  }

  /** Rings of skulls fly out and hang in the air, then all of them come back to her: every ring is crossed twice. */
  private *recall(): Gen {
    const g = this.g;
    const S = MO.recall;
    const ox = this.x;
    const oy = this.y - 40;
    const color = '192,112,255';
    const far = S.out * S.speed;
    this.raise = 1;
    audio.play('charge');
    for (let b = 0; b < S.rings; b++) {
      const angs = Array.from({ length: S.n }, (_, i) => ((i + b * S.twist) / S.n) * TAU);
      const wait = b ? S.gap : S.warn * this.k;
      this.warnBurst(ox, oy, angs, wait, color);
      yield wait;
      let called = false;
      for (const a of angs) {
        g.addBullet(ox, oy, a, S.speed, A.recall.dmg, '#c58cff', S.r, {
          shape: 'skull', life: S.out + S.hover + far / S.back,
          step: (q) => {
            const age = q.age ?? 0;
            if (age < S.out) return;
            if (!called) { called = true; g.rays(ox, oy, angs, { inner: 40, len: far - 20, w: 4, delay: S.hover, color }); audio.play('doom', 0.4); }
            const back = angleTo(q.x, q.y, ox, oy);
            const v = age < S.out + S.hover ? 0 : S.back;
            q.vx = Math.cos(back) * v;
            q.vy = Math.sin(back) * v;
          },
        });
      }
      g.fx.ring(ox, oy, 20, 90, '#c070ff', 0.3, 6);
      audio.play('shoot');
    }
    yield S.end;
    this.raise = 0;
  }

}

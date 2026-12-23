// Vulkar — Colosse de Braise : le poids et la lave (bonds, météores, vagues à brèche, souffle, onde qui parcourt le sol)
import { audio } from '../audio';
import { BOSS_AI } from '../balance';
import { TAU, angleDiff, clamp, rand } from '../math';
import type { BulletOpts } from '../types';
import { Boss, V, pickIn, type Gen, type PatternDef } from './base';

const VU = BOSS_AI.guardians[1];
export class Vulkar extends Boss {
  name = 'Vulkar';
  title = 'Colosse de Braise';
  protected shotColor = '#ff8030';
  protected shotShape: BulletOpts['shape'] = 'fire';
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 1, s, tier); }

  protected patterns(): PatternDef[] {
    return [
      { id: 'leap', w: VU.w.leap, range: 'far', run: () => this.leap() },
      { id: 'meteors', w: VU.w.meteors, range: 'far', run: () => this.meteors() },
      { id: 'wave', w: VU.w.wave, run: () => this.lavaWave() },
      { id: 'breath', w: VU.w.breath, range: 'near', run: () => this.breath() },
      { id: 'quake', w: VU.w.quake, p2: true, run: () => this.quake() },
    ];
  }

  private *leap(): Gen {
    const g = this.g;
    const L = VU.leap;
    const n = this.ph(L.reps);
    for (let i = 0; i < n; i++) {
      const T = L.time * this.k;
      // lands ahead of a running player
      const { x: tx, y: ty } = this.predict(T * L.lead);
      const sx = this.x;
      const sy = this.y;
      g.zone('circle', tx, ty, L.r, { delay: T, dmg: V.leap.dmg, color: '255,60,20', by: this.name });
      const fire = Array.from({ length: L.fire }, (_, j) => (j / L.fire) * TAU);
      this.warnBurst(tx, ty, fire, T, '255,128,48', this.r * 0.5);
      audio.play('swingHeavy');
      this.raise = 1;
      yield* this.during(T, (_dt, e) => {
        const t = Math.min(1, e / T);
        this.x = sx + (tx - sx) * t;
        this.y = sy + (ty - sy) * t;
        this.airborne = 1;
        this.airH = Math.sin(t * Math.PI) * 170;
      });
      this.airborne = 0;
      this.airH = 0;
      this.raise = 0;
      g.fx.burst(this.x, this.y, 40, '#b09070', 400, 7, 0.7, 'smoke', false);
      g.shake(14, 0.35);
      audio.play('slam');
      for (const a of fire) g.addBullet(this.x, this.y, a, L.fireSpeed, V.leapFire.dmg, '#ff8030', L.fireR, { shape: 'fire' });
      g.addPool(this.x, this.y, L.poolR, L.poolLife, V.leapPool.dmg, '#ff5a10');
      yield L.recover * this.k;
    }
  }

  private *meteors(): Gen {
    const g = this.g;
    const room = g.room!;
    const M = VU.meteors;
    audio.play('roar', 0.5);
    this.raise = 1;
    const n = this.ph(M.count);
    for (let i = 0; i < n; i++) {
      const d = pickIn(M.fall);
      // one meteor in aimedEvery falls where the player will be when it lands
      const aimed = i % M.aimedEvery === 0;
      const c = aimed ? this.predict(d * M.lead) : this.g.player;
      const off = aimed ? 0 : pickIn(M.scatter);
      const a = rand(0, TAU);
      const tx = clamp(c.x + Math.cos(a) * off, 40, room.w - 40);
      const ty = clamp(c.y + Math.sin(a) * off, 40, room.h - 40);
      g.lob(tx + 200, ty - 760, tx, ty, d, '#ff7a2a', 0, 15);
      g.zone('circle', tx, ty, M.r, { delay: d, dmg: V.meteors.dmg, color: '255,110,30', by: this.name, onBoom: () => g.addPool(tx, ty, M.poolR, M.poolLife, V.meteorPool.dmg, '#ff6a1a') });
      yield M.gap * this.k;
    }
    this.raise = 0;
    yield M.end;
  }

  private *lavaWave(): Gen {
    const g = this.g;
    const W = VU.wave;
    const waves = this.ph(W.waves);
    // the first gap is never where the player stands, the next ones swing across the ring
    let gap = this.angP() + Math.PI * 0.5 * (Math.random() < 0.5 ? 1 : -1) + rand(-W.firstJitter, W.firstJitter);
    for (let w = 0; w < waves; w++) {
      const lanes = Array.from({ length: W.bullets }, (_, j) => (j / W.bullets) * TAU).filter((a) => Math.abs(angleDiff(a, gap)) >= W.gap);
      this.raise = 1;
      this.warnBurst(this.x, this.y, lanes, W.windup, '255,106,26');
      yield W.windup;
      this.raise = -1;
      for (const a of lanes) g.addBullet(this.x, this.y, a, W.speed, V.wave.dmg, '#ff6a1a', W.r, { shape: 'fire' });
      gap += Math.PI * pickIn(W.swing) * (Math.random() < 0.5 ? 1 : -1);
      g.fx.ring(this.x, this.y, 20, 140, '#ffb070', 0.4, 10);
      g.shake(7, 0.2);
      audio.play('slam');
      yield W.between * this.k;
    }
    this.raise = 0;
    yield W.end;
  }

  private *breath(): Gen {
    const g = this.g;
    const B = VU.breath;
    this.face = this.angP();
    g.zone('cone', this.x, this.y, B.coneR, { ang: this.face, w: B.coneW, delay: B.windup * this.k, dmg: 0, color: '255,150,40', follow: this });
    yield B.windup * this.k;
    let emit = 0;
    yield* this.during(B.time, (dt) => {
      this.face += clamp(angleDiff(this.face, this.angP()), -B.turnRate * dt, B.turnRate * dt);
      emit -= dt;
      if (emit <= 0) {
        emit = B.every;
        const a = this.face + rand(-B.jitter, B.jitter);
        g.addBullet(this.x + Math.cos(this.face) * 40, this.y - 20 + Math.sin(this.face) * 30, a, pickIn(B.speed), V.breath.dmg, '#ffa030', B.r, { life: B.life, shape: 'fire' });
      }
      if (Math.random() < 0.15) audio.play('burn', 0.5);
    });
    yield B.end;
  }

  /** The ground bursts ring after ring, away from him then back: safety is where it has just burst. */
  private *quake(): Gen {
    const g = this.g;
    const Q = VU.quake;
    const x = this.x;
    const y = this.y;
    const step = Q.step * this.k;
    const warn = Q.warn * this.k;
    for (const back of [false, true]) {
      this.raise = 1;
      audio.play('charge', 0.6);
      for (let i = 0; i < Q.bands; i++) {
        const band = back ? Q.bands - 1 - i : i;
        g.zone('ring', x, y, (band + 1) * Q.width, {
          inner: band * Q.width, delay: warn, dmg: V.quake.dmg, color: '255,90,30', by: this.name,
          onBoom: () => {
            g.shake(6, 0.15);
            audio.play('slam', 0.5);
            for (let k = 0; k < 10; k++) {
              const a = rand(0, TAU);
              const d = (band + rand(0.2, 0.8)) * Q.width;
              g.fx.burst(x + Math.cos(a) * d, y + Math.sin(a) * d, 2, '#b06a40', 160, 5, 0.5, 'smoke', false);
            }
          },
        });
        yield step;
      }
      this.raise = -1;
      yield Math.max(0, warn - step) + Q.between * this.k;
    }
    this.raise = 0;
    yield Q.end;
  }

}

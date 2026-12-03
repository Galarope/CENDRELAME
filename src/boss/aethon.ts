// Aethon — le Souverain Déchu : lames spectrales, rayons, jugement, ruées
import { audio } from '../audio';
import { BOSS_AI } from '../balance';
import { TAU, angleTo, rand, randInt } from '../math';
import type { BulletOpts } from '../types';
import { Ae, Boss, type Gen, type PatternDef } from './base';

const AE = BOSS_AI.guardians[4];
export class Aethon extends Boss {
  name = 'Aethon';
  title = 'le Souverain Déchu';
  protected shotColor = '#ffe9a0';
  protected shotShape: BulletOpts['shape'] = 'blade';
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 4, s, tier); }

  protected patterns(): PatternDef[] {
    return [
      { id: 'blades', w: AE.w.blades, range: 'far', run: () => this.blades() },
      { id: 'beams', w: AE.w.beams, run: () => this.beams() },
      { id: 'judgment', w: AE.w.judgment, run: () => this.judgment() },
      { id: 'dash', w: AE.w.dash, range: 'far', run: () => this.dashSlash() },
      { id: 'halo', w: AE.w.halo, range: 'near', run: () => this.halo() },
      { id: 'summon', w: AE.w.summon, p2: true, run: () => this.summonPattern() },
    ];
  }

  private *blades(): Gen {
    const g = this.g;
    const B = AE.blades;
    const n = this.ph(B.count);
    const p = g.player;
    const rot = rand(0, TAU);
    this.raise = 1;
    audio.play('charge');
    for (let i = 0; i < n; i++) {
      const a = rot + (i / n) * TAU;
      const bx = p.x + Math.cos(a) * B.dist;
      const by = p.y + Math.sin(a) * B.dist;
      if (!g.room!.isFree(bx, by, 6)) continue;
      // half the blades aim ahead of the player: running in a straight line no longer dodges them all
      g.addBullet(bx, by, 0, 0, Ae.blades.dmg, '#ffe9a0', B.r, { delay: B.delay * this.k + i * B.stagger, launch: B.launch, lead: i % 2 ? B.lead : 0, shape: 'blade', life: B.life });
      g.fx.burst(bx, by, 5, '#fff2c0', 120, 2, 0.4);
    }
    yield B.windup;
    this.raise = 0;
    yield B.end;
  }

  private *beams(): Gen {
    const g = this.g;
    const B = AE.beams;
    const lines = this.ph(B.lines);
    const reps = this.ph(B.reps);
    let base = this.angP();
    this.raise = 1;
    for (let r = 0; r < reps; r++) {
      for (let i = 0; i < lines; i++) {
        g.zone('line', this.x, this.y, B.length, { ang: base + (i * TAU) / lines, w: B.width, delay: B.delay * this.k, dmg: Ae.beams.dmg, color: '255,225,120', by: this.name });
      }
      base += TAU / lines / 2;
      audio.play('charge', 0.5);
      yield B.gap * this.k;
    }
    this.raise = 0;
    yield B.end;
  }

  private *judgment(): Gen {
    const g = this.g;
    const room = g.room!;
    const J = AE.judgment;
    const cell = J.cell;
    const parity0 = randInt(0, 1);
    this.raise = 1;
    for (let pass = 0; pass < J.passes; pass++) {
      const parity = (parity0 + pass) % 2;
      for (let i = 0; i * cell < room.w; i++) {
        for (let j = 0; j * cell < room.h; j++) {
          if ((i + j) % 2 !== parity) continue;
          const cx = (i + 0.5) * cell;
          const cy = (j + 0.5) * cell;
          if (cx > room.w - 20 || cy > room.h - 20) continue;
          g.zone('circle', cx, cy, J.r, {
            delay: J.delay * this.k, dmg: Ae.judgment.dmg, color: '255,240,170', by: this.name,
            onBoom: () => g.fx.beam(cx, cy + 10, -Math.PI / 2, 300, 22, 'rgba(255,240,190,0.75)', 0.4),
          });
        }
      }
      audio.play('charge', 0.7);
      yield J.gap * this.k;
    }
    this.raise = 0;
    yield J.end;
  }

  private *dashSlash(): Gen {
    const g = this.g;
    const D = AE.dash;
    const n = this.ph(D.reps);
    for (let i = 0; i < n; i++) {
      // tracks the player during most of the wind-up, then locks onto where they are heading
      const T = D.aim * this.k;
      this.face = this.angP();
      this.raise = 1;
      // the telegraph follows this.face
      g.addTelegraph({ kind: 'line', x: this.x, y: this.y, r: 640, ang: this.face, w: this.r, t: 0, max: T, color: '255,220,120', follow: this });
      yield* this.during(T, (_dt, e) => {
        if (e > T * D.lockAt) return;
        const q = this.predict(D.lead);
        this.face = angleTo(this.x, this.y, q.x, q.y);
      });
      this.raise = -1;
      const dx = Math.cos(this.face);
      const dy = Math.sin(this.face);
      let hit = false;
      let stopped = false;
      this.hitWall = false;
      audio.play('dash');
      yield* this.during(D.time, (dt) => {
        if (stopped || this.hitWall) { stopped = true; return; }
        this.x += dx * D.speed * dt;
        this.y += dy * D.speed * dt;
        g.fx.particle({ x: this.x + rand(-10, 10), y: this.y - 40 + rand(-20, 20), color: '#fff2c0', size: 3, life: 0.35 });
        if (!hit && this.touchPlayer(g, D.hitPad)) { hit = true; g.damagePlayer(Ae.dash.dmg, this.x, this.y, this.name); }
      });
      this.raise = 0;
      yield D.recover * this.k;
    }
    yield D.end;
  }

  private *halo(): Gen {
    const g = this.g;
    const S = AE.halo;
    let spin = rand(0, TAU);
    let emit = 0;
    this.raise = 1;
    audio.play('charge');
    // where the arms start; the spiral then turns at a steady pace
    const arms = (n: number, a0: number) => Array.from({ length: n }, (_, k) => a0 + (k / n) * TAU);
    this.warnBurst(this.x, this.y - 40, arms(S.arms, spin), S.warn * this.k, '255,63,168');
    if (this.phase === 2) this.warnBurst(this.x, this.y - 40, arms(S.arms2, -spin * S.spin2), S.warn * this.k, '255,176,0');
    yield S.warn * this.k;
    yield* this.during(S.time, (dt) => {
      spin += dt * S.spin;
      emit -= dt;
      if (emit <= 0) {
        emit = S.every;
        for (let k = 0; k < S.arms; k++) g.addBullet(this.x, this.y - 40, spin + (k / S.arms) * TAU, S.speed, Ae.halo.dmg, '#ff3fa8', S.r);
        if (this.phase === 2) for (let k = 0; k < S.arms2; k++) g.addBullet(this.x, this.y - 40, -spin * S.spin2 + (k / S.arms2) * TAU, S.speed2, Ae.halo.dmg, '#ffb000', S.r2);
      }
    });
    this.raise = 0;
    yield S.end;
  }

}

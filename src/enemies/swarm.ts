// Enemies: PETITES CRÉATURES (Ronceau, Sangsue, Phalène, Rejeton informe): a short lunge
import { MOB_AI, MOB_ATK, mobDmg } from '../balance';
import { angleTo, dist } from '../math';
import type { Game } from '../game';
import { Enemy, body } from './base';

type SwarmKind = 'thornling' | 'leech' | 'moth' | 'splitling';
const SWARM: Record<SwarmKind, { name: string; color: string }> = {
  thornling: { name: 'Ronceau', color: '#7ad040' },
  leech: { name: 'Sangsue', color: '#ff5a6a' },
  moth: { name: 'Phalène', color: '#c8b8ff' },
  splitling: { name: 'Rejeton informe', color: '#b47aff' },
};
export class Swarmling extends Enemy {
  kind: SwarmKind;
  name: string;
  private dir = { x: 0, y: 0 };
  private struck = false;
  constructor(kind: SwarmKind, x: number, y: number, s: number, tier: number) {
    super(x, y, ...body(kind, s, tier), tier);
    this.kind = kind;
    this.name = SWARM[kind].name;
    this.applyStats(kind);
    this.spawnColor = SWARM[kind].color;
  }
  think(dt: number, g: Game) {
    const p = g.player;
    const A = MOB_AI[this.kind];
    switch (this.state) {
      case 'chase':
        this.face = angleTo(this.x, this.y, p.x, p.y);
        // a fluttering, uneven approach
        this.moveToward(p.x, p.y, this.speed * (0.8 + Math.sin(this.anim * 7) * 0.25), dt);
        if (dist(this.x, this.y, p.x, p.y) < A.reach) {
          this.state = 'windup';
          this.st = A.windup;
          this.dir = { x: Math.cos(this.face), y: Math.sin(this.face) };
          this.lungeWarn(g, A.lungeSpeed, A.lunge, A.hitPad, '255,70,70');
        }
        break;
      case 'windup':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'lunge'; this.st = A.lunge; this.struck = false; }
        break;
      case 'lunge':
        this.st -= dt;
        this.x += this.dir.x * A.lungeSpeed * dt;
        this.y += this.dir.y * A.lungeSpeed * dt;
        if (!this.struck && this.touchPlayer(g, A.hitPad)) { this.struck = true; g.damagePlayer(mobDmg(MOB_ATK[this.kind].bite, this.tier), this.x, this.y, this.name); }
        if (this.st <= 0) { this.state = 'recover'; this.st = A.recover; }
        break;
      case 'recover':
        this.st -= dt;
        if (this.st <= 0) this.state = 'chase';
        break;
    }
  }
}

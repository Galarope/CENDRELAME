import { options } from './options';

export type Action = 'up' | 'down' | 'left' | 'right' | 'dash' | 'attack' | 'special' | 'cast' | 'interact' | 'pause';

/** Actions the player can rebind, with their names and default key labels. */
export const ACTIONS: { id: Action; name: string; def: string }[] = [
  { id: 'up', name: 'Haut', def: 'Z / W' },
  { id: 'down', name: 'Bas', def: 'S' },
  { id: 'left', name: 'Gauche', def: 'Q / A' },
  { id: 'right', name: 'Droite', def: 'D' },
  { id: 'attack', name: 'Attaque', def: 'J' },
  { id: 'special', name: 'Attaque puissante', def: 'K' },
  { id: 'cast', name: 'Sort', def: 'E' },
  { id: 'dash', name: 'Ruée', def: 'Espace' },
  { id: 'interact', name: 'Interagir', def: 'F' },
  { id: 'pause', name: 'Arsenal / Pause', def: 'Échap' },
];

/** Label of the key currently bound to an action (custom key, or the default one). */
export function keyLabel(a: Action): string {
  return options.keys[a]?.label ?? ACTIONS.find((x) => x.id === a)!.def;
}

/** Movement keys as one label: « ZQSD / WASD » unless the player rebound them. */
export function moveKeysLabel(): string {
  const dirs: Action[] = ['up', 'left', 'down', 'right'];
  return dirs.some((a) => options.keys[a]) ? dirs.map((a) => keyLabel(a)).join(' ') : 'ZQSD / WASD';
}

// Physical key codes: works for both AZERTY (ZQSD) and QWERTY (WASD).
const KEYMAP: Record<Action, string[]> = {
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  dash: ['Space', 'ShiftLeft'],
  attack: ['KeyJ', 'Mouse0'],
  special: ['KeyK', 'Mouse2'],
  cast: ['KeyE', 'KeyL'],
  interact: ['KeyF', 'Enter'],
  pause: ['Escape', 'KeyP', 'Tab'],
};

// Standard gamepad layout.
const PADMAP: Partial<Record<Action, number[]>> = {
  dash: [0, 6], // A, LT
  attack: [2, 7], // X, RT
  special: [3], // Y
  cast: [5, 4], // RB, LB
  interact: [1], // B
  pause: [9], // Start
};

/** Keys of an action: a custom key replaces the default primary key; the others stay. */
function keysFor(a: Action): string[] {
  const custom = options.keys[a];
  return custom ? [custom.code, ...KEYMAP[a].slice(1)] : KEYMAP[a];
}

export class Input {
  private down = new Set<string>();
  private pressedSet = new Set<string>();
  private releasedSet = new Set<string>();
  mouseX = 0;
  mouseY = 0;
  usingPad = false;
  padMove = { x: 0, y: 0 };
  padAim = { x: 0, y: 0 };
  private padPrev: boolean[] = [];
  private padNow: boolean[] = [];
  /** set while rebinding a key: receives the next key pressed */
  onAnyKey: ((code: string, key: string) => void) | null = null;

  constructor(target: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'F3'].includes(e.code)) e.preventDefault();
      if (!this.down.has(e.code)) this.pressedSet.add(e.code);
      this.down.add(e.code);
      this.usingPad = false;
      this.onAnyKey?.(e.code, e.key);
    });
    window.addEventListener('keyup', (e) => {
      this.down.delete(e.code);
      this.releasedSet.add(e.code);
    });
    target.addEventListener('mousemove', (e) => {
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
      this.usingPad = false;
    });
    target.addEventListener('mousedown', (e) => {
      const c = 'Mouse' + e.button;
      if (!this.down.has(c)) this.pressedSet.add(c);
      this.down.add(c);
      this.usingPad = false;
    });
    window.addEventListener('mouseup', (e) => {
      const c = 'Mouse' + e.button;
      this.down.delete(c);
      this.releasedSet.add(c);
    });
    // no browser menu on a right click anywhere (game, or a choice that popped up under the cursor)
    window.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('blur', () => {
      for (const c of this.down) this.releasedSet.add(c);
      this.down.clear();
    });
  }

  pollGamepad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let pad: Gamepad | null = null;
    for (const p of pads) if (p && p.connected) { pad = p; break; }
    this.padPrev = this.padNow;
    this.padNow = [];
    if (!pad) { this.padMove.x = this.padMove.y = 0; return; }
    for (let i = 0; i < pad.buttons.length; i++) this.padNow[i] = pad.buttons[i].pressed;
    const dz = (v: number) => (Math.abs(v) < 0.2 ? 0 : v);
    this.padMove.x = dz(pad.axes[0] ?? 0);
    this.padMove.y = dz(pad.axes[1] ?? 0);
    this.padAim.x = dz(pad.axes[2] ?? 0);
    this.padAim.y = dz(pad.axes[3] ?? 0);
    // d-pad
    if (this.padNow[12]) this.padMove.y = -1;
    if (this.padNow[13]) this.padMove.y = 1;
    if (this.padNow[14]) this.padMove.x = -1;
    if (this.padNow[15]) this.padMove.x = 1;
    const any = this.padNow.some((b) => b) || this.padMove.x !== 0 || this.padMove.y !== 0 || this.padAim.x !== 0 || this.padAim.y !== 0;
    if (any) this.usingPad = true;
  }

  private padBtn(a: Action, mode: 'down' | 'pressed' | 'released'): boolean {
    const btns = PADMAP[a];
    if (!btns) return false;
    for (const b of btns) {
      const now = !!this.padNow[b];
      const prev = !!this.padPrev[b];
      if (mode === 'down' && now) return true;
      if (mode === 'pressed' && now && !prev) return true;
      if (mode === 'released' && !now && prev) return true;
    }
    return false;
  }

  isDown(a: Action): boolean {
    return keysFor(a).some((c) => this.down.has(c)) || this.padBtn(a, 'down');
  }
  pressed(a: Action): boolean {
    return keysFor(a).some((c) => this.pressedSet.has(c)) || this.padBtn(a, 'pressed');
  }
  released(a: Action): boolean {
    return keysFor(a).some((c) => this.releasedSet.has(c)) || this.padBtn(a, 'released');
  }
  keyPressed(code: string): boolean {
    return this.pressedSet.has(code);
  }

  moveVector(): { x: number; y: number } {
    let x = 0;
    let y = 0;
    if (this.isDown('left')) x -= 1;
    if (this.isDown('right')) x += 1;
    if (this.isDown('up')) y -= 1;
    if (this.isDown('down')) y += 1;
    x += this.padMove.x;
    y += this.padMove.y;
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    return { x, y };
  }

  endFrame() {
    this.pressedSet.clear();
    this.releasedSet.clear();
  }
}

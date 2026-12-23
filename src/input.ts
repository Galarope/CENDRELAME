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

/** Menus: how far the stick must lean to move the focus, then how long until it moves again while held (s). */
const NAV = { on: 0.55, off: 0.35, first: 0.4, repeat: 0.14 } as const;

/** Keys of an action: a custom key replaces the default primary key; the others stay. */
function keysFor(a: Action): string[] {
  const custom = options.keys[a];
  return custom ? [custom.code, ...KEYMAP[a].slice(1)] : KEYMAP[a];
}

/**
 * Two kinds of key edges: the frame ones (keyPressed: menus, shortcuts), cleared after every
 * displayed frame, and the step ones (pressed / released: game actions), kept until a game step
 * reads them. The game runs at a fixed step: a frame can hold several steps, or none.
 */
export class Input {
  private down = new Set<string>();
  private pressedSet = new Set<string>();
  private stepPressed = new Set<string>();
  private stepReleased = new Set<string>();
  mouseX = 0;
  mouseY = 0;
  usingPad = false;
  padMove = { x: 0, y: 0 };
  padAim = { x: 0, y: 0 };
  private padNow: boolean[] = [];
  /** gamepad buttons pressed during this displayed frame (menus) */
  private padFramePressed = new Set<number>();
  /** menu move asked by the stick or the d-pad during this displayed frame */
  padNav = { x: 0, y: 0 };
  private navDir = '';
  private navWait = 0;
  /** gamepad buttons pressed / released since the last game step */
  private padStepPressed = new Set<number>();
  private padStepReleased = new Set<number>();
  /** set while rebinding a key: receives the next key pressed */
  onAnyKey: ((code: string, key: string) => void) | null = null;

  constructor(target: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'F3'].includes(e.code)) e.preventDefault();
      if (!this.down.has(e.code)) { this.pressedSet.add(e.code); this.stepPressed.add(e.code); }
      this.down.add(e.code);
      this.usingPad = false;
      this.onAnyKey?.(e.code, e.key);
    });
    window.addEventListener('keyup', (e) => {
      this.down.delete(e.code);
      this.stepReleased.add(e.code);
    });
    target.addEventListener('mousemove', (e) => {
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
      this.usingPad = false;
    });
    target.addEventListener('mousedown', (e) => {
      const c = 'Mouse' + e.button;
      if (!this.down.has(c)) { this.pressedSet.add(c); this.stepPressed.add(c); }
      this.down.add(c);
      this.usingPad = false;
    });
    window.addEventListener('mouseup', (e) => {
      const c = 'Mouse' + e.button;
      this.down.delete(c);
      this.stepReleased.add(c);
    });
    // no browser menu on a right click anywhere (game, or a choice that popped up under the cursor)
    window.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('blur', () => {
      for (const c of this.down) this.stepReleased.add(c);
      this.down.clear();
    });
  }

  /** Once per displayed frame; `menu`: a menu is open. */
  pollGamepad(elapsed: number, menu: boolean) {
    this.readGamepad();
    this.readNav(elapsed, menu);
  }

  /**
   * Turns the stick (or the d-pad) into menu moves: one when it leans, then more while it is held.
   * A direction already held when the menu opens does nothing until it is released.
   */
  private readNav(elapsed: number, menu: boolean) {
    const { x, y } = this.padMove;
    const lean = Math.max(Math.abs(x), Math.abs(y));
    this.padNav.x = this.padNav.y = 0;
    const dir = lean < (this.navDir ? NAV.off : NAV.on) ? '' : Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : y < 0 ? 'up' : 'down';
    this.navWait -= elapsed;
    const fresh = dir !== this.navDir;
    this.navDir = dir;
    if (!menu) { this.navWait = Infinity; return; }
    if (!dir || (!fresh && this.navWait > 0)) return;
    this.navWait = fresh ? NAV.first : NAV.repeat;
    this.padNav.x = dir === 'left' ? -1 : dir === 'right' ? 1 : 0;
    this.padNav.y = dir === 'up' ? -1 : dir === 'down' ? 1 : 0;
  }

  private readGamepad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let pad: Gamepad | null = null;
    for (const p of pads) if (p && p.connected) { pad = p; break; }
    const prev = this.padNow;
    this.padNow = [];
    if (pad) for (let i = 0; i < pad.buttons.length; i++) this.padNow[i] = pad.buttons[i].pressed;
    for (let i = 0; i < Math.max(prev.length, this.padNow.length); i++) {
      if (this.padNow[i] && !prev[i]) { this.padStepPressed.add(i); this.padFramePressed.add(i); }
      if (!this.padNow[i] && prev[i]) this.padStepReleased.add(i);
    }
    if (!pad) { this.padMove.x = this.padMove.y = 0; return; }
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
      if (mode === 'down' && this.padNow[b]) return true;
      if (mode === 'pressed' && this.padStepPressed.has(b)) return true;
      if (mode === 'released' && this.padStepReleased.has(b)) return true;
    }
    return false;
  }

  isDown(a: Action): boolean {
    return keysFor(a).some((c) => this.down.has(c)) || this.padBtn(a, 'down');
  }
  /** Game action: pressed since the last game step. */
  pressed(a: Action): boolean {
    return keysFor(a).some((c) => this.stepPressed.has(c)) || this.padBtn(a, 'pressed');
  }
  released(a: Action): boolean {
    return keysFor(a).some((c) => this.stepReleased.has(c)) || this.padBtn(a, 'released');
  }
  /** Menus and shortcuts: pressed during this displayed frame. */
  keyPressed(code: string): boolean {
    return this.pressedSet.has(code);
  }

  /** Menus: gamepad button pressed during this displayed frame (a button already held does not count). */
  padPressed(i: number): boolean {
    return this.padFramePressed.has(i);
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

  /** After a game step: its actions are used. */
  endStep() {
    this.stepPressed.clear();
    this.stepReleased.clear();
    this.padStepPressed.clear();
    this.padStepReleased.clear();
  }

  /** After a displayed frame. */
  endFrame() {
    this.pressedSet.clear();
    this.padFramePressed.clear();
  }
}

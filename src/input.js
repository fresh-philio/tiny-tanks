import { clamp, angleDiff } from './math.js';

// Collects input from keyboard/mouse (desktop) and on-screen controls (touch).
// Output of poll(): { moveX, moveZ, aimAngle|null, fire }
export class Input {
  constructor({ canvas, renderer, touchRoot }) {
    this.canvas = canvas;
    this.renderer = renderer;
    this.keys = new Set();
    this.mouse = { x: 0, y: 0, has: false, down: false };
    this.touchMode = false;
    this.enabled = false;

    // touch state
    this.dpad = { id: null, x: 0, z: 0 };
    this.aim = { id: null, angle: null };
    this.fireBtn = { id: null };
    this.fireUntil = 0;
    this.zone = 0.45;
    this.gameplay = false; // true while a round is running (keeps Enter from clicking focused buttons)
    this.aim2p = 'follow'; // two-player aiming: 'follow' = turret follows driving direction, 'rotate' = keys turn the turret

    this.onPause = () => {};

    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      if (this.gameplay && e.key === 'Enter') e.preventDefault();
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      if (k === 'escape' || k === 'p') this.onPause();
      this.keys.add(k);
      if (k === ' ') this.mouse.down = true;
    });
    window.addEventListener('keyup', (e) => {
      const k = e.key.toLowerCase();
      this.keys.delete(k);
      if (k === ' ') this.mouse.down = false;
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouse.down = false;
    });

    canvas.addEventListener('mousemove', (e) => {
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
      this.mouse.has = true;
    });
    canvas.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
      this.mouse.has = true;
      this.mouse.down = true;
    });
    window.addEventListener('mouseup', () => {
      this.mouse.down = false;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this.bindTouch(touchRoot);
  }

  bindTouch(root) {
    this.root = root;
    this.dpadEl = root.querySelector('#dpad');
    this.dpadKnob = root.querySelector('#dpad-knob');
    this.aimEl = root.querySelector('#aimstick');
    this.aimKnob = root.querySelector('#aim-knob');
    this.fireEl = root.querySelector('#fire');

    const stickVec = (el, e) => {
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const rad = r.width / 2;
      let dx = e.clientX - cx;
      let dy = e.clientY - cy;
      const len = Math.hypot(dx, dy);
      return { dx, dy, len, rad, cx, cy };
    };

    const setKnob = (knob, dx, dy, rad) => {
      const len = Math.hypot(dx, dy);
      const k = len > rad * 0.62 ? (rad * 0.62) / len : 1;
      knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    };

    // Drive stick modes (data-controls on #touch):
    //  single: turret follows the drag direction, hull drives in 4 directions.
    //  zone:   like single, but the inner zone only aims (no driving), the outer ring also drives.
    //  fire:   stick only drives (4 directions); aiming/firing is done by the second stick.
    // The hull direction uses hysteresis so it does not flicker at the diagonals.
    const HALF = Math.PI / 2;
    const dpadUpdate = (e) => {
      const { dx, dy, len, rad } = stickVec(this.dpadEl, e);
      setKnob(this.dpadKnob, dx, dy, rad);
      const mode = this.root.dataset.controls;
      const a = Math.atan2(dy, dx);
      const dead = rad * 0.2;
      const driveFrom = mode === 'zone' ? rad * this.zone : dead;
      if (len >= dead && mode !== 'fire') this.aim.angle = a;
      if (len < driveFrom) {
        this.dpad.x = 0;
        this.dpad.z = 0;
        this.dpad.card = null;
        return;
      }
      let c = this.dpad.card;
      if (c == null || Math.abs(angleDiff(a, c * HALF)) > Math.PI * 0.3) c = ((Math.round(a / HALF) % 4) + 4) % 4;
      this.dpad.card = c;
      this.dpad.x = Math.round(Math.cos(c * HALF));
      this.dpad.z = Math.round(Math.sin(c * HALF));
    };
    this.dpadEl.addEventListener('pointerdown', (e) => {
      this.touchMode = true;
      if (this.dpad.id != null) return;
      this.dpad.id = e.pointerId;
      this.dpadEl.setPointerCapture(e.pointerId);
      dpadUpdate(e);
      e.preventDefault();
    });
    this.dpadEl.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.dpad.id) dpadUpdate(e);
    });
    const dpadEnd = (e) => {
      if (e.pointerId !== this.dpad.id) return;
      this.dpad = { id: null, x: 0, z: 0, card: null };
      this.dpadKnob.style.transform = 'translate(0,0)';
    };
    this.dpadEl.addEventListener('pointerup', dpadEnd);
    this.dpadEl.addEventListener('pointercancel', dpadEnd);

    // Aim stick ("fire" mode): free rotation, the shot is released when the finger is lifted.
    // Lifting inside the small centre zone cancels the shot.
    const aimUpdate = (e) => {
      const { dx, dy, len, rad } = stickVec(this.aimEl, e);
      setKnob(this.aimKnob, dx, dy, rad);
      if (len > rad * 0.18) this.aim.angle = Math.atan2(dy, dx);
      this.aim.armed = len > rad * 0.3;
      this.aimEl.classList.toggle('armed', this.aim.armed);
    };
    this.aimEl.addEventListener('pointerdown', (e) => {
      this.touchMode = true;
      if (this.aim.id != null) return;
      this.aim.id = e.pointerId;
      this.aimEl.setPointerCapture(e.pointerId);
      aimUpdate(e);
      e.preventDefault();
    });
    this.aimEl.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.aim.id) aimUpdate(e);
    });
    const aimEnd = (e) => {
      if (e.pointerId !== this.aim.id) return;
      if (e.type === 'pointerup' && this.aim.armed) this.fireUntil = performance.now() + 600;
      this.aim.id = null; // keep last angle
      this.aim.armed = false;
      this.aimEl.classList.remove('armed');
      this.aimKnob.style.transform = 'translate(0,0)';
    };
    this.aimEl.addEventListener('pointerup', aimEnd);
    this.aimEl.addEventListener('pointercancel', aimEnd);

    // Fire button
    this.fireEl.addEventListener('pointerdown', (e) => {
      this.touchMode = true;
      this.fireBtn.id = e.pointerId;
      this.fireEl.setPointerCapture(e.pointerId);
      this.fireEl.classList.add('down');
      e.preventDefault();
    });
    const fireEnd = (e) => {
      if (e.pointerId !== this.fireBtn.id) return;
      this.fireBtn.id = null;
      this.fireEl.classList.remove('down');
    };
    this.fireEl.addEventListener('pointerup', fireEnd);
    this.fireEl.addEventListener('pointercancel', fireEnd);

    for (const el of [this.dpadEl, this.aimEl, this.fireEl]) {
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }

  reset() {
    this.keys.clear();
    this.mouse.down = false;
    this.dpad = { id: null, x: 0, z: 0, card: null };
    this.aim = { id: null, angle: this.aim.angle, armed: false };
    this.aimEl.classList.remove('armed');
    this.fireBtn = { id: null };
    this.fireUntil = 0;
    this.dpadKnob.style.transform = 'translate(0,0)';
    this.aimKnob.style.transform = 'translate(0,0)';
    this.fireEl.classList.remove('down');
  }

  // Keyboard input for one of two local players: P1 = WASD (+ Q/E turret, Space fire),
  // P2 = arrow keys (+ , and . turret, Enter fire).
  pollKeys(pn) {
    const k = this.keys;
    const m =
      pn === 1
        ? { l: 'a', r: 'd', u: 'w', d: 's', tl: 'q', tr: 'e', fire: ' ' }
        : { l: 'arrowleft', r: 'arrowright', u: 'arrowup', d: 'arrowdown', tl: ',', tr: '.', fire: 'enter' };
    let mx = (k.has(m.r) ? 1 : 0) - (k.has(m.l) ? 1 : 0);
    let mz = (k.has(m.d) ? 1 : 0) - (k.has(m.u) ? 1 : 0);
    if (mx && mz) {
      mx *= Math.SQRT1_2;
      mz *= Math.SQRT1_2;
    }
    const out = { moveX: mx, moveZ: mz, aimAngle: null, turretTurn: 0, fire: k.has(m.fire) };
    if (this.aim2p === 'rotate') out.turretTurn = (k.has(m.tr) ? 1 : 0) - (k.has(m.tl) ? 1 : 0);
    else if (mx || mz) out.aimAngle = Math.atan2(mz, mx);
    return out;
  }

  poll(player) {
    let mx = 0;
    let mz = 0;
    const k = this.keys;
    if (k.has('arrowleft') || k.has('a')) mx -= 1;
    if (k.has('arrowright') || k.has('d')) mx += 1;
    if (k.has('arrowup') || k.has('w')) mz -= 1;
    if (k.has('arrowdown') || k.has('s')) mz += 1;
    if (mx && mz) {
      mx *= Math.SQRT1_2;
      mz *= Math.SQRT1_2;
    }
    if (!mx && !mz) {
      mx = this.dpad.x;
      mz = this.dpad.z;
    }

    let aim = null;
    if (this.aim.angle != null && this.touchMode) aim = this.aim.angle;
    if (this.mouse.has && !this.touchMode) {
      const p = this.renderer.screenToGround(this.mouse.x, this.mouse.y);
      if (p) aim = Math.atan2(p.z - player.z, p.x - player.x);
    }
    const fire = this.mouse.down || this.fireBtn.id != null || performance.now() < this.fireUntil;
    return { moveX: mx, moveZ: mz, aimAngle: aim, fire };
  }
}

export function applyTouchLayout(root, s) {
  const scale = clamp(s.scale, 0.7, 1.5);
  root.style.setProperty('--ctl-scale', String(scale));
  root.style.setProperty('--ctl-margin', s.margin + 'px');
  root.style.setProperty('--ctl-gap', s.gap + 'px');
  root.dataset.side = s.stickSide; // 'left' | 'right'
  root.dataset.controls = s.controls; // 'single' | 'zone' | 'fire'
  root.style.setProperty('--zone', String(s.zone));
}

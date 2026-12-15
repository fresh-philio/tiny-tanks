import * as THREE from 'three';
import { CELL } from './level.js';
import { BULLET, VARIANTS } from './config.js';
import { mulberry32 } from './rng.js';
import * as T from './textures.js';

const variantColor = (v) => (VARIANTS[v] || VARIANTS.standard).color;
const PLAYER_COLOR = 0x2f80ed;
const PLAYER2_COLOR = 0xf0508c;
const playerColor = (pn) => (pn === 2 ? PLAYER2_COLOR : PLAYER_COLOR);
const chipCss = (pn) => (pn === 2 ? '#f0508c' : '#2f80ed');
const BLOCK_H = 0.6;
const FLOOR_MARGIN = 40;

const UNIT = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(1, 1, 1, 18);
const SPHERE = new THREE.SphereGeometry(1, 14, 10);
const PLANE = new THREE.PlaneGeometry(1, 1);

function lighten(hex, t) {
  const c = new THREE.Color(hex);
  return c.lerp(new THREE.Color(0xffffff), t).getHex();
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.gl.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xf7edd6);
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.5, 400);
    this.scene.add(new THREE.AmbientLight(0xffffff, 2.45));
    const sun = new THREE.DirectionalLight(0xfff6e6, 1.25);
    sun.position.set(-4, 10, 6);
    this.scene.add(sun);

    const rng = mulberry32(2024);
    this.floorTex = T.woodFloorTexture(rng);
    this.beamTex = T.beamTexture(rng);

    this.levelGroup = new THREE.Group();
    this.dynamic = new THREE.Group();
    this.scene.add(this.levelGroup, this.dynamic);

    this.ents = new Map();
    this.bulletMeshes = new Map();
    this.blockMeshes = new Map();
    this.world = null;
    this.dims = null;
    this.size = { w: 1, h: 1 };
    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.3);

    // particles
    this.particles = [];
    this.particlePool = [];
    const pm = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 160; i++) {
      const m = new THREE.Mesh(pm, new THREE.MeshBasicMaterial({ color: 0xffffff }));
      m.visible = false;
      this.dynamic.add(m);
      this.particlePool.push(m);
    }

    // aim dots
    this.aimDots = [[], []]; // one dotted aim line per human player
    for (const [pi, col] of [[0, 0x2b3a55], [1, 0x8a2a5e]]) {
      const dotMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.55 });
      for (let i = 0; i < 9; i++) {
        const d = new THREE.Mesh(SPHERE, dotMat);
        d.scale.setScalar(0.045);
        d.visible = false;
        this.dynamic.add(d);
        this.aimDots[pi].push(d);
      }
    }
    this.showAim = true;
  }

  resize(w, h) {
    this.size = { w: Math.max(1, w), h: Math.max(1, h) };
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.gl.setSize(this.size.w, this.size.h, false);
    this.fitCamera();
  }

  // Fixed camera, zoomed so the whole arena (incl. frame) is visible.
  fitCamera() {
    if (!this.dims) return;
    const { w: W, h: H } = this.dims;
    const aspect = this.size.w / this.size.h;
    const cam = this.camera;
    cam.aspect = aspect;
    const elev = ((aspect < 1 ? 76 : 54) * Math.PI) / 180;
    const center = new THREE.Vector3(W / 2, 0.1, H / 2);
    const dir = new THREE.Vector3(0, Math.sin(elev), Math.cos(elev));
    const pts = [];
    for (const x of [-1, W + 1])
      for (const z of [-1, H + 1])
        for (const y of [0, 0.8]) pts.push(new THREE.Vector3(x, y, z));
    const fits = (dist) => {
      cam.position.copy(center).addScaledVector(dir, dist);
      cam.lookAt(center);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld(true);
      for (const p of pts) {
        const v = p.clone().project(cam);
        if (Math.abs(v.x) > 0.98 || Math.abs(v.y) > 0.98) return false;
      }
      return true;
    };
    let lo = 4;
    let hi = 200;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    fits(hi);
  }

  screenToGround(cx, cy) {
    const r = this.canvas.getBoundingClientRect();
    const nx = ((cx - r.left) / r.width) * 2 - 1;
    const ny = -(((cy - r.top) / r.height) * 2 - 1);
    this.raycaster.setFromCamera({ x: nx, y: ny }, this.camera);
    const out = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.groundPlane, out) ? out : null;
  }

  clearLevel() {
    this.levelGroup.clear();
    for (const r of this.ents.values()) this.dynamic.remove(r.root);
    this.ents.clear();
    for (const m of this.bulletMeshes.values()) this.dynamic.remove(m);
    this.bulletMeshes.clear();
    this.blockMeshes.clear();
    for (const p of this.particles) p.mesh.visible = false;
    this.particlePool.push(...this.particles.map((p) => p.mesh));
    this.particles.length = 0;
  }

  setLevel(world) {
    this.clearLevel();
    this.world = world;
    const { w: W, h: H } = world;
    this.dims = { w: W, h: H };

    // floor
    this.floorTex.repeat.set((W + FLOOR_MARGIN) / 10, (H + FLOOR_MARGIN) / 10);
    const floor = new THREE.Mesh(PLANE, new THREE.MeshLambertMaterial({ map: this.floorTex }));
    floor.scale.set(W + FLOOR_MARGIN, H + FLOOR_MARGIN, 1);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(W / 2, 0, H / 2);
    this.levelGroup.add(floor);

    // frame beams
    const beamMat = new THREE.MeshLambertMaterial({ map: this.beamTex });
    const beam = (sx, sz, x, z) => {
      const m = new THREE.Mesh(UNIT, beamMat);
      m.scale.set(sx, 0.8, sz);
      m.position.set(x, 0.4, z);
      this.levelGroup.add(m);
    };
    beam(W + 2, 1, W / 2, -0.5);
    beam(W + 2, 1, W / 2, H + 0.5);
    beam(1, H, -0.5, H / 2);
    beam(1, H, W + 0.5, H / 2);

    // blocks
    const dm = T.destructibleMaterials();
    const lrng = mulberry32(world.level.seed ^ 0x7777);
    for (let j = 0; j < H; j++) {
      for (let i = 0; i < W; i++) {
        const k = j * W + i;
        const c = world.grid[k];
        if (c === CELL.EMPTY) continue;
        let mat;
        if (c === CELL.SOLID) {
          const s = world.level.styles[k];
          mat = T.solidMaterials(s % 6, (s >> 3) % 12);
        } else mat = c === CELL.WOOD ? dm.wood : dm.stone;
        const m = new THREE.Mesh(UNIT, mat);
        m.scale.set(0.96, BLOCK_H, 0.96);
        m.position.set(i + 0.5, BLOCK_H / 2, j + 0.5);
        m.rotation.y = (lrng() - 0.5) * 0.08;
        this.levelGroup.add(m);
        this.blockMeshes.set(k, m);
      }
    }
    this.fitCamera();
  }

  // ---- entity meshes ----
  buildEntity(e) {
    const root = new THREE.Group();
    const mats = [];
    const mat = (c) => {
      const m = new THREE.MeshLambertMaterial({ color: c });
      mats.push(m);
      return m;
    };
    const tg = new THREE.Group();
    const color = e.kind === 'player' ? playerColor(e.pn) : variantColor(e.variant);
    if (e.kind === 'turret') {
      const base = new THREE.Mesh(CYL, mat(0x6b707a));
      base.scale.set(0.36, 0.22, 0.36);
      base.position.y = 0.11;
      const ring = new THREE.Mesh(CYL, mat(0x3f5f8a));
      ring.scale.set(0.37, 0.05, 0.37);
      ring.position.y = 0.24;
      tg.position.y = 0.4;
      const dome = new THREE.Mesh(SPHERE, mat(0x4a4f5a));
      dome.scale.set(0.26, 0.2, 0.26);
      const barrel = new THREE.Mesh(UNIT, mat(0x2d3038));
      barrel.scale.set(0.66, 0.13, 0.13);
      barrel.position.set(0.3, 0, 0);
      tg.add(dome, barrel);
      root.add(base, ring, tg);
    } else {
      const trackMat = mat(0x474750);
      for (const s of [1, -1]) {
        const t = new THREE.Mesh(UNIT, trackMat);
        t.scale.set(0.88, 0.2, 0.17);
        t.position.set(0, 0.12, 0.29 * s);
        root.add(t);
      }
      const hull = new THREE.Mesh(UNIT, mat(color));
      hull.scale.set(0.72, 0.2, 0.42);
      hull.position.y = 0.2;
      tg.position.y = 0.38;
      const dome = new THREE.Mesh(CYL, mat(lighten(color, 0.25)));
      dome.scale.set(0.2, 0.16, 0.2);
      const barrel = new THREE.Mesh(UNIT, mat(0x565b68));
      const heavy = e.variant === 'heavy';
      barrel.scale.set(heavy ? 0.52 : 0.5, heavy ? 0.12 : 0.075, heavy ? 0.12 : 0.075);
      barrel.position.set(0.3, 0, 0);
      tg.add(dome, barrel);
      root.add(hull, tg);
    }
    const shadow = new THREE.Mesh(
      PLANE,
      new THREE.MeshBasicMaterial({ map: T.blobShadowTexture(), transparent: true, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.012;
    shadow.scale.setScalar(1.25);
    root.add(shadow);

    const label = e.kind === 'player' && e.pn ? e.pn : null;
    const hc = T.heartCanvas(e.maxHp, !!label);
    const tex = new THREE.CanvasTexture(hc);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    sprite.renderOrder = 10;
    sprite.position.y = e.kind === 'turret' ? 0.95 : 0.9;
    sprite.scale.set((e.maxHp + (label ? 1 : 0)) * 0.19, 0.23, 1);
    root.add(sprite);
    T.drawHearts(hc, e.hp, e.maxHp, label, chipCss(e.pn));

    this.dynamic.add(root);
    const rec = { root, tg, mats, sprite, hc, tex, hpDrawn: e.hp, color, label, chip: chipCss(e.pn) };
    this.ents.set(e.id, rec);
    return rec;
  }

  sync(world, dt) {
    // entities
    const alive = new Set();
    for (const e of world.entities) {
      alive.add(e.id);
      const r = this.ents.get(e.id) || this.buildEntity(e);
      r.root.position.set(e.x, 0, e.z);
      if (e.kind === 'turret') {
        r.tg.rotation.y = -e.turret;
      } else {
        r.root.rotation.y = -e.hull;
        r.tg.rotation.y = e.hull - e.turret;
      }
      if (r.hpDrawn !== e.hp) {
        r.hpDrawn = e.hp;
        T.drawHearts(r.hc, e.hp, e.maxHp, r.label, r.chip);
        r.tex.needsUpdate = true;
      }
      const f = e.flash > 0 ? 0.55 : 0;
      for (const m of r.mats) m.emissive.setScalar(f);
    }
    for (const [id, r] of this.ents) {
      if (!alive.has(id)) {
        this.dynamic.remove(r.root);
        r.tex.dispose();
        this.ents.delete(id);
      }
    }

    // bullets
    const live = new Set();
    for (const b of world.bullets) {
      live.add(b.id);
      let m = this.bulletMeshes.get(b.id);
      if (!m) {
        const heavyB = b.r > BULLET.radius + 0.01;
        m = new THREE.Mesh(SPHERE, new THREE.MeshLambertMaterial({ color: b.team === 'enemy' ? (heavyB ? 0x7a1c14 : 0x2b2b2b) : b.pn === 2 ? 0x8a2a5e : 0x203c6e }));
        m.scale.setScalar(b.r * 1.15);
        this.dynamic.add(m);
        this.bulletMeshes.set(b.id, m);
      }
      m.position.set(b.x, BULLET.y, b.z);
    }
    for (const [id, m] of this.bulletMeshes) {
      if (!live.has(id)) {
        this.dynamic.remove(m);
        m.material.dispose();
        this.bulletMeshes.delete(id);
      }
    }

    // aim dots
    for (let pi = 0; pi < 2; pi++) {
      const P = world.players[pi];
      const dots = this.aimDots[pi];
      const showDots = this.showAim && P && P.alive && !world.idle && world.state === 'playing';
      let blockedRay = false;
      for (let k = 0; k < dots.length; k++) {
        const d = dots[k];
        if (!showDots || blockedRay) {
          d.visible = false;
          continue;
        }
        const dist = 0.8 + k * 0.45;
        const x = P.x + Math.cos(P.turret) * dist;
        const z = P.z + Math.sin(P.turret) * dist;
        if (world.isSolid(Math.floor(x), Math.floor(z))) {
          blockedRay = true;
          d.visible = false;
          continue;
        }
        d.visible = true;
        d.position.set(x, 0.3, z);
      }
    }

    this.updateParticles(dt);
  }

  // ---- particles ----
  burst(x, y, z, color, n, speed, life = 0.6, size = 0.08) {
    for (let i = 0; i < n; i++) {
      const mesh = this.particlePool.pop();
      if (!mesh) return;
      mesh.visible = true;
      mesh.material.color.setHex(color);
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.4 + Math.random() * 0.8);
      this.particles.push({
        mesh,
        vx: Math.cos(a) * s,
        vy: 1.5 + Math.random() * speed * 0.6,
        vz: Math.sin(a) * s,
        life,
        t: life * (0.7 + Math.random() * 0.5),
        size: size * (0.7 + Math.random() * 0.7),
      });
      mesh.position.set(x, y, z);
      mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    }
  }

  updateParticles(dt) {
    if (dt <= 0) return;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.t -= dt;
      if (p.t <= 0) {
        p.mesh.visible = false;
        this.particlePool.push(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= 9 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.03, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += dt * 6;
      p.mesh.scale.setScalar(p.size * Math.min(1, p.t / (p.life * 0.5)));
    }
  }

  handleEvent(ev, world) {
    switch (ev.type) {
      case 'blockBreak': {
        const k = ev.j * world.w + ev.i;
        const m = this.blockMeshes.get(k);
        if (m) {
          this.levelGroup.remove(m);
          this.blockMeshes.delete(k);
        }
        this.burst(ev.i + 0.5, 0.35, ev.j + 0.5, ev.kind === CELL.WOOD ? 0xd9b374 : 0xa9afb7, 16, 2.6, 0.7, 0.11);
        break;
      }
      case 'blockDamage': {
        const m = this.blockMeshes.get(ev.j * world.w + ev.i);
        if (m) m.material = T.destructibleMaterials().cracked;
        this.burst(ev.i + 0.5, 0.4, ev.j + 0.5, 0xa9afb7, 6, 1.6, 0.4, 0.08);
        break;
      }
      case 'kill': {
        const color = ev.team !== 'enemy' ? playerColor(ev.pn) : ev.kind === 'turret' ? 0x6b707a : variantColor(ev.variant);
        this.burst(ev.x, 0.35, ev.z, color, 20, 3.2, 0.9, 0.13);
        this.burst(ev.x, 0.35, ev.z, 0xffd15c, 8, 2.4, 0.5, 0.09);
        break;
      }
      case 'hit':
        this.burst(ev.x, 0.4, ev.z, 0xffe9a8, 7, 2.0, 0.4, 0.07);
        break;
      case 'shot':
        this.burst(ev.x, 0.35, ev.z, 0xffd15c, 4, 1.4, 0.25, 0.06);
        break;
      case 'pling':
        this.burst(ev.x, 0.32, ev.z, 0xbfe6ff, 5, 1.3, 0.3, 0.05);
        break;
      case 'clash':
        this.burst(ev.x, 0.32, ev.z, 0xd0d0d0, 6, 1.5, 0.3, 0.06);
        break;
      default:
    }
  }

  render() {
    this.gl.render(this.scene, this.camera);
  }
}

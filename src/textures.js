import * as THREE from 'three';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function toTexture(c, repeat = false) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(a, b, t) {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  return `rgb(${Math.round(A[0] + (B[0] - A[0]) * t)},${Math.round(A[1] + (B[1] - A[1]) * t)},${Math.round(
    A[2] + (B[2] - A[2]) * t
  )})`;
}

export function woodFloorTexture(rng) {
  const c = canvas(1024, 1024);
  const g = c.getContext('2d');
  const planks = 8;
  const ph = c.height / planks;
  for (let p = 0; p < planks; p++) {
    const split = 300 + rng() * 420;
    const segs = [
      [0, split],
      [split, c.width - split],
    ];
    for (const [x, len] of segs) {
      g.fillStyle = mix('#f6e4b8', '#edd39a', rng());
      g.fillRect(x, p * ph, len, ph);
      for (let k = 0; k < 14; k++) {
        g.strokeStyle = `rgba(160,110,55,${0.05 + rng() * 0.08})`;
        g.lineWidth = 1 + rng() * 1.5;
        const y = p * ph + 6 + rng() * (ph - 12);
        const amp = 1 + rng() * 3;
        const ph0 = rng() * 6;
        g.beginPath();
        g.moveTo(x, y);
        for (let s = 0; s <= len; s += 32) g.lineTo(x + s, y + Math.sin(s * 0.02 + ph0) * amp);
        g.stroke();
      }
      g.fillStyle = 'rgba(130,85,40,0.35)';
      g.fillRect(x, p * ph, 2, ph);
    }
    g.fillStyle = 'rgba(130,85,40,0.4)';
    g.fillRect(0, p * ph, c.width, 3);
  }
  return toTexture(c, true);
}

export function beamTexture(rng) {
  const c = canvas(512, 128);
  const g = c.getContext('2d');
  g.fillStyle = '#e2bd7e';
  g.fillRect(0, 0, 512, 128);
  for (let k = 0; k < 26; k++) {
    g.strokeStyle = `rgba(140,95,45,${0.08 + rng() * 0.12})`;
    g.lineWidth = 1 + rng() * 2;
    const y = rng() * 128;
    g.beginPath();
    g.moveTo(0, y);
    for (let s = 0; s <= 512; s += 32) g.lineTo(s, y + Math.sin(s * 0.03 + k) * 3);
    g.stroke();
  }
  g.fillStyle = 'rgba(255,255,255,0.18)';
  g.fillRect(0, 0, 512, 6);
  const t = toTexture(c, true);
  return t;
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function drawSymbol(g, sym, S) {
  g.fillStyle = 'rgba(255,255,255,0.92)';
  const c = S / 2;
  if (sym === 'circle') {
    g.beginPath();
    g.arc(c, c, S * 0.26, 0, Math.PI * 2);
    g.fill();
  } else if (sym === 'sq') {
    roundRect(g, c - S * 0.24, c - S * 0.24, S * 0.48, S * 0.48, S * 0.05);
    g.fill();
  } else if (sym === 'tri') {
    g.beginPath();
    g.moveTo(c, c - S * 0.28);
    g.lineTo(c + S * 0.28, c + S * 0.22);
    g.lineTo(c - S * 0.28, c + S * 0.22);
    g.closePath();
    g.fill();
  } else if (sym === 'star') {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? S * 0.12 : S * 0.29;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      g.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r);
    }
    g.closePath();
    g.fill();
  } else {
    g.font = `bold ${Math.round(S * 0.62)}px "Arial Rounded MT Bold", "Trebuchet MS", Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(sym, c, c + S * 0.03);
  }
}

function faceTexture(color, sym) {
  const S = 128;
  const c = canvas(S, S);
  const g = c.getContext('2d');
  g.fillStyle = color;
  g.fillRect(0, 0, S, S);
  g.fillStyle = 'rgba(255,255,255,0.22)';
  roundRect(g, 5, 5, S - 10, S - 10, 14);
  g.fill();
  g.fillStyle = color;
  roundRect(g, 10, 10, S - 20, S - 20, 10);
  g.fill();
  if (sym) drawSymbol(g, sym, S);
  return toTexture(c);
}

export const BLOCK_COLORS = ['#e4572e', '#3d85e0', '#f2c230', '#58b868', '#f28c28', '#9b6bd6'];
export const BLOCK_SYMBOLS = ['A', 'B', 'C', 'D', 'E', '1', '2', '3', 'star', 'circle', 'tri', 'sq'];

const solidCache = new Map();
export function solidMaterials(colorIdx, symIdx) {
  const key = colorIdx + ':' + symIdx;
  if (solidCache.has(key)) return solidCache.get(key);
  const color = BLOCK_COLORS[colorIdx % BLOCK_COLORS.length];
  const sym = BLOCK_SYMBOLS[symIdx % BLOCK_SYMBOLS.length];
  const side = new THREE.MeshLambertMaterial({ map: faceTexture(color, sym) });
  const top = new THREE.MeshLambertMaterial({ map: faceTexture(mix(color, '#ffffff', 0.25), null) });
  const mats = [side, side, top, top, side, side];
  solidCache.set(key, mats);
  return mats;
}

function woodCrateTexture() {
  const S = 128;
  const c = canvas(S, S);
  const g = c.getContext('2d');
  g.fillStyle = '#ecd2a0';
  g.fillRect(0, 0, S, S);
  g.strokeStyle = '#c9a063';
  g.lineWidth = 8;
  g.strokeRect(6, 6, S - 12, S - 12);
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(10, 10);
  g.lineTo(S - 10, S - 10);
  g.moveTo(S - 10, 10);
  g.lineTo(10, S - 10);
  g.stroke();
  g.strokeStyle = 'rgba(150,100,50,0.25)';
  g.lineWidth = 1;
  for (let y = 20; y < S; y += 14) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(S, y + 2);
    g.stroke();
  }
  return toTexture(c);
}

function stoneTexture(cracked) {
  const S = 128;
  const c = canvas(S, S);
  const g = c.getContext('2d');
  g.fillStyle = '#b3b9c1';
  g.fillRect(0, 0, S, S);
  g.strokeStyle = '#838b94';
  g.lineWidth = 4;
  for (let row = 0; row < 4; row++) {
    const y = row * 32;
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(S, y);
    g.stroke();
    const off = row % 2 ? 0 : 32;
    for (let x = off; x < S; x += 64) {
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x, y + 32);
      g.stroke();
    }
  }
  if (cracked) {
    g.strokeStyle = '#4a4f55';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(60, 0);
    g.lineTo(54, 30);
    g.lineTo(72, 52);
    g.lineTo(62, 80);
    g.lineTo(80, 128);
    g.moveTo(54, 30);
    g.lineTo(30, 44);
    g.moveTo(72, 52);
    g.lineTo(100, 60);
    g.stroke();
  }
  return toTexture(c);
}

let destructibles = null;
export function destructibleMaterials() {
  if (destructibles) return destructibles;
  const wood = new THREE.MeshLambertMaterial({ map: woodCrateTexture() });
  const stone = new THREE.MeshLambertMaterial({ map: stoneTexture(false) });
  const cracked = new THREE.MeshLambertMaterial({ map: stoneTexture(true) });
  destructibles = { wood, stone, cracked };
  return destructibles;
}

let shadowTex = null;
export function blobShadowTexture() {
  if (shadowTex) return shadowTex;
  const c = canvas(64, 64);
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grd.addColorStop(0, 'rgba(60,40,10,0.40)');
  grd.addColorStop(1, 'rgba(60,40,10,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  shadowTex = toTexture(c);
  return shadowTex;
}

function heartPath(g, cx, cy, s) {
  g.beginPath();
  g.moveTo(cx, cy + s * 0.9);
  g.bezierCurveTo(cx - s * 1.5, cy - s * 0.1, cx - s * 0.7, cy - s * 1.0, cx, cy - s * 0.35);
  g.bezierCurveTo(cx + s * 0.7, cy - s * 1.0, cx + s * 1.5, cy - s * 0.1, cx, cy + s * 0.9);
  g.closePath();
}

// Hearts row; players in two-player mode get a coloured number chip in front ("1" / "2").
export function drawHearts(c, hp, max, label = null, chipColor = '#2f80ed') {
  const g = c.getContext('2d');
  g.clearRect(0, 0, c.width, c.height);
  const cells = max + (label ? 1 : 0);
  const cell = c.width / cells;
  const cy = c.height / 2;
  let off = 0;
  if (label) {
    g.fillStyle = chipColor;
    g.beginPath();
    g.arc(cell * 0.5, cy, cell * 0.38, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#fff';
    g.lineWidth = 3;
    g.stroke();
    g.fillStyle = '#fff';
    g.font = `bold ${Math.round(cell * 0.62)}px "Trebuchet MS", Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(label), cell * 0.5, cy + 2);
    off = 1;
  }
  for (let i = 0; i < max; i++) {
    const cx = cell * (i + off + 0.5);
    heartPath(g, cx, cy, cell * 0.3);
    g.fillStyle = i < hp ? '#e5384f' : 'rgba(120,110,100,0.55)';
    g.fill();
    g.strokeStyle = '#fff';
    g.lineWidth = 3;
    g.stroke();
  }
}

export function heartCanvas(max, withLabel = false) {
  return canvas((max + (withLabel ? 1 : 0)) * 40, 48);
}

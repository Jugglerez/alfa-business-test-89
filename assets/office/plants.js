import * as THREE from 'three';
const mulberry = (s) => () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/**
 * Накладывает штриховку на уже нарисованный холст. c — контекст, W×H — размер, seed — чтобы рисунок был одним и тем же при каждом запуске.
 * wrap = false — для не повторяющихся картинок (ковёр, картина): штрихи не заворачиваются через край.
 */
export function handDrawn(c, W, H, seed = 1, k = 1, wrap = true) {
  const r = mulberry(seed * 7919 + 13);
  const offs = wrap ? [-1, 0, 1] : [0];
  const area = (W * H) / (256 * 256);
  // 1) штриховка кучками: 3–6 параллельных тонких линий под наклоном, тёмным карандашом и (реже) светлым
  const patches = []; const np = Math.round(46 * area);
  for (let i = 0; i < np; i++) {
    const ang = 0.75 + (r() - 0.5) * 0.45 + (r() < 0.18 ? Math.PI / 2 : 0);
    patches.push({ x: r() * W, y: r() * H, len: 9 + r() * 26, n: 3 + ((r() * 4) | 0), gap: 2.1 + r() * 1.9, ang, light: r() < 0.28, al: (0.08 + r() * 0.11) * k });
  }
  c.save(); c.lineCap = 'round'; c.lineWidth = 0.8;
  for (const ox of offs) for (const oy of offs) for (const p of patches) {
    c.strokeStyle = p.light ? 'rgba(255,255,255,' + (p.al * 1.4).toFixed(3) + ')' : 'rgba(36,26,44,' + p.al.toFixed(3) + ')';
    const dx = Math.cos(p.ang) * p.len; const dy = Math.sin(p.ang) * p.len; const nx = -Math.sin(p.ang) * p.gap; const ny = Math.cos(p.ang) * p.gap;
    c.beginPath();
    for (let j = 0; j < p.n; j++) { const sx = p.x + ox * W + nx * j; const sy = p.y + oy * H + ny * j; const jit = (j % 2 ? 1 : -1) * 1.2; c.moveTo(sx, sy); c.lineTo(sx + dx + jit, sy + dy); }
    c.stroke();
  }
  // 2) тушевые штрихи: короткие волнистые линии потемнее — как будто провели пером
  const inks = []; const ni = Math.round(16 * area);
  for (let i = 0; i < ni; i++) inks.push({ x: r() * W, y: r() * H, len: 8 + r() * 18, a: r() * 6.283, w: 0.7 + r() * 0.8, al: (0.15 + r() * 0.12) * k, wob: 0.8 + r() * 1.8 });
  for (const ox of offs) for (const oy of offs) for (const s of inks) {
    c.strokeStyle = 'rgba(52,34,58,' + s.al.toFixed(3) + ')'; c.lineWidth = s.w; c.beginPath();
    for (let t = 0; t <= 1.001; t += 0.25) { const px = s.x + ox * W + Math.cos(s.a) * s.len * t + Math.sin(t * 6.28) * s.wob * -Math.sin(s.a); const py = s.y + oy * H + Math.sin(s.a) * s.len * t + Math.sin(t * 6.28) * s.wob * Math.cos(s.a); if (t === 0) c.moveTo(px, py); else c.lineTo(px, py); }
    c.stroke();
  }
  // 3) бумажное зерно: крошечные светлые и тёмные точки
  const nd = Math.round(520 * area * k);
  for (let i = 0; i < nd; i++) { c.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(40,28,48,0.045)'; c.fillRect(r() * W, r() * H, 1, 1 + ((r() * 2) | 0)); }
  c.restore();
}
export function mergeByMaterial(g) {
  g.updateMatrixWorld(true); const by = new Map();
  g.traverse((m) => {
    if (!m.isMesh) return; const arr = Array.isArray(m.material); const mats = arr ? m.material : [m.material]; const base = m.geometry;
    const groups = arr && base.groups.length ? base.groups : [{ start: 0, count: Infinity, materialIndex: 0 }];                          // многоматериальные меши (модели из OBJ) режутся по группам
    for (const grp of groups) {
      const mat = mats[grp.materialIndex] || mats[0]; let e = by.get(mat.uuid); if (!e) { e = { mat, geos: [] }; by.set(mat.uuid, e); }
      let geo;
      if (grp.count === Infinity) geo = base.clone();
      else {
        geo = new THREE.BufferGeometry(); const total = base.index ? base.index.count : base.attributes.position.count; const end = Math.min(grp.start + grp.count, total);
        for (const k of Object.keys(base.attributes)) { const a = base.attributes[k]; if (base.index) geo.setAttribute(k, a.clone()); else geo.setAttribute(k, new THREE.BufferAttribute(a.array.slice(grp.start * a.itemSize, end * a.itemSize), a.itemSize, a.normalized)); }
        if (base.index) geo.setIndex(new THREE.BufferAttribute(base.index.array.slice(grp.start, end), 1));
      }
      if (!geo.index) { const n = geo.attributes.position.count; const ix = new Uint32Array(n); for (let i = 0; i < n; i++) ix[i] = i; geo.setIndex(new THREE.BufferAttribute(ix, 1)); }
      geo.applyMatrix4(m.matrixWorld); e.geos.push(geo);
    }
  });
  const out = new THREE.Group();
  for (const { mat, geos } of by.values()) {
    let nv = 0; let ni = 0; for (const geo of geos) { nv += geo.attributes.position.count; ni += geo.index.count; }
    const pos = new Float32Array(nv * 3); const nor = new Float32Array(nv * 3); const uv = new Float32Array(nv * 2); const idx = new Uint32Array(ni); let vo = 0; let io = 0;
    for (const geo of geos) { pos.set(geo.attributes.position.array, vo * 3); if (geo.attributes.normal) nor.set(geo.attributes.normal.array, vo * 3); if (geo.attributes.uv) uv.set(geo.attributes.uv.array, vo * 2); for (let i = 0; i < geo.index.count; i++) idx[io + i] = geo.index.array[i] + vo; vo += geo.attributes.position.count; io += geo.index.count; geo.dispose(); }
    const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); mg.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); mg.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); mg.setIndex(new THREE.BufferAttribute(idx, 1)); out.add(new THREE.Mesh(mg, mat));
  }
  return out;
}
// КОМНАТНЫЕ РАСТЕНИЯ: нарисованные кодом. Листья — плоские двусторонние меши с нарисованной текстурой (прожилки, средняя жилка, полосы), чуть изогнутые вдоль длины; ветки и стебли —
// гнутые трубки, листья растут от веток; горшок полый, с землёй внутри и блюдцем, материал горшка (plantPot) красится текстурой из каталога. Лицом +z, начало в центре горшка на полу.

const rngf = (s) => () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const POT_SETS = ['Терракота', 'Белый', 'Серый', 'Синий', 'Чёрный'];
const POT_COLS = [0xb85a34, 0xf0ece2, 0x8a8f96, 0x2f5f9a, 0x24262a];
const TINTS = [0xffffff, 0xe6f4d8, 0xd4ecc8, 0xf0ffd6, 0xcfe8dc];

// ---------------------------------------------------------------- текстуры листьев (рисуются один раз)
const texCache = new Map();
function ctex(key, w, h, draw) { let t = texCache.get(key); if (t) return t; const c = document.createElement('canvas'); c.width = w; c.height = h; const cx = c.getContext('2d'); draw(cx, w, h); handDrawn(cx, w, h, key.length * 7 + w, 0.5); t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; texCache.set(key, t); return t; }
function leafTex(kind) {
  return ctex('leaf' + kind, 128, 256, (x, w, h) => {
    const g = x.createLinearGradient(0, h, 0, 0);
    if (kind === 'long') {                                                                // сансевиерия: тёмно-зелёная с поперечными светлыми полосами и жёлтой каймой
      g.addColorStop(0, '#1f5a2e'); g.addColorStop(1, '#2f7a3c'); x.fillStyle = g; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 12; i++) { x.fillStyle = 'rgba(150,200,120,0.35)'; x.beginPath(); x.moveTo(0, i * 22 + 6); x.quadraticCurveTo(w / 2, i * 22 - 4, w, i * 22 + 6); x.lineTo(w, i * 22 + 14); x.quadraticCurveTo(w / 2, i * 22 + 4, 0, i * 22 + 14); x.fill(); }
      x.fillStyle = 'rgba(230,214,110,0.8)'; x.fillRect(0, 0, 9, h); x.fillRect(w - 9, 0, 9, h);
    } else if (kind === 'feather') {                                                      // пальмовый лист: рахис и частые листочки под углом
      g.addColorStop(0, '#2c7a3a'); g.addColorStop(1, '#4a9a52'); x.fillStyle = g; x.fillRect(0, 0, w, h);
      x.strokeStyle = 'rgba(20,70,30,0.55)'; x.lineWidth = 2; for (let i = 0; i < 26; i++) { const y = h - 8 - i * 9.4; x.beginPath(); x.moveTo(w / 2, y); x.lineTo(2, y - 22); x.moveTo(w / 2, y); x.lineTo(w - 2, y - 22); x.stroke(); }
      x.strokeStyle = 'rgba(190,225,150,0.9)'; x.lineWidth = 3; x.beginPath(); x.moveTo(w / 2, h); x.lineTo(w / 2, 0); x.stroke();
    } else if (kind === 'monstera') {                                                     // монстера: глянцевый тёмный лист, жилки веером от основания
      g.addColorStop(0, '#1f5a30'); g.addColorStop(1, '#2f7a42'); x.fillStyle = g; x.fillRect(0, 0, w, h);
      x.strokeStyle = 'rgba(160,215,140,0.7)'; x.lineWidth = 2; x.beginPath(); x.moveTo(w / 2, h); x.lineTo(w / 2, 6); x.stroke(); x.lineWidth = 1.5;
      for (let i = 0; i < 7; i++) for (const s of [-1, 1]) { const y = h - 20 - i * 30; x.beginPath(); x.moveTo(w / 2, y); x.quadraticCurveTo(w / 2 + s * 30, y - 8, w / 2 + s * 58, y - 34); x.stroke(); }
      x.fillStyle = 'rgba(255,255,255,0.07)'; x.beginPath(); x.ellipse(w * 0.34, h * 0.45, 12, 70, 0.2, 0, 7); x.fill();
    } else if (kind === 'succ') {                                                         // суккулент: мясистый сизо-зелёный лист с розоватым кончиком
      g.addColorStop(0, '#4a8a6a'); g.addColorStop(0.8, '#68a888'); g.addColorStop(1, '#c08a98'); x.fillStyle = g; x.fillRect(0, 0, w, h);
      x.fillStyle = 'rgba(255,255,255,0.12)'; x.beginPath(); x.ellipse(w * 0.4, h * 0.55, 10, 80, 0, 0, 7); x.fill();
    } else if (kind === 'fern') {                                                         // папоротник: светлый, мелкая «перистость»
      g.addColorStop(0, '#3a8a44'); g.addColorStop(1, '#6ab85a'); x.fillStyle = g; x.fillRect(0, 0, w, h);
      x.strokeStyle = 'rgba(30,90,40,0.5)'; x.lineWidth = 2; for (let i = 0; i < 30; i++) { const y = h - 6 - i * 8.2; x.beginPath(); x.moveTo(w / 2, y); x.lineTo(4, y - 16); x.moveTo(w / 2, y); x.lineTo(w - 4, y - 16); x.stroke(); }
      x.strokeStyle = 'rgba(200,235,160,0.9)'; x.lineWidth = 2.5; x.beginPath(); x.moveTo(w / 2, h); x.lineTo(w / 2, 0); x.stroke();
    } else if (kind === 'petal') {                                                        // лепесток: от светлой середины к цвету (цвет задаёт оттенок материала)
      const r = x.createRadialGradient(w / 2, h * 0.9, 4, w / 2, h * 0.5, h * 0.7); r.addColorStop(0, '#ffffff'); r.addColorStop(1, '#d8d8d8'); x.fillStyle = r; x.fillRect(0, 0, w, h);
      x.strokeStyle = 'rgba(120,120,120,0.35)'; x.lineWidth = 1.5; for (let i = -2; i <= 2; i++) { x.beginPath(); x.moveTo(w / 2, h); x.lineTo(w / 2 + i * 20, 20); x.stroke(); }
    } else {                                                                              // обычный овальный лист (фикус): средняя жилка, дугообразные боковые, светлая середина
      g.addColorStop(0, '#2a6a38'); g.addColorStop(0.6, '#3e8a4a'); g.addColorStop(1, '#58a65a'); x.fillStyle = g; x.fillRect(0, 0, w, h);
      x.fillStyle = 'rgba(190,230,150,0.14)'; x.beginPath(); x.ellipse(w * 0.5, h * 0.52, 34, 98, 0, 0, 7); x.fill();
      x.strokeStyle = 'rgba(200,235,160,0.75)'; x.lineWidth = 3; x.beginPath(); x.moveTo(w / 2, h); x.lineTo(w / 2, 4); x.stroke(); x.lineWidth = 1.4; x.strokeStyle = 'rgba(190,225,150,0.5)';
      for (let i = 0; i < 8; i++) for (const s of [-1, 1]) { const y = h - 22 - i * 28; x.beginPath(); x.moveTo(w / 2, y); x.quadraticCurveTo(w / 2 + s * 26, y - 10, w / 2 + s * 46, y - 40); x.stroke(); }
      x.strokeStyle = 'rgba(20,60,30,0.35)'; x.lineWidth = 3; x.stroke();
    }
    x.strokeStyle = 'rgba(10,40,20,0.3)'; x.lineWidth = 3; x.strokeRect(0, 0, w, h);
  });
}
const cactusTex = () => ctex('cactus', 128, 128, (x, w, h) => { x.fillStyle = '#3f8a4a'; x.fillRect(0, 0, w, h); for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#357a40' : '#4a9a56'; x.fillRect(i * 16, 0, 8, h); } x.fillStyle = '#f0e6c0'; for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { x.fillRect(i * 16 + 7, j * 16 + 4 + (i % 2) * 6, 2, 5); } });
const soilTex = () => ctex('soil', 64, 64, (x, w, h) => { x.fillStyle = '#3a2a1f'; x.fillRect(0, 0, w, h); for (let i = 0; i < 90; i++) { const c = 40 + ((i * 37) % 40); x.fillStyle = `rgb(${c + 20},${c},${c - 10})`; x.fillRect((i * 29) % w, (i * 53) % h, 2 + (i % 3), 2); } });
const leafMats = new Map();
function leafMat(kind, tint) { const k = kind + ':' + tint; let m = leafMats.get(k); if (!m) { m = new THREE.MeshStandardMaterial({ map: leafTex(kind), color: kind === 'petal' ? tint : TINTS[tint % TINTS.length], roughness: kind === 'monstera' ? 0.4 : 0.65, side: THREE.DoubleSide }); leafMats.set(k, m); } return m; }

// ---------------------------------------------------------------- геометрия листьев (с изгибом вдоль длины)
const shapeCache = new Map();
function leafGeo(kind, L, Wd, bend) {
  const key = kind + L.toFixed(2) + Wd.toFixed(2) + bend.toFixed(1); let g = shapeCache.get(key); if (g) return g;
  const s = new THREE.Shape();
  if (kind === 'feather' || kind === 'fern') { s.moveTo(0, 0); const n = kind === 'fern' ? 14 : 10; for (let i = 1; i <= n; i++) { const y = L * i / n; const w = Wd * Math.sin(Math.PI * Math.min(1, i / n * 0.95)) * 0.5; s.lineTo(w + (i % 2 ? 0 : Wd * 0.1), y); } s.lineTo(0, L); for (let i = n; i >= 1; i--) { const y = L * i / n; const w = Wd * Math.sin(Math.PI * Math.min(1, i / n * 0.95)) * 0.5; s.lineTo(-w - (i % 2 ? 0 : Wd * 0.1), y); } s.closePath(); }
  else if (kind === 'long' || kind === 'succ') { s.moveTo(0, 0); s.quadraticCurveTo(Wd * 0.75, L * 0.4, 0, L); s.quadraticCurveTo(-Wd * 0.75, L * 0.4, 0, 0); }
  else if (kind === 'monstera') { s.moveTo(0, 0); s.bezierCurveTo(Wd * 0.7, 0.05 * L, Wd * 0.75, L * 0.5, 0, L); s.bezierCurveTo(-Wd * 0.75, L * 0.5, -Wd * 0.7, 0.05 * L, 0, 0); for (const sg of [-1, 1]) for (let i = 0; i < 3; i++) { const y = L * (0.3 + i * 0.2); const h = new THREE.Path(); h.moveTo(sg * Wd * 0.14, y); h.lineTo(sg * Wd * 0.4, y + L * 0.04); h.lineTo(sg * Wd * 0.14, y + L * 0.075); h.closePath(); s.holes.push(h); } }
  else { s.moveTo(0, 0); s.bezierCurveTo(Wd * 0.65, L * 0.15, Wd * 0.6, L * 0.75, 0, L); s.bezierCurveTo(-Wd * 0.6, L * 0.75, -Wd * 0.65, L * 0.15, 0, 0); }
  g = new THREE.ShapeGeometry(s, 8); const pos = g.attributes.position; const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x0 = pos.getX(i); const y0 = pos.getY(i); uv.setXY(i, x0 / (Wd * 0.95) + 0.5, y0 / L);                                  // текстура по контуру листа
    if (bend) { const a = bend * y0 / L; const rr = L / Math.max(bend, 0.001); pos.setY(i, rr * Math.sin(a)); pos.setZ(i, -rr * (1 - Math.cos(a))); pos.setX(i, x0); }       // дугой вниз
  }
  g.computeVertexNormals(); shapeCache.set(key, g); return g;
}
// ---------------------------------------------------------------- ЗАСОХШИЕ растения: те же формы, но листьев осталась малая часть, они жёлто-бурые, скрученные и висят; ветки сухие, с голыми прутиками
let DEAD = null;                                                                          // генератор случайных чисел, пока строится засохшее растение; null — живое
export function setDead(seed) { DEAD = seed == null ? null : rngf(seed * 977 + 5); }
const DRY = [['#b9a14a', '#8a6a2a'], ['#8f6a35', '#5a3f22'], ['#a89a5c', '#6e6034']];
function dryTex(k) {
  return ctex('dry' + k, 128, 256, (x, w, h) => {
    const g = x.createLinearGradient(0, h, 0, 0); g.addColorStop(0, DRY[k][1]); g.addColorStop(0.55, DRY[k][0]); g.addColorStop(1, '#6a4a28'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    const r = rngf(41 + k * 13); for (let i = 0; i < 46; i++) { x.fillStyle = 'rgba(70,42,18,' + (0.15 + r() * 0.35) + ')'; x.beginPath(); x.ellipse(r() * w, r() * h, 2 + r() * 14, 2 + r() * 11, r() * 3, 0, 7); x.fill(); }
    x.strokeStyle = 'rgba(60,38,16,0.75)'; x.lineWidth = 2.5; x.beginPath(); x.moveTo(w / 2, h); x.lineTo(w / 2, 4); x.stroke(); x.lineWidth = 1.2; for (let i = 0; i < 8; i++) for (const s of [-1, 1]) { const y = h - 22 - i * 28; x.beginPath(); x.moveTo(w / 2, y); x.quadraticCurveTo(w / 2 + s * 24, y - 6, w / 2 + s * 50, y - 30 - r() * 14); x.stroke(); }
  });
}
function dryMat(k) { const key = 'dry' + k; let m = leafMats.get(key); if (!m) { m = new THREE.MeshStandardMaterial({ map: dryTex(k), roughness: 1, side: THREE.DoubleSide }); leafMats.set(key, m); } return m; }
const KEEP = { oval: 0.24, long: 0.55, feather: 0.4, fern: 0.45, monstera: 0.5, succ: 0.65, petal: 0.12 };
/** Скрученный сухой лист: уже живого, края загнуты, пластина покороблена. */
function dryGeo(kind, L, Wd, bend, v) {
  const key = 'D' + kind + L.toFixed(2) + Wd.toFixed(2) + bend.toFixed(1) + v; let g = shapeCache.get(key); if (g) return g;
  g = leafGeo(kind, L, Wd, bend).clone(); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i); const t = p.getY(i) / L; const u = x / Wd; p.setX(i, x * 0.62 + Math.sin(t * 9 + v * 2) * Wd * 0.07); p.setZ(i, p.getZ(i) + u * u * Wd * 1.1 + Math.sin(t * 14 + u * 9 + v) * Wd * 0.13); }
  g.computeVertexNormals(); shapeCache.set(key, g); return g;
}
function leaf(g, kind, L, Wd, tint, bend, x, y, z, rx, ry, rz) {
  if (DEAD) {
    const r = DEAD; const v = Math.floor(r() * 3);
    if (r() > (KEEP[kind] ?? 0.35)) {
      if (r() < 0.09) { const f = new THREE.Mesh(dryGeo(kind, L * 0.6, Wd * 0.8, 0, v), dryMat(v)); f.position.set(x * 0.5 + (r() - 0.5) * 0.45, 0.006 + r() * 0.01, z * 0.5 + (r() - 0.5) * 0.45); f.rotation.set(-1.57, r() * 6.28, 0, 'YXZ'); g.add(f); }   // опавший лист у горшка
      return null;
    }
    const low = y < 0.2;                                                                  // листья от самой земли не должны уходить сквозь горшок
    const m = new THREE.Mesh(dryGeo(kind, L * (low ? 0.72 : 0.82), Wd * 0.85, low ? 1.9 : 0.9, v), dryMat(v)); m.position.set(x, y, z); m.rotation.set(low ? -0.55 - r() * 0.75 : -2.0 - r() * 0.9, ry + (r() - 0.5) * 0.5, (r() - 0.5) * 0.5, 'YXZ'); g.add(m); return m;
  }
  const m = new THREE.Mesh(leafGeo(kind, L, Wd, bend), leafMat(kind, tint)); m.position.set(x, y, z); m.rotation.set(rx, ry, rz || 0, 'YXZ'); g.add(m); return m; }

// ---------------------------------------------------------------- горшок (полый, с землёй и блюдцем) и ветки (гнутые трубки)
function pot(g, r, h, col, withSaucer = true) {
  const pm = new THREE.MeshStandardMaterial({ color: 0xf6f5f2, roughness: 0.45 }); pm.name = 'plantPot';
  r *= 1.05; h *= 1.05;
  const prof = [[0, 0.004], [r, 0.004], [r, h], [r * 0.93, h], [r * 0.93, h * 0.8]].map(([x, y]) => new THREE.Vector2(x, y));
  g.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 40), pm));
  const soil = new THREE.Mesh(new THREE.CircleGeometry(r * 0.93, 24), new THREE.MeshStandardMaterial({ map: soilTex(), roughness: 1 })); soil.rotation.x = -Math.PI / 2; soil.position.y = h * 0.82; g.add(soil);
  return h * 0.82;
}
const wood = new THREE.MeshStandardMaterial({ color: 0x6a4a30, roughness: 0.85 }); const greenStem = new THREE.MeshStandardMaterial({ color: 0x4a8a4a, roughness: 0.8 });
/** Гнутая ветка/стебель по точкам (Catmull-Rom), трубка сужается к концу; возвращает кривую, чтобы посадить листья. */
const dryWood = new THREE.MeshStandardMaterial({ color: 0x77624a, roughness: 1 });
function branch(g, pts, r, mt = wood) {
  if (DEAD && (mt === wood || mt === greenStem)) { const c = tube(g, pts, Math.max(r * 0.9, 0.0035), dryWood); const n = r > 0.007 ? 4 : 2; for (let i = 0; i < n; i++) { const p = c.getPoint(0.3 + DEAD() * 0.65); twig(g, p.x, p.y, p.z, 0.07 + DEAD() * 0.13, Math.max(0.0022, r * 0.35)); } return c; }
  return tube(g, pts, r, mt);
}
/** Голый сухой прутик из точки: ломаный, с одним отростком и иногда со сморщенным листком на конце. */
function twig(g, x, y, z, L, r) {
  const a = DEAD() * 6.28; const up = DEAD() * 1.1 - 0.15; const dx = Math.cos(a) * Math.cos(up); const dz = Math.sin(a) * Math.cos(up); const dy = Math.sin(up);
  const mid = [x + dx * L * 0.5 + (DEAD() - 0.5) * L * 0.3, y + dy * L * 0.5 + L * 0.12, z + dz * L * 0.5 + (DEAD() - 0.5) * L * 0.3]; const end = [x + dx * L, y + dy * L, z + dz * L];
  tube(g, [[x, y, z], mid, end], r, dryWood);
  tube(g, [mid, [mid[0] + (DEAD() - 0.5) * L * 0.6, mid[1] + DEAD() * L * 0.45, mid[2] + (DEAD() - 0.5) * L * 0.6]], r * 0.7, dryWood);
  if (DEAD() < 0.3) { const v = Math.floor(DEAD() * 3); const m = new THREE.Mesh(dryGeo('oval', Math.min(0.11, L * 0.6), Math.min(0.06, L * 0.35), 0.8, v), dryMat(v)); m.position.set(...end); m.rotation.set(-2.2 - DEAD(), DEAD() * 6.28, 0, 'YXZ'); g.add(m); }
}
/** Пучок сухих стеблей из земли (радиус R, высота H) — для горшков и ящиков. */
export function dryBunch(g, seed, x, y, z, R, H, n = 7) {
  const was = DEAD; DEAD = rngf(seed * 131 + 7);
  for (let i = 0; i < n; i++) {
    const a = i / n * 6.28 + DEAD(); const r0 = DEAD() * R * 0.5; const r1 = R * (0.5 + DEAD()); const h = H * (0.45 + DEAD() * 0.55);
    const c = tube(g, [[x + Math.cos(a) * r0, y - 0.01, z + Math.sin(a) * r0], [x + Math.cos(a) * r0 * 1.5, y + h * 0.55, z + Math.sin(a) * r0 * 1.5], [x + Math.cos(a) * r1, y + h * (DEAD() < 0.3 ? 0.6 : 1), z + Math.sin(a) * r1]], 0.004 + H * 0.004, dryWood);
    for (let k = 0; k < 3; k++) { const p = c.getPoint(0.35 + DEAD() * 0.65); twig(g, p.x, p.y, p.z, H * (0.12 + DEAD() * 0.2), 0.0025); }
  }
  DEAD = was;
}
/** Засохшая лиана на стене: плоские ломаные плети с редкими листьями; от y = 0 вверх (или вниз при hang). */
export function dryVine(g, seed, hang) {
  const was = DEAD; DEAD = rngf(seed * 53 + 11); const s = hang ? -1 : 1;
  for (let i = 0; i < 7; i++) {
    let x = (DEAD() - 0.5) * 0.7; let y = 0; const pts = [[x, 0, 0.012]]; const H = 0.8 + DEAD() * 1.1;
    for (let k = 1; k <= 5; k++) { x = Math.max(-0.48, Math.min(0.48, x + (DEAD() - 0.5) * 0.28)); y = H * k / 5; pts.push([x, s * y, 0.012 + DEAD() * 0.02]); }
    tube(g, pts, 0.007, dryWood);
    for (let k = 1; k <= 5; k++) { const [px, py, pz] = pts[k]; if (DEAD() < 0.75) { const v = Math.floor(DEAD() * 3); const m = new THREE.Mesh(dryGeo('oval', 0.09, 0.06, 0.4, v), dryMat(v)); m.position.set(px, py, pz + 0.01); m.rotation.set(0, (DEAD() - 0.5) * 0.7, 1.6 + DEAD() * 3); g.add(m); } if (DEAD() < 0.6) tube(g, [[px, py, pz], [px + (DEAD() - 0.5) * 0.3, py + s * DEAD() * 0.15, pz]], 0.003, dryWood); }
  }
  DEAD = was;
}
function tube(g, pts, r, mt) { const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))); const geo = new THREE.TubeGeometry(c, 12, r, 5, false); const pos = geo.attributes.position; const segs = 12; for (let i = 0; i <= segs; i++) for (let j = 0; j <= 5; j++) { const k = i * 6 + j; const f = 1 - 0.55 * (i / segs); const p0 = c.getPoint(i / segs); pos.setXYZ(k, p0.x + (pos.getX(k) - p0.x) * f, p0.y + (pos.getY(k) - p0.y) * f, p0.z + (pos.getZ(k) - p0.z) * f); } g.add(new THREE.Mesh(geo, mt)); return c; }
const bendPts = (r, x0, y0, z0, x1, y1, z1, k = 0.12) => { const mx = (x0 + x1) / 2 + (r() - 0.5) * k; const mz = (z0 + z1) / 2 + (r() - 0.5) * k; return [[x0, y0, z0], [mx * 0.95 + x0 * 0.05, y0 + (y1 - y0) * 0.35, mz * 0.95], [mx, y0 + (y1 - y0) * 0.68, mz], [x1, y1, z1]]; };

function succulent(g, r, pc) { const y = pot(g, 0.07, 0.1, pc); for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; const k = i % 2; leaf(g, 'succ', 0.1 - k * 0.025, 0.05, 0, 0.5, 0, y, 0, -0.5 - k * 0.5, a, 0); } void r; }
function cactus(g, r, pc) {
  const y = pot(g, 0.1, 0.13, pc); const gm = new THREE.MeshStandardMaterial({ map: DEAD ? dryTex(2) : cactusTex(), roughness: DEAD ? 1 : 0.7 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.4, 12), gm); body.position.y = y + 0.19; g.add(body); const top = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), gm); top.position.y = y + 0.39; g.add(top);
  for (const s of [-1, 1]) { const ay = y + 0.14 + (s > 0 ? 0.05 : 0); branch(g, [[s * 0.045, ay, 0], [s * 0.1, ay, 0], [s * 0.12, ay + 0.06, 0], [s * 0.12, ay + 0.14, 0]], 0.026, gm); const tip = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), gm); tip.position.set(s * 0.12, ay + 0.14, 0); g.add(tip); }
  if (!DEAD && r() > 0.4) { for (const [fx, fy] of [[0.0, y + 0.43], [0.03, y + 0.4]]) { for (let p = 0; p < 5; p++) leaf(g, 'petal', 0.025, 0.018, 0xff6a9a, 0, fx, fy, 0.03, -1.2, p * 1.26, 0); } }
}
function fern(g, r, pc) { const y = pot(g, 0.12, 0.17, pc); for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2 + r() * 0.3; leaf(g, 'fern', 0.42 + r() * 0.16, 0.13, i % 5, 1.0 + r() * 0.7, 0, y, 0, -0.6 - r() * 0.5, a, 0); } }
function snake(g, r, pc) { const y = pot(g, 0.1, 0.16, pc); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + r(); const rr = 0.02 + r() * 0.04; leaf(g, 'long', 0.45 + r() * 0.4, 0.085, i % 5, 0.25 + r() * 0.35, Math.cos(a) * rr, y, Math.sin(a) * rr, -0.08 - r() * 0.2, a, 0); } }
function ficus(g, r, pc) {
  const y = pot(g, 0.16, 0.24, pc); branch(g, [[0, y, 0], [0.02, y + 0.3, 0.01], [-0.015, y + 0.6, 0.02], [0.01, y + 0.85, 0]], 0.024);
  for (let i = 0; i < 8; i++) {
    const a = i * 0.9 + r() * 0.3; const hy = y + 0.4 + (i / 8) * 0.55; const rr = 0.14 + r() * 0.1; const ex = Math.cos(a) * rr; const ez = Math.sin(a) * rr; const ey = hy + 0.14 + r() * 0.1;
    const c = branch(g, [[0, hy, 0], [ex * 0.4, hy + 0.04, ez * 0.4], [ex * 0.8, hy + 0.1, ez * 0.8], [ex, ey, ez]], 0.009);
    for (let k = 0; k < 4; k++) { const t = 0.4 + k * 0.2; const p = c.getPoint(Math.min(1, t)); const side = k % 2 ? 1 : -1; leaf(g, 'oval', 0.17 + r() * 0.06, 0.1, (i + k) % 5, 0.3, p.x, p.y, p.z, -0.7 - r() * 0.5, a + side * (0.9 + r() * 0.5), 0); }
    leaf(g, 'oval', 0.19, 0.11, i % 5, 0.3, ex, ey, ez, -0.55, a, 0);                                   // лист на конце ветки
  }
}
function monstera(g, r, pc) { const y = pot(g, 0.19, 0.26, pc); for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2 + 0.3; const x1 = Math.cos(a) * (0.2 + r() * 0.1); const z1 = Math.sin(a) * (0.2 + r() * 0.1); const y1 = y + 0.5 + r() * 0.4; branch(g, bendPts(r, 0, y, 0, x1, y1, z1, 0.1), 0.011, greenStem); leaf(g, 'monstera', 0.36 + r() * 0.1, 0.32, i % 5, 0.5, x1, y1, z1, -1.05 + r() * 0.4, a, 0); } }
function palmSmall(g, r, pc) { const y = pot(g, 0.14, 0.2, pc); branch(g, [[0, y, 0], [0.02, y + 0.12, 0], [0.0, y + 0.24, 0.01], [-0.01, y + 0.34, 0]], 0.022); for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; leaf(g, 'feather', 0.62 + r() * 0.1, 0.17, i % 5, 1.0 + r() * 0.5, 0, y + 0.34, 0, -0.7 - r() * 0.5, a, 0); } leaf(g, 'feather', 0.5, 0.15, 1, 0.5, 0, y + 0.34, 0, -0.15, 0.5, 0); }
function palmTall(g, r, pc) { const y = pot(g, 0.2, 0.3, pc); for (let k = 0; k < 5; k++) { const a = k * 1.3; const lean = 0.14 + k * 0.03; const x1 = Math.cos(a) * lean; const z1 = Math.sin(a) * lean; const top = y + 0.7 + k * 0.1; branch(g, bendPts(r, 0, y, 0, x1, top, z1, 0.08), 0.012, greenStem); for (let i = 0; i < 4; i++) { const b = a + i * 1.57 + r() * 0.4; leaf(g, 'feather', 0.7, 0.17, (k + i) % 5, 1.0 + r() * 0.5, x1, top, z1, -0.8 - r() * 0.5, b, 0); } } }
function flowers(g, r, pc) {
  const y = pot(g, 0.11, 0.15, pc); const cols = [0xff7aa8, 0xffe27a, 0xffffff, 0xd9a6ff, 0xff9a5a];
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * Math.PI * 2 + r(); const x1 = Math.cos(a) * 0.1; const z1 = Math.sin(a) * 0.1; const hh = 0.3 + r() * 0.18;
    const c = branch(g, bendPts(r, Math.cos(a) * 0.03, y, Math.sin(a) * 0.03, x1, y + hh, z1, 0.07), 0.004, greenStem); const col = cols[i % cols.length];
    for (let p = 0; p < 6; p++) leaf(g, 'petal', 0.055, 0.032, col, 0.3, x1, y + hh, z1, -1.2, p * 1.05 + a, 0); leaf(g, 'oval', 0.03, 0.025, 0xe8b830, 0, x1, y + hh + 0.003, z1, -1.57, 0, 0);
    const p1 = c.getPoint(0.45); leaf(g, 'long', 0.14, 0.05, i % 5, 0.4, p1.x, p1.y, p1.z, -0.9, a + 1.5, 0);
  }
}

/** Деревце на высоком стебле: два перевитых ствола и круглая крона из нарисованных листьев. */
function tree(g, r, pc) {
  const y = pot(g, 0.2, 0.34, pc); const cy = y + 1.0;
  for (const s of [-1, 1]) branch(g, [[s * 0.025, y, 0], [-s * 0.025, y + 0.28, s * 0.015], [s * 0.025, y + 0.56, -s * 0.015], [0, y + 0.84, 0]], 0.019);
  for (let i = 0; i < 90; i++) {
    const k = 1 - 2 * (i + 0.5) / 90; const a = i * 2.39996; const q = Math.sqrt(1 - k * k); const d = 0.2 + r() * 0.1;
    const x = Math.cos(a) * q * d; const z = Math.sin(a) * q * d; const h = cy + k * d * 1.1;
    if (i % 9 === 0) branch(g, [[0, y + 0.82, 0], [x * 0.5, (cy + h) / 2, z * 0.5], [x, h, z]], 0.007);
    leaf(g, 'oval', 0.13 + r() * 0.05, 0.075, i % 5, 0.35, x, h, z, -1.2 + k * 0.9 + (r() - 0.5) * 0.5, Math.PI / 2 - a + (r() - 0.5), (r() - 0.5) * 0.8);
  }
}

export const PLANTS = {
  plant_tree: { name: 'Деревце на высоком стебле', w: 0.7, d: 0.7, h: 1.65, build: tree },
  plant_succulent: { name: 'Суккулент в маленьком горшке', w: 0.16, d: 0.16, h: 0.2, build: succulent },
  plant_cactus: { name: 'Кактус с отростками', w: 0.22, d: 0.22, h: 0.6, build: cactus },
  plant_fern: { name: 'Папоротник в горшке', w: 0.7, d: 0.7, h: 0.45, build: fern },
  plant_flowers: { name: 'Цветы в горшке', w: 0.3, d: 0.3, h: 0.55, build: flowers },
  plant_snake: { name: 'Сансевиерия (щучий хвост)', w: 0.4, d: 0.4, h: 0.85, build: snake },
  plant_ficus: { name: 'Фикус с кроной', w: 0.6, d: 0.6, h: 1.3, build: ficus },
  plant_monstera: { name: 'Монстера с большими листьями', w: 0.8, d: 0.8, h: 1.1, build: monstera },
  plant_palm_small: { name: 'Пальма небольшая', w: 1.0, d: 1.0, h: 1.0, build: palmSmall },
  plant_palm_tall: { name: 'Пальма высокая (арека)', w: 1.2, d: 1.2, h: 1.7, build: palmTall },
};
export const PLANT_KINDS = new Set(Object.keys(PLANTS));
export function buildPlant(kind, set, it) { const g = new THREE.Group(); const r = rngf(((it && it.id) || 5) * 331 + kind.length * 17); const dead = !!(it && it.dead); if (dead) setDead((it && it.id) || 5); PLANTS[kind].build(g, r, POT_COLS[(set || 0) % POT_COLS.length]);
  if (dead) { setDead(null); const P2 = PLANTS[kind]; if (kind !== 'plant_cactus') dryBunch(g, ((it && it.id) || 5) + 1, 0, Math.min(0.24, P2.h * 0.2), 0, P2.w * 0.16, P2.h * 0.55, P2.h > 0.4 ? 6 : 4); else for (const c of g.children) { c.scale.x *= 0.86; c.scale.z *= 0.8; } }
  const out = mergeByMaterial(g); if (dead) out.traverse((m) => { if (!m.isMesh) return; const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < 0.003) p.setY(i, 0.003); }); out.position.y = 0.035; return out; }          // поднят на 3,5 см: блюдце не тонет в покрытии пола и ковре (они лежат на 2,6–3 см)
/** Маленькое растение для полки (в книжных шкафах): горшок с настоящими листьями, x/y/z — центр основания. */
export function addMiniPlant(g, r, x, y, z, kind = 0) { const m = new THREE.Group(); (kind ? fern : succulent)(m, r, [0xb85a34, 0xf0ece2, 0x2f5f9a][Math.floor(r() * 3)]); m.scale.setScalar(kind ? 0.38 : 0.85); m.position.set(x, y, z); g.add(m); }

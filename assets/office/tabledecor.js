// ДЕКОР НА СТОЛЫ И ПОЛКИ (80–90-е): фрукты, корзины, цветы, вазы, подсвечники, бутылки, посуда, журналы, газета, пепельница, дисковый телефон, магнитола, кассеты, пульт,
// будильник, калькулятор, кубик Рубика, фоторамка, конфетница, поднос с графином. Ставятся на столы, комоды и полки (как светильники), всё рисуется кодом; рисунки на предметах —
// в стиле манги/аниме тех лет: тушевой контур, плоская заливка с тенью и бликом, штриховка. Лицом +z, начало на поверхности, по центру.
import * as THREE from 'three';
import { dryBunch, mergeByMaterial, handDrawn } from './plants.js';
const posterMat = () => new THREE.MeshStandardMaterial({ color: 0xffffff }), MAG_LIST = [{ n: '' }], NEWS_LIST = [{ n: '' }];

const rngf = (s) => () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const mc = new Map(); const M = (c, r = 0.6, m = 0, extra = null) => { const k = c + ':' + r + ':' + m + (extra ? JSON.stringify(extra) : ''); let x = mc.get(k); if (!x) { x = new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...(extra || {}) }); mc.set(k, x); } return x; };
const GLASS = () => M(0xcfe6ee, 0.1, 0.1, { transparent: true, opacity: 0.55, side: THREE.DoubleSide });
const tc = new Map();
function ctex(key, w, h, draw, hd = 0.4) { let t = tc.get(key); if (t) return t; const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); draw(x, w, h); if (hd) handDrawn(x, w, h, key.length * 13 + w, hd, false); t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; tc.set(key, t); return t; }
const INK = '#1a1420';
const tm = (map, r = 0.55) => new THREE.MeshStandardMaterial({ map, roughness: r });
function bx(g, m, w, h, d, x, y, z) { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y + h / 2, z); g.add(o); return o; }
function cy(g, m, rt, rb, h, x, y, z, seg = 16) { const o = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m); o.position.set(x, y + h / 2, z); g.add(o); return o; }
function lathe(g, m, pts, x, y, z, seg = 22, planar = false) {
  const geo = new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), seg); m.side = THREE.DoubleSide;
  if (planar) { const pos = geo.attributes.position; const uv = geo.attributes.uv; let R = 0; for (let i = 0; i < pos.count; i++) R = Math.max(R, Math.hypot(pos.getX(i), pos.getZ(i))); for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / R * 0.5 + 0.5, pos.getZ(i) / R * 0.5 + 0.5); }          // тарелка: рисунок накладывается сверху, как на плоский круг
  const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o;
}
function sph(g, m, r, x, y, z, sx = 1, sy = 1, sz = 1) { const o = new THREE.Mesh(new THREE.SphereGeometry(r, r < 0.06 ? 9 : 14, r < 0.06 ? 6 : 10), m); o.scale.set(sx, sy, sz); o.position.set(x, y, z); g.add(o); return o; }

// ---------------------------------------------------------------- текстуры (манга-рисунок: контур, заливка, тень, блик)
const fruitTex = (kind) => ctex('fr' + kind, 128, 128, (x, w, h) => {
  const col = { apple: ['#d23a2e', '#8a1f1c', '#ff8a70'], green: ['#8cc63e', '#4e8a1f', '#d8f08a'], orange: ['#f08a1e', '#b8560e', '#ffd070'], pear: ['#d8d04a', '#8a8a22', '#fff6a0'], plum: ['#6a3a8a', '#321a4a', '#b08ad0'] }[kind];
  x.fillStyle = col[0]; x.fillRect(0, 0, w, h); x.fillStyle = col[1]; x.fillRect(0, h * 0.62, w, h * 0.38);                                  // тень снизу
  x.fillStyle = col[2]; x.beginPath(); x.ellipse(w * 0.3, h * 0.38, 9, 18, -0.4, 0, 7); x.fill();                                            // блик
  x.strokeStyle = INK; x.lineWidth = 3; x.strokeRect(0, 0, w, h);
  if (kind === 'orange') { x.fillStyle = 'rgba(120,50,0,0.35)'; for (let i = 0; i < 40; i++) x.fillRect((i * 37) % w, (i * 53) % h, 2, 2); }
});
const wickerTex = () => ctex('wicker', 128, 128, (x, w, h) => {
  x.fillStyle = '#b8884a'; x.fillRect(0, 0, w, h); x.strokeStyle = '#6a4420'; x.lineWidth = 2;
  for (let j = 0; j < 8; j++) { x.fillStyle = j % 2 ? '#c9985a' : '#a8763a'; x.fillRect(0, j * 16, w, 14); for (let i = 0; i < 8; i++) { x.fillStyle = (i + j) % 2 ? '#d6a868' : '#9a6a30'; x.fillRect(i * 16 + (j % 2 ? 8 : 0) % w, j * 16 + 2, 12, 10); } x.strokeRect(0, j * 16, w, 14); }
});
const magTex = (i) => ctex('mag' + i, 128, 168, (x, w, h) => {                                                                              // обложка журнала: шапка-логотип, героиня в стиле аниме, крупные заголовки
  const bg = ['#e8505a', '#3a78c8', '#f2c230', '#58b08a', '#a868c8'][i % 5]; x.fillStyle = bg; x.fillRect(0, 0, w, h);
  x.fillStyle = 'rgba(255,255,255,0.25)'; for (let k = 0; k < 7; k++) { x.beginPath(); x.moveTo(w / 2, h * 0.5); x.lineTo(w / 2 + Math.cos(k) * 200, h * 0.5 + Math.sin(k) * 200); x.lineTo(w / 2 + Math.cos(k + 0.25) * 200, h * 0.5 + Math.sin(k + 0.25) * 200); x.fill(); }   // лучи
  x.fillStyle = '#fff'; x.fillRect(0, 0, w, 26); x.fillStyle = INK; x.font = 'bold 20px Georgia'; x.textAlign = 'center'; x.fillText(['MODE', 'POP+', 'TV Guide', 'Music', 'Anime!'][i % 5], w / 2, 20);
  x.fillStyle = '#f6d8c0'; x.beginPath(); x.ellipse(w / 2, 82, 22, 28, 0, 0, 7); x.fill(); x.strokeStyle = INK; x.lineWidth = 2.5; x.stroke();                // лицо
  x.fillStyle = ['#2a1a2a', '#c8402a', '#e8c040'][i % 3]; x.beginPath(); x.ellipse(w / 2, 66, 28, 24, 0, Math.PI, 0); x.fill(); x.stroke(); x.fillRect(w / 2 - 28, 66, 8, 40); x.fillRect(w / 2 + 20, 66, 8, 40);   // волосы
  x.fillStyle = '#2a4a8a'; x.beginPath(); x.ellipse(w / 2 - 9, 84, 5, 7, 0, 0, 7); x.ellipse(w / 2 + 9, 84, 5, 7, 0, 0, 7); x.fill(); x.fillStyle = '#fff'; x.fillRect(w / 2 - 11, 80, 3, 3); x.fillRect(w / 2 + 7, 80, 3, 3);   // глаза с бликами
  x.fillStyle = '#e8606a'; x.fillRect(w / 2 - 4, 98, 8, 2); x.fillStyle = INK; x.font = 'bold 14px sans-serif'; x.fillStyle = '#fff'; x.fillText('SPECIAL!', w / 2, h - 30); x.fillStyle = INK; x.font = '10px sans-serif'; x.fillText('Vol. ' + (80 + i * 3) + '  1989', w / 2, h - 14);
  x.strokeStyle = INK; x.lineWidth = 3; x.strokeRect(0, 0, w, h);
});
const paperTex = (i) => ctex('news' + i, 128, 180, (x, w, h) => {
  x.fillStyle = '#e8e2cc'; x.fillRect(0, 0, w, h); x.fillStyle = INK; x.textAlign = 'center'; let fs = 20; x.font = 'bold ' + fs + 'px Georgia'; const title = 'DAILY NEWS'; while (x.measureText(title).width > w - 16 && fs > 8) { fs -= 1; x.font = 'bold ' + fs + 'px Georgia'; }
  x.fillText(title, w / 2, 26); x.fillRect(6, 32, w - 12, 2); x.fillRect(6, 36, w - 12, 1);
  x.fillStyle = '#7a7a72'; x.fillRect(8, 44, 54, 44); x.fillStyle = '#cfcab8'; x.fillRect(10, 46, 50, 40); x.fillStyle = '#8a8a82'; x.beginPath(); x.arc(35, 62, 9, 0, 7); x.fill(); x.fillRect(24, 70, 22, 16);
  x.font = 'bold 11px Georgia'; x.fillStyle = INK; x.textAlign = 'left'; const hl = ['MARKET UP', 'CITY NEWS', 'SPORTS'][i % 3]; x.fillText(hl, 68, 56); x.fillRect(68, 60, 52, 1.5);
  for (let j = 0; j < 12; j++) { x.fillStyle = '#4a4a44'; x.fillRect(8, 96 + j * 6, 54 - (j % 3) * 7, 2); x.fillRect(68, 66 + j * 5.5, 52 - (j % 4) * 6, 2); x.fillRect(68, 134 + (j % 5) * 5.5, 52 - (j % 3) * 5, 2); }
});
const dialTex = () => ctex('dial', 128, 128, (x, w, h) => { x.fillStyle = '#e8e2d0'; x.beginPath(); x.arc(64, 64, 62, 0, 7); x.fill(); x.strokeStyle = INK; x.lineWidth = 3; x.stroke(); for (let i = 0; i < 10; i++) { const a = 0.6 + i * 0.5; x.fillStyle = '#2a2a30'; x.beginPath(); x.arc(64 + Math.cos(a) * 44, 64 + Math.sin(a) * 44, 8, 0, 7); x.fill(); x.fillStyle = INK; x.font = '8px sans-serif'; x.textAlign = 'center'; x.fillText(String((i + 1) % 10), 64 + Math.cos(a) * 30, 67 + Math.sin(a) * 30); } x.fillStyle = '#c9a24a'; x.beginPath(); x.arc(64, 64, 10, 0, 7); x.fill(); x.stroke(); });
const clockTex = () => ctex('clock', 128, 128, (x, w, h) => { x.fillStyle = '#f4efe0'; x.beginPath(); x.arc(64, 64, 62, 0, 7); x.fill(); x.strokeStyle = INK; x.lineWidth = 4; x.stroke(); for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; x.lineWidth = i % 3 ? 2 : 4; x.beginPath(); x.moveTo(64 + Math.cos(a) * 50, 64 + Math.sin(a) * 50); x.lineTo(64 + Math.cos(a) * 58, 64 + Math.sin(a) * 58); x.stroke(); } x.font = 'bold 18px Georgia'; x.textAlign = 'center'; x.fillStyle = INK; x.fillText('12', 64, 36); x.fillText('6', 64, 100); x.fillText('3', 100, 70); x.fillText('9', 28, 70); x.lineWidth = 5; x.beginPath(); x.moveTo(64, 64); x.lineTo(64, 38); x.stroke(); x.lineWidth = 3; x.beginPath(); x.moveTo(64, 64); x.lineTo(82, 74); x.stroke(); x.strokeStyle = '#d23a2e'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(64, 64); x.lineTo(40, 90); x.stroke(); });
const speakerTex = () => ctex('spk', 128, 128, (x, w, h) => { x.fillStyle = '#2a2a2e'; x.beginPath(); x.arc(64, 64, 62, 0, 7); x.fill(); x.strokeStyle = '#6a6a72'; x.lineWidth = 3; for (const r of [52, 40, 26, 12]) { x.beginPath(); x.arc(64, 64, r, 0, 7); x.stroke(); } x.fillStyle = '#9a9aa4'; x.beginPath(); x.arc(64, 64, 8, 0, 7); x.fill(); x.strokeStyle = INK; x.lineWidth = 3; x.beginPath(); x.arc(64, 64, 62, 0, 7); x.stroke(); });
const tapeTex = (i) => ctex('tape' + i, 128, 80, (x, w, h) => { x.fillStyle = ['#2a2a30', '#3a5a8a', '#8a2a2a'][i % 3]; x.fillRect(0, 0, w, h); x.fillStyle = '#f0e8d0'; x.fillRect(8, 8, w - 16, 28); x.fillStyle = INK; x.font = 'bold 12px Georgia'; x.fillText(['Best Hits 89', 'Mix Tape', 'Movie'][i % 3], 14, 26); x.fillStyle = '#1a1a1e'; x.beginPath(); x.arc(38, 56, 12, 0, 7); x.arc(90, 56, 12, 0, 7); x.fill(); x.fillStyle = '#e8e8e8'; x.beginPath(); x.arc(38, 56, 5, 0, 7); x.arc(90, 56, 5, 0, 7); x.fill(); x.strokeStyle = INK; x.lineWidth = 3; x.strokeRect(0, 0, w, h); });
const photoTex = (i) => ctex('ph' + i, 96, 128, (x, w, h) => { x.fillStyle = ['#9ac8e8', '#f0c890', '#b8e0b0'][i % 3]; x.fillRect(0, 0, w, h); x.fillStyle = ['#4a8ac8', '#d89a50', '#68b068'][i % 3]; x.fillRect(0, h * 0.62, w, h * 0.38); x.fillStyle = '#f6d8c0'; for (const px of [34, 62]) { x.beginPath(); x.arc(px, 62, 11, 0, 7); x.fill(); x.strokeStyle = INK; x.lineWidth = 2; x.stroke(); x.fillStyle = ['#c84a4a', '#4a6ac8'][px > 40 ? 1 : 0]; x.fillRect(px - 11, 74, 22, 34); x.strokeRect(px - 11, 74, 22, 34); x.fillStyle = '#f6d8c0'; } x.fillStyle = '#2a1a2a'; x.beginPath(); x.arc(34, 56, 11, Math.PI, 0); x.arc(62, 56, 11, Math.PI, 0); x.fill(); });
const platePat = () => ctex('plate', 128, 128, (x, w, h) => { x.fillStyle = '#f2eee4'; x.beginPath(); x.arc(64, 64, 62, 0, 7); x.fill(); x.strokeStyle = '#2f5f9a'; x.lineWidth = 3; for (const r of [56, 40]) { x.beginPath(); x.arc(64, 64, r, 0, 7); x.stroke(); } for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; x.fillStyle = '#2f5f9a'; x.beginPath(); x.ellipse(64 + Math.cos(a) * 48, 64 + Math.sin(a) * 48, 4, 7, a + Math.PI / 2, 0, 7); x.fill(); } x.fillStyle = '#d9a72e'; x.beginPath(); x.arc(64, 64, 10, 0, 7); x.fill(); x.strokeStyle = INK; x.lineWidth = 2; x.stroke(); });
const vasePat = (k) => ctex('vp' + k, 128, 128, (x, w, h) => { x.fillStyle = ['#e8e2d0', '#2f4f8a', '#b8352f'][k % 3]; x.fillRect(0, 0, w, h); x.strokeStyle = ['#2f5f9a', '#f0e6c0', '#f0d890'][k % 3]; x.lineWidth = 3; for (let j = 0; j < 4; j++) { x.beginPath(); x.moveTo(0, 20 + j * 30); for (let i = 0; i <= 8; i++) x.lineTo(i * 16, 20 + j * 30 + (i % 2 ? 8 : -8)); x.stroke(); } x.fillStyle = ['#2f5f9a', '#f0e6c0', '#f0d890'][k % 3]; for (let i = 0; i < 4; i++) { x.beginPath(); x.arc(i * 32 + 16, 64, 8, 0, 7); x.fill(); } });
const calcTex = () => ctex('calc', 96, 128, (x, w, h) => { x.fillStyle = '#2a2c32'; x.fillRect(0, 0, w, h); x.fillStyle = '#9ac89a'; x.fillRect(8, 8, w - 16, 24); x.fillStyle = INK; x.font = 'bold 18px monospace'; x.textAlign = 'right'; x.fillText('1989.', w - 12, 27); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { x.fillStyle = c === 3 ? '#d96a2e' : '#d8d4c8'; x.fillRect(8 + c * 21, 42 + r * 20, 18, 16); x.strokeStyle = INK; x.lineWidth = 1.5; x.strokeRect(8 + c * 21, 42 + r * 20, 18, 16); } });
const rubikTex = () => ctex('rubik', 96, 96, (x, w, h) => { const cs = ['#d23a2e', '#2f6ac8', '#f2c230', '#f0f0f0', '#2f9a4a', '#f08a1e']; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) { x.fillStyle = cs[(r * 2 + c * 3 + r * c) % 6]; x.fillRect(c * 32 + 2, r * 32 + 2, 28, 28); } x.strokeStyle = INK; x.lineWidth = 3; for (let i = 0; i <= 3; i++) { x.beginPath(); x.moveTo(i * 32, 0); x.lineTo(i * 32, 96); x.stroke(); x.beginPath(); x.moveTo(0, i * 32); x.lineTo(96, i * 32); x.stroke(); } }, 0);
const remoteTex = () => ctex('remote', 64, 160, (x, w, h) => { x.fillStyle = '#26282e'; x.fillRect(0, 0, w, h); x.fillStyle = '#d23a2e'; x.beginPath(); x.arc(32, 16, 8, 0, 7); x.fill(); for (let r = 0; r < 6; r++) for (let c = 0; c < 3; c++) { x.fillStyle = r === 5 ? '#4a7ad8' : '#8a8e96'; x.fillRect(6 + c * 19, 34 + r * 20, 16, 14); } });

// ---------------------------------------------------------------- построители
function fruitMesh(g, kind, r, x, y, z, s = 1) {
  if (kind === 'banana') { const c = new THREE.Mesh(new THREE.TorusGeometry(0.06 * s, 0.012 * s, 6, 14, Math.PI * 0.9), M(0xf2d230, 0.5)); c.position.set(x, y + 0.04 * s, z); c.rotation.set(Math.PI / 2 * 0.3, r() * 6, 0); g.add(c); const t = sph(g, M(0x3a2a1a), 0.008 * s, x, y + 0.04 * s, z); void t; return; }
  if (kind === 'grapes') { for (let i = 0; i < 16; i++) sph(g, M(0x5a2a7a, 0.4), 0.014 * s, x + (r() - 0.5) * 0.05 * s, y + 0.01 + r() * 0.05 * s, z + (r() - 0.5) * 0.05 * s); return; }
  const m = tm(fruitTex(kind), 0.4); const o = sph(g, m, 0.036 * s, x, y + 0.036 * s, z, 1, kind === 'pear' ? 1.3 : 0.95, 1); o.rotation.y = r() * 6; if (kind !== 'orange') { const st = cy(g, M(0x4a3a1a), 0.003, 0.003, 0.014, x, y + 0.07 * s, z, 5); void st; }
}
const FRUITS = [['apple', 'green', 'apple', 'plum'], ['orange', 'orange', 'orange', 'pear'], ['banana', 'grapes', 'apple', 'green'], ['apple', 'orange', 'banana', 'grapes']];
function fruitBowl(g, r, set) { const gl = M(0xe8f0f4, 0.12, 0.1, { transparent: true, opacity: 0.8, side: THREE.DoubleSide }); lathe(g, gl, [[0, 0], [0.05, 0], [0.06, 0.02], [0.14, 0.07], [0.145, 0.075], [0.136, 0.075], [0.055, 0.02]], 0, 0, 0); const fs = FRUITS[(set || 0) % 4]; const pos = [[0, 0.04, 0], [0.06, 0.04, 0.03], [-0.06, 0.04, 0.03], [0.02, 0.04, -0.07], [-0.03, 0.075, 0], [0.04, 0.078, 0.01]]; pos.forEach((p, i) => fruitMesh(g, fs[i % 4], r, p[0], p[1], p[2])); }
function fruitPlate(g, r, set) { lathe(g, tm(platePat(), 0.35), [[0, 0.003], [0.11, 0.003], [0.14, 0.02], [0.145, 0.02], [0.112, 0]], 0, 0, 0, 24, true); for (let i = 0; i < 3; i++) fruitMesh(g, FRUITS[(set || 0) % 4][i], r, (i - 1) * 0.06, 0.012, (i % 2) * 0.04 - 0.02); }
function basket(g, r, handle) { const wm = tm(wickerTex(), 0.9); wm.side = THREE.DoubleSide; lathe(g, wm, [[0, 0], [0.11, 0], [0.13, 0.04], [0.16, 0.11], [0.15, 0.115], [0.125, 0.045], [0.0, 0.02]], 0, 0, 0, 24); if (handle) { const h = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.01, 6, 20, Math.PI), M(0xa8763a, 0.9)); h.position.set(0, 0.11, 0); g.add(h); } }
function basketBread(g, r) { basket(g, r, false); const bm = M(0xc98a3a, 0.8); for (let i = 0; i < 4; i++) { const b = sph(g, bm, 0.05, (i - 1.5) * 0.045, 0.1, (i % 2 - 0.5) * 0.05, 1.3, 0.75, 0.8); b.rotation.y = r() * 3; } bx(g, M(0xe8d8d0, 0.9), 0.2, 0.004, 0.2, 0, 0.06, 0); }
function basketFruit(g, r, set) { basket(g, r, true); const fs = FRUITS[(set || 0) % 4]; [[0, 0.06, 0], [0.07, 0.07, 0.03], [-0.07, 0.07, 0.02], [0.02, 0.1, -0.05], [-0.03, 0.12, 0.03]].forEach((p, i) => fruitMesh(g, fs[i % 4], r, p[0], p[1], p[2])); }
let deadNow = 0;                                                                    // строятся засохшие цветы (свойство предмета dead): номер для случайной формы
function flowersVase(g, r, set) {
  lathe(g, GLASS(), [[0, 0], [0.04, 0], [0.048, 0.03], [0.036, 0.1], [0.04, 0.13], [0.034, 0.13], [0.03, 0.1], [0.04, 0.03], [0, 0.005]], 0, 0, 0);
  const cols = [[0xffffff, 0xf2c230], [0xff9ac0, 0xf2c230], [0xf2c230, 0x8a5a2a]][(set || 0) % 3]; const gs = M(0x4a8a4a, 0.8);
  if (deadNow) { dryBunch(g, deadNow, 0, 0.05, 0, 0.055, 0.24, 6); return; }
  for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; const tx = Math.cos(a) * 0.06; const tz = Math.sin(a) * 0.06; const ty = 0.22 + r() * 0.08;
    const c = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.04, 0), new THREE.Vector3(tx * 0.4, 0.12, tz * 0.4), new THREE.Vector3(tx, ty, tz)]); g.add(new THREE.Mesh(new THREE.TubeGeometry(c, 8, 0.003, 4), gs));
    for (let p = 0; p < 8; p++) { const a2 = p * Math.PI / 4; const pe = new THREE.Mesh(new THREE.CircleGeometry(0.018, 8), M(cols[0], 0.6, 0, { side: THREE.DoubleSide })); pe.scale.set(0.45, 1, 1); pe.position.set(tx + Math.cos(a2) * 0.016, ty + 0.002, tz + Math.sin(a2) * 0.016); pe.rotation.set(-Math.PI / 2, 0, -a2 + Math.PI / 2); g.add(pe); } sph(g, M(cols[1], 0.7), 0.009, tx, ty + 0.004, tz, 1, 0.6, 1); }
}
function vase(g, r, k) { const m = tm(vasePat(k), 0.35); const prof = [[[0, 0], [0.05, 0], [0.075, 0.07], [0.05, 0.16], [0.03, 0.2], [0.04, 0.23], [0.032, 0.235], [0.024, 0.2], [0.04, 0.16], [0.065, 0.07], [0.0, 0.004]], [[0, 0], [0.04, 0], [0.09, 0.08], [0.07, 0.15], [0.032, 0.18], [0.034, 0.19], [0.028, 0.19], [0.026, 0.18], [0.064, 0.15], [0.084, 0.08], [0, 0.004]], [[0, 0], [0.03, 0], [0.034, 0.1], [0.022, 0.18], [0.028, 0.2], [0.022, 0.2], [0.016, 0.18], [0.026, 0.1], [0, 0.004]]][k % 3]; lathe(g, m, prof, 0, 0, 0, 24); void r; }
function candlesticks(g, r) { const br = M(0xc9a24a, 0.3, 0.8); for (const s of [-1, 1]) { const x = s * 0.07; cy(g, br, 0.04, 0.045, 0.01, x, 0, 0); cy(g, br, 0.01, 0.014, 0.12, x, 0.01, 0); cy(g, br, 0.022, 0.012, 0.02, x, 0.13, 0); cy(g, M(0xf2ead2, 0.8), 0.012, 0.012, 0.1 - s * 0.01, x, 0.15, 0, 10); const f = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.026, 6), M(0xffb04a, 0.4, 0, { emissive: new THREE.Color(0xff8a20), emissiveIntensity: 1 })); f.position.set(x, 0.27 - s * 0.01, 0); g.add(f); } void r; }
function bottle(g, r, kind) { const gm = M(kind ? 0x1f4a2a : 0x3a2a1a, 0.2, 0.1); cy(g, gm, 0.034, 0.034, 0.18, 0, 0, 0, 14); cy(g, gm, 0.012, 0.034, 0.07, 0, 0.18, 0, 12); cy(g, gm, 0.012, 0.012, 0.05, 0, 0.25, 0, 10); cy(g, kind ? M(0xd9a72e, 0.4, 0.5) : M(0xb8352f), 0.0135, 0.0135, 0.03, 0, 0.28, 0, 10); const lb = ctex('lab' + kind, 64, 64, (x, w, h) => { x.fillStyle = '#f0e6c8'; x.fillRect(0, 0, w, h); x.strokeStyle = '#8a2f2f'; x.lineWidth = 3; x.strokeRect(4, 4, w - 8, h - 8); x.fillStyle = '#8a2f2f'; x.font = 'bold 14px Georgia'; x.textAlign = 'center'; x.fillText(kind ? 'CHAMP' : 'VINO', w / 2, 30); x.beginPath(); x.arc(w / 2, 46, 6, 0, 7); x.fill(); }); const l = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.062), tm(lb, 0.7)); l.position.set(0, 0.09, 0.0345); g.add(l); void r; }
function platesStack(g, r) { for (let i = 0; i < 5; i++) lathe(g, tm(platePat(), 0.35), [[0, 0.003], [0.1, 0.003], [0.125, 0.018], [0.13, 0.018], [0.1, 0]], 0.003 * i, i * 0.016, 0.0, 24, true); void r; }
function plateSingle(g) { lathe(g, tm(platePat(), 0.35), [[0, 0.003], [0.11, 0.003], [0.14, 0.02], [0.145, 0.02], [0.112, 0]], 0, 0, 0, 24, true); }
/** Трубка-ручка/носик по точкам: концы заходят внутрь корпуса, поэтому ручка срослась с ним (без зазора и срезов). */
function tube(g, m, pts, r, x, z, seg = 14) { const c = new THREE.CatmullRomCurve3(pts.map(([a, b, d]) => new THREE.Vector3(x + a, b, z + d))); const o = new THREE.Mesh(new THREE.TubeGeometry(c, seg, r, 8), m); g.add(o); return o; }
function cup(g, x, z, col = 0xf2eee4) {
  const cm = M(col, 0.35); M(0xf8f4ea, 0.35);
  lathe(g, M(0xf8f4ea, 0.35), [[0, 0.004], [0.052, 0.004], [0.066, 0.013], [0.0, 0.013]], x, 0, z);                                      // блюдце
  lathe(g, cm, [[0, 0.013], [0.024, 0.013], [0.04, 0.062], [0.037, 0.062], [0.022, 0.017], [0, 0.017]], x, 0, z, 18);                       // чашка
  tube(g, cm, [[0.034, 0.055, 0], [0.066, 0.05, 0], [0.07, 0.03, 0], [0.028, 0.02, 0]], 0.0045, x, z);                                      // ручка: оба конца внутри стенки
}
function pot(g, x, z, col, tall = 0.1) {
  const pm = M(col, 0.3);
  lathe(g, pm, [[0, 0.01], [0.05, 0.01], [0.064, tall * 0.5], [0.05, tall * 0.9], [0.032, tall], [0, tall]], x, 0, z, 20);                   // корпус
  cy(g, pm, 0.026, 0.028, 0.012, x, tall - 0.004, z, 14); sph(g, M(0xc9a24a, 0.4, 0.6), 0.009, x, tall + 0.018, z);                         // крышка с шариком
  tube(g, pm, [[0.05, tall * 0.42, 0], [0.085, tall * 0.55, 0], [0.108, tall * 0.9, 0]], 0.0105, x, z, 12);                                   // носик
  tube(g, pm, [[-0.052, tall * 0.8, 0], [-0.095, tall * 0.74, 0], [-0.1, tall * 0.42, 0], [-0.058, tall * 0.28, 0]], 0.0075, x, z);          // ручка: концы в корпусе
}
function scaled(g, k, build) { const sg = new THREE.Group(); build(sg); sg.scale.setScalar(k); g.add(sg); }
function coffeeSet(g, r) { scaled(g, 1.45, (sg) => { bx(sg, M(0x6a4a30, 0.6), 0.34, 0.012, 0.22, 0, 0, 0); pot(sg, -0.07, 0, 0x2f4f8a, 0.12); cup(sg, 0.08, 0.04, 0xf2eee4); cup(sg, 0.08, -0.05, 0xf2eee4); }); void r; }
function teaSet(g, r) { scaled(g, 1.5, (sg) => { pot(sg, -0.07, 0, 0xf2eee4, 0.1); cup(sg, 0.08, 0.05, 0xf2eee4); cup(sg, 0.07, -0.05, 0xf2eee4); }); void r; }
function magazines(g, r, set) { for (let i = 0; i < 3; i++) { const m = posterMat(MAG_LIST[((set || 0) + i * 4) % MAG_LIST.length].f, 0.6); const o = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.006, 0.28), [M(0xe8e2d0), M(0xe8e2d0), m, M(0xcfc8b4), M(0xe8e2d0), M(0xe8e2d0)]); o.position.set((r() - 0.5) * 0.02, 0.003 + i * 0.007, (r() - 0.5) * 0.02); o.rotation.y = (r() - 0.5) * 0.7; g.add(o); } }
function newspaper(g, r, set) { for (let i = 0; i < 3; i++) { const m = posterMat(NEWS_LIST[((set || 0) + i) % NEWS_LIST.length].f, 0.9); const o = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.004, 0.28), [M(0xdcd6c0), M(0xdcd6c0), m, M(0xcfc8b0), M(0xdcd6c0), M(0xdcd6c0)]); o.position.set((r() - 0.5) * 0.04, 0.002 + i * 0.004, (r() - 0.5) * 0.04); o.rotation.y = (r() - 0.5) * 1.4; o.rotation.z = (r() - 0.5) * 0.06; g.add(o); } }
function ashtray(g, r) { lathe(g, M(0xcfe6ee, 0.1, 0.1, { transparent: true, opacity: 0.85, side: THREE.DoubleSide }), [[0, 0], [0.06, 0], [0.075, 0.025], [0.07, 0.027], [0.056, 0.008], [0, 0.008]], 0, 0, 0); const c = cy(g, M(0xf0ece0), 0.004, 0.004, 0.08, 0.02, 0.012, 0, 8); c.rotation.z = 1.35; cy(g, M(0xc88a3a), 0.004, 0.004, 0.02, -0.02, 0.014, 0.0, 8).rotation.z = 1.35; for (let i = 0; i < 3; i++) sph(g, M(0x7a7a78, 0.9), 0.006, (r() - 0.5) * 0.05, 0.01, (r() - 0.5) * 0.05); }
/** Усечённая пирамида (плоские грани): низ w0×d0, верх w1×d1 на высоте h, центр верха сдвинут по z на z1. */
function frustumGeo(w0, d0, w1, d1, h, z1) {
  const a = [[-w0 / 2, 0, -d0 / 2], [w0 / 2, 0, -d0 / 2], [w0 / 2, 0, d0 / 2], [-w0 / 2, 0, d0 / 2]]; const b = [[-w1 / 2, h, z1 - d1 / 2], [w1 / 2, h, z1 - d1 / 2], [w1 / 2, h, z1 + d1 / 2], [-w1 / 2, h, z1 + d1 / 2]];
  const q = [[a[0], a[1], a[2], a[3]], [b[0], b[3], b[2], b[1]], [a[0], b[0], b[1], a[1]], [a[1], b[1], b[2], a[2]], [a[2], b[2], b[3], a[3]], [a[3], b[3], b[0], a[0]]];
  const pos = []; for (const f of q) for (const i of [0, 1, 2, 0, 2, 3]) pos.push(...f[i]);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.computeVertexNormals(); return geo;
}
function phone(g, r, set = 0) {
  // Классический настольный телефон: корпус — скошенная трапеция (задняя грань вертикальна, спереди скос с диском), сверху трубка дугой, концы-чашки смотрят ВНИЗ, лежат на выступах.
  const body = [0xd23a2e, 0xe9e4d4, 0x3a3d44][set || 0] ?? 0xd23a2e; const bm = M(body, 0.3, 0.1); const dk = M(new THREE.Color(body).multiplyScalar(0.85).getHex(), 0.3, 0.1); const hh = 0.09; const D0 = 0.2; const D1 = 0.1; const z1 = -D0 / 2 + D1 / 2;
  g.add(new THREE.Mesh(frustumGeo(0.28, D0, 0.25, D1, hh, z1), bm));
  const nz = D0 / 2 - (z1 + D1 / 2); const len = Math.hypot(nz, hh); const ny = nz / len; const nzz = hh / len;                              // нормаль скоса
  const mx = 0; const my = hh / 2; const mz = (D0 / 2 + z1 + D1 / 2) / 2;                                                                 // середина скоса
  const dl = new THREE.Mesh(new THREE.CircleGeometry(0.05, 32), tm(dialTex(), 0.35)); dl.position.set(mx, my + ny * 0.0035, mz + nzz * 0.0035); dl.rotation.x = -Math.atan2(ny, nzz); g.add(dl);   // диск целиком на скосе
  // выступы под чашки трубки на верхней площадке
  const hx = 0.095; const hz = z1; for (const s of [-1, 1]) cy(g, dk, 0.026, 0.03, 0.012, s * hx, hh, hz, 14);
  // трубка: дуга сверху, концы уходят вниз в чашки (динамик и микрофон), решётки смотрят вниз
  const hm = M(body, 0.3, 0.1); const grp = new THREE.Group();
  const c = new THREE.CatmullRomCurve3([[-hx, 0.0, 0], [-hx, 0.022, 0], [-hx * 0.75, 0.047, 0], [0, 0.056, 0], [hx * 0.75, 0.047, 0], [hx, 0.022, 0], [hx, 0.0, 0]].map((q) => new THREE.Vector3(...q)));
  grp.add(new THREE.Mesh(new THREE.TubeGeometry(c, 24, 0.0125, 8), hm));
  for (const s of [-1, 1]) {
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.026, 0.038, 18), hm); cup.position.set(s * hx, 0.008, 0); grp.add(cup);                  // чашка, ось вертикальна
    const gr = new THREE.Mesh(new THREE.CircleGeometry(0.02, 16), M(0x2a2a2e, 0.6)); gr.rotation.x = Math.PI / 2; gr.position.set(s * hx, -0.0115, 0); grp.add(gr);    // решётка снизу
  }
  grp.position.set(0, hh + 0.012 + 0.0125, hz); g.add(grp);
  // витой шнур: от нижней части чашки идёт к боковой грани корпуса, подключён к телефону
  const cx0 = -hx - 0.03; const cord = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(cx0, hh + 0.02, hz), new THREE.Vector3(cx0 - 0.03, hh + 0.01, hz), new THREE.Vector3(-0.15, hh * 0.55, hz), new THREE.Vector3(-0.142, hh * 0.3, hz + 0.01)]), 14, 0.0045, 5), M(0x2a2a2e, 0.7)); g.add(cord);
  cy(g, M(0x2a2a2e, 0.6), 0.008, 0.008, 0.012, -0.141, hh * 0.27, hz + 0.01, 8).rotation.z = Math.PI / 2;                                    // вилка шнура в боковой стенке корпуса
  for (const s of [-1, 1]) cy(g, M(0x2a2a2e, 0.7), 0.012, 0.012, 0.008, s * 0.1, 0, -0.04, 10);                                              // резиновые ножки
  void r;
}
function boombox(g, r) {
  const bm = M(0x2a2c32, 0.5, 0.2); const sil = M(0x9a9ea6, 0.35, 0.5); const gl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.18, 0.12), bm); gl.position.set(0, 0.09, 0); g.add(gl);
  for (const s of [-1, 1]) { const sp = new THREE.Mesh(new THREE.CircleGeometry(0.06, 24), tm(speakerTex(), 0.6)); sp.position.set(s * 0.15, 0.09, 0.061); g.add(sp); }
  bx(g, tm(tapeTex(0), 0.5), 0.12, 0.06, 0.006, 0, 0.11, 0.061); bx(g, sil, 0.3, 0.012, 0.012, 0, 0.19, 0); for (let i = 0; i < 5; i++) bx(g, M(i === 4 ? 0xd23a2e : 0xd8d4c8, 0.5), 0.03, 0.02, 0.01, -0.06 + i * 0.035, 0.035, 0.062);
  const h = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.008, 6, 16, Math.PI), sil); h.position.set(0, 0.18, 0); g.add(h); const an = cy(g, sil, 0.002, 0.002, 0.3, 0.2, 0.18, -0.04, 5); an.rotation.z = -0.5; void r;
}
function tapes(g, r) { for (let i = 0; i < 3; i++) { const o = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.016, 0.07), [M(0x1a1a1e), M(0x1a1a1e), tm(tapeTex(i), 0.5), M(0x1a1a1e), M(0x1a1a1e), M(0x1a1a1e)]); o.position.set((r() - 0.5) * 0.01, 0.008 + i * 0.017, 0); o.rotation.y = (r() - 0.5) * 0.5; g.add(o); } const lo = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.016, 0.07), [M(0x1a1a1e), M(0x1a1a1e), tm(tapeTex(1), 0.5), M(0x1a1a1e), M(0x1a1a1e), M(0x1a1a1e)]); lo.position.set(0.16, 0.008, 0.03); lo.rotation.y = 0.7; g.add(lo); }
function remote(g) { const o = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.016, 0.16), [M(0x26282e), M(0x26282e), tm(remoteTex(), 0.5), M(0x26282e), M(0x26282e), M(0x26282e)]); o.position.set(0, 0.008, 0); o.rotation.y = 0.4; g.add(o); }
function alarm(g, r) {
  const bd = M(0xc9a24a, 0.3, 0.7); const cy0 = 0.088;                                                         // центр циферблата над столом
  const disk = cy(g, bd, 0.068, 0.068, 0.045, 0, cy0 - 0.0225, 0, 28); disk.rotation.x = Math.PI / 2; disk.position.y = cy0;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.066, 0.006, 8, 28), M(0xe8d8a0, 0.25, 0.8)); ring.position.set(0, cy0, 0.022); g.add(ring);
  const fc = new THREE.Mesh(new THREE.CircleGeometry(0.06, 28), tm(clockTex(), 0.4)); fc.position.set(0, cy0, 0.0232); g.add(fc);
  for (const s of [-1, 1]) {
    const bell = new THREE.Mesh(new THREE.SphereGeometry(0.028, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), M(0xc9a24a, 0.25, 0.8, { side: THREE.DoubleSide })); bell.position.set(s * 0.045, cy0 + 0.058, 0); bell.rotation.z = -s * 0.5; g.add(bell);   // колокольчик чашей вверх-наружу
    const st = cy(g, M(0x6a5a2a, 0.4, 0.6), 0.004, 0.004, 0.03, s * 0.036, cy0 + 0.05, 0, 6); st.rotation.z = -s * 0.5;                                                                                    // стойка от корпуса
  }
  cy(g, M(0x6a5a2a, 0.4, 0.6), 0.003, 0.003, 0.086, 0, cy0 + 0.04, 0, 6).rotation.z = Math.PI / 2;               // дужка, на которой звонки
  sph(g, M(0xe8d8a0, 0.3, 0.8), 0.008, 0, cy0 + 0.084, 0);                                                         // молоточек
  for (const s of [-1, 1]) { const lg = cy(g, bd, 0.005, 0.005, 0.055, s * 0.045, 0.0, 0.0, 6); lg.rotation.z = s * 0.45; lg.position.y = 0.026; }          // ножки к столу
  cy(g, M(0x6a5a2a, 0.4, 0.6), 0.008, 0.008, 0.012, 0.0, cy0 + 0.005, -0.03, 8).rotation.x = Math.PI / 2;           // кнопка завода сзади
  void r;
}
function calculator(g) { const o = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.012, 0.11), [M(0x2a2c32), M(0x2a2c32), tm(calcTex(), 0.5), M(0x2a2c32), M(0x2a2c32), M(0x2a2c32)]); o.position.set(0, 0.006, 0); o.rotation.y = -0.3; g.add(o); }
function rubik(g) { const m = tm(rubikTex(), 0.4); const o = new THREE.Mesh(new THREE.BoxGeometry(0.057, 0.057, 0.057), [m, m, m, m, m, m]); o.position.y = 0.03; o.rotation.set(0.3, 0.6, 0.2); g.add(o); }
function photoFrame(g, r, set) { const fr = M(0x7a5a2a, 0.5); const pm = tm(photoTex(set || 0), 0.5); bx(g, fr, 0.16, 0.2, 0.014, 0, 0, 0.01).rotation.x = -0.1; const p = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.16), pm); p.position.set(0, 0.1, 0.019); p.rotation.x = -0.1; g.add(p); const st = bx(g, fr, 0.04, 0.16, 0.01, 0, 0, -0.06); st.rotation.x = 0.35; void r; }
function candyDish(g, r) { lathe(g, GLASS(), [[0, 0], [0.04, 0], [0.01, 0.05], [0.012, 0.07], [0.07, 0.11], [0.068, 0.115], [0.0, 0.07]], 0, 0, 0); for (let i = 0; i < 12; i++) { const c = [0xd23a2e, 0x2f6ac8, 0xf2c230, 0x2f9a4a][i % 4]; const o = cy(g, M(c, 0.4), 0.01, 0.01, 0.022, (r() - 0.5) * 0.09, 0.085 + r() * 0.02, (r() - 0.5) * 0.09, 6); o.rotation.set(r() * 3, r() * 3, 1.57); } }
function juiceTray(g, r) { bx(g, M(0xb8352f, 0.5), 0.34, 0.012, 0.22, 0, 0, 0); lathe(g, GLASS(), [[0, 0.012], [0.05, 0.012], [0.054, 0.1], [0.03, 0.17], [0.03, 0.2], [0.024, 0.2], [0.024, 0.17], [0.046, 0.1], [0.0, 0.016]], -0.08, 0, 0); cy(g, M(0xf08a1e, 0.3, 0, { transparent: true, opacity: 0.8 }), 0.044, 0.04, 0.09, -0.08, 0.014, 0, 14); for (const z of [-0.05, 0.06]) { lathe(g, GLASS(), [[0, 0.012], [0.026, 0.012], [0.03, 0.08], [0.0, 0.016]], 0.07, 0, z, 12); } void r; }

// ---------------------------------------------------------------- компьютер 90-х: скруглённый системник, кинескопный монитор плавной формы, клавиатура одним куском с рисунком клавиш
export function rbox(w, h, d, r, bev = 0.008) {                                                                         // коробка со скруглёнными рёбрами и углами (центр в нуле)
  const s = new THREE.Shape(); const x = w / 2 - bev, y = h / 2 - bev, rr = Math.min(r, x, y);
  s.moveTo(-x + rr, -y); s.lineTo(x - rr, -y); s.quadraticCurveTo(x, -y, x, -y + rr); s.lineTo(x, y - rr); s.quadraticCurveTo(x, y, x - rr, y); s.lineTo(-x + rr, y); s.quadraticCurveTo(-x, y, -x, y - rr); s.lineTo(-x, -y + rr); s.quadraticCurveTo(-x, -y, -x + rr, -y);
  const geo = new THREE.ExtrudeGeometry(s, { depth: d - 2 * bev, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 3, curveSegments: 8 }); geo.translate(0, 0, -(d - 2 * bev) / 2); return geo;
}
export function crtBack(wF, hF, wB, hB, len, n = 40, rings = 14) {                                                         // задняя часть кинескопа: суперэллипс сечения плавно сужается назад, ось +z вперёд, перед при z=0
  const pos = []; const idx = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings; const e = t; const kx = 1 - (1 - wB / wF) * e; const ky = 1 - (1 - hB / hF) * e; const z = -len * t; const q = 8;                  // ближе к концу сечение круглее
    for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2; const c = Math.cos(a), s = Math.sin(a); const px = Math.sign(c) * Math.pow(Math.abs(c), 2 / q); const py = Math.sign(s) * Math.pow(Math.abs(s), 2 / q); pos.push(px * wF / 2 * kx, py * hF / 2 * ky, z); }
  }
  for (let i = 0; i < rings; i++) for (let k = 0; k < n; k++) { const a = i * n + k, b = i * n + (k + 1) % n, c = (i + 1) * n + k, d = (i + 1) * n + (k + 1) % n; idx.push(a, c, b, b, c, d); }
  const cen = pos.length / 3; pos.push(0, 0, -len); for (let k = 0; k < n; k++) idx.push(rings * n + k, cen, rings * n + (k + 1) % n);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals(); return geo;
}
export const keyboardTex = () => ctex('kbd90', 512, 192, (x, w, h) => {
  x.fillStyle = '#d9d4c8'; x.fillRect(0, 0, w, h); x.fillStyle = '#b9b3a4'; x.fillRect(8, 8, w - 16, h - 16);
  const rows = [[15, 0], [14, 0.5], [13, 0.75], [12, 1.1]]; const kh = 30, gap = 4; let y0 = 14;
  rows.forEach(([n, off], r) => { const kw = (w - 36 - off * 20) / n; for (let i = 0; i < n; i++) { const kx = 18 + off * 10 + i * kw; x.fillStyle = '#8a8478'; x.fillRect(kx, y0 + r * (kh + gap) + 2, kw - gap, kh); x.fillStyle = r === 0 && i > 11 ? '#c4b8a0' : '#ece8dc'; x.fillRect(kx, y0 + r * (kh + gap), kw - gap, kh - 3); } });
  const yb = y0 + 4 * (kh + gap); x.fillStyle = '#8a8478'; x.fillRect(110, yb + 2, 280, kh); x.fillStyle = '#ece8dc'; x.fillRect(110, yb, 280, kh - 3);
  for (const [a, b] of [[18, 90], [410, 492]]) { x.fillStyle = '#8a8478'; x.fillRect(a, yb + 2, b - a, kh); x.fillStyle = '#d6cfbd'; x.fillRect(a, yb, b - a, kh - 3); }
}, 0);
function computerPC(g) {
  const beige = M(0xe6e1d3, 0.5, 0); const dark = M(0x23221f, 0.5, 0); const mesh = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; };
  mesh(rbox(0.46, 0.1, 0.38, 0.012, 0.006), beige, 0, 0.05, -0.03);                                                    // системный блок: лежачий, скруглённый
  for (const dy of [0.062, 0.042]) mesh(new THREE.BoxGeometry(0.17, 0.007, 0.004), dark, -0.08, dy, 0.162);   // два дисковода: тонкие щели
  mesh(new THREE.BoxGeometry(0.03, 0.012, 0.004), M(0x3a3834, 0.5), 0.12, 0.06, 0.162); mesh(new THREE.CircleGeometry(0.004, 10), M(0x3ad04a, 0.3, 0, { emissive: 0x2a9a30 }), 0.17, 0.034, 0.1625);
  mesh(new THREE.BoxGeometry(0.15, 0.008, 0.14), M(0xcfc9ba, 0.6), 0, 0.104, -0.03).scale.set(1, 0.5, 1);           // площадка под монитор
  const sw = mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.02, 28), beige, 0, 0.115, -0.03);                      // поворотная подставка монитора
  const my = 0.285; const mz = 0.02;                                                                           // центр экранной части
  mesh(rbox(0.4, 0.34, 0.07, 0.014, 0.006), beige, 0, my, mz);                                                  // передняя рамка с большим скруглением
  { const gw = 0.31, gh = 0.25; const sg = new THREE.PlaneGeometry(gw, gh, 18, 14); const pp = sg.attributes.position; for (let i = 0; i < pp.count; i++) { const u = pp.getX(i) / (gw / 2), v = pp.getY(i) / (gh / 2); pp.setZ(i, 0.014 * (1 - u * u) * (1 - v * v) + 0.0005); } sg.computeVertexNormals(); const scr = new THREE.Mesh(sg, M(0x1d3a2e, 0.12, 0.15)); scr.position.set(0, my, mz + 0.0405); g.add(scr); }   // экран: плоское по краям, выпуклое к центру стекло
  mesh(rbox(0.356, 0.296, 0.012, 0.012, 0.003), dark, 0, my, mz + 0.0345);                                         // чёрная окантовка вокруг стекла
  mesh(crtBack(0.37, 0.31, 0.2, 0.17, 0.24), beige, 0, my, mz - 0.03);                                // кинескоп: плавно сужающийся назад корпус
  mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.006, 12), dark, 0.15, my - 0.138, mz + 0.034).rotation.x = Math.PI / 2;
  mesh(new THREE.CircleGeometry(0.004, 10), M(0x3ad04a, 0.3, 0, { emissive: 0x2a9a30 }), 0.12, my - 0.14, mz + 0.0345);
  const kb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.018, 0.15), [beige, beige, tm(keyboardTex(), 0.55), beige, beige, beige]); kb.position.set(-0.02, 0.009, 0.26); kb.rotation.x = -0.05; g.add(kb);   // клавиатура одним куском, рисунок клавиш — текстурой
}

// ---------------------------------------------------------------- мягкие игрушки для детской: сидят лицом к +z, собраны из эллипсоидов (ворсистая ткань, глаза-бусинки)
let PK = 1;                                                                                                       // общий масштаб игрушки
const PB = (g, col, c, r, rot, seg = 16) => { const o = new THREE.Mesh(new THREE.SphereGeometry(1, Math.max(r[0], r[1], r[2]) > 0.08 ? Math.min(seg, 12) : Math.min(seg, 8), Math.max(r[0], r[1], r[2]) > 0.08 ? 9 : 6), M(col, 0.95)); o.scale.set(r[0] * PK, r[1] * PK, r[2] * PK); o.position.set(c[0] * PK, c[1] * PK, c[2] * PK); if (rot) o.rotation.set(...rot); g.add(o); return o; };
const peyes = (g, y, x, z, r = 0.014) => { for (const s of [-1, 1]) { PB(g, 0x16110d, [s * x, y, z], [r, r * 1.1, r * 0.6], null, 10); PB(g, 0xf2f2f2, [s * x + r * 0.3, y + r * 0.4, z + r * 0.35], [r * 0.32, r * 0.32, r * 0.2], null, 6); } };
const pnose = (g, col, y, z, r = 0.016) => PB(g, col, [0, y, z], [r, r * 0.7, r * 0.7], null, 10);
const parms = (g, col, y = 0.2, x = 0.13, z = 0.06) => { for (const s of [-1, 1]) PB(g, col, [s * x, y, z], [0.045, 0.095, 0.045], [-0.6, 0, s * 0.3]); };
const pfeet = (g, col, pad, x = 0.1, z = 0.1) => { for (const s of [-1, 1]) { PB(g, col, [s * x, 0.05, z], [0.065, 0.055, 0.1]); PB(g, pad, [s * x, 0.045, z + 0.085], [0.045, 0.04, 0.025]); } };

const pchain = (g, col, pts, r0, r1, n = 14) => { const c = new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q))); for (let i = 0; i <= n; i++) { const u = i / n; const q = c.getPoint(u); const rr = r0 + (r1 - r0) * u; PB(g, col, [q.x, q.y, q.z], [rr, rr, rr], null, 10); } };   // гибкая толстая «колбаска» вдоль кривой: хвост, хобот
function plushBear(g, r, set) {
  PK = 0.62; const P = [[0xc99a5b, 0xe6cc9a, 0xb86a5a, 0xb52c2c], [0xeadbc0, 0xfff3dc, 0xe9a0a0, 0x4a78c8], [0xe8a0b4, 0xffd9e2, 0xf08aa0, 0xf2d040]][set % 3];
  PB(g, P[0], [0, 0.17, 0], [0.145, 0.175, 0.125]); PB(g, P[1], [0, 0.15, 0.085], [0.095, 0.115, 0.05]);
  PB(g, P[0], [0, 0.385, 0.01], [0.12, 0.112, 0.11]);
  for (const s of [-1, 1]) { PB(g, P[0], [s * 0.09, 0.475, -0.005], [0.05, 0.05, 0.035]); PB(g, P[2], [s * 0.09, 0.475, 0.015], [0.03, 0.03, 0.02]); }
  peyes(g, 0.405, 0.042, 0.118, 0.015); PB(g, P[1], [0, 0.355, 0.1], [0.052, 0.04, 0.04]); pnose(g, 0x16110d, 0.372, 0.133, 0.02);
  parms(g, P[0], 0.22, 0.14, 0.075); pfeet(g, P[0], P[1], 0.125, 0.135);
  const tr = new THREE.Mesh(new THREE.TorusGeometry(0.113 * PK, 0.03 * PK, 8, 20), M(P[3], 0.8)); tr.rotation.x = Math.PI / 2; tr.position.set(0, 0.29 * PK, 0.012 * PK); g.add(tr);                       // шарф
  PB(g, P[3], [0.05, 0.22, 0.13], [0.03, 0.08, 0.02], [0, 0, 0.15]);
}
function plushBunny(g, r, set) {
  PK = 0.75; const P = [[0xf2eee8, 0xf4b6c4], [0xc8c2bc, 0xf0a0b0], [0xe6c8f0, 0xf08aa8]][set % 3];
  PB(g, P[0], [0, 0.14, 0], [0.12, 0.14, 0.105]); PB(g, 0xffffff, [0, 0.13, 0.075], [0.08, 0.1, 0.04]);
  PB(g, P[0], [0, 0.3, 0.01], [0.1, 0.095, 0.09]);
  for (const s of [-1, 1]) { PB(g, P[0], [s * 0.045, 0.47, -0.005], [0.033, 0.135, 0.02], [0, 0, s * 0.12]); PB(g, P[1], [s * 0.045, 0.47, 0.007], [0.018, 0.105, 0.01], [0, 0, s * 0.12]); }
  peyes(g, 0.315, 0.04, 0.097, 0.013); PB(g, P[0], [0, 0.285, 0.085], [0.05, 0.035, 0.035]); pnose(g, P[1], 0.298, 0.115, 0.014);
  parms(g, P[0], 0.17, 0.115, 0.06); for (const s of [-1, 1]) { PB(g, P[0], [s * 0.075, 0.045, 0.1], [0.05, 0.04, 0.095]); PB(g, P[1], [s * 0.075, 0.04, 0.17], [0.03, 0.025, 0.02]); }
  PB(g, 0xffffff, [0, 0.07, -0.115], [0.04, 0.04, 0.04]);                                                       // хвостик-помпон
}
function plushCat(g, r, set) {
  PK = 0.7; const P = [[0xe8903a, 0xfff0d8, 0xc86a1e], [0x9a9ea8, 0xe8eaee, 0x6e727c], [0x2a2a30, 0xf2f2f2, 0x16161a]][set % 3];
  PB(g, P[0], [0, 0.15, 0], [0.12, 0.15, 0.105]); PB(g, P[1], [0, 0.14, 0.08], [0.08, 0.1, 0.04]);
  PB(g, P[0], [0, 0.33, 0.01], [0.125, 0.1, 0.095]);
  for (const s of [-1, 1]) { PB(g, P[0], [s * 0.085, 0.43, 0.0], [0.04, 0.05, 0.022], [0, 0, -s * 0.35]); PB(g, 0xf0a0b0, [s * 0.085, 0.428, 0.012], [0.022, 0.03, 0.01], [0, 0, -s * 0.35]); }
  for (const dx of [-0.045, 0, 0.045]) PB(g, P[2], [dx, 0.415, 0.07], [0.008, 0.03, 0.008], [0.4, 0, dx * 5]);        // полоски на лбу
  peyes(g, 0.335, 0.05, 0.103, 0.016); PB(g, P[1], [0, 0.305, 0.092], [0.055, 0.04, 0.035]); pnose(g, 0xf0a0b0, 0.322, 0.123, 0.013);
  parms(g, P[0], 0.19, 0.115, 0.06); pfeet(g, P[0], P[1], 0.075, 0.09);
  pchain(g, P[0], [[0.07, 0.06, -0.07], [0.15, 0.06, -0.12], [0.22, 0.1, -0.1], [0.24, 0.19, -0.07], [0.21, 0.28, -0.05]], 0.045, 0.03);                // хвост-дуга одной полосой
}
function plushElephant(g, r, set) {
  PK = 0.7; const P = [[0x9ab4d0, 0xc8d8ea, 0xf0a0b0], [0xb8b0a8, 0xdcd6d0, 0xf0a0b0], [0xe8a0c0, 0xf8d4e4, 0xf06a9a]][set % 3];
  PB(g, P[0], [0, 0.16, 0], [0.15, 0.16, 0.125]); PB(g, P[1], [0, 0.14, 0.09], [0.1, 0.11, 0.04]);
  PB(g, P[0], [0, 0.38, 0.015], [0.125, 0.115, 0.105]);
  for (const s of [-1, 1]) { PB(g, P[0], [s * 0.15, 0.4, -0.01], [0.09, 0.1, 0.018], [0, s * 0.45, 0]); PB(g, P[2], [s * 0.15, 0.4, 0.0], [0.065, 0.075, 0.012], [0, s * 0.45, 0]); }
  peyes(g, 0.41, 0.052, 0.112, 0.014);
  pchain(g, P[0], [[0, 0.35, 0.07], [0, 0.31, 0.135], [0, 0.25, 0.165], [0, 0.2, 0.17]], 0.036, 0.024, 10);                                       // хобот: плавная дуга
  parms(g, P[0], 0.2, 0.15, 0.06); for (const s of [-1, 1]) PB(g, P[0], [s * 0.1, 0.06, 0.095], [0.07, 0.06, 0.1]);
}
function plushPenguin(g, r, set) {
  PK = 0.7; const P = [[0x1f2430, 0xf4f4f4, 0xf08a1e], [0x3a5a8a, 0xf4f4f4, 0xf2c030], [0x6a4a8a, 0xf4f4f4, 0xf08a5a]][set % 3];
  PB(g, P[0], [0, 0.2, 0], [0.14, 0.2, 0.125]); PB(g, P[1], [0, 0.18, 0.06], [0.1, 0.16, 0.07]);
  PB(g, P[0], [0, 0.42, 0.01], [0.105, 0.09, 0.09]); PB(g, P[1], [0, 0.405, 0.05], [0.07, 0.06, 0.05]);
  peyes(g, 0.435, 0.036, 0.106, 0.013); PB(g, P[2], [0, 0.4, 0.105], [0.03, 0.013, 0.03], [0.2, 0, 0]);
  for (const s of [-1, 1]) { PB(g, P[0], [s * 0.15, 0.21, 0.0], [0.035, 0.1, 0.06], [0, 0, s * 0.35]); PB(g, P[2], [s * 0.07, 0.025, 0.1], [0.055, 0.02, 0.075]); }
  PB(g, 0xc8302a, [0, 0.33, 0.04], [0.095, 0.02, 0.08]);
}
function plushDuck(g, r, set) {
  PK = 0.7; const P = [[0xf6d438, 0xf08a1e], [0xf4f0e0, 0xf0a030], [0x8ad0f0, 0xf2c030]][set % 3];
  PB(g, P[0], [0, 0.12, -0.01], [0.13, 0.115, 0.15]); PB(g, P[0], [0, 0.29, 0.07], [0.095, 0.09, 0.085]);
  peyes(g, 0.31, 0.045, 0.148, 0.013); PB(g, P[1], [0, 0.275, 0.16], [0.045, 0.014, 0.045]);
  for (const s of [-1, 1]) { PB(g, P[0], [s * 0.125, 0.14, -0.02], [0.03, 0.07, 0.1], [0, 0, s * 0.2]); PB(g, P[1], [s * 0.05, 0.02, 0.09], [0.05, 0.018, 0.06]); }
  PB(g, P[0], [0, 0.17, -0.15], [0.04, 0.05, 0.05], [0.7, 0, 0]);
  PB(g, P[0], [0, 0.375, 0.05], [0.02, 0.025, 0.02]);
}
function plushFrog(g, r, set) {
  PK = 0.7; const P = [[0x6ab04a, 0xe8f0c0], [0x4a9a8a, 0xdcf0e8], [0xb4d84a, 0xf6f8d0]][set % 3];
  PB(g, P[0], [0, 0.11, 0], [0.15, 0.11, 0.13]); PB(g, P[1], [0, 0.09, 0.08], [0.1, 0.075, 0.05]);
  PB(g, P[0], [0, 0.26, 0.03], [0.14, 0.085, 0.1]);
  for (const s of [-1, 1]) { PB(g, P[0], [s * 0.07, 0.34, 0.03], [0.045, 0.045, 0.045]); PB(g, 0xffffff, [s * 0.07, 0.345, 0.062], [0.032, 0.032, 0.02], null, 10); PB(g, 0x16110d, [s * 0.07, 0.345, 0.078], [0.016, 0.018, 0.01], null, 8); }
  PB(g, 0xd23a3a, [0, 0.235, 0.115], [0.07, 0.008, 0.012]);                                                     // улыбка
  parms(g, P[0], 0.13, 0.15, 0.07); for (const s of [-1, 1]) PB(g, P[0], [s * 0.12, 0.04, 0.1], [0.07, 0.04, 0.09], [0, s * 0.3, 0]);
}

const TD = {};
const add = (id, name, b, sets) => { TD[id] = { name, group: 'Декор на столы', build: b, sets: sets || ['Стандарт'] }; };
add('td_fruit_bowl', 'Ваза с фруктами (хрусталь)', fruitBowl, ['Яблоки и сливы', 'Апельсины и груши', 'Бананы и виноград', 'Ассорти']);
add('td_fruit_plate', 'Тарелка с фруктами', fruitPlate, ['Яблоки и сливы', 'Апельсины и груши', 'Бананы и виноград', 'Ассорти']);
add('td_basket_bread', 'Плетёная корзинка с хлебом', basketBread);
add('td_basket_fruit', 'Корзина с фруктами и ручкой', basketFruit, ['Яблоки и сливы', 'Апельсины и груши', 'Бананы и виноград', 'Ассорти']);
add('td_flowers', 'Ромашки в стеклянной вазочке', flowersVase, ['Белые', 'Розовые', 'Жёлтые']);
add('td_vase_a', 'Ваза расписная высокая', (g, r) => vase(g, r, 0), ['Бело-синяя', 'Синяя', 'Красная']);
add('td_vase_b', 'Ваза круглая расписная', (g, r) => vase(g, r, 1));
add('td_vase_c', 'Ваза-бутон узкая', (g, r) => vase(g, r, 2));
add('td_candles', 'Подсвечники латунные, пара', candlesticks);
add('td_bottle_wine', 'Бутылка вина с этикеткой', (g, r) => bottle(g, r, 0));
add('td_bottle_champ', 'Бутылка шампанского', (g, r) => bottle(g, r, 1));
add('td_plates', 'Стопка расписных тарелок', platesStack);
add('td_plate', 'Тарелка расписная (декоративная)', plateSingle);
add('td_coffee', 'Кофейный набор на подносе', coffeeSet);
add('td_tea', 'Чайник с чашками', teaSet);
add('td_magazines', 'Журналы стопкой (3 штуки, обложки из пака)', magazines, MAG_LIST.map((p) => 'Сверху: ' + p.n));
add('td_newspaper', 'Газеты стопкой (разворот из пака)', newspaper, NEWS_LIST.map((p) => 'Сверху: ' + p.n));
add('td_ashtray', 'Пепельница стеклянная', ashtray);
add('td_remote', 'Пульт от телевизора', remote);
add('td_alarm', 'Будильник с двумя звонками (ретро)', alarm);
add('td_calc', 'Калькулятор', calculator);
add('td_rubik', 'Кубик Рубика', rubik);
add('td_photo', 'Фоторамка на подставке', photoFrame, ['Лето', 'Закат', 'Парк']);
add('td_candy', 'Конфетница хрустальная', candyDish);
add('td_juice', 'Поднос с графином и стаканами', juiceTray);
add('td_phone', 'Телефон дисковый настольный', phone, ['Красный', 'Белый', 'Чёрный']);
add('td_pc', 'Компьютер 90-х с монитором и клавиатурой', computerPC);
add('td_plush_bear', 'Игрушка: плюшевый мишка', plushBear, ['Коричневый', 'Кремовый', 'Розовый']);
add('td_plush_bunny', 'Игрушка: зайчик', plushBunny, ['Белый', 'Серый', 'Сиреневый']);
add('td_plush_cat', 'Игрушка: котик', plushCat, ['Рыжий', 'Серый', 'Чёрный']);
add('td_plush_elephant', 'Игрушка: слонёнок', plushElephant, ['Голубой', 'Серый', 'Розовый']);
add('td_plush_penguin', 'Игрушка: пингвинёнок', plushPenguin, ['Чёрный', 'Синий', 'Фиолетовый']);
add('td_plush_duck', 'Игрушка: утёнок', plushDuck, ['Жёлтый', 'Белый', 'Голубой']);
add('td_plush_frog', 'Игрушка: лягушонок', plushFrog, ['Зелёный', 'Бирюзовый', 'Салатовый']);
export const TDECOR = TD;
export const TDECOR_GROUP = 'Декор на столы';
export function buildTableDecor(kind, set, it) { const g = new THREE.Group(); deadNow = it && it.dead ? it.id || 3 : 0; TD[kind].build(g, rngf(((it && it.id) || 3) * 211 + kind.length * 13), set || 0); deadNow = 0; return mergeByMaterial(g); }

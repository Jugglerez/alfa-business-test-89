/* ═══ 3D-медали бизнес-бустов (концепция «Центр») ═══════════════════
   Шестигранник с фаской и выпуклым бортиком, на лице — тиснёный значок
   из UI-кита (контур Glyph 26, выдавленный ExtrudeGeometry). Металл в цвет
   ветки, отражения от студийного окружения. Кадр рендерится один раз на
   (буст, состояние) и кэшируется как PNG — на странице обычные <img>.
   Пока модуль не загрузился, видна плоская SVG-заглушка той же формы. */
import * as THREE from 'three';
import { SVGLoader } from './vendor/SVGLoader.js';
import { RoomEnvironment } from './vendor/RoomEnvironment.js';

const PX = 320;
let renderer, scene, camera, ortho, group, cache = new Map();

let HEX0 = 90;
function roundedHex(r, cr) {
  const s = new THREE.Shape(), P = [];
  for (let k = 0; k < 6; k++) { const a = Math.PI / 180 * (60 * k + HEX0); P.push(new THREE.Vector2(r * Math.cos(a), r * Math.sin(a))); }
  for (let k = 0; k < 6; k++) {
    const p = P[k], prev = P[(k + 5) % 6], next = P[(k + 1) % 6];
    const a = p.clone().add(prev.clone().sub(p).setLength(cr)), b = p.clone().add(next.clone().sub(p).setLength(cr));
    if (k === 0) s.moveTo(a.x, a.y); else s.lineTo(a.x, a.y);
    s.quadraticCurveTo(p.x, p.y, b.x, b.y);
  }
  s.closePath();
  return s;
}
function holeOf(shape) { const h = new THREE.Path(); h.curves = shape.curves; return h; }

function iconGeo(d, size, depth) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${d.map(p => `<path fill-rule="evenodd" d="${p}"/>`).join('')}</svg>`;
  const data = new SVGLoader().parse(svg);
  const shapes = data.paths.flatMap(p => SVGLoader.createShapes(p));
  const geo = new THREE.ExtrudeGeometry(shapes, { depth, curveSegments: 24, bevelEnabled: true, bevelThickness: .03, bevelSize: .22, bevelSegments: 6 });
  geo.computeBoundingBox();
  const b = geo.boundingBox, w = b.max.x - b.min.x, h = b.max.y - b.min.y, k = size / Math.max(w, h);
  geo.translate(-(b.min.x + w / 2), -(b.min.y + h / 2), 0);
  geo.scale(k, k, 1);
  geo.rotateX(Math.PI);
  geo.computeVertexNormals();
  return geo;
}

/* Текстура металла: концентрическая шлифовка + мелкий шум — как у чеканки */
let brushed = null;
function brushTex() {
  if (brushed) return brushed;
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, 512, 512);
  for (let r = 2; r < 370; r += .7) { const v = 110 + Math.random() * 40; g.strokeStyle = `rgba(${v},${v},${v},.55)`; g.lineWidth = .6 + Math.random() * .6; g.beginPath(); g.arc(256, 256, r, 0, Math.PI * 2); g.stroke(); }
  const id = g.getImageData(0, 0, 512, 512); for (let i = 0; i < id.data.length; i += 4) { const n = (Math.random() - .5) * 26; id.data[i] += n; id.data[i + 1] += n; id.data[i + 2] += n; } g.putImageData(id, 0, 0);
  brushed = new THREE.CanvasTexture(c); brushed.wrapS = brushed.wrapT = THREE.ClampToEdgeWrapping; brushed.repeat.set(.5, .5); brushed.offset.set(.5, .5);
  return brushed;
}
function init() {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setSize(PX, PX);
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.08;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture;
  scene.environmentIntensity = .5;
  camera = new THREE.PerspectiveCamera(26, 1, .1, 50); camera.position.set(0, 0, 5.2);
  ortho = new THREE.OrthographicCamera(-1.16, 1.16, 1.16, -1.16, .1, 50); ortho.position.set(0, 0, 5);
  const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(-2.2, 3.2, 3); scene.add(key);
  const fill = new THREE.DirectionalLight(0xffffff, .5); fill.position.set(3, .5, 2); scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffffff, .8); rim.position.set(2.5, -1, -2); scene.add(rim);
  scene.add(new THREE.AmbientLight(0xffffff, .12));
}

const W = new THREE.Color(0xffffff);
const SILVER = new THREE.Color(0xE9ECF1);
const tint = (c, k) => SILVER.clone().lerp(new THREE.Color(c), k).getHex();
/* Собранный знак — серебро с оттенком ветки и глубокая эмблема цвета ветки;
   несобранный — пустое серое серебро с бледной эмблемой */
/* Цельнометаллические медали: весь знак — один цвет ветки (металлик).
   Варианты (window.MEDAL_V) — разные формы рельефа, выбор в песочнице. */
const LOOK = {
  own:   c => ({ c1: c.c1, c2: c.c2 }),
  hero:  c => ({ c1: c.c1, c2: c.c2, rot: [-.1, -.22, .08], persp: true }),
  avail: c => ({ c1: c.c1, c2: c.c2 }),
  lock:  () => ({ c1: '#C9CDD4', c2: '#A4AAB4' }),
};
const MEDAL_VARIANTS = ['Монолит', 'Гравировка', 'Ступени', 'Гранёный', 'Эмаль', 'Альфа 3D', 'Банк', 'Пьедестал'];
window.MEDAL_V = window.MEDAL_V ?? 7;

function circ(r) { const s = new THREE.Shape(); s.absarc(0, 0, r, 0, Math.PI * 2, false); return s; }
function build(iconD, look, round = false) {
  look = { ...look };
  const SH = (r, cr) => round ? circ(r) : roundedHex(r, cr);
  if (group) { scene.remove(group); group.traverse(m => { m.geometry?.dispose(); m.material?.dispose?.(); }); }
  group = new THREE.Group();
  const tex = brushTex(), V = window.MEDAL_V;
  const C1 = new THREE.Color(look.c1), C2 = new THREE.Color(look.c2);
  // Как 3D-иллюстрации Альфы: насыщенный цвет, лаковый глянец, металл — только в бликах
  const metal = (col, rough = .3, bump = .35, extra = {}) => new THREE.MeshPhysicalMaterial({ color: col, metalness: .42, roughness: Math.min(rough, .26), envMapIntensity: 1.25,
    bumpMap: tex, bumpScale: bump * .35, clearcoat: 1, clearcoatRoughness: .06, sheen: .12, sheenColor: new THREE.Color(0xffffff), sheenRoughness: .4,
    emissive: new THREE.Color(col).multiplyScalar(.06), ...extra });
  const ext = (shape, depth, bev = .03, seg = 8) => new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: seg, curveSegments: round ? 64 : 16 });
  const ring = (ro, ri, cro = .1, cri = .09) => { const s = SH(ro, cro); s.holes.push(holeOf(SH(ri, cri))); return s; };
  const light = C1.clone().lerp(W, .88), deep = C2.clone().multiplyScalar(.82);
  const emb = (col, z, depth = .05, size = .9) => { const g = new THREE.Group();
    const sh = new THREE.Mesh(iconGeo(iconD, size, 1.6), new THREE.MeshBasicMaterial({ color: C2.clone().multiplyScalar(.55), transparent: true, opacity: .55 }));
    sh.scale.z = .01; sh.position.set(.025, -.035, z - .005);
    const m = new THREE.Mesh(iconGeo(iconD, size, 1.6), metal(col, .2, .1)); m.scale.z = depth; m.position.z = z;
    g.add(sh, m); return g; };
  if (V === 0) {          // Монолит: один металл, широкая фаска, эмблема рельефом чуть светлее
    const body = new THREE.Mesh(ext(SH(.9, .08), .18, .1, 10), metal(C1, .32)); body.position.z = -.09;
    group.add(body, emb(light, .2, .06));
  } else if (V === 1) {   // Гравировка: гладкий корпус, эмблема утоплена и темнее
    const body = new THREE.Mesh(ext(SH(.92, .08), .2, .08, 10), metal(C1, .26, .2)); body.position.z = -.1;
    const e = emb(deep, .185, .012); group.add(body, e);
    group.add(new THREE.Mesh(ext(ring(.92, .84), .02, .015), metal(light, .2, .2))).children.at(-1).position.z = .17;
  } else if (V === 2) {   // Ступени: оправа темнее → приподнятое плато → эмблема светлая
    const rim = new THREE.Mesh(ext(ring(1, .78, .1, .07), .2, .05), metal(C2, .3)); rim.position.z = -.1;
    const base = new THREE.Mesh(ext(SH(.8, .07), .1, .02), metal(C2, .4)); base.position.z = -.1;
    const plateau = new THREE.Mesh(ext(SH(.7, .06), .1, .04), metal(C1, .28)); plateau.position.z = .02;
    group.add(rim, base, plateau, emb(light, .2, .05, .78));
  } else if (V === 3) {   // Гранёный: крупная плоская фаска (кристалл), эмблема светлая
    const body = new THREE.Mesh(new THREE.ExtrudeGeometry(SH(.72, .02), { depth: .12, bevelEnabled: true, bevelThickness: .18, bevelSize: .22, bevelSegments: 1, curveSegments: round ? 48 : 4 }), metal(C1, .22, .1, { flatShading: true })); body.position.z = -.06;
    group.add(body, emb(light, .26, .05, .8));
  } else if (V === 7) {   // Ступенчатый пьедестал: три сплющенных цилиндра пирамидкой, верхняя ступень — цвет ветки
    const pearl = c => new THREE.MeshPhysicalMaterial({ color: c, metalness: .1, roughness: .28, clearcoat: 1, clearcoatRoughness: .06, envMapIntensity: 1.1 });
    const steps = [[1, .17, 0xF4F5F8], [.8, .17, 0xFAFAFC], [.6, .17, C1.getHex()]];
    let y = 0;
    steps.forEach(([r, h, col], i) => {
      const g = new THREE.CylinderGeometry(r, r, h, 96, 1); const m = new THREE.Mesh(g, pearl(col)); m.position.y = y + h / 2; group.add(m);
      const lip = new THREE.Mesh(new THREE.TorusGeometry(r - .02, .022, 12, 96), pearl(i === 2 ? C1.clone().lerp(W, .35).getHex() : 0xffffff));
      lip.rotation.x = Math.PI / 2; lip.position.y = y + h; group.add(lip);
      y += h;
    });
    group.position.y = -.62;
    look = { ...look, rot: [.52, 0, 0] };
  } else if (V === 6) {   // Банк: плотная перламутровая плашка с чёткой фаской и цветным кантом; иконка — 3D-иллюстрация банка поверх
    const pearl = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0xFAFAFC).lerp(C1, .06), metalness: .15, roughness: .22, clearcoat: 1, clearcoatRoughness: .05, envMapIntensity: 1.1 });
    const band = new THREE.MeshPhysicalMaterial({ color: C1, metalness: .25, roughness: .2, clearcoat: 1, clearcoatRoughness: .05 });
    const chamfer = (shape, depth, b) => new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 3, curveSegments: round ? 64 : 8 });
    const rimS = SH(1, .07); rimS.holes.push(holeOf(SH(.86, .06)));
    const rimM = new THREE.Mesh(chamfer(rimS, .16, .05), band); rimM.position.z = -.08;
    const plate = new THREE.Mesh(chamfer(SH(.86, .06), .12, .06), pearl); plate.position.z = -.08;
    group.add(rimM, plate);
  } else if (V === 5) {   // Альфа 3D: глянцевый «пластик» как иконки банка — подушка с мягкой фаской, белая объёмная эмблема
    const gloss = (col, r = .16) => new THREE.MeshPhysicalMaterial({ color: col, metalness: .08, roughness: r, clearcoat: 1, clearcoatRoughness: .04, envMapIntensity: 1, specularIntensity: 1 });
    const body = new THREE.Mesh(new THREE.ExtrudeGeometry(SH(.78, .16), { depth: .16, bevelEnabled: true, bevelThickness: .2, bevelSize: .18, bevelSegments: 14, curveSegments: round ? 64 : 24 }), gloss(C1)); body.position.z = -.08;
    const icG = iconGeo(iconD, .9, 1.6), sh = new THREE.Mesh(icG, new THREE.MeshBasicMaterial({ color: C2.clone().multiplyScalar(.6), transparent: true, opacity: .35 }));
    sh.scale.z = .01; sh.position.set(.03, -.05, .27);
    const ic = new THREE.Mesh(icG.clone(), gloss(0xffffff, .2)); ic.scale.z = .09; ic.position.z = .28;
    group.add(body, sh, ic);
  } else {                // Эмаль: металлическая оправа цвета ветки, глянцевая светлая эмаль, эмблема металлом
    const rim = new THREE.Mesh(ext(ring(1, .86), .22, .06), metal(C1, .26)); rim.position.z = -.1;
    const back = new THREE.Mesh(ext(SH(.9, .08), .1, .01), metal(C2, .4)); back.position.z = -.1;
    const en = new THREE.Mesh(ext(SH(.86, .08), .02, .01), new THREE.MeshPhysicalMaterial({ color: C1.clone().lerp(W, .55), metalness: .1, roughness: .2, clearcoat: 1, clearcoatRoughness: .06 })); en.position.z = .02;
    group.add(rim, back, en, emb(C2, .06, .05));
  }
  group.rotation.set(...(look.rot || [0, 0, 0])); group.userData.persp = !!look.persp;
  scene.add(group);
}

function png(key, iconName, look, round = false) {
  if (cache.has(key)) return cache.get(key);
  if (!renderer) init();
  const i = window.ALFA_ICONS?.[iconName] || (typeof ALFA_ICONS !== 'undefined' ? ALFA_ICONS[iconName] : null);
  if (!i) return null;
  build(i.d, look, round);
  renderer.render(scene, group.userData.persp ? camera : ortho);
  const url = renderer.domElement.toDataURL('image/png');
  cache.set(key, url);
  return url;
}

/* Подмена плоских заглушек: .medal[data-mk="id|state"] → <img> с 3D-кадром */
function fill(root = document) {
  root.querySelectorAll?.('.medal[data-mk]:not(.has3d)').forEach(el => {
    const [id, state, shape] = el.dataset.mk.split('|');
    if (id === 'plate') {   // универсальная плашка бустов: фиолетовый кант + произвольная 3D-иконка банка
      const keep = window.MEDAL_V; HEX0 = 90;
      const url = png('plate|own|v' + keep + 'r', 'CrownLine24Icon', LOOK.own({ c1: '#897EFF', c2: '#6E52D7' }), true);
      window.MEDAL_V = keep; if (!url) return;
      const img = new Image(); img.src = url; img.alt = ''; img.className = 'medal-img';
      const ico = new Image(); ico.src = el.dataset.ico; ico.alt = ''; ico.className = 'medal-ico';
      el.classList.toggle('ped', keep === 7); el.append(img, ico); el.classList.add('has3d'); return;
    }
    const prize = id === 'prize';
    const B = prize ? BOOST_PRIZE : BOOSTS[id]; if (!B) return;
    const c = prize ? { c1: '#897EFF', c2: '#6E52D7' } : BOOST_BRANCHES.find(b => b.ids.includes(id));
    const look = (LOOK[state] || LOOK.own)(c);
    HEX0 = 90;
    const round = shape === 'round' || window.MEDAL_V >= 6;   // бусты — круглые жетоны
    const url = png(el.dataset.mk + '|v' + window.MEDAL_V + (round ? 'r' : ''), B.ic, look, round); if (!url) return;
    const img = new Image(); img.src = url; img.alt = ''; img.className = 'medal-img';
    el.appendChild(img); el.classList.add('has3d');
    el.querySelector('.medal-ico')?.remove();
    el.classList.toggle('ped', window.MEDAL_V === 7);
    if (window.MEDAL_V >= 6) { const ico = new Image(); ico.src = `assets/boosts/${id}.png`; ico.alt = ''; ico.className = 'medal-ico'; el.appendChild(ico); }
  });
}
fill();
new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) { if (n.matches?.('.medal[data-mk]')) fill(n.parentNode); else fill(n); } })
  .observe(document.body, { childList: true, subtree: true });
/* Сейф-ячейка «А» — общий знак «здесь буст»: фиолетовый глянцевый корпус, серая дверца
   с петлями, круглый замок с красной выпуклой «А». Рендерится один раз, дальше — <img>. */
const PATH_ALFA = 'M16.228 18.413H7.772v-1.75h8.456v1.75zM10.564 6.87c.254-.72.55-1.283 1.502-1.283s1.23.566 1.471 1.283l2.493 7.411h-1.845l-.56-1.762h-3.338l-.604 1.762H7.948l2.617-7.411zm1.456.648h-.044l-1.186 3.513h2.35l-1.12-3.513z';
function rrect(w, h, r) { const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s; }
const safeCache = {};
/* Сейф с параметрами: rx/ry — ракурс (наклон к зрителю и поворот), grey — чёрно-белая версия */
function safe(o = {}) {
  const { rx = -.22, ry = .42, grey = false, dark = false, ortho: orth = false } = o, key = `${rx}|${ry}|${grey}|${dark}|${orth}`;
  if (safeCache[key]) return safeCache[key];
  if (!renderer) init();
  if (group) { scene.remove(group); group.traverse(m => { m.geometry?.dispose(); m.material?.dispose?.(); }); }
  group = new THREE.Group();
  const gloss = (c, r = .2, m = .15) => new THREE.MeshPhysicalMaterial({ color: c, metalness: m, roughness: r, clearcoat: 1, clearcoatRoughness: .05, envMapIntensity: 1.1 });
  const ext = (sh, d, b) => new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 10, curveSegments: 20 });
  const C = dark ? { body: 0x18181B, door: 0x2A2A2F, dial: 0x4A4A52, a: 0xEF3124, hinge: 0x5A5A62 } : grey ? { body: 0xE3E6EB, door: 0xF2F3F6, dial: 0xFAFAFB, a: 0xBCC2CB, hinge: 0xD2D6DD } : { body: 0x897EFF, door: 0xD9DCE3, dial: 0xF1F2F5, a: 0xEF3124, hinge: 0xC9CED8 };
  const body = new THREE.Mesh(ext(rrect(1.5, 1.5, .34), .7, .12), gloss(C.body)); body.position.z = -.7;
  const door = new THREE.Mesh(ext(rrect(1.08, 1.08, .2), .06, .05), gloss(C.door, .3, .4)); door.position.z = .1;
  const dial = new THREE.Mesh(new THREE.CylinderGeometry(.34, .34, .08, 64), gloss(C.dial, .25, .3)); dial.rotation.x = Math.PI / 2; dial.position.z = .26;
  const a = new THREE.Mesh(iconGeo([PATH_ALFA], .5, 1.6), gloss(C.a, .22, .1)); a.scale.z = .08; a.position.z = .3;
  group.add(body, door, dial, a);
  for (const yy of [.3, -.3]) { const h = new THREE.Mesh(new THREE.CylinderGeometry(.06, .06, .2, 24), gloss(C.hinge, .3, .6)); h.position.set(-.58, yy, .2); group.add(h); }
  group.position.z = .3; group.rotation.set(rx, ry, 0); scene.add(group);
  renderer.render(scene, orth ? ortho : camera);
  return safeCache[key] = renderer.domElement.toDataURL('image/png');
}
function fillSafes(root = document) { root.querySelectorAll?.('.safe3d:not(.has3d)').forEach(el => { const u = safe(); if (!u) return; const i = new Image(); i.src = u; i.alt = ''; el.appendChild(i); el.classList.add('has3d'); });
  document.querySelectorAll('image.iso-safe:not([data-ok])').forEach(im => { const u = safe({ rx: .41, ry: +(im.dataset.ry || 0), grey: true, dark: document.body.classList.contains('c-pulse'), ortho: true }); if (u) { im.setAttribute('href', u); im.setAttribute('data-ok', '1'); } }); }
/* Макро-«А» для баннера: крупная перламутровая буква Альфы, крупный план с фактурой */
let bigAUrl = null;
function bigA() {
  if (bigAUrl) return bigAUrl;
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setPixelRatio(1); r.setSize(1600, 1000); r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.1; r.outputColorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Scene(); const pm = new THREE.PMREMGenerator(r);
  s.environment = pm.fromScene(new RoomEnvironment(), .04).texture; s.environmentIntensity = .7;
  const k = new THREE.DirectionalLight(0xffffff, 2.6); k.position.set(-3, 3, 3); s.add(k);
  const rim = new THREE.DirectionalLight(0xB3AAFF, 1.6); rim.position.set(3, -1, -1); s.add(rim);
  const tex = brushTex();
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xF4F2FF, metalness: .55, roughness: .24, clearcoat: 1, clearcoatRoughness: .08,
    bumpMap: tex, bumpScale: .25, iridescence: .35, iridescenceIOR: 1.4, sheen: .3, sheenColor: new THREE.Color(0xB3AAFF), envMapIntensity: 1.3 });
  const g = iconGeo([PATH_ALFA], 2.4, 1.6);
  const m = new THREE.Mesh(g, mat); m.scale.z = .35; m.rotation.set(-.18, -.42, .06);
  s.add(m);
  /* Красная лента: выходит из-за буквы, огибает её и уходит вперёд к зрителю */
  const path = new THREE.CatmullRomCurve3([
    new THREE.Vector3(3.2, .9, -1.6), new THREE.Vector3(1.4, .5, -.7), new THREE.Vector3(.2, .15, -.45),
    new THREE.Vector3(-.9, -.15, .1), new THREE.Vector3(-.3, -.55, .75), new THREE.Vector3(.9, -.75, 1.1),
    new THREE.Vector3(2.4, -1.25, 1.6), new THREE.Vector3(4, -1.9, 2.2)], false, 'catmullrom', .4);
  const N = 400, wdt = .62, pos = [], idx = [], up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i <= N; i++) {
    const t = i / N, p = path.getPointAt(t), tg = path.getTangentAt(t);
    const side = new THREE.Vector3().crossVectors(tg, new THREE.Vector3(0, 0, 1)).normalize();
    const tw = Math.sin(t * Math.PI * 1.4) * .9;   // лёгкий поворот ленты
    const n = side.clone().applyAxisAngle(tg, tw).multiplyScalar(wdt / 2);
    pos.push(p.x + n.x, p.y + n.y, p.z + n.z, p.x - n.x, p.y - n.y, p.z - n.z);
    if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); rg.setIndex(idx); rg.computeVertexNormals();
  const ribbon = new THREE.Mesh(rg, new THREE.MeshPhysicalMaterial({ color: 0xEF3124, metalness: .1, roughness: .3, clearcoat: 1, clearcoatRoughness: .1, sheen: .5, sheenColor: new THREE.Color(0xFF8A80), side: THREE.DoubleSide, envMapIntensity: 1.1 }));
  s.add(ribbon);
  const cam = new THREE.PerspectiveCamera(30, 1.6, .1, 50); cam.position.set(0, 0, 5.4);
  r.render(s, cam); bigAUrl = r.domElement.toDataURL('image/png'); r.dispose(); return bigAUrl;
}
function fillBigA() { document.querySelectorAll('.bt-macro:not(.has3d)').forEach(el => { const i = new Image(); i.src = bigA(); i.alt = ''; el.appendChild(i); el.classList.add('has3d'); }); }
fillSafes(); fillBigA();
new MutationObserver(() => { fillSafes(); fillBigA(); }).observe(document.body, { childList: true, subtree: true });
window.MedalGL = { fill, png, safe, variants: MEDAL_VARIANTS,
  setVariant(v) { window.MEDAL_V = v; document.querySelectorAll('.medal.has3d').forEach(el => { el.querySelector('.medal-img')?.remove(); el.querySelector('.medal-ico')?.remove(); el.classList.remove('has3d'); }); fill(); } };

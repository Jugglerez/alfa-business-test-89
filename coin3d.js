/* ═══ 3D-монета на Three.js для спидометра баллов ════════════════════
   Лицо — фиолетовая монета с объёмной (тиснёной) буквой «А» Альфа-Банка,
   оборот — красная монета с объёмным «₽». Формы знаков — векторные контуры
   из UI-кита Альфы (icons-logo: AlfaBankSign — «А» с чертой; glyph-26:
   RubLine24 — рубль), выдавленные ExtrudeGeometry с фаской, а не картинки.
   Поворот привязан к прогрессу до вывода: с каждым начислением монета
   чуть меняет ракурс, у порога — разворачивается рублём.
   Один WebGL-контекст на страницу: холст переносится, а не пересоздаётся. */
import * as THREE from 'three';
import { SVGLoader } from './vendor/SVGLoader.js';
import { RoomEnvironment } from './vendor/RoomEnvironment.js';

const SIZE = 112;
const VIOLET = 0x897EFF, RED = 0xEF3124;

/* Контуры из кита (viewBox 0 0 24 24) */
const PATH_A = 'M10.564 6.87c.254-.72.55-1.283 1.502-1.283s1.23.566 1.471 1.283l2.493 7.411h-1.845l-.56-1.762h-3.338l-.604 1.762H7.948l2.617-7.411zm1.456.648h-.044l-1.186 3.513h2.35l-1.12-3.513z';   // «А» без нижней черты — знак на монете стоит ровно по центру
const PATH_R = 'M14.5 3a5.5 5.5 0 110 11H10v2h6v2h-6v3H8v-3H5v-2h3v-2H5v-2h3V3h6.5zM10 12h4.5a3.5 3.5 0 100-7H10v7z';

const R = 1, THICK = .18;          // радиус и толщина монеты
const RELIEF = .06;                 // высота выпуклого тиснения

/* Векторный знак → объёмная геометрия, по центру лица, нужного размера */
function glyph(d, size) {
  const data = new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill-rule="evenodd" d="${d}"/></svg>`);
  const shapes = data.paths.flatMap(p => SVGLoader.createShapes(p));
  const geo = new THREE.ExtrudeGeometry(shapes, {
    depth: RELIEF, curveSegments: 32,
    // bevelSize — в единицах SVG 24×24 (до масштаба), поэтому 0.7: мягкая скруглённая «подушка», как у 3D-иконок Альфы
    bevelEnabled: true, bevelThickness: .035, bevelSize: .7, bevelSegments: 10,
  });
  geo.computeBoundingBox();
  const b = geo.boundingBox, w = b.max.x - b.min.x, h = b.max.y - b.min.y;
  const k = size / Math.max(w, h);
  geo.translate(-(b.min.x + w / 2), -(b.min.y + h / 2), 0);
  geo.scale(k, k, 1);
  // SVG: ось Y вниз. Переворачиваем поворотом, а не зеркалом — иначе
  // грани выворачиваются и лицевая плоскость знака пропадает
  geo.rotateX(Math.PI);
  geo.translate(0, 0, RELIEF + .02);   // выдавливание наружу, над полем монеты
  geo.computeVertexNormals();
  return geo;
}

/* Жирный «₽» как у знака на 3D-иллюстрациях Альфы: толстая ножка,
   округлая чаша, короткая перекладина у чаши и нижняя перекладина */
function rubGlyph(size) {
  const S = [], st = 3.4;                       // толщина штриха, в единицах 24×24
  const rect = (x, y, w, h) => { const s = new THREE.Shape(); s.moveTo(x, y); s.lineTo(x + w, y); s.lineTo(x + w, y + h); s.lineTo(x, y + h); s.closePath(); return s; };
  S.push(rect(6, 2.5, st, 19));                 // ножка
  // чаша: внешний «D» и внутренняя дыра
  const cx = 12.6, cy = 8.4, ro = 6, ri = ro - st;
  const bowl = new THREE.Shape();
  bowl.moveTo(6, cy - ro); bowl.lineTo(cx, cy - ro); bowl.absarc(cx, cy, ro, -Math.PI / 2, Math.PI / 2, false); bowl.lineTo(6, cy + ro); bowl.closePath();
  const hole = new THREE.Path();
  hole.moveTo(6 + st, cy - ri); hole.lineTo(cx, cy - ri); hole.absarc(cx, cy, ri, -Math.PI / 2, Math.PI / 2, false); hole.lineTo(6 + st, cy + ri); hole.closePath();
  bowl.holes.push(hole);
  S.push(bowl);
  S.push(rect(3, cy + ro - st, 3.2, st));       // перекладина у чаши (влево от ножки)
  S.push(rect(3, 16.2, 12, 2.8));               // нижняя перекладина
  return shapesGeo(S, size, false);
}
function shapesGeo(shapes, size, flipSvg) {
  const geo = new THREE.ExtrudeGeometry(shapes, {
    depth: RELIEF, curveSegments: 32,
    bevelEnabled: true, bevelThickness: .035, bevelSize: .7, bevelSegments: 10,
  });
  geo.computeBoundingBox();
  const b = geo.boundingBox, w = b.max.x - b.min.x, h = b.max.y - b.min.y;
  const k = size / Math.max(w, h);
  geo.translate(-(b.min.x + w / 2), -(b.min.y + h / 2), 0);
  geo.scale(k, k, 1);
  geo.rotateX(Math.PI);                          // ось Y вниз (как в SVG) → вверх, без выворота граней
  geo.translate(0, 0, RELIEF + .02);
  geo.computeVertexNormals();
  return geo;
}

function faceSide(color, d, size) {
  const g = new THREE.Group();
  const field = new THREE.Mesh(new THREE.CircleGeometry(R * .9, 96),
    new THREE.MeshStandardMaterial({ color, metalness: .45, roughness: .6, envMapIntensity: .7 }));
  // Бортик — плоское кольцо (шайба): цилиндр с отверстием, ровный торец
  // и едва заметная фаска по кромкам, а не круглый тор
  const ring = new THREE.Shape(); ring.absarc(0, 0, R * .99, 0, Math.PI * 2, false);
  const hole = new THREE.Path();  hole.absarc(0, 0, R * .88, 0, Math.PI * 2, true);
  ring.holes.push(hole);
  const rim = new THREE.Mesh(new THREE.ExtrudeGeometry(ring, { depth: .04, bevelEnabled: true, bevelThickness: .018, bevelSize: .016, bevelSegments: 6, curveSegments: 128 }),
    new THREE.MeshStandardMaterial({ color, metalness: .7, roughness: .38, envMapIntensity: .8 }));
  // Выпуклый знак: верх светлее поля, боковины темнее — читается как рельеф над монетой
  const top = new THREE.MeshStandardMaterial({ color: new THREE.Color(0xffffff).lerp(new THREE.Color(color), .3), metalness: .3, roughness: .32, envMapIntensity: .8, emissive: new THREE.Color(0xffffff).lerp(new THREE.Color(color), .35), emissiveIntensity: .14 });
  const side = new THREE.MeshStandardMaterial({ color: new THREE.Color(0xffffff).lerp(new THREE.Color(color), .65), metalness: .5, roughness: .3, envMapIntensity: .6 });
  const sign = new THREE.Mesh(d === 'RUB' ? rubGlyph(size) : glyph(d, size), [top, side]);
  rim.position.z = 0;
  sign.castShadow = true; rim.castShadow = true; field.receiveShadow = true; rim.receiveShadow = true;
  g.add(field, rim, sign);
  return g;
}

let renderer, scene, camera, pivot, holder, raf = 0, edgeMat, keyLight, rimLight, rollG;
let target = 0, angle = 0, tilt = 0, t0 = performance.now();
const FLIP_DUR = 1300;
let flip = null;
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Бросок: extra оборотов, остановка в ракурсе текущего прогресса (± пара градусов) —
   монета «знает», сколько баллов, и после броска встаёт туда же */
function doFlip(extra) {
  if (flip || !holder) return;
  if (REDUCED) { angle = target; return; }
  const jitter = (Math.random() - .5) * .14;
  flip = { start: performance.now(), from: angle, to: target + jitter - extra * Math.PI * 2, settle: extra * Math.PI * 2 };
  if (!raf) raf = requestAnimationFrame(frame);
}
let introDone = false;

function init() {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;   // мягкие тени от букв и бортика на поле
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setSize(SIZE, SIZE);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;   // без тон-маппинга: фирменные цвета не выцветают
  holder = renderer.domElement;
  holder.className = 'gauge-coin gauge-coin-3d';
  holder.setAttribute('role', 'button');
  holder.setAttribute('aria-label', 'Перевернуть монету');
  holder.title = 'Перевернуть монету';
  holder.addEventListener('click', e => { e.stopPropagation(); doFlip(1 + Math.floor(Math.random() * 3)); });

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(30, 1, .1, 20);
  camera.position.set(0, 0, 4.4);

  // Рассеянный свет: мягкое окружение комнаты для отражений металла
  // и слабая общая подсветка — без точечных бликов-«прожекторов»
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture;
  scene.environmentIntensity = .4;   // свет мягче — буквы не «выгорают»
  scene.add(new THREE.HemisphereLight(0xffffff, 0xe8e6ff, .3));
  // Мягкий фронтальный свет снизу-спереди: монета ярче, свет «опущен» к горизонту
  const lowLight = new THREE.DirectionalLight(0xffffff, .9); lowLight.position.set(0, -1.6, 4); scene.add(lowLight);
  // Студийный свет только для статичных кадров (полоска): ключевой сверху-слева и контровой справа, по умолчанию выключены
  keyLight = new THREE.DirectionalLight(0xffffff, 0); keyLight.position.set(-2.2, 2.6, 3); scene.add(keyLight);
  keyLight.castShadow = true; keyLight.shadow.mapSize.set(1024, 1024); keyLight.shadow.radius = 8; keyLight.shadow.bias = -.0015;
  Object.assign(keyLight.shadow.camera, { left: -1.4, right: 1.4, top: 1.4, bottom: -1.4, near: .1, far: 10 });
  rimLight = new THREE.DirectionalLight(0xffffff, 0); rimLight.position.set(3, .4, -1.5); scene.add(rimLight);

  // Монета наклонена на 35° вправо (по часовой) — живее, чем ровно; вращение идёт внутри этого наклона
  const roll = rollG = new THREE.Group(); roll.rotation.z = -33 * Math.PI / 180; scene.add(roll);
  pivot = new THREE.Group(); roll.add(pivot);

  // Гурт с насечками: частые рёбрышки по краю, как у настоящей монеты
  const edgeGeo = new THREE.CylinderGeometry(R, R, THICK + .116, 720, 1, true);   // гурт по высоте вместе с бортиками — бортик обратной стороны не выглядывает
  const pos = edgeGeo.attributes.position, RIDGES = 140, DEPTH = .022;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), a = Math.atan2(z, x);
    const k = 1 - DEPTH * Math.pow(.5 + .5 * Math.cos(a * RIDGES), 2.2);   // узкие канавки между гранями
    pos.setX(i, x * k); pos.setZ(i, z * k);
  }
  edgeGeo.computeVertexNormals();
  const edge = new THREE.Mesh(edgeGeo,
    edgeMat = new THREE.MeshStandardMaterial({ color: 0xd8d4ff, metalness: 1, roughness: .18, envMapIntensity: 1.2, side: THREE.DoubleSide }));
  edge.rotation.x = Math.PI / 2;
  pivot.add(edge);

  const front = faceSide(VIOLET, PATH_A, 1.2); front.position.z = THICK / 2;
  const reverse = faceSide(RED, 'RUB', 1.3);   reverse.position.z = -THICK / 2; reverse.rotation.y = Math.PI;
  pivot.add(front, reverse);

  // Блеск по умолчанию — как в кадрах полоски: глянцевые стороны, студийный свет
  // Свет мягче: основной сбоку-сверху, а не в лоб — без пересвета анфаса
  scene.environmentIntensity = .45; keyLight.intensity = .55; rimLight.intensity = .9;
  lowLight.intensity = .35;
  keyLight.position.set(-3, 2.4, 1.2);
  edgeMat.roughness = .16;
  pivot.traverse(m => { const mt = m.material; if (!mt || mt === edgeMat || !('roughness' in mt)) return;
    mt.roughness = Math.min(mt.roughness, .3); mt.metalness = Math.max(mt.metalness, .5); mt.envMapIntensity = 1.1; });
}
/* Ребро в цвет стороны, что смотрит на нас: «А» — фиолетовое, «₽» — красноватое */
const EDGE_A = new THREE.Color(0xA79CFF), EDGE_R = new THREE.Color(0xF2685E);
function tintEdge(a) { edgeMat.color.copy(EDGE_A).lerp(EDGE_R, (1 - Math.cos(a)) / 2); }

function frame(now) {
  raf = 0;
  if (!holder.isConnected) return;
  angle += (target - angle) * .08;
  // Клик по монете: быстрые обороты справа налево и остановка на другой стороне
  if (flip) {
    const k = Math.min(1, (now - flip.start) / FLIP_DUR), e = 1 - Math.pow(1 - k, 4);
    angle = flip.from + (flip.to - flip.from) * e;
    if (k >= 1) { angle += flip.settle; flip = null; }
  }
  pivot.rotation.y = angle;
  tintEdge(angle);
  pivot.rotation.x = tilt;
  renderer.render(scene, camera);
  raf = requestAnimationFrame(frame);
}

function attach(container, progress, upright = false) {
  if (!container) return;
  if (!renderer) init();
  rollG.rotation.z = upright ? 0 : -33 * Math.PI / 180;   // в «Пульсе» монета стоит ровно
  const p = Math.max(0, Math.min(1, progress));
  target = p * Math.PI;          // в покое — ровно анфас к экрану, у порога — рублём
  tilt = 0;
  if (holder.parentNode !== container) container.appendChild(holder);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) angle = target;
  if (!raf) raf = requestAnimationFrame(frame);
  // При первом входе монета один раз сама прокручивается — показывает, что она живая
  if (!introDone) { introDone = true; setTimeout(() => holder.isConnected && doFlip(1), 600); }
}

/* для проверки: кадр монеты при заданном ракурсе */
function snap(a, x = 0, o = null) {
  if (!renderer) init();
  pivot.rotation.set(x, a, 0);
  const rollKeep = rollG.rotation.z;
  if (o?.upright) rollG.rotation.z = 0;   // монета ровно, буквы без завала
  if (o) edgeMat.color.setHex(o.edge); else tintEdge(a);
  // Металл одного цвета: вся монета (поле, бортики, гурт) — в тон стороны,
  // высокая металличность и умеренная шероховатость — отражения, а не пластик
  const mkeep = [];
  if (o?.metal) {
    const col = new THREE.Color(o.metal);
    // Знак — тиснение в цвет монеты: тот же металл, лишь чуть светлее; боковины знака — как поле, без контура
    const W = new THREE.Color(0xffffff);
    pivot.traverse(m => { const isSign = Array.isArray(m.material); const ms = isSign ? m.material : m.material ? [m.material] : [];
      ms.forEach((mt, i) => { if (!('metalness' in mt)) return;
        mkeep.push([mt, mt.color.getHex(), mt.metalness, mt.roughness, mt.envMapIntensity, mt.emissiveIntensity]);
        mt.color.copy(col); if (isSign) mt.color.lerp(W, i === 0 ? .22 : .08);
        mt.metalness = .9; mt.roughness = isSign ? .34 : .42; mt.envMapIntensity = 1.6;
        if ('emissiveIntensity' in mt) mt.emissiveIntensity = 0; }); });
  }
  // «Солнце»: тёплый свет сверху и чуть сзади — скользит по лицу монеты, не в лоб
  const k = { i: keyLight.intensity, p: keyLight.position.clone(), c: keyLight.color.getHex(), e: scene.environmentIntensity,
    ri: rimLight.intensity, rp: rimLight.position.clone() };
  if (o?.sun) {
    // Мягкий верхний свет без пересвета + деликатный контровой для кромок
    // Рассеянный свет в тон монеты: фиолетовый на «А», красноватый на «₽», без жёстких бликов
    const tint = o.light ?? 0xfffaf2;
    keyLight.intensity = .6; keyLight.position.set(-1.6, 2.2, 2.6); keyLight.color.setHex(tint); scene.environmentIntensity = .5;
    rimLight.intensity = .7; rimLight.position.set(.6, 3, -3.5); rimLight.color.setHex(tint);
  }
  renderer.render(scene, camera);
  if (o?.sun) { keyLight.intensity = k.i; keyLight.position.copy(k.p); keyLight.color.setHex(k.c); scene.environmentIntensity = k.e;
    rimLight.intensity = k.ri; rimLight.position.copy(k.rp); rimLight.color.setHex(0xffffff); }
  const url = holder.toDataURL();
  rollG.rotation.z = rollKeep;
  mkeep.forEach(([mt, col, me, ro, en, em]) => { mt.color.setHex(col); mt.metalness = me; mt.roughness = ro; mt.envMapIntensity = en; if ('emissiveIntensity' in mt) mt.emissiveIntensity = em; });
  return url;
}

window.CoinGL = { attach, snap, state: () => ({ angle, target, flip: !!flip, raf: !!raf, connected: !!holder?.isConnected }) };
window.dispatchEvent(new Event('coingl-ready'));

/* ═══ «Пьедестал» — изометрическая сота из шестигранных столбов ═════════
   Плотно сочленённые шестигранные призмы растут снизу. Центральная — выше,
   на ней корона. Семь столбов бустов окружают центр по веткам: Защита —
   слева сзади, Команда — справа сзади, Деньги — спереди. Собранный буст
   поднимает свой столб. На вершинах — 3D-иконки банка (спрайты). Вокруг —
   низкие нейтральные столбики-«сталактиты» для композиции. */
import * as THREE from 'three';
import { RoomEnvironment } from './vendor/RoomEnvironment.js';
// трассировщик (three-gpu-pathtracer) отключён — не импортируем, чтобы не грузить
const WebGLPathTracer = null;
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
/* Финальная картинка — трассировка путей (three-gpu-pathtracer): свет, преломление
   и отражения считаются физически, как в Cycles. Пока столбы двигаются — обычный
   растровый кадр; как только сцена замерла — трассировщик «дорисовывает» её. */
let pt = null, ptOn = false;
const snap = Object.assign(document.createElement('img'), { className: 'br-iso-snap', alt: '', hidden: true });

const R = 1;                              // радиус шестигранника (вершина)
const GAP = .06;                          // шов между столбами
const ax = (q, r) => [Math.sqrt(3) * 1.08 * (q + r / 2), 1.5 * 1.08 * r];   // остриём вверх → в плане x/z
// Раскладка как в «Сотах»: Защита вверх-влево, Команда вверх-вправо, Деньги вниз
const CELLS = { t1: [0, -1], t5: [-1, 0], t7: [1, -1], t6: [1, 0], t3: [-1, 1], t4: [0, 1], t2: [-1, 2] };
// Высота вершин: задние выше, центр ниже них, передние (Деньги) — ниже всех
const TOP = { c: 1.0, t1: 1.6, t7: 1.6, t5: 1.25, t6: 1.25, t3: .45, t4: .45, t2: 0 };
const DEEP = 16;
const STEP_H = .13, STEPS_H = STEP_H * 3;   // столбы уходят далеко вниз, за край кадра

let renderer, scene, camera, root, raf = 0, holder, pillars = [], hover = null;
const loader = new THREE.TextureLoader();
const texCache = {};
const tex = id => texCache[id] || (texCache[id] = loader.load(`assets/boosts/${id}.png`, t => { t.colorSpace = THREE.SRGBColorSpace; kick(); }));

function hexGeo(h) {
  const s = new THREE.Shape(), rr = R - GAP / 2;
  for (let k = 0; k < 6; k++) { const a = Math.PI / 180 * (60 * k + 30); const x = rr * Math.cos(a), y = rr * Math.sin(a); k ? s.lineTo(x, y) : s.moveTo(x, y); }
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelThickness: .04, bevelSize: .04, bevelSegments: 3 });
  g.rotateX(-Math.PI / 2);                // выдавливание вверх по Y
  return g;
}

function init() {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  holder = renderer.domElement; holder.className = 'br-iso-cv';
  scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), .04).texture;
  scene.environmentIntensity = 1.25;
  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(-9, 10, 3); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 40 }); key.shadow.radius = 4; key.shadow.bias = -.0015; key.shadow.normalBias = .03;
  scene.add(key, new THREE.AmbientLight(0xffffff, .25));
  const fill = new THREE.DirectionalLight(0xdfe6ff, .6); fill.position.set(8, 4, -2); scene.add(fill);

  // Фон для преломления: мягкие светлые полосы за композицией — стеклу есть что «размывать»
  const bc = document.createElement('canvas'); bc.width = 512; bc.height = 512; const bg = bc.getContext('2d');
  const lg = bg.createLinearGradient(0, 0, 512, 0); lg.addColorStop(0, '#ffffff'); lg.addColorStop(.3, '#f6f7fa'); lg.addColorStop(.5, '#ffffff'); lg.addColorStop(.72, '#f4f5f9'); lg.addColorStop(1, '#ffffff');
  bg.fillStyle = lg; bg.fillRect(0, 0, 512, 512);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(bc) }));
  back.position.set(0, -2, -9); back.lookAt(0, 12, 10); back.visible = false; scene.add(back);
  scene.background = null;
  // изометрия: ортокамера под 35° сверху, повёрнута на 45°
  camera = new THREE.PerspectiveCamera(13, 1, 1, 200);
  camera.position.set(0, 12, 10).normalize().multiplyScalar(42).add(new THREE.Vector3(0, .7, .4)); camera.lookAt(0, .7, .4);
  new HDRLoader().load('vendor/hdri/studio_small_09_1k.hdr', t => { t.mapping = THREE.EquirectangularReflectionMapping; scene.environment = t; scene.environmentIntensity = 1.1; ptOn = false; kick(); });
  pt = null; // трассировка путей отключена — перегружала компьютер
  // трассировщик отключён: pt остаётся null, сцена рисуется обычным рендером
  holder.addEventListener('pointermove', onMove);
  holder.addEventListener('pointerleave', () => { setHover(null); });
  holder.addEventListener('click', () => { if (hover) document.querySelector(`.br-iso-hit[data-boost-sel="${hover}"]`)?.click(); });
}

const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
function onMove(e) {
  const b = holder.getBoundingClientRect();
  mouse.set((e.clientX - b.left) / b.width * 2 - 1, -((e.clientY - b.top) / b.height * 2 - 1));
  ray.setFromCamera(mouse, camera);
  const hit = ray.intersectObjects(pillars.flatMap(p => [p.mesh, p.sprite].filter(Boolean)), true)[0];
  setHover(hit ? hit.object.userData.id : null, e);
}
function setHover(id, e) {
  const changed = hover !== id; hover = id; holder.style.cursor = id ? 'pointer' : 'default';
  if (changed) pillars.forEach(p => { p.hoverT = p.id && p.id === id ? 1 : 0; });
  const tip = document.querySelector('.br-iso-tip');
  if (tip) { if (id && e) {
      if (id === 'prize') { const all = BOOST_BRANCHES.flatMap(b => b.ids); tip.textContent = `Корона бизнеса · ${all.filter(x => doneTasks.has(x)).length} из ${all.length}`; }
      else { const B = BOOSTS[id], br = BOOST_BRANCHES.find(b => b.ids.includes(id));
      tip.textContent = `${B.name} · ${br.t} · ${doneTasks.has(id) ? 'получен' : '+500 баллов'}`; }
      const b = holder.getBoundingClientRect(); tip.style.left = (e.clientX - b.left) + 'px'; tip.style.top = (e.clientY - b.top - 16) + 'px'; tip.hidden = false; }
    else tip.hidden = true; }

  kick();
}

/* Стеклянный столб: сверху плотный (белый или фиолетовый у центра), книзу
   растворяется в прозрачность. Градиент — по мировой высоте в шейдере. */
/* Физическое стекло Three.js: преломление (transmission), матовое размытие
   (roughness), толщина, поглощение цвета группы, дисперсия, лак */
function physGlass(tint, strong) {
  const c = new THREE.Color(tint);
  return new THREE.MeshPhysicalMaterial({
    color: c.clone().lerp(new THREE.Color(0xffffff), strong ? .55 : .82),
    transmission: 1, thickness: 1.4, ior: 1.46, roughness: .26, metalness: 0,
    dispersion: 3, attenuationColor: c, attenuationDistance: strong ? 7 : 14,
    clearcoat: 1, clearcoatRoughness: .04, specularIntensity: 1, specularColor: new THREE.Color(0xffffff),
    envMapIntensity: 1.6, side: THREE.DoubleSide });
}
function glass(tint, top, strong, back = false) {
  /* Матовое стекло. Два прохода: задние грани (back) — мягко и тускло, без рёбер,
     поэтому сквозь лицо они видны «размыто»; передние — иней (шум), свет по граням,
     вертикальные световые полосы как у студийного софтбокса, френель и блик вершины. */
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: back ? THREE.BackSide : THREE.FrontSide,
    uniforms: { uTint: { value: new THREE.Color(tint) }, uTop: { value: top }, uLen: { value: 3.2 }, uK: { value: strong ? 1 : .82 },
      uC: { value: new THREE.Vector2() }, uBack: { value: back ? 1 : 0 } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vWP; varying vec3 vWN;
      void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vWP = wp.xyz; vWN = normalize(mat3(modelMatrix) * normal);
        vec4 mv = viewMatrix * wp; vV = -mv.xyz; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uTint; uniform float uTop; uniform float uLen; uniform float uK; uniform vec2 uC; uniform float uBack;
      varying vec3 vN; varying vec3 vV; varying vec3 vWP; varying vec3 vWN;
      float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      void main() {
        vec3 N = normalize(vN), V = normalize(vV), Wn = normalize(vWN);
        if (uBack > 0.5) Wn = -Wn;
        vec3 L = normalize(vec3(-0.75, 0.9, 0.35));
        float ndl = max(dot(Wn, L), 0.0);
        float top = smoothstep(0.6, 0.95, Wn.y);
        float fres = pow(1.0 - abs(dot(N, V)), 2.2);
        vec3 tint = mix(vec3(1.0), uTint, uK);
        float t = clamp((vWP.y - (uTop - uLen)) / uLen, 0.0, 1.0);
        if (uBack > 0.5) {                                     // задняя стенка — как сквозь иней
          vec3 c = tint * (0.55 + 0.35 * ndl);
          gl_FragColor = vec4(c, 0.38 * pow(t, 1.2));
          #include <colorspace_fragment>
          return;
        }
        // горизонтальная координата вдоль грани — для полос-бликов
        vec3 tng = normalize(cross(vec3(0.0, 1.0, 0.0), Wn));
        float u = dot(vWP.xz - uC, tng.xz);                    // −0.5…0.5 по ширине грани
        float streak = smoothstep(0.16, 0.02, abs(u + 0.18)) * 0.55 + smoothstep(0.05, 0.0, abs(u - 0.2)) * 0.35;
        streak *= (1.0 - top) * smoothstep(0.1, 0.9, ndl + 0.2) * smoothstep(0.0, 0.6, t);
        float frost = hash(floor(vWP * 90.0)) * 0.06 - 0.03;   // зерно инея
        vec3 col = tint * (0.32 + 0.85 * ndl) + frost;
        // Верхняя грань — своя плоскость: светлее боков, диагональный градиент от света,
        // светлая фаска по краю шестигранника и мягкое глянцевое отражение в центре
        vec2 rel = vWP.xz - uC; float d = length(rel) / 0.97;
        float diag = clamp(0.5 + 0.5 * dot(normalize(rel + 1e-4), normalize(-L.xz)) * min(d * 1.4, 1.0), 0.0, 1.0);
        vec3 topCol = mix(tint, vec3(1.0), 0.18 + 0.32 * diag);
        topCol += smoothstep(0.72, 0.9, d) * 0.22;                            // фаска-кромка
        topCol += smoothstep(0.55, 0.0, length(rel - vec2(-0.18, -0.12))) * 0.12;   // отражение
        col = mix(col * 0.88, topCol, top);
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N, normalize(H)), 0.0), 60.0) * top;
        float edgeTop = smoothstep(uTop - 0.12, uTop + 0.02, vWP.y) * (1.0 - top);   // яркая кромка у верха граней
        col += vec3(1.0) * (fres * 0.35 + spec * 0.9 + streak + edgeTop * 0.5);
        float a = (0.58 + 0.25 * fres + 0.25 * top + streak * 0.4) * pow(t, 1.1);
        gl_FragColor = vec4(col, a);
        #include <colorspace_fragment>
      }`,
  });
  m.userData.sh = { uniforms: m.uniforms };
  return m;
}
/* Светлые кромки по вертикальным рёбрам — гаснут книзу */
function edges(color) {
  const pos = [], col = [], c = new THREE.Color(color), rr = R - GAP / 2 + .045;
  for (let k = 0; k < 6; k++) { const a = Math.PI / 180 * (60 * k + 30), x = rr * Math.cos(a), z = -rr * Math.sin(a);
    pos.push(x, 0, z, x, -2.6, z); col.push(c.r, c.g, c.b, .85, c.r, c.g, c.b, 0); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
}
/* Светящийся кант по верхней грани */
function rimLine(color) {
  const pts = []; for (let k = 0; k <= 6; k++) { const a = Math.PI / 180 * (60 * k + 30); pts.push(new THREE.Vector3((R - GAP / 2 + .03) * Math.cos(a), 0, -(R - GAP / 2 + .03) * Math.sin(a))); }
  return new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color, transparent: true, opacity: .9 }));
}
let shadowTex = null;
function blob() {
  if (shadowTex) return shadowTex;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62); gr.addColorStop(0, 'rgba(20,30,60,.55)'); gr.addColorStop(1, 'rgba(20,30,60,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return shadowTex = new THREE.CanvasTexture(c);
}
function build() {
  if (root) { scene.remove(root); root.traverse(o => { o.geometry?.dispose(); if (o.material && !o.material.map) o.material.dispose?.(); }); }
  root = new THREE.Group(); scene.add(root); pillars = [];
  const sel = window.boostSelCur?.() || null;
  const add = (id, key, q, r, icon, scale, tint) => {
    const [x, z] = ax(q, r);
    const own = !id || id === 'prize' || doneTasks.has(id);
    // Круглая колонна уходит вниз, сверху — ступенчатый пьедестал из трёх сплющенных цилиндров
    const pearl = c => new THREE.MeshPhysicalMaterial({ color: c, metalness: .08, roughness: .3, clearcoat: 1, clearcoatRoughness: .07, envMapIntensity: 1.05 });
    const mesh = new THREE.Group(); mesh.userData.id = id;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(.82, .82, DEEP, 72, 1, true), pearl(0xEDEFF3)); col.position.y = DEEP / 2; mesh.add(col);
    let y = DEEP;
    [[.82, 0xF6F7F9], [.69, 0xFCFCFD], [.56, own ? tint : new THREE.Color(tint).lerp(new THREE.Color(0xffffff), .45).getHex()]].forEach(([r, c], i) => {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, STEP_H, 72), pearl(c)); t.position.y = y + STEP_H / 2; mesh.add(t);
      const lip = new THREE.Mesh(new THREE.TorusGeometry(r - .015, .018, 10, 72), pearl(i === 2 ? new THREE.Color(c).lerp(new THREE.Color(0xffffff), .35).getHex() : 0xffffff));
      lip.rotation.x = Math.PI / 2; lip.position.y = y + STEP_H; mesh.add(lip);
      y += STEP_H;
    });
    mesh.traverse(o => { o.userData.id = id; if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    root.add(mesh); const mat = null;
    const rim = rimLine(new THREE.Color(tint).lerp(new THREE.Color(0xffffff), .55)); rim.renderOrder = 2; rim.visible = false; root.add(rim);
    const edge = edges(new THREE.Color(tint).lerp(new THREE.Color(0xffffff), .7)); edge.renderOrder = 2; edge.visible = false; root.add(edge);
    let sprite = null, shade = null;
    if (icon) {
      shade = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blob(), transparent: true, depthWrite: false }));
      shade.rotation.x = -Math.PI / 2; shade.scale.set(scale * .95, scale * .55, 1); shade.renderOrder = 2; root.add(shade);
      const pg = new THREE.PlaneGeometry(1, 1); pg.translate(0, .5, 0);
      sprite = new THREE.Mesh(pg, new THREE.MeshStandardMaterial({ map: tex(icon), transparent: true, alphaTest: .4, roughness: .5, emissive: 0xffffff, emissiveMap: tex(icon), emissiveIntensity: .35 }));
      sprite.userData.id = id; sprite.renderOrder = 3; root.add(sprite);
    }
    pillars.push({ id, mesh, mat, rim, edge, shade, sprite, scale, top: TOP[key], x, z, cur: TOP[key] - 3, hoverT: 0, sel: sel === id && !!id });
  };
  add('prize', 'c', 0, 0, 'prize', 1.15, 0x897EFF);
  for (const b of BOOST_BRANCHES) for (const id of b.ids) { const [q, r] = CELLS[id]; add(id, id, q, r, id, .85, new THREE.Color(b.c1).getHex()); }
  fit();
  t0 = performance.now(); ptOn = false; kick();
}

function fit() {
  const w = holder.clientWidth || 600, h = holder.clientHeight || 480, k = 4.1;
  camera.aspect = w / h; camera.fov = 13 * (k / 4.1); camera.updateProjectionMatrix();
  renderer.setSize(w, h, false); ptOn = false;
}

let t0 = 0;
function frame(now) {
  raf = 0;
  if (!holder.isConnected) return;
  let moving = false;
  pillars.forEach((p, i) => {
    const delay = i * 60, k = Math.min(1, Math.max(0, (now - t0 - delay) / 800)), e = 1 - Math.pow(1 - k, 3);
    const target = (p.top - 3) + 3 * e + p.hoverT * .22 + (p.sel ? .18 : 0);
    p.cur += (target - p.cur) * .2; if (Math.abs(target - p.cur) > .002 || k < 1) moving = true;
    p.mesh.position.set(p.x, p.cur - DEEP, p.z);
    if (p.shade) p.shade.position.set(p.x, p.cur + STEPS_H + .01, p.z + .03);
    if (p.rim) p.rim.position.set(p.x, p.cur + .045, p.z);
    if (p.edge) p.edge.position.set(p.x, p.cur + .04, p.z);
    if (p.sprite) { const im = p.sprite.material.map?.image, a = im && im.width ? im.width / im.height : 1;
      const w = a >= 1 ? p.scale : p.scale * a, h = a >= 1 ? p.scale / a : p.scale;
      p.sprite.scale.set(w, h, 1); p.sprite.position.set(p.x, p.cur + STEPS_H + .02, p.z); p.sprite.quaternion.copy(camera.quaternion); }
  });
  if (moving || !pt) { ptOn = false; renderer.render(scene, camera); if (moving) raf = requestAnimationFrame(frame); return; }
  if (!ptOn) {
    // чистый растровый кадр — «заглушка», пока трассировщик копит сэмплы
    renderer.render(scene, camera);
    snap.src = holder.toDataURL(); snap.style.transition = 'none'; snap.style.opacity = 1; snap.hidden = false;
    pt.setScene(scene, camera); ptOn = true;
  }
  pt.renderSample();
  if (pt.samples >= 20 && snap.style.opacity === '1') { snap.style.transition = 'opacity .6s ease'; snap.style.opacity = 0; }
  if (pt.samples < 500) raf = requestAnimationFrame(frame);
}
function kick() { if (!raf && holder) raf = requestAnimationFrame(frame); }

function mount(el) {
  if (!renderer) init();
  if (holder.parentNode !== el) { el.prepend(holder); el.insertBefore(snap, holder.nextSibling); }
  build();
}
const check = () => { const el = document.querySelector('.br-iso:not(.ready)'); if (el) { el.classList.add('ready'); mount(el); } };
new MutationObserver(check).observe(document.body, { childList: true, subtree: true });
check();
addEventListener('resize', () => { if (holder?.isConnected) { fit(); kick(); } });
/* Запекание: трассировка до N сэмплов без иконок и теней-пятен → PNG + координаты вершин (в %) */
async function bake(N = 600, scale = 2) {
  const el = holder.parentNode, w = el.clientWidth, h = el.clientHeight;
  pillars.forEach(p => { if (p.sprite) p.sprite.visible = false; if (p.shade) p.shade.visible = false; p.cur = p.top; p.hoverT = 0; p.sel = false;
    p.mesh.position.set(p.x, p.top - DEEP, p.z); });
  cancelAnimationFrame(raf); raf = 0;
  renderer.setSize(w * scale, h * scale, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  pt.setScene(scene, camera); pt.reset?.();
  while (pt.samples < N) { pt.renderSample(); await new Promise(r => setTimeout(r, 0)); }
  const png = holder.toDataURL('image/png');
  const pos = {}; pillars.forEach(p => { const v = new THREE.Vector3(p.x, p.top + .06, p.z).project(camera); pos[p.id || 'c'] = [ +((v.x + 1) / 2 * 100).toFixed(2), +((1 - v.y) / 2 * 100).toFixed(2) ]; });
  const px = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).multiplyScalar(1); // ширина 1 ед. мира в % кадра
  const a = new THREE.Vector3(0, 1, 0).project(camera), b = new THREE.Vector3(1, 1, 0).project(camera);
  return { png, pos, unit: +(((b.x - a.x) / 2) * 100).toFixed(3), aspect: w / h };
}
window.BoostIso = { mount, bake, get samples() { return pt?.samples || 0; } };

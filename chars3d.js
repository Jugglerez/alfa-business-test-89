/* Аватары команд лиги: 10 человечков из набора Creative Character.
   Модель грузится один раз; каждый образ ставится в спокойную позу (руки опущены),
   снимается по пояс, рендерится в PNG и кешируется. На странице — <img>/<image data-char="N">. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from './vendor/RoomEnvironment.js';

// Образы: шапки/причёски разные у всех, каска — только у одного
const LOOKS = [
  ['Hairstyle_male_010', 'Glasses_004', 'Male_emotion_happy_002', 'T_Shirt_009'],
  ['Hat_049', 'Moustache_001', 'Male_emotion_usual_001', 'Outerwear_029'],
  ['Hairstyle_male_012', 'Headphones_002', 'Male_emotion_happy_002', 'Outerwear_036'],
  ['Hat_010', 'Glasses_006', 'Male_emotion_usual_001', 'T_Shirt_009'],
  ['Hairstyle_male_010', 'Clown_nose_001', 'Male_emotion_happy_002', 'Outerwear_029'],
  ['Costume_6_001', 'Male_emotion_happy_002'],
  ['Hairstyle_male_012', 'Moustache_002', 'Glasses_004', 'Male_emotion_usual_001', 'Outerwear_036'],
  ['Hat_057', 'Male_emotion_angry_003', 'T_Shirt_009'],
  ['Hairstyle_male_010', 'Pacifier_001', 'Male_emotion_usual_001', 'Outerwear_036'],
  ['Costume_10_001', 'Male_emotion_usual_001'],
];
const ALWAYS = ['Body_010', 'Pants_010'];
const cache = {}; let model = null, loading = null, renderer, scene, camera;

function setup() {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setSize(320, 320);
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), .04).texture;
  scene.environmentIntensity = .6;
  const k = new THREE.DirectionalLight(0xffffff, 2.2); k.position.set(-2, 3, 3); scene.add(k);
  const r = new THREE.DirectionalLight(0xB3AAFF, 1.2); r.position.set(3, 1, -2); scene.add(r);
  scene.add(new THREE.AmbientLight(0xffffff, .35));
  camera = new THREE.PerspectiveCamera(26, 1, .01, 100);
}
function load() {
  if (loading) return loading;
  setup();
  loading = new GLTFLoader().loadAsync('assets/chars/creative.glb').then(g => {
    model = g.scene; scene.add(model);
    model.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
    // спокойная поза: руки опущены, не торчат за край кадра
    const clip = g.animations.find(a => a.name === 'Idle_Relaxed') || g.animations[0];
    const mixer = new THREE.AnimationMixer(model); mixer.clipAction(clip).play(); mixer.update(.4);
    return model;
  });
  return loading;
}
// часть, к которой относится меш: сам меш под скелетом или его группа (каска, очки из двух материалов)
const partOf = o => (o.parent && o.parent.name !== 'Skeleton' && /_\d{3}$/.test(o.parent.name)) ? o.parent.name : o.name;
async function avatar(i) {
  if (cache[i]) return cache[i];
  await load();
  const look = new Set([...ALWAYS, ...LOOKS[i % LOOKS.length]]);
  model.traverse(o => { if (o.isMesh) o.visible = look.has(partOf(o)); });
  model.updateMatrixWorld(true);
  // кадр по пояс: голова в верхней трети, плечи и руки целиком внутри круга
  const head = model.getObjectByName('Head'), hips = model.getObjectByName('Hips');
  const hp = new THREE.Vector3(), lp = new THREE.Vector3(); head.getWorldPosition(hp); hips.getWorldPosition(lp);
  const span = hp.y - lp.y, target = new THREE.Vector3(hp.x, hp.y - span * .02, hp.z);
  // уши костюма и шапки не режем: если верх касается края кадра — отодвигаем камеру и поднимаем центр
  const probe = document.createElement('canvas'); probe.width = probe.height = 320; const pg = probe.getContext('2d', { willReadFrequently: true });
  for (let k = 0, d = 2.7, up = 0; k < 6; k++, d *= 1.12, up += .05) {
    const t = target.clone().add(new THREE.Vector3(0, span * up, 0));
    camera.position.set(t.x + span * .35, t.y + span * .12, t.z + span * d); camera.lookAt(t);
    renderer.render(scene, camera);
    pg.clearRect(0, 0, 320, 320); pg.drawImage(renderer.domElement, 0, 0);
    const row = pg.getImageData(0, 0, 320, 10).data; let hit = false;
    for (let j = 3; j < row.length; j += 4) if (row[j] > 8) { hit = true; break; }
    if (!hit) break;
  }
  return cache[i] = bustCut(renderer.domElement);
}
/* Срез бюста как у скульптуры: низ обрезан по дуге эллипса (передний край «цилиндра»),
   а сам срез — светлая эллиптическая площадка, как у монеты-основания */
function bustCut(src) {
  const W = src.width, H = src.height, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), cx = W / 2, cy = H * .8, rx = W * .3, ry = H * .07;
  g.drawImage(src, 0, 0);
  // оставляем только то, что выше передней дуги среза
  g.globalCompositeOperation = 'destination-in';
  g.beginPath(); g.moveTo(0, 0); g.lineTo(W, 0); g.lineTo(W, cy); g.lineTo(cx + rx, cy);
  g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI, false); g.lineTo(0, cy); g.closePath(); g.fill();
  // объём среза: затемнение к нижней дуге — край читается как скруглённый
  g.globalCompositeOperation = 'source-atop';
  const sh = g.createLinearGradient(0, cy - ry * 2.5, 0, cy + ry); sh.addColorStop(0, 'rgba(30,15,90,0)'); sh.addColorStop(1, 'rgba(30,15,90,.28)');
  g.fillStyle = sh; g.fillRect(0, cy - ry * 2.5, W, ry * 3.5);
  g.globalCompositeOperation = 'source-over';
  return c.toDataURL('image/png');
}
async function fill() {
  const els = document.querySelectorAll('img[data-char]:not([data-ok]), image[data-char]:not([data-ok])');
  for (const el of els) {
    const u = await avatar(+el.dataset.char); el.setAttribute('data-ok', '1');
    if (el.tagName.toLowerCase() === 'img') el.src = u; else el.setAttribute('href', u);
  }
}
window.CHAR_N = LOOKS.length;
new MutationObserver(() => { if (document.querySelector('[data-char]:not([data-ok])')) fill(); }).observe(document.body, { childList: true, subtree: true });
fill();

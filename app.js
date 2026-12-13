const TV = k => (getComputedStyle(document.documentElement).getPropertyValue(k).trim() || ({'--violet':'#897EFF','--violet-600':'#6E52D7','--violet-300':'#B3AAFF','--violet-tint':'#EEEDFF'})[k]);
﻿/* ═══════════════════════════════════════════════════════════════════
   Движок прототипа.

   Один сценарий на все четыре концепции: строка → список документов
   категории → конкретный документ → действие → следующий. Концепции
   различаются витриной на дашборде, развилка A/B — способом показа
   документа (боковая панель против модального окна).
   ═══════════════════════════════════════════════════════════════════ */

const $ = (s, r = document) => r.querySelector(s);
/** Типографика: никаких висячих слов. Жёсткое правило проекта.
 *  1. Первое слово нового предложения склеивается со следующим —
 *     короткий хвост вроде «НДС 20%» переносится целиком, а не повисает
 *     одним словом в конце строки после точки.
 *  2. Предлоги, союзы, частицы и любые слова до 3 букв, а также «№»,
 *     привязываются к следующему слову.
 *  3. Число не отрывается от единицы и от следующего числа (разряды).
 *  Пробел меняется на неразрывный U+00A0; применяется ко всему тексту
 *  через esc(), поэтому правило работает везде, а не точечно. */
const NB = ' ';
const typo = s => {
  let t = String(s);
  t = t.replace(/([.!?…])\s+([^\s]+)\s+(?=\S)/g, `$1 $2${NB}`);
  for (let i = 0; i < 2; i++)
    t = t.replace(/(^|[\s(«"„])([A-Za-zА-Яа-яЁё]{1,3}|№)\s+(?=\S)/g, `$1$2${NB}`);
  t = t.replace(/(\d)\s+(?=[\d₽%$€])/g, `$1${NB}`);
  // 4. Разделитель «·» не висит в конце строки — держится за слово слева
  t = t.replace(/\s+·/g, `${NB}·`);
  t = t.replace(/(\d)\s+(?=(руб|млн|млрд|тыс|мин|ч|дн)\b)/g, `$1${NB}`);
  return t;
};
const esc = s => typo(String(s)).replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
const money = n => n ? n.toLocaleString('ru-RU') + ' ₽' : '—';
const plural = (n, a, b, c) => { const m = n % 100, k = n % 10; return n + ' ' + (m > 10 && m < 20 ? c : k === 1 ? a : k > 1 && k < 5 ? b : c); };

/* ═══ Состояние ═══ */

let concept = 'flow';      // flow | inbox | packs | hub
let ab = 'a';              // a — панель, b — модалка
let role = 'owner';        // owner | acct — переключатель живёт в дашборде
let presetId = 'base';
let docs = [];
let doneTasks = new Set();
let points = 0;
let picked = new Set();    // отмеченные чекбоксами
let passed = new Set();    // документы, порученные бухгалтеру
const passedAt = new Map(); // id → дата поручения
/** Ответственный. Документы в Альфа-Бизнесе общие для компании, поэтому
 *  «поручить» — это не пересылка, а назначение ответственного. Если
 *  бухгалтер один, выбор исполнителя не показываем — поручаем сразу. */
const ACCOUNTANT = { name: 'Иванова М.', dat: 'Ивановой М.', full: 'Иванова Мария', fullDat: 'Ивановой Марии' };
let handDone = new Set();  // подключённое из «Пригодится бухгалтеру»
let handPassed = new Set();
let hasAcct = true;        // есть ли второй пользователь с правами бухгалтера
let inboxSel = null;       // выбранный документ в инбоксе
let inboxSeg = 'act';
let qi = 0;                // позиция в очереди
let viewer = null;         // { kind:'docs', cat, ids, i, step } | { kind:'task', id }
let opsDir = 'all', opsAcc = 'all';
let opsShut = new Set();   // свёрнутые дни ленты
let opsMini = false;
/* Лента операций развёрнута только в «Одном потоке», в остальных вариантах по умолчанию свёрнута — экономит место */
const opsDefault = () => { opsMini = concept !== 'flow'; opsShut = opsMini && typeof OPS !== 'undefined' ? new Set(OPS.map(o => o.d)) : new Set(); };       // лента свёрнута целиком: только шапка таблицы и строки дней
let opsSort = { key: 'date', dir: 'desc' };   // сортировка ленты операций

function loadPreset(id) {
  const p = PRESETS[id];
  docs = buildDocs(p.counts);
  doneTasks = new Set(TASKS.slice(0, p.done).map(t => t.id));
  points = p.done * POINTS.per;
  hasAcct = p.hasAcct !== false;
  picked.clear(); passed.clear(); handDone.clear(); handPassed.clear();
  inboxSel = null; inboxSeg = 'act'; qi = 0; viewer = null;
  if (!hasAcct && role === 'acct') role = 'owner';
}

/* ═══ Выборки ═══ */

/** Уровень категории зависит от роли: подписать может только владелец,
 *  поэтому у бухгалтера «Подписать» — это «ждёт других», а не его дело. */
const catLevel = cat => (cat.lv && cat.lv[role]) || cat.level;
const catTitle = cat => (catLevel(cat) === 'wait' && cat.waitTitle) ? cat.waitTitle : cat.title;

/** Переданный документ уходит из дел владельца в «ждёт других», а у
 *  бухгалтера, наоборот, встаёт в его дела. Один переход, зеркальный. */
/** Поручённый документ уходит из категорий в группу «Поручено…».
 *  Исключение у владельца: срок сегодня — такой документ остаётся наверху
 *  в своей категории с пометкой, иначе владелец потеряет его под чертой. */
const aside = d => passed.has(d.id) && (role === 'acct' || !d.hot);

const byCat = id => docs.filter(d => d.cat === id && !aside(d));
const count = id => byCat(id).length;
const passedDocs = () => docs.filter(d => passed.has(d.id));
const openTasks = () => TASKS.filter(t => !doneTasks.has(t.id) && t.roles.includes(role));
const levelCats = lv => CATS.filter(c => catLevel(c) === lv);
const levelDocs = lv => docs.filter(d => catLevel(CAT(d.cat)) === lv && !aside(d));
const actDocs = () => levelDocs('act').sort((a, b) => CAT(b.cat).weight - CAT(a.cat).weight);
const sumOf = list => list.reduce((s, d) => s + (d.sum || 0), 0);
const hotDocs = () => actDocs().filter(d => d.hot);
const canHand = d => role === 'owner' && hasAcct && CAT(d.cat).hand;

/** Прогресс до порога списания, а не «сколько заданий из семи». */
function payout() {
  const done = TASKS.filter(t => doneTasks.has(t.id)).length;
  const left = Math.max(0, Math.ceil((POINTS.threshold - points) / POINTS.per));
  return { done, left, ready: points >= POINTS.threshold, pct: Math.min(100, points / POINTS.threshold * 100) };
}

const openHand = () => HANDOFF.filter(h => !handDone.has(h.id) && !handPassed.has(h.id));

/* ═══ Действия ═══ */

/* Связанное задание — в уведомлении после завершённого действия, когда
   внимание свободно. Не внутри списка дел. */
function afterLink(catId) {
  if (role !== 'owner' || !catId) return null;
  const id = Object.keys(TASK_LINKS).find(k => TASK_LINKS[k].cat === catId);
  if (!id || doneTasks.has(id)) return null;
  const t = TASKS.find(x => x.id === id);
  return { task: id, label: t.title, points: t.points };
}

/* Вернуть / отозвать: документ возвращается в свою категорию со сроком */
let lastDone = null;
function recallDocs(ids, how) {
  const list = ids.map(id => docs.find(d => d.id === id)).filter(d => d && d.recall && d.prev);
  if (!list.length) return;
  list.forEach(d => { Object.assign(d, d.prev); delete d.prev; d.recall = false; });
  lastDone = null;
  toast(how === 'undo' ? `Возвращено: ${plural(list.length, 'документ', 'документа', 'документов')}`
                       : `Отозвано из банка: ${plural(list.length, 'документ', 'документа', 'документов')}`);
  render();
}

function doAction(ids, kind) {
  const list = ids.map(id => docs.find(d => d.id === id)).filter(Boolean);
  if (!list.length) return;
  const cat = CAT(list[0].cat);
  const toBank = kind !== 'reject' && ['sign', 'pay', 'send'].includes(cat.id);
  if (toBank) {
    // Не исчезает, а уходит в «У банка»: пока банк не исполнил — можно отозвать
    list.forEach(d => { d.prev = { cat: d.cat, hot: d.hot, due: d.due }; d.cat = 'bank'; d.hot = false; d.due = 'на исполнении в банке'; d.recall = true; });
  } else {
    docs = docs.filter(d => !ids.includes(d.id));
  }
  ids.forEach(id => { picked.delete(id); passed.delete(id); });
  lastDone = toBank ? ids.slice() : null;
  toast(kind === 'reject' ? `${plural(list.length, 'документ отклонён', 'документа отклонены', 'документов отклонено')}`
                          : `${plural(list.length, 'документ', 'документа', 'документов')} ${list.length === 1 ? cat.past : cat.past + 'ы'}`,
        afterLink(kind === 'reject' ? null : cat.id), toBank);

  // Очередь не закрывается после действия — показываем следующий.
  if (viewer && viewer.kind === 'docs') {
    viewer.ids = viewer.ids.filter(id => !ids.includes(id));
    if (!viewer.ids.length) viewer = null;
    else viewer.i = Math.min(viewer.i, viewer.ids.length - 1);
  }
  afterBatchChange(ids);
  if (inboxSel && ids.includes(inboxSel)) inboxSel = null;
  render();
}

/** Пачка пустеет — раскрытие и модалка закрываются сами, без лишнего клика. */
function afterBatchChange(ids) {
  ids.forEach(id => docOpen.delete(id));
  if (expanded && !byCat(expanded).length) expanded = null;
  if (viewer && viewer.kind === 'batch') {
    const left = viewer.passed ? passedDocs() : byCat(viewer.cat);
    if (!left.length) viewer = null;
  }
}

function finishTask(id) {
  if (doneTasks.has(id)) return;
  const from = points;
  doneTasks.add(id); points += POINTS.per; (window.boostDates ||= {})[id] = new Date().toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
  viewer = null;
  const p = payout();
  toast(p.ready
    ? `+${POINTS.per} баллов · ${points.toLocaleString('ru-RU')} ₽ можно вывести`
    : `+${POINTS.per} баллов · до вывода ${(POINTS.threshold - points).toLocaleString('ru-RU')} ₽`);
  if (concept === 'hub' && BOOSTS[id]) { boostJust = id; boostSel = id; }
  render();
  animatePoints(from, points);
  if (concept === 'hub' && BOOSTS[id]) boostFly(id);
}

/* Начисление: счётчик суммы бежит от старого значения к новому,
   кольцо дотягивается, над суммой всплывает «+500». Модалка закрывается
   первой, анимация стартует после неё — чтобы её было видно. */
function animatePoints(from, to) {
  const b = document.getElementById('bonus');
  if (!b || from === to) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sum = b.querySelector('.bonus-sum');
  const txt = sum && [...sum.childNodes].find(n => n.nodeType === 3);
  const ring = b.querySelector('.r-pt');
  const C = 2 * Math.PI * 52;
  const frac = v => Math.min(1, v / POINTS.threshold) * C;
  if (reduce) return;
  const delay = 250, dur = 1100;
  const ease = t => 1 - Math.pow(1 - t, 3);
  if (txt) txt.nodeValue = from.toLocaleString('ru-RU');
  if (ring) ring.setAttribute('stroke-dasharray', `${frac(from)} ${C}`);
  const t0 = performance.now() + delay;
  const step = now => {
    const k = Math.max(0, Math.min(1, (now - t0) / dur)), e = ease(k);
    const v = Math.round(from + (to - from) * e);
    if (txt) txt.nodeValue = v.toLocaleString('ru-RU');
    if (ring) ring.setAttribute('stroke-dasharray', `${frac(from) + (frac(to) - frac(from)) * e} ${C}`);
    if (k < 1) requestAnimationFrame(step);
    else sum?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.06)' }, { transform: 'scale(1)' }], { duration: 320, easing: 'ease-out' });
  };
  requestAnimationFrame(step);
  // Линия пути к выводу под каруселью заданий тоже дорастает
  const pct = v => Math.min(100, v / POINTS.threshold * 100) + '%';
  [...document.querySelectorAll('.qprog-bar i')].slice(Math.floor(from / POINTS.per), Math.floor(to / POINTS.per))
    .forEach((seg, k) => seg.animate([{ background: 'var(--fill)', transform: 'scaleY(.5)' }, { background: 'var(--violet)', transform: 'scaleY(1)' }],
      { duration: 420, delay: delay + 500 + k * 120, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' }));
  /* Монетки: вылетают из карточки задания и по дуге летят в сумму */
  if (sum) {
    const dst = sum.getBoundingClientRect();
    const src = (b.querySelector('.bonus-next') || b).getBoundingClientRect();
    const tx = dst.left + 24, ty = dst.top + dst.height / 2;
    for (let i = 0; i < 7; i++) {
      const c = document.createElement('span');
      c.className = 'pts-coin';
      c.innerHTML = icon('points', 20);
      const sx = src.left + src.width * (.2 + Math.random() * .6), sy = src.top + 16 + Math.random() * 24;
      c.style.left = sx + 'px'; c.style.top = sy + 'px';
      document.body.appendChild(c);
      const dx = tx - sx, dy = ty - sy, bend = (Math.random() - .5) * 80;
      c.animate([
        { transform: 'translate(-50%,-50%) scale(0)', opacity: 0 },
        { transform: `translate(calc(-50% + ${bend * .2}px), calc(-50% - 24px)) scale(1)`, opacity: 1, offset: .2 },
        { transform: `translate(calc(-50% + ${dx * .5 + bend}px), calc(-50% + ${dy * .5 - 30}px)) scale(1)`, opacity: 1, offset: .6 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.5)`, opacity: .2 }
      ], { duration: 800, delay: i * 70, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'both' }).onfinish = () => c.remove();
    }
  }
  if (sum) {
    const f = document.createElement('span');
    f.className = 'pts-float';
    f.innerHTML = `+${(to - from).toLocaleString('ru-RU')}${icon('points', 16)}`;
    const r = sum.getBoundingClientRect();
    f.style.left = r.left + 'px'; f.style.top = (r.top - 20) + 'px';
    document.body.appendChild(f);
    f.animate([
      { opacity: 0, transform: 'translateY(8px) scale(.8)' },
      { opacity: 1, transform: 'translateY(-4px) scale(1)', offset: .25 },
      { opacity: 1, transform: 'translateY(-12px) scale(1)', offset: .75 },
      { opacity: 0, transform: 'translateY(-20px) scale(1)' }
    ], { duration: 1600, delay, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' }).onfinish = () => f.remove();
  }
}

/** Передача бухгалтеру. Настоящая проблема владельца не в том, что он не
 *  знает про шаблоны платежей, а в том, что он смотрит на задачу, которую
 *  физически делает другой человек. Поэтому действие — не «подключить». */
function passDoc(ids) {
  const list = ids.map(id => docs.find(d => d.id === id)).filter(Boolean);
  if (!list.length) return;
  list.forEach(d => { passed.add(d.id); passedAt.set(d.id, '3 декабря 2026'); });
  picked.clear();
  toast(`${plural(list.length, 'документ поручен', 'документа поручено', 'документов поручено')} ${ACCOUNTANT.dat} · она получит уведомление`);
  if (viewer && viewer.kind === 'docs') {
    viewer.ids = viewer.ids.filter(id => !ids.includes(id));
    if (!viewer.ids.length) viewer = null;
    else viewer.i = Math.min(viewer.i, viewer.ids.length - 1);
  }
  afterBatchChange(ids);
  if (inboxSel && ids.includes(inboxSel)) inboxSel = null;
  render();
}

/** Вернуть себе: владелец передумал или стало срочно. */
function takeBack(ids) {
  const list = ids.filter(id => passed.has(id));
  if (!list.length) return;
  list.forEach(id => { passed.delete(id); passedAt.delete(id); docOpen.delete(id); });
  if (expanded === 'passed' && !passedDocs().length) expanded = null;
  toast(`${plural(list.length, 'документ возвращён', 'документа возвращено', 'документов возвращено')} вам`);
  render();
}

function handAct(id) {
  const h = HANDOFF.find(x => x.id === id);
  if (!h) return;
  if (h.mode === 'pass') { handPassed.add(id); toast(`Поручено ${ACCOUNTANT.dat}`); }
  else {
    handDone.add(id);
    points += h.points || 0;
    toast(h.points ? `Подключено · +${h.points} баллов` : 'Подключено');
  }
  render();
}

/* Иллюстрация действия: в «Центре» защита от блокировок — ноутбук с предупреждением (лендинг Альфы) */
const taskImg = t => concept === 'hub' && t.ill === 'shield' ? 'assets/boosts/ill-guard.png' : `assets/figma/task-${t.ill}.png`;
let tTimer;
function toast(text, link, undo) {
  const el = $('#toast');
  el.innerHTML = esc(text) + (undo ? `<button class="toast-undo" data-undo="1">Вернуть</button>` : '') + (link
    ? `<button class="toast-link" data-task="${link.task}">${icon('task', 16)}${esc(link.label)} <span class="qpts">+${link.points}${icon('points', 16)}</span></button>`
    : '');
  el.classList.add('on');
  clearTimeout(tTimer);
  tTimer = setTimeout(() => { el.classList.remove('on'); if (undo) lastDone = null; }, undo ? 10000 : link ? 6000 : 2600);
}

/** Срок документа. Срочный — компонентом Status из кита Альфы (та же плашка,
 *  что «Доступно к подключению» и статусы в ленте операций), остальные —
 *  обычным вторичным текстом. Своих стилей сроку не придумываем. */
const dueTag = d => d.hot
  ? `<span class="badge urgent">${esc(d.due)}</span>`
  : `<span class="due">${esc(d.due)}</span>`;

/* ═══ Открытие просмотра ═══ */

/* ═══ Раскрытие пачки документов ═══
   Было: строка «Подписать · 3» → окно со списком тех же трёх → карточка
   одного документа с листанием «1 из 3». Три уровня одного и того же,
   каждый переход уводит фокус, а листание не даёт сравнить пачку.

   Стало: клик по категории раскрывает её документы прямо под строкой.
   Получатель и сумма видны сразу, клик по документу раскрывает реквизиты.
   Галочки и одна кнопка «Подписать выбранные» с итоговой суммой.
   Вариант B — то же содержимое в модалке со своим скроллом.
   Листания по одному нет ни в одном варианте. */

let expanded = null;          // id раскрытой категории
const docOpen = new Set();    // документы с раскрытыми реквизитами
const isMobile = () => matchMedia('(max-width: 768px)').matches;

/* ═══ «Рекомендации» — последняя категория в списке дел ═════════════
   Объединение «Дел» и «Рекомендуем»: рекомендации живут в том же списке
   и раскрываются той же механикой. Внутри три вида записей, по ролям:
   задания за баллы, наблюдения по работе бухгалтера (владельцу) и
   продукты банка, полезные именно этой роли. */
const HAND_IC = { h1: 'import', h2: 'create', h3: 'getstmt', h4: 'send' };
/* 3D-иллюстрации подсказок по работе бухгалтера — того же рода, что у заданий:
   сразу видно, что это необязательное, полезное, а не документ */
const HAND_ART = { h1: 'assets/hand/import.png', h2: 'assets/hand/template.png', h3: 'assets/hand/statement.png', h4: 'assets/hand/send.png' };
const handAva = id => HAND_ART[id] ? `<img src="${HAND_ART[id]}" alt="">` : icon(HAND_IC[id] || 'user', 24);
/* Пока документ не выбран, панель справа — не пустая заглушка, а полезное
   для этого раздела: что ускорит подпись, оплату, отправку. Подсказка
   «выберите документ» — одной строкой сверху. */
const CAT_TIPS = {
  sign:  ['t1', 'h1'],
  pay:   ['t5', 't4', 't2'],
  send:  ['p0', 'h4'],
  draft: ['h2', 't2'],
  fix:   ['t1', 'h2'],
  rej:   ['t2', 't1'],
  bank:  ['t3', 't1'],
};
function tipLine(seg) {
  const id = (CAT_TIPS[seg] || []).find(k => recItems().all.some(x => x.id === k));
  const x = id && recItems().all.find(y => y.id === id);
  if (!x) return '';
  const attr = x.kind === 'task' ? `data-task="${x.id}"` : x.kind === 'hand' ? `data-hand="${x.id}"` : `data-prod="${esc(x.title)}"`;
  return `<button class="tip-line" ${attr}>${icon('task', 16)}<span>Ускорит раздел:</span><b>${esc(x.title)}</b>${x.points ? `<span class="qpts">+${x.points}${icon('points', 16)}</span>` : ''}${icon('chevron', 16)}</button>`;
}
function paneTips(seg) {
  const all = recItems().all;
  const prodsAcct = (BANNERS.acct || []).map((b, k) => ({ kind: 'prod', id: 'p' + k, img: `assets/${b.img}.png`, title: b.title, sub: b.text }));
  const pool = [...all, ...prodsAcct.filter(x => !all.some(y => y.title === x.title))];
  const items = (CAT_TIPS[seg] || []).map(id => pool.find(x => x.id === id)).filter(Boolean).slice(0, 3);
  const title = CAT(seg) ? catTitle(CAT(seg)) : '';
  return `
    <div class="pane-tips">
      ${items.length ? `
        <div class="pane-tips-h">${icon('task', 16)}Ускорит раздел «${esc(title)}»</div>
        ${items.map(recLine).join('')}` : ''}
    </div>`;
}

function recItems() {
  const owner = role === 'owner';
  const tasks = openTasks().map(t => ({ kind: 'task', id: t.id, img: `${taskImg(t)}`,
    title: t.title, sub: t.why, points: t.points, min: t.min }));
  const hand = owner && hasAcct ? openHand().map(h => ({ kind: 'hand', id: h.id, ic: HAND_IC[h.id], img: HAND_ART[h.id], title: h.title,
    sub: `${h.fact} · ${h.gain}`, points: h.points, mode: h.mode })) : [];
  // Продукты банка живут в баннерах и каталоге — в рабочем списке их не дублируем
  const prods = [];
  return { tasks, hand, prods, all: [...tasks, ...hand] };
}
function recRow() {
  const R = recItems(), n = R.all.length;
  if (!n) return '';
  const open = expanded === 'rec';
  const pts = [...R.tasks, ...R.hand].reduce((s, x) => s + (x.points || 0), 0);
  /* В закрытой строке — не счётчики, а одна самая уместная польза с причиной:
     сначала задание, у которого есть повод в делах или операциях. */
  const lead = R.tasks.find(x => TASK_LINKS[x.id]) || R.tasks[0] || R.hand[0] || R.prods[0];
  const why = lead && TASK_LINKS[lead.id]?.tag;
  const rest = n - 1;
  // Как остальные строки дел: два уровня текста (название · одно решение), справа пилюля баллов и шеврон
  const teaser = lead ? esc(lead.title) : '';
  const title = role === 'owner' ? 'Полезно для бизнеса' : 'Ускорить работу';
  const grp = (title, list) => list.length ? `<div class="rec-h">${title}</div>${list.map(recLine).join('')}` : '';
  return `
    <div class="jgroup jrec ${open ? 'open' : ''}">
    <button class="jrow" data-rec="1" aria-expanded="${open}">
      <span class="jrow-i rec-i">${icon('task', 24)}</span>
      <span><span class="t">${title}</span><span class="m rec-m">${teaser}</span></span>
      <span class="right">${lead?.points ? `<span class="qpts">+${lead.points}${icon('points', 16)}</span>` : ''}<span class="chev ${open ? 'open' : ''}">${icon('chevdown', 20)}</span></span>
    </button>
    ${open ? `<div class="rec-body">
      ${grp(role === 'owner' ? 'Полезно для бизнеса' : 'Ускорит работу', R.tasks)}
      ${grp('Ускорим ваши процессы', R.hand)}
      ${grp(role === 'owner' ? 'Продукты для бизнеса' : 'Сервисы для бухгалтера', R.prods)}
    </div>` : ''}
    </div>`;
}
function recLine(x) {
  const act = x.kind === 'task'
    ? `<span class="qpts">+${x.points}${icon('points', 16)}</span><button class="btn btn-sm btn-dark" data-task="${x.id}">Начать</button>`
    : x.kind === 'hand'
      ? `${x.points ? `<span class="qpts">+${x.points}${icon('points', 16)}</span>` : ''}<button class="btn btn-sm ${x.mode === 'pass' ? 'btn-fill' : 'btn-dark'}" data-hand="${x.id}">${x.mode === 'pass' ? 'Поручить' : 'Подключить'}</button>`
      : `<button class="btn btn-sm btn-fill" data-prod="${esc(x.title)}">Подробнее</button>`;
  return `
    <div class="rec-line">
      <span class="rec-ava">${x.img ? `<img src="${x.img}" alt="">` : icon(x.ic || 'user', 24)}</span>
      <span class="rec-b"><b>${esc(x.title)}</b><span>${esc(x.sub)}</span></span>
      <span class="rec-act">${x.kind === 'task' ? `<span class="rec-min">${x.min}${NB}мин</span>` : ''}${act}</span>
    </div>`;
}

function openCat(catId) {
  if (!byCat(catId).length) return;
  picked.clear(); docOpen.clear(); pageReset('batch');
  // A — раскрытие строки на всех экранах, включая мобильный.
  // B — модалка с пачкой: отдельная ветка для исследования.
  if (ab === 'b') {
    viewer = { kind: 'batch', cat: catId };
  } else {
    expanded = expanded === catId ? null : catId;
  }
  render();
}

function openDocs(ids, i = 0) {
  if (!ids.length) return;
  viewer = { kind: 'docs', cat: null, ids, i, step: 'doc' };
  render();
}

function openPassed() {
  if (!passedDocs().length) return;
  docOpen.clear(); picked.clear();
  if (ab === 'b') viewer = { kind: 'batch', cat: null, passed: true };
  else expanded = expanded === 'passed' ? null : 'passed';
  render();
}

function openTask(id) { viewer = { kind: 'task', id }; render(); }
function closeViewer() { viewer = null; render(); }

/* ═══════════════════════════════════════════════════════════════════
   Кирпичи разметки
   ═══════════════════════════════════════════════════════════════════ */

/** Сводка по категории: что именно, сколько и до когда. */
function catMeta(catId) {
  const list = byCat(catId);
  if (!list.length) return '';
  const s = sumOf(list);
  const parts = [plural(list.length, 'документ', 'документа', 'документов')];
  if (s) parts.push(money(s));
  parts.push(DUE[catId].text);
  // Переданное владельцем помечается прямо в строке, а не выносится во
  // второй блок: у записи должно быть ровно одно место на экране.
  const assigned = role === 'owner' ? list.filter(d => passed.has(d.id)).length : 0;
  if (assigned) parts.push(`${assigned} поручено ${ACCOUNTANT.dat}, срок сегодня`);
  // Через esc → типограф: разделители и предлоги не повисают на краю строки
  // Каждая часть целиком: «сегодня до 18:00» и «1 250 000 ₽» не рвутся,
  // перенос возможен только между частями, по разделителю.
  return `<span class="metal">${parts.map(x => `<span class="nw">${esc(x)}</span>`).join(`<i class="dot">${NB}· </i>`)}</span>`;
}

function catRow(cat, opts = {}) {
  const n = count(cat.id);
  const hot = n && DUE[cat.id].hot;
  const open = expanded === cat.id && n;
  return `
    <div class="jgroup ${open ? 'open' : ''}">
    <button class="jrow ${n ? '' : 'is-zero'}" ${n ? `data-cat="${cat.id}" aria-expanded="${!!open}"` : 'disabled'}>
      <span class="jrow-i ${hot ? 'hot' : ''}">${icon(cat.id, 24)}</span>
      <span>
        <span class="t">${esc(catTitle(cat))}</span>
        ${n ? `<span class="m">${catMeta(cat.id)}</span>` : ''}
      </span>
      <span class="right">
        <span class="pill ${hot ? 'hot' : n ? '' : 'zero'}">${n}</span>
        ${opts.chev !== false ? `<span class="chev ${open ? 'open' : ''} ${n ? '' : 'ghost'}" aria-hidden="${!n}">${icon('chevdown', 20)}</span>` : ''}
      </span>
    </button>
    ${open ? batchBody(byCat(cat.id), { catId: cat.id, mode: 'inline' }) : ''}
    </div>`;
}

/** Пачка документов. Одна разметка для раскрытия под строкой и для
 *  модалки. Шапка и строка подписи — вне скролла, поэтому при 50
 *  документах «выбрать все» и итоговая сумма всегда на виду. Сумма —
 *  в своей колонке и никогда не обрезается: это главное, что проверяет
 *  подписывающий. */
/* Тег-подсказка у документа: связанный продукт, только если есть реальный
   повод в самом документе. Один на пачку, только владельцу, пропадает
   после выполнения задания. Тултип — по наведению/фокусу, на тач — по тапу. */
let tipSeen = new Set();
function docTip(d, list) {
  if (concept === 'hub' || role !== 'owner' || !d.tip || doneTasks.has(d.tip.task)) return '';
  const first = list.find(x => x.tip && !doneTasks.has(x.tip.task));
  if (first !== d) return '';
  const t = TASKS.find(x => x.id === d.tip.task);
  return ` <span class="dtip ${tipSeen.has(d.tip.task) ? 'seen' : ''}" tabindex="0" role="button" data-dtip="${d.tip.task}" aria-label="${esc(d.tip.label)}: ${esc(d.tip.text)}">
    ${icon('task', 14)}<span class="dtip-l">${esc(d.tip.label)}</span><span class="dtip-pts">+${t.points}${icon('points', 14)}</span>
    <span class="dtip-pop" role="tooltip"><b class="dtip-h">${esc(t.title)}</b><span>${esc(d.tip.text)}</span>
      <span class="dtip-row"><span class="qpts">+${t.points}${icon('points', 16)}</span><span class="dtip-go" data-dtip-go="${d.tip.task}">Подключить${icon('chevron', 16)}</span></span></span>
  </span>`;
}

/* Колонка «Решения» в «Пакетах»: рекомендация вытекает из самого документа.
   У владельца — продукты и решения для бизнеса, у бухгалтера — то, что
   ускоряет его работу. Одинаковые решения в списке не повторяются. */
const proposed = new Set();
const REPEAT =/Ростелеком|Энергосбыт|Юнион Плей|Курьер Сервис/;
/* Каждое решение: иконка действия (что произойдёт), глагол для кнопки
   в модалке и пояснение. Иконки — только из Glyph кита. */
function docRec(d) {
  const p = packOf(d), owner = role === 'owner';
  const task = id => { const t = TASKS.find(x => x.id === id); return t && t.roles.includes(role) && !doneTasks.has(id) ? t : null; };
  const CHECK = { label: 'Проверить контрагента', why: 'новый получатель', ic: 'ShieldCheckmarkLine24Icon', tip: 'Проверить контрагента',
    verb: 'Проверить', next: 'Банк проверит статус компании, суды, долги и риски по 115-ФЗ. Отчёт придёт в уведомления, платёж это не задержит.' };
  if (owner) {
    if (d.fresh && d.sum > 500000 && task('t1')) return { label: 'Защитить от блокировок', why: 'крупный платёж новому получателю', task: 't1', pts: 500, ic: 'ShieldLine24Icon', tip: 'Подключить защиту · +500 баллов' };
    if (d.fresh) return CHECK;
    if (p === 'tax' && task('t5')) return { label: 'Налоговая копилка', why: 'деньги на налог отложатся заранее', task: 't5', pts: 500, ic: 'SafeBoxLine24Icon', tip: 'Подключить копилку · +500 баллов' };
    if (p === 'salary' && task('t6')) return { label: 'Зарплатный проект', why: 'выплаты одним реестром', task: 't6', pts: 500, ic: 'UsersLine24Icon', tip: 'Подключить зарплатный проект · +500 баллов' };
    if (p === 'self' && task('t4')) return { label: 'Переводить без комиссии', why: 'себе до 5 млн ₽ в месяц', task: 't4', pts: 500, ic: 'WalletArrowRightLine24Icon', tip: 'Подключить переводы без комиссии · +500 баллов' };
    if (p === 'credit') return { label: 'Автоплатёж', why: 'платёж по графику без подписи', ic: 'ClockRepeatCwLine24Icon', tip: 'Настроить автоплатёж',
      verb: 'Включить автоплатёж', next: 'Платёж по лизингу будет уходить сам в дату по графику. Сумму и дату можно поменять в любой момент.' };
    return null;
  }
  if (p === 'salary') return { label: 'Загрузить реестром из 1С', why: '14 строк не вводить вручную', ic: 'DocumentArrowDownLine24Icon', tip: 'Загрузить реестр из 1С',
    verb: 'Выбрать файл', next: 'Откроется импорт: выберите файл реестра, выгруженный из 1С. Строки проверятся автоматически.' };
  if (REPEAT.test(d.party)) return { label: 'Сделать шаблон', why: 'платите этому получателю каждый месяц', ic: 'DocumentTemplateLine24Icon', tip: 'Добавить в шаблоны',
    verb: 'Сохранить шаблон', next: 'Платёж сохранится в шаблоны: реквизиты и назначение подставятся сами, останется поменять сумму.' };
  if (p === 'credit') return { label: 'Автоплатёж по лизингу', why: 'подключает руководитель', up: true, ic: 'PaperAirplaneRightLine24Icon', tip: 'Отправить руководителю на рассмотрение',
    verb: 'Отправить руководителю', next: 'Руководитель увидит предложение у себя в делах и подключит автоплатёж в один клик.' };
  if (p === 'tax') return { label: 'Налоговая копилка', why: 'подключает руководитель', up: true, ic: 'PaperAirplaneRightLine24Icon', tip: 'Отправить руководителю на рассмотрение',
    verb: 'Отправить руководителю', next: 'Руководитель увидит предложение у себя в делах. Копилка будет откладывать процент с поступлений на налоги.' };
  if (d.fresh) return CHECK;
  if (p === 'docs') return { label: 'Отправить из 1С', why: 'без ручной загрузки файлов', ic: 'DocumentArrowRightLine24Icon', tip: 'Отправить из 1С без ручной загрузки',
    verb: 'Настроить обмен', next: 'Подключим обмен с 1С: такие документы будут уходить в банк из учётной системы, без выгрузки файлов.' };
  return null;
}
function applyRec(r) {
  if (r.task) return openTask(r.task);
  if (r.up) { proposed.add(r.label); render(); return toast(`${r.label}: отправлено руководителю на рассмотрение`); }
  return toast(`${r.label}: готово`);
}
/* Ячейка: название и причина всегда видны; кнопка-иконка — при наведении
   на строку (на тач-экранах всегда). Иконка = суть действия, подсказка —
   глагол. Кнопка выполняет действие сразу, клик по ячейке — модалка с
   пояснением и «Применить / Отмена» (страховка от случайного клика). */
function recCell(d, seen) {
  const r = docRec(d);
  if (!r || seen.has(r.label)) return '<span class="brow-rec"></span>';
  seen.add(r.label);
  const sent = r.up && proposed.has(r.label);
  const go = sent
    ? `<span class="rec-go done" aria-label="Отправлено руководителю">${icon('check', 20)}</span>`
    : `<button class="rec-go" data-tip="${esc(r.tip)}" aria-label="${esc(r.tip)}" data-rec-do="${d.id}">${icon(r.ic, 20)}</button>`;
  // Иконка и текст — одна сущность: общая подложка и ховер. Клик по иконке — действие сразу,
  // по остальной части блока — модалка с пояснением.
  return `<span class="brow-rec"><span class="rec-cell ${sent ? 'is-sent' : ''}" ${sent ? '' : `data-rec-open="${d.id}" role="button" tabindex="0"`}>
    ${go}
    <span class="rec-main">
      <span class="rec-t"><b>${esc(r.label)}</b>${r.pts ? `<span class="rec-pts">+${r.pts}${icon('points', 14)}</span>` : ''}</span>
      <span class="rec-why">${sent ? 'отправлено на рассмотрение' : esc(r.why)}</span>
    </span>
  </span></span>`;
}

/* Длинные списки: показываем порцию, остальное — «Показать ещё» и размер порции.
   Выбор «все» и итог считаются по всему списку, а не по видимой части. */
const PAGE = {};                       // ключ таблицы → { size, shown }
// Порция по умолчанию: на телефоне 5 (иначе длинная лента), на компьютере 10
const PAGE_DEF = () => matchMedia('(max-width: 768px)').matches ? 5 : 10;
const pg = k => PAGE[k] || (PAGE[k] = { size: PAGE_DEF(), shown: PAGE_DEF() });
const pageSlice = (k, list) => { const p = pg(k); return p.size === 0 ? list : list.slice(0, p.shown); };
const pageReset = k => { const p = pg(k); p.shown = p.size || PAGE_DEF(); };
function pagerBar(total, k = 'batch') {
  const p = pg(k);
  if (total <= Math.min(5, p.size || 5)) return '';
  const shown = p.size === 0 ? total : Math.min(p.shown, total), rest = total - shown;
  return `<div class="pager">
    <span class="pager-info">Показано ${shown} из ${total}</span>
    ${rest ? `<button class="btn btn-sm btn-fill" data-page-more="${k}">Показать ещё ${Math.min(p.size || rest, rest)}</button>` : ''}
    <span class="pager-size" role="group" aria-label="Сколько показывать">По
      ${[5, 10, 25, 50].map(n => `<button class="${p.size === n ? 'on' : ''}" data-page-size="${k}:${n}">${n}</button>`).join('')}
      <button class="${p.size === 0 ? 'on' : ''}" data-page-size="${k}:0">все</button>
    </span>
  </div>`;
}

function batchBody(list, { catId = null, mode = 'inline', passed: isPassed = false, recs = false, paged = true } = {}) {
  const full = list;
  if (paged) list = pageSlice('batch', list);
  const c = catId ? CAT(catId) : null;
  const seen = new Set();
  const sel = full.filter(d => picked.has(d.id));
  const allOn = sel.length === full.length && full.length > 0;
  const rows = list.map(d => {
    const open = docOpen.has(d.id);
    const dc = CAT(d.cat);
    return `
      <div class="brow ${open ? 'open' : ''} ${picked.has(d.id) ? 'on' : ''}">
        <div class="bgrid brow-main" data-doc-toggle="${d.id}">
          <label class="ck"><input type="checkbox" data-pick="${d.id}" ${picked.has(d.id) ? 'checked' : ''} aria-label="Выбрать ${esc(d.party)}"></label>
          <button class="brow-t" data-doc-toggle="${d.id}" aria-expanded="${open}">
            <b class="brow-pn"><span>${esc(d.party)}</span></b>
            <span>${esc(d.kind)} ${esc(d.num)} от ${esc(d.date)}${passed.has(d.id) && role === 'owner' && !isPassed ? esc(` · поручено ${ACCOUNTANT.dat}`) : ''}</span>${recs ? '' : (x => x ? `<span class="brow-tipline">${x}</span>` : '')(docTip(d, list))}
          </button>
          ${boostCell(d)}
          ${recs ? recCell(d, seen) : ''}
          <span class="brow-due">${dueTag(d)}</span>
          <span class="num"><b>${d.sum ? esc(money(d.sum)) : '—'}</b></span>
          <button class="brow-chev" data-doc-toggle="${d.id}" aria-label="Реквизиты">${icon('chevdown', 20)}</button>
        </div>
        ${recs ? '' : (x => x ? `<div class="brow-boost">${x}</div>` : '')(docTip(d, list))}
        ${open ? `
          <div class="brow-detail" data-detail="${d.id}" data-doc-toggle="${d.id}">
            ${d.note ? `<div class="note">${esc(d.note)}</div>` : ''}
            <!-- Реквизиты сгруппированы по смыслу, без сетки с пустыми ячейками:
                 ИНН и счёт — реквизиты получателя, одной строкой; дата — свойство
                 документа, она в подписи рядом с номером; назначение — абзац. -->
            ${d.inn !== '—' || d.acc !== '—' ? `
            <div class="req">
              ${d.inn !== '—' ? `<span><i>ИНН</i>${esc(d.inn)}</span>` : ''}
              ${d.acc !== '—' ? `<span><i>Счёт</i>${esc(d.acc)}</span>` : ''}
            </div>` : ''}
            <div class="purpose"><i>Назначение платежа</i>${esc(d.purpose)}</div>
            <div class="doc-acts">
              ${catLevel(dc) === 'act'
                ? `<button class="btn btn-sm ${d.hot ? 'btn-red' : 'btn-dark'}" data-do="${d.id}">${dc.act}</button>` : ''}
              ${passed.has(d.id) && role === 'owner'
                ? `<button class="btn btn-sm btn-fill" data-take-back="${d.id}">Вернуть себе</button>`
                : `${canHand(d) ? `<button class="btn btn-sm btn-fill" data-pass="${d.id}">Поручить бухгалтеру</button>` : ''}
              <button class="btn btn-sm btn-fill" data-reject="${d.id}">Отклонить</button>`}
            </div>
          </div>` : ''}
      </div>`;
  }).join('');

  const total = sel.length ? sel : full;
  const passFoot = isPassed && role === 'owner' ? `
    <div class="batch-foot">
      <span>Поручено ${esc(ACCOUNTANT.fullDat)} · она получила уведомление</span>
      <button class="btn btn-sm btn-fill" data-take-back="${sel.length ? sel.map(d => d.id).join(',') : list.map(d => d.id).join(',')}">${sel.length ? `Вернуть себе (${sel.length})` : 'Вернуть себе все'}</button>
    </div>` : '';
  const foot = isPassed ? passFoot : c && catLevel(c) === 'act' ? `
    <div class="batch-foot">
      <span>${sel.length
        ? `Выбрано ${plural(sel.length, 'документ', 'документа', 'документов')}${sumOf(sel) ? ` на&nbsp;<b>${esc(money(sumOf(sel)))}</b>` : ''}`
        : `${plural(full.length, 'документ', 'документа', 'документов')}${sumOf(full) ? ` на&nbsp;<b>${esc(money(sumOf(full)))}</b>` : ''}`}</span>
      ${canHand(list[0]) ? `<button class="btn btn-sm btn-fill bf-sec" data-pass-bulk="${c.id}" title="Поручить бухгалтеру" aria-label="Поручить бухгалтеру">${icon('user', 16)}<span class="bf-long">Поручить бухгалтеру${sel.length ? ` (${sel.length})` : ''}</span><span class="bf-short">Поручить</span></button>` : ''}
      ${total.length > 1 ? `<button class="btn btn-sm btn-fill bf-sec" data-review="${total.map(d => d.id).join(',')}" title="Проверить по одному" aria-label="Проверить по одному" class-hint="1">${icon('eye', 16)}<span class="bf-long">Проверить по одному</span><span class="bf-short">По одному</span></button>` : ''}
      <button class="btn btn-sm btn-red" data-bulk="${c.id}" ${paged && !sel.length ? `data-ids="${full.map(d => d.id).join(',')}"` : ''}>${sel.length ? `${c.act} выбранные (${sel.length})` : `${c.act} все (${total.length})`}</button>
    </div>` : '';

  // В раскрытии итог и кнопка стоят на серой подложке группы, а не внутри
  // белого списка: они относятся ко всей сущности «Подписать», белая
  // карточка — только перечень документов. В модалке итог остаётся внизу окна.
  return `
    <div class="batch ${mode} ${recs ? 'with-recs' : ''} ${paged ? 'paged' : ''}">
      <div class="bgrid batch-head">
        <label class="ck"><input type="checkbox" data-pick-all="${catId || 'passed'}" ${allOn ? 'checked' : ''} aria-label="Выбрать все"></label>
        <span>Получатель</span>${concept === 'hub' ? '<span class="col-bst">Бусты</span>' : ''}${recs ? `<span class="col-rec">${role === 'owner' ? 'Полезно для бизнеса' : 'Ускорить работу'}</span>` : ''}<span class="col-due">Срок</span><span class="num">Сумма</span><span></span>
      </div>
      <div class="batch-rows">${rows}</div>
      ${paged ? pagerBar(full.length, 'batch') : ''}
      ${mode === 'modal' ? foot : ''}
    </div>
    ${mode === 'inline' ? foot : ''}`;
}

/** Справочные категории: компактный чипс, а не полноразмерная строка.
 *  Они ничего не требуют, и давать им такой же вес, как «Подписать», —
 *  значит врать про иерархию. Отдельный компонент честнее, чем та же
 *  строка, свёрстанная в две колонки. */
function chipRow(cat) {
  const n = count(cat.id);
  return n
    ? `<button class="chip" data-cat="${cat.id}">${esc(catTitle(cat))}<span class="pill">${n}</span></button>`
    : `<span class="chip is-zero">${esc(catTitle(cat))}<span class="pill zero">0</span></span>`;
}

/** Поручённое бухгалтеру. У владельца — под чертой, рядом с «В работе у
 *  банка»: это ждёт другого человека. У бухгалтера — первой строкой его
 *  списка «Поручено вам». Раскрывается так же, как любая категория. */
function passRow() {
  const list = passedDocs().filter(d => !(role === 'owner' && d.hot));
  if (!list.length || !hasAcct) return '';
  const open = expanded === 'passed';
  const owner = role === 'owner';
  const meta = [plural(list.length, 'документ', 'документа', 'документов')];
  if (sumOf(list)) meta.push(money(sumOf(list)));
  meta.push(owner ? `${ACCOUNTANT.name} · с ${passedAt.get(list[0].id) || '3 декабря 2026'}` : 'от владельца');
  return `
    <div class="jgroup ${open ? 'open' : ''}">
    <button class="jrow" data-passed="1" aria-expanded="${open}">
      <span class="jrow-i ${owner ? '' : 'hot'}">${icon('user', 24)}</span>
      <span>
        <span class="t">${owner ? 'Поручено бухгалтеру' : 'Поручено вам'}</span>
        <span class="m">${meta.map(x => `<span class="nw">${esc(x)}</span>`).join(`<i class="dot">${NB}· </i>`)}</span>
      </span>
      <span class="right"><span class="pill ${owner ? '' : 'hot'}">${list.length}</span><span class="chev ${open ? 'open' : ''}">${icon('chevdown', 20)}</span></span>
    </button>
    ${open ? batchBody(list, { mode: 'inline', passed: true }) : ''}
    </div>`;
}

function taskCard(t) {
  const isDone = doneTasks.has(t.id);
  return `
    <button class="task ${isDone ? 'done' : ''}" data-task="${t.id}">
      <b>${esc(t.title)}</b>
      <span class="foot">
        ${isDone ? `<span class="chip-points" style="color:var(--green)">Выполнено</span>`
                 : `<span class="qpts">+${t.points}${icon('points', 16)}</span><span class="chip-min">${t.min} мин</span>`}
      </span>
      <img src="${taskImg(t)}" alt="">
    </button>`;
}

const roleTasks = () => TASKS.filter(t => t.roles.includes(role));

function allTasksCard() {
  const p = payout();
  return `
    <button class="task task-all" data-task-all="1">
      <b>${p.ready ? 'Баллы можно вывести' : 'Все решения'}</b>
      <span class="chev">${icon('chevron', 20)}</span>
      <span class="all-foot">
        <span class="barline"><i style="width:${p.pct}%"></i></span>
        <span class="chip-min">${points.toLocaleString('ru-RU')} из ${POINTS.threshold.toLocaleString('ru-RU')} ₽</span>
      </span>
      <img src="assets/figma/task-all.png" alt="">
    </button>`;
}

/** Секция: заголовок снаружи белой карточки, на фоне страницы. */
/* Вкладки главной: «Дела в работе» · «Сводка» · «Мультибанк» — на месте прежних
   «Рекомендуем · Сводка · Мультибанк» из оригинала. «Дела» открыты по умолчанию,
   на вкладке — красный счётчик срочного, чтобы его было видно из любой вкладки. */
let homeTab = 'cases';
function homeTabs() {
  const hot = hotDocs().length;
  const t = (id, label, extra = '') => `<button role="tab" aria-selected="${homeTab === id}" class="htab ${homeTab === id ? 'on' : ''}" data-home-tab="${id}">${label}${extra}</button>`;
  // «Сводка» и «Мультибанк» — разделы банка, их содержимое мы не видели и не придумываем:
  // в прототипе это только обозначение соседних вкладок, без перехода
  const ext = label => `<span class="htab ext" role="tab" aria-disabled="true" title="Раздел банка — в прототипе не показан">${label}</span>`;
  return `<span class="htabs" role="tablist" aria-label="Разделы главной">${t('cases', 'Дела в работе', hot ? `<span class="htab-n">${hot}</span>` : '')}${ext('Сводка')}${ext('Мультибанк')}</span>`;
}
function homeStub() {
  if (homeTab === 'summary') {
    const inS = OPS.filter(o => o.t === 'in').reduce((n, o) => n + o.sum, 0), outS = OPS.filter(o => o.t === 'out').reduce((n, o) => n + o.sum, 0);
    return `<div class="sec"><div class="sec-head">${homeTabs()}</div><div class="card stub">
      <div class="stub-kpis">
        <div><span>Поступления за декабрь</span><b class="in">+${esc(money(inS))}</b></div>
        <div><span>Списания за декабрь</span><b>−${esc(money(outS))}</b></div>
        <div><span>Ждут подписи</span><b>${esc(money(sumOf(actDocs())))}</b></div>
      </div>
      <p class="stub-note">Раздел «Сводка» — аналитика бизнеса из продукта банка. В прототипе показан только его вход: задача — объединение дел и рекомендаций.</p>
    </div></div>`;
  }
  return `<div class="sec"><div class="sec-head">${homeTabs()}</div><div class="card stub">
    ${emptyState({ title: 'Счета в других банках — здесь', text: 'Мультибанк показывает остатки и движение по счетам компании в других банках в одном окне.' })}
    <div class="stub-acts"><button class="btn btn-dark">Подключить банк</button></div>
  </div></div>`;
}

function sec(title, sub, right, body) {
  return `
    <div class="sec">
      <div class="sec-head">
        <h2>${title === 'Дела в работе' ? homeTabs() : title}</h2>
        ${sub && title !== 'Дела в работе' ? `<span class="sub">${sub}</span>` : ''}
        ${right ? `<span class="right">${right}</span>` : ''}
      </div>
      ${body}
    </div>`;
}

/** Прогресс до порога списания. «0/7» ничего не говорит о деньгах: балл
 *  равен рублю, списать можно от 3000 — значит порог проходится на шестом
 *  задании, и показывать надо расстояние до выплаты. */
function payoutHead() {
  const p = payout();
  return `
    <span class="prog payout ${p.ready ? 'ready' : ''}">
      <span class="bar"><i style="width:${p.pct}%"></i></span>
      <span class="payout-t">${p.ready
        ? `<b>${points.toLocaleString('ru-RU')} ₽ можно вывести</b>`
        // Раньше было «ещё 6 заданий» рядом с каруселью из семи — читалось
        // как ошибка в счёте. Теперь прямо сказано, что это порог вывода,
        // и отдельно — сколько заданий всего выполнено.
        // Деньги и порог показываем в одном месте — в виджете баллов наверху
        : `${p.done} из ${TASKS.length} выполнено`}</span>
    </span>`;
}

function growBlock() {
  const open = openTasks();
  const p = payout();

  // У бухгалтера та же колода, только с его заданиями (фильтр по роли — в openTasks)

  /* Колода: карточки чуть заходят друг на друга, цвет наливается от
     лавандового к фиолетовому баллов — путь к выводу. Под колодой —
     тонкая линия того же градиента, она приходит к точке «Вывод». */
  const n = open.length;
  // Задания, связанные с делами и операциями, — первыми
  const linked = t => TASK_LINKS[t.id] ? 0 : 1;
  const deck = [...open].sort((a, b) => linked(a) - linked(b)).map((t, i) => {
    const k = n > 1 ? i / (n - 1) : 0;
    const why = TASK_LINKS[t.id]?.tag;
    return `
      <button class="qcard ${k > .5 ? 'dark' : ''}" data-task="${t.id}" style="--k:${k.toFixed(3)};--i:${n - i}">
        ${why ? `<span class="qwhy">${esc(why)}</span>` : ''}
        <b>${esc(t.title)}</b>
        <img class="qcoin" src="assets/loyalty/coin-a.png" alt=""><span class="qshine" aria-hidden="true"></span><span class="qfoot"><span class="qpts">+${t.points}${icon('points', 16)}</span><span class="qmin">${t.min}${NB}мин</span></span>
        <img src="${taskImg(t)}" alt="">
      </button>`;
  }).join('');
  const body = n
    ? `<div class="quest">
        ${concept === 'hub' && n > 2 ? `<div class="tasks qdeck" data-n="${n}">${deck}${deck}${deck}</div>` : `<div class="tasks qdeck flat" data-n="1">${deck}</div>`}
        <div class="qprog" role="progressbar" aria-valuenow="${points}" aria-valuemax="${POINTS.threshold}">
          <span class="qprog-t">${p.ready ? `<b>${points.toLocaleString('ru-RU')}${NB}₽ можно вывести</b>` : `Ещё <b>${(POINTS.threshold - points).toLocaleString('ru-RU')}${NB}₽</b> до${NB}вывода баллов`}</span>
          <span class="qprog-bar">${Array.from({ length: POINTS.threshold / POINTS.per }, (_, i) => `<i class="${i < Math.floor(points / POINTS.per) ? 'on' : ''}"></i>`).join('')}</span>
          <span class="qprog-v">${points.toLocaleString('ru-RU')} из ${POINTS.threshold.toLocaleString('ru-RU')}${icon('points', 16)}</span>
        </div>
      </div>`
    : `<div class="qdone">
        <div class="qdone-b">
          <span class="qdone-k">${icon('task', 16)}Альфа-Выгодно</span>
          <b>${role === 'owner' ? 'Всё полезное подключено' : 'Работа уже ускорена'}</b>
          <span>Баллы продолжают начисляться за${NB}операции по${NB}счёту</span>
          <span class="qdone-sum">${points.toLocaleString('ru-RU')}${icon('points', 20)}<i>на${NB}бонусном счёте</i></span>
        </div>
        <img class="qdone-coin" src="assets/loyalty/coin-a.png" alt="">
        <img class="qdone-lv" src="assets/loyalty/check.png" alt="">
      </div>`;

  if (concept === 'hub') return sec(`<span class="sec-ic">${icon('task', 24)}</span>Бизнес-бусты`, '',
    `<span class="sec-btns"><button class="btn btn-sm btn-fill sec-btn" data-league-go="1">Лига бустов${icon('chevron', 16)}</button><button class="btn btn-sm btn-fill sec-btn" data-boosts="1">Прокачка бизнеса${icon('chevron', 16)}</button></span>`, body);
  return sec(`<span class="sec-ic">${icon('task', 24)}</span>${role === 'owner' ? 'Полезно для бизнеса' : 'Ускорить работу'}`, '',
    `<button class="btn btn-sm btn-fill sec-btn" data-task-all="1">Все возможности${icon('chevron', 16)}</button>`, body);
}

/* ═══════════════════════════════════════════════════════════════════
   «Пригодится бухгалтеру» — элемент фиолетовой зоны
   ═══════════════════════════════════════════════════════════════════ */

function handRow(h) {
  const isPass = h.mode === 'pass';
  return `
    <div class="hrow">
      <span class="rec-ava">${handAva(h.id)}</span>
      <span class="hrow-b">
        <b>${esc(h.title)}</b>
        <span class="fact">${esc(h.fact)}</span>
        <span class="gain">${esc(h.gain)}</span>
      </span>
      <span class="right">
        ${h.points ? `<span class="qpts">+${h.points}${icon('points', 16)}</span>` : ''}
        <button class="btn btn-sm ${isPass ? 'btn-fill' : 'btn-dark'}" data-hand="${h.id}">
          ${isPass ? 'Поручить' : 'Подключить'}
        </button>
      </span>
    </div>`;
}

/** Блок живёт в фиолетовой зоне и закрывает разрыв «решает владелец —
 *  выгоду получает бухгалтер». Польза подтверждена наблюдением из данных,
 *  а не обещанием «ускорит процессы». */
function handBlock() {
  // Бухгалтеру адресованы только переданные инструменты. Переданные
  // документы здесь НЕ дублируются: они уже стоят в его делах, в своей
  // категории, и помечены «от владельца» в самой строке. Второй блок с
  // теми же записями — ровно тот рассинхрон внимания, против которого
  // построен весь раздел.
  if (role === 'acct') {
    if (!handPassed.size) return '';
    return sec('Передал владелец', 'инструменты для вашей работы', '', `
      <div class="card hand">
        ${[...handPassed].map(id => {
          const h = HANDOFF.find(x => x.id === id);
          return `<div class="hrow"><span class="rec-ava">${handAva(h.id)}</span><span class="hrow-b"><b>${esc(h.title)}</b><span class="gain">${esc(h.gain)}</span></span>
            <span class="right"><span class="due">подключено владельцем</span></span></div>`;
        }).join('')}
      </div>`);
  }

  const open = openHand();

  // Бухгалтера в компании нет: передавать некому, остаётся подключение
  // для себя. Это известно из состава доступов, а не угадано.
  if (!hasAcct) {
    const mine = HANDOFF.filter(h => h.mode === 'connect' && !handDone.has(h.id));
    if (!mine.length) return '';
    return sec('Ускорить рутину', 'бухгалтера в компании нет — делаете вы', '', `
      <div class="card hand">${mine.map(handRow).join('')}</div>`);
  }

  if (!open.length) return sec('Ускорим ваши процессы', 'всё подключено или поручено', '', `
    <div class="card hand"><div class="empty" style="padding:24px">
      <img class="empty-ill" src="assets/empty/routine-done.png" alt=""><b>Рутина разгружена</b>
      <span>Всё, что мы заметили, передано или подключено. Как появится новая рутина — покажем здесь.</span>
    </div></div>`);

  // Блок сворачивается в фиолетовую полоску Альфа-Выгодно: название, сколько
  // наблюдений и баллов — и шеврон «развернуть». Состояние помнится.
  const pts = open.reduce((n, h) => n + (h.points || 0), 0);
  const n = plural(open.length, 'наблюдение', 'наблюдения', 'наблюдений');
  const fold = `<button class="ops-fold ${handFold ? '' : 'open'}" data-hand-fold="1" aria-expanded="${!handFold}">${handFold ? 'Развернуть' : 'Свернуть'}${icon('chevdown', 20)}</button>`;
  // Свёрнутый — заголовок уезжает внутрь полоски, без повтора над ней
  // Одна сущность: фиолетовая панель Альфа-Выгодно. Свёрнута — только шапка-полоска,
  // развёрнута — та же шапка, под ней список на белой карточке внутри панели.
  const head = `<button class="hand-strip" data-hand-fold="1" aria-expanded="${!handFold}">
      ${icon('task', 20)}<span class="hs-b"><b>${'Ускорим ваши процессы'}</b><span>${esc(n)} из ваших операций</span></span>
      <img class="hs-bolt" src="assets/banners/speed-bolt.png" alt="" aria-hidden="true">
      ${pts ? `<span class="hs-pts">до +${pts}${icon('points', 16)}</span>` : ''}
      <span class="hs-go ${handFold ? '' : 'up'}" title="${handFold ? 'Развернуть' : 'Свернуть'}">${icon('chevdown', 20)}</span></button>`;
  return `<div class="sec sec-strip hand-panel ${handFold ? 'folded' : 'open'}">${head}${handFold ? '' : `<div class="card hand">${open.map(handRow).join('')}</div>`}</div>`;
}
let handFold = false;
/* Две монеты из нашей 3D-модели (coin3d.js): «А» и «₽». Кадры снимаются
   один раз и кешируются; пока модуль не загрузился — без монет. */
let coinShots = null;
function coinPair() {
  if (!coinShots && window.CoinGL?.snap) {
    const st = CoinGL.state();
    coinShots = { a: CoinGL.snap(0, 0, { edge: 0x6F62F0, metal: 0x7B6EF6, sun: true, upright: true, light: 0xC9C2FF }), r: CoinGL.snap(Math.PI, 0, { edge: 0xD62A1E, metal: 0xE0301F, sun: true, upright: true, light: 0xFFC2B8 }) };   // лежат, лицом вверх, изометрия   // лицом вверх, «к солнцу»   // почти анфас, чуть налево и снизу; ребро в цвет стороны, блеск
    if (st.connected) CoinGL.snap(st.angle, 0);
  }
  return coinShots ? `<span class="hs-coins" aria-hidden="true"><img class="c-a" src="${coinShots.a}" alt=""><img class="c-r" src="${coinShots.r}" alt=""></span>` : '';
}

/* ═══ Порядок «Дел в работе» — решение пользователя, не менять ═══
   Сверху то, что требует действия, ниже менее важное, под чертой —
   то, что сейчас не требует действия от вас. Без подзаголовков уровней. */
const CASE_ORDER = ['sign', 'pay', 'send', 'draft', 'fix', 'rej'];

/** Список дел: шесть категорий по приоритету, черта, ниже — ждущее других
 *  («В работе у банка»; у бухгалтера сюда же уходит «Ждёт подписи
 *  владельца» и переданное). Используется во всех концепциях. */
/* ═══ Связь заданий с делами ═══════════════════════════════════════
   Задание показывается, когда его подсказывает то, что человек уже делает.
   cat — категория дел, под которой стоит подсказка (не больше одной на
   список); ops — операция из ленты, на которую ссылается причина в колоде. */
const TASK_LINKS = {
  t1: { cat: 'sign', why: 'Крупные платежи новым получателям банк проверяет чаще', tag: 'из ваших дел' },
  t5: { tag: 'платёж в ФНС 02.12.2026' },
  t6: { tag: 'выплата зарплаты 01.12.2026' },
};
let hintShut = new Set();
function caseHint(catId) {
  if (role !== 'owner') return '';
  const id = Object.keys(TASK_LINKS).find(k => TASK_LINKS[k].cat === catId);
  if (!id || doneTasks.has(id) || hintShut.has(id)) return '';
  if (!docs.some(d => d.cat === catId && !aside(d))) return '';
  const t = TASKS.find(x => x.id === id), L = TASK_LINKS[id];
  return `
    <div class="case-hint">
      <span class="case-hint-i">${icon('task', 16)}</span>
      <span class="case-hint-t"><span>${esc(L.why)}</span>
        <button class="case-hint-a" data-task="${id}">${esc(t.title)} <span class="qpts">+${t.points}${icon('points', 16)}</span></button></span>
      <button class="case-hint-x" data-hint-shut="${id}" aria-label="Скрыть подсказку">${icon('cross', 16)}</button>
    </div>`;
}

function caseList() {
  const all = CASE_ORDER.map(CAT);
  const above = all.filter(c => catLevel(c) !== 'wait');
  const below = [...all.filter(c => catLevel(c) === 'wait'), CAT('bank')];
  const owner = role === 'owner';
  const bar = searchBar();
  if (ab === 'c') return bar + caseTable() + `<div class="case-sep" role="separator"></div>` + recRow();
  if (searchActive()) return bar + searchResults();
  return `
    ${bar}
    ${owner ? '' : passRow()}
    ${above.map(c => catRow(c)).join('')}
    <div class="case-sep" role="separator"></div>
    ${below.map(c => catRow(c)).join('')}
    ${owner ? passRow() : ''}
    ${(r => r ? `<div class="case-sep" role="separator"></div>${r}` : '')(recRow())}`;
}

/* ═══════════════════════════════════════════════════════════════════
   Вариант C — таблица всех дел (гипотеза для исследования)
   Для массовой работы: бухгалтер, аврал. Колонки: действие · получатель
   (ИНН мелко второй строкой) · назначение в одну строку · срок · сумма.
   Счёт и полное назначение — при раскрытии строки. Вкладки по действию
   в том же порядке приоритетов, сортировка по сроку и сумме, до 10 строк
   и «Показать ещё». Доступен в «Одном потоке» и «Сводке».
   ═══════════════════════════════════════════════════════════════════ */
let tblTab = 'all';
let tblSort = { key: 'due', dir: 1 };
let tblLimit = 10;
const TBL_ORDER = [...CASE_ORDER, 'bank'];

function tblRows() {
  let list = (searchActive() ? searchHits() : docs.filter(d => !aside(d)));
  if (tblTab !== 'all') list = list.filter(d => d.cat === tblTab);
  const rank = d => (d.hot ? 0 : 1) * 100 + TBL_ORDER.indexOf(d.cat);
  const k = tblSort.key, dir = tblSort.dir;
  return list.slice().sort((a, b) => k === 'sum' ? (a.sum - b.sum) * dir : (rank(a) - rank(b)) * dir);
}

function caseTable() {
  const pool = searchActive() ? searchHits() : docs.filter(d => !aside(d));
  const tabs = [['all', 'Все', pool.length], ...TBL_ORDER.map(id => [id, catTitle(CAT(id)), pool.filter(d => d.cat === id).length])];
  const rows = tblRows();
  const shown = pageSlice('tbl', rows);
  const sel = docs.filter(d => picked.has(d.id));
  const sortH = (key, label) => `<button class="th-btn ${tblSort.key === key ? 'on' : ''}" data-tsort="${key}">${label}<span class="th-sort ${tblSort.key === key && tblSort.dir < 0 ? 'desc' : ''}">${icon('sort', 16)}</span></button>`;

  const body = shown.map(d => {
    const c = CAT(d.cat), open = docOpen.has(d.id);
    return `
      <div class="trow ${open ? 'open' : ''} ${picked.has(d.id) ? 'on' : ''}">
        <div class="tgrid">
          <label class="ck"><input type="checkbox" data-pick="${d.id}" ${picked.has(d.id) ? 'checked' : ''} aria-label="Выбрать"></label>
          <span class="t-act">${esc(catTitle(c))}</span>
          <button class="t-party" data-doc-toggle="${d.id}"><b>${esc(d.party)}</b><span>${d.inn !== '—' ? 'ИНН ' + esc(d.inn) : esc(d.kind)}</span></button>
          <span class="t-purpose" title="${esc(d.purpose)}">${esc(d.purpose)}</span>
          <span class="t-due">${dueTag(d)}</span>
          <span class="num"><b>${d.sum ? esc(money(d.sum)) : '—'}</b></span>
          <button class="brow-chev" data-doc-toggle="${d.id}" aria-label="Реквизиты">${icon('chevdown', 20)}</button>
        </div>
        ${open ? `
          <div class="t-detail" data-detail="${d.id}">
            ${d.note ? `<div class="note">${esc(d.note)}</div>` : ''}
            <div class="req"><span><i>${esc(d.kind)}</i>${esc(d.num)} от ${esc(d.date)}</span>${d.acc !== '—' ? `<span><i>Счёт</i>${esc(d.acc)}</span>` : ''}</div>
            <div class="purpose"><i>Назначение платежа</i>${esc(d.purpose)}</div>
            <div class="doc-acts">
              ${catLevel(c) === 'act' ? `<button class="btn btn-sm ${d.hot ? 'btn-red' : 'btn-dark'}" data-do="${d.id}">${c.act}</button>` : ''}
              ${canHand(d) ? `<button class="btn btn-sm btn-fill" data-pass="${d.id}">Поручить бухгалтеру</button>` : ''}
              <button class="btn btn-sm btn-fill" data-reject="${d.id}">Отклонить</button>
            </div>
          </div>` : ''}
      </div>`;
  }).join('');

  // Массовые действия по типу: выбраны документы разных действий — кнопка на каждое
  const byAct = TBL_ORDER.map(id => [CAT(id), sel.filter(d => d.cat === id)]).filter(([c, l]) => l.length && catLevel(c) === 'act');
  const foot = sel.length ? `
    <div class="t-foot">
      <span>Выбрано ${esc(plural(sel.length, 'документ', 'документа', 'документов'))} на${NB}<b>${esc(money(sumOf(sel)))}</b></span>
      <button class="btn btn-sm btn-fill" data-clear="1">Снять</button>
      ${byAct.map(([c, l]) => `<button class="btn btn-sm btn-red" data-tbulk="${c.id}">${c.act} (${l.length})</button>`).join('')}
    </div>` : '';

  return `
    <div class="tabs tabs-sm t-tabs" role="tablist">
      ${tabs.map(([id, t, n]) => `<button role="tab" class="${tblTab === id ? 'on' : ''}" data-ttab="${id}" ${n || id === 'all' ? '' : 'disabled'}>${esc(t)}<span class="cnt">${n}</span></button>`).join('')}
    </div>
    <div class="ctable">
      <div class="tgrid t-head">
        <label class="ck"><input type="checkbox" data-pick-all="tbl" ${shown.length && shown.every(d => picked.has(d.id)) ? 'checked' : ''} aria-label="Выбрать все"></label>
        <span>Действие</span><span>Получатель</span><span>Назначение</span>
        ${sortH('due', 'Срок')}
        <span class="num">${sortH('sum', 'Сумма')}</span><span></span>
      </div>
      ${rows.length ? body : `<div class="empty case-empty"><b>Документов нет</b><span>В этой вкладке пусто.</span></div>`}
      ${pagerBar(rows.length, 'tbl')}
    </div>
    ${foot}`;
}

/* ═══ Поиск по делам ═══
   Человек ищет по тому, что запомнил, а не по реквизитам:
   — название по любой части, без «ООО/ИП/ПАО», кавычек, регистра, ё/е;
   — сумму как запомнилась: «245000», «245 000», «245к», «245 тыс»
     (с «к»/«тыс» — примерно, ±5 %: «двести сорок пять тысяч» — это около);
   — слова из назначения: «аренда», «связь», «доставка».
   ИНН и номер тоже находятся, если вставить из буфера, но в подсказке
   поля их нет — наизусть их никто не помнит. */
let caseQ = '';
let caseHot = false;      // быстрый фильтр «Срок сегодня»
let caseMine = false;     // «Поручено бухгалтеру» (у владельца)
let casePeriod = null;    // горизонт срока: 'day' | 'week' | 'month' — один из
let caseBig = false;      // (снят) крупные — заменён сортировкой по сумме
let caseKind = null;      // по смыслу платежа: 'duty' — налоги и зарплата, 'fresh' — новые получатели
let listSort = 'due';     // сортировка очереди: 'due' | 'sum'
const isDuty = d => /ФНС|УФК|казначейств/i.test(d.party) || /налог|взнос|заработн|зарплат|реестр/i.test(d.purpose || '');
const TODAY = '20261203';
const dueKey = d => { const m = /(\d{2})\.(\d{2})\.(\d{4})/.exec(d.due || ''); return d.hot ? TODAY : m ? m[3] + m[2] + m[1] : '99999999'; };
/** Фильтры без текста запроса — применяются и к вкладкам, и к спискам */
const PERIOD_END = { day: '20261203', week: '20261210', month: '20270102' };   // сегодня + 0 / 7 / 30 дней
const docFilter = d => (!casePeriod || dueKey(d) <= PERIOD_END[casePeriod]) && (caseKind !== 'duty' || isDuty(d)) && (caseKind !== 'fresh' || d.fresh) && (!caseMine || passed.has(d.id));
const filtersOn = () => !!casePeriod || !!caseKind || caseMine;

const LEGAL = /\b(ооо|оао|зао|пао|ао|ип|нко|гк)\b/g;
const normText = s => String(s).toLowerCase().replace(/ё/g, 'е')
  .replace(/[«»"'„“”]/g, ' ').replace(LEGAL, ' ').replace(/\s+/g, ' ').trim();

function matchDoc(d, q) {
  const raw = q.trim().toLowerCase();
  if (!raw) return true;
  // Сумма «примерно»: 245к, 245 тыс, 1,2 млн
  const approx = raw.replace(',', '.').match(/^(\d+(?:\.\d+)?)\s*(к|тыс\.?|т|млн|м)$/);
  if (approx) {
    const v = parseFloat(approx[1]) * (/^м/.test(approx[2]) ? 1e6 : 1e3);
    return d.sum > 0 && Math.abs(d.sum - v) <= v * 0.05;
  }
  // Только цифры (с пробелами/точками) — сумма, ИНН или номер
  const digits = raw.replace(/[\s.,₽р]/g, '');
  if (/^\d{3,}$/.test(digits)) {
    return String(d.sum).includes(digits) || String(d.inn).includes(digits)
      || String(d.acc).includes(digits) || d.num.replace(/\D/g, '') === digits;
  }
  // Слова — все должны найтись в названии, виде документа или назначении.
  // Человек пишет слово в начальной форме («аренда», «связь») и с опечатками
  // («ростелеками»), поэтому сравниваем по основе и прощаем 1–2 ошибки.
  const hay = normText(`${d.party} ${d.kind} ${d.purpose} ${CAT(d.cat).title}`);
  const words = hay.split(' ');
  const names = normText(d.party).split(' ').filter(Boolean);
  return normText(raw).split(' ').filter(Boolean).every(w => {
    if (hay.includes(w)) return true;
    const stem = w.length > 4 ? w.slice(0, w.length - 2) : w;     // аренда → арен
    if (stem.length >= 3 && words.some(h => h.startsWith(stem))) return true;
    // Название: запрос длиннее слова («роза» → «Роз»), опечатки («маулин»).
    // В назначении опечатки не прощаем: «доставка» ≠ «поставка».
    if (names.some(h => h.length >= 3 && w.startsWith(h))) return true;
    const tol = w.length >= 8 ? 2 : w.length >= 5 ? 1 : 0;
    return tol > 0 && names.some(h => editDist(h, w) <= tol || editDist(h.slice(0, w.length), w) <= tol);
  });
}

/** Расстояние Левенштейна — сколько правок отделяет одно слово от другого */
function editDist(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]; row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length];
}

const searchActive = () => !!caseQ.trim() || filtersOn();
/** Все документы, по которым идёт поиск: свои + поручённые у владельца */
const searchPool = () => docs;
function searchHits() {
  return searchPool().filter(d =>
    matchDoc(d, caseQ) && docFilter(d));
}

function searchBar() {
  const showMine = role === 'owner' && passedDocs().length;
  return `
    <div class="case-search">
      <label class="input input-search case-q">
        <span class="input-a">${icon('search', 24)}</span>
        <input id="case-q" type="search" autocomplete="off" value="${esc(caseQ).replace(/ /g, ' ')}"
          placeholder="ИНН, компания, сумма, назначение или услуга">
        ${caseQ ? `<button class="input-a case-clear" data-case-clear="1" aria-label="Очистить">${icon('cross', 20)}</button>` : ''}
      </label>
      <div class="tags case-tags case-filters" role="group" aria-label="Фильтры">
        <button class="tag ${casePeriod === 'day' ? 'on' : ''}" data-case-period="day" title="Срок — сегодня, 03.12.2026">Сегодня${(n => n ? `<b>${n}</b>` : '')(docs.filter(d => d.hot && !aside(d)).length)}</button>
        <button class="tag ${casePeriod === 'week' ? 'on' : ''}" data-case-period="week" title="Срок — до 10.12.2026 включительно">Неделя</button>
        <button class="tag ${casePeriod === 'month' ? 'on' : ''}" data-case-period="month" title="Срок — до 02.01.2027 включительно">Месяц</button>
        ${showMine ? '<span class="tags-sep" aria-hidden="true"></span>' : ''}
        ${showMine ? `<button class="tag ${caseMine ? 'on' : ''}" data-case-mine="1">Поручено бухгалтеру</button>` : ''}
        ${filtersOn() ? `<button class="tag tag-reset" data-case-clear="1">${icon('cross', 16)}Сбросить</button>` : ''}
      </div>
    </div>`;
}

/** Результаты: найденные документы, сгруппированные по категориям в том
 *  же порядке приоритетов. Каждая группа — та же пачка с раскрытием. */
/* Поиск по услугам: «копилка», «зарплат», «1С», «блокиров» — находит
   подключения и продукты по названию и описанию, по основе слова. */
function recHits() {
  const q = caseQ.trim().toLowerCase().replace(/ё/g, 'е');
  if (q.length < 3) return [];
  const words = q.split(/\s+/).map(w => w.length > 5 ? w.slice(0, w.length - 2) : w);
  return recItems().all.filter(x => {
    const hay = `${x.title} ${x.sub || ''}`.toLowerCase().replace(/ё/g, 'е');
    return words.every(w => hay.includes(w));
  });
}
function recFound() {
  const r = recHits();
  return r.length ? `
    <div class="jgroup open found">
      <div class="jrow found-head">
        <span class="jrow-i rec-i">${icon('task', 24)}</span>
        <span><span class="t">${role === 'owner' ? 'Полезно для бизнеса' : 'Ускорить работу'}</span></span>
        <span class="right"><span class="pill rec-pill">${r.length}</span><span class="chev ghost">${icon('chevdown', 20)}</span></span>
      </div>
      <div class="rec-body">${r.map(recLine).join('')}</div>
    </div>` : '';
}

function searchResults() {
  const hits = searchHits();
  if (!hits.length && recHits().length) return `<div class="case-found">Документов не найдено — нашлись услуги</div>${recFound()}`;
  if (!hits.length) return `
    <div class="empty case-empty">
      <div class="empty-i quiet">${icon('search', 32)}</div>
      <b>${caseQ.trim() ? `По запросу «${esc(caseQ.trim())}» ничего нет` : 'Ничего не нашлось'}</b>
      <span>Попробуйте часть названия компании, примерную сумму — например, «245к», — слово из назначения или название услуги.</span>
      <button class="btn btn-sm btn-fill" data-case-clear="1">Сбросить поиск</button>
    </div>`;
  const order = [...CASE_ORDER, 'bank'];
  return `
    <div class="case-found">Найдено ${esc(plural(hits.length, 'документ', 'документа', 'документов'))} на ${esc(money(sumOf(hits)))}</div>
    ${order.map(id => {
      const list = hits.filter(d => d.cat === id);
      if (!list.length) return '';
      const c = CAT(id);
      return `
        <div class="jgroup open found">
          <div class="jrow found-head">
            <span class="jrow-i">${icon(id, 24)}</span>
            <span><span class="t">${esc(catTitle(c))}</span></span>
            <span class="right"><span class="pill ${DUE[id].hot ? 'hot' : ''}">${list.length}</span><span class="chev ghost">${icon('chevdown', 20)}</span></span>
          </div>
          ${batchBody(list, { catId: catLevel(c) === 'act' ? id : null, mode: 'inline' })}
        </div>`;
    }).join('')}${recFound()}`;
}

function emptyAll() {
  return sec('Дела в работе', '', '', `<div class="card"><div class="empty">
    <div class="empty-i">${icon('check', 32)}</div>
    <b>Всё сделано</b>
    <span>Документов, которые ждут вас, нет. Полезные решения подключены. Как появится новый платёж — он встанет сюда.</span>
  </div></div>`);
}

/* ═══════════════════════════════════════════════════════════════════
   Концепция 1 — один поток с уровнями
   ═══════════════════════════════════════════════════════════════════ */

function viewFlow() {
  // Все семь категорий оригинального блока «Дела в работе» видны всегда.
  // Нулевые — серым и некликабельными, как в продукте. Функционал не
  // урезаем: пустая категория тоже информация («отклонённых нет»).
  const act = levelCats('act');
  const wait = levelCats('wait');
  const info = levelCats('info');
  const nAct = levelDocs('act').length;
  const pr = passRow();

  const body = `<div class="card">${caseList()}</div>`;

  return urgentHead() + sec('Дела в работе',
    nAct ? `${plural(nAct, 'документ', 'документа', 'документов')} на ${money(sumOf(levelDocs('act')))}` : 'срочного нет',
    '', body) + handBlock();
}

/* ═══════════════════════════════════════════════════════════════════
   Концепция 2 — инбокс
   ═══════════════════════════════════════════════════════════════════ */

function viewInbox() {
  // В инбоксе блок «Пригодится бухгалтеру» живёт не отдельной секцией,
  // а четвёртым сегментом: у этой концепции всё содержимое раздела уже
  // разложено по сегментам, и выносить его наружу было бы исключением.
  const handN = role === 'acct' ? handPassed.size : openHand().length;
  const waitList = role === 'owner' ? levelDocs('wait').concat(passedDocs()) : levelDocs('wait');

  /* Вкладки — те же категории, что в «Одном потоке», в том же порядке:
     дела · | · В работе у банка · | · полезное. Пустые не прячем —
     они бледные, как строки с нулём в списке. */
  const TAB_CATS = [...CASE_ORDER, 'bank'];
  const segs = TAB_CATS.map(id => [id, id === 'bank' ? 'У банка' : catTitle(CAT(id)), byCat(id).filter(docFilter).length]);
  segs.push(['grow', role === 'owner' ? 'Для бизнеса' : 'Для работы', openTasks().length]);
  if (hasAcct) segs.push(['hand', role === 'acct' ? 'Поручено вам' : 'Процессы', handN]);
  if (!segs.some(x => x[0] === inboxSeg)) inboxSeg = (segs.find(x => TAB_CATS.includes(x[0]) && x[2]) || segs[0])[0];
  const isCat = TAB_CATS.includes(inboxSeg);

  const list = inboxSeg === 'grow' ? openTasks()
    : inboxSeg === 'hand' ? []
    : byCat(inboxSeg).filter(docFilter).sort((a, b) => listSort === 'sum' ? b.sum - a.sum : dueKey(a).localeCompare(dueKey(b)));
  // Как в почте: во вкладке сразу открыт первый документ — панель полезна с первой секунды
  if (ab === 'a' && isCat && list.length && !list.some(d => d.id === inboxSel)) inboxSel = list[0].id;

  if (!levelDocs('act').length && !waitList.length && !openTasks().length && !handN) return emptyAll();

  const sel = inboxSel && docs.find(d => d.id === inboxSel);
  const bulkCat = picked.size ? CAT(docs.find(d => d.id === [...picked][0])?.cat || 'sign') : null;

  const rows = (isCat ? pageSlice('inbox', list) : list).map(item => {
    if (inboxSeg === 'grow') {
      // Та же строка, что у документа: превью слева, текст по левому краю,
      // награда в правой колонке. Своей сетки у заданий нет.
      return `<div class="irow">
        <button class="irow-main" data-task="${item.id}">
          <span class="ava"><img src="assets/figma/task-${item.ill}.png" alt=""></span>
          <span class="b"><b>${esc(item.title)}</b><span>${item.min} мин · ${esc(item.why)}</span></span>
          <span class="right"><span class="qpts">+${item.points}${icon('points', 16)}</span>${`<span class="chev">${icon('chevron', 20)}</span>`}</span>
        </button>
      </div>`;
    }
    const c = CAT(item.cat);
    const on = inboxSel === item.id;
    const gk = item.hot ? 'hot' : item.due || 'none', prev = list[list.indexOf(item) - 1];
    const gHead = listSort === 'due' && list.length > 3 && (!prev || (prev.hot ? 'hot' : prev.due || 'none') !== gk) ? (() => {
      const g = list.filter(x => (x.hot ? 'hot' : x.due || 'none') === gk);
      return `<div class="igroup ${item.hot ? 'hot' : ''}">${esc(item.hot ? 'Сегодня до 18:00' : item.due ? item.due[0].toUpperCase() + item.due.slice(1) : 'Без срока')}<span>${g.length} · ${esc(money(sumOf(g)))}</span></div>`; })() : '';
    const isP = passed.has(item.id);
    return `${gHead}<div class="irow ${on ? 'on' : ''}">
      <label class="ck"><input type="checkbox" data-pick="${item.id}" ${picked.has(item.id) ? 'checked' : ''}></label>
      <button class="irow-main" data-doc="${item.id}">
        <span class="b">
          <b>${esc(item.party)}</b>
          <span>${esc(catTitle(c))} ${item.num} · ${item.sum ? money(item.sum) : esc(item.kind)}</span>${item.fresh ? `<span class="row-tags"><span class="kstatus blue">Новый получатель</span></span>` : ''}
        </span>
        <span class="right">
          ${isP && role === 'owner' ? `<span class="due">у бухгалтера</span>` : dueTag(item)}
        </span>
      </button>
    </div>`;
  }).join('');

  // Переданные документы у бухгалтера живут в своих категориях с пометкой
  // «от владельца», а не вторым списком. Здесь — только инструменты.
  const handRows = inboxSeg !== 'hand' ? '' : (role === 'acct'
    ? [...handPassed].map(id => { const h = HANDOFF.find(x => x.id === id);
        return `<div class="hrow"><span class="hrow-b"><b>${esc(h.title)}</b><span class="gain">${esc(h.gain)}</span></span>
          <span class="right"><span class="due">подключено владельцем</span></span></div>`; }).join('')
    : openHand().map(handRow).join(''));

  // Превью показываем только там, где есть что превьюировать. На заданиях
  // и на блоке для бухгалтера документа нет, и пустая панель «Выберите
  // документ» рядом с ними — ложное обещание. Карточка идёт во всю ширину.
  const noPreview = inboxSeg === 'grow' || inboxSeg === 'hand' || (inboxSeg !== 'hand' && !list.length);
  const preview = (ab === 'a' && !noPreview) ? `
    <div class="ipane">
      ${sel ? docBody(sel, { embedded: true }) : `
        <div class="pane-hint">${icon('statement', 20)}Выберите документ — реквизиты откроются здесь</div>`}
    </div>` : '';

  // Табы стоят над обеими панелями на всю ширину карточки. Раньше они
  // жили внутри колонки списка шириной 440 px, и четвёртый таб уезжал
  // за край — переключатель, у которого не видно вариантов, не работает.
  const body = `
    <div class="card inbox-card">
      ${(() => {
        /* Две строки по важности: сверху — действие сейчас, снизу — вторичное и ожидание */
        const PRIMARY = ['sign', 'pay', 'send'];
        const tab = ([k, t, n], small) => `<button role="tab" aria-selected="${inboxSeg === k}" data-seg="${k}" class="${inboxSeg === k ? 'on' : ''} ${n ? '' : 'zero'} ${k === 'grow' ? 'gap' : ''}">${icon(k === 'grow' ? 'task' : k === 'hand' ? 'user' : k, small ? 16 : 20)}${t}<span class="cnt ${n && DUE[k]?.hot ? 'hot' : ''}">${n}</span></button>`;
        return `
          <div class="iseg" role="tablist" aria-label="Требуют действия"><i class="seg-thumb" aria-hidden="true"></i>
            ${segs.filter(x => PRIMARY.includes(x[0])).map(x => tab(x)).join('')}
          </div>
          <div class="iseg2" role="tablist" aria-label="Остальное">
            ${segs.filter(x => !PRIMARY.includes(x[0])).map(x => tab(x, true)).join('')}
          </div>`; })()}
      <div class="inbox-search">${searchBar()}</div>
    ${caseQ.trim() ? `<div class="inbox-results">${searchResults()}</div>` : ''}
    <div class="inbox ${(ab === 'b' || noPreview) ? 'wide' : ''}" ${caseQ.trim() ? 'hidden' : ''}>
      <div class="ilist">
        ${isCat && list.length > 1 ? (() => {
          const on = list.filter(d => picked.has(d.id)).length;
          return `<div class="ihead">
            <label class="ck"><input type="checkbox" data-pick-all="${inboxSeg}" ${on === list.length ? 'checked' : ''} aria-label="Выбрать все"></label>
            <span>${on ? `Выбрано ${on} из ${list.length}` : `${plural(list.length, 'документ', 'документа', 'документов')}`}${list.some(d => d.sum) ? ` на${NB}${money(sumOf(on ? list.filter(d => picked.has(d.id)) : list))}` : ''}</span>
            <span class="isort" role="group" aria-label="Сортировка">
              <button class="${listSort === 'due' ? 'on' : ''}" data-list-sort="due">По сроку</button>
              <button class="${listSort === 'sum' ? 'on' : ''}" data-list-sort="sum">По сумме</button>
            </span>
            ${(hot => hot.length > 1 && catLevel(CAT(inboxSeg)) === 'act' && !on ? `<button class="btn btn-sm btn-red ihead-go" data-bulk="${inboxSeg}" data-ids="${hot.map(d => d.id).join(',')}">${esc(CAT(inboxSeg).act)} срочные (${hot.length})</button>` : '')(list.filter(d => d.hot))}
          </div>`; })() : ''}
        <div class="irows ${inboxSeg === 'hand' ? 'hand' : ''} ${list.length > 8 ? 'long' : ''}">
          ${inboxSeg === 'hand'
            ? (handRows || emptyState({ title: 'Рутина разгружена', text: role === 'acct' ? 'Владелец пока ничего не передавал.' : 'Всё, что мы заметили, передано или подключено.' }))
            : list.length ? rows
            : emptyState(EMPTY_SEG[inboxSeg] || { title: 'Здесь ничего нет', text: 'Документы появятся, когда будут.' }) + (filtersOn() ? '' : paneTips(inboxSeg))}
        </div>
        ${isCat ? pagerBar(list.length, 'inbox') : ''}
        ${isCat && list.length ? tipLine(inboxSeg) : ''}
        ${picked.size ? `
          <div class="bulk">
            <span>${plural(picked.size, 'документ выбран', 'документа выбрано', 'документов выбрано')}</span>
            <span class="right">
              <button class="btn btn-fill btn-sm" data-clear="1">Снять</button>
              <button class="btn btn-red btn-sm" data-bulk="${bulkCat.id}">${bulkCat.act} выбранные</button>
            </span>
          </div>` : ''}
      </div>
      ${preview}
    </div>
    </div>`;

  return sec('Дела в работе',
    (n => `${plural(n, 'документ', 'документа', 'документов')} ${n % 10 === 1 && n % 100 !== 11 ? 'требует' : 'требуют'} ваших${NB}действий`)(levelDocs('act').length),
    '', body);
}

/* ═══════════════════════════════════════════════════════════════════
   Концепция 3 — сводка и разбор
   ═══════════════════════════════════════════════════════════════════ */

/* Пакеты: те же документы, сгруппированные по смыслу платежа, а не по
   типу действия. Документ попадает ровно в один пакет — первый подходящий. */
const PACKS = [
  { id: 'tax',    title: 'Налоги и взносы',        ic: 'rub',     test: d => /ФНС|УФК|казначейств/i.test(d.party) || /налог|взнос/i.test(d.purpose || '') },
  { id: 'salary', title: 'Зарплата',               ic: 'user',    test: d => /заработн|зарплат|реестр/i.test(d.purpose || '') },
  { id: 'credit', title: 'Кредиты и лизинг',       ic: 'bills',   test: d => /кредит|лизинг|процент/i.test(d.purpose || '') },
  { id: 'self',   title: 'Переводы',               ic: 'self',    test: d => /перевод|собственных средств|подотч/i.test(d.purpose || '') },
  { id: 'fresh',  title: 'Новые получатели',       ic: 'shield',  test: d => d.fresh },
  { id: 'util',   title: 'Аренда и коммунальные',  ic: 'wallet',  test: d => /связ|электроэн|энерг|аренд|коммун/i.test(d.purpose || '') },
  { id: 'docs',   title: 'Отчётность',             ic: 'send',    test: d => !d.sum },
  { id: 'supp',   title: 'Поставщики',             ic: 'parties', test: () => true },
];
let packOpen = 'all';
function packOf(d) { return PACKS.find(p => p.test(d)).id; }

function urgentHead() {
  const a = actDocs(), hot = hotDocs();
  // Баннер — про горящее: срок сегодня. Кнопка открывает окно только с ними.
  if (hot.length) return `
    <div class="urgent">
      <div class="urgent-art"><img src="assets/empty/hourglass.png" alt=""><i>${hot.length}</i></div>
      <div class="urgent-body">
        <b>${plural(hot.length, 'документ', 'документа', 'документов')} — сегодня до 18:00</b>
        <span>На сумму ${money(sumOf(hot))} · всего ${plural(a.length, 'документ ждёт', 'документа ждут', 'документов ждут')} ваших действий</span>
      </div>
      <div class="acts"><button class="btn btn-red" data-hot-open="1">Подписать срочные (${hot.length})</button></div>
    </div>`;
  if (a.length) return `
    <div class="urgent calm-wait">
      <div class="urgent-art"><img src="assets/empty/hourglass.png" alt="" class="calm"></div>
      <div class="urgent-body"><b>На сегодня срочного нет</b>
        <span>${plural(a.length, 'документ ждёт', 'документа ждут', 'документов ждут')} ваших действий на ${money(sumOf(a))}</span></div>
      <div class="acts"><button class="btn btn-fill" data-sweep="1">Показать документы</button></div>
    </div>`;
  return `
    <div class="urgent calm">
      <img class="urgent-ill" src="assets/empty/check-violet.png" alt="">
      <div class="urgent-body"><b>Вас ничего не ждёт</b><span>Можно заняться настройкой бизнеса</span></div>
    </div>`;
}

function viewPacks() {
  const a = actDocs();
  if (!a.length && !openTasks().length) return emptyAll() + handBlock();
  // Вкладки — пакеты; под ними меняется только таблица. Пустые пакеты не показываем.
  const sorted = a.slice().sort((x, y) => dueKey(x).localeCompare(dueKey(y)));
  const tabs = [{ id: 'all', title: 'Все', ic: 'inwork', list: sorted }]
    .concat(PACKS.map(p => ({ ...p, list: sorted.filter(d => packOf(d) === p.id) })).filter(p => p.list.length));
  if (!tabs.some(t => t.id === packOpen)) packOpen = 'all';
  const cur = tabs.find(t => t.id === packOpen);
  const main = CAT(cur.list[0]?.cat || 'sign');
  const tabBtn = t => { const hot = t.list.some(d => d.hot);
    return `<button role="tab" aria-selected="${t.id === packOpen}" class="${t.id === packOpen ? 'on' : ''}" data-pack="${t.id}">${icon(t.ic, 16)}${esc(t.title)}<span class="cnt ${hot ? 'hot' : ''}">${t.list.length}</span></button>`; };
  const body = `<div class="card packs-card">
    <div class="pbtns" role="tablist" aria-label="Пакеты">${tabs.map((t, k) => (tabs.length > 5 && k === Math.ceil(tabs.length / 2) ? '<i class="pbreak" aria-hidden="true"></i>' : '') + tabBtn(t)).join('')}</div>
    ${cur.list.length ? batchBody(cur.list, { catId: main.id, mode: 'inline', recs: true, paged: true }) : ''}
  </div>`;
  return sec('Дела в работе', 'пакеты по смыслу платежей', '', body) + handBlock();
}

/* ═══════════════════════════════════════════════════════════════════
   Концепция 4 — очередь по умолчанию
   ═══════════════════════════════════════════════════════════════════ */

/* Очередь: те же поиск и фильтры сверху; фильтры сужают очередь,
   текст запроса показывает найденное списком */
function viewQueue() {
  // Поиск и фильтры уже стоят в списке «Все дела» под карточкой очереди;
  // фильтры сужают и саму очередь
  return viewQueueInner();
}
function viewQueueInner() {
  const q = actDocs().filter(docFilter);
  const tasks = openTasks();

  if (!q.length && !tasks.length) return emptyAll() + handBlock();

  // Когда дел нет, очередь показывает задания — но не раньше.
  if (!q.length) {
    const t = tasks[Math.min(qi, tasks.length - 1)];
    return `
      <div class="qcard">
        <div>
          <div class="kicker">Срочных дел нет</div>
          <h4>${esc(t.title)}</h4>
          <div class="why">${esc(t.why)}</div>
          <div class="acts">
            <button class="btn btn-dark" data-task="${t.id}">Начать · ${t.min} мин</button>
            <button class="btn btn-fill" data-skip="1">Другое решение</button>
          </div>
          <div class="dots">${tasks.map((_, k) => `<i class="${k === Math.min(qi, tasks.length - 1) ? 'on' : ''}"></i>`).join('')}<span>${Math.min(qi, tasks.length - 1) + 1} из ${tasks.length}</span></div>
        </div>
        <div class="art"><img src="${taskImg(t)}" alt=""></div>
      </div>
      ${queueRest(q, tasks)}`;
  }

  const i = Math.min(qi, q.length - 1);
  const d = q[i], c = CAT(d.cat);

  return `
    <div class="qcard ${d.hot ? 'hot' : ''}">
      <div>
        <div class="kicker">${esc(c.title)} ${d.hot ? dueTag(d) : ''}</div>
        <!-- Иерархия: сумма — главное (Headline 30/36), контрагент её
             поясняет (Accent 16/20). Раньше оба были 32 bold и спорили. -->
        <div class="qparty">${esc(d.party)}</div>
        <h4 class="qsum">${d.sum ? esc(money(d.sum)) : esc(d.kind)}</h4>
        <div class="why">${esc(d.purpose)}</div>
        ${d.note ? `<div class="note">${esc(d.note)}</div>` : ''}
        <div class="acts">
          <button class="btn ${d.hot ? 'btn-red' : 'btn-dark'}" data-do="${d.id}">${c.act}</button>
          ${canHand(d) ? `<button class="btn btn-fill" data-pass="${d.id}">Поручить бухгалтеру</button>` : ''}
          <button class="btn btn-fill" data-open="${d.id}">Открыть документ</button>
          <button class="btn btn-fill" data-skip="1">Отложить</button>
        </div>
        <div class="dots">${q.map((_, k) => `<i class="${k < i ? 'ok' : k === i ? 'on' : ''}"></i>`).join('')}<span>${i + 1} из ${q.length} · ${esc(d.due)}</span></div>
      </div>
      <div class="art"><img src="assets/figma/task-${d.hot ? 'transfer' : 'tariff'}.png" alt=""></div>
    </div>
    ${queueRest(q, tasks)}`;
}

/** В этой концепции «Пригодится бухгалтеру» лежит внутри развёртки:
 *  на первом экране один документ крупно, и выносить необязательный блок
 *  наружу значило бы спорить с самой идеей очереди. */
function queueRest(q, tasks) {
  const hand = role === 'acct'
    ? ''
    : hasAcct ? openHand().map(handRow).join('')
    : HANDOFF.filter(h => h.mode === 'connect' && !handDone.has(h.id)).map(handRow).join('');
  return `
    <details class="rest">
      <summary>Дела в работе <span class="right">${q.length} дел · ${plural(tasks.length, 'решение', 'решения', 'решений')}${hand ? ' · ' + openHand().length + ' для бухгалтера' : ''}</span></summary>
      <div class="inner">
        ${caseList()}
        ${tasks.length ? `<div class="divider">${role === 'owner' ? 'Решения для бизнеса' : 'Решения для работы'}</div><div class="tasks">${tasks.map(taskCard).join('')}</div>` : ''}
        ${hand ? `<div class="divider">Ускорим ваши процессы</div><div class="hand">${hand}</div>` : ''}
      </div>
    </details>`;
}

/* ═══════════════════════════════════════════════════════════════════
   Просмотр документа: тело одинаковое, оболочка зависит от развилки
   ═══════════════════════════════════════════════════════════════════ */

function docBody(d, opt = {}) {
  const c = CAT(d.cat);
  const nav = opt.nav || '';
  return `
    <div class="doc">
      <div class="doc-head">
        <div>
          <div class="kicker">${esc(d.kind)} ${esc(d.num)}</div>
          <h4>${esc(d.party)}</h4>
        </div>
        <div class="doc-head-due">${dueTag(d)}</div>
      </div>

      ${d.note ? `<div class="note">${esc(d.note)}</div>` : ''}

      <dl class="doc-fields">
        <div><dt>Получатель</dt><dd>${esc(d.party)}</dd></div>
        <div><dt>ИНН</dt><dd>${esc(d.inn)}</dd></div>
        <div><dt>Счёт получателя</dt><dd>${esc(d.acc)}</dd></div>
        <div><dt>Дата документа</dt><dd>${esc(d.date)}</dd></div>
        <div class="wide"><dt>Назначение платежа</dt><dd>${esc(d.purpose)}</dd></div>
      </dl>

      <div class="doc-acts ${nav ? 'with-nav' : ''}">
        ${nav}
        <div class="doc-total ${d.hot ? 'hot' : ''}"><span class="doc-total-k">Сумма</span><span class="doc-total-v"><b>${d.sum ? money(d.sum) : '—'}</b></span></div>
        ${d.cat === 'bank' ? (d.recall
          ? `<span class="doc-acts-note">Банк ещё не исполнил документ — его можно отозвать</span><button class="btn btn-fill" data-recall="${d.id}">Отозвать</button>`
          : `<span class="doc-acts-note">Исполняется банком — отозвать уже нельзя</span>`) : `
        <button class="btn btn-fill" data-reject="${d.id}">Отклонить</button>
        ${canHand(d) ? `<button class="btn btn-fill" data-pass="${d.id}">Поручить бухгалтеру</button>` : ''}
        <button class="btn ${d.hot ? 'btn-red' : 'btn-dark'}" data-do="${d.id}">${c.act}</button>`}
      </div>
    </div>`;
}

function docListBody(cat, ids) {
  // Переданное бухгалтеру приходит сюда без категории: документы в пачке
  // могут быть из разных. Тогда заголовок общий, а массовое действие
  // владельцу не предлагается — он своё уже сделал.
  const c = CAT(cat) || { id: null, title: 'Поручено бухгалтеру', act: 'Смотреть' };
  const list = ids.map(id => docs.find(d => d.id === id)).filter(Boolean);
  return `
    <div class="doc">
      <div class="doc-head">
        <div>
          <div class="kicker">${esc(c.title)}</div>
          <h4>${plural(list.length, 'документ', 'документа', 'документов')}${sumOf(list) ? ` на ${money(sumOf(list))}` : ''}</h4>
        </div>
      </div>
      <div class="picklist">
        ${list.map((d, k) => `
          <div class="irow ${picked.has(d.id) ? 'on' : ''}">
            <label class="ck"><input type="checkbox" data-pick="${d.id}" ${picked.has(d.id) ? 'checked' : ''}></label>
            <button class="irow-main" data-step="${k}">
              <span class="b"><b>${esc(d.party)}</b><span>${esc(d.kind)} ${esc(d.num)} · ${d.sum ? money(d.sum) : '—'}</span></span>
              <span class="right">${dueTag(d)}<span class="chev">${icon('chevron', 20)}</span></span>
            </button>
          </div>`).join('')}
      </div>
      <div class="doc-acts">
        ${c.id ? `<button class="btn btn-red" data-bulk="${c.id}" ${picked.size ? '' : 'data-all="1"'}>
          ${picked.size ? `${c.act} выбранные (${picked.size})` : `${c.act} все (${list.length})`}
        </button>` : ''}
        ${c.id && role === 'owner' && hasAcct && CAT(c.id).hand ? `<button class="btn btn-fill" data-pass-bulk="${c.id}">Поручить бухгалтеру${picked.size ? ` (${picked.size})` : ` все (${list.length})`}</button>` : ''}
        <button class="btn btn-fill" data-step="0">Смотреть по одному</button>
        <button class="btn btn-fill" data-close="1">Закрыть</button>
      </div>
    </div>`;
}

/** Задание — один баннер, как промо-плитки макета: слева надзаголовок,
 *  заголовок, зачем это бизнесу, выделенная награда и кнопки решения;
 *  справа крупная иллюстрация уходит за правый и нижний край. */
function taskBody(t) {
  const p = payout();
  const after = Math.max(0, POINTS.threshold - points - t.points);
  // Что это даёт человеку в деньгах: баллы начислят за подключение, и сколько
  // после этого останется до вывода. Без «курса программы» — 1 балл = 1 ₽ и так виден в виджете
  const note = p.ready ? 'Баллы уже можно вывести'
    : after === 0 ? `Хватит, чтобы вывести ${POINTS.threshold.toLocaleString('ru-RU')}${NB}₽`
    : `После этого до вывода — ${after.toLocaleString('ru-RU')}${NB}₽`;
  return `
    <div class="task-banner">
      <div class="tb-body">
        <span class="tb-k">${role === 'owner' ? 'Решение для бизнеса' : 'Решение для работы'} · за${NB}${t.min}${NB}мин</span>
        <h4 class="tb-t">${esc(t.title)}</h4>
        <p class="tb-why">${esc(t.why)}</p>
        <div class="tb-reward">
          <span class="tb-pts">+${t.points}${icon('points', 28, 'pts')}</span>
          <span class="tb-note"><b>Баллы на бонусный счёт</b><br>Выводите рублями на${NB}счёт или оплачивайте рекламу, почту и${NB}страховку у${NB}партнёров банка</span>
          <button class="tb-more tb-more-in" data-task-all="1">Все возможности${icon('chevron', 16)}</button>
          ${concept === 'hub' && BOOSTS[t.id] && !doneTasks.has(t.id) ? `<span class="tb-gift"><span class="safe3d" style="--s:40px"></span><b>+${NB}подарок в${NB}коллекцию бустов</b></span>` : ''}
        </div>
        <div class="tb-acts">
          <button class="btn btn-dark" data-finish="${t.id}">Начать</button>
          <button class="btn btn-ghost-l" data-close="1">Позже</button>
        </div>
      </div>
      <img class="tb-art" src="${concept === 'hub' && t.ill === 'shield' ? 'assets/boosts/ill-guard.png' : `assets/figma/full/task-${t.ill}.png`}" alt="">
    </div>`;
}

/* Окно продукта с баннера: тот же формат, что у подключений — одна сущность.
   Цифры только те, что уже есть на баннере; условия не придумываем. */
const PRODUCT_WHY = {
  'Накопительный счёт': 'Свободные деньги бизнеса работают и приносят доход, а снять их можно в любой момент — для лизинга, закупок и других задач.',
  'Кредитная карта': 'Оплачивайте закупки и расходы бизнеса картой, а льготный период даёт время вернуть деньги без процентов.',
  'До 300 000 000 ₽': 'Банковская гарантия для тендеров и контрагентов оформляется онлайн, без визита в офис.',
  'Бизнес-карта': 'Карты для сотрудников с лимитами: расходы видны сразу, отчёты собираются сами.',
  'ЭДО с контрагентами': 'Акты и счета подписываются электронной подписью и уходят контрагентам за минуты.',
  'Выписка в 1С': 'Выписка сама приходит в 1С каждый день — без ручных выгрузок.',
  'Зарплатный реестр': 'Выплаты всем сотрудникам одним файлом вместо десятков платёжек.',
};
function productBody(b) {
  return `
    <div class="task-banner product-banner">
      <div class="tb-body">
        <span class="tb-k">${role === 'owner' ? 'Продукт для бизнеса' : 'Сервис для бухгалтера'}</span>
        <h4 class="tb-t">${esc(b.title)}</h4>
        <p class="tb-why">${esc(b.text)}. ${esc(PRODUCT_WHY[b.title] || '')}</p>
        <div class="tb-acts">
          <button class="btn btn-dark" data-prod="${esc(b.title)}">Оформить</button>
          <button class="btn btn-ghost-l" data-close="1">Позже</button>
          <button class="tb-more" data-task-all="1">Все возможности${icon('chevron', 16)}</button>
        </div>
      </div>
      <img class="tb-art" src="assets/${b.img}.png" alt="">
    </div>`;
}

/** Оболочка — только модальное окно. Боковую панель убрали: она уводила
 *  взгляд в сторону от строки, по которой кликнули, и добавляла переход. */
/* «Показать все»: полный каталог полезного, по ролям. Своя вкладка —
   с действиями; вкладка другой роли — для знакомства, без кнопок, с
   пометкой, кто подключает. */
/* Куда потратить баллы — по открытым страницам программы на alfabank.ru.
   Последняя строка — продуктовая идея, помечена как идея, а не как факт. */
const SPEND = [
  { ic: 'wallet', title: 'Вывести рублями на счёт', sub: 'От 3 000 баллов, кратно 1 000. Лимит в месяц — по уровню программы.' },
  { ic: 'MegaphoneLine24Icon', title: 'Реклама в Яндекс Директе', sub: 'Кэшбэк баллами за пополнение рекламного кабинета.' },
  { ic: 'PercentArrowCwLine24Icon', title: 'Продвижение на Авито', sub: 'Бонусы на продвижение объявлений.' },
  { ic: 'MailLine24Icon', title: 'Яндекс 360 для бизнеса', sub: 'Почта и диск для сотрудников.' },
  { ic: 'shield', title: 'Страховка в АльфаСтраховании', sub: 'Кэшбэк баллами за полисы для бизнеса.' },
  { ic: 'GiftBoxLine24Icon', title: 'Подписки Альфа-Бизнеса за баллы', sub: 'Предлагаем: оплачивать баллами тариф и сервисы банка.', idea: true },
];
function catalogBody(seg) {
  const mine = seg === role;
  const tasks = TASKS.filter(t => t.roles.includes(seg));
  const hand = seg === 'owner' && hasAcct ? HANDOFF : [];
  const prods = (BANNERS[seg] || []).filter(b => !b.task);
  const who = seg === 'owner' ? 'Подключает руководитель' : 'Доступно бухгалтеру';
  const line = (img, title, sub, right, ic = 'user', ava = null) => `
    <div class="cat-line">
      ${ava || `<span class="rec-ava">${img ? `<img src="${img}" alt="">` : icon(ic, 24)}</span>`}
      <span class="cat-b"><b>${esc(title)}</b><span>${esc(sub)}</span></span>
      <span class="rec-act">${right}</span>
    </div>`;
  const pts = n => `<span class="qpts">+${n}${icon('points', 16)}</span>`;
  const taskRight = t => doneTasks.has(t.id) ? `<span class="cat-done">${icon('check', 16)}Подключено</span>`
    : mine ? `${pts(t.points)}<button class="btn btn-sm btn-dark" data-task="${t.id}">Подключить</button>` : `${pts(t.points)}<span class="cat-who">${who}</span>`;
  const handRight = h => handDone.has(h.id) || handPassed.has(h.id) ? `<span class="cat-done">${icon('check', 16)}${handPassed.has(h.id) ? 'Поручено' : 'Подключено'}</span>`
    : mine ? `${h.points ? pts(h.points) : ''}<button class="btn btn-sm ${h.mode === 'pass' ? 'btn-fill' : 'btn-dark'}" data-hand="${h.id}">${h.mode === 'pass' ? 'Поручить' : 'Подключить'}</button>` : `<span class="cat-who">${who}</span>`;
  const group = (title, note, html) => html ? `<section class="cat-g"><h5>${title}</h5>${note ? `<p>${note}</p>` : ''}${html}</section>` : '';
  const doneN = tasks.filter(t => doneTasks.has(t.id)).length;
  return `
    <div class="catalog">
      <div class="cat-top cat-${seg}">
        <img class="cat-art" src="${(concept === 'pulse' || concept === 'mono') ? (seg === 'owner' ? 'assets/pz/ac/gem.png' : 'assets/pz/ac/t4.png') : seg === 'owner' ? 'assets/figma/task-card.png?v=2' : 'assets/banners/doc-download.png'}" alt="">
        <img class="cat-coin" src="assets/loyalty/coin-a.png" alt="">
        <div class="kicker">${icon('task', 16)}Альфа-Выгодно для бизнеса</div>
        <h4>Всё полезное в${NB}Альфа-Бизнесе</h4>
        <div class="seg cat-tabs" role="tablist"><i class="seg-thumb" aria-hidden="true"></i>
          <button role="tab" class="${seg === 'owner' ? 'on' : ''}" data-cat-seg="owner" aria-selected="${seg === 'owner'}">Руководителю</button>
          <button role="tab" class="${seg === 'acct' ? 'on' : ''}" data-cat-seg="acct" aria-selected="${seg === 'acct'}">Бухгалтеру</button>
        </div>
      </div>
      <div class="cat-scroll">
        ${group(concept === 'hub' ? 'Бизнес-бусты' : seg === 'owner' ? 'Полезно для бизнеса' : 'Ускорит работу', `За каждое подключение — 500${NB}баллов${concept === 'hub' ? `${NB}и${NB}подарок в${NB}коллекцию бизнес-бустов` : ''}. Баллы можно вывести рублями или оплатить ими рекламу, почту и${NB}страховку у${NB}партнёров банка. Подключено ${doneN} из${NB}${tasks.length}.`,
          tasks.map(t => line((concept === 'pulse' || concept === 'mono') ? `assets/pz/${concept === 'mono' ? 'acv' : 'ac'}/${t.id}.png` : `${taskImg(t)}`, t.title, t.why,
            concept === 'hub' && !doneTasks.has(t.id) ? `<span class="cat-safe"><span class="safe3d" style="--s:28px"></span></span>${taskRight(t)}` : taskRight(t), 'user',
            concept === 'hub' ? `<span class="rec-ava">${icon(BOOSTS[t.id]?.ic || 'task', 24)}</span>` : null)).join(''))}
        ${group('Ускорим ваши процессы', 'Наблюдения из ваших операций: что можно ускорить, подключить или поручить бухгалтеру.',
          hand.map(h => line(HAND_ART[h.id], h.title, `${h.fact}. ${h.gain}.`,
            handRight(h), HAND_IC[h.id],
            null)).join(''))}
        ${group('Куда потратить баллы', `1 балл = 1${NB}₽. Выводите на${NB}счёт или оплачивайте сервисы партнёров программы.`,
          SPEND.map(x => line(null, x.title, x.sub, x.idea ? '<span class="kstatus grey">Идея</span>' : `<button class="btn btn-sm btn-fill" data-prod="${esc(x.title)}">Подробнее</button>`, x.ic)).join(''))}
        ${group(seg === 'owner' ? 'Продукты для бизнеса' : 'Сервисы для бухгалтера', '',
          prods.map(b => line(`assets/${b.img}.png`, b.title, b.text, `<button class="btn btn-sm btn-fill" data-prod="${esc(b.title)}">Подробнее</button>`)).join(''))}
      </div>
    </div>`;
}

/* Пока открыта модалка, страница под ней заблокирована: не прокручивается,
   не кликается и не получает фокус с клавиатуры (inert). Клик по затемнению
   по-прежнему закрывает окно. */
/* Пустое состояние в духе кита: иллюстрация Альфы, заголовок по смыслу
   группы, одна строка пояснения. Без цветных плашек-иконок. */
const EMPTY_SEG = {
  sign: { title: 'Всё подписано', text: 'Новые документы на подпись появятся здесь.', img: 'assets/empty/check-violet.png' },
  pay:  { title: 'Всё оплачено', text: 'Счета на оплату закрыты.', img: 'assets/loyalty/coin-rub.png' },
  send: { title: 'Всё отправлено', text: 'Справки и акты ушли адресатам.', img: 'assets/banners/edo-mail.png' },
  draft:{ title: 'Черновиков нет', text: 'Незаконченных платежей нет.', img: 'assets/banners/doc-download.png' },
  fix:  { title: 'Всё отлично', text: 'Банк ничего не вернул на исправление.', img: 'assets/banners/guarantee-2024.png' },
  rej:  { title: 'Всё отлично', text: 'Банк не отклонил ни одного документа.', img: 'assets/loyalty/check.png' },
  bank: { title: 'У банка ничего нет', text: 'Документов на исполнении и проверке сейчас нет.', img: 'assets/empty/hourglass.png' },
  act:  { title: 'Действий не требуется', text: 'Всё подписано, оплачено и отправлено. Новые документы появятся здесь.' },
  wait: { title: 'У банка ничего нет', text: 'Документов на исполнении и проверке в банке сейчас нет.' },
  info: { title: 'Черновиков и доработок нет', text: 'Банк ничего не вернул и не отклонил, незаконченных платежей нет.' },
};
const emptyState = ({ title, text, img = 'assets/loyalty/check.png' }) => `
  <div class="kit-empty">
    <img src="${img}" alt="">
    <b>${esc(title)}</b>
    <span>${esc(text)}</span>
  </div>`;

function lockPage(on) {
  document.documentElement.classList.toggle('modal-open', on);
  [...document.body.children].forEach(el => {
    if (el.id === 'viewer' || el.id === 'toast' || el.classList.contains('dtip-float') || el.tagName === 'SCRIPT') return;
    el.inert = on;
  });
}

function renderViewer() {
  const host = $('#viewer');
  lockPage(!!viewer && !(concept === 'inbox' && ab === 'a' && viewer.kind === 'docs'));
  if (!viewer) { host.className = 'viewer'; host.innerHTML = ''; return; }

  // В инбоксе вариант A показывает документ встроенной панелью, а не поверх.
  if (concept === 'inbox' && ab === 'a' && viewer.kind === 'docs') { host.className = 'viewer'; host.innerHTML = ''; return; }

  let body = '';
  if (viewer.kind === 'batch') {
    const list = viewer.passed ? passedDocs() : byCat(viewer.cat);
    if (!list.length) { viewer = null; return renderViewer(); }
    const c = viewer.cat ? CAT(viewer.cat) : null;
    body = `
      <div class="doc batch-modal">
        <div class="doc-head">
          <div>
            <div class="kicker">${c ? esc(catTitle(c)) : (role === 'owner' ? 'Поручено бухгалтеру' : 'Поручено вам')}</div>
            <h4>${esc(plural(list.length, 'документ', 'документа', 'документов'))}${sumOf(list) ? ` на ${esc(money(sumOf(list)))}` : ''}</h4>
          </div>
        </div>
        ${batchBody(list, { catId: viewer.cat, mode: 'modal', passed: !!viewer.passed })}
      </div>`;
  } else if (viewer.kind === 'task') {
    body = taskBody(TASKS.find(t => t.id === viewer.id));
  } else if (viewer.kind === 'product') {
    body = productBody(viewer.b);
  } else if (viewer.kind === 'catalog') {
    body = catalogBody(viewer.seg);
  } else if (viewer.kind === 'hot') {
    // Горящие документы: только срок «сегодня до 18:00», быстро подписать или проверить по одному
    const list = hotDocs();
    if (!list.length) { viewer = null; return renderViewer(); }
    body = `<div class="hot-modal">
      <div class="all-head"><span>Сегодня до 18:00</span><b>${esc(plural(list.length, 'документ', 'документа', 'документов'))} на ${esc(money(sumOf(list)))}</b></div>
      ${batchBody(list, { catId: list[0].cat, mode: 'modal' })}
    </div>`;
  } else if (viewer.kind === 'all') {
    // «Все дела»: полный перечень одной таблицей — тот же компонент, что вариант C
    body = `<div class="all-cases">
      <div class="all-head"><span>Дела в работе</span><b>${esc(plural(docs.filter(d => !aside(d)).length, 'документ', 'документа', 'документов'))}</b></div>
      ${caseTable()}
    </div>`;
  } else if (viewer.kind === 'rec') {
    const d = docs.find(x => x.id === viewer.doc), r = d && docRec(d);
    if (!r) { viewer = null; return renderViewer(); }
    body = `
      <div class="confirm rec-modal">
        <span class="rec-modal-i">${icon(r.ic, 24)}</span>
        <h4>${esc(r.label)}</h4>
        <dl class="confirm-sum">
          <div class="wide"><dt>По документу</dt><dd>${esc(d.party)}${d.sum ? ` · ${esc(money(d.sum))}` : ''}</dd></div>
        </dl>
        <p class="confirm-note">${esc(r.next)}</p>
        <div class="confirm-acts">
          <button class="btn btn-fill" data-close="1">Отмена</button>
          <button class="btn btn-dark" data-rec-apply="1">${esc(r.verb)}</button>
        </div>
      </div>`;
  } else if (viewer.kind === 'confirm') {
    const list = viewer.ids.map(id => docs.find(d => d.id === id)).filter(Boolean), c = CAT(viewer.cat);
    const parties = [...new Set(list.map(d => d.party))];
    body = `
      <div class="confirm">
        <h4>${esc(c.act)} документы?</h4>
        <dl class="confirm-sum">
          <div><dt>Документов</dt><dd>${list.length}</dd></div>
          <div><dt>Сумма</dt><dd><b>${esc(money(sumOf(list)))}</b></dd></div>
          <div class="wide"><dt>${parties.length > 1 ? 'Получатели' : 'Получатель'}</dt><dd>${esc(parties.slice(0, 3).join(', '))}${parties.length > 3 ? ` и${NB}ещё ${parties.length - 3}` : ''}</dd></div>
        </dl>
        ${(() => { const bal = 12570880.95, left = bal - sumOf(list); return `<div class="confirm-bal ${left < 0 ? 'low' : ''}">${left < 0 ? `Не хватает ${esc(money(-left))} — пополните счёт перед подписью` : `На счёте останется ${esc(money(Math.floor(left)))}`}</div>`; })()}
        <p class="confirm-note">После подписи документы уйдут в${NB}банк. Пока банк их не исполнил, их можно отозвать.</p>
        <div class="confirm-acts">
          <button class="btn btn-fill" data-close="1">Отмена</button>
          <button class="btn btn-red" data-confirm-go="1">${esc(c.act)} ${esc(plural(list.length, 'документ', 'документа', 'документов'))}</button>
        </div>
      </div>`;
  } else if (viewer.step === 'list') {
    body = docListBody(viewer.cat, viewer.ids);
  } else {
    const d = docs.find(x => x.id === viewer.ids[viewer.i]);
    if (!d) { viewer = null; return renderViewer(); }
    const nav = viewer.ids.length > 1 ? `
      <div class="nav-doc">
        <button data-nav="-1" aria-label="Предыдущий" ${viewer.i === 0 ? 'disabled' : ''}>${icon('chevron', 20, 'flip')}</button>
        <span>${viewer.i + 1} из ${viewer.ids.length}</span>
        <button data-nav="1" aria-label="Следующий" ${viewer.i === viewer.ids.length - 1 ? 'disabled' : ''}>${icon('chevron', 20)}</button>
      </div>` : '';
    body = docBody(d, { nav });
  }

  // Модалка уже открыта — перерисовка содержимого не должна заново
  // проигрывать её появление
  const stay = host.classList.contains('on');
  host.className = 'viewer on as-modal' + (viewer.kind === 'batch' ? ' is-batch' : viewer.kind === 'task' || viewer.kind === 'product' ? ' is-task' : viewer.kind === 'hot' ? ' is-batch is-hot' : viewer.kind === 'catalog' || viewer.kind === 'all' ? ' is-catalog is-all' : viewer.kind === 'confirm' || viewer.kind === 'rec' ? ' is-confirm' : viewer.kind === 'docs' && viewer.ids.length > 1 ? ' is-review' : '') + (stay ? ' stay' : '');
  host.innerHTML = `
    <div class="scrim" data-close="1"></div>
    <div class="sheet">
      <button class="x" data-close="1" aria-label="Закрыть">${icon('cross', 20)}</button>
      ${viewer.kind === 'docs' && viewer.ids.length > 1 ? `<div class="rv-top"><button class="rv-back" data-close="1">${icon('chevleft', 24)}Назад</button><span class="rv-count">${viewer.i + 1} из ${viewer.ids.length}</span><span></span></div>` : ''}
      ${body}
    </div>`;
  if (viewer.kind === 'catalog') catThumb = liquidThumb(host.querySelector('.cat-tabs'), catThumb);
}

/* ═══════════════════════════════════════════════════════════════════
   Лента операций

   В оригинале это полноценный раздел: колонки, фильтры, сворачивание по
   дням. Заголовок, как и у остальных секций, стоит на фоне страницы.
   ═══════════════════════════════════════════════════════════════════ */

const opsMoney = o => (o.t === 'in' ? '+' : '−') + ' ' + o.sum.toLocaleString('ru-RU') + ' ₽';

let opsParty = '';
const OPS_PARTIES = () => [...new Set(OPS.map(o => o.party))].sort((a, b) => a.localeCompare(b, 'ru'));
function opsFilter() {
  return OPS.filter(o => (opsDir === 'all' || o.t === opsDir) && (opsAcc === 'all' || o.acc === opsAcc) && (!opsParty || o.party === opsParty));
}

function opsFeed() {
  const list = opsFilter();
  const days = [...new Set(list.map(o => o.d))];

  /* Структура — по макету Figma (кадр «Лента операций»):
       заголовок 30/36 → 32 → строка полей (месяц 342 + поиск) → 20 → теги
       → линия → «Всего N» и «Настройка» → таблица r16.
     Поля 56 высотой r10, теги 40 высотой r10, текст 14/20.
     Группировку по дням оставили: в таблице это строки-разделители,
     которые сворачиваются, итог дня — в колонке «Сумма». */

  const tag = (label, attrs, on, caret) => `
    <button class="tag ${on ? 'on' : ''}" ${attrs}>${label}${caret ? `<span class="tag-caret">${icon('chevdown', 16)}</span>` : ''}</button>`;

  const filters = `
    <div class="ops-toolbar">
    <div class="ops-fields">
      <div class="input input-date">
        <button class="input-a" aria-label="Предыдущий месяц">${icon('chevleft', 24)}</button>
        <span class="input-v">Декабрь 2026</span>
        <button class="input-a" aria-label="Следующий месяц">${icon('chevron', 24)}</button>
        <span class="input-a">${icon('calendar', 24)}</span>
      </div>
      <label class="input input-search">
        <span class="input-a">${icon('search', 24)}</span>
        <input type="search" placeholder="Контрагент, ИНН, назначение" title="Контрагент, ИНН, назначение платежа или номер счёта">
      </label>
    </div>
    <div class="tags">
      <button class="tag tag-i" aria-label="Фильтры и настройка таблицы" data-tip="Фильтры и настройка таблицы">${icon('filter', 16)}</button>
      ${tag('Входящие', 'data-ops-dir="in"', opsDir === 'in')}
      ${tag('Исходящие', 'data-ops-dir="out"', opsDir === 'out')}
      <button class="tag tag-dd ${opsAcc !== 'all' ? 'on' : ''}" data-dd="acc" aria-haspopup="listbox">${esc(opsAcc === 'all' ? 'Счёт' : OPS_ACC.find(a => a.id === opsAcc).label)}<span class="tag-caret">${icon('chevdown', 16)}</span></button>
      <button class="tag tag-dd ${opsParty ? 'on' : ''}" data-dd="party" aria-haspopup="listbox">${esc(opsParty || 'Контрагент')}<span class="tag-caret">${icon('chevdown', 16)}</span></button>
      ${tag('Статус', '', false)}
      ${tag('Сумма', '', false)}
    </div>
    </div>
    <div class="ops-bar">
      <span class="ops-total"><span>Всего</span> ${list.length}</span>
    </div>`;

  /* Сортировка: клик по заголовку — по этой колонке, повторный — обратно.
     Неактивная колонка — бледная двойная стрелка, активная — стрелка
     направления. По дате — с группами по дням, по остальным — плоский список. */
  const th = (key, label, cls = '') => {
    const on = opsSort.key === key;
    const ic = on ? (opsSort.dir === 'asc' ? 'up' : 'down') : 'sortud';
    return `<button class="th th-btn ${cls} ${on ? 'on' : ''}" data-ops-sort="${key}"
      aria-sort="${on ? (opsSort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}">${label}<span class="th-sort">${icon(ic, 16)}</span></button>`;
  };
  const head = `
    <div class="ops-grid ops-head">
      <span class="td-ck"><input type="checkbox" aria-label="Выбрать все"></span>
      ${th('party', 'Название компании')}
      <span class="th">Номер</span>
      ${th('status', 'Статус')}
      ${th('sum', 'Сумма', 'num')}
      ${th('date', 'Дата')}
    </div>`;

  const sgn = opsSort.dir === 'asc' ? 1 : -1;
  const dkey = o => o.d.split('.').reverse().join('');
  const cmp = {
    party:  (a, b) => a.party.replace(/^\S+\s«?/, '').localeCompare(b.party.replace(/^\S+\s«?/, ''), 'ru'),
    status: (a, b) => OPS_ST[a.st].label.localeCompare(OPS_ST[b.st].label, 'ru'),
    sum:    (a, b) => (a.t === 'in' ? a.sum : -a.sum) - (b.t === 'in' ? b.sum : -b.sum),
    date:   (a, b) => dkey(a).localeCompare(dkey(b)),
  }[opsSort.key];
  const row = (o, k) => `
            <div class="ops-grid ops-row">
              <span class="td-ck"><input type="checkbox" aria-label="Выбрать"></span>
              <span class="ops-main">
                <span class="ops-ava">${icon('rub', 24)}</span>
                <span class="ops-b"><b>${esc(o.party)}</b><span>${esc(o.purpose)}</span></span>
              </span>
              <span class="td">${OPS.indexOf(o) + 101}</span>
              <span class="td"><span class="badge ${OPS_ST[o.st].cls}">${OPS_ST[o.st].label}</span></span>
              <span class="td num ${o.t}"><b>${o.t === 'in' ? '+' : '−'}${o.sum.toLocaleString('ru-RU')}</b>&nbsp;₽</span>
              <span class="td td-date">${esc(o.d)}</span>
            </div>`;

  // Порция: сначала порядок, потом срез; итоги дня — по всем операциям дня
  const ordered = [...list].sort((a, b) => sgn * cmp(a, b) || dkey(b).localeCompare(dkey(a)));
  const vis = new Set(pageSlice('ops', ordered));
  const body = opsSort.key !== 'date'
    ? `<div class="ops-day"><div class="ops-rows">${ordered.filter(o => vis.has(o)).map(row).join('')}</div></div>`
    : [...days].filter(d => list.some(o => o.d === d && vis.has(o))).sort((a, b) => sgn * dkey({ d: a }).localeCompare(dkey({ d: b }))).map(d => {
    const rows = list.filter(o => o.d === d);
    const inSum = rows.filter(o => o.t === 'in').reduce((s, o) => s + o.sum, 0);
    const outSum = rows.filter(o => o.t === 'out').reduce((s, o) => s + o.sum, 0);
    const shut = opsShut.has(d);
    return `
      <div class="ops-day ${shut ? 'shut' : ''}">
        <button class="ops-grid ops-day-head" data-ops-day="${d}" aria-expanded="${!shut}">
          <span class="tw ${shut ? '' : 'open'}">${icon('chevron', 20)}</span>
          <span class="ops-day-t"><b>${esc(rows[0].day)}</b><span class="ops-day-n">${plural(rows.length, 'операция', 'операции', 'операций')}</span></span>
          <span></span><span></span>
          <span class="num ops-day-sum">
            ${inSum ? `<i class="in">+${inSum.toLocaleString('ru-RU')}</i>` : ''}
            ${outSum ? `<i>−${outSum.toLocaleString('ru-RU')}</i>` : ''}
          </span>
          <span class="td td-date">${esc(d)}</span>
        </button>
        <div class="ops-rows">
          ${rows.filter(o => vis.has(o)).map(row).join('')}
        </div>
      </div>`;
  }).join('');

  return `
    <div class="ops-sec">
      <div class="ops-head-row">
        <h2 class="ops-title">Лента операций</h2>
        <button class="ops-fold ${opsMini ? '' : 'open'}" data-ops-fold="1" aria-expanded="${!opsMini}">${opsMini ? 'Развернуть' : 'Свернуть'}${icon('chevdown', 20)}</button>
      </div>
      ${opsMini ? '' : filters}
      <div class="ops-table">
        ${list.length ? head + body + pagerBar(list.length, 'ops') : `<div class="empty"><div class="empty-i quiet">${icon('statement', 32)}</div><b>Операций нет</b><span>По выбранным фильтрам ничего не нашлось. Снимите фильтр по счёту или направлению.</span></div>`}
      </div>
    </div>`;
}

/* ═══════════════════════════════════════════════════════════════════
   Фиолетовая область — виджет баллов «Альфа-Выгодно»
   Баланс баллов, прогресс до вывода и ОДНО следующее действие.
   Следующее действие зависит от роли: предпринимателю — ближайшее
   задание; бухгалтеру — доступное ему задание или то, что ему поручили.
   Баллы — компании: вывести их может только владелец, это сказано прямо.
   ═══════════════════════════════════════════════════════════════════ */
function nextTask() { return openTasks()[0] || null; }

/* Виджет — компактный и спокойный: одна иллюстрация (3D-монета «А»),
   сумма, фиолетовая полоса до вывода и ОДНО действие. Пока порог не пройден —
   строка «ещё N ₽ до вывода»; пройден — одна кнопка «Вывести N ₽» (без
   дублирующей строки «можно вывести»). Нижняя часть — следующее задание;
   когда заданий нет, её просто нет, без «всё выполнено». */
/* Варианты полосы прогресса до вывода (переключаются в песочнице).
   Все про одно: порог 3 000 ₽, задание = 500 ₽. */
/* У каждого варианта свой виджет прогресса баллов (переключатель в песочнице — для сравнения) */
const CONCEPT_BAR = { flow: 'forecast', inbox: 'rings', packs: 'segments', hub: 'gauge', pulse: 'gauge', mono: 'gauge' };
let barStyle = 'forecast';
function progressBar(p, t) {
  const n = Math.round(POINTS.threshold / POINTS.per);          // 6 делений
  const got = Math.min(n, Math.floor(points / POINTS.per));
  const nextAdd = t && !p.ready ? Math.min(100 - p.pct, t.points / POINTS.threshold * 100) : 0;
  if (barStyle === 'segments') return `
    <div class="pb-seg" role="progressbar" aria-valuenow="${points}" aria-valuemax="${POINTS.threshold}">
      ${Array.from({ length: n }, (_, i) => `<i class="${i < got ? 'on' : i === got && t && !p.ready ? 'next' : ''}"></i>`).join('')}
    </div>`;
  if (barStyle === 'forecast') return `
    <div class="bar bonus-bar pb-fc" role="progressbar" aria-valuenow="${points}" aria-valuemax="${POINTS.threshold}">
      <i style="width:${p.pct}%"></i>${nextAdd ? `<b style="left:${p.pct}%;width:${nextAdd}%"></b>` : ''}
    </div>`;
  return `<div class="bar bonus-bar"><i style="width:${p.pct}%"></i></div>`;
}

function bonusWidget() {
  const p = payout();
  const owner = role === 'owner';
  const t = nextTask();
  const can = Math.floor(points / POINTS.step) * POINTS.step;
  const lv = LEVELS_PL[COMPANY_LEVEL];

  const action = p.ready
    ? (owner
        ? `<button class="btn btn-sm btn-dark bonus-cta" data-withdraw="1">Вывести ${esc(money(can))}</button>`
        : `<div class="bonus-note">${esc(money(can))} можно вывести — это делает владелец</div>`)
    : `<div class="bonus-note">${points
        ? `<span class="nw">Ещё ${esc(money(POINTS.threshold - points))}</span> <span class="nw">до${NB}вывода</span>`
        : `Выводите рублями от ${esc(money(POINTS.threshold))} или оплачивайте сервисы партнёров`}</div>`;

  let next = '';
  if (t) {
    next = `
      <button class="bonus-task bonus-task-card" data-task="${t.id}">
        <img src="${taskImg(t)}" alt="">
        <span><span class="bonus-k task-k">${icon('task', 16)}${owner ? 'Полезно для бизнеса' : 'Ускорит работу'}</span><b>${esc(t.title)}</b>
          <span class="bonus-meta"><span class="bonus-pts nw">+${t.points}${icon('points', 16, 'pts')}</span><span class="bonus-min">${t.min}${NB}мин</span></span></span>
        <span class="bonus-go">${icon('chevron', 20)}</span>
      </button>`;
  } else if (owner || !passedDocs().length) {
    /* Все задания выполнены: та же карточка, чтобы место не пустело */
    next = `
      <div class="bonus-task bonus-task-card is-done">
        <img src="assets/loyalty/check.png" alt="">
        <span><span class="bonus-k task-k">${icon('task', 16)}${owner ? 'Полезно для бизнеса' : 'Ускорить работу'}</span><b>${owner ? 'Всё полезное подключено' : 'Работа уже ускорена'}</b>
          <span class="bonus-done-note">Баллы ещё начисляются за${NB}операции</span></span>
      </div>`;
  } else if (!owner && passedDocs().length) {
    next = `
      <button class="bonus-task" data-passed="1">
        <span class="bonus-task-i">${icon('user', 24)}</span>
        <span><span class="bonus-k">Поручено вам</span><b>${esc(plural(passedDocs().length, 'документ', 'документа', 'документов'))} от владельца</b></span>
      </button>`;
  }

  return `
    <div class="bonus-top">
      <img class="bonus-coin" src="assets/loyalty/coin-a.png" alt="">
      <div class="bonus-head">
        <b>Альфа-Выгодно</b>
      </div>
    </div>
    ${barStyle === 'gauge' ? gaugeBlock(p, lv, action) : barStyle === 'rings' ? ringsBlock(p, lv, action) : `
    <div class="bonus-sum">${esc(points.toLocaleString('ru-RU'))}${icon('points', 28, 'pts')}</div>
    ${progressBar(p, t)}
    ${action}`}
    ${next ? `<div class="bonus-next">${next}</div>` : ''}
    ${concept === 'hub' ? boostStrip() : ''}
    ${barStyle === 'rings' || barStyle === 'gauge' ? '' : `
    <!-- Уровень: подпись внизу слева и монета справа — одна сущность.
         Монета, как иллюстрации на баннерах, уходит за правый и нижний край. -->
    <div class="bonus-level-cap"><b>${esc(lv.name)}</b><span class="nw">вывод до ${esc(money(lv.limit))}/мес</span></div>
    <img class="bonus-level-art" src="assets/loyalty/${lv.img}.png" alt="" title="${esc(lv.name)} · вывод до ${esc(money(lv.limit))} в месяц">`}`;
}

/* Вариант «Кольца»: двойное круговое кольцо вокруг монеты уровня.
   Внешнее — активность до следующего уровня (критерий уровня в открытых
   правилах не найден — это гипотеза, считаем выполненные задания).
   Внутреннее — баллы до порога вывода. */
const LEVEL_PATH = { done: 3, need: 5, next: 'золотого' };
/* Вариант «Спидометр»: полукольцо заполняется слева направо до порога
   вывода, монета уровня встаёт из-за линии горизонта; под линией — сумма
   и пояснение. Цвета — фиолетовый баллов и его светлый вариант. */
/* Сегменты шкалы — кольцевые секторы со слегка скруглёнными углами.
   Крайние уходят ниже горизонта, там их углы прячутся за краем. */
function gaugeSegs(fill = 'var(--fill)') {
  const cx = 100, cy = 100, r0 = 69.5, r1 = 82.5, cr = 2.6, gap = 2.2, N = 6;
  const P = (r, a) => [cx + r * Math.cos(a), cy - r * Math.sin(a)];
  const f = ([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`;
  const seg = (a0, a1) => {               // a0 > a1, радианы, против часовой от оси X
    const o = cr / r1, n = cr / r0;
    const A = P(r1, a0 - o), B = P(r1, a1 + o), C = P(r1, a1), D = P(r1 - cr, a1);
    const E = P(r0 + cr, a1), F = P(r0, a1), G = P(r0, a1 + n), H = P(r0, a0 - n);
    const I = P(r0, a0), J = P(r0 + cr, a0), K = P(r1 - cr, a0), L = P(r1, a0);
    return `<path d="M ${f(A)} A ${r1} ${r1} 0 0 1 ${f(B)} Q ${f(C)} ${f(D)} L ${f(E)} Q ${f(F)} ${f(G)} A ${r0} ${r0} 0 0 0 ${f(H)} Q ${f(I)} ${f(J)} L ${f(K)} Q ${f(L)} ${f(A)} Z" fill="${fill}"/>`;
  };
  const deg = Math.PI / 180, step = 180 / N;
  return Array.from({ length: N }, (_, i) => {
    let a0 = (180 - i * step - (i ? gap / 2 : 0)) * deg, a1 = (180 - (i + 1) * step + (i < N - 1 ? gap / 2 : 0)) * deg;
    if (i === 0) a0 = 200 * deg;           // уходит под горизонт
    if (i === N - 1) a1 = -20 * deg;
    return seg(a0, a1);
  }).join('');
}
const GTAIL = 100 * 18 / 238.76;
const gaugeDash = v => v <= 0 ? 0 : v + GTAIL + (v >= 100 ? GTAIL : 0);
let gaugePrev = 0;
addEventListener('coingl-ready', () => window.CoinGL.attach(document.querySelector('.gauge-sky'), Math.min(1, points / POINTS.threshold)));
/* Шкала спидометра заполняется анимацией: от прошлого значения к новому */
function animateGauge() {
  // 3D-монета Three.js встаёт на место картинки; ракурс — от прогресса
  window.CoinGL?.attach(document.querySelector('.gauge-sky'), Math.min(1, points / POINTS.threshold));
  const paths = document.querySelectorAll('.bonus-gauge .g-pt, .bonus-gauge .g-neon, .bonus-gauge .g-inner');
  if (!paths.length) return;
  const to = Math.round(Math.min(1, points / POINTS.threshold) * 100);
  if (to === gaugePrev || matchMedia('(prefers-reduced-motion: reduce)').matches) { gaugePrev = to; return; }
  const da = (el, v) => el.classList.contains('g-pt') ? `${gaugeDash(v)} 300` : `${v} 100`;
  paths.forEach(el => el.animate([{ strokeDasharray: da(el, gaugePrev) }, { strokeDasharray: da(el, to) }],
    { duration: 1200, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' }));
  gaugePrev = to;
}
function gaugeBlock(p, lv, action) {
  const pct = Math.round(Math.min(1, points / POINTS.threshold) * 100);
  return `
    <div class="bonus-gauge" role="img" aria-label="Баллы ${points} из ${POINTS.threshold}">
      <div class="gauge-sky" style="--gk:${Math.round(Math.max(0, Math.min(1, (Math.min(1, points / POINTS.threshold) - .5) / .5)) * 100)}%">
        <svg class="gauge-glow-svg" viewBox="-24 -24 248 128" aria-hidden="true">
          <defs><linearGradient id="gaugeGradGlow" gradientUnits="userSpaceOnUse" x1="14" y1="0" x2="186" y2="0"><stop offset="0" style="stop-color:var(--violet)"/><stop offset=".45" style="stop-color:var(--violet)"/><stop offset=".72" style="stop-color:var(--red, #EF3124)"/><stop offset="1" style="stop-color:var(--red, #EF3124)"/></linearGradient></defs>
          <path class="g-pt g-glowline" d="M 24 118 L 24 100 A 76 76 0 0 1 176 100 L 176 118" pathLength="${100 + 2 * 100 * 18 / 238.76}" fill="none" stroke="url(#gaugeGradGlow)" stroke-width="26" stroke-dasharray="${gaugeDash(pct)} 300"/>
        </svg>
        <svg viewBox="-24 -24 248 128" aria-hidden="true">
          <defs><linearGradient id="gaugeGrad" gradientUnits="userSpaceOnUse" x1="14" y1="0" x2="186" y2="0"><stop offset="0" style="stop-color:var(--violet)"/><stop offset=".45" style="stop-color:var(--violet)"/><stop offset=".72" style="stop-color:var(--red, #EF3124)"/><stop offset="1" style="stop-color:var(--red, #EF3124)"/></linearGradient></defs>
          <defs><radialGradient id="gaugeGlow" cx="0.5" cy="1" r="1"><stop offset="0" stop-color="var(--violet)" stop-opacity=".45"/><stop offset=".55" stop-color="var(--violet)" stop-opacity=".14"/><stop offset="1" stop-color="var(--violet)" stop-opacity="0"/></radialGradient></defs>
          <filter id="gaugeNeon" x="-40%" y="-60%" width="180%" height="220%"><feGaussianBlur stdDeviation="5"/></filter>
          <mask id="gaugeFade" maskUnits="userSpaceOnUse" x="-24" y="-24" width="248" height="128"><rect x="-24" y="-24" width="248" height="128" fill="url(#gaugeFadeG)"/></mask>
          <radialGradient id="gaugeFadeG" gradientUnits="userSpaceOnUse" cx="100" cy="100" r="96"><stop offset=".6" style="stop-color:#000"/><stop offset=".8" style="stop-color:#555"/><stop offset=".97" style="stop-color:#fff"/></radialGradient>
          ${gaugeSegs()}
          <mask id="gaugeFill" maskUnits="userSpaceOnUse" x="-40" y="-40" width="280" height="180"><path class="g-pt" d="M 24 118 L 24 100 A 76 76 0 0 1 176 100 L 176 118" pathLength="${100 + 2 * 100 * 18 / 238.76}" fill="none" stroke="#fff" stroke-width="40" stroke-dasharray="${gaugeDash(pct)} 300"/></mask><mask id="gaugeGlowMask" maskUnits="userSpaceOnUse" x="-40" y="-40" width="280" height="180"><path class="g-pt" d="M 24 118 L 24 100 A 76 76 0 0 1 176 100 L 176 118" pathLength="${100 + 2 * 100 * 18 / 238.76}" fill="none" stroke="#fff" stroke-width="90" stroke-dasharray="${gaugeDash(pct)} 300"/></mask>
          <g mask="url(#gaugeFill)">${gaugeSegs('url(#gaugeGrad)')}</g>
        </svg>
        ${(() => { /* Метафора «баллы → рубли»: до середины пути — монета «А»,
             дальше она перетекает в монету с рублём; у порога вывода — рубль */
          const t = Math.min(1, points / POINTS.threshold), k = Math.max(0, Math.min(1, (t - .5) / .5));
          return `<img class="gauge-coin" src="assets/loyalty/coin-a.png" alt="" style="opacity:${(1 - k).toFixed(2)};transform:translate(-50%,42%) rotateY(${(k * 90).toFixed(0)}deg)">
            <img class="gauge-coin rub" src="assets/loyalty/coin-rub.png" alt="" style="opacity:${k.toFixed(2)};transform:translate(-50%,42%) rotateY(${((1 - k) * -90).toFixed(0)}deg)">`; })()}
      </div>
      <div class="gauge-ground">
        <div class="bonus-sum">${esc(points.toLocaleString('ru-RU'))}${icon('points', 28, 'pts')}</div>
        ${action}
      </div>
    </div>`;
}

function ringsBlock(p, lv, action) {
  const arc = (r, f) => { const c = 2 * Math.PI * r; return `stroke-dasharray="${c * f} ${c}"`; };
  const lvF = Math.min(1, LEVEL_PATH.done / LEVEL_PATH.need);
  const ptF = Math.min(1, points / POINTS.threshold);
  return `
    <div class="bonus-rings">
      <div class="ring" role="img" aria-label="Баллы ${points} из ${POINTS.threshold}; до ${LEVEL_PATH.next} уровня ${LEVEL_PATH.done} из ${LEVEL_PATH.need}">
        <svg viewBox="0 0 112 112" aria-hidden="true">
          <defs><linearGradient id="ptsGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--violet-tint)"/><stop offset="1" stop-color="var(--violet)"/></linearGradient></defs>
          <circle class="r-bg" cx="56" cy="56" r="52"/><circle class="r-pt" cx="56" cy="56" r="52" stroke="url(#ptsGrad)" ${arc(52, ptF)}/>
        </svg>
        <img src="assets/loyalty/${lv.img}.png" alt="${esc(lv.name)}" title="${esc(lv.name)} · вывод до ${esc(money(lv.limit))} в месяц">
      </div>
      <div class="ring-info">
        <div class="bonus-sum">${esc(points.toLocaleString('ru-RU'))}${icon('points', 28, 'pts')}</div>
        ${action}
      </div>
    </div>`;
}

function renderBanners() {
  const host = $('#banners');
  if (!host) return;
  const inWidget = nextTask()?.id;
  const list = (BANNERS[role] || BANNERS.owner).filter(b => !b.task || b.task !== inWidget).slice(0, 3);
  host.innerHTML = list.map(b => `
    <button class="tile tile-${b.tone}" data-banner="${esc(b.title)}"><b>${esc(b.title)}</b><span>${esc(b.text)}</span><img src="assets/${b.img}.png" alt=""></button>`).join('');
}

function withdraw() {
  const can = Math.floor(points / POINTS.step) * POINTS.step;
  if (role !== 'owner' || can < POINTS.threshold) return;
  points -= can;
  toast(`${can.toLocaleString('ru-RU')} ₽ придут на счёт в течение дня`);
  render();
}

/* ═══ Сборка ═══ */


/* ═══════════════════════════════════════════════════════════════════
   Концепция 4 — Центр управления
   Другая компоновка всей главной: тёмная карта баланса с действиями
   внутри, дела — доской по срокам (сегодня / неделя / позже / у банка),
   справа — Альфа-Выгодно и предложения банка компактным списком.
   Верхняя полоса быстрых действий и плитки баннеров в этом варианте
   не нужны — они собраны в карту баланса и в правую колонку.
   ═══════════════════════════════════════════════════════════════════ */
const HUB_ACC = [
  { id: 'all',  t: 'Все счета',          sum: 12570880.95 },
  { id: '4512', t: 'Расчётный ··4512',   sum: 9840300.00 },
  { id: '7781', t: 'Расчётный ··7781',   sum: 1730580.95 },
  { id: '0930', t: 'Накопительный ··0930', sum: 1000000.00 },
];
let hubAcc = 'all', hubDay = '', hubTab = 'cal';
const HUB_ACTS = [
  ['create', 'Создать платёж', true], ['self', 'Себе в Альфа-Банк'], ['import', 'Импорт'],
  ['getstmt', 'Выписка'], ['letterbank', 'Письмо в банк'],
];
function hubCols() {
  const a = actDocs().filter(docFilter);
  const week = d => !d.hot && dueKey(d) <= '20261206';   // до воскресенья 06.12
  return [
    { id: 'today', title: 'Сегодня до 18:00', hot: true, list: a.filter(d => d.hot) },
    { id: 'week',  title: 'На этой неделе', list: a.filter(week) },
    { id: 'later', title: 'Следующая неделя и позже', list: a.filter(d => !d.hot && !week(d)) },
    { id: 'bank',  title: 'У банка', wait: true, list: byCat('bank') },
  ];
}
function hubCard(d) {
  const c = CAT(d.cat);
  return `<div class="hcard ${d.hot ? 'hot' : ''}">
    <button class="hcard-main" data-open="${d.id}">
      <span class="hcard-top"><span class="hcard-act">${icon(d.cat, 16)}${esc(catTitle(c))}</span>${d.fresh ? '<span class="kstatus blue">Новый</span>' : ''}</span>
      <b class="hcard-party">${esc(d.party)}</b>
      <span class="hcard-sum">${d.sum ? esc(money(d.sum)) : esc(d.kind)}</span>
    </button>
    ${catLevel(c) === 'act' ? `<button class="btn btn-sm ${d.hot ? 'btn-red' : 'btn-fill'} hcard-go" data-do="${d.id}">${esc(c.act)}</button>` : ''}
  </div>`;
}
function viewHub() {
  if (hubPage === 'boosts') return boostsPage();
  const a = actDocs(), hot = a.filter(d => d.hot);
  // Лента дат: день — чипс с суммой текстом; под лентой — документы выбранного дня
  const WD = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
  const keyOf = d => dueKey(d);
  const days = [];
  for (let k = 0; k < 8; k++) { const dt = new Date(2026, 11, 3 + k); days.push({ key: `2026${String(dt.getMonth() + 1).padStart(2, '0')}${String(dt.getDate()).padStart(2, '0')}`, wd: k === 0 ? 'Сегодня' : WD[dt.getDay()], d: dt.getDate() }); }
  const last = days.at(-1).key;
  const bucket = d => { const k = keyOf(d); return k <= last ? k : 'later'; };
  days.push({ key: 'later', wd: 'Позже', d: '' });
  const pool = a.filter(docFilter);
  const cells = days.map(x => ({ ...x, list: pool.filter(d => bucket(d) === x.key) }));
  if (!cells.some(c => c.key === hubDay && c.list.length)) hubDay = (cells.find(c => c.list.length) || cells[0]).key;
  const cur = cells.find(c => c.key === hubDay);
  const short = n => n >= 1e6 ? `${(n / 1e6).toLocaleString('ru-RU', { maximumFractionDigits: 2 })} млн ₽` : n >= 1e3 ? `${Math.round(n / 1e3)} тыс ₽` : n ? `${n} ₽` : '—';
  // Только дни, где есть платежи; две ровные строки: день · сумма и количество
  const MON = 'дек';
  const strip = cells.filter(c => c.list.length).map(c => `<button class="dchip ${c.key === hubDay ? 'on' : ''} ${c.key === TODAY ? 'today' : ''}" data-hub-day="${c.key}">
      <span class="dchip-top"><span class="dchip-d">${c.key === TODAY ? 'Сегодня' : c.key === 'later' ? 'Позже' : `${esc(c.wd)}, ${c.d} ${MON}`}</span><span class="dchip-n" title="${esc(plural(c.list.length, 'документ', 'документа', 'документов'))}">${c.list.length}</span></span>

    </button>`).join('');
  const bank = byCat('bank');
  // Вкладки: календарь (всё, что требует действия, по дням) + каждая категория дел целиком
  const HT = [['cal', 'Календарь платежей', a.length, hot.length > 0], ...['sign', 'pay', 'send', 'draft', 'fix', 'rej', 'bank'].map(id => [id, id === 'bank' ? 'В работе у банка' : catTitle(CAT(id)), byCat(id).length, !!(byCat(id).length && DUE[id]?.hot)])];
  // Вертикальный список разделов слева: календарь · действия · ожидание · у банка
  const SEP = { sign: 1, draft: 1, bank: 1 };
  const tabs = `<nav class="hub-nav" role="tablist" aria-label="Дела">${HT.map(([id, t, n, hotN]) =>
    `${SEP[id] ? '<i class="hub-nav-sep"></i>' : ''}<button role="tab" aria-selected="${hubTab === id}" class="${hubTab === id ? 'on' : ''}" data-hub-tab="${id}" ${n || id === 'cal' ? '' : 'disabled'}>${icon(id === 'cal' ? 'calendar' : id, 20)}<span>${esc(t)}</span><span class="cnt ${hotN ? 'hot' : ''}">${n}</span></button>`).join('')}</nav>`;
  const catList = hubTab !== 'cal' ? byCat(hubTab) : null;
  const board = `<div class="hub-cal">
      ${tabs}
      <div class="hub-cal-body">
      ${catList ? (catList.length ? batchBody(catList, { catId: hubTab, mode: 'inline' }) : emptyState(EMPTY_SEG[hubTab] || { title: 'Здесь пусто', text: 'Документы появятся, когда будут.' })) : `
      <div class="dstrip" role="tablist" aria-label="Дни">${strip}</div>
      ${cur.list.length ? batchBody(cur.list, { catId: cur.list[0].cat, mode: 'inline' }) : ''}`}
      </div>
    </div>`;

  const offers = [...(BANNERS[role] || BANNERS.owner).filter(b => !b.task).slice(0, 3), { title: 'Депозит для бизнеса', text: 'Доход на свободный остаток', img: 'banners/savings-stack' }];
  return `
  <div class="hub">
    <div class="hub-main">
      <div class="hub-top">
      <section class="hub-balance ${window.__balOpen ? 'bal-open' : ''}">
        <img class="hub-art-m" src="assets/loyalty/coin-rub.png" alt="">
        <div class="hub-bal-top hub-assets"><a class="hub-asset"><img src="assets/figma/asset-accounts.svg" alt=""><span><b>Счета</b><i>3 счёта в рублях</i></span></a><a class="hub-asset"><img src="assets/figma/asset-cards.png" alt=""><span><b>Бизнес-карты</b><i>2 карты</i></span></a></div>
        ${(a => { const [r, k] = a.sum.toFixed(2).split('.'); return `<div class="bal-head"><span class="bal-k">На счетах сейчас</span><div class="hub-bal-sum">${Number(r).toLocaleString('ru-RU')}<span>,${k} ₽</span></div><button type="button" class="bal-tog" data-bal-tog="1" aria-expanded="${!!window.__balOpen}" aria-label="Подробнее о балансе">${icon('chevdown', 20)}</button></div>`; })(HUB_ACC.find(a => a.id === hubAcc))}
        <div class="hub-bal-sub">Доступно к подключению 5 000 000 ₽ · переводите себе бесплатно</div>
        ${hubForecast()}
        <div class="hub-acts">
          ${HUB_ACTS.map(([ic, t, main]) => `<button class="hub-act ${main ? 'main' : ''}">${icon(ic, 20)}<span>${esc(t)}</span></button>`).join('')}
          <button class="hub-act">${icon('chevdown', 20)}<span>Ещё</span></button>
        </div>
      </section>
      <nav class="hub-acts-m" aria-label="Быстрые действия">${HUB_ACTS.map(([ic, t, main]) => `<button class="hub-qa ${main ? 'main' : ''}"><span class="hub-qa-i">${icon(ic, 24)}</span><span>${esc(t).replace('Альфа-Банк', 'Альфа‑Банк').replace(/ (в|на|из) /g, ' $1' + NB)}</span></button>`).join('')}<button class="hub-qa"><span class="hub-qa-i">${icon('chevdown', 24)}</span><span>Ещё</span></button></nav>

      ${(() => {
        /* Три состояния строки: горит сегодня · срочного нет, но дела есть · дел нет */
        if (hot.length) return `<section class="hub-pulse hot">
          <img src="assets/empty/hourglass.png" alt="">
          <span class="hub-pulse-b"><b>${plural(hot.length, 'документ', 'документа', 'документов')} — сегодня до 18:00</b><b class="hp-short">${hot.length} срочных до${NB}18:00</b>
            <span>Всего ${plural(a.length, 'документ ждёт', 'документа ждут', 'документов ждут')} ваших действий на ${esc(money(sumOf(a)))}</span></span>
          <span class="hp-docs">${hot.slice(0, 3).map(d => `<span class="hp-doc"><span>${esc(d.party)}</span><b>${esc(money(d.sum))}</b></span>`).join('')}${hot.length > 3 ? `<span class="hp-more">и${NB}ещё ${hot.length - 3}</span>` : ''}</span>
          <button class="btn btn-red" data-review="${hot.map(d => d.id).join(',')}">Разобрать срочные</button></section>`;
        if (a.length) {
          // Срочного нет — строка становится входом в полезное (Альфа-Выгодно): весь каталог,
          // а не одно решение, чтобы не дублировать виджет справа. Дела — мелкой строкой ниже.
          const next = a.slice().sort((x, y) => dueKey(x).localeCompare(dueKey(y)))[0], k = dueKey(next);
          const when = k < '99999999' ? (dt => `${['вс','пн','вт','ср','чт','пт','сб'][dt.getDay()]}, ${dt.getDate()} дек`)(new Date(+k.slice(0, 4), +k.slice(4, 6) - 1, +k.slice(6))) : '';
          const left = openTasks(), pts = left.reduce((n, t) => n + (t.points || 0), 0);
          return `<section class="hub-pulse calm2">
            <div class="c2-head"><b class="c2-t">Срочных дел нет</b>
              <span class="c2-txt">Самое время посмотреть бусты и сервисы, которые ускорят рабочие процессы</span>
              ${pts ? `<span class="c2-gain">За подключение <span class="c2-pts">до +${pts.toLocaleString('ru-RU')}${icon('points', 16)}</span></span>` : ''}</div>
            <button class="btn c2-go" data-task-all="1">Смотреть возможности${icon('chevron', 16)}</button></section>`;
        }
        return `<section class="hub-pulse done">
          <img src="assets/empty/check-violet.png" alt="">
          <span class="hub-pulse-b"><b>Вас ничего не ждёт</b><span>Документы подписаны и отправлены — можно заняться бизнесом</span></span></section>`;
      })()}
      </div>

      <div class="hub-board-h">
        <h2 class="sec-title">${homeTabs()}</h2>
      </div>
      ${board}
    </div>

    <aside class="hub-side">
      <div class="hub-bonus-slot"></div>
      <section class="hub-offers">
        <h3>Предложения банка</h3>
        ${offers.map(b => `<button class="hub-offer" data-banner="${esc(b.title)}"><img src="assets/${b.img}.png" alt=""><span><b>${esc(b.title)}</b><i>${esc(b.text)}</i></span>${icon('chevron', 16)}</button>`).join('')}
        <button class="hub-offers-all" data-task-all="1">Все предложения${icon('chevron', 16)}</button>
      </section>
    </aside>
  </div>
  ${handBlock()}`;
}

const VIEWS = { flow: viewFlow, inbox: viewInbox, packs: viewPacks, hub: viewHub, pulse: (...a) => hubPage === 'boosts' ? '<div class="pz-gam">' + boostsPage() + '</div>' : window.viewPulse(...a), mono: (...a) => hubPage === 'boosts' ? '<div class="pz-gam">' + boostsPage() + '</div>' : window.viewPulse(...a), queue: viewQueue };   // queue — ранняя версия варианта 4, в переключателе не показывается, открывается по ?c=queue

/** Переключатель профиля стоит в самом дашборде, а не в тёмных лесах:
 *  в пилоте банка он «одной кнопкой» и является частью продукта. Он общий
 *  для всех четырёх концепций и работает поверх развилки A/B. */
function renderRole() {
  const host = $('#role');
  if (!hasAcct) {
    host.innerHTML = `<span class="role-solo" title="В компании нет второго пользователя с бухгалтерскими правами">Предприниматель · один пользователь</span>`;
    return;
  }
  host.innerHTML = `
    <div class="roles" role="tablist" aria-label="Профиль">
      <i class="roles-thumb" aria-hidden="true"></i>
      ${Object.values(ROLES).map(r => `
        <button role="tab" aria-selected="${role === r.id}" class="${role === r.id ? 'on' : ''}" data-role="${r.id}" title="${r.tab}" aria-label="${r.tab}">${icon(r.id === 'owner' ? 'BriefcaseLine24Icon' : 'DocumentStackLine24Icon', 20)}<span>${r.tab}</span></button>`).join('')}
    </div>`;
  /* Плашка-бегунок: стартует с прошлого места и с пружинкой едет к новому */
  const box = host.querySelector('.roles'), on = box.querySelector('button.on'), th = box.querySelector('.roles-thumb');
  if (!on) return;
  const bx = box.getBoundingClientRect(), orc = on.getBoundingClientRect(), to = { x: orc.left - bx.left - box.clientLeft, w: orc.width };
  th.style.cssText = `transform:translateX(${to.x}px);width:${to.w}px;transition:none`;
  if (roleThumb && (roleThumb.x !== to.x) && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    /* Едет без перелёта — не выходит за подложку. «Пружинит» сжатием:
       в пути сужается, у цели слегка дрожит и возвращается к размеру.
       Масштаб всегда ≤ 1, поэтому края не вылезают за отступ. */
    /* Резиновая пружина, посчитанная покадрово: бегунок разгоняется и
       вытягивается, у цели «впечатывается» (сжимается по X, чуть
       раздаётся по Y) и затухающими колебаниями возвращается к форме. */
    /* Перетекание: передний край бежит первым, задний догоняет —
       плашка вытягивается каплей и стягивается на новом месте.
       Оба края всегда внутри подложки. */
    const a = roleThumb.x, b = to.x, w = to.w, N = 36, frames = [];
    const ease = (t, p) => t < .5 ? Math.pow(2 * t, p) / 2 : 1 - Math.pow(2 - 2 * t, p) / 2;
    const fast = t => 1 - Math.pow(1 - t, 3), slow = t => ease(t, 2.4);
    const right = b > a;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const lead = fast(t), trail = slow(t);
      const l = a + (b - a) * (right ? trail : lead), r = a + w + (b - a) * (right ? lead : trail);
      frames.push({ transform: `translateX(${l.toFixed(2)}px)`, width: `${(r - l).toFixed(2)}px` });
    }
    th.animate(frames, { duration: 320, easing: 'linear' });
  }
  roleThumb = to;
}
let roleThumb = null;
let catThumb = null;
let inboxThumb = null;
/* Перетекание плашки-бегунка: передний край бежит первым, задний догоняет.
   Возвращает новое положение, чтобы следующий раз стартовать отсюда. */
function liquidThumb(box, prev) {
  const on = box?.querySelector('button.on'), th = box?.querySelector('.seg-thumb');
  if (th && !on) { th.style.opacity = '0'; return null; }   // выбрана вкладка в другой строке
  if (!on || !th) return prev;
  th.style.opacity = '';
  // offset* не зависят от анимации появления модалки (scale), в отличие от getBoundingClientRect
  const to = { x: on.offsetLeft, w: on.offsetWidth };
  th.style.cssText = `transform:translateX(${to.x}px);width:${to.w}px`;
  if (prev && prev.x !== to.x && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const a = prev.x, b = to.x, fr = [], N = 36;
    const ease = (t, p) => t < .5 ? Math.pow(2 * t, p) / 2 : 1 - Math.pow(2 - 2 * t, p) / 2;
    const fast = t => 1 - Math.pow(1 - t, 3), slow = t => ease(t, 2.4);
    for (let i = 0; i <= N; i++) {
      const t = i / N, lead = fast(t), trail = slow(t);
      const l = a + (b - a) * (b > a ? trail : lead), rr = a + prev.w + (b - a) * (b > a ? lead : trail) + (to.w - prev.w) * t;
      fr.push({ transform: `translateX(${l.toFixed(2)}px)`, width: `${(rr - l).toFixed(2)}px` });
    }
    th.animate(fr, { duration: 320, easing: 'linear' });
  }
  return to;
}
/* После загрузки шрифтов и при ресайзе ширины кнопок меняются — подравнять */
function syncRoleThumb() {
  const on = document.querySelector('.roles button.on'), th = document.querySelector('.roles-thumb');
  if (!on || !th) return;
  const bx = on.parentElement.getBoundingClientRect(), orc = on.getBoundingClientRect(); roleThumb = { x: orc.left - bx.left - on.parentElement.clientLeft, w: orc.width };
  th.style.cssText = `transform:translateX(${roleThumb.x}px);width:${roleThumb.w}px;transition:none`;
}
document.fonts?.ready.then(syncRoleThumb);
addEventListener('load', syncRoleThumb);
addEventListener('resize', syncRoleThumb);

/** Заполняет статичные data-ic настоящими иконками кита. */
function paintIcons(root = document) {
  root.querySelectorAll('[data-ic]').forEach(el => {
    if (el.dataset.icDone) return;
    const svg = icon(el.dataset.ic, +(el.dataset.icSize || 20));
    el.insertAdjacentHTML('afterbegin', svg);
    el.dataset.icDone = '1';
  });
}

function render() {
  syncAbTabs();
  // Виджет баллов один: в «Центре» он переезжает в правую колонку, в остальных — на место
  const bonus = $('#bonus'), money = document.querySelector('.money');
  if (bonus.parentElement !== money) money.insertBefore(bonus, $('#banners'));
  document.body.classList.toggle('c-hub', concept === 'hub');
  document.body.classList.toggle('c-pulse', concept === 'pulse' || concept === 'mono'); document.body.classList.toggle('c-mono', concept === 'mono');
  if (!VIEWS[concept]) concept = 'flow';
  homeTab = 'cases';
  $('#unified').innerHTML = VIEWS[concept]();
  if (concept === 'hub') document.querySelector('.hub-bonus-slot')?.appendChild(bonus);
  inboxThumb = liquidThumb(document.querySelector('.iseg'), inboxThumb);
  $('#ops').innerHTML = opsFeed();
  // Витрина полезного — в самом низу, после ленты операций: третья встреча
  if ($('#grow')) $('#grow').innerHTML = growBlock();
  $('#bonus').innerHTML = bonusWidget();
  renderBanners();
  animateGauge();
  renderRole();
  const N = NOTES[concept], li = a => a.map(x => `<li>${x}</li>`).join('');
  $('#note').innerHTML = `<div class="ann"><div class="ann-col"><b class="ann-h">${N.name} · что изменено</b><ul>${li(N.changed)}</ul></div>`
    + `<div class="ann-col"><b class="ann-h">Гипотеза — почему так</b><p>${N.hypothesis}</p></div>`
    + `<div class="ann-col"><b class="ann-h">Что протестировать</b><ul>${li(N.test)}</ul></div></div>`
    + `<br><span class="ab-note">${AB[ab].name} — ${(concept === 'packs' || concept === 'hub') && ab === 'b' ? 'клик по документу открывает <b>окно с листанием ‹ ›</b> по текущему списку (пакету или дню), с подписью «и далее». Список на странице не раскрывается.' : AB[ab].text}</span>`
    + `<br><span class="ab-note role-note"><b>${ROLES[role].tab}</b> — ${ROLES[role].note}</span>`;
  renderViewer();
  syncBell();
  // Телефон: строка срочного — сразу под балансом, до виджета баллов и баннеров
  document.querySelectorAll('.urgent.moved').forEach(x => x.remove());
  const urg = document.querySelector('#unified > .urgent'), col = document.querySelector('.money-col');
  if (urg && col && matchMedia('(max-width: 768px)').matches) { urg.classList.add('moved'); col.after(urg); }
}

/* ═══ События ═══ */

document.addEventListener('click', e => {
  const go = e.target.closest('[data-dtip-go]');
  if (go) { e.preventDefault(); e.stopPropagation(); return openTask(go.dataset.dtipGo); }
  const tg = e.target.closest('[data-dtip]');
  if (tg) { e.preventDefault(); e.stopPropagation(); tipSeen.add(tg.dataset.dtip); tg.classList.toggle('show'); return; }
  const ut = e.target.closest('.ut');
  if (ut) { ut.parentElement.querySelectorAll('.ut').forEach(x => x.classList.toggle('on', x === ut)); return; }
  const t = e.target.closest('[data-cat],[data-doc],[data-task],[data-task-all],[data-do],[data-reject],[data-bulk],[data-close],[data-nav],[data-step],[data-seg],[data-skip],[data-sweep], [data-pack], [data-rec-do],[data-rec-open],[data-page-more],[data-page-size],[data-all-cases],[data-review],[data-hub-acc],[data-hub-day],[data-hub-tab],[data-hand-fold],[data-home-tab],[data-hot-open],[data-ops-party], [data-rec-apply],[data-clear],[data-open],[data-finish],[data-pass],[data-pass-bulk],[data-hand],[data-passed],[data-role],[data-ops-dir],[data-ops-sort],[data-banner],[data-undo],[data-recall],[data-confirm-go],[data-cat-seg],[data-ops-fold],[data-rec],[data-prod],[data-hint-shut],[data-ops-acc],[data-ops-day],[data-doc-toggle],[data-take-back],[data-case-clear],[data-case-hot],[data-case-mine],[data-case-period],[data-case-kind],[data-list-sort],[data-withdraw],[data-ttab],[data-tsort],[data-tmore],[data-tbulk]');
  if (!t) return;
  const D = t.dataset;

  // Профиль и лента операций — вне логики просмотра документа
  if (D.role) {
    if (D.role === role) return;
    role = D.role;
    inboxSeg = 'act'; inboxSel = null; qi = 0; picked.clear(); viewer = null; expanded = null; docOpen.clear();
    return render();
  }
  // Теги работают как переключатели: повторный клик снимает фильтр
  if (D.rec) { expanded = expanded === 'rec' ? null : 'rec'; return render(); }
  if (D.prod) { if (viewer?.kind === 'product') { viewer = null; render(); } return toast(`${D.prod} — откроется страница продукта`); }
  if (D.opsFold) {
    opsMini = !opsMini;
    // свернуть — все дни закрыты; развернуть — все открыты
    opsShut = opsMini ? new Set(OPS.map(o => o.d)) : new Set();
    return render();
  }
  if (D.undo) { $('#toast').classList.remove('on'); return lastDone && recallDocs(lastDone, 'undo'); }
  if (D.recall) return recallDocs([D.recall], 'recall');
  if (D.banner) { const b = [...(BANNERS.owner || []), ...(BANNERS.acct || [])].find(x => x.title === D.banner); if (b) { viewer = { kind: 'product', b }; return render(); } }
  if (D.hintShut) { hintShut.add(D.hintShut); return render(); }
  if (D.opsSort) {
    const k = D.opsSort;
    opsSort = opsSort.key === k
      ? { key: k, dir: opsSort.dir === 'desc' ? 'asc' : 'desc' }
      : { key: k, dir: k === 'party' || k === 'status' ? 'asc' : 'desc' };
    return render();
  }
  if (D.opsDir) { opsDir = opsDir === D.opsDir ? 'all' : D.opsDir; return render(); }
  if (D.opsAcc) { opsAcc = D.opsAcc; pageReset('ops'); return render(); }
  if (D.opsParty !== undefined) { opsParty = D.opsParty === '' ? '' : OPS_PARTIES()[+D.opsParty]; pageReset('ops'); return render(); }
  if (D.opsDay) { opsShut.has(D.opsDay) ? opsShut.delete(D.opsDay) : opsShut.add(D.opsDay); return render(); }

  if (D.close !== undefined) return closeViewer();
  if (D.seg) { inboxSeg = D.seg; inboxSel = null; picked.clear(); pageReset('inbox'); return render(); }
  if (D.clear) { picked.clear(); return render(); }
  if (D.skip !== undefined) { qi++; return render(); }
  // «Сводка»: кнопка раскрывает самую срочную категорию прямо в разбивке,
  // а не запускает листание по одному.
  if (D.pageMore) { const p = pg(D.pageMore); p.shown += p.size || PAGE_DEF(); return render(); }
  if (D.pageSize) { const [k, n] = D.pageSize.split(':'); pg(k).size = +n; pageReset(k); return render(); }
  if (D.hotOpen) { picked.clear(); docOpen.clear(); pageReset('batch'); closeBell(); viewer = { kind: 'hot' }; return render(); }
  if (D.homeTab) { homeTab = D.homeTab; return render(); }
  if (D.handFold) { handFold = !handFold; return render(); }
  if (D.hubTab) { hubTab = D.hubTab; picked.clear(); docOpen.clear(); pageReset('batch'); return render(); }
  if (D.hubDay) { hubDay = D.hubDay; picked.clear(); docOpen.clear(); pageReset('batch'); return render(); }
  if (D.hubAcc) { hubAcc = D.hubAcc; return render(); }
  if (D.review) return openDocs(D.review.split(','), 0);
  if (D.allCases) { picked.clear(); docOpen.clear(); tblTab = 'all'; pageReset('tbl'); viewer = { kind: 'all' }; return render(); }
  if (D.recDo) { const r = docRec(docs.find(x => x.id === D.recDo)); return r && applyRec(r); }
  if (D.recOpen) { const r = docRec(docs.find(x => x.id === D.recOpen)); if (!r) return; if (r.task) return openTask(r.task); viewer = { kind: 'rec', doc: D.recOpen }; return render(); }
  if (D.recApply) { const r = docRec(docs.find(x => x.id === viewer.doc)); viewer = null; return r && applyRec(r); }
  if (D.pack) { picked.clear(); docOpen.clear(); packOpen = D.pack; pageReset('batch'); return render(); }
  if (D.sweep) {
    const first = levelCats('act').filter(c => count(c.id)).sort((a, b) => b.weight - a.weight)[0];
    if (first) { openCat(first.id); document.querySelector(`[data-cat="${first.id}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    return;
  }
  if (D.docToggle) {
    if (e.target.closest('.ck, .dtip, .rec-cell') || String(getSelection())) return;
    // B · модалка в «Пакетах» и «Центре»: документ открывается в окне с листанием по текущему списку
    if (ab === 'b' && (concept === 'packs' || concept === 'hub') && !e.target.closest('.viewer')) {
      const ids = [...t.closest('.batch').querySelectorAll('.brow-main[data-doc-toggle]')].map(x => x.dataset.docToggle);
      return openDocs(ids, Math.max(0, ids.indexOf(D.docToggle)));
    }
    return toggleDoc(D.docToggle);
  }
  if (D.nav) { if (viewer.kind === 'docs') return slideDoc(+D.nav); viewer.i = Math.max(0, Math.min(viewer.ids.length - 1, viewer.i + (+D.nav))); return render(); }
  if (D.step !== undefined) { viewer.step = 'doc'; viewer.i = +D.step; return render(); }

  if (D.cat) return openCat(D.cat);
  if (D.doc) {
    if (concept === 'inbox' && ab === 'a') { inboxSel = D.doc; return render(); }
    const ids = (CATS.some(c => c.id === inboxSeg) ? byCat(inboxSeg) : []).map(x => x.id);
    return openDocs(ids.length ? ids : [D.doc], Math.max(0, ids.indexOf(D.doc)));
  }
  if (D.open) return openDocs([D.open]);
  if (D.taskAll !== undefined) { viewer = { kind: 'catalog', seg: role }; return render(); }
  if (D.catSeg) { viewer.seg = D.catSeg; return render(); }
  if (D.task) return openTask(D.task);
  if (D.finish) return finishTask(D.finish);

  if (D.withdraw) return withdraw();
  if (D.ttab) { tblTab = D.ttab; tblLimit = 10; pageReset('tbl'); picked.clear(); return render(); }
  if (D.tsort) { tblSort = { key: D.tsort, dir: tblSort.key === D.tsort ? -tblSort.dir : 1 }; return render(); }
  if (D.tmore) { tblLimit += 10; return render(); }
  if (D.tbulk) { const ids = docs.filter(d => picked.has(d.id) && d.cat === D.tbulk).map(d => d.id); return doAction(ids, 'do'); }
  if (D.caseClear) { caseQ = ''; caseHot = false; caseMine = false; casePeriod = null; caseKind = null; picked.clear(); render(); return $('#case-q')?.focus(); }
  if (D.casePeriod) { casePeriod = casePeriod === D.casePeriod ? null : D.casePeriod; picked.clear(); return render(); }
  if (D.caseKind) { caseKind = caseKind === D.caseKind ? null : D.caseKind; picked.clear(); return render(); }
  if (D.listSort) { listSort = D.listSort; return render(); }
  if (D.caseHot) { caseHot = !caseHot; picked.clear(); return render(); }
  if (D.caseMine) { caseMine = !caseMine; picked.clear(); return render(); }
  if (D.takeBack) return takeBack(D.takeBack.split(','));
  if (D.passed) return openPassed();
  if (D.hand) return handAct(D.hand);
  if (D.pass) return passDoc([D.pass]);
  if (D.passBulk) {
    const ids = picked.size ? [...picked] : byCat(D.passBulk).map(d => d.id);
    return passDoc(ids);
  }

  if (D.do) return doAction([D.do], 'do');
  if (D.reject) return doAction([D.reject], 'reject');
  if (D.bulk) {
    const scope = searchActive() ? searchHits().filter(d => d.cat === D.bulk) : byCat(D.bulk);
    const ids = D.ids ? D.ids.split(',') : picked.size ? [...picked] : scope.map(d => d.id);
    // Пачку больше одного документа подтверждаем итогом: ошибка стоит дорого
    if (ids.length > 1) { viewer = { kind: 'confirm', cat: D.bulk, ids }; return render(); }
    return doAction(ids, 'do');
  }
  if (D.confirmGo) { const ids = viewer.ids; viewer = null; return doAction(ids, 'do'); }
});

document.addEventListener('change', e => {
  if (e.target.matches('[data-ops-acc-sel]')) { opsAcc = e.target.value; return render(); }
  // «Выбрать все» в шапке пачки
  if (e.target.matches('[data-pick-all]')) {
    const key = e.target.dataset.pickAll;
    const list = key === 'tbl' ? tblRows().slice(0, tblLimit)
      : key === 'passed' ? passedDocs()
      : searchActive() ? searchHits().filter(d => d.cat === key) : byCat(key);
    list.forEach(d => e.target.checked ? picked.add(d.id) : picked.delete(d.id));
    return render();
  }
  const cb = e.target.closest('[data-pick]');
  if (!cb) return;
  cb.checked ? picked.add(cb.dataset.pick) : picked.delete(cb.dataset.pick);
  render();
});

// Клавиатура: стрелки листают документы, Esc закрывает. Для разбора пачки
// это быстрее мыши, а именно так с банком и работают.
document.addEventListener('keydown', e => {
  if (!viewer) return;
  if (e.key === 'Escape') return closeViewer();
  if (viewer.kind !== 'docs' || viewer.step !== 'doc') return;
  if (e.key === 'ArrowLeft' && viewer.i > 0) { viewer.i--; render(); }
  if (e.key === 'ArrowRight' && viewer.i < viewer.ids.length - 1) { viewer.i++; render(); }
});

/* ═══ Панель песочницы ═══ */

document.querySelectorAll('.lab-tab').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('.lab-tab').forEach(x => x.classList.remove('on'));
  b.classList.add('on');
  concept = b.dataset.concept;
  barStyle = CONCEPT_BAR[concept] || barStyle;
  opsDefault();
  qi = 0; picked.clear(); inboxSel = null; viewer = null; expanded = null; docOpen.clear();
  caseQ = ''; caseHot = false; caseMine = false; casePeriod = null; caseBig = false;
  render();
}));

document.querySelectorAll('.ab-tab').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('.ab-tab').forEach(x => x.classList.remove('on'));
  b.classList.add('on');
  if (b.disabled) return;
  ab = b.dataset.ab;
  picked.clear(); expanded = null; docOpen.clear();
  render();
}));

const sel = $('#state');
sel.innerHTML = Object.entries(PRESETS).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('');
sel.addEventListener('change', () => { presetId = sel.value; loadPreset(presetId); render(); });
/* Состояния данных — списком с пояснениями вместо системного выпадающего списка */
const STATE_HINT = { base: '16 документов, бусты не собраны', rush: '29 документов, всё горит', calm: 'Одно дело в работе', nocase: 'Дел нет — только у банка',
  solo: 'Руководитель без бухгалтера', payout: 'До вывода баллов чуть-чуть', taught: 'Все 7 бустов собраны', newbie: 'Счёт только открыт — запуск и тур' };
const paintStates = () => { const box = document.querySelector('.lab-states'); if (!box) return;
  box.innerHTML = Object.entries(PRESETS).map(([k, v]) => `<button type="button" role="radio" aria-checked="${k === presetId}" class="lab-state ${k === presetId ? 'on' : ''}" data-state="${k}"><b>${esc(v.label)}</b><em>${esc(STATE_HINT[k] || '')}</em></button>`).join(''); };
document.addEventListener('click', e => { const b = e.target.closest('[data-state]'); if (!b) return; sel.value = b.dataset.state; sel.dispatchEvent(new Event('change')); paintStates(); });
document.addEventListener('click', e => { if (e.target.closest('[data-lab-close]')) document.body.classList.remove('lab-open'); });
paintStates();

loadPreset(presetId);
render();
paintIcons();

/* ═══ Карусель заданий: прокрутка мышью без полосы прокрутки ═══
   1. Зажать и тянуть влево-вправо. Если карточку протянули больше чем
      на 5 px, клик по ней не срабатывает — иначе после перетаскивания
      открывалось бы задание.
   2. Колёсико над каруселью листает её вбок, пока есть куда. У края
      прокрутка отдаётся странице, чтобы не застревать на карусели.
   Обработчики делегированы на документ: карусель перерисовывается. */
(() => {
  let drag = null;
  document.addEventListener('pointerdown', e => {
    const el = e.target.closest('.tasks');
    if (!el || e.button !== 0 || e.pointerType === 'touch') return;
    drag = { el, x: e.clientX, left: el.scrollLeft, moved: false };
  });
  document.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) > 5) { drag.moved = true; drag.el.classList.add('dragging'); }
    if (drag.moved) drag.el.scrollLeft = drag.left - dx;
  });
  const end = () => {
    if (!drag) return;
    const d = drag; drag = null;
    if (d.moved) {
      d.el.classList.remove('dragging');
      // гасим клик, который браузер пришлёт после отпускания кнопки
      const stop = ev => { ev.stopPropagation(); ev.preventDefault(); };
      document.addEventListener('click', stop, { capture: true, once: true });
      setTimeout(() => document.removeEventListener('click', stop, { capture: true }), 0);
    }
  };
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', end);

  document.addEventListener('wheel', e => {
    const el = e.target.closest('.tasks');
    if (!el || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;   // тачпад листает вбок сам
    const max = el.scrollWidth - el.clientWidth;
    const atStart = el.scrollLeft <= 0, atEnd = el.scrollLeft >= max - 1;
    if ((e.deltaY < 0 && atStart) || (e.deltaY > 0 && atEnd)) return;  // край — страница
    e.preventDefault();
    el.scrollLeft += e.deltaY;
  }, { passive: false });
})();


/* Ввод в поиск дел. Перерисовка заменяет разметку, поэтому фокус и курсор
   возвращаем в поле — иначе после каждой буквы поле теряло бы фокус. */
document.addEventListener('input', e => {
  if (e.target.id !== 'case-q') return;
  const pos = e.target.selectionStart;
  caseQ = e.target.value; picked.clear(); docOpen.clear();
  render();
  const f = $('#case-q');
  if (f) { f.focus(); f.setSelectionRange(pos, pos); }
});
document.addEventListener('keydown', e => {
  if (e.target.id === 'case-q' && e.key === 'Escape' && caseQ) {
    caseQ = ''; render(); $('#case-q')?.focus();
  }
});


/* Вариант C — только для концепций со списком дел. В «Инбоксе» и «Очереди»
   своя механика, таблица там не имеет смысла: кнопка неактивна. */
function syncAbTabs() {
  const c = document.querySelector('.ab-tab[data-ab="c"]');
  if (!c) return;
  const ok = concept === 'flow';
  // Развилка показа пачки проверяет вопрос только «Одного потока» (A/B/C) и «Инбокса» (A/B).
  // В «Пакетах» и «Центре» своя механика — переключатель скрыт, чтобы не размывать сравнение.
  c.disabled = !ok;
  c.title = ok ? '' : 'Таблица — только для «Одного потока»: здесь своя механика';
  if (!ok && ab === 'c') {
    ab = 'a';
    document.querySelectorAll('.ab-tab').forEach(x => x.classList.toggle('on', x.dataset.ab === 'a'));
  }
}


/* ═══ Плавное раскрытие и сворачивание строки документа ═══
   Раньше по клику перерисовывалась вся модалка: она заново «появлялась»,
   список прыгал наверх, а строка возникала рывком. Теперь:
   — модалка не проигрывает появление повторно, прокрутка сохраняется;
   — раскрытие анимируется до реальной высоты содержимого (Web Animations);
   — сворачивание тоже плавное: сначала схлопываем, потом убираем. */
const EASE = 'cubic-bezier(.2,.8,.2,1)';
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function keepScroll(fn) {
  const saved = [...document.querySelectorAll('.batch-rows')].map(el => el.scrollTop);
  const winY = scrollY;
  fn();
  document.querySelectorAll('.batch-rows').forEach((el, i) => { if (saved[i] != null) el.scrollTop = saved[i]; });
  window.scrollTo(0, winY);
}

function toggleDoc(id) {
  const el = document.querySelector(`[data-detail="${id}"]`);
  if (docOpen.has(id)) {
    if (!el || reduceMotion()) { docOpen.delete(id); return keepScroll(render); }
    el.animate([{ height: el.scrollHeight + 'px', opacity: 1 }, { height: '0px', opacity: 0, paddingBottom: '0px' }],
      { duration: 200, easing: EASE, fill: 'forwards' })
      .finished.then(() => { docOpen.delete(id); keepScroll(render); });
    el.closest('.brow, .trow')?.classList.remove('open');
    return;
  }
  docOpen.add(id);
  keepScroll(render);
  const opened = document.querySelector(`[data-detail="${id}"]`);
  if (opened && !reduceMotion()) {
    const h = opened.scrollHeight;
    opened.animate([{ height: '0px', opacity: 0 }, { height: h + 'px', opacity: 1 }],
      { duration: 260, easing: EASE });
  }
}



/* ═══ Карусель заданий «как в плеере» (cover flow), зацикленная ═══════
   Карточка в центре — ровная и ближе всех; соседи поворачиваются к ней,
   уменьшаются и уходят вглубь. Колода отрисована трижды: когда прокрутка
   уходит в крайнюю копию, незаметно перескакиваем в среднюю. */
(() => {
  let raf = 0;
  const setW = deck => deck.scrollWidth / 3;
  const loop = deck => {
    if (+deck.dataset.n <= 2) return;
    const w = setW(deck);
    if (deck.scrollLeft < w * .5 || deck.scrollLeft > w * 1.5) {
      deck.style.scrollBehavior = 'auto'; deck.style.scrollSnapType = 'none';
      const shift = deck.scrollLeft < w * .5 ? w : -w;
      deck.scrollLeft += shift;
      if (deck._tw?.isActive()) { deck._to += shift; deck._tw.kill(); deck._tw = gsap.to(deck, { scrollLeft: deck._to, duration: .45, ease: 'power3.out' }); }
      requestAnimationFrame(() => { deck.style.scrollBehavior = ''; deck.style.scrollSnapType = ''; });
    }
  };
  const flow = () => {
    raf = 0;
    document.querySelectorAll('.qdeck:not(.flat)').forEach(deck => {
      loop(deck);
      const box = deck.getBoundingClientRect(), mid = box.left + box.width / 2;
      deck.querySelectorAll('.qcard').forEach(c => {
        const r = c.getBoundingClientRect(), w = c.offsetWidth;
        const d = ((r.left + r.width / 2) - mid) / (w * .72);
        const a = Math.max(-1, Math.min(1, d)), ad = Math.min(Math.abs(d), 3);
        c.style.transform = `perspective(1100px) translateY(var(--lift, 0px)) translateZ(${-ad * 60}px) rotateY(${-a * 34}deg) scale(${1 - ad * .06})`;
        c.style.zIndex = String(100 - Math.round(ad * 10));
        c.style.opacity = String(1 - Math.max(0, ad - 2) * .6);
        c.classList.toggle('is-center', ad < .5);
      });
    });
  };
  const ask = () => { if (!raf) raf = requestAnimationFrame(flow); };
  document.addEventListener('scroll', e => { if (e.target.classList?.contains('qdeck')) ask(); }, true);
  addEventListener('resize', ask);
  new MutationObserver(() => {
    const deck = document.querySelector('.qdeck');
    if (deck && !deck.dataset.flow && !deck.classList.contains('flat')) {
      deck.dataset.flow = '1';
      const n = +deck.dataset.n, cards = deck.querySelectorAll('.qcard');
      // в центре — первая карточка средней копии
      const c = cards[n > 2 ? n : 0];
      if (c) { deck.style.scrollBehavior = 'auto'; deck.scrollLeft += c.getBoundingClientRect().left + c.offsetWidth / 2 - (deck.getBoundingClientRect().left + deck.clientWidth / 2); deck.style.scrollBehavior = ''; }
    }
    ask();
  }).observe(document.body, { childList: true, subtree: true });
  ask();
})();

/* ═══ Плавная прокрутка карусели на GSAP ═════════════════════════════
   Нативный доводчик выключен: он перескакивает рывком. Колесо листает
   по одной карточке, перетаскивание мышью/пальцем ведёт карусель за
   рукой, а при отпускании GSAP с инерцией доводит до ближайшей карточки. */
(() => {
  if (!window.gsap) return;
  const centerOf = (deck, c) => deck.classList.contains('flat')
    ? deck.scrollLeft + c.getBoundingClientRect().left - deck.getBoundingClientRect().left
    : deck.scrollLeft + c.getBoundingClientRect().left + c.offsetWidth / 2 - (deck.getBoundingClientRect().left + deck.clientWidth / 2);
  const nearest = (deck, shift = 0) => {
    const cards = [...deck.querySelectorAll('.qcard')];
    const flat = deck.classList.contains('flat');
    const mid = deck.getBoundingClientRect().left + (flat ? 0 : deck.clientWidth / 2);
    let i = 0, best = 1e9;
    cards.forEach((c, k) => { const r = c.getBoundingClientRect(), dd = Math.abs((flat ? r.left : r.left + r.width / 2) - mid); if (dd < best) { best = dd; i = k; } });
    const c = cards[Math.max(0, Math.min(cards.length - 1, i + shift))];
    return c ? centerOf(deck, c) : deck.scrollLeft;
  };
  const glide = (deck, to, dur = .7) => { deck._to = to; return (deck._tw = gsap.to(deck, { scrollLeft: to, duration: dur, ease: 'power3.out', overwrite: true })); };

  // Колесо/тачпад: одно движение — одна карточка
  let wheelLock = 0;
  document.addEventListener('wheel', e => {
    const deck = e.target.closest?.('.qdeck');
    if (!deck) return;
    const dx = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    e.preventDefault(); e.stopImmediatePropagation();
    if (Math.abs(dx) < 4 || performance.now() < wheelLock) return;
    wheelLock = performance.now() + 260;
    glide(deck, nearest(deck, dx > 0 ? 1 : -1), .65);
  }, { capture: true, passive: false });

  // Перетаскивание (мышь и палец): ведём за рукой, отпустили — инерция + доводка
  let drag = null;
  document.addEventListener('pointerdown', e => {
    const deck = e.target.closest?.('.qdeck');
    if (!deck || e.button !== 0) return;
    gsap.killTweensOf(deck);
    drag = { deck, x: e.clientX, left: deck.scrollLeft, t: performance.now(), v: 0, lx: e.clientX, moved: false };
    e.stopImmediatePropagation();
  }, true);
  document.addEventListener('pointermove', e => {
    if (!drag) return;
    const now = performance.now(), dx = e.clientX - drag.x;
    if (Math.abs(dx) > 4) drag.moved = true;
    drag.v = (e.clientX - drag.lx) / Math.max(1, now - drag.t); drag.lx = e.clientX; drag.t = now;
    drag.deck.scrollLeft = drag.left - dx;
    e.stopImmediatePropagation();
  }, true);
  const end = e => {
    if (!drag) return;
    const { deck, v, moved } = drag; drag = null;
    if (!moved) return;
    const step = Math.max(-3, Math.min(3, Math.round(-v * 1.6)));
    glide(deck, nearest(deck, step), .9);
    // клик после перетаскивания не открывает задание
    const stop = ev => { ev.stopPropagation(); ev.preventDefault(); };
    document.addEventListener('click', stop, { capture: true, once: true });
    setTimeout(() => document.removeEventListener('click', stop, true), 50);
  };
  document.addEventListener('pointerup', end, true);
  document.addEventListener('pointercancel', end, true);
})();

/* Тултип тега у документа рисуется поверх страницы (position: fixed),
   иначе его обрезают прокручиваемые контейнеры пачки. */
(() => {
  const pop = document.createElement('div');
  pop.className = 'dtip-pop dtip-float'; pop.setAttribute('role', 'tooltip');
  document.body.appendChild(pop);
  let cur = null, hideT = 0;
  const show = tag => {
    clearTimeout(hideT);
    if (cur === tag && pop.classList.contains('on')) return;
    cur = tag;
    pop.innerHTML = tag.querySelector('.dtip-pop').innerHTML;
    const r = tag.getBoundingClientRect();
    const right = r.right + 12 + 280 < innerWidth;
    pop.classList.toggle('side', right);
    pop.style.left = (right ? r.right + 12 : Math.max(8, r.left)) + 'px';
    pop.style.top = (right ? r.top - 4 : r.bottom + 8) + 'px';
    pop.classList.add('on');
    tipSeen.add(tag.dataset.dtip);
  };
  const hide = () => { hideT = setTimeout(() => { pop.classList.remove('on'); cur = null; }, 160); };
  document.addEventListener('pointerover', e => {
    const tag = e.target.closest?.('.dtip, .bmedal');
    if (tag) show(tag); else if (e.target.closest?.('.dtip-float')) clearTimeout(hideT); else if (cur) hide();
  });
  document.addEventListener('focusin', e => { const tag = e.target.closest?.('.dtip, .bmedal'); if (tag) show(tag); });
  document.addEventListener('click', e => {
    const tag = e.target.closest?.('.dtip, .bmedal');
    if (tag) show(tag); else if (!e.target.closest?.('.dtip-float')) { pop.classList.remove('on'); cur = null; }
  }, true);
  addEventListener('scroll', () => { pop.classList.remove('on'); cur = null; }, true);
})();

/* Подсказки кнопок-решений — плавающий тултип кита над кнопкой: в фиксированном
   слое, поэтому не режется прокруткой списка и не наезжает на текст ячейки. */
(() => {
  let tipEl = null;
  const hide = () => { tipEl?.remove(); tipEl = null; };
  const show = el => {
    hide();
    tipEl = document.createElement('div');
    tipEl.className = 'ktip'; tipEl.setAttribute('role', 'tooltip'); tipEl.textContent = el.dataset.tip;
    document.body.appendChild(tipEl);
    const b = el.getBoundingClientRect(), t = tipEl.getBoundingClientRect();
    tipEl.style.left = Math.min(innerWidth - t.width - 8, Math.max(8, b.left + b.width / 2 - t.width / 2)) + 'px';
    tipEl.style.top = (b.top - t.height - 8) + 'px';
  };
  document.addEventListener('mouseover', e => { const el = e.target.closest('.rec-go[data-tip], .br-node[data-tip], .tag-i[data-tip], .iso-p[data-tip]'); el ? (tipEl?.textContent !== el.dataset.tip || !tipEl) && show(el) : hide(); });
  document.addEventListener('focusin', e => { const el = e.target.closest?.('.rec-go[data-tip]'); el ? show(el) : hide(); });
  addEventListener('scroll', hide, true);
  document.addEventListener('click', hide);
})();


/* Выпадающий список фильтра — Select кита: белая панель r12, тень bluetint,
   пункты 40 px, выбранный с галочкой. Слой фиксированный — не режется
   горизонтальной прокруткой ряда фильтров. */
(() => {
  let menu = null, owner = null;
  const close = () => { menu?.remove(); menu = null; owner?.setAttribute('aria-expanded', 'false'); owner = null; };
  const open = btn => {
    const k = btn.dataset.dd;
    const items = k === 'acc'
      ? OPS_ACC.map(a => ({ v: a.id, t: a.id === 'all' ? 'Все счета' : a.label, on: opsAcc === a.id, attr: 'data-ops-acc' }))
      : [{ v: '', t: 'Все контрагенты', on: !opsParty }, ...OPS_PARTIES().map((p, i) => ({ v: String(i), t: p, on: opsParty === p }))].map(x => ({ ...x, attr: 'data-ops-party' }));
    menu = document.createElement('div');
    menu.className = 'kselect'; menu.setAttribute('role', 'listbox');
    menu.innerHTML = items.map(x => `<button role="option" aria-selected="${x.on}" class="${x.on ? 'on' : ''}" ${x.attr}="${esc(x.v)}"><span>${esc(x.t)}</span>${x.on ? icon('check', 20) : ''}</button>`).join('');
    document.body.appendChild(menu);
    const b = btn.getBoundingClientRect();
    menu.style.left = Math.min(b.left, innerWidth - menu.offsetWidth - 8) + 'px';
    menu.style.top = (b.bottom + 8) + 'px';
    owner = btn; btn.setAttribute('aria-expanded', 'true');
  };
  document.addEventListener('click', e => {
    const btn = e.target.closest('[data-dd]');
    if (btn) { e.stopPropagation(); const same = owner === btn; close(); if (!same) open(btn); return; }
    if (menu && !e.target.closest('.kselect')) close();
    if (e.target.closest('.kselect button')) setTimeout(close);
  }, true);
  addEventListener('scroll', e => { if (menu && !menu.contains(e.target)) close(); }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
})();

/* Режим «по одному»: документы листаются каруселью — палец ведёт карточку,
   отпустил дальше порога — уезжает, следующая въезжает с другой стороны.
   Кнопки ‹ › дают ту же анимацию. */
const docSheet = () => document.querySelector('.viewer.on .sheet');
function slideDoc(dir) {
  if (!(viewer && viewer.kind === 'docs')) return;
  const i = viewer.i + dir;
  const el = docSheet();
  if (i < 0 || i >= viewer.ids.length) { if (el) { el.style.transition = 'transform 240ms cubic-bezier(.2,.8,.2,1)'; el.style.transform = ''; } return; }
  const out = el ? el.animate([{ transform: el.style.transform || 'translateX(0)', opacity: 1 }, { transform: `translateX(${-dir * 100}%)`, opacity: 0 }],
    { duration: 200, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' }) : null;
  const next = () => {
    viewer.i = i; render();
    docSheet()?.animate([{ transform: `translateX(${dir * 100}%)`, opacity: 0 }, { transform: 'translateX(0)', opacity: 1 }],
      { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)' });
  };
  out ? out.finished.then(next) : next();
}
(() => {
  let x0 = null, y0 = 0, dx = 0, horiz = null;
  document.addEventListener('touchstart', e => {
    if (!(viewer && viewer.kind === 'docs' && viewer.ids.length > 1) || !e.target.closest('.viewer .sheet') || e.target.closest('button')) return;
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; horiz = null;
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (x0 === null) return;
    dx = e.touches[0].clientX - x0; const dy = e.touches[0].clientY - y0;
    if (horiz === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) horiz = Math.abs(dx) > Math.abs(dy);
    if (!horiz) return;
    const el = docSheet(), edge = (dx > 0 && viewer.i === 0) || (dx < 0 && viewer.i === viewer.ids.length - 1);
    if (el) { el.style.transition = 'none'; el.style.transform = `translateX(${edge ? dx / 4 : dx}px)`; }
  }, { passive: true });
  document.addEventListener('touchend', () => {
    if (x0 === null) return; x0 = null;
    if (!horiz) return;
    if (Math.abs(dx) > 60) slideDoc(dx < 0 ? 1 : -1);
    else { const el = docSheet(); if (el) { el.style.transition = 'transform 240ms cubic-bezier(.2,.8,.2,1)'; el.style.transform = ''; } }
  }, { passive: true });
})();


/* Колокольчик: бейдж срочного и короткий список уведомлений. Горящие документы —
   первой строкой, клик открывает то же окно, что кнопка баннера. Напоминание за 2 часа
   до 18:00 догоняет человека, если он ушёл с главной. */
let bellEl = null;
function closeBell() { bellEl?.remove(); bellEl = null; }
function syncBell() {
  const b = document.querySelector('.who-ic[data-ic="bell"]');
  if (!b) return;
  const n = hotDocs().length;
  b.dataset.n = n || '';
  b.classList.toggle('has-n', !!n);
}
document.addEventListener('click', e => {
  const b = e.target.closest('.who-ic[data-ic="bell"]');
  if (b) {
    if (bellEl) return closeBell();
    const hot = hotDocs();
    bellEl = document.createElement('div');
    bellEl.className = 'bell-pop'; bellEl.setAttribute('role', 'dialog'); bellEl.setAttribute('aria-label', 'Уведомления');
    bellEl.innerHTML = `<div class="bell-h">Уведомления</div>${hot.length ? `
      <button class="bell-item hot" data-hot-open="1"><span class="bell-dot"></span><span><b>${esc(plural(hot.length, 'документ', 'документа', 'документов'))} нужно подписать до 18:00</b><i>На сумму ${esc(money(sumOf(hot)))} · сейчас</i></span></button>
      <div class="bell-item"><span class="bell-dot soft"></span><span><b>Напомним в 16:00</b><i>Осталось 2 часа — банк принимает документы до 18:00</i></span></div>` : `
      <div class="bell-item"><span class="bell-dot soft"></span><span><b>Новых уведомлений нет</b><i>Срочное на сегодня закрыто</i></span></div>`}`;
    document.body.appendChild(bellEl);
    const r = b.getBoundingClientRect();
    bellEl.style.top = (r.bottom + 8) + 'px';
    bellEl.style.left = Math.max(8, Math.min(innerWidth - bellEl.offsetWidth - 8, r.right - bellEl.offsetWidth)) + 'px';
    return;
  }
  if (bellEl && !e.target.closest('.bell-pop')) closeBell();
}, true);

/* Телефон: панель песочницы (пояснения, варианты) скрыта и вызывается логотипом
   Альфа-Банка в левом верхнем углу — чтобы не занимала экран. */
(() => {
  const b = document.createElement('button');
  b.className = 'lab-toggle'; b.type = 'button';
  b.setAttribute('aria-label', 'Панель прототипа: варианты и пояснения');
  b.innerHTML = icon('logo', 40);
  document.body.appendChild(b);
  const set = on => { document.body.classList.toggle('lab-open', on); b.setAttribute('aria-expanded', on); };
  b.addEventListener('click', () => set(!document.body.classList.contains('lab-open')));
  document.querySelector('.lab')?.addEventListener('click', e => { if (e.target.closest('.lab-tab, .ab-tab') && matchMedia('(max-width: 768px)').matches) setTimeout(() => set(false), 150); });
  // Десктоп: та же панель — по клику на логотип «Альфа-Бизнес» в меню слева
  const brand = document.querySelector('.brand');
  if (brand) { brand.setAttribute('role', 'button'); brand.tabIndex = 0; brand.title = 'Панель прототипа: варианты и пояснения';
    brand.addEventListener('click', () => set(!document.body.classList.contains('lab-open')));
    brand.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); brand.click(); } }); }
  set(false);
  // клик мимо панели — закрыть (захват, чтобы клик по сайту не «проваливался» в действие)
  document.addEventListener('pointerdown', e => { if (!document.body.classList.contains('lab-open')) return; if (e.target.closest('.lab, .lab-toggle, .brand')) return; set(false); }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('lab-open')) set(false); });
})();

/* ═══ «Охота за бустами» — концепция «Центр» ═══
   Буст — медаль-шестигранник за полезное действие. В таблице дел — отдельная
   колонка со значком (наведение — что он даст именно в этой операции), в виджете
   «Альфа-Выгодно» — коллекция, отдельная страница — дерево из трёх веток. */
let hubPage = 'home', boostStyle = 'iso', boostSheet = false, isoRisen = false;
window.boostSelCur = () => boostSel;          // home | boosts
let boostSel = null, boostJust = null, medalSeq = 0;
const boostBranch = id => BOOST_BRANCHES.find(b => b.ids.includes(id));
function medal(id, state = 'own', size = 40, shape = 'hex') {
  const prize = id === 'prize';
  const b = prize ? { c1: TV('--violet'), c2: TV('--violet-600') } : boostBranch(id);
  const B = prize ? BOOST_PRIZE : BOOSTS[id];
  const g = `bm${id}${state}${++medalSeq}`;
  const hex = (r) => { const c = 32, pts = []; for (let k = 0; k < 6; k++) { const a = Math.PI / 180 * (60 * k - 90); pts.push(`${(c + r * Math.cos(a)).toFixed(1)},${(c + r * Math.sin(a)).toFixed(1)}`); } return pts.join(' '); };
  const own = state === 'own' || state === 'hero';
  const svg = `<svg viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true">
    <defs><linearGradient id="${g}a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${own ? b.c1 : '#F1F2F5'}"/><stop offset="1" stop-color="${own ? b.c2 : 'rgba(15,25,55,.16)'}"/></linearGradient>
      <linearGradient id="${g}b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${own ? b.c2 : '#FFFFFF'}"/><stop offset="1" stop-color="${own ? b.c1 : '#F4F5F7'}"/></linearGradient></defs>
    <polygon points="${hex(29)}" fill="url(#${g}a)" stroke="url(#${g}a)" stroke-width="5" stroke-linejoin="round"/>
    <polygon points="${hex(22)}" fill="url(#${g}b)" stroke="${own ? 'rgba(255,255,255,.35)' : state === 'avail' ? b.c2 : '#C9CDD4'}" stroke-width="${own ? 1.2 : 1.6}" ${state === 'avail' ? 'stroke-dasharray="3 2.6"' : ''} stroke-linejoin="round"/>
    ${own ? `<path d="M12 22 L32 10 L52 22 L52 27 Q32 17 12 27 Z" fill="#fff" opacity=".22"/>` : ''}
  </svg>`;
  return `<span class="medal is-${state}" data-mk="${id}|${state}${shape !== 'hex' ? '|' + shape : ''}" style="--mc:${b.c2};--ms:${size}px">${svg}<span class="medal-ic" style="color:${own ? '#fff' : state === 'avail' ? b.c2 : '#A4AAB4'}">${icon(B.ic, Math.round(size * .4))}</span></span>`;
}
/* Ячейка таблицы дел: значок буста, если у документа есть повод */
function boostCell(d) {
  if (concept !== 'hub') return '';
  if (!d.tip || !BOOSTS[d.tip.task] || role !== 'owner') return `<span class="brow-bst"></span>`;
  const id = d.tip.task, B = BOOSTS[id], t = TASKS.find(x => x.id === id), own = doneTasks.has(id);
  return `<span class="brow-bst"><span class="bmedal" tabindex="0" role="button" data-dtip="${id}" aria-label="${own ? `Буст «${esc(B.name)}»` : `Подарок за «${esc(t.title)}»`}">${own ? medal(id, 'own', 36) : '<span class="safe3d" style="--s:36px"></span>'}
    <span class="dtip-pop" role="tooltip"><span class="bpop-h">${own ? medal(id, 'own', 40) : '<span class="safe3d" style="--s:40px"></span>'}<span><b class="dtip-h">${own ? `Буст «${esc(B.name)}»` : 'Подарок в коллекцию'}</b><i>${esc(boostBranch(id).t)} · ${esc(boostBranch(id).sub)}</i></span></span>
      <span>${own ? `Получен. ${esc(B.effect)} — ${esc(B.stat)}` : `${esc(d.tip.text)}`}</span>
      ${own ? '' : `<span class="dtip-row"><span class="qpts">+${t.points}${icon('points', 16)}</span><span class="dtip-go" data-dtip-go="${id}">Подключить${icon('chevron', 16)}</span></span>`}</span></span></span>`;
}
/* Коллекция в виджете «Альфа-Выгодно» */
function boostStrip() {
  const all = BOOST_BRANCHES.flatMap(b => b.ids), got = all.filter(id => doneTasks.has(id)).length;
  const hero = all.find(id => !doneTasks.has(id)) || all[0];
  return `<button class="bw" data-boosts="1">
    <span class="bw-t"><b>Бизнес-бусты</b><span>${got} из ${all.length} собрано</span></span>
    <span class="bw-go">Прокачка бизнеса${icon('chevron', 16)}</span>
    <span class="bw-hero">${medal(hero, 'hero', 96)}</span>
  </button>`;
}
/* Карта бустов в трёх стилях: «Соты» — ячейки примыкают гранями, «Монеты» —
   круглые монеты с дугами, «Орбита» — монеты на орбите вокруг короны.
   Прогресс вокруг короны — сегменты: по одному на буст, в цвет его ветки. */
const BOOST_ORDER = ['t1', 't5', 't7', 't6', 't4', 't3', 't2'];
/* Заблокированы, пока не получен предыдущий буст ветки */
const BOOST_LOCK = { t5: 't1', t6: 't7', t4: 't2' };
const boostLocked = id => BOOST_LOCK[id] && !doneTasks.has(BOOST_LOCK[id]) && !doneTasks.has(id);   // по часовой от верха-слева
function boostRing(shape, owned, r, sw = 9) {
  const n = BOOST_ORDER.length, per = 700, gap = 14, seg = per / n;
  const el = (extra) => shape === 'round'
    ? `<circle cx="120" cy="120" r="${r}" fill="none" pathLength="${per}" transform="rotate(-90 120 120)" ${extra}/>`
    : `<polygon points="${Array.from({ length: 6 }, (_, k) => { const t = Math.PI / 180 * (60 * k - 90); return `${(120 + r * Math.cos(t)).toFixed(1)},${(120 + r * Math.sin(t)).toFixed(1)}`; }).join(' ')}" fill="none" pathLength="${per}" stroke-linejoin="round" ${extra}/>`;
  return `<svg class="br-ring" viewBox="0 0 240 240">${BOOST_ORDER.map((id, i) => { const on = owned.includes(id);
    return el(`class="rs ${on ? 'on' : ''} ${boostJust === id ? 'new' : ''}" stroke="${on ? boostBranch(id).c1 : 'rgba(15,25,55,.10)'}" stroke-width="${sw}" stroke-linecap="round" stroke-dasharray="${(seg - gap).toFixed(1)} ${(per - seg + gap).toFixed(1)}" stroke-dashoffset="${(-(i * seg) - gap / 2).toFixed(1)}"`); }).join('')}</svg>`;
}
function boostMap(owned, sel) {
    /* Пьедестал без 3D-движка: объём нарисован в SVG — колонны-цилиндры с боковым
       градиентом, три ступени-«таблетки» (эллипс крышки + боковина), чёткий светлый
       кант по кромкам. Подъём при наведении и рост при открытии — CSS. */
    const all = BOOST_ORDER;
    const CELLS = { t1: [0, -1], t5: [-1, 0], t7: [1, -1], t6: [1, 0], t3: [-1, 1], t4: [0, 1], t2: [-1, 2], prize: [0, 0] };
    const TOP = { prize: 1.0, t1: 1.6, t7: 1.6, t5: 1.25, t6: 1.25, t3: .45, t4: .45, t2: 0 };
    const W = 760, H = 760, U = 84, HU = 50, K = .4, R0 = .7 * U;
    const pos = id => { const [q, r] = CELLS[id], x = 1.87 * (q + r / 2), z = 1.62 * r; return [380 + x * U, 330 + z * U * .78 - TOP[id] * HU, z]; };
    const tierH = 9, tiers = [R0, .84 * R0, .68 * R0];
    const defs = `<defs>
      <linearGradient id="isoSide" x1="0" x2="1"><stop offset="0" stop-color="#DCE0E7"/><stop offset=".28" stop-color="#FFFFFF"/><stop offset=".62" stop-color="#EEF0F4"/><stop offset="1" stop-color="#C9CED8"/></linearGradient>
      <linearGradient id="isoTop" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#EEF0F4"/></linearGradient>
      <linearGradient id="isoFade" x1="0" y1="0" x2="0" y2="1"><stop offset=".35" stop-color="#fff"/><stop offset=".95" stop-color="#000"/></linearGradient>
      <mask id="isoMask"><rect width="${W}" height="${H}" fill="url(#isoFade)"/></mask>
      <radialGradient id="isoOrb" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#F7F8FA"/><stop offset=".55" stop-color="#C9CED8"/><stop offset="1" stop-color="#9AA2AF"/></radialGradient>
      <radialGradient id="isoShadow"><stop offset="0" stop-color="rgba(11,31,53,.32)"/><stop offset="1" stop-color="rgba(11,31,53,0)"/></radialGradient>
      ${BOOST_BRANCHES.concat([{ id: 'pz', c1: TV('--violet'), c2: TV('--violet-600') }, { id: 'gr', c1: '#E9EBEF', c2: '#C3C8D1' }]).map(b => `
        <linearGradient id="isoC_${b.id}" x1="0" x2="1"><stop offset="0" stop-color="${b.c2}"/><stop offset=".3" stop-color="${b.c1}"/><stop offset=".7" stop-color="${b.c1}"/><stop offset="1" stop-color="${b.c2}"/></linearGradient>
        <linearGradient id="isoGS_${b.id}" x1="0" x2="1"><stop offset="0" stop-color="${b.c2}"/><stop offset=".14" stop-color="${b.c1}"/><stop offset=".2" stop-color="#fff" stop-opacity=".75"/><stop offset=".27" stop-color="${b.c1}"/><stop offset=".72" stop-color="${b.c1}"/><stop offset=".8" stop-color="#fff" stop-opacity=".35"/><stop offset=".86" stop-color="${b.c1}"/><stop offset="1" stop-color="${b.c2}"/></linearGradient>
        <radialGradient id="isoGT_${b.id}" cx=".36" cy=".32" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset=".25" stop-color="#fff" stop-opacity=".25"/><stop offset=".6" stop-color="${b.c1}" stop-opacity="0"/><stop offset="1" stop-color="${b.c2}" stop-opacity=".55"/></radialGradient>
        <radialGradient id="isoG_${b.id}"><stop offset="0" stop-color="${b.c1}" stop-opacity=".38"/><stop offset="1" stop-color="${b.c1}" stop-opacity="0"/></radialGradient>
        <linearGradient id="isoT_${b.id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".6" stop-color="${b.c1}" stop-opacity="0"/></linearGradient>`).join('')}
    </defs>`;
    const cyl = (cx, y, r, h, side, top, extra = '') => `
      <path d="M${cx - r} ${y} L${cx - r} ${y - h} A${r} ${r * K} 0 0 0 ${cx + r} ${y - h} L${cx + r} ${y} A${r} ${r * K} 0 0 1 ${cx - r} ${y} Z" fill="${side}"/>
      <ellipse cx="${cx}" cy="${y - h}" rx="${r}" ry="${r * K}" fill="${top}" stroke="#fff" stroke-width="1.5"/>${extra}`;
    const order = ['prize', ...all].sort((a, b) => pos(a)[2] - pos(b)[2] || pos(a)[1] - pos(b)[1]);
    const ownN = all.filter(id => doneTasks.has(id)).length;
    const pillar = id => {
      const [cx, y0, zd] = pos(id), prize = id === 'prize', own = prize ? ownN === all.length : doneTasks.has(id), lock = !prize && boostLocked(id), b = prize ? { id: 'pz' } : boostBranch(id);
      const sc = prize ? 1.33 : 1, R1 = R0 * sc, th = tierH * sc;
      const tip = prize ? `Золотой лев · ${ownN} из ${all.length}` : `${BOOSTS[id].name} · ${boostBranch(id).t} · ${doneTasks.has(id) ? 'получен' : '+500 баллов'}`;
      // свой градиент ухода у каждой колонны: от её верха вниз; задние растворяются быстрее — ощущение глубины
      const fadeL = Math.min(150 + (zd + 2) * 45, H - y0 - 24), fid = `isoF_${id}`;
      // эллиптический уход в прозрачность: контур растворения повторяет дугу цилиндра
      const fade = `<radialGradient id="${fid}" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${y0}" r="${fadeL}" gradientTransform="translate(${cx} ${y0}) scale(${(R1 * 1.25 / fadeL).toFixed(3)} 1) translate(${-cx} ${-y0})"><stop offset="0" stop-color="#fff"/><stop offset=".6" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
        <mask id="m_${id}"><rect x="0" y="0" width="${W}" height="${H}" fill="url(#${fid})"/></mask>`;
      let y = y0, steps = ''; const lit = false, SD = lit ? 'url(#isoSideW)' : 'url(#isoSide)', TP = lit ? 'url(#isoTopW)' : 'url(#isoTop)';
      [.82 * R1, .64 * R1].forEach((r, i) => { const last = i === 1;
        steps += cyl(cx, y, r, th, last ? (own ? `url(#isoC_${b.id})` : SD) : SD, last ? (own ? `url(#isoC_${b.id})` : (lit ? '#F4F4F6' : '#E6E8ED')) : TP,
          last ? `
            <path d="M${cx - r} ${y} L${cx - r} ${y - th} A${r} ${r * K} 0 0 0 ${cx + r} ${y - th} L${cx + r} ${y} A${r} ${r * K} 0 0 1 ${cx - r} ${y} Z" fill="url(#isoGS_${own ? b.id : lit ? 'lt' : 'gr'})" opacity=".95"/>
            <path d="M${cx - r} ${y} A${r} ${r * K} 0 0 0 ${cx + r} ${y}" fill="none" stroke="${lit ? '#fff' : own ? (b.c2 || TV('--violet-600')) : '#C3C8D1'}" stroke-width="2" opacity=".55"/>
            <ellipse cx="${cx}" cy="${y - th}" rx="${r}" ry="${r * K}" fill="url(#isoGT_${own ? b.id : lit ? 'lt' : 'gr'})"/>
            <ellipse cx="${cx}" cy="${y - th}" rx="${r * .9}" ry="${r * K * .9}" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="1"/>
            <path d="M${cx - r * .62} ${y - th - r * K * .55} A${r * .7} ${r * K * .7} 0 0 1 ${cx + r * .1} ${y - th - r * K * .82}" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="2" stroke-linecap="round"/>` : '');
        y -= th; });
      const iw = prize ? 112 : 66, top3 = .64 * R1;
      const lockBadge = lock ? `<g class="iso-lock"><circle cx="${cx}" cy="${y - 4}" r="14" fill="#fff"/><g transform="translate(${cx - 8} ${y - 12})" fill="#8792A1">${icon('LockClosedLine24Icon', 16).replace(/^<svg[^>]*>|<\/svg>$/g, '').replace(/<path /g, '<path transform="scale(.667)" ')}</g></g>` : '';
      return `<defs>${fade}</defs><g class="iso-p ${own ? 'own' : ''} ${lock ? 'locked' : ''} ${sel === id ? 'on' : ''}" ${prize ? '' : `data-boost-sel="${id}"`} data-iso="${id}" aria-label="${esc(tip)}" style="--d:${order.indexOf(id) * 70}ms">
        <g mask="url(#m_${id})"><rect x="${cx - R1}" y="${y0}" width="${R1 * 2}" height="${H - y0}" fill="url(#${prize && (concept === 'pulse' || concept === 'mono') ? 'isoSideP' : 'isoSide'})"/>${prize && (concept === 'pulse' || concept === 'mono') ? `<rect x="${cx - R1}" y="${y0}" width="${R1 * 2}" height="${H - y0}" fill="url(#isoSideShade)"/>` : ''}${(concept === 'pulse' || concept === 'mono') ? `<rect x="${cx - R1}" y="${y0}" width="${R1 * 2}" height="${H - y0}" fill="url(#isoRib)"/><rect x="${cx - R1}" y="${y0}" width="${R1 * 2}" height="${H - y0}" fill="url(#isoRibShade)"/>` : ''}</g>
        <ellipse cx="${cx}" cy="${y0}" rx="${R1}" ry="${R1 * K}" fill="${lit ? 'url(#isoTopW)' : 'url(#isoTop)'}" stroke="#fff" stroke-width="1.5"/>
        ${steps}
        <ellipse cx="${cx + 4}" cy="${y + 2}" rx="${top3 * .8}" ry="${top3 * K * .7}" fill="url(#isoShadow)" ${own ? '' : 'opacity=".6"'}/>
        ${!own ? '' : `<ellipse class="iso-glow" cx="${cx}" cy="${y - iw * .42}" rx="${iw * .55}" ry="${iw * .5}" fill="url(#isoG_${b.id})"/>`}
        ${prize && !own ? `<image class="iso-prize-off" filter="url(#isoGray)" href="assets/boosts/${id}.png" x="${cx - iw / 2}" y="${y - iw - 4}" width="${iw}" height="${iw}" preserveAspectRatio="xMidYMax meet"/>`
          : own ? `<image href="${(concept === 'pulse' || concept === 'mono') ? `assets/pz/${concept === 'mono' ? 'acv' : 'ac'}/${id}.png` : `assets/boosts/${id}.png`}" x="${cx - iw / 2}" y="${y - iw - 4}" width="${iw}" height="${iw}" preserveAspectRatio="xMidYMax meet"/>`
          : `<g class="iso-mystery"><ellipse class="iso-safe-sh" cx="${cx}" cy="${y + 1}" rx="${iw * .46}" ry="${iw * .13}" fill="url(#isoShadow)"/><image class="iso-safe" data-ry="${cx < 375 ? .32 : cx > 385 ? -.32 : 0}" x="${cx - iw * .72}" y="${y + 3 - iw * 1.256}" width="${iw * 1.44}" height="${iw * 1.44}" preserveAspectRatio="xMidYMid meet"/>
             <image class="iso-hid" href="assets/boosts/${id}.png" x="${cx - iw / 2}" y="${y - iw - 4}" width="${iw}" height="${iw}" opacity="0"/></g>`}
      </g>`; };
    const rise = !isoRisen; isoRisen = true;
    return `<div class="br-iso2 ${rise ? '' : 'no-rise'}">
      <svg viewBox="0 0 ${W} ${H}" class="iso-svg"><defs><pattern id="isoRib" patternUnits="userSpaceOnUse" width="7" height="10"><rect width="1.4" height="10" fill="#fff" fill-opacity=".16"/><rect x="2.2" width="2.6" height="10" fill="#000" fill-opacity=".32"/></pattern><linearGradient id="isoRibShade" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity=".45"/><stop offset=".35" stop-color="#000" stop-opacity="0"/><stop offset=".7" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".5"/></linearGradient><linearGradient id="isoGS_lt" x1="0" x2="1"><stop offset="0" stop-color="#C9CCD3"/><stop offset=".2" stop-color="#fff"/><stop offset=".7" stop-color="#EEEFF2"/><stop offset="1" stop-color="#B8BCC5"/></linearGradient><radialGradient id="isoGT_lt" cx=".36" cy=".32" r=".8"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#E4E5EA"/></radialGradient><linearGradient id="isoSideW" x1="0" x2="1"><stop offset="0" stop-color="#C9CCD3"/><stop offset=".3" stop-color="#FFFFFF"/><stop offset=".65" stop-color="#EEEFF2"/><stop offset="1" stop-color="#B8BCC5"/></linearGradient><linearGradient id="isoTopW" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#E4E5EA"/></linearGradient><linearGradient id="isoSideP" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".22" stop-color="#FFE3DF"/><stop offset=".55" stop-color="#EF3124"/><stop offset="1" stop-color="#5A0708"/></linearGradient><linearGradient id="isoSideShade" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity=".45"/><stop offset=".3" stop-color="#fff" stop-opacity=".18"/><stop offset=".65" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></linearGradient><filter id="isoGray" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncR type="linear" slope="1.05"/><feFuncG type="linear" slope="1.05"/><feFuncB type="linear" slope="1.08"/></feComponentTransfer></filter></defs>${defs}${order.map(pillar).join('')}</svg>
      <div class="iso-tip" hidden></div>
    </div>`;
  }
/* Страница «Дерево бустов» */
function boostsPage() {
  const all = BOOST_BRANCHES.flatMap(b => b.ids), owned = all.filter(id => doneTasks.has(id));
  const rub = owned.reduce((s, id) => { const m = BOOSTS[id].stat.match(/−([\d\s]+) ₽/); return s + (m ? +m[1].replace(/\s/g, '') : 0); }, 0);
  const sel = boostSel && BOOSTS[boostSel] ? boostSel : (owned[0] || all[0]);
  const S = BOOSTS[sel], sb = boostBranch(sel), sOwn = doneTasks.has(sel), st = TASKS.find(x => x.id === sel);
  return `<div class="bt-page">
    <div class="bt-bar">
      <button class="bt-back" data-boosts-back="1">${icon('chevron', 16)}Главная</button>
      <span class="bt-bar-r">
        <button class="btn btn-sm btn-fill" data-task-all="1">${icon('GiftBoxLine24Icon', 16)}Все бусты</button>
        ${leagueTeam ? `<button class="btn btn-sm btn-fill" data-league-edit="1">${icon('PencilLine24Icon', 16)}Изменить команду</button><button class="btn btn-sm btn-fill" data-league-leave="1">${icon('TrashCanLine24Icon', 16)}Удалить команду</button>`
          : `<button class="btn btn-sm btn-red" data-league-join="1">${icon('UsersLine24Icon', 16)}Создать команду</button>`}
      </span>
    </div>
    <header class="bt-head bt-head-v">
      <span class="bt-levels" aria-hidden="true"><img class="lv-b" src="assets/loyalty/level-bronze.png" alt=""><img class="lv-g" src="assets/loyalty/level-gold.png" alt=""><img class="lv-s" src="assets/loyalty/level-silver.png" alt=""></span>
      <span class="bt-kicker">Альфа-Выгодно · бизнес-бусты</span><h1>Прокачка бизнеса</h1>
      <p class="bt-lead">Соберите коллекцию решений и привилегий для вашего бизнеса</p>
      <p class="bt-long">Каждый буст — подключённое решение, которое уже экономит деньги, время или защищает от рисков. За всю коллекцию — «Золотой лев»: золотой уровень «Альфа-Выгодно» на год.</p>
      <p class="bt-short">Каждый буст экономит деньги, время или защищает бизнес. За всю коллекцию — «Золотой лев».</p>
    </header>
    <div class="bt-body">
      <div class="br-wrap">
        <div class="br-head"><b>Коллекция бизнес-бустов</b><span class="br-count br-count-h"><b>${owned.length}</b> из ${all.length}</span></div>
        ${boostMap(owned, sel)}
        <div class="br-path">
          <div class="bp-top"><b>Путь к «Золотому льву»</b><span>${owned.length} из ${all.length} бустов</span></div>
          <div class="bp-track"><div class="bp-bar2"><i style="width:${(owned.length / all.length * 100).toFixed(1)}%"></i>${Array.from({ length: all.length - 1 }, (_, k) => `<b style="left:${((k + 1) / all.length * 100).toFixed(2)}%"></b>`).join('')}</div><img class="bp-crown ${owned.length < all.length ? 'iso-prize-off' : ''}" src="assets/boosts/prize.png" alt="Золотой лев"></div>
          <div class="bp-foot">
            <span class="qpts">+${(owned.length * POINTS.per).toLocaleString('ru-RU')}${icon('points', 16)}</span><span class="bp-k">баллов за бусты</span>
            <span class="bp-sep"></span>
            <b>${rub ? '−' + rub.toLocaleString('ru-RU') + ' ₽' : '0 ₽'}</b><span class="bp-k">экономии в месяц</span>
          </div>
          <span class="bp-note">Все 7 бустов — золотой уровень «Альфа-Выгодно» на год: вывод до 50 000 ₽ в месяц</span>
        </div>
        ${leagueBlock(owned.length)}
      </div>
      <aside class="bt-card ${boostSheet ? 'sheet-open' : ''}" style="--c1:${sb.c1}">
        <span class="bt-grab" data-bsheet-close="1" aria-hidden="true"></span><button class="bt-x" data-bsheet-close="1" aria-label="Закрыть">${icon('cross', 20)}</button>
        <div class="bc-top">${sOwn ? medal(sel, 'own', 80, boostStyle === 'comb' ? 'flat' : 'round') : `<img class="bc-ill" src="${st.ill === 'shield' ? 'assets/boosts/ill-guard.png' : `assets/figma/full/task-${st.ill}.png`}" alt="">`}
          <span><span class="kit-tag ${({ guard: 'tag-red', money: 'tag-green', team: 'tag-blue' })[sb.id]}">${esc(sb.t)}</span><h2>${sOwn ? esc(S.name) : esc(st.title)}</h2></span></div>
        <p class="bc-txt">${sOwn ? esc(S.hint) : esc(st.why)}</p>
        ${sOwn ? `<div class="bc-facts"><span><i>За что</i>${esc(st.title)}</span>${window.boostDates?.[sel] ? `<span><i>Получен</i>${esc(window.boostDates[sel])}</span>` : ''}</div>` : ''}
        <div class="bc-kpi"><span class="bc-k">${sOwn ? 'Эффект для бизнеса' : 'Что даст бизнесу'}</span>
          <b>${esc(S.kpi)}</b><span class="bc-u">${esc(S.kpiU)}</span></div>
        ${sOwn ? '' : `<div class="bc-bonus"><span class="bc-k">Бонусы за подключение</span>
          <span class="bc-b"><span class="qpts">+${st.points}${icon('points', 16)}</span><span>Баллы на бонусный счёт</span></span>
          <span class="bc-b"><span class="safe3d" style="--s:32px"></span><span>Подарок в коллекцию бизнес-бустов</span></span></div>`}
        <div class="bc-foot">${sOwn
          ? `<span class="bc-got">${icon('check', 16)}Подключено · подарок в коллекции</span><span class="qpts">+${st.points}${icon('points', 16)}</span>`
          : boostLocked(sel) ? `<span class="bc-lock">${icon('LockClosedLine24Icon', 16)}Станет доступно после «${esc(TASKS.find(x => x.id === BOOST_LOCK[sel]).title)}»</span>`
          : `<button class="btn btn-red bc-take" data-dtip-go="${sel}">Подключить</button>`}</div>
        <span class="bc-note">Цифры — пример для прототипа</span>
      </aside>
    </div>
  </div>`;
}
/* ===== Лига бустов: сезонный рейтинг команд (только «Центр») =====
   Очки сезона = баллы «Альфа-Выгодно» за месяц + бонус за новые бусты.
   Обороты и данные компании не используются; в таблице — только придуманное название команды. */
let leagueTeam = localStorage.getItem('alfa-league-team') || '';
let leagueAva = +(localStorage.getItem('alfa-league-ava') || 0);
let leagueModal = false, leaguePick = null;   // leaguePick — выбор в окне до сохранения {t, a, names, avas}
const LEAGUE_AVAS = Array.from({ length: 10 }, (_, i) => i);   // человечки Creative Character (chars3d.js)
/* Тематические аватарки команд — 3D-иллюстрации банка (не коллекционные бусты) */
const LEAGUE_AVAS_OLD = ['figma/task-tax', 'figma/task-salary', 'figma/task-card', 'figma/task-topup', 'figma/task-transfer', 'figma/task-tariff', 'figma/task-shield',
  'hand/import', 'hand/template', 'hand/statement', 'hand/send', 'banners/savings-coin', 'banners/guarantee', 'banners/credit-card', 'banners/edo-mail', 'loyalty/coin-rub'].map(p => `assets/${p}.png`);
const LEAGUE_RIVALS = [['Капучино без сахара', 9400], ['Дебет и кредит', 8700], ['Ночные сметы', 8100], ['Сила НДС', 7600], ['Отчётные котики', 7000],
  ['Касса номер один', 6400], ['Быстрые проводки', 5900], ['Банда УСН', 5300], ['Лига накладных', 4900], ['Тихий баланс', 4400],
  ['Счёт-фактура', 3900], ['Зарплатные ниндзя', 3300], ['Свободный остаток', 2800], ['Платёжки в пижамах', 2300], ['Ранние пташки', 1800],
  ['Без комиссии', 1300], ['Акт сверки', 900], ['Копилка', 500], ['Новички сезона', 200]];
/* Генератор названий: прилагательное + существительное из мира бизнеса. Имена собираются только из проверенных слов — модерация не нужна */
const TN_A = ['Отчётные', 'Дебетовые', 'Налоговые', 'Шаблонные', 'Скоростные', 'Капитальные', 'Безналичные', 'Квартальные', 'Зарплатные', 'Сверхприбыльные', 'Сводные', 'Утренние', 'Бережливые', 'Дерзкие'];
const TN_N = ['еноты', 'драконы', 'ниндзя', 'гении', 'котики', 'совы', 'бобры', 'ракеты', 'пингвины', 'волки', 'единороги', 'лисы', 'проводки', 'кассиры'];
function teamNames(n = 6) {
  const used = new Set(LEAGUE_RIVALS.map(([t]) => t.toLowerCase())), out = new Set();
  while (out.size < n) { const v = TN_A[Math.random() * TN_A.length | 0] + ' ' + TN_N[Math.random() * TN_N.length | 0]; if (!used.has(v.toLowerCase())) out.add(v); }
  return [...out];
}
function teamAvas(n = 6, keep) { const a = [...LEAGUE_AVAS.keys()].sort(() => Math.random() - .5).slice(0, n); if (keep != null && !a.includes(keep)) a[0] = keep; return a; }
/* 3D-пьедестал (SVG): цилиндр + стеклянная верхняя ступень — как пьедесталы коллекции */
function lgPed(rank, w, h) {
  const rx = w / 2, ry = w * .16, W = w + 4, H = h + ry * 2 + 4, cx = W / 2, top = ry + 2, id = 'lgp' + rank;
  const gold = rank === 1;
  const side = gold ? [TV('--violet-300'), TV('--violet'), TV('--violet-600')] : (document.documentElement.classList.contains('theme-red') ? ['#FFF4F3', '#FFE1DE', '#FFC2BD'] : ['#F4F3FF', '#E3E6FE', '#C9C3FF']);
  return `<svg class="lg-ped" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><defs>
    <linearGradient id="${id}s" x1="0" x2="1"><stop offset="0" stop-color="${side[2]}"/><stop offset=".35" stop-color="${side[0]}"/><stop offset=".7" stop-color="${side[1]}"/><stop offset="1" stop-color="${side[2]}"/></linearGradient>
    <linearGradient id="${id}t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="${gold ? '#D9D4FF' : '#F1F0FF'}"/></linearGradient>
    <linearGradient id="${id}f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#4D406A" stop-opacity=".18"/></linearGradient></defs>
    <path d="M${cx - rx} ${top} V${top + h} A${rx} ${ry} 0 0 0 ${cx + rx} ${top + h} V${top} Z" fill="url(#${id}s)"/>
    <path d="M${cx - rx} ${top} V${top + h} A${rx} ${ry} 0 0 0 ${cx + rx} ${top + h} V${top} Z" fill="url(#${id}f)"/>
    <ellipse cx="${cx}" cy="${top}" rx="${rx}" ry="${ry}" fill="url(#${id}t)"/>
    <ellipse cx="${cx}" cy="${top}" rx="${rx - 1}" ry="${ry - 1}" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width="2"/>
    <text x="${cx}" y="${top + ry + h * .52}" text-anchor="middle" class="lg-rank ${gold ? 'g' : ''}">${rank}</text></svg>`;
}
/* Пьедестал лиги — та же техника, что пьедесталы коллекции: белые колонны-цилиндры уходят
   в пустоту, две ступени-таблетки, верхняя — глянцевое стекло; центр (1 место) выше и крупнее */
function lgPodium(top) {
  const W = 640, H = 340, K = .4, AV = a => LEAGUE_AVAS[a];
  const COLS = [{ i: 1, cx: 130, y: 214, s: 1 }, { i: 2, cx: 510, y: 234, s: 1 }, { i: 0, cx: 320, y: 178, s: 1.2 }];
  const pal = i => i === 0 ? [TV('--violet'), TV('--violet-600')] : ['#E9EBEF', '#C3C8D1'];
  const defs = `<defs>
    <linearGradient id="lgSide" x1="0" x2="1"><stop offset="0" stop-color="#DCE0E7"/><stop offset=".28" stop-color="#FFFFFF"/><stop offset=".62" stop-color="#EEF0F4"/><stop offset="1" stop-color="#C9CED8"/></linearGradient>
    <linearGradient id="lgTop" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#EEF0F4"/></linearGradient>
    <radialGradient id="lgShadow"><stop offset="0" stop-color="rgba(11,31,53,.3)"/><stop offset="1" stop-color="rgba(11,31,53,0)"/></radialGradient>
    ${[0, 1].map(k => { const [c1, c2] = pal(k); return `
      <linearGradient id="lgC${k}" x1="0" x2="1"><stop offset="0" stop-color="${c2}"/><stop offset=".3" stop-color="${c1}"/><stop offset=".7" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient>
      <linearGradient id="lgGS${k}" x1="0" x2="1"><stop offset="0" stop-color="${c2}"/><stop offset=".14" stop-color="${c1}"/><stop offset=".2" stop-color="#fff" stop-opacity=".75"/><stop offset=".27" stop-color="${c1}"/><stop offset=".72" stop-color="${c1}"/><stop offset=".8" stop-color="#fff" stop-opacity=".35"/><stop offset=".86" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient>
      <radialGradient id="lgGT${k}" cx=".36" cy=".32" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset=".25" stop-color="#fff" stop-opacity=".25"/><stop offset=".6" stop-color="${c1}" stop-opacity="0"/><stop offset="1" stop-color="${c2}" stop-opacity=".55"/></radialGradient>
      <radialGradient id="lgG${k}"><stop offset="0" stop-color="${c1}" stop-opacity=".35"/><stop offset="1" stop-color="${c1}" stop-opacity="0"/></radialGradient>`; }).join('')}
  </defs>`;
  const cyl = (cx, y, r, h, side, topF) => `<path d="M${cx - r} ${y} L${cx - r} ${y - h} A${r} ${r * K} 0 0 0 ${cx + r} ${y - h} L${cx + r} ${y} A${r} ${r * K} 0 0 1 ${cx - r} ${y} Z" fill="${side}"/>
    <ellipse cx="${cx}" cy="${y - h}" rx="${r}" ry="${r * K}" fill="${topF}" stroke="#fff" stroke-width="1.5"/>`;
  const col = ({ i, cx, y: y0, s }) => {
    const t = top[i]; if (!t) return '';
    const R = 72 * s, th = 10 * s, k = i === 0 ? 0 : 1, fadeL = H - y0 + 10;
    const fade = `<radialGradient id="lgF${i}" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${y0}" r="${fadeL}" gradientTransform="translate(${cx} ${y0}) scale(${(R * 1.25 / fadeL).toFixed(3)} 1) translate(${-cx} ${-y0})"><stop offset="0" stop-color="#fff"/><stop offset=".55" stop-color="#fff" stop-opacity=".5"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
      <mask id="lgM${i}"><rect width="${W}" height="${H}" fill="url(#lgF${i})"/></mask>`;
    let y = y0, steps = '';
    [.82 * R, .64 * R].forEach((r, n) => { const last = n === 1;
      steps += cyl(cx, y, r, th, last ? `url(#lgC${k})` : 'url(#lgSide)', last ? `url(#lgC${k})` : 'url(#lgTop)');
      if (last) steps += `<path d="M${cx - r} ${y} L${cx - r} ${y - th} A${r} ${r * K} 0 0 0 ${cx + r} ${y - th} L${cx + r} ${y} A${r} ${r * K} 0 0 1 ${cx - r} ${y} Z" fill="url(#lgGS${k})" opacity=".95"/>
        <ellipse cx="${cx}" cy="${y - th}" rx="${r}" ry="${r * K}" fill="url(#lgGT${k})"/>
        <ellipse cx="${cx}" cy="${y - th}" rx="${r * .9}" ry="${r * K * .9}" fill="none" stroke="#fff" stroke-opacity=".55"/>
        <path d="M${cx - r * .62} ${y - th - r * K * .55} A${r * .7} ${r * K * .7} 0 0 1 ${cx + r * .1} ${y - th - r * K * .82}" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="2" stroke-linecap="round"/>`;
      y -= th; });
    const iw = 104 * s, r3 = .64 * R, drop = iw * .24;   // низ бюста почти на площадке, небольшой зазор
    return `<defs>${fade}</defs><g class="lg-col ${t.me ? 'me' : ''}">
      <g mask="url(#lgM${i})"><rect x="${cx - R}" y="${y0}" width="${R * 2}" height="${H - y0}" fill="url(#lgSide)"/>
        <text x="${cx}" y="${y0 + R * K + 44 * s}" text-anchor="middle" class="lg-rank ${i === 0 ? 'g' : ''}">${i + 1}</text></g>
      <ellipse cx="${cx}" cy="${y0}" rx="${R}" ry="${R * K}" fill="url(#lgTop)" stroke="#fff" stroke-width="1.5"/>
      ${steps}
      <ellipse cx="${cx + 3}" cy="${y - 2}" rx="${r3 * .62}" ry="${r3 * K * .5}" fill="url(#lgShadow)" opacity=".9"/>
      <image data-char="${t.a}" x="${cx - iw / 2}" y="${y - iw + drop - 6}" width="${iw}" height="${iw}" preserveAspectRatio="xMidYMax meet"/>
      <text x="${cx}" y="${y - iw + drop - 34}" text-anchor="middle" class="lg-pt-s ${i === 0 ? 'g' : ''}">${esc(t.t)}</text>
      <text x="${cx}" y="${y - iw + drop - 16}" text-anchor="middle" class="lg-ps-s">${t.s.toLocaleString('ru-RU')} баллов</text></g>`;
  };
  return `<svg class="lg-podium" viewBox="0 0 ${W} ${H}" role="img" aria-label="Тройка лидеров: ${top.map((t, n) => `${n + 1}. ${esc(t.t)}`).join(', ')}">${defs}${COLS.map(col).join('')}</svg>`;
}
function leagueBlock(nOwned) {
  const my = nOwned * 1000 + [...doneTasks].length * 300 + 600;   // пример очков сезона
  const rows = [...LEAGUE_RIVALS.map(([t, s], i) => ({ t, s, a: (i * 3 + 1) % LEAGUE_AVAS.length })), ...(leagueTeam ? [{ t: leagueTeam, s: my, a: leagueAva, me: true }] : [])].sort((a, b) => b.s - a.s);
  const myPos = rows.findIndex(r => r.me) + 1;
  const top = rows.slice(0, 3), rest = rows.slice(3, 10);
  const meInRest = myPos > 10 ? rows[myPos - 1] : null;
  const P5 = (concept === 'pulse' || concept === 'mono');
  const mono = (t, gold, k) => {
    let h = 0; for (const ch of t) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const HUE = ['none', 'hue-rotate(250deg) saturate(1.1)', 'hue-rotate(38deg) saturate(1.3) brightness(1.08)', 'hue-rotate(88deg) saturate(1.2) brightness(1.05)', 'hue-rotate(330deg) saturate(1.1) brightness(1.08)', 'hue-rotate(290deg) saturate(1.15)'];
    return `<span class="pz-mono ${gold ? 'lead' : ''}" aria-hidden="true"><img src="assets/pz/em/e${h % 8}.jpg" alt="" style="filter:${HUE[k ?? Math.floor(h / 8) % 6]}"></span>`;
  };
  const pzPodium = tp => `<div class="pz-podium">${[1, 0, 2].map(i => tp[i] ? `<div class="pz-pd p${i + 1} ${tp[i].me ? 'me' : ''}"><span class="pz-pd-r">${i + 1}</span>${mono(tp[i].t, i === 0, i % 6)}<b>${esc(tp[i].t)}</b><span class="pz-pd-s">${tp[i].s.toLocaleString('ru-RU')}${icon('points', 16)}</span></div>` : '').join('')}</div>`;
  const ava = (a, cls = 'lg-ava') => `<img class="${cls}" data-char="${a}" src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==" alt="">`;
  const row = (r, i) => `<li class="lg-row ${r.me ? 'me' : ''} ${i < 5 ? 'up' : ''}"><span class="lg-n">${i + 1}</span>${P5 ? mono(r.t, false, i % 6) : ava(r.a, 'lg-ava-s')}<b>${esc(r.t)}</b>${r.me ? '<span class="kit-tag tag-violet">Вы</span>' : ''}<span class="lg-s">${r.s.toLocaleString('ru-RU')}${icon('points', 16)}</span></li>`;
  const SZ = { 1: [184, 104], 2: [160, 64], 3: [160, 40] };
  const podium = [1, 0, 2].map(i => top[i] ? `<div class="lg-p p${i + 1} ${top[i].me ? 'me' : ''}">
      <span class="lg-pt">${esc(top[i].t)}</span><span class="lg-ps">${top[i].s.toLocaleString('ru-RU')}${icon('points', 16)}</span>
      <span class="lg-stand">${ava(top[i].a)}${lgPed(i + 1, ...SZ[i + 1])}</span></div>` : '').join('');
  const head = `<div class="lg-top"><span><b>Лига бустов</b><span class="lg-sub">Серебряная лига · сезон «Декабрь» · до конца 27${NB}дней</span></span>
    ${leagueTeam ? `<button class="lg-me" data-league-edit="1">${P5 ? mono(leagueTeam) : ava(leagueAva, 'lg-ava-s')}<span>${esc(leagueTeam)}</span>${icon('chevron', 16)}</button>` : ''}</div>`;
  const privacy = `<p class="lg-priv">${icon('LockClosedLine24Icon', 16)}<span>Рейтинг строится только по${NB}бустам и${NB}баллам «Альфа-Выгодно» за${NB}сезон. Данные компании — обороты, остатки, реквизиты — в${NB}нём не${NB}участвуют и${NB}никому не${NB}видны: соперники видят только название и${NB}аватар команды.</span></p>`;
  const body = leagueTeam
    ? `${P5 ? pzPodium(top) : lgPodium(top)}
       <ol class="lg-list">${rest.map((r, k) => row(r, k + 3)).join('')}${meInRest ? `<li class="lg-gap">···</li>${row(meInRest, myPos - 1)}` : ''}</ol>
       <div class="lg-foot">${myPos <= 5 ? `<span class="kit-tag tag-green">Вы в зоне перехода в золотую лигу</span>` : `<span>До зоны перехода — ${(rows[4].s - my + 1).toLocaleString('ru-RU')}${icon('points', 16)}: это ${plural(Math.ceil((rows[4].s - my + 1) / 1300), 'буст', 'буста', 'бустов')}</span>`}<span class="lg-k">Топ-5 переходят в золотую лигу и получают ×1,5 баллов на следующий месяц</span></div>`
    : `${P5 ? pzPodium(top) : lgPodium(top)}
       <div class="lg-join"><span><b>Соревнуйтесь с 19 командами вашего уровня</b><span class="lg-sub">Выберите название и аватар команды — под ними вы будете в таблице</span></span>
       <button class="btn btn-red" data-league-join="1">Участвовать</button></div>`;
  const P = leaguePick;
  const modal = leagueModal && P ? `<div class="lg-modal" role="dialog" aria-modal="true" aria-labelledby="lgm-h"><div class="lg-scrim" data-league-close="1"></div>
    <div class="lg-box"><button type="button" class="lg-x" data-league-close="1" aria-label="Закрыть">${icon('cross', 20)}</button>
      <div class="lg-prev">${P5 ? mono(P.t, false, P.names.includes(P.t) ? P.names.indexOf(P.t) % 6 : undefined) : ava(P.a, 'lg-ava-l')}<span><h3 id="lgm-h">${esc(P.t)}</h3><span class="lg-sub">Так вас увидят в таблице сезона</span></span></div>
      ${P5 ? '' : `<div class="lg-grp"><span class="lg-gk">Аватар</span><button type="button" class="lg-more" data-league-reroll="a">${icon('ShuffleHorizontalRightLine24Icon', 16)}Другие</button></div>
      <div class="lg-avas" role="radiogroup" aria-label="Аватар">${P.avas.map(a => `<button type="button" role="radio" aria-checked="${a === P.a}" class="lg-av ${a === P.a ? 'on' : ''}" data-league-ava="${a}">${ava(a, '')}</button>`).join('')}</div>`}
      <div class="lg-grp"><span class="lg-gk">Название</span><button type="button" class="lg-more" data-league-reroll="t">${icon('ShuffleHorizontalRightLine24Icon', 16)}Ещё варианты</button></div>
      <div class="lg-names" role="radiogroup" aria-label="Название">${P.names.map((n, ni) => `<button type="button" role="radio" aria-checked="${n === P.t}" class="lg-nm ${n === P.t ? 'on' : ''}" data-league-name="${esc(n)}">${P5 ? mono(n, false, ni % 6) : ''}${esc(n)}</button>`).join('')}</div>
      <button type="button" class="btn btn-red lg-ok" data-league-save="1">${leagueTeam ? 'Сохранить' : 'Вступить в лигу'}</button>
      ${leagueTeam ? '<button type="button" class="lg-leave" data-league-leave="1">Выйти из лиги</button>' : ''}
      <p class="lg-legal">Лига носит развлекательный характер и${NB}не${NB}является рейтингом компаний. Место в${NB}таблице рассчитывается только по${NB}бустам и${NB}баллам «Альфа-Выгодно», начисленным за${NB}сезон. Финансовые показатели, сведения о${NB}счетах и${NB}иные данные компании для расчёта не${NB}используются и${NB}третьим лицам не${NB}передаются. Другие участники видят только название и${NB}аватар команды.</p>
    </div></div>` : '';
  return `<section class="league" id="league">${head}${body}${privacy}${modal}</section>`;
}
function leagueRerender() { const y = scrollY; render(); scrollTo(0, y); }
document.addEventListener('click', e => {
  const t = e.target.closest('[data-league-join],[data-league-edit],[data-league-close],[data-league-leave],[data-league-go],[data-league-reroll],[data-league-ava],[data-league-name],[data-league-save]');
  if (!t) return; e.preventDefault(); e.stopPropagation();
  const d = t.dataset;
  if (d.leagueGo) { hubPage = 'boosts'; boostSheet = false; render(); setTimeout(() => document.getElementById('league')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); return; }
  if (d.leagueJoin || d.leagueEdit) { const names = teamNames(); if (leagueTeam) names[0] = leagueTeam; const avas = teamAvas(6, leagueTeam ? leagueAva : null);
    leaguePick = { t: leagueTeam || names[0], a: leagueTeam ? leagueAva : avas[0], names, avas }; leagueModal = true; leagueRerender(); return; }
  if (d.leagueReroll === 't') { leaguePick.names = teamNames(); leaguePick.t = leaguePick.names[0]; leagueRerender(); return; }
  if (d.leagueReroll === 'a') { leaguePick.avas = teamAvas(); leaguePick.a = leaguePick.avas[0]; leagueRerender(); return; }
  if (d.leagueAva) { leaguePick.a = +d.leagueAva; leagueRerender(); return; }
  if (d.leagueName) { leaguePick.t = d.leagueName; leagueRerender(); return; }
  if (d.leagueSave) { const first = !leagueTeam; leagueTeam = leaguePick.t; leagueAva = leaguePick.a;
    localStorage.setItem('alfa-league-team', leagueTeam); localStorage.setItem('alfa-league-ava', leagueAva); leagueModal = false; leagueRerender();
    toast(first ? `Команда «${leagueTeam}» в лиге — удачи в сезоне` : 'Команда обновлена'); return; }
  if (d.leagueLeave) { if (!confirm(`Удалить команду «${leagueTeam}»? Место и очки сезона пропадут.`)) return; leagueTeam = ''; localStorage.removeItem('alfa-league-team'); leagueModal = false; leagueRerender(); toast('Вы вышли из лиги'); return; }
  leagueModal = false; leagueRerender();
}, true);
/* Медаль улетает из центра экрана в коллекцию */
function boostFly(id) {
  if (hubPage === 'boosts' && boostStyle === 'iso') return isoFly(id);
  const to = (hubPage === 'boosts' && document.querySelector('.br-crown .medal')) || document.querySelector('.bw-hero');
  if (!to) return;
  const f = document.createElement('div'); f.className = 'medal-fly'; f.innerHTML = medal(id, 'own', 96, hubPage === 'boosts' && boostStyle !== 'comb' ? 'round' : 'hex');
  document.body.appendChild(f);
  const r = to.getBoundingClientRect();
  f.animate([{ left: innerWidth / 2 - 48 + 'px', top: innerHeight / 2 - 48 + 'px', transform: 'scale(.4) rotate(-20deg)', opacity: 0 },
    { left: innerWidth / 2 - 48 + 'px', top: innerHeight / 2 - 48 + 'px', transform: 'scale(1.15) rotate(0)', opacity: 1, offset: .35 },
    { left: r.left + r.width / 2 - 48 + 'px', top: r.top + r.height / 2 - 48 + 'px', transform: `scale(${r.width / 96})`, opacity: 1 }],
    { duration: 1100, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' }).onfinish = () => { f.remove(); to.classList.add('just'); document.querySelector('.br-core')?.classList.add('hit'); };
}
document.addEventListener('click', e => {
  const mv = e.target.closest('[data-mvar]'); if (mv) { e.preventDefault(); e.stopPropagation(); window.MEDAL_V = +mv.dataset.mvar; window.MedalGL?.setVariant(+mv.dataset.mvar); mv.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === mv)); return; }
  const bx = e.target.closest('[data-bsheet-close]'); if (bx) { e.preventDefault(); e.stopPropagation(); boostSheet = false; document.querySelector('.bt-card')?.classList.remove('sheet-open'); document.body.classList.remove('bsheet'); return; }
  const t = e.target.closest('[data-boosts],[data-boosts-back],[data-boost-sel],[data-bstyle]');
  if (!t) return;
  e.preventDefault(); e.stopPropagation();
  if (t.dataset.boosts) { hubPage = 'boosts'; boostSheet = false; isoRisen = false; scrollTo(0, 0); }
  else if (t.dataset.boostsBack) { hubPage = 'home'; scrollTo(0, 0); }
  else if (t.dataset.bstyle) { boostStyle = t.dataset.bstyle; isoRisen = false; }
  else { boostSel = t.dataset.boostSel; boostSheet = true; }
  render();
  document.body.classList.toggle('bsheet', hubPage === 'boosts' && boostSheet);
}, true);

/* ═══ Рабочая точка песочницы переживает перезагрузку ═══
   Концепция, роль, страница «Прокачка» и стиль карты сохраняются в localStorage —
   после правок и обновления страница открывается там же, где работали. */
(() => {
  const KEY = 'alfa-proto-spot';
  try {
    let s = JSON.parse(localStorage.getItem(KEY) || 'null');
    // Параметры адреса для выгрузки экранов: ?c=hub&r=owner&p=boosts
    const q = new URLSearchParams(location.search);
    if (q.get('c')) s = { concept: q.get('c'), role: q.get('r') || 'owner', hubPage: q.get('p') || 'home' };
    if (q.has('shot')) document.documentElement.classList.add('shot');
    // ?click=<css> — открыть модалку для выгрузки экрана (клик по первому совпадению)
    // ?done=N — собрано N бустов; ?team=Название — команда в лиге (показ таблицы лидеров)
    if (q.has('done') || q.has('team')) setTimeout(() => {
      if (q.has('done')) { const n = +q.get('done'); doneTasks = new Set(TASKS.slice(0, n).map(t => t.id)); points = n * POINTS.per; }
      if (q.has('team')) { leagueTeam = q.get('team'); leagueAva = +(q.get('ava') || 4); }
      render();
    }, 300);
    // ?expand=1 — раскрыть первую строку документа; ?doc=1 — открыть окно одного документа
    if (q.has('expand') || q.has('doc')) setTimeout(() => {
      const el = [...document.querySelectorAll('[data-doc-toggle]')].find(e => e.offsetParent);
      const id = el ? el.dataset.docToggle : (docs[0] && docs[0].id);
      if (!id) return;
      if (q.has('expand')) { docOpen.add(id); render(); }
      if (q.has('doc')) openDocs([id]);
    }, 700);
    if (q.get('focus')) setTimeout(() => { const el = [...document.querySelectorAll(q.get('focus'))].find(e => e.offsetParent); if (el) el.focus({ preventScroll: true }); }, 600);
    if (q.get('click')) setTimeout(() => { const el = document.querySelector(q.get('click')); if (el) el.click(); }, 600);
    if (s) {
      if (s.concept && VIEWS[s.concept]) { concept = s.concept; barStyle = CONCEPT_BAR[concept] || barStyle;
        document.querySelectorAll('.lab-tab').forEach(x => x.classList.toggle('on', x.dataset.concept === concept)); }
      if (s.role) role = s.role;
      if (s.hubPage) hubPage = s.hubPage;
      if (s.boostSel) boostSel = s.boostSel;
      opsDefault();
      render();
      if (s.y) requestAnimationFrame(() => setTimeout(() => scrollTo(0, s.y), 300));
    }
  } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ concept, role, hubPage, boostStyle, boostSel, y: scrollY })); } catch (e) {} };
  const r0 = render; render = function () { const out = r0.apply(this, arguments); save(); return out; };
  addEventListener('scroll', () => { clearTimeout(save.t); save.t = setTimeout(save, 200); }, { passive: true });
  addEventListener('beforeunload', save);
})();

/* Подсказка у пьедестала — только название (подробности — в карточке справа по клику) */
const BR_TAG = { guard: 'tag-red', money: 'tag-green', team: 'tag-blue' };
document.addEventListener('mouseover', e => {
  const g = e.target.closest?.('.iso-p'), tip = document.querySelector('.iso-tip');
  if (!tip) return;
  if (!g) { tip.hidden = true; return; }
  const id = g.dataset.iso;
  tip.textContent = id === 'prize' ? 'Золотой лев' : doneTasks.has(id) ? BOOSTS[id].name : `Подарок за «${TASKS.find(x => x.id === id).title}»`;
  const im = g.querySelector('image'), box = g.closest('.br-iso2'); if (!im || !box) return;
  const w = box.getBoundingClientRect(), r = im.getBoundingClientRect();
  tip.style.left = (r.left + r.width / 2 - w.left) + 'px'; tip.style.top = (r.top - w.top - 8) + 'px'; tip.hidden = false;
});

/* Пьедестал: при получении иконка прилетает и встаёт на своё место, корона откликается */
function isoFly(id) {
  const img = document.querySelector(`.iso-p[data-iso="${id}"] image`); if (!img) return;
  const r = img.getBoundingClientRect(), f = new Image(); f.src = `assets/boosts/${id}.png`; f.className = 'iso-fly';
  document.body.appendChild(f); img.style.opacity = 0;
  f.animate([{ left: innerWidth / 2 - 60 + 'px', top: innerHeight / 2 - 60 + 'px', width: '120px', height: '120px', opacity: 0, transform: 'scale(.5)' },
    { left: innerWidth / 2 - 60 + 'px', top: innerHeight / 2 - 60 + 'px', width: '120px', height: '120px', opacity: 1, transform: 'scale(1.1)', offset: .35 },
    { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', opacity: 1, transform: 'scale(1)' }],
    { duration: 1000, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' }).onfinish = () => {
      f.remove(); img.style.opacity = '';
      const g = img.closest('.iso-p'); g.classList.add('landed');
      document.querySelector('.iso-p[data-iso="prize"]')?.classList.add('landed');
    };
}



/* Цвет бонусных блоков (Альфа-Выгодно, бусты, «Ускорим процессы», лига): фиолетовый или красный.
   Красный — вариант, чтобы не напоминать фиолетовую айдентику МТС Банка. Переключатель — в панели прототипа, ?theme=red */
(() => {
  const KEY = 'alfa-theme-v2';
  const set = t => { document.documentElement.classList.toggle('theme-red', t === 'red'); localStorage.setItem(KEY, t);
    document.querySelectorAll('.theme-tab').forEach(b => b.classList.toggle('on', b.dataset.theme === t)); if (typeof render === 'function') try { render(); } catch (e) {} };
  document.addEventListener('click', e => { const b = e.target.closest('.theme-tab'); if (!b) return; e.preventDefault(); e.stopImmediatePropagation(); set(b.dataset.theme); }, true);
  const q = new URLSearchParams(location.search).get('theme');
  set(q || localStorage.getItem(KEY) || 'red');
})();

/* «Инбокс» и «Пакеты»: красная кнопка «Разобрать срочные» в строке быстрых действий — открывает окно со всеми срочными */
(() => {
  const r1 = render;
  render = function () { const out = r1.apply(this, arguments); const b = document.querySelector('.qbtn-hot');
    if (b) { const n = hotDocs().length; b.hidden = !(["inbox", "packs"].includes(concept) && n); b.style.order = concept === "packs" ? "-1" : "";  /* вариативность: в «Пакетах» срочное первым слева, в «Инбоксе» — последним справа */ b.querySelector(".qhot-t").textContent = `Разобрать срочные (${n})`; } return out; };
  render();
})();

/* Типограф: без висячих предлогов, союзов и частиц; тире не начинает строку; число не отрывается от единицы.
   Работает на всём документе, включая то, что дорисовывается после рендера. */
(function typograph() {
  const NB = ' ';
  const SHORT = 'в|во|и|на|с|со|к|ко|о|об|обо|у|а|но|по|за|из|от|до|не|ни|что|как|для|без|под|над|при|или|же|ли|бы|то|из-за|про|через|это|их|её|его|мы|вы|он|она|я';
  const reShort = new RegExp(String.raw`(^|[\s(«"„\u00A0])(` + SHORT + String.raw`)[ \t\r\n]+`, 'giu');
  const shorts = s => { for (let i = 0, p; i < 4 && p !== s; i++) { p = s; s = s.replace(reShort, (m, a, w) => a + w + NB); } return s; };
  const fix = s => shorts(s)
    .replace(/\s+([—–])\s/g, NB + '$1 ')
    .replace(/(\d)\s+(₽|%|мин|ч|дн|дней|дня|баллов|балла|балл|документ\S*|шт|млн|тыс|руб\S*|px|буст\S*|карт\S*|сч[её]т\S*|контрагент\S*|платеж\S*|платёж\S*|дел|раз)(?=[\s.,;:!?)»]|$)/giu, '$1' + NB + '$2')
    .replace(/(№|§)\s+(\d)/g, '$1' + NB + '$2')
    .replace(/\d[\d\s]*\d{3}(?!\d)/g, m => m.replace(/\s/g, NB));
  const SKIP = /^(SCRIPT|STYLE|TEXTAREA|INPUT|CODE|PRE|svg)$/i;
  const run = root => {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => (n.parentElement && !SKIP.test(n.parentElement.tagName) && /\s/.test(n.nodeValue)) ? 1 : 2 });
    const list = []; while (w.nextNode()) list.push(w.currentNode);
    for (const n of list) { try { const v = fix(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v; } catch (e) {} }
  };
  window.__typograph = root => run(root || document.body);
  let busy = false;
  const mo = new MutationObserver(ms => { if (busy) return; busy = true; try { for (const m of ms) { if (m.type === 'characterData') run(m.target.parentNode || m.target); else m.addedNodes.forEach(x => (x.nodeType === 1 || x.nodeType === 3) && run(x.nodeType === 3 ? x.parentNode : x)); } } finally { busy = false; } });
  const start = () => { mo.observe(document.body, { childList: true, subtree: true, characterData: true }); try { run(document.body); } catch (e) {} };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();

/* Мобильная шапка: бургер открывает меню профиля (компания, гид, письма, выход) */
document.addEventListener('click', e => {
  const m = document.getElementById('whoMenu'), b = document.querySelector('[data-who-menu]');
  if (!m || !b) return;
  if (e.target.closest('[data-who-menu]')) { const open = m.hidden; m.hidden = !open; b.setAttribute('aria-expanded', String(open)); requestAnimationFrame(() => m.classList.toggle('on', open)); return; }
  if (!m.hidden && (!e.target.closest('#whoMenu') || e.target.closest('.wm-i'))) { m.classList.remove('on'); m.hidden = true; b.setAttribute('aria-expanded', 'false'); }
});


/* Центр: прогноз остатка по дням — столбик = день, клик показывает платежи дня */
function HBC_EVF() { return {
  0: [['ООО «Моулин Роз»', -245000], ['ПАО «Ростелеком»', -8990], ['ООО «Абсолют»', -996010]],
  5: [['Зарплата за ноябрь', -1850000]],
  7: [['Поступление от ООО «Ромашка»', 640000]],
  10: [['Аренда офиса', -180000]],
  14: [['ООО «Юнион Плей»', -32000], ['Поступление от ИП Соколов', 215000]],
  20: [['Аванс сотрудникам', -740000], ['Страховые взносы', -410000]],
  23: [['НДС за IV квартал', -520000]],
  25: [['Поступление от ООО «Вектор»', 1200000]],
  29: [['Аренда офиса', -180000]],
}; }

function hbcDays() {
  let b = 12570880.95; const out = [], HBC_EV = HBC_EVF();
  for (let i = 0; i < 30; i++) { const d = new Date(2026, 11, 5 + i), ev = HBC_EV[i] || []; b += ev.reduce((t, e) => t + e[1], 0); out.push({ d, ev, b }); }
  return out;
}
function hbcDetail(x, i) {
  const dt = `${i === 0 ? 'Сегодня, ' : ''}${x.d.getDate()} ${['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'][x.d.getMonth()]}, ${['вс','пн','вт','ср','чт','пт','сб'][x.d.getDay()]}`;
  const fmt = v => (v > 0 ? '+' : '−') + Math.abs(v).toLocaleString('ru-RU') + NB + '₽';
  return `<div class="hbc-dh"><b>${dt}</b><span>остаток ≈ ${(x.b / 1e6).toFixed(1).replace('.', ',')}${NB}млн${NB}₽</span></div>${x.ev.length ? `<ul class="hbc-ev">${x.ev.map(e => `<li><span>${esc(e[0])}</span><b class="${e[1] > 0 ? 'in' : ''}">${fmt(e[1])}</b></li>`).join('')}</ul>` : '<p class="hbc-none">Платежей не запланировано</p>'}`;
}
function hubForecast() {
  const N = window.__hbcN || 30, A = hbcDays(), D = A.slice(0, N), sel = window.__hbcSel ?? -1, mn = Math.min(...A.map(x => x.b)) * .9, mx = Math.max(...A.map(x => x.b));
  const WD = ['вс','пн','вт','ср','чт','пт','сб'], lab = x => `${x.d.getDate()} ${['янв','фев','мар','апр','май','июн','июл','авг','сен','окт','ноя','дек'][x.d.getMonth()]}`;
  const ticks = N === 7 ? D.map((x, i) => `<span>${i ? WD[x.d.getDay()] + ' ' + x.d.getDate() : 'Сегодня'}</span>`).join('') : N === 14 ? [0, 4, 9, 13].map(i => `<span>${i ? lab(D[i]) : 'Сегодня'}</span>`).join('') : '<span>Сегодня</span><span class="hbc-xm">12 дек</span><span>19 дек</span><span class="hbc-xm">26 дек</span><span>3 янв</span>';
  const up = A.flatMap((x, i) => x.ev.map(e => ({ i, x, e }))).filter(o => o.i > 0).slice(0, 3);
  const fmt = v => (v > 0 ? '+' : '−') + Math.abs(v).toLocaleString('ru-RU') + NB + '₽';
  return `<div class="hub-bal-chart" data-n="${N}"><div class="hbc-k"><span>Прогноз остатка</span><span class="hbc-per" role="tablist" aria-label="Период">${[[7, 'Неделя'], [14, '2 недели'], [30, 'Месяц']].map(([n, t]) => `<button type="button" role="tab" class="${n === N ? 'on' : ''}" aria-selected="${n === N}" data-hbc-n="${n}">${t}</button>`).join('')}</span></div>
    <div class="hbc-bars" aria-label="Проведите пальцем по графику, чтобы увидеть платежи по дням">${D.map((x, i) => `<button type="button" class="hbc-b ${i === sel ? 'on' : ''} ${x.ev.length ? 'has' : ''}" data-hbc="${i}" aria-label="${x.d.getDate()}.${x.d.getMonth() + 1}"><i style="height:${Math.max(8, Math.round((x.b - mn) / (mx - mn) * 100))}%"></i></button>`).join('')}</div>
    <div class="hbc-x">${ticks}</div>
    <div class="hbc-d" aria-live="polite" ${sel < 0 || sel >= N ? 'hidden' : ''}>${sel < 0 || sel >= N ? '' : hbcDetail(D[sel], sel)}</div>
    <div class="hbc-up"><span class="hbc-up-k">Ближайшие платежи</span>${up.map(o => `<button type="button" class="hbc-up-r" data-hbc-go="${o.i}"><span>${lab(o.x)}</span><b>${esc(o.e[0])}</b><i class="${o.e[1] > 0 ? 'in' : ''}">${fmt(o.e[1])}</i></button>`).join('')}</div></div>`;
}
function hbcPick(box, i, keep) {
  const tip = box.querySelector('.hbc-d'), b = box.querySelector(`[data-hbc="${i}"]`);
  window.__hbcSel = i;
  box.querySelectorAll('[data-hbc]').forEach(x => x.classList.toggle('on', +x.dataset.hbc === i));
  if (i < 0 || !b) { tip.hidden = true; return; }
  tip.innerHTML = hbcDetail(hbcDays()[i], i); tip.hidden = false;
  const br = b.getBoundingClientRect(), cr = box.getBoundingClientRect(), bars = box.querySelector('.hbc-bars').getBoundingClientRect(), w = tip.offsetWidth;
  tip.style.left = Math.max(0, Math.min(cr.width - w, br.left - cr.left + br.width / 2 - w / 2)) + 'px';
  if (matchMedia('(max-width: 768px)').matches) { tip.style.bottom = 'auto'; tip.style.top = (bars.bottom - cr.top + 32) + 'px'; } else { tip.style.top = 'auto'; tip.style.bottom = (cr.bottom - bars.top + 8) + 'px'; }
}
const hbcAt = (bars, x) => { const r = bars.getBoundingClientRect(), n = bars.children.length; return Math.max(0, Math.min(n - 1, Math.floor((x - r.left) / r.width * n))); };
let hbcDrag = null;
let hbcPin = -1;
document.addEventListener('pointerdown', e => { const bars = e.target.closest('.hbc-bars'); if (!bars) return; hbcDrag = bars; hbcPin = hbcAt(bars, e.clientX); hbcPick(bars.closest('.hub-bal-chart'), hbcAt(bars, e.clientX)); });
document.addEventListener('pointermove', e => {
  if (hbcDrag) { hbcPick(hbcDrag.closest('.hub-bal-chart'), hbcAt(hbcDrag, e.clientX)); return; }
  if (e.pointerType !== 'mouse') return; const bars = e.target.closest('.hbc-bars'); if (bars) hbcPick(bars.closest('.hub-bal-chart'), hbcAt(bars, e.clientX)); else { const box = document.querySelector('.hub-bal-chart'); if (box && window.__hbcSel >= 0 && window.__hbcSel !== hbcPin && !e.target.closest('.hbc-d')) hbcPick(box, hbcPin); }
});
document.addEventListener('pointerup', () => { if (hbcDrag) hbcPin = window.__hbcSel; hbcDrag = null; });
document.addEventListener('pointercancel', () => { hbcDrag = null; });
document.addEventListener('click', e => {
  const n = e.target.closest('[data-hbc-n]'), g = e.target.closest('[data-hbc-go]');
  if (n) { window.__hbcN = +n.dataset.hbcN; window.__hbcSel = -1; const box = n.closest('.hub-bal-chart'); box.outerHTML = hubForecast(); return; }
  if (g) { const i = +g.dataset.hbcGo, box = g.closest('.hub-bal-chart'); if (i >= (window.__hbcN || 30)) { window.__hbcN = 30; box.outerHTML = hubForecast(); } const nb = document.querySelector('.hub-bal-chart'); hbcPick(nb, i); return; }
  if (!e.target.closest('.hub-bal-chart')) { hbcPin = -1; document.querySelectorAll('.hub-bal-chart').forEach(b => { if (window.__hbcSel >= 0) hbcPick(b, -1); }); }
});

/* Мобилка: баланс сворачивается в одну строку, шеврон раскрывает подробности */
document.addEventListener('click', e => {
  const b = e.target.closest('[data-bal-tog]'); if (!b) return;
  const box = b.closest('.money-col, .hub-balance'); if (!box) return;
  window.__balOpen = !box.classList.contains('bal-open');
  box.classList.toggle('bal-open', window.__balOpen); b.setAttribute('aria-expanded', String(window.__balOpen));
});

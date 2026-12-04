/* ═══ Новичок: «Запуск бизнеса за 5 шагов» + «Гид по бизнесу» (тур по странице) ═══
   Тур понимает, где находится пользователь: главная конкретного варианта или «Прокачка бизнеса».
   У новичка тур стартует сам один раз на каждой странице; дальше — по кнопке «Гид по бизнесу» в шапке. */
(function () {
  const SEEN = 'alfa-tour-seen', LAUNCH = 'alfa-launch';
  const isNewbie = () => typeof presetId !== 'undefined' && PRESETS[presetId] && PRESETS[presetId].newbie;
  const pageKey = () => (concept === 'hub' && hubPage === 'boosts') ? 'boosts' : concept;
  const seen = () => { try { return JSON.parse(localStorage.getItem(SEEN) || '{}'); } catch (e) { return {}; } };
  const markSeen = k => { const s = seen(); s[k] = 1; localStorage.setItem(SEEN, JSON.stringify(s)); };
  const vis = el => el && el.offsetParent !== null && el.getBoundingClientRect().height > 8;
  const byText = (t, up) => { const h = [...document.querySelectorAll('h2, h3, h4, b, strong, .lg-top b')].find(e => vis(e) && e.textContent.trim().startsWith(t)); return h ? (up ? h.closest(up) : h) : null; };
  const q = s => typeof s === 'function' ? s() : [...document.querySelectorAll(s)].find(vis);

  /* ── Запуск бизнеса ── */
  const LSTEPS = [
    { k: 'topup', t: 'Пополнить счёт', d: 'Переведите деньги с другого счёта — без комиссии', task: 't2', cta: 'Пополнить' },
    { k: 'pay', t: 'Сделать первый платёж', d: 'Оплатите счёт поставщика или налог — шаблон сохранится', cta: 'Создать платёж' },
    { k: 'acct', t: 'Пригласить бухгалтера', d: 'Он готовит платежи, вы подписываете в одно касание', cta: 'Пригласить' },
    { k: 'card', t: 'Выпустить бизнес-карту', d: 'Для закупок и расходов сотрудников, с лимитами', task: 't7', cta: 'Выпустить' },
    { k: 'guard', t: 'Защитить бизнес от блокировок', d: 'Проверка по 115-ФЗ до первых крупных платежей', task: 't1', cta: 'Проверить' }
  ];
  const roleSteps = () => (typeof role !== 'undefined' && role === 'acct') ? LSTEPS.map(x => x.k === 'acct' ? { k: 'onec', t: 'Подключить выгрузку из 1С', d: 'Платёжки уходят в банк без ручного ввода', cta: 'Подключить' } : x) : LSTEPS;
  const ldone = () => { try { return new Set(JSON.parse(localStorage.getItem(LAUNCH) || '[]')); } catch (e) { return new Set(); } };
  const launchHTML = () => {
    const ST = roleSteps(), d = ldone(), n = ST.filter(s => d.has(s.k)).length, next = ST.find(s => !d.has(s.k));
    if (n === ST.length) return `<section class="nb-launch nb-done"><div class="nb-head"><span class="nb-kick">Запуск бизнеса</span><b class="nb-title">Бизнес запущен — все 5 шагов пройдены</b><span class="nb-sub">Дела появятся здесь, как только придут первые документы</span></div><button class="btn btn-sm btn-fill" data-launch-reset="1">Пройти заново</button></section>`;
    return `<section class="nb-launch" aria-label="Запуск бизнеса за 5 шагов">
      <div class="nb-head"><span class="nb-kick">Запуск бизнеса</span><b class="nb-title">5 шагов, чтобы бизнес заработал</b>
        <span class="nb-sub">Начните с первого — каждый шаг займёт пару минут. Шаги с бустами сразу попадут в коллекцию «Прокачки бизнеса».</span>
        <span class="nb-prog" role="progressbar" aria-valuemin="0" aria-valuemax="5" aria-valuenow="${n}"><i style="width:${n * 20}%"></i></span><span class="nb-count">${n} из 5</span></div>
      <ol class="nb-steps">${ST.map((s, i) => {
        const ok = d.has(s.k), cur = next && next.k === s.k;
        return `<li class="nb-step ${ok ? 'ok' : ''} ${cur ? 'cur' : ''}"><span class="nb-n">${ok ? '✓' : i + 1}</span>
          <span class="nb-b"><b>${s.t}</b><span>${s.d}</span></span>
          ${ok ? '<span class="nb-ok">Готово</span>' : `<button class="btn btn-sm ${cur ? 'btn-red' : 'btn-fill'}" data-launch="${s.k}">${s.cta}</button>`}</li>`; }).join('')}</ol></section>`;
  };
  const injectLaunch = () => {
    document.querySelectorAll('.nb-launch').forEach(x => x.remove());
    if (!isNewbie() || pageKey() === 'boosts') return;
    const u = document.getElementById('unified'); if (!u) return;
    const top = u.querySelector('.hub-top');
    if (top) {
      const cal = u.querySelector('.hub-cal'); if (cal) cal.insertAdjacentHTML('afterbegin', launchHTML()); else top.insertAdjacentHTML('afterend', launchHTML());
      const pulse = top.querySelector('.hub-pulse.done');
      if (pulse) pulse.innerHTML = `<span class="hub-pulse-b"><b>Добро пожаловать в Альфа-Бизнес</b><span>Счёт открыт. Начните с пяти шагов запуска — это минут десять.</span></span><button class="btn btn-sm btn-red" data-launch-go="1">К шагам запуска</button>`;
    } else u.insertAdjacentHTML('afterbegin', launchHTML());
  };
  document.addEventListener('click', e => {
    const g = e.target.closest('[data-launch-go]'); if (g) { e.preventDefault(); document.querySelector('.nb-launch')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
    const b = e.target.closest('[data-launch]'), r = e.target.closest('[data-launch-reset]');
    if (r) { localStorage.removeItem(LAUNCH); injectLaunch(); return; }
    if (!b) return; e.preventDefault(); e.stopPropagation();
    const s = roleSteps().find(x => x.k === b.dataset.launch), d = ldone(); d.add(s.k); localStorage.setItem(LAUNCH, JSON.stringify([...d]));
    if (s.task && typeof openTask === 'function') openTask(s.task); else if (typeof toast === 'function') toast(`Шаг «${s.t}» засчитан`);
    injectLaunch();
  }, true);

  /* ── Шаги тура по страницам ── */
  const CASES = {
    flow: { q: '#unified .htabs', t: 'Дела в работе', d: 'Всё, что ждёт вашего действия: подписать, оплатить, отправить. Самое срочное — сверху, полезные решения банка — последней строкой списка.' },
    inbox: { q: '.ilist', t: 'Очередь документов', d: 'Слева — документы по порядку, справа — открытый документ. Подписали — следующий открывается сам.' },
    packs: { q: '.pbtns', t: 'Пакеты по смыслу', d: 'Налоги, зарплата, поставщики — документы собраны в пакеты, их можно подписать разом.' },
    hub: { q: '.hub-cal', t: 'Календарь платежей', d: 'Лента дней: что нужно подписать сегодня и в ближайшие дни, с суммами.' }
  };
  const acctNote = () => (typeof role !== 'undefined' && role === 'acct') ? ' Вы готовите документы — руководитель подписывает.' : '';
  const HOME = k => [
    { q: '.nb-launch', t: 'Запуск бизнеса', d: 'Пять первых шагов для новой компании. Прогресс сохраняется, а когда придут первые документы, здесь появятся дела.' },
    { q: '.quick, .hub-acts-m', t: 'Быстрые действия', d: 'Платёж, выписка, письмо в банк — в один клик с любой страницы.' },
    { q: '.money-card, .hub-balance', t: 'Деньги компании', d: 'Остаток по всем счетам, счета и бизнес-карты.' },
    { q: '#bonus', t: 'Альфа-Выгодно', d: 'Баллы за подключённые решения банка. Их можно вывести рублями или оплатить ими сервисы партнёров.' },
    { q: '.hub-pulse', t: 'Срочное', d: 'Документы со сроком сегодня и одна кнопка, чтобы разобрать их разом.' },
    { q: k === 'hub' ? '.hub-offers' : '#banners', t: 'Предложения банка', d: 'Продукты, подобранные под ваш бизнес. Клик — короткая карточка без ухода со страницы.' },
    { ...CASES[k], d: CASES[k].d + acctNote() },
    { q: '.hand-panel', t: 'Ускорим ваши процессы', d: 'Наблюдения из ваших операций: что можно автоматизировать или поручить бухгалтеру.' },
    { q: '#grow', t: 'Полезно для бизнеса', d: 'Бизнес-бусты: подключили решение — получили 500 баллов и награду в коллекцию.' },
    { q: '.who-guide', t: 'Гид всегда под рукой', d: 'Забыли, что где? Нажмите «Гид по бизнесу» — он покажет подсказки для страницы, на которой вы сейчас.' }
  ];
  const BOOSTS = [
    { q: '.bt-head', t: 'Прокачка бизнеса', d: 'Здесь собираются подключённые решения банка — бизнес-бусты. Каждый экономит деньги, время или защищает от рисков.' },
    { q: '.br-wrap > .br-iso2, .br-wrap > [class^="br-iso"], .br-wrap > .br-stage', t: 'Коллекция', d: '7 колонн с сейфами. Подключили буст — сейф открывается, на колонне появляется его знак.' },
    { q: '.br-path', t: 'Путь к «Золотому льву»', d: 'Сколько бустов собрано, сколько баллов получено и сколько бизнес экономит в месяц. Все 7 — золотой уровень на год.' },
    { q: '.league', t: 'Лига бустов', d: 'Сезонное соревнование команд вашего уровня. Соперники видят только название и аватар команды — данные компании не участвуют.' },
    { q: '.bt-bar', t: 'Навигация', d: '«Главная» — назад к делам, «Все бусты» — полный каталог, команда лиги — здесь же.' }
  ];
  const stepsFor = k => (k === 'boosts' ? BOOSTS : HOME(k)).map(s => ({ ...s, el: q(s.q) })).filter(s => vis(s.el));

  /* ── Движок ── */
  let T = null;
  const hole = document.createElement('div'); hole.className = 'tour-hole';
  const tip = document.createElement('div'); tip.className = 'tour-tip'; tip.setAttribute('role', 'dialog'); tip.setAttribute('aria-live', 'polite');
  const place = () => {
    if (!T) return; const s = T.steps[T.i]; if (!s || !document.contains(s.el)) { s && (s.el = q(s.q)); if (!s || !s.el) return; }
    const r = s.el.getBoundingClientRect(), pad = 8;
    Object.assign(hole.style, { top: r.top - pad + 'px', left: r.left - pad + 'px', width: r.width + pad * 2 + 'px', height: Math.min(r.height + pad * 2, innerHeight - 16) + 'px' });
    const W = Math.min(360, innerWidth - 32), th = tip.offsetHeight || 200;
    let top = r.bottom + 16, arrow = 'up';
    if (top + th > innerHeight - 16) { top = r.top - th - 16; arrow = 'down'; }
    if (top < 16) { top = Math.min(innerHeight - th - 16, Math.max(16, r.top + 16)); arrow = 'none'; }
    let left = Math.min(Math.max(16, r.left + r.width / 2 - W / 2), innerWidth - W - 16);
    Object.assign(tip.style, { top: top + 'px', left: left + 'px', width: W + 'px' });
    tip.dataset.arrow = arrow; tip.style.setProperty('--ax', Math.min(Math.max(24, r.left + r.width / 2 - left), W - 24) + 'px');
  };
  const show = () => {
    const s = T.steps[T.i], n = T.steps.length;
    tip.innerHTML = `<span class="tt-count">${T.i + 1} из ${n}</span><b class="tt-t">${s.t}</b><p class="tt-d">${s.d}</p>
      <div class="tt-acts"><button type="button" class="tt-skip" data-tour="skip">${T.i === n - 1 ? 'Закрыть' : 'Пропустить тур'}</button>
      <span class="tt-nav">${T.i ? '<button type="button" class="btn btn-sm btn-fill" data-tour="back">Назад</button>' : ''}<button type="button" class="btn btn-sm btn-dark" data-tour="next">${T.i === n - 1 ? 'Готово' : 'Далее'}</button></span></div>`;
    place();
    if (!document.documentElement.classList.contains('shot')) {
      // Прокручиваем так, чтобы на экране были и блок, и подсказка
      const r = s.el.getBoundingClientRect(), th = (tip.offsetHeight || 200) + 32, top = 88, room = innerHeight - top - 16;
      let delta = 0;
      if (r.height + th <= room) { if (r.top < top || r.bottom + th > innerHeight - 16) delta = r.top - top - Math.max(0, (room - r.height - th) / 2); }
      else if (r.top < top || r.top > innerHeight * 0.5) delta = r.top - top;
      if (Math.abs(delta) > 4) (document.scrollingElement || document.documentElement).scrollBy({ top: delta, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
    setTimeout(place, 200); setTimeout(place, 450); setTimeout(place, 800);
    tip.querySelector('[data-tour="next"]').focus({ preventScroll: true });
  };
  const start = (k, auto) => {
    const steps = stepsFor(k); if (!steps.length) return;
    T = { k, i: 0, steps, auto }; document.body.append(hole, tip); document.body.classList.add('touring'); show();
  };
  const stop = () => { if (!T) return; markSeen(T.k); T = null; hole.remove(); tip.remove(); document.body.classList.remove('touring'); };
  window.__tourStart = k => start(k || pageKey());

  document.addEventListener('click', e => {
    const g = e.target.closest('[data-guide]'); if (g) { e.preventDefault(); e.stopPropagation(); stop(); start(pageKey()); return; }
    const b = e.target.closest('[data-tour]'); if (!b || !T) return; e.preventDefault(); e.stopPropagation();
    const a = b.dataset.tour;
    if (a === 'skip') return stop();
    if (a === 'back') { T.i = Math.max(0, T.i - 1); return show(); }
    if (a === 'next') { if (T.i >= T.steps.length - 1) return stop(); T.i++; return show(); }
  }, true);
  document.addEventListener('keydown', e => {
    if (!T) return;
    if (e.key === 'Escape') { e.preventDefault(); stop(); }
    else if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); tip.querySelector('[data-tour="next"]').click(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); tip.querySelector('[data-tour="back"]')?.click(); }
  });
  addEventListener('scroll', place, { passive: true }); addEventListener('resize', () => { place(); if (isNewbie() && concept === 'hub') injectLaunch(); });

  /* ── Встраиваемся в рендер прототипа ── */
  const _render = render;
  render = function () {
    _render.apply(this, arguments);
    document.body.classList.toggle('is-newbie', !!isNewbie());
    injectLaunch();
    if (T) { T.steps.forEach(s => { if (!document.contains(s.el)) s.el = q(s.q); }); place(); return; }
    const k = pageKey();
    if (isNewbie() && !seen()[k] && !document.documentElement.classList.contains('shot')) setTimeout(() => { if (!T && pageKey() === k && !document.querySelector('#viewer.on')) start(k, true); }, 800);
  };
  // При переходе в состояние «Новичок» тур можно увидеть заново
  document.addEventListener('click', e => { const b = e.target.closest('[data-state]'); if (b && b.dataset.state === 'newbie') localStorage.removeItem(SEEN); }, true);
  // ?tour=1 — запустить гид для текущей страницы (для показа и съёмки)
  const qs = new URLSearchParams(location.search);
  if (qs.get('preset') && PRESETS[qs.get('preset')]) setTimeout(() => { presetId = qs.get('preset'); loadPreset(presetId); render(); }, 350);
  if (qs.has('tour')) setTimeout(() => { start(pageKey()); const n = +qs.get('tourstep') || 1; if (T && n > 1) { T.i = Math.min(n - 1, T.steps.length - 1); show(); } }, 1300);
  render();
})();

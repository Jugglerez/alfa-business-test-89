/* ═══ Вариант 5 · «Пульс» — концепт за рамками кита ═══
   Тёмный необанк-дашборд: главная отвечает не «что подписать», а «что будет с деньгами».
   Фирменный элемент — «Пульс денег»: прогноз остатка на 30 дней, на котором дела и бусты
   стоят в тот день, когда они влияют на деньги. Остальное — лучшее из вариантов 1–4:
   срочное одной кнопкой (1), дела компактным списком (3), бусты и «Прокачка» (4). */
(function () {
  const BAL = 12570880.95;
  const D0 = new Date(2026, 11, 3);   // «сегодня» прототипа — 3 декабря
  let DAYS = +(localStorage.getItem('pz-range') || 30); if (![7, 30, 90, 365].includes(DAYS)) DAYS = 30;
  let CMP = localStorage.getItem('pz-cmp') === '1';
  const EXP = false; let ACC = 'all', OPF = 'all', OPO = -1;
  let VIEW = localStorage.getItem('pz-view') || 'line'; if (!['line', 'bars', 'flow', 'cal'].includes(VIEW)) VIEW = 'line';
  const RLBL = { 7: ['неделю', '7 дней'], 30: ['месяц', '30 дней'], 90: ['квартал', '3 месяца'], 365: ['год', 'год'] };
  let BALO = false;
  const MON = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
  const dayDate = i => new Date(D0.getFullYear(), D0.getMonth(), D0.getDate() + i);
  const dLabel = i => { const d = dayDate(i); return i === 0 ? 'Сегодня' : i === 1 ? 'Завтра' : `${d.getDate()} ${MON[d.getMonth()]}, ${WD[d.getDay()]}`; };
  const short = n => { const a = Math.abs(n); return (n < 0 ? '−' : '') + (a >= 1e6 ? (a / 1e6).toLocaleString('ru-RU', { maximumFractionDigits: 1 }) + ' млн' : Math.round(a / 1000).toLocaleString('ru-RU') + ' тыс') + ' ₽'; };
  const ptsPill = n => `<span class="pz-ppill">+${Number(n).toLocaleString('ru-RU')}${icon('points', 16)}</span>`;
  const rub = n => (n < 0 ? '−' : n > 0 ? '+' : '') + Math.abs(Math.round(n)).toLocaleString('ru-RU') + ' ₽';

  /* События месяца: дела из прототипа + регулярные платежи и поступления (пример) */
  let MOVE = null;   // перенос платежа, предложенный ассистентом: { title, from, to }
  const events = () => {
    const ev = [];
    const hot = docs.filter(d => d.hot && d.sum);
    if (hot.length) ev.push({ day: 0, sum: -hot.reduce((s, d) => s + d.sum, 0), title: `Срочные платежи · ${hot.length}`, kind: 'doc', hot: true });
    docs.filter(d => !d.hot && d.sum).forEach(d => { const m = /(\d{2})\.12\.2026/.exec(d.due || ''); if (m) ev.push({ day: +m[1] - 3, sum: -d.sum, title: d.party, kind: 'doc' }); });
    for (let i = 1; i < DAYS; i++) { const d = dayDate(i), dd = d.getDate(), m = d.getMonth(), last = new Date(d.getFullYear(), m + 1, 0).getDate();
      if (dd === 5) ev.push({ day: i, sum: 1248300, title: 'ООО «Маркет Плюс» · выручка', kind: 'in' });
      if (dd === 12 && [0, 3, 6, 9, 11].includes(m)) ev.push({ day: i, sum: -386000, title: 'Налог УСН за квартал', kind: 'tax', boost: 't5' });
      if (dd === 15 && !(m === 11 && docs.some(x => /Сотрудники/.test(x.party || '')))) ev.push({ day: i, sum: -612000, title: 'Зарплата · 14 человек', kind: 'pay', boost: 't6' });
      if (dd === 20) ev.push({ day: i, sum: -310000, title: 'Аренда · ООО «Гранит»', kind: 'pay' });
      if (dd === 22) ev.push({ day: i, sum: 980000, title: 'Поступление по договору № 88', kind: 'in' });
      if (dd === 28 && (m + 1) % 3 === 0) ev.push({ day: i, sum: -540000, title: 'НДС за квартал', kind: 'tax', boost: 't5' });
      if (dd === last) ev.push({ day: i, sum: 420000, title: 'ИП Соколов · оплата счёта', kind: 'in' }); }
    if (MOVE) ev.forEach(e => { if (e.sum === MOVE.sum && e.day === MOVE.from) { e.day = MOVE.to; MOVE.title = e.title; } });
    return ev.filter(e => e.day >= 0 && e.day < DAYS).sort((a, b) => a.day - b.day);
  };
  const series = ev => { let b = BAL; return Array.from({ length: DAYS }, (_, i) => { ev.filter(e => e.day === i).forEach(e => { b += e.sum; }); return b; }); };

  const G = () => DAYS > 90 ? 7 : DAYS > 30 ? 3 : 1;
  const KS = () => { const g = G(), k = []; for (let i = 0; i < DAYS - 1; i += g) k.push(i); k.push(DAYS - 1); return k; };
  const snap = i => KS().reduce((a, k) => Math.abs(k - i) < Math.abs(a - i) ? k : a, 0);
  const prevOf = s => s.map((v, i) => Math.round(BAL * .9 + (v - BAL) * .85 + Math.sin(i * 2 * Math.PI / Math.max(7, DAYS / 4)) * BAL * .025));
  const scale = s => { const all = CMP ? s.concat(prevOf(s)) : s, mn = Math.min(...all), mx = Math.max(...all), pad = (mx - mn) * .25 || 1; return [mn - pad, mx + pad]; };
  const smooth = P => { if (P.length < 3) return P.map((p, n) => `${n ? 'L' : 'M'}${p[0]},${p[1]}`).join(' '); let d = `M${P[0][0]},${P[0][1]}`; for (let n = 0; n < P.length - 1; n++) { const p0 = P[n - 1] || P[n], p1 = P[n], p2 = P[n + 1], p3 = P[n + 2] || p2, t = .18; const c1x = p1[0] + (p2[0] - p0[0]) * t, c1y = p1[1] + (p2[1] - p0[1]) * t, c2x = p2[0] - (p3[0] - p1[0]) * t, c2y = p2[1] - (p3[1] - p1[1]) * t; d += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2[0]},${p2[1]}`; } return d; };
  const calView = (ev, s) => {
    const [lo, hi] = [Math.min(...s), Math.max(...s)], lead = (dayDate(0).getDay() + 6) % 7, today = 0;
    const cells = [...Array(lead)].map(() => '<i class="pz-cal-e"></i>').join('') + s.map((v, i) => { const k = 1 - (v - lo) / ((hi - lo) || 1), e = ev.filter(x => x.day === i), d = dayDate(i); return `<button type="button" class="pz-cal-d ${i === today ? 'now' : ''} ${v === lo ? 'low' : ''}" data-pz-cday="${i}" style="--k:${k.toFixed(2)}" aria-label="${dLabel(i)}: ${Math.round(v).toLocaleString('ru-RU')} ₽"><b>${d.getDate()}</b>${DAYS <= 90 ? `<span>${short(v).replace(' ₽', '')}</span>` : ''}${e.length ? `<i class="${e.some(x => x.sum > 0) ? 'in' : 'out'}"></i>` : ''}</button>`; }).join('');
    return `<div class="pz-cal ${DAYS > 90 ? 'dense' : ''}"><div class="pz-cal-h">${['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'].map(w => `<span>${w}</span>`).join('')}</div><div class="pz-cal-g">${cells}</div><p class="pz-cal-l"><span>Больше денег</span><i></i><span>Меньше</span></p></div>`;
  };
  const chart = (ev, s) => {
    if (VIEW === 'cal') return calView(ev, s);
    const W = 1000, H = 220, pt = 16, pb = 40, min = Math.min(...s), max = Math.max(...s);
    const [lo, hi] = scale(s), x = i => Math.round(i * W / (DAYS - 1) * 10) / 10, y = v => Math.round((pt + (hi - v) / (hi - lo) * (H - pt - pb)) * 10) / 10;
    const K = KS(), lowI = s.indexOf(min), base = H - pb;
    const bev = G() === 1 ? ev : K.map((k, n, a) => { const from = n ? a[n - 1] : -1, list = ev.filter(e => e.day > from && e.day <= k); return list.length ? { day: k, sum: list.reduce((t, e) => t + e.sum, 0), hot: list.some(e => e.hot) } : null; }).filter(Boolean);
    const mxs = Math.max(1, ...bev.map(e => Math.abs(e.sum))), mid = H - pb + 20, bw = Math.max(3, Math.min(16, W / K.length * .5));
    const marks = `<line class="pz-zero" x1="0" x2="${W}" y1="${mid}" y2="${mid}"/>` + bev.map(e => { const h = Math.max(3, Math.abs(e.sum) / mxs * 18); return `<g class="pz-ev ${e.sum > 0 ? 'in' : 'out'} ${e.hot ? 'hot' : ''}" data-pz-day="${e.day}"><rect x="${x(e.day) - bw / 2}" width="${bw}" y="${e.sum > 0 ? mid - h : mid}" height="${h}" rx="1.5"/></g>`; }).join('');
    const prev = CMP ? prevOf(s) : null;
    let body = '';
    if (VIEW === 'line') {
      const line = smooth(K.map(i => [x(i), y(s[i])]));
      body = `<path d="${line} L${x(DAYS - 1)},${base} L0,${base} Z" class="pz-area"/>${prev ? `<path d="${smooth(K.map(i => [x(i), y(prev[i])]))}" class="pz-prev soft"/>` : ''}<path d="${line}" class="pz-line soft"/>${marks}`;
    } else if (VIEW === 'bars') {
      const w = Math.max(2, W / K.length * .62);
      body = (prev ? K.map(i => `<rect class="pz-bar-p" x="${(x(i) - w / 2 + w * .18).toFixed(1)}" y="${y(prev[i])}" width="${w.toFixed(1)}" height="${(base - y(prev[i])).toFixed(1)}" rx="${Math.min(6, w / 2).toFixed(1)}"/>`).join('') : '')
        + K.map(i => `<rect class="pz-bar ${i === 0 ? 'now' : ''} ${i === snap(lowI) ? 'low' : ''}" x="${(x(i) - w / 2).toFixed(1)}" y="${y(s[i])}" width="${w.toFixed(1)}" height="${(base - y(s[i])).toFixed(1)}" rx="${Math.min(6, w / 2).toFixed(1)}"/>`).join('') + marks;
    } else {
      const fm = (pt + base) / 2, fh = (base - pt) / 2 - 4, w = Math.max(3, W / K.length * .5);
      body = `<line class="pz-zero" x1="0" x2="${W}" y1="${fm}" y2="${fm}"/>` + bev.map(e => { const h = Math.max(3, Math.abs(e.sum) / mxs * fh); return `<rect class="pz-flow ${e.sum > 0 ? 'in' : 'out'}" x="${(x(e.day) - w / 2).toFixed(1)}" y="${(e.sum > 0 ? fm - h : fm).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${Math.min(4, w / 2).toFixed(1)}"/>`; }).join('')
        + `<path d="${smooth(K.map(i => [x(i), y(s[i])]))}" class="pz-line thin"/>`;
    }
    return `<svg class="pz-chart v-${VIEW}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Прогноз остатка на ${RLBL[DAYS][1]}: от ${short(s[0])} до ${short(s[DAYS - 1])}, минимум ${short(min)} ${dLabel(lowI).toLowerCase()}">
      <line x1="0" x2="${W}" y1="${y(BAL)}" y2="${y(BAL)}" class="pz-base"/>
      ${body}
      <line class="pz-cursor" x1="0" x2="0" y1="${pt}" y2="${H - pb}"/>
      <rect class="pz-hit" x="0" y="0" width="${W}" height="${H}" fill="transparent"/>
    </svg>`;
  };

  const dayPanel = (i, ev, s) => {
    const g = G(), from = g > 1 ? Math.max(0, KS().filter(k => k < i).pop() ?? -1) : i - 1, list = ev.filter(e => e.day > (i ? from : -1) && e.day <= i);
    return `<span class="pz-dp-d">${g > 1 && i ? dayDate(from + 1).getDate() + ' ' + MON[dayDate(from + 1).getMonth()].slice(0, 3) + ' — ' + dLabel(i).toLowerCase() : dLabel(i)}</span><b class="pz-dp-v">${Math.round(s[i]).toLocaleString('ru-RU')} ₽</b>
      <span class="pz-dp-delta ${s[i] - BAL < 0 ? 'neg' : 'pos'}">${i ? rub(s[i] - BAL) + ' к сегодня' : (s[0] !== BAL ? 'после срочных платежей' : 'остаток на сейчас')}</span>
      ${CMP ? (p => `<span class="pz-dp-cmp">В прошлом периоде ${Math.round(p[i]).toLocaleString('ru-RU')} ₽ · <b class="${s[i] - p[i] >= 0 ? 'pos' : 'neg'}">${rub(s[i] - p[i])}</b></span>`)(prevOf(s)) : ''}
      <ul class="pz-dp-list">${list.length ? list.map(e => `<li><span>${esc(e.title)}</span><b class="${e.sum > 0 ? 'pos' : ''}">${rub(e.sum)}</b>${e.boost && TASKS.find(t => t.id === e.boost && !doneTasks.has(t.id)) ? `<button type="button" class="pz-hint" data-task="${e.boost}">${esc(TASKS.find(t => t.id === e.boost).title)} · +500</button>` : ''}</li>`).join('') : '<li class="pz-none">Платежей и поступлений нет</li>'}</ul>`;
  };

  window.viewPulse = function () {
    const ev = events(), s = series(ev), last = s[DAYS - 1], min = Math.min(...s), lowI = s.indexOf(min);
    const hot = docs.filter(d => d.hot), hotSum = hot.reduce((a, d) => a + (d.sum || 0), 0);
    const cats = CATS.map(c => ({ c, list: docs.filter(d => d.cat === c.id) })).filter(x => x.list.length);
    const tasks = openTasks().slice(0, 4), owned = TASKS.filter(t => doneTasks.has(t.id)).length;
    const ops = OPS.slice(0, 6);
    const next = ev.find(e => e.day > 0 && e.sum < 0);
    const chips = [['Подписать срочные', 'data-hot-open="1"'], ['Все бусты', 'data-task-all="1"']];
    return `<div class="pz" data-pz>
      <header class="pz-hero"><h1 class="pz-title">Что важно сегодня</h1>
</header>
      <form class="pz-cmd" data-pz-form>
        <span class="pz-cmd-i" aria-hidden="true"><i class="pz-ai-ic"><svg class="ic" width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M10 3c.4 3.9 2.6 6.1 6.5 6.5-3.9.4-6.1 2.6-6.5 6.5-.4-3.9-2.6-6.1-6.5-6.5C7.4 9.1 9.6 6.9 10 3z"/><path d="M18 13.5c.2 2 1.3 3.1 3.3 3.3-2 .2-3.1 1.3-3.3 3.3-.2-2-1.3-3.1-3.3-3.3 2-.2 3.1-1.3 3.3-3.3z"/></svg></i><span class="pz-wave"><i></i><i></i><i></i><i></i><i></i></span></span>
        <input class="pz-cmd-in" type="text" name="q" placeholder="Спросите или поручите Альфе: «оплати аренду», «что с деньгами в декабре»" aria-label="Спросить Альфу">
        <button type="button" class="pz-cmd-mic" data-pz-mic="1" aria-label="Сказать голосом">${icon('MicLine24Icon', 20)}</button>
        <button class="pz-cmd-go" type="submit" aria-label="Отправить">${icon('ArrowUpLine24Icon', 20)}</button>
        <div class="pz-sugg" role="list" aria-label="Подсказки">${[['Налоги в декабре', 'data-pz-ask="tax"'], ['Когда меньше всего денег', 'data-pz-ask="low"'], ['Все бусты и бонусы', 'data-task-all="1"']].map(([t, a]) => `<button type="button" class="pz-chip" ${a}>${t}</button>`).join('')}</div>
      </form>
      <nav class="pz-qa" aria-label="Быстрые действия">${[['getstmt','Скачать выписку'],['letterbank','Письмо в банк'],['import','Импорт платежей'],['create','Создать платёж',true],['self','Себе в Альфа-Банк']].map(([ic, t, main]) => `<button type="button" class="pz-qa-b ${main ? 'main' : ''}" data-pz-qa="${esc(t)}">${icon(ic, 20)}<span>${esc(t)}</span></button>`).join('')}<button type="button" class="pz-qa-b" data-pz-qa="Ещё">${icon('chevdown', 20)}<span>Ещё</span></button>
</nav>

      <div class="pz-main">
      <section class="pz-today" aria-labelledby="pz-t">
        <h2 id="pz-t" class="pz-tab pz-tab-red">${icon('FlagLine24Icon', 16)}Сегодня</h2>${hot.length ? `<span class="pz-tab pz-tab-r">${icon('ClockAlarmLine24Icon', 20)}до 18:00</span>` : ''}
        ${hot.length ? `<ul class="pz-rows">${hot.slice(0, 3).map(d => `<li><button type="button" data-open="${d.id}"><span><b>${esc(d.party)}</b><i>${esc(d.kind)} ${esc(d.num)}</i></span><b class="pz-amt">${money(d.sum)}</b></button></li>`).join('')}</ul>
          ${(t => t ? `<button type="button" class="pz-boostline" data-task="${t.id}"><img src="assets/pz/${concept === 'mono' ? 'acv' : 'ac'}/${t.id}.png" alt=""><span><b>${esc(t.title)}</b><i>Перед крупным платежом новому получателю — проверка за 1 минуту</i></span>${ptsPill(t.points)}</button>` : '')(TASKS.find(t => t.id === 't1' && !doneTasks.has(t.id)))}
          <button type="button" class="pz-btn pz-btn-white pz-btn-split" data-hot-open="1"><span>Подписать ${hot.length} ${plural(hot.length, 'документ', 'документа', 'документов').replace(/^\d+\s/, '')}</span><b>${money(hotSum)}</b></button>`
          : (() => { const up = docs.filter(d => !d.hot && d.due).sort((a, b) => dueKey(a) < dueKey(b) ? -1 : 1).slice(0, 3);
              return `<div class="pz-clear"><span class="pz-clear-ic">${icon('CheckmarkCircleLine24Icon', 24)}</span><span><b>На сегодня всё подписано</b><i>Срочных платежей нет. Ближайшие — ниже, можно подготовить заранее.</i></span></div>
              ${up.length ? `<ul class="pz-rows">${up.map(d => `<li><button type="button" data-open="${d.id}"><span><b>${esc(d.party || d.title || '')}</b><i>${esc([d.kind, d.num].filter(Boolean).join(' '))} · ${esc(d.due)}</i></span>${d.sum ? `<b class="pz-amt">${money(d.sum)}</b>` : ''}</button></li>`).join('')}</ul>` : `<p class="pz-calm">Следующий платёж — ${next ? `${dLabel(next.day).toLowerCase()}, ${esc(next.title)}` : 'не запланирован'}.</p>`}
              ${(() => { const WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'], days = [...Array(7)].map((_, i) => { const dt = new Date(2026, 11, 3 + i), dd = String(dt.getDate()).padStart(2, '0'), L = docs.filter(d => (d.due || '').includes(dd + '.12.2026')); return { dt, L, sum: L.reduce((t, d) => t + (d.sum || 0), 0) }; }), mx = Math.max(1, ...days.map(d => d.sum)), tot = days.reduce((t, d) => t + d.sum, 0), n = days.reduce((t, d) => t + d.L.length, 0);
                return `<div class="pz-week"><div class="pz-week-h"><span>Платежи на неделе</span><b>${n} · ${short(tot)}</b></div><div class="pz-week-g">${days.map((d, i) => `<button type="button" class="pz-wd ${i ? '' : 'now'}" ${d.L[0] ? `data-open="${d.L[0].id}"` : 'disabled'}><i style="--h:${Math.round(d.sum / mx * 100)}%"></i><b>${d.sum ? short(d.sum).replace(' ₽', '') : '—'}</b><span>${i ? WD[d.dt.getDay()] + ', ' + d.dt.getDate() : 'сегодня'}</span></button>`).join('')}</div></div>`; })()}`; })()}
      </section>

      <section class="pz-cases" aria-labelledby="pz-c">
        <h2 id="pz-c" class="pz-tab">${icon('DocumentLinesLine24Icon', 16)}Дела<span class="pz-tab-n">${cats.reduce((t, x) => t + x.list.length, 0)}</span></h2>
        ${(() => { const all = docs.filter(d => d.hot || d.due), byDay = {}; all.forEach(d => { const m = /(\d{2})\.12\.2026/.exec(d.due || ''), k = d.hot ? '03' : (m ? m[1] : '99'); (byDay[k] ||= []).push(d); });
          const WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'], ks = Object.keys(byDay).sort().slice(0, 7);
          return `<div class="pz-days" role="list" aria-label="Календарь платежей">${ks.map(k => { const L = byDay[k], dt = new Date(2026, 11, +k), sum = L.reduce((t, d) => t + (d.sum || 0), 0); return `<button type="button" class="pz-day ${k === '03' ? 'hot' : ''}" role="listitem" data-open="${L[0].id}"><span>${k === '03' ? 'Сегодня' : k === '99' ? 'Без срока' : WD[dt.getDay()] + ', ' + (+k) + ' дек'}</span><b>${L.length}</b></button>`; }).join('')}</div>`; })()}
        ${cats.length ? `<ul class="pz-rows pz-cats">${cats.map(({ c, list }) => `<li class="pz-cat" data-pz-cat>
          <div class="pz-cat-h" role="button" tabindex="0" aria-expanded="false"><span><b>${esc(c.title)}</b><i>${list[0].due ? esc(list[0].due) : 'без срока'}</i></span><b class="pz-n ${list.some(d => d.hot) ? 'hot' : ''}">${list.length}</b><span class="pz-chev" aria-hidden="true">${icon('chevron', 16)}</span></div>
          <div class="pz-opd-w"><div class="pz-cat-l">${list.slice(0, 4).map(d => `<button type="button" class="pz-cat-d" data-open="${d.id}"><span><b>${esc(d.party || d.title || '')}</b><i>${esc([d.kind, d.num].filter(Boolean).join(' '))}${d.due ? ' · ' + esc(d.due) : ''}</i></span>${d.sum ? `<b>${money(d.sum)}</b>` : ''}</button>`).join('')}
            ${list.length > 1 ? `<div class="pz-cat-f"><button type="button" class="pz-link-all" data-open="${list[0].id}">${list.length > 4 ? `Ещё ${list.length - 4} · ` : ''}Все ${list.length} ${plural(list.length, 'документ', 'документа', 'документов').replace(/^\d+ /, '')}${icon('chevron', 16)}</button></div>` : ''}</div></div></li>`).join('')}</ul>` : '<p class="pz-calm">Дел нет — всё под контролем.</p>'}
      </section>
      </div>

      <div class="pz-side">
      <section class="pz-money ${BALO ? 'open' : ''}" aria-labelledby="pz-h">
        <button type="button" class="pz-bal-h" data-pz-bal="1" aria-expanded="${BALO}"><span id="pz-h" class="pz-k">На счетах сейчас</span>
        ${(a => `<b class="pz-sum">${Math.floor(a.sum).toLocaleString('ru-RU')}<span>,${String(Math.round(a.sum % 1 * 100)).padStart(2, '0')} ₽</span></b>`)(HUB_ACC.find(a => a.id === ACC) || HUB_ACC[0])}<span class="pz-bal-chev" aria-hidden="true">${icon('chevdown', 20)}</span></button>
        <div class="pz-bal-more">        <div class="pz-accs" role="tablist" aria-label="Счета">${HUB_ACC.map(a => `<button type="button" role="tab" data-pz-acc="${a.id}" class="${a.id === ACC ? 'on' : ''}" aria-selected="${a.id === ACC}">${a.id === 'all' ? 'Все счета' : (/Накоп/.test(a.t) ? 'Накопительный ' : '') + '··' + a.id}</button>`).join('')}</div>
        <span class="pz-fc">После срочных платежей — <b>${short(s[0])}</b></span>
        <div class="pz-assets"><a class="pz-asset" href="#">${icon('WalletLine24Icon', 20)}<span><b>Счета</b><i>3 счёта в рублях</i></span></a><a class="pz-asset" href="#">${icon('CardLine24Icon', 20)}<span><b>Бизнес-карты</b><i>2 карты</i></span></a></div>
        <span class="pz-fc pz-credit">Доступно к подключению 5 000 000 ₽ · переводите себе бесплатно</span>
        <dl class="pz-fcl"><div><dt>Через ${RLBL[DAYS][1]}</dt><dd>≈ ${short(last)}</dd></div></dl>

      </div>
      </section>

      <section class="pz-pts" aria-labelledby="pz-p">
        <div class="pz-pts-h"><span id="pz-p" class="pz-k">Баллы «Альфа-Выгодно»</span><button type="button" class="pz-link-all" data-task-all="1">Как потратить${icon('chevron', 16)}</button></div>
        <div class="pz-pts-body">
          ${(() => { const N = 44, on = Math.round(Math.min(1, points / 3000) * N), R1 = 70; return `<svg class="pz-rays" viewBox="0 0 200 200" aria-hidden="true"><defs><linearGradient id="pzRayG" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="200" y2="200"><stop offset="0" stop-color="#C9C3FF"/><stop offset="1" stop-color="#897EFF"/></linearGradient></defs>${[...Array(N)].map((_, k) => { const t = k / N * Math.PI * 2, a = t - Math.PI / 2, star = Math.pow(Math.abs(Math.cos(2 * t)), 6), L = 5 + 25 * star, x1 = 100 + Math.cos(a) * R1, y1 = 100 + Math.sin(a) * R1, x2 = 100 + Math.cos(a) * (R1 + L), y2 = 100 + Math.sin(a) * (R1 + L); return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" class="${k < on ? 'on' : ''}" style="--d:${k * 24}ms"/>`; }).join('')}</svg>`; })()}
          <div class="pz-coin3d" data-pz-coin aria-hidden="true"></div>
        </div>
        <div class="pz-pts-info"><b class="pz-pts-n">${points.toLocaleString('ru-RU')}<span> из 3 000</span></b>
          <span class="pz-fc">${points >= 3000 ? 'Можно вывести рублями на счёт' : `До вывода рублями — ${(3000 - points).toLocaleString('ru-RU')} баллов, это ${Math.ceil((3000 - points) / 500)} ${plural(Math.ceil((3000 - points) / 500), 'буст', 'буста', 'бустов').replace(/^\d+ /, '')}`}</span></div>
        ${tasks[0] ? `<button type="button" class="pz-pts-next" data-task="${tasks[0].id}"><img src="assets/pz/${concept === 'mono' ? 'acv' : 'ac'}/${tasks[0].id}.png" alt=""><span><b>${esc(tasks[0].title)}</b><i>Следующий буст</i></span>${ptsPill(tasks[0].points)}</button>` : ''}
      </section>

      <section class="pz-aside" aria-label="Альфа-ассистент">
        ${(() => {
          const c = ev.filter(e => e.kind === 'pay' && !e.boost && e.sum < 0 && e.day > 0 && e.day <= lowI).sort((x, y) => y.day - x.day)[0], inc = c && ev.find(e => e.sum > 0 && e.day > c.day);
          const viz = (() => { const W = 320, H = 150, after = (c && inc && !MOVE) ? s.map((v, i) => i >= c.day && i < inc.day ? v - c.sum : v) : null, all = after ? s.concat(after) : s, hi = Math.max(...all), lo = Math.min(...all), X = i => 8 + i / (DAYS - 1) * (W - 16), Y = v => 24 + (hi - v) / ((hi - lo) || 1) * (H - 56), K = KS(), L = smooth(K.map(i => [X(i), Y(s[i])]));
            const mins = after ? Math.min(...after) : null;
            const ticks = [0, Math.round((DAYS - 1) / 2), DAYS - 1].map(i => `<text x="${X(i)}" y="${H - 4}" text-anchor="${i ? (i === DAYS - 1 ? 'end' : 'middle') : 'start'}" class="ax">${i ? dayDate(i).getDate() + ' ' + MON[dayDate(i).getMonth()].slice(0, 3) : 'сегодня'}</text>`).join('');
            const big = ev.filter(e => Math.abs(e.sum) >= 150000 && e.day > 0 && e.day < DAYS).slice(0, 8).map(e => `<circle cx="${X(e.day)}" cy="${Y(s[e.day])}" r="3" class="${e.sum > 0 ? 'in' : 'out'}"/>`).join('');
            return `<div class="pz-agent-viz"><div class="pz-av-top"><span><i>Минимум ${dLabel(lowI).toLowerCase()}</i><b class="low">${short(min)}</b></span>${after ? `<span class="arr">${icon('chevron', 16)}</span><span><i>После переноса</i><b class="up">${short(mins)}</b></span>` : `<span><i>Через ${RLBL[DAYS][1]}</i><b>${short(last)}</b></span>`}</div>
              <svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><defs><linearGradient id="pzAvG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#EF3124" stop-opacity=".35"/><stop offset="1" stop-color="#EF3124" stop-opacity="0"/></linearGradient></defs>
                ${[0, 1, 2].map(k => `<line x1="8" x2="${W - 8}" y1="${24 + k * (H - 56) / 2}" y2="${24 + k * (H - 56) / 2}" class="grid"/>`).join('')}
                <path d="${L} L${X(DAYS - 1)},${H - 24} L${X(0)},${H - 24} Z" fill="url(#pzAvG)"/><path d="${L}" class="ln"/>
                ${after ? `<path d="${smooth(K.map(i => [X(i), Y(after[i])]))}" class="ln-after"/><rect x="${X(c.day)}" y="16" width="${X(inc.day) - X(c.day)}" height="${H - 40}" rx="4" class="win"/><text x="${X(c.day)}" y="12" class="lb">${esc(c.title.split(" ·")[0].toLowerCase())} −${short(-c.sum).replace(' ₽', '')}</text><text x="${X(inc.day)}" y="${H - 28}" text-anchor="end" class="lb in">+${short(inc.sum).replace(' ₽', '')}</text>` : ''}
                ${big}<circle cx="${X(lowI)}" cy="${Y(min)}" r="5" class="low"/>${ticks}</svg></div>`; })();
          const head = `<span class="pz-agent-k"><svg class="ic" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M10 3c.4 3.9 2.6 6.1 6.5 6.5-3.9.4-6.1 2.6-6.5 6.5-.4-3.9-2.6-6.1-6.5-6.5C7.4 9.1 9.6 6.9 10 3z"/><path d="M18 13.5c.2 2 1.3 3.1 3.3 3.3-2 .2-3.1 1.3-3.3 3.3-.2-2-1.3-3.1-3.3-3.3 2-.2 3.1-1.3 3.3-3.3z"/></svg>Альфа-ассистент</span>` + viz;
          if (MOVE) return `<div class="pz-agent done">${head}<p>Перенесли «${esc(MOVE.title)}» на ${dLabel(MOVE.to).toLowerCase()}. Самый низкий остаток теперь <b>${short(min)}</b>.</p><span class="pz-say-a"><button type="button" class="pz-chip" data-pz-undo="1">Отменить</button></span></div>`;
          if (!c || !inc) return `<div class="pz-agent">${head}<p>Денег хватает на все платежи месяца. Минимум — <b>${short(min)}</b> ${dLabel(lowI).toLowerCase()}.</p></div>`;
          return `<div class="pz-agent">${head}<p>${dLabel(lowI)} останется <b>${short(min)}</b>. Предлагаю перенести «${esc(c.title)}» (${short(-c.sum)}) на ${dLabel(inc.day).toLowerCase()} — после поступления ${short(inc.sum)}.</p>
            <span class="pz-say-a"><button type="button" class="pz-chip pz-chip-main" data-pz-move="${c.day}|${inc.day}|${c.sum}">Перенести на ${dayDate(inc.day).getDate()} ${MON[dayDate(inc.day).getMonth()].slice(0, 3)}</button><button type="button" class="pz-chip" data-pz-skip="1">Не сейчас</button></span></div>`;
        })()}
      </section>
      </div>

      ${EXP ? `<section class="pz-fore" data-pz-fore aria-label="Прогноз остатка">
        <div class="pz-money-top"><div class="pz-bal"><h2 class="pz-h2">Прогноз остатка</h2><span class="pz-fc">Ведите по графику — справа покажем день</span></div><div class="pz-dp" aria-live="polite">${dayPanel(0, ev, s)}</div></div>
        <div class="pz-views" role="tablist" aria-label="Вид графика">${[['line', 'Линия'], ['bars', 'Столбики'], ['flow', 'Поток'], ['cal', 'Календарь']].map(([k, t]) => `<button type="button" role="tab" data-pz-view="${k}" class="${k === VIEW ? 'on' : ''}" aria-selected="${k === VIEW}">${t}</button>`).join('')}</div>
        <div class="pz-chart-w v-${VIEW}">${chart(ev, s)}<i class="pz-mk pz-mk-low" style="left:${(lowI / (DAYS - 1) * 100).toFixed(2)}%;top:${(((16 + (scale(s)[1] - min) / (scale(s)[1] - scale(s)[0]) * 164)) / 220 * 100).toFixed(2)}%"></i><i class="pz-mk-line" aria-hidden="true"></i><i class="pz-mk pz-mk-dot"></i></div>
        <div class="pz-axis" aria-hidden="true">${(DAYS === 7 ? [0, 1, 2, 3, 4, 5, 6] : [0, 1, 2, 3, 4].map(k => Math.round(k * (DAYS - 1) / 4))).map(i => `<span style="left:${(i / (DAYS - 1) * 100).toFixed(2)}%">${i === 0 ? 'сегодня' : DAYS === 365 ? MON[dayDate(i).getMonth()].slice(0, 3) + ' ' + dayDate(i).getFullYear() : dayDate(i).getDate() + ' ' + MON[dayDate(i).getMonth()].slice(0, 3)}</span>`).join('')}</div>
        <div class="pz-chart-bar"><div class="pz-seg" role="tablist" aria-label="Период"><i class="pz-seg-thumb" aria-hidden="true"></i>${[[7, 'Неделя'], [30, 'Месяц'], [90, 'Квартал'], [365, 'Год']].map(([n, t]) => `<button type="button" role="tab" data-pz-range="${n}" class="${n === DAYS ? 'on' : ''}" aria-selected="${n === DAYS}">${t}</button>`).join('')}</div></div>
        <p class="pz-legend"><span class="lg-out">Платежи и налоги ${short(-ev.filter(e => e.sum < 0).reduce((t, e) => t + e.sum, 0)).replace(/^/, '−')}</span><span class="lg-in">Поступления +${short(ev.filter(e => e.sum > 0).reduce((t, e) => t + e.sum, 0))}</span><button type="button" class="pz-cmp ${CMP ? 'on' : ''}" data-pz-cmp="1" aria-pressed="${CMP}"><i aria-hidden="true"></i>Сравнить с прошлым периодом</button></p>
      </section>` : ''}

      <section class="pz-club" aria-labelledby="pz-b">
        <img class="pz-club-art ${owned < 7 ? 'off' : ''}" src="assets/pz/${concept === 'mono' ? 'acv' : 'ac'}/lion.png" alt="">
        <h2 id="pz-b" class="pz-h2">Прокачка бизнеса</h2>
        <b class="pz-club-n">${owned} из 7</b>
        <span class="pz-club-t">бустов собрано · ${points.toLocaleString('ru-RU')} баллов «Альфа-Выгодно»</span>
        <span class="pz-club-bar"><i style="width:${owned / 7 * 100}%"></i></span>
        <button type="button" class="pz-btn pz-btn-white" data-boosts="1">Коллекция и лига</button>
      </section>

      <section class="pz-boosts" aria-labelledby="pz-u">
        <div class="pz-sec-h"><h2 id="pz-u" class="pz-h2">Ускорит ваш бизнес</h2><button type="button" class="pz-link" data-task-all="1">Все бусты</button></div>
        ${tasks.length ? `<div class="pz-bcards">${tasks.slice(0, 3).map(t => `<button type="button" class="pz-bcard" data-task="${t.id}"><span class="pz-stage" aria-hidden="true"><img src="assets/pz/${concept === 'mono' ? 'acv' : 'ac'}/${t.id}.png" alt=""></span><b>${esc(t.title)}</b><span>${esc(t.why.split('.')[0])}</span><span class="pz-bcard-f">${ptsPill(t.points)}<span class="pz-gift" title="Подарок в коллекцию бизнес-бустов">+${icon('GiftBoxLine24Icon', 16)}</span><span class="pz-min">${t.min} мин</span></span></button>`).join('')}</div>` : '<p class="pz-calm">Все бусты подключены — вы «Супер Босс».</p>'}
      </section>

      <section class="pz-offers" aria-labelledby="pz-of">
        <div class="pz-sec-h"><h2 id="pz-of" class="pz-h2">Предложения банка</h2><button type="button" class="pz-link" data-task-all="1">Все предложения</button></div>
        <div class="pz-offer-row">${[...(BANNERS[role] || BANNERS.owner).filter(b => !b.task).slice(0, 3), { title: 'Депозит для бизнеса', text: 'Доход на свободный остаток', img: 'banners/savings-stack' }].map(b => `<button type="button" class="pz-offer" data-banner="${esc(b.title)}"><img src="assets/${b.img}.png" alt=""><span><b>${esc(b.title)}</b><i>${esc(b.text)}</i></span>${icon('chevron', 16)}</button>`).join('')}</div>
      </section>
      ${typeof handBlock === 'function' ? `<div class="pz-hand">${handBlock()}</div>` : ''}

      <section class="pz-ops" aria-labelledby="pz-o">
        ${(() => { const all = OPS.slice(0, 8), inS = all.filter(o => o.t === 'in').reduce((t, o) => t + o.sum, 0), outS = all.filter(o => o.t !== 'in').reduce((t, o) => t + o.sum, 0), list = all.filter(o => OPF === 'all' || (OPF === 'in' ? o.t === 'in' : o.t !== 'in'));
          return `<div class="pz-ops-h"><h2 id="pz-o" class="pz-h2">Операции</h2>
          <div class="pz-opf" role="tablist" aria-label="Фильтр операций">${[['all', 'Все', all.length], ['in', 'Поступления', '+' + short(inS)], ['out', 'Списания', '−' + short(outS)]].map(([k, t, n]) => `<button type="button" role="tab" data-pz-opf="${k}" class="${k === OPF ? 'on' : ''}" aria-selected="${k === OPF}">${t}<i>${n}</i></button>`).join('')}</div></div>
          <div class="pz-opt" role="table" aria-label="Операции за сегодня и вчера">
            <div class="pz-opr head" role="row"><span role="columnheader">Контрагент и назначение</span><span role="columnheader">Категория</span><span role="columnheader">Счёт</span><span role="columnheader">Статус</span><span role="columnheader" class="r">Сумма</span><span></span></div>
            ${list.map((o, k) => { const i = all.indexOf(o); return `<div class="pz-opr" role="row" data-pz-op="${i}" tabindex="0" aria-expanded="false">
              <span role="cell" class="pz-opc"><span class="pz-ava ${o.t === 'in' ? 'in' : ''}" aria-hidden="true">${esc(o.party.replace(/[«»"]/g, '').replace(/^(ООО|ПАО|АО|ИП)\s+/, '').charAt(0))}</span><span class="pz-op-b"><b>${esc(o.party)}</b><i>${esc(o.purpose)}</i></span></span>
              <span role="cell" class="pz-muted">${esc(o.cat || '')}</span>
              <span role="cell" class="pz-muted">${esc(o.acc || '')}</span>
              <span role="cell"><span class="pz-st ${o.st === 'hold' ? 'hold' : ''}">${o.st === 'hold' ? 'В обработке' : 'Исполнен'}</span></span>
              <span role="cell" class="r"><b class="pz-amt">${rub(o.t === 'in' ? o.sum : -o.sum)}</b><i class="pz-muted">${esc(o.day || o.d)}</i></span>
              <span class="pz-chev" aria-hidden="true">${icon('chevron', 16)}</span><span class="pz-opd-w"><span class="pz-opd" role="cell"><span><i>Дата</i><b>${esc(o.d)}</b></span><span><i>${o.t === 'in' ? 'Счёт зачисления' : 'Счёт списания'}</i><b>${esc(o.acc)}</b></span><span><i>Назначение</i><b>${esc(o.purpose)}</b></span><span class="pz-opd-a"><span class="pz-mini main" role="button" tabindex="0">Повторить платёж</span><span class="pz-mini" role="button" tabindex="0">Скачать выписку</span></span></span></span>
            </div>`; }).join('')}
          </div>`; })()}
      </section>
    </div>`;
  };

  /* Живой график: ведёте по графику — справа день, остаток и что в этот день происходит */
  const segThumb = () => { const seg = document.querySelector('.pz-seg'), on = seg && seg.querySelector('button.on'), th = seg && seg.querySelector('.pz-seg-thumb'); if (!on || !th) return; th.style.width = on.offsetWidth + 'px'; th.style.transform = `translateX(${on.offsetLeft}px)`; };
  addEventListener('resize', segThumb);
  /* Начисление баллов: монетки вылетают из буста и летят в крутящуюся монету */
  let lastPts = null, flyFrom = null;
  document.addEventListener('click', e => { const t = e.target.closest('.pz [data-task]'); if (t) flyFrom = t.getBoundingClientRect(); }, true);
  const COIN = `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#897EFF"/><path fill="#fff" fill-rule="evenodd" d="M12.095 6c-1.178 0-1.544.714-1.858 1.623L7 17h2.146l.748-2.23h4.13l.694 2.23H17l-3.085-9.377C13.617 6.716 13.273 6 12.095 6zM13.427 12.888H10.52l1.466-4.445h.055l1.386 4.445z"/></svg>`;
  const flyCoins = (from, to) => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const tr = to.getBoundingClientRect(), tx = tr.left + tr.width / 2, ty = tr.top + tr.height / 2;
    const fx = from ? from.left + from.width / 2 : innerWidth / 2, fy = from ? from.top + from.height / 3 : innerHeight * .7;
    for (let k = 0; k < 10; k++) {
      const c = document.createElement('i'); c.className = 'pz-flycoin'; c.innerHTML = COIN; document.body.appendChild(c);
      const sx = fx + (Math.random() - .5) * 120, sy = fy + (Math.random() - .5) * 60, mx = (sx + tx) / 2 + (Math.random() - .5) * 160, my = Math.min(sy, ty) - 120 - Math.random() * 120;
      c.animate([
        { transform: `translate(${sx}px,${sy}px) scale(.4)`, opacity: 0 },
        { transform: `translate(${sx}px,${sy - 30}px) scale(1)`, opacity: 1, offset: .15 },
        { transform: `translate(${mx}px,${my}px) scale(1.1) rotate(${(Math.random() - .5) * 180}deg)`, opacity: 1, offset: .55 },
        { transform: `translate(${tx}px,${ty}px) scale(.5)`, opacity: 0 }
      ], { duration: 1100 + k * 60, delay: k * 70, easing: 'cubic-bezier(.45,0,.2,1)', fill: 'forwards' }).onfinish = () => c.remove();
    }
    setTimeout(() => { to.closest('.pz-pts')?.classList.add('pz-hit-pulse'); setTimeout(() => to.closest('.pz-pts')?.classList.remove('pz-hit-pulse'), 900); }, 1100);
  };
  const bind = () => {
    segThumb(); requestAnimationFrame(() => document.querySelector('.pz-seg')?.classList.add('ready'));
    const root = document.querySelector('[data-pz]'); if (!root) return;
    { const cur = points, tgt = root.querySelector('[data-pz-coin]'); if (lastPts !== null && cur > lastPts && tgt) { const go = () => flyCoins(flyFrom, tgt); const r = tgt.getBoundingClientRect(); if (r.top < 0 || r.bottom > innerHeight) { tgt.scrollIntoView({ block: 'center', behavior: 'smooth' }); setTimeout(() => flyCoins(null, tgt), 600); } else setTimeout(go, 150); flyFrom = null; } lastPts = cur; }
    const cn = root.querySelector('[data-pz-coin]'); if (cn) { const go = () => window.CoinGL && window.CoinGL.attach(cn, Math.min(1, points / 3000), true); window.CoinGL ? go() : addEventListener('coingl-ready', go, { once: true }); }
    const svg = root.querySelector('.pz-chart'); if (!svg) return; const hit = svg.querySelector('.pz-hit'), ev = events(), s = series(ev);
    const vb = svg.viewBox.baseVal, cur = svg.querySelector('.pz-cursor'), panel = root.querySelector('.pz-dp');
    const lineY = i => { const [lo, hi] = scale(s); return 16 + (hi - s[i]) / (hi - lo) * (220 - 16 - 40); };
    const mk = root.querySelector('.pz-mk-dot');
    const set = i => { i = snap(Math.max(0, Math.min(DAYS - 1, i))); const x = i * vb.width / (DAYS - 1); cur.setAttribute('x1', x); cur.setAttribute('x2', x); mk.style.left = (i / (DAYS - 1) * 100) + '%'; const ln = root.querySelector('.pz-mk-line'); if (ln) { ln.style.left = (i / (DAYS - 1) * 100) + '%'; ln.classList.add('on'); } mk.style.top = (lineY(i) / 220 * 100) + '%'; mk.classList.add('on'); svg.classList.add('on'); panel.innerHTML = dayPanel(i, ev, s); root.dataset.day = i; };
    const fromEvt = e => { const r = svg.getBoundingClientRect(); return Math.round((e.clientX - r.left) / r.width * (DAYS - 1)); };
    let fx = null; hit.addEventListener('pointermove', e => { const r = svg.getBoundingClientRect(), f = (e.clientX - r.left) / r.width * (DAYS - 1), cur = +(root.dataset.day ?? -1); if (fx === null || Math.abs(f - cur) > G() * .65) { fx = f; set(Math.round(f)); } });
    hit.addEventListener('pointerdown', e => set(fromEvt(e)));
    svg.setAttribute('tabindex', '0');
    svg.addEventListener('keydown', e => { const i = +(root.dataset.day || 0); if (e.key === 'ArrowRight') { e.preventDefault(); set(i + G()); } if (e.key === 'ArrowLeft') { e.preventDefault(); set(i - G()); } });
    window.__pzSet = set;
  };
  const ask = k => {
    const ev = events(), s = series(ev);
    const chart = document.querySelector('[data-pz-fore]'); chart && chart.scrollIntoView({ block: 'center', behavior: 'smooth' });
    if (k === 'low') { const i = s.indexOf(Math.min(...s)), out = ev.filter(e => e.day > 0 && e.day <= i && e.sum < 0 && !e.hot).sort((a, b) => a.sum - b.sum).slice(0, 1); if (typeof toast === 'function') toast(`Минимум ${dLabel(i).toLowerCase()}: ${short(s[i])}. Можно сдвинуть: ${out.map(e => `${e.title} (${rub(e.sum)})`).join(', ') || 'крупных платежей нет'}`); }
    if (k === 'tax') { const t = ev.filter(e => e.kind === 'tax'); window.__pzSet && t[0] && window.__pzSet(t[0].day); if (typeof toast === 'function') toast(`Налоги в декабре: ${rub(t.reduce((a, e) => a + e.sum, 0))} — ${t.map(e => e.title).join(', ')}`); }
  };
  const listen = () => {
    const f = document.querySelector('[data-pz-form]'), inp = f && f.querySelector('.pz-cmd-in'); if (!f) return;
    if (f.classList.contains('is-listening')) { f._sr && f._sr.stop(); return; }
    f.scrollIntoView({ block: 'center', behavior: 'smooth' });
    const ph = inp.placeholder, done = () => { f.classList.remove('is-listening'); inp.placeholder = ph; if (inp.value.trim()) f.requestSubmit(); };
    f.classList.add('is-listening'); inp.value = ''; inp.placeholder = 'Слушаю… скажите, что сделать';
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SR) { try { const r = new SR(); f._sr = r; r.lang = 'ru-RU'; r.interimResults = true; r.onresult = ev => { inp.value = [...ev.results].map(x => x[0].transcript).join(' '); }; r.onerror = () => { f._sr = null; demo(); }; r.onend = () => { if (f._sr) { f._sr = null; done(); } }; r.start(); return; } catch (_) {} }
    function demo() { const t = 'Что с деньгами в декабре'; let k = 0; const it = setInterval(() => { inp.value = t.slice(0, ++k); if (k >= t.length) { clearInterval(it); setTimeout(done, 400); } }, 45); }
    setTimeout(demo, 900);
  };
  document.addEventListener('click', e => { if (e.target.closest('[data-pz-mic]')) { e.preventDefault(); listen(); return; } });
  document.addEventListener('click', e => { const a = e.target.closest('[data-pz-ask]'); if (a) { e.preventDefault(); ask(a.dataset.pzAsk); } const f = e.target.closest('[data-pz-focus]'); if (f) { e.preventDefault(); const i = document.querySelector('.pz-cmd-in'); i && (i.scrollIntoView({ block: 'center', behavior: 'smooth' }), i.focus({ preventScroll: true })); } const rg = e.target.closest('[data-pz-range]'); if (rg) { DAYS = +rg.dataset.pzRange; localStorage.setItem('pz-range', DAYS); const keep = scrollY; render(); scrollTo(0, keep); return; }
    const mv = e.target.closest('[data-pz-move]'); if (mv) { const [f, t, sm] = mv.dataset.pzMove.split('|').map(Number); MOVE = { title: '', from: f, to: t, sum: sm }; const keep = scrollY; render(); scrollTo(0, keep); if (typeof toast === 'function') toast('Платёж перенесён — прогноз пересчитан'); return; }
    if (e.target.closest('[data-pz-undo]')) { MOVE = null; const keep = scrollY; render(); scrollTo(0, keep); return; }
    const sk = e.target.closest('[data-pz-skip]'); if (sk) { sk.closest('.pz-agent').classList.add('hide'); return; }
    const ch = e.target.closest('.pz-cat-h'); if (ch) { const li = ch.closest('.pz-cat'), was = li.classList.contains('open'); document.querySelectorAll('.pz-cat.open').forEach(x => { x.classList.remove('open'); x.querySelector('.pz-cat-h').setAttribute('aria-expanded', 'false'); }); if (!was) { li.classList.add('open'); ch.setAttribute('aria-expanded', 'true'); } return; }
    const of = e.target.closest('[data-pz-opf]'); if (of) { OPF = of.dataset.pzOpf; OPO = -1; const keep = scrollY; render(); scrollTo(0, keep); return; }
    const op = e.target.closest('[data-pz-op]'); if (op && !e.target.closest('.pz-opd-a')) { const was = op.classList.contains('open'); document.querySelectorAll('.pz-opr.open').forEach(r => { r.classList.remove('open'); r.setAttribute('aria-expanded', 'false'); }); if (!was) { op.classList.add('open'); op.setAttribute('aria-expanded', 'true'); } return; }
    const qa = e.target.closest('[data-pz-qa]'); if (qa) { if (typeof toast === 'function') toast(`«${qa.dataset.pzQa}» — откроется в рабочем Альфа-Бизнесе`); return; }
    const bl = e.target.closest('[data-pz-bal]'); if (bl) { BALO = !BALO; const s = bl.closest('.pz-money'); s.classList.toggle("open", BALO); bl.setAttribute('aria-expanded', String(BALO)); return; }
    const ac = e.target.closest('[data-pz-acc]'); if (ac) { ACC = ac.dataset.pzAcc; const keep = scrollY; render(); scrollTo(0, keep); return; }
    const vw = e.target.closest('[data-pz-view]'); if (vw) { VIEW = vw.dataset.pzView; localStorage.setItem('pz-view', VIEW); const keep = scrollY; render(); scrollTo(0, keep); return; }
    const cd = e.target.closest('[data-pz-cday]'); if (cd) { const ev = events(), sr = series(ev), pn = document.querySelector('.pz-dp'); document.querySelectorAll('.pz-cal-d.on').forEach(b => b.classList.remove('on')); cd.classList.add('on'); if (pn) pn.innerHTML = dayPanel(+cd.dataset.pzCday, ev, sr); return; }
    const cm = e.target.closest('[data-pz-cmp]'); if (cm) { CMP = !CMP; localStorage.setItem('pz-cmp', CMP ? '1' : '0'); const keep = scrollY; render(); scrollTo(0, keep); return; }
    const sg = e.target.closest('.pz-seg button'); if (sg) { sg.parentElement.querySelectorAll('button').forEach(b => { b.classList.toggle('on', b === sg); b.setAttribute('aria-selected', b === sg); }); segThumb(); } });
  document.addEventListener('submit', e => {
    if (!e.target.matches('[data-pz-form]')) return; e.preventDefault();
    const q = (e.target.q.value || '').toLowerCase();
    if (/налог/.test(q)) ask('tax'); else if (/мало|меньше|дно|минимум/.test(q)) ask('low');
    else if (/подпис|срочн/.test(q)) document.querySelector('.pz [data-hot-open]')?.click();
    else if (/буст|бонус|балл/.test(q)) document.querySelector('.pz [data-task-all]')?.click();
    else if (typeof toast === 'function') toast('В концепте ассистент понимает: налоги, срочные платежи, когда меньше всего денег, бусты');
    e.target.q.value = '';
  });
  // после каждого рендера варианта 5 оживляем график
  const check = () => { const r = document.querySelector('[data-pz]'); if (r && !r.dataset.bound) { r.dataset.bound = 1; bind(); } };
  const mo = new MutationObserver(check);
  const startMo = () => { mo.observe(document.getElementById('unified') || document.body, { childList: true }); check(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startMo); else startMo();
})();

/* Лента быстрых действий: перетаскивание мышью */
(() => {
  let el = null, x0 = 0, s0 = 0, moved = false;
  document.addEventListener('pointerdown', e => { const q = e.target.closest('.pz-qa'); if (!q || e.pointerType !== 'mouse' || q.scrollWidth <= q.clientWidth) return; el = q; x0 = e.clientX; s0 = q.scrollLeft; moved = false; });
  document.addEventListener('pointermove', e => { if (!el) return; const dx = e.clientX - x0; if (Math.abs(dx) > 4) { moved = true; el.classList.add('dragging'); } if (moved) el.scrollLeft = s0 - dx; });
  document.addEventListener('pointerup', () => { if (!el) return; const q = el; el = null; setTimeout(() => q.classList.remove('dragging'), 0); });
  document.addEventListener('click', e => { if (moved && e.target.closest('.pz-qa')) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
})();

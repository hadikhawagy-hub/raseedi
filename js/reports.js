/**
 * رَصيدي — reports.js
 * الرسوم البيانية (Chart.js)، صفحة التقارير، وسجل العمليات الموحد.
 */
(function (R) {
  'use strict';

  const { calc, store, model } = R;
  R.pages = R.pages || {};
  R.actions = R.actions || {};
  const ui = () => R.ui;

  /* ================================================================== */
  /* إدارة الرسوم                                                        */
  /* ================================================================== */

  const active = new Map(); // معرف العنصر ← { chart, build }

  const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  const charts = {
    /** build(theme) يعيد إعدادات Chart.js، ويُعاد استدعاؤه عند تبديل المظهر. */
    draw(id, build) {
      const canvas = document.getElementById(id);
      if (!canvas) return;
      if (typeof Chart === 'undefined') {
        canvas.parentElement.innerHTML = '<p class="quiet">تعذّر تحميل مكتبة الرسوم. تحقق من وجود الملف js/vendor/chart.umd.min.js.</p>';
        return;
      }
      const theme = {
        ink: token('--ink'), muted: token('--muted'), line: token('--line'), surface: token('--surface'),
        income: token('--income'), expense: token('--expense'), saving: token('--saving'), past: token('--past'),
        category: (n) => token(`--c${n}`),
      };
      Chart.defaults.font.family = 'Cairo, Tajawal, Tahoma, sans-serif';
      Chart.defaults.font.size = 12;
      Chart.defaults.color = theme.muted;
      active.set(id, { chart: new Chart(canvas, build(theme)), build });
    },
    destroyAll() {
      active.forEach(({ chart }) => chart.destroy());
      active.clear();
    },
    refreshTheme() {
      const items = [...active].map(([id, { build }]) => [id, build]);
      charts.destroyAll();
      items.forEach(([id, build]) => charts.draw(id, build));
    },
  };
  R.charts = charts;

  const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** إعدادات مشتركة: محور واحد، شبكة خافتة، واتجاه من اليمين لليسار. */
  const baseOptions = (t, { legend = false, title } = {}) => ({
    responsive: true,
    maintainAspectRatio: false,
    layout: { padding: { left: 8 } },
    animation: reducedMotion() ? false : { duration: 350 },
    interaction: { mode: 'index', intersect: false },
    scales: {
      x: { reverse: true, grid: { display: false }, border: { color: t.line }, ticks: { maxRotation: 0, autoSkipPadding: 10 } },
      y: {
        position: 'right', beginAtZero: true, border: { display: false }, grid: { color: t.line },
        ticks: { maxTicksLimit: 5, callback: (v) => v.toLocaleString('en-US') },
      },
    },
    plugins: {
      legend: {
        display: legend, position: 'top', align: 'start', rtl: true, textDirection: 'rtl',
        labels: { usePointStyle: true, boxWidth: 8, boxHeight: 8, padding: 16, color: t.muted },
      },
      tooltip: {
        rtl: true, textDirection: 'rtl', backgroundColor: t.ink, titleColor: t.surface, bodyColor: t.surface,
        padding: 10, cornerRadius: 8, usePointStyle: true, boxPadding: 4,
        filter: (item) => item.raw !== null,
        callbacks: {
          ...(title ? { title } : {}),
          label: (item) => ` ${item.dataset.label}: ${ui().moneyText(item.raw)}`,
        },
      },
    },
  });

  const barStyle = { borderRadius: 4, maxBarThickness: 22, categoryPercentage: 0.7, barPercentage: 0.9 };

  /* ================================================================== */
  /* صفحة التقارير                                                       */
  /* ================================================================== */

  let selected = '';

  const selectedKey = () => selected || calc.monthKey(ui().today());

  function availableYears(state) {
    const years = new Set([Number(ui().today().slice(0, 4)), Number(selectedKey().slice(0, 4))]);
    [state.incomes, state.expenses, state.savings].forEach((list) => list.forEach((i) => years.add(Number(i.date.slice(0, 4)))));
    const min = Math.min(...years);
    const max = Math.max(...years);
    return Array.from({ length: max - min + 1 }, (_, i) => String(max - i));
  }

  const hasMoney = (list) => list.some((m) => m.income || m.expenses || m.savings);

  R.pages.reports = {
    title: 'التقارير والتحليلات',
    render(state) {
      const u = ui();
      const key = selectedKey();
      const [year, month] = key.split('-');
      const r = calc.monthReport(state, key, u.today());
      const series = calc.yearSeries(state, year);
      const label = u.formatDate(key, 'month');
      const change = r.change === null ? 'لا توجد مصروفات في الشهر السابق للمقارنة'
        : r.change === 0 ? 'مماثلة للشهر السابق'
          : `${r.change > 0 ? 'أعلى' : 'أقل'} من الشهر السابق بنسبة ${u.percentText(Math.abs(r.change))}`;
      const chartBox = (id, name) => `<div class="chart"><canvas id="${id}" role="img" aria-label="${name}"></canvas></div>`;
      const top = r.categories[0];

      return `
        <div class="page-intro with-action"><p>التقارير بالشهر الميلادي، بينما تعتمد لوحة التحكم على دورة الراتب.</p>
          <div class="period-picker">
            <label>الشهر<select id="report-month">${u.optionsHTML(Array.from({ length: 12 }, (_, i) => {
              const m = String(i + 1).padStart(2, '0');
              return [m, u.formatDate(`2026-${m}`, 'monthName')];
            }), month)}</select></label>
            <label>السنة<select id="report-year">${u.optionsHTML(availableYears(state).map((y) => [y, y]), year)}</select></label>
          </div></div>
        <div class="stats four">
          ${u.stat({ label: 'دخل الشهر', iconName: 'trending-up', value: u.money(r.income), sub: r.extra ? `منه ${u.money(r.extra)} إضافي` : 'الراتب والدخل الإضافي' })}
          ${u.stat({ label: 'مصروفات الشهر', iconName: 'trending-down', value: u.money(r.expenses), sub: change })}
          ${u.stat({ label: 'الادخار الشهري', iconName: 'piggy-bank', value: u.money(r.savings), sub: r.income > 0 ? `${u.percentText(calc.percent(r.savings, r.income))} من الدخل` : 'صافي الإيداع والسحب' })}
          ${u.stat({ label: 'المصروفات إلى الراتب', iconName: 'gauge', value: u.percentText(r.ratio), tone: r.ratio > 100 ? 'negative' : '', sub: r.ratio === null ? 'لا يوجد راتب مسجل حتى هذا الشهر' : `من راتب ${u.money(r.baseSalary)}` })}
        </div>
        <div class="two-col even">
          <section class="panel">
            <h2>توزيع المصروفات حسب التصنيف</h2>
            ${r.categories.length ? `<div class="donut"><div class="donut-chart"><canvas id="chart-categories" role="img" aria-label="توزيع مصروفات ${label} حسب التصنيف"></canvas><p><small>الإجمالي</small><strong>${u.number(r.expenses)}</strong><small>ر.س</small></p></div>
              <ul class="legend">${r.categories.map((c) => {
                const cat = u.category(c.categoryId);
                return `<li><i style="background:var(--c${cat.color})"></i><span>${u.esc(cat.name)}</span><b>${u.percentText(c.percent)}</b></li>`;
              }).join('')}</ul></div>` : u.empty('chart-pie', `لا توجد مصروفات في ${label}`, 'اختر شهرًا آخر أو سجّل مصروفاتك.')}
          </section>
          <section class="panel">
            <h2>أكثر التصنيفات استهلاكًا</h2>
            ${top ? `<p class="insight">ذهب ${u.percentText(top.percent)} من مصروفاتك إلى <strong>${u.esc(u.category(top.categoryId).name)}</strong>.</p>
              <ol class="cat-bars">${r.categories.slice(0, 6).map((c) => {
                const cat = u.category(c.categoryId);
                return `<li style="--chip:var(--c${cat.color})"><span>${u.esc(cat.name)} <small>${u.opsText(c.count)}</small></span><b>${u.money(c.total)}</b>${u.bar((c.total / top.total) * 100, 'cat', cat.name)}</li>`;
              }).join('')}</ol>` : '<p class="quiet">يظهر الترتيب بعد تسجيل مصروفات في هذا الشهر.</p>'}
          </section>
        </div>
        <section class="panel">
          <h2>تطور المصروفات خلال ${label}</h2>
          <p class="hint">مجموع ما صُرف حتى كل يوم، مقارنة بالشهر السابق.</p>
          ${r.expenses || r.previous.expenses ? chartBox('chart-trend', `المصروفات التراكمية في ${label}`) : '<p class="quiet">لا توجد مصروفات في هذا الشهر أو الشهر السابق.</p>'}
        </section>
        <div class="two-col even">
          <section class="panel"><h2>الدخل والمصروفات في ${year}</h2>${hasMoney(series) ? chartBox('chart-flow', `الدخل والمصروفات لكل شهر في ${year}`) : '<p class="quiet">لا توجد بيانات في هذه السنة.</p>'}</section>
          <section class="panel"><h2>مقارنة المصروفات بين الأشهر</h2><p class="hint">آخر ستة أشهر حتى ${label}.</p>${calc.lastMonths(state, key, 6).some((m) => m.expenses) ? chartBox('chart-months', 'مصروفات آخر ستة أشهر') : '<p class="quiet">لا توجد مصروفات في هذه الأشهر.</p>'}</section>
        </div>
        <section class="panel">
          <h2>ملخص أشهر ${year}</h2>
          <div class="table-wrap"><table class="table compact">
            <thead><tr><th>الشهر</th><th>الدخل</th><th>المصروفات</th><th>الادخار</th><th>المصروفات إلى الراتب</th></tr></thead>
            <tbody>${series.map((m) => `<tr ${m.key === key ? 'class="current"' : ''}>
              <td data-label="الشهر">${u.formatDate(m.key, 'monthName')}</td><td data-label="الدخل">${u.money(m.income)}</td>
              <td data-label="المصروفات">${u.money(m.expenses)}</td><td data-label="الادخار">${u.money(m.savings)}</td>
              <td data-label="المصروفات إلى الراتب">${u.percentText(m.ratio)}</td></tr>`).join('')}</tbody>
          </table></div>
        </section>`;
    },

    mount(root, state) {
      const u = ui();
      const key = selectedKey();
      const [year] = key.split('-');
      const update = () => {
        selected = `${root.querySelector('#report-year').value}-${root.querySelector('#report-month').value}`;
        R.app.render();
      };
      root.querySelector('#report-month').addEventListener('change', update);
      root.querySelector('#report-year').addEventListener('change', update);

      const r = calc.monthReport(state, key, u.today());
      const monthLabel = (k) => u.formatDate(k, 'monthName');

      charts.draw('chart-categories', (t) => ({
        type: 'doughnut',
        data: {
          labels: r.categories.map((c) => u.category(c.categoryId).name),
          datasets: [{
            label: 'المصروفات',
            data: r.categories.map((c) => c.total),
            backgroundColor: r.categories.map((c) => t.category(u.category(c.categoryId).color)),
            borderColor: t.surface,
            borderWidth: r.categories.length > 1 ? 2 : 0,
            hoverOffset: 4,
          }],
        },
        options: {
          ...baseOptions(t),
          scales: {},
          layout: { padding: 0 },
          cutout: '68%',
          interaction: { mode: 'nearest', intersect: true },
        },
      }));

      const days = Array.from({ length: Math.max(r.cumulative.length, r.previousCumulative.length) }, (_, i) => String(i + 1));
      charts.draw('chart-trend', (t) => ({
        type: 'line',
        data: {
          labels: days,
          datasets: [
            { label: u.formatDate(key, 'month'), data: r.cumulative, borderColor: t.expense, backgroundColor: t.expense, pointStyle: 'line' },
            { label: u.formatDate(r.previous.key, 'month'), data: r.previousCumulative, borderColor: t.past, backgroundColor: t.past, borderDash: [5, 4], pointStyle: 'line' },
          ].map((d) => ({ ...d, borderWidth: 2, pointRadius: 0, pointHoverRadius: 5, pointHitRadius: 12, stepped: false, tension: 0 })),
        },
        options: baseOptions(t, { legend: true, title: (items) => (items.length ? `يوم ${items[0].label}` : '') }),
      }));

      const series = calc.yearSeries(state, year);
      charts.draw('chart-flow', (t) => ({
        type: 'bar',
        data: {
          labels: series.map((m) => monthLabel(m.key)),
          datasets: [
            { label: 'الدخل', data: series.map((m) => m.income), backgroundColor: t.income, pointStyle: 'circle', ...barStyle },
            { label: 'المصروفات', data: series.map((m) => m.expenses), backgroundColor: t.expense, pointStyle: 'circle', ...barStyle },
          ],
        },
        options: baseOptions(t, { legend: true }),
      }));

      const last = calc.lastMonths(state, key, 6);
      charts.draw('chart-months', (t) => ({
        type: 'bar',
        data: {
          labels: last.map((m) => monthLabel(m.key)),
          datasets: [{
            label: 'المصروفات',
            data: last.map((m) => m.expenses),
            backgroundColor: last.map((m) => (m.key === key ? t.expense : t.past)),
            ...barStyle,
            maxBarThickness: 36,
          }],
        },
        options: baseOptions(t, { title: (items) => u.formatDate(last[items[0].dataIndex].key, 'month') }),
      }));
    },
  };

  /* ================================================================== */
  /* سجل العمليات                                                        */
  /* ================================================================== */

  const PAGE_SIZE = 50;
  const KINDS = {
    salary: 'راتب', income: 'دخل إضافي', expense: 'مصروف', commitment: 'سداد التزام', saving: 'إيداع ادخار', withdraw: 'سحب ادخار',
  };
  const log = { query: '', kind: '', category: '', method: '', from: '', to: '', limit: PAGE_SIZE };

  function categoryOf(entry) {
    const u = ui();
    const [group, id] = entry.categoryKey.split(':');
    if (group === 'expense') { const c = u.category(id); return { name: c.name, icon: c.icon, color: c.color }; }
    if (group === 'income') return { ...model.INCOME_TYPES[id], color: null };
    return { name: 'الادخار', icon: 'piggy-bank', color: null };
  }

  const entryChip = (c) => (c.color ? ui().chip(c.icon, c.color) : `<span class="chip neutral">${ui().icon(c.icon)}</span>`);
  const entryAmount = (e) => `<b class="${e.sign > 0 ? 'positive' : ''}">${ui().money(e.amount, e.sign > 0 ? '+' : '−')}</b>`;

  /** صف مختصر يُستخدم في لوحة التحكم. */
  R.ledgerRow = (e) => {
    const u = ui();
    const c = categoryOf(e);
    return `<li class="row">${entryChip(c)}<div class="row-main"><strong>${u.esc(e.name)}</strong><small>${KINDS[e.kind]} · ${u.formatDate(e.date, 'short')}</small></div><span class="row-amount">${entryAmount(e)}</span></li>`;
  };

  function filteredLog(state) {
    return calc.ledger(state).filter((e) =>
      (!log.kind || e.kind === log.kind)
      && (!log.category || e.categoryKey === log.category)
      && (!log.method || e.method === log.method)
      && calc.inRange(e.date, log.from, log.to)
      && calc.matches(log.query, e.name, e.notes, KINDS[e.kind], categoryOf(e).name, e.amount));
  }

  function logHTML(state) {
    const u = ui();
    const list = filteredLog(state);
    if (!list.length) {
      return log.from && log.to && log.from > log.to
        ? u.empty('calendar', 'تاريخ البداية بعد تاريخ النهاية', 'عدّل أحد التاريخين لعرض النتائج.')
        : calc.ledger(state).length
          ? u.empty('search', 'لا توجد عمليات مطابقة', 'غيّر كلمة البحث أو أزل بعض عوامل التصفية.', u.button('إزالة التصفية', 'log-reset', { small: true }))
          : u.empty('history', 'السجل فارغ', 'تظهر هنا كل عمليات الدخل والمصروفات والسداد والادخار.');
    }
    const incoming = calc.sum(list.filter((e) => e.sign > 0));
    const outgoing = calc.sum(list.filter((e) => e.sign < 0));
    const shown = list.slice(0, log.limit);
    return `<p class="result-line">${u.opsText(list.length)}، الوارد <b class="positive">${u.money(incoming)}</b>، الصادر <b>${u.money(outgoing)}</b></p>
      <div class="table-wrap"><table class="table ledger">
        <thead><tr><th>التاريخ</th><th>النوع</th><th>العملية</th><th>التصنيف</th><th>طريقة الدفع</th><th>المبلغ</th></tr></thead>
        <tbody>${shown.map((e) => {
          const c = categoryOf(e);
          return `<tr><td data-label="التاريخ">${u.dateHTML(e.date)}</td><td data-label="النوع"><span class="badge">${KINDS[e.kind]}</span></td>
            <td data-label="العملية"><strong>${u.esc(e.name)}</strong></td><td data-label="التصنيف">${u.esc(c.name)}</td>
            <td data-label="طريقة الدفع">${e.method ? model.PAYMENT_METHODS[e.method] : '—'}</td><td data-label="المبلغ">${entryAmount(e)}</td></tr>`;
        }).join('')}</tbody></table></div>
      ${list.length > shown.length ? `<div class="more">${u.button(`عرض المزيد (${list.length - shown.length})`, 'log-more')}</div>` : ''}`;
  }

  R.pages.transactions = {
    title: 'سجل العمليات',
    render(state) {
      const u = ui();
      const categories = [
        ...state.categories.map((c) => [`expense:${c.id}`, c.name]),
        ...u.entries(model.INCOME_TYPES, (t) => t.name).map(([id, name]) => [`income:${id}`, name]),
        ['saving', 'الادخار'],
      ];
      return `
        <section class="panel">
          <div class="toolbar"><label class="search">${u.icon('search')}<input id="log-query" type="search" placeholder="ابحث في كل العمليات" aria-label="بحث في السجل" value="${u.esc(log.query)}"></label></div>
          <div class="filters">
            <label>نوع العملية<select id="log-kind">${u.optionsHTML([['', 'كل الأنواع'], ...u.entries(KINDS)], log.kind)}</select></label>
            <label>التصنيف<select id="log-category">${u.optionsHTML([['', 'كل التصنيفات'], ...categories], log.category)}</select></label>
            <label>طريقة الدفع<select id="log-method">${u.optionsHTML([['', 'كل الطرق'], ...u.methodOptions()], log.method)}</select></label>
            <label>من تاريخ<input id="log-from" type="date" value="${log.from}"></label>
            <label>إلى تاريخ<input id="log-to" type="date" value="${log.to}"></label>
          </div>
          <div id="log-list" aria-live="polite">${logHTML(state)}</div>
        </section>`;
    },
    mount(root) {
      ['query', 'kind', 'category', 'method', 'from', 'to'].forEach((name) => {
        root.querySelector(`#log-${name}`).addEventListener('input', (event) => {
          log[name] = event.target.value;
          log.limit = PAGE_SIZE;
          refreshLog();
        });
      });
    },
  };

  const refreshLog = () => { document.getElementById('log-list').innerHTML = logHTML(store.state); };

  R.actions['log-more'] = () => { log.limit += PAGE_SIZE; refreshLog(); };
  R.actions['log-reset'] = () => {
    Object.assign(log, { query: '', kind: '', category: '', method: '', from: '', to: '', limit: PAGE_SIZE });
    R.app.render();
  };
})(globalThis.Raseedi = globalThis.Raseedi || {});

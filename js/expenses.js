/**
 * رَصيدي — expenses.js
 * صفحة المصروفات (إضافة، تعديل، حذف، بحث، تصفية) وصفحة الالتزامات المالية.
 * سداد الالتزام ينشئ مصروفًا مرتبطًا به، لذلك تجتمع الوحدتان هنا.
 */
(function (R) {
  'use strict';

  const { calc, store, model } = R;
  R.pages = R.pages || {};
  R.actions = R.actions || {};
  const ui = () => R.ui; // يُعرّف في app.js الذي يُحمّل لاحقًا

  const PAGE_SIZE = 50;

  /* ================================================================== */
  /* المصروفات: العمليات على البيانات                                    */
  /* ================================================================== */

  function saveExpense(id, values) {
    store.update((d) => {
      const record = {
        name: values.name,
        amount: values.amount,
        categoryId: values.categoryId,
        date: values.date,
        method: values.method,
        notes: values.notes,
      };
      const existing = d.expenses.find((e) => e.id === id);
      if (existing) {
        Object.assign(existing, record);
        const linked = existing.commitmentId && d.commitments.find((c) => c.id === existing.commitmentId);
        if (linked) { linked.amount = record.amount; linked.paidDate = record.date; }
      } else {
        d.expenses.push({ id: R.uid(), createdAt: Date.now(), commitmentId: null, ...record });
      }
    });
  }

  function removeExpense(id) {
    store.update((d) => {
      const expense = d.expenses.find((e) => e.id === id);
      if (expense && expense.commitmentId) unpay(d, expense.commitmentId);
      d.expenses = d.expenses.filter((e) => e.id !== id);
    });
  }

  /* ================================================================== */
  /* المصروفات: الواجهة                                                  */
  /* ================================================================== */

  const filters = { period: 'month', from: '', to: '', query: '', category: '', method: '', sort: 'newest', limit: PAGE_SIZE };

  const SORTS = {
    newest: ['الأحدث أولًا', (a, b) => calc.byDate(b, a)],
    oldest: ['الأقدم أولًا', (a, b) => calc.byDate(a, b)],
    highest: ['الأعلى مبلغًا', (a, b) => b.amount - a.amount],
    lowest: ['الأقل مبلغًا', (a, b) => a.amount - b.amount],
  };

  const PERIODS = [['day', 'اليوم'], ['week', 'هذا الأسبوع'], ['month', 'هذا الشهر'], ['all', 'الكل']];

  function filteredExpenses(state) {
    const range = filters.period === 'custom' ? filters : calc.periodRange(filters.period, ui().today());
    return state.expenses
      .filter((e) => calc.inRange(e.date, range.from, range.to)
        && (!filters.category || e.categoryId === filters.category)
        && (!filters.method || e.method === filters.method)
        && calc.matches(filters.query, e.name, e.notes, ui().category(e.categoryId).name, e.amount))
      .sort(SORTS[filters.sort][1]);
  }

  R.expenseRow = (e, { showDate = false } = {}) => {
    const u = ui();
    const c = u.category(e.categoryId);
    const meta = [u.esc(c.name), model.PAYMENT_METHODS[e.method]];
    if (showDate) meta.unshift(u.formatDate(e.date));
    if (e.commitmentId) meta.push('سداد التزام');
    return `<li class="row">
      ${u.chip(c.icon, c.color)}
      <div class="row-main"><strong>${u.esc(e.name)}</strong><small>${meta.join(' · ')}</small>${e.notes ? `<small class="note">${u.esc(e.notes)}</small>` : ''}</div>
      <b class="row-amount">${u.money(e.amount)}</b>
      <div class="row-actions">${u.iconButton(`تعديل ${e.name}`, 'expense-edit', 'pencil', e.id)}${u.iconButton(`حذف ${e.name}`, 'expense-delete', 'trash-2', e.id, 'danger')}</div>
    </li>`;
  };

  function expenseListHTML(state) {
    const u = ui();
    if (filters.period === 'custom' && filters.from && filters.to && filters.from > filters.to) {
      return u.empty('calendar', 'تاريخ البداية بعد تاريخ النهاية', 'عدّل أحد التاريخين لعرض النتائج.');
    }
    const list = filteredExpenses(state);
    if (!list.length) {
      return state.expenses.length
        ? u.empty('search', 'لا توجد مصروفات مطابقة', 'جرّب فترة أخرى أو أزل بعض عوامل التصفية.', u.button('إزالة التصفية', 'expense-reset', { small: true }))
        : u.empty('receipt', 'لم تسجل أي مصروف بعد', 'سجّل مصروفاتك أولًا بأول ليبقى الحد اليومي دقيقًا.', u.button('إضافة مصروف', 'expense-add', { iconName: 'plus', tone: 'primary' }));
    }
    const shown = list.slice(0, filters.limit);
    const byDay = filters.sort === 'newest' || filters.sort === 'oldest';
    let body;
    if (byDay) {
      const days = new Map();
      list.forEach((e) => days.set(e.date, [...(days.get(e.date) || []), e]));
      const visible = new Set(shown);
      body = [...days].filter(([, items]) => visible.has(items[0])).map(([date, items]) => `
        <section class="day"><header><h3>${date === u.today() ? 'اليوم' : u.formatDate(date, 'weekday')} ${u.dateHTML(date)}</h3><b>${u.money(calc.sum(items))}</b></header>
        <ul class="list">${items.filter((e) => visible.has(e)).map((e) => R.expenseRow(e)).join('')}</ul></section>`).join('');
    } else {
      body = `<ul class="list">${shown.map((e) => R.expenseRow(e, { showDate: true })).join('')}</ul>`;
    }
    return `<p class="result-line">${u.opsText(list.length)} بمجموع <b>${u.money(calc.sum(list))}</b></p>${body}
      ${list.length > shown.length ? `<div class="more">${u.button(`عرض المزيد (${list.length - shown.length})`, 'expense-more')}</div>` : ''}`;
  }

  R.pages.expenses = {
    title: 'المصروفات',
    render(state) {
      const u = ui();
      const totalFor = (period) => {
        const { from, to } = calc.periodRange(period, u.today());
        const list = state.expenses.filter((e) => calc.inRange(e.date, from, to));
        return { total: calc.sum(list), count: list.length };
      };
      const tile = (period, label, iconName) => {
        const t = totalFor(period);
        return u.stat({ label, iconName, value: u.money(t.total), sub: t.count ? u.opsText(t.count) : 'لا توجد مصروفات' });
      };
      return `
        <div class="page-intro with-action"><p>سجّل ما تصرفه وتابعه يوميًا وأسبوعيًا وشهريًا.</p>
          <div class="btn-row">${u.button('تصدير CSV', 'export-csv', { iconName: 'file-spreadsheet' })}${u.button('إضافة مصروف', 'expense-add', { iconName: 'plus', tone: 'primary' })}</div></div>
        <div class="stats three">${tile('day', 'مصروفات اليوم', 'calendar')}${tile('week', 'مصروفات الأسبوع', 'chart-pie')}${tile('month', 'مصروفات الشهر', 'receipt')}</div>
        <section class="panel">
          <div class="toolbar">
            <div id="expense-periods">${u.segmented('expense-period', PERIODS, filters.period)}</div>
            <label class="search">${u.icon('search')}<input id="ex-query" type="search" placeholder="ابحث بالاسم أو الملاحظة أو المبلغ" aria-label="بحث في المصروفات" value="${u.esc(filters.query)}"></label>
          </div>
          <div class="filters">
            <label>التصنيف<select id="ex-category">${u.optionsHTML([['', 'كل التصنيفات'], ...u.categoryOptions()], filters.category)}</select></label>
            <label>طريقة الدفع<select id="ex-method">${u.optionsHTML([['', 'كل الطرق'], ...u.methodOptions()], filters.method)}</select></label>
            <label>من تاريخ<input id="ex-from" type="date" value="${filters.from}"></label>
            <label>إلى تاريخ<input id="ex-to" type="date" value="${filters.to}"></label>
            <label>الترتيب<select id="ex-sort">${u.optionsHTML(u.entries(SORTS, (s) => s[0]), filters.sort)}</select></label>
          </div>
          <div id="expense-list" aria-live="polite">${expenseListHTML(state)}</div>
        </section>`;
    },
    mount(root) {
      const bind = (id, key) => root.querySelector(id).addEventListener('input', (event) => {
        filters[key] = event.target.value;
        filters.limit = PAGE_SIZE;
        if (key === 'from' || key === 'to') {
          filters.period = filters.from || filters.to ? 'custom' : 'all';
          root.querySelector('#expense-periods').innerHTML = ui().segmented('expense-period', PERIODS, filters.period);
        }
        refreshExpenses();
      });
      bind('#ex-query', 'query');
      bind('#ex-category', 'category');
      bind('#ex-method', 'method');
      bind('#ex-from', 'from');
      bind('#ex-to', 'to');
      bind('#ex-sort', 'sort');
    },
  };

  const refreshExpenses = () => {
    document.getElementById('expense-list').innerHTML = expenseListHTML(store.state);
  };

  function expenseForm(expense) {
    const u = ui();
    const now = u.today();
    const e = expense || {};
    const lastMethod = store.state.expenses.length ? [...store.state.expenses].sort(calc.byDate).pop().method : 'mada';
    u.formModal({
      title: expense ? 'تعديل المصروف' : 'إضافة مصروف',
      submitLabel: expense ? 'حفظ التعديل' : 'إضافة المصروف',
      intro: e.commitmentId ? 'هذا المصروف ناتج عن سداد التزام، وتعديل مبلغه يعدّل مبلغ الالتزام أيضًا.' : '',
      fields: [
        { name: 'name', label: 'اسم المصروف', required: true, value: e.name, placeholder: 'مثال: غداء' },
        { name: 'amount', label: 'المبلغ', type: 'money', required: true, value: e.amount },
        { name: 'categoryId', label: 'التصنيف', type: 'select', required: true, value: e.categoryId || store.state.categories[0].id, options: u.categoryOptions() },
        { name: 'date', label: 'تاريخ المصروف', type: 'date', required: true, value: e.date || now, max: e.date > now ? e.date : now, maxMessage: 'لا يمكن تسجيل مصروف بتاريخ مستقبلي. أضفه في صفحة الالتزامات.' },
        { name: 'method', label: 'طريقة الدفع', type: 'select', required: true, value: e.method || lastMethod, options: u.methodOptions() },
        { name: 'notes', label: 'ملاحظات', type: 'textarea', value: e.notes, wide: true },
      ],
      onSubmit(values) {
        saveExpense(e.id, values);
        const cycle = calc.currentCycle(store.state, now);
        u.toast(!cycle.fallback && values.date < cycle.start
          ? 'حُفظ المصروف ضمن دورة راتب سابقة، لذلك لن يظهر في مصروفات الدورة الحالية'
          : expense ? 'عُدّل المصروف' : 'أُضيف المصروف');
      },
    });
  }

  Object.assign(R.actions, {
    'expense-add': () => expenseForm(null),
    'expense-edit': (id) => expenseForm(store.state.expenses.find((e) => e.id === id)),
    'expense-delete': async (id) => {
      const u = ui();
      const e = store.state.expenses.find((x) => x.id === id);
      const ok = await u.confirmDialog({
        title: 'حذف المصروف؟',
        message: `سيُحذف «${u.esc(e.name)}» بمبلغ ${u.money(e.amount)}${e.commitmentId ? '، وسيعود الالتزام المرتبط به إلى غير مسدد' : ''}.`,
      });
      if (!ok) return;
      removeExpense(id);
      u.toast('حُذف المصروف');
    },
    'expense-period': (period) => {
      Object.assign(filters, { period, from: '', to: '', limit: PAGE_SIZE });
      R.app.render();
    },
    'expense-more': () => { filters.limit += PAGE_SIZE; refreshExpenses(); },
    'expense-reset': () => {
      Object.assign(filters, { period: 'all', from: '', to: '', query: '', category: '', method: '', limit: PAGE_SIZE });
      R.app.render();
    },
  });

  /* ================================================================== */
  /* الالتزامات: العمليات على البيانات                                   */
  /* ================================================================== */

  const PERIOD_MONTHS = { monthly: 1, yearly: 12 };

  /** تسجيل السداد: مصروف مرتبط، وإنشاء الاستحقاق التالي للالتزام المتكرر. */
  function payCommitment(id, { date, method, categoryId }) {
    store.update((d) => {
      const c = d.commitments.find((x) => x.id === id);
      if (!c || c.paid) return;
      const expense = {
        id: R.uid(), createdAt: Date.now(), name: c.name, amount: c.amount, categoryId, date, method, notes: '', commitmentId: c.id,
      };
      d.expenses.push(expense);
      Object.assign(c, { paid: true, paidDate: date, expenseId: expense.id });
      if (c.repeat !== 'none') {
        const next = {
          ...c, id: R.uid(), createdAt: Date.now(), paid: false, paidDate: null, expenseId: null, nextId: null,
          dueDate: calc.addMonths(c.dueDate, PERIOD_MONTHS[c.repeat], c.anchorDay),
        };
        d.commitments.push(next);
        c.nextId = next.id;
      }
    });
  }

  /** إلغاء السداد داخل مسودة الحالة: يحذف المصروف والاستحقاق التالي إن لم يُسدد. */
  function unpay(d, id) {
    const c = d.commitments.find((x) => x.id === id);
    if (!c || !c.paid) return;
    d.expenses = d.expenses.filter((e) => e.commitmentId !== c.id);
    d.commitments = d.commitments.filter((x) => x.id !== c.nextId || x.paid);
    // إذا كان الاستحقاق التالي مسددًا فلا نكرره عند السداد مرة أخرى.
    if (d.commitments.some((x) => x.id === c.nextId)) c.repeat = 'none';
    Object.assign(c, { paid: false, paidDate: null, expenseId: null, nextId: null });
  }

  /* ================================================================== */
  /* الالتزامات: الواجهة                                                 */
  /* ================================================================== */

  const commitmentFilters = { status: 'unpaid', type: '' };
  const STATUS = {
    paid: ['ok', 'مسدد'], overdue: ['over', 'متأخر'], today: ['warn', 'يستحق اليوم'], upcoming: ['', 'قادم'],
  };

  R.commitmentRow = (c, { compact = false } = {}) => {
    const u = ui();
    const type = model.COMMITMENT_TYPES[c.type];
    const status = calc.commitmentStatus(c, u.today());
    const [tone, label] = STATUS[status];
    const days = calc.diffDays(u.today(), c.dueDate);
    const when = status === 'upcoming' ? `بعد ${u.daysText(days)}` : status === 'overdue' ? `متأخر ${u.daysText(-days)}` : label;
    const meta = [compact ? u.formatDate(c.dueDate, 'short') : `${type.name} · يستحق ${u.formatDate(c.dueDate)}`];
    if (!compact && c.repeat !== 'none') meta.push(model.REPEATS[c.repeat]);
    if (!compact && c.paid && c.paidDate) meta.push(`سُدد في ${u.formatDate(c.paidDate)}`);
    const h = compact ? '' : u.hijri(c.dueDate);
    return `<li class="row">
      <span class="chip neutral">${u.icon(type.icon)}</span>
      <div class="row-main"><strong>${u.esc(c.name)}</strong><small>${meta.join(' · ')}</small>${h ? `<small>${h}</small>` : ''}${!compact && c.notes ? `<small class="note">${u.esc(c.notes)}</small>` : ''}</div>
      <span class="badge ${tone}">${when}</span>
      <b class="row-amount">${u.money(c.amount)}</b>
      <div class="row-actions">
        ${c.paid ? (compact ? '' : u.button('إلغاء السداد', 'commitment-unpay', { id: c.id, small: true })) : u.button('سداد', 'commitment-pay', { id: c.id, iconName: 'check', small: true, tone: 'soft' })}
        ${compact ? '' : u.iconButton(`تعديل ${c.name}`, 'commitment-edit', 'pencil', c.id) + u.iconButton(`حذف ${c.name}`, 'commitment-delete', 'trash-2', c.id, 'danger')}
      </div>
    </li>`;
  };

  R.pages.commitments = {
    title: 'الالتزامات',
    render(state) {
      const u = ui();
      const now = u.today();
      const s = calc.summary(state, now);
      const unpaid = state.commitments.filter((c) => !c.paid);
      const overdue = unpaid.filter((c) => c.dueDate < now);
      const paidCycle = state.expenses.filter((e) => e.commitmentId && e.date >= s.cycle.start);
      const { status, type } = commitmentFilters;
      const list = state.commitments
        .filter((c) => (status === 'all' || c.paid === (status === 'paid')) && (!type || c.type === type))
        .sort((a, b) => a.paid - b.paid || (a.paid ? (a.dueDate < b.dueDate ? 1 : -1) : (a.dueDate < b.dueDate ? -1 : 1)));
      return `
        <div class="page-intro with-action"><p>الإيجار والأقساط والفواتير والديون. غير المسدد منها يُحجز من رصيدك قبل حساب الحد اليومي.</p>
          ${u.button('إضافة التزام', 'commitment-add', { iconName: 'plus', tone: 'primary' })}</div>
        <div class="stats three">
          ${u.stat({ label: 'محجوز من رصيدك الآن', iconName: 'calendar-clock', value: u.money(s.commitments), sub: state.budget.commitmentScope === 'all' ? 'كل الالتزامات غير المسددة' : `المستحق قبل ${u.formatDate(s.cycle.nextDate)}` })}
          ${u.stat({ label: 'متأخرة السداد', iconName: 'triangle-alert', value: u.money(calc.sum(overdue)), tone: overdue.length ? 'negative' : '', sub: overdue.length ? u.plural(overdue.length, ['التزام واحد', 'التزامان', 'التزامات', 'التزامًا']) : 'لا يوجد تأخير' })}
          ${u.stat({ label: 'سُدد في هذه الدورة', iconName: 'circle-check', value: u.money(calc.sum(paidCycle)), sub: `غير المسدد إجمالًا: ${u.money(calc.sum(unpaid))}` })}
        </div>
        <section class="panel">
          <div class="toolbar">
            ${u.segmented('commitment-status', [['unpaid', 'غير المسددة'], ['paid', 'المسددة'], ['all', 'الكل']], status)}
            <select id="commitment-type" aria-label="نوع الالتزام">${u.optionsHTML([['', 'كل الأنواع'], ...u.entries(model.COMMITMENT_TYPES, (t) => t.name)], type)}</select>
          </div>
          ${list.length ? `<ul class="list">${list.map((c) => R.commitmentRow(c)).join('')}</ul>`
            : state.commitments.length ? u.empty('circle-check', 'لا توجد التزامات هنا', 'غيّر الحالة أو النوع لعرض بقية الالتزامات.')
              : u.empty('calendar-clock', 'لم تضف أي التزام بعد', 'أضف الإيجار أو القسط القادم ليُحجز مبلغه قبل أن تصرفه.', u.button('إضافة التزام', 'commitment-add', { iconName: 'plus', tone: 'primary' }))}
        </section>`;
    },
    mount(root) {
      root.querySelector('#commitment-type').addEventListener('change', (event) => {
        commitmentFilters.type = event.target.value;
        R.app.render();
      });
    },
  };

  function commitmentForm(commitment) {
    const u = ui();
    const c = commitment || {};
    u.formModal({
      title: commitment ? 'تعديل الالتزام' : 'إضافة التزام',
      submitLabel: commitment ? 'حفظ التعديل' : 'إضافة الالتزام',
      intro: c.paid ? 'الالتزام مسدد، وتعديل اسمه أو مبلغه يعدّل المصروف المرتبط به.' : '',
      fields: [
        { name: 'name', label: 'اسم الالتزام', required: true, value: c.name, placeholder: 'مثال: إيجار الشقة' },
        { name: 'type', label: 'النوع', type: 'select', required: true, value: c.type || 'rent', options: u.entries(model.COMMITMENT_TYPES, (t) => t.name) },
        { name: 'amount', label: 'المبلغ', type: 'money', required: true, value: c.amount },
        { name: 'dueDate', label: 'تاريخ الاستحقاق', type: 'date', required: true, value: c.dueDate || u.today() },
        { name: 'repeat', label: 'التكرار', type: 'select', required: true, value: c.repeat || 'none', options: u.entries(model.REPEATS), hint: 'عند سداد التزام متكرر يُضاف استحقاقه التالي تلقائيًا.' },
        { name: 'notes', label: 'ملاحظات', type: 'textarea', value: c.notes, wide: true },
      ],
      onSubmit(values) {
        store.update((d) => {
          const existing = d.commitments.find((x) => x.id === c.id);
          if (existing) {
            if (existing.dueDate !== values.dueDate) existing.anchorDay = calc.partsOf(values.dueDate)[2];
            Object.assign(existing, values);
            const linked = d.expenses.find((e) => e.commitmentId === existing.id);
            if (linked) Object.assign(linked, { name: values.name, amount: values.amount });
          } else {
            d.commitments.push({
              id: R.uid(), createdAt: Date.now(), ...values, anchorDay: calc.partsOf(values.dueDate)[2],
              paid: false, paidDate: null, expenseId: null, nextId: null,
            });
          }
        });
        u.toast(commitment ? 'عُدّل الالتزام' : 'أُضيف الالتزام');
      },
    });
  }

  Object.assign(R.actions, {
    'commitment-add': () => commitmentForm(null),
    'commitment-edit': (id) => commitmentForm(store.state.commitments.find((c) => c.id === id)),
    'commitment-status': (status) => { commitmentFilters.status = status; R.app.render(); },
    'commitment-pay': (id) => {
      const u = ui();
      const c = store.state.commitments.find((x) => x.id === id);
      u.formModal({
        title: 'تسجيل السداد',
        submitLabel: 'تأكيد السداد',
        intro: `سداد «${u.esc(c.name)}» بمبلغ ${u.money(c.amount)}. سيُسجل ضمن المصروفات دون أن يؤثر على صرف اليوم.`,
        fields: [
          { name: 'date', label: 'تاريخ السداد', type: 'date', required: true, value: u.today(), max: u.today(), maxMessage: 'لا يمكن تسجيل سداد بتاريخ مستقبلي.' },
          { name: 'method', label: 'طريقة الدفع', type: 'select', required: true, value: 'transfer', options: u.methodOptions() },
          { name: 'categoryId', label: 'تصنيف المصروف', type: 'select', required: true, value: u.category(model.COMMITMENT_TYPES[c.type].category).id, options: u.categoryOptions() },
        ],
        onSubmit(values) {
          payCommitment(id, values);
          u.toast(c.repeat === 'none' ? 'سُجل السداد' : 'سُجل السداد وأُضيف الاستحقاق التالي');
        },
      });
    },
    'commitment-unpay': async (id) => {
      const u = ui();
      const c = store.state.commitments.find((x) => x.id === id);
      const ok = await u.confirmDialog({
        title: 'إلغاء السداد؟',
        message: `سيعود «${u.esc(c.name)}» إلى غير مسدد، ويُحذف المصروف المرتبط به${c.nextId ? ' والاستحقاق التالي إن لم يُسدد' : ''}.`,
        confirmLabel: 'إلغاء السداد',
      });
      if (!ok) return;
      store.update((d) => unpay(d, id));
      u.toast('أُلغي السداد');
    },
    'commitment-delete': async (id) => {
      const u = ui();
      const c = store.state.commitments.find((x) => x.id === id);
      const ok = await u.confirmDialog({
        title: 'حذف الالتزام؟',
        message: `سيُحذف «${u.esc(c.name)}»${c.paid ? '. يبقى مصروف السداد في سجلك لأنه دُفع فعلًا' : c.repeat !== 'none' ? ' ولن تُنشأ استحقاقات تالية له' : ''}.`,
      });
      if (!ok) return;
      store.update((d) => {
        d.commitments = d.commitments.filter((x) => x.id !== id);
      });
      u.toast('حُذف الالتزام');
    },
  });
})(globalThis.Raseedi = globalThis.Raseedi || {});

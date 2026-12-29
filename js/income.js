/**
 * رَصيدي — income.js
 * صفحة الراتب والدخل، وصفحة الادخار والأهداف المالية.
 */
(function (R) {
  'use strict';

  const { calc, store, model } = R;
  R.pages = R.pages || {};
  R.actions = R.actions || {};
  const ui = () => R.ui;

  /* ================================================================== */
  /* الراتب                                                              */
  /* ================================================================== */

  let logMonth = '';

  const salaryRecords = (state) => state.incomes.filter((i) => i.type === 'salary').sort(calc.byDate);
  const currentSalary = (state) => {
    const cycle = calc.currentCycle(state, ui().today());
    return state.incomes.find((i) => i.id === cycle.id) || null;
  };

  /** حقول الراتب. record = null لراتب جديد. */
  function salaryFields(state, record) {
    const u = ui();
    const now = u.today();
    const others = salaryRecords(state).filter((r) => !record || r.id !== record.id);
    const latest = others[others.length - 1];
    let date = now;
    if (record) date = record.date;
    else if (latest && latest.nextDate <= now) date = latest.nextDate;
    const hasPrevious = others.some((r) => r.date < date);
    const fields = [
      { name: 'amount', label: 'الراتب الشهري', type: 'money', required: true, value: record ? record.amount : latest ? latest.amount : '' },
      { name: 'date', label: 'تاريخ استلام الراتب', type: 'date', required: true, value: date, max: now, maxMessage: 'لا يمكن أن يكون تاريخ الاستلام في المستقبل.' },
      { name: 'nextDate', label: 'تاريخ الراتب القادم', type: 'date', required: true, value: record ? record.nextDate : calc.addMonths(date, 1) },
    ];
    if (hasPrevious) {
      fields.push({ name: 'carryOver', label: 'ترحيل المتبقي من الدورة السابقة إلى هذه الدورة', type: 'checkbox', value: record ? record.carryOver : true });
    }
    return fields;
  }

  function salaryErrors(state, id, values) {
    if (values.nextDate <= values.date) return { nextDate: 'يجب أن يكون بعد تاريخ الاستلام.' };
    if (salaryRecords(state).some((r) => r.id !== id && r.date === values.date)) {
      return { date: 'يوجد راتب مسجل بهذا التاريخ. عدّله من سجل الدخل.' };
    }
    return null;
  }

  function saveSalary(id, values) {
    store.update((d) => {
      const record = { amount: values.amount, date: values.date, nextDate: values.nextDate };
      const existing = d.incomes.find((i) => i.id === id);
      if (existing) {
        Object.assign(existing, record);
        if ('carryOver' in values) existing.carryOver = values.carryOver;
      } else {
        d.incomes.push({
          id: R.uid(), createdAt: Date.now(), type: 'salary', name: model.INCOME_TYPES.salary.name, method: 'transfer', notes: '',
          carryOver: values.carryOver === true, ...record,
        });
      }
    });
  }

  /** عند تغيير تاريخ الاستلام يُقترح موعد الراتب القادم بعد شهر، ما لم يعدّله المستخدم. */
  function linkSalaryDates(form) {
    let touched = false;
    const { date, nextDate } = form.elements;
    nextDate.addEventListener('input', () => { touched = true; });
    date.addEventListener('input', () => {
      if (touched || !calc.isISODate(date.value)) return;
      nextDate.value = calc.addMonths(date.value, 1);
      form.querySelector('[data-field=nextDate] [data-hijri]').textContent = ui().hijri(nextDate.value);
    });
  }

  function salaryModal(record) {
    const u = ui();
    const cycle = calc.currentCycle(store.state, u.today());
    u.formModal({
      title: record ? 'تعديل الراتب' : 'تسجيل استلام الراتب',
      submitLabel: record ? 'حفظ التعديل' : 'تسجيل الراتب',
      intro: !record && !cycle.fallback ? `تبدأ دورة جديدة من تاريخ الاستلام. المتبقي حاليًا ${u.money(cycle.remaining)}.` : '',
      fields: salaryFields(store.state, record),
      onMount: linkSalaryDates,
      onSubmit(values) {
        const errors = salaryErrors(store.state, record && record.id, values);
        if (errors) return errors;
        saveSalary(record && record.id, values);
        u.toast(record ? 'عُدّل الراتب' : 'سُجل الراتب وبدأت دورة جديدة');
        return null;
      },
    });
  }

  /* ================================================================== */
  /* صفحة الراتب والدخل                                                  */
  /* ================================================================== */

  function incomeRow(i) {
    const u = ui();
    const type = model.INCOME_TYPES[i.type];
    const meta = [u.formatDate(i.date)];
    if (i.type === 'salary') meta.push(`الراتب التالي ${u.formatDate(i.nextDate)}`);
    else meta.push(type.name, model.PAYMENT_METHODS[i.method]);
    return `<li class="row">
      <span class="chip neutral">${u.icon(type.icon)}</span>
      <div class="row-main"><strong>${u.esc(i.name)}</strong><small>${meta.join(' · ')}</small>${i.notes ? `<small class="note">${u.esc(i.notes)}</small>` : ''}</div>
      <b class="row-amount positive">${u.money(i.amount, '+')}</b>
      <div class="row-actions">${u.iconButton(`تعديل ${i.name}`, 'income-edit', 'pencil', i.id)}${u.iconButton(`حذف ${i.name}`, 'income-delete', 'trash-2', i.id, 'danger')}</div>
    </li>`;
  }

  R.pages.income = {
    title: 'الراتب والدخل',
    render(state) {
      const u = ui();
      const now = u.today();
      const s = calc.summary(state, now);
      const record = currentSalary(state);
      const months = [...new Set(state.incomes.map((i) => calc.monthKey(i.date)))].sort().reverse();
      if (logMonth && !months.includes(logMonth)) logMonth = '';
      const extras = state.incomes.filter((i) => i.type !== 'salary' && i.date >= s.cycle.start);
      return `
        <div class="page-intro with-action"><p>راتبك الحالي وموعد الراتب القادم وكل مبلغ إضافي تستلمه.</p>
          ${u.button('إضافة دخل', 'income-add', { iconName: 'plus', tone: 'primary' })}</div>
        <div class="two-col even">
          <section class="panel">
            <header class="panel-head"><h2>${record ? 'الراتب الحالي' : 'أدخل راتبك'}</h2>${record ? u.button('استلمت راتبًا جديدًا', 'salary-new', { iconName: 'banknote', small: true, tone: s.salaryDue ? 'primary' : '' }) : ''}</header>
            <form id="salary-form">${u.fieldsHTML(salaryFields(state, record))}<button class="btn primary" type="submit">${record ? 'حفظ التعديل' : 'حفظ الراتب'}</button></form>
          </section>
          <section class="panel">
            <h2>دخل الدورة الحالية</h2>
            <dl class="rows big">
              <div><dt>الراتب</dt><dd>${u.money(s.salary)}</dd></div>
              <div><dt>الدخل الإضافي${extras.length ? `<small>${u.opsText(extras.length)}</small>` : ''}</dt><dd>${u.money(s.extra)}</dd></div>
              ${s.carryIn ? `<div><dt>مُرحّل من الدورة السابقة</dt><dd>${u.money(s.carryIn)}</dd></div>` : ''}
              <div class="total"><dt>المجموع</dt><dd>${u.money(calc.round2(s.salary + s.extra + s.carryIn))}</dd></div>
            </dl>
            <p class="countdown">${u.icon('hourglass')}<span>${s.cycle.fallback ? 'حدد موعد الراتب القادم لحساب الأيام المتبقية' : s.salaryDue ? 'حان موعد الراتب' : `بقي ${u.daysText(s.daysLeft)} على الراتب القادم`}</span></p>
          </section>
        </div>
        <section class="panel">
          <header class="panel-head"><h2>سجل الدخل الشهري</h2>${months.length ? `<select id="income-month" aria-label="شهر السجل">${u.optionsHTML([['', 'كل الأشهر'], ...months.map((m) => [m, u.formatDate(m, 'month')])], logMonth)}</select>` : ''}</header>
          ${months.length ? months.filter((m) => !logMonth || m === logMonth).map((m) => {
            const list = state.incomes.filter((i) => calc.monthKey(i.date) === m).sort((a, b) => calc.byDate(b, a));
            return `<section class="day"><header><h3>${u.formatDate(m, 'month')}</h3><b>${u.money(calc.sum(list))}</b></header><ul class="list">${list.map(incomeRow).join('')}</ul></section>`;
          }).join('') : u.empty('coins', 'لا يوجد دخل مسجل', 'أدخل راتبك أعلاه أو أضف مكافأة أو أي مبلغ استلمته.')}
        </section>`;
    },
    mount(root, state) {
      const u = ui();
      const record = currentSalary(state);
      const form = root.querySelector('#salary-form');
      const fields = salaryFields(state, record);
      linkSalaryDates(form);
      u.bindForm(form, fields, (values) => {
        const errors = salaryErrors(store.state, record && record.id, values);
        if (errors) return errors;
        // تاريخ استلام بعد موعد الراتب القادم يعني راتبًا جديدًا لا تعديلًا للسابق.
        if (record && values.date >= record.nextDate) {
          u.confirmDialog({
            title: 'هل هذا راتب جديد؟',
            message: `تاريخ الاستلام يوافق موعد الراتب القادم أو يليه. سيُسجل كراتب جديد ويبقى راتب ${u.formatDate(record.date)} في السجل.`,
            confirmLabel: 'تسجيل كراتب جديد',
            tone: 'primary',
          }).then((ok) => {
            if (!ok) return;
            saveSalary(null, { ...values, carryOver: true });
            u.toast('سُجل الراتب وبدأت دورة جديدة');
          });
          return null;
        }
        saveSalary(record && record.id, values);
        u.toast('حُفظ الراتب');
        return null;
      });
      const select = root.querySelector('#income-month');
      if (select) select.addEventListener('change', (event) => { logMonth = event.target.value; R.app.render(); });
    },
  };

  function incomeForm(income) {
    const u = ui();
    const i = income || {};
    u.formModal({
      title: income ? 'تعديل الدخل' : 'إضافة دخل',
      submitLabel: income ? 'حفظ التعديل' : 'إضافة الدخل',
      fields: [
        { name: 'name', label: 'مصدر الدخل', required: true, value: i.name, placeholder: 'مثال: مكافأة سنوية' },
        { name: 'type', label: 'النوع', type: 'select', required: true, value: i.type || 'bonus', options: u.entries(model.INCOME_TYPES, (t) => t.name).filter(([key]) => key !== 'salary') },
        { name: 'amount', label: 'المبلغ', type: 'money', required: true, value: i.amount },
        { name: 'date', label: 'تاريخ الاستلام', type: 'date', required: true, value: i.date || u.today(), max: u.today(), maxMessage: 'سجّل المبلغ بعد استلامه.' },
        { name: 'method', label: 'طريقة الاستلام', type: 'select', required: true, value: i.method || 'transfer', options: u.methodOptions() },
        { name: 'notes', label: 'ملاحظات', type: 'textarea', value: i.notes, wide: true },
      ],
      onSubmit(values) {
        store.update((d) => {
          const existing = d.incomes.find((x) => x.id === i.id);
          if (existing) Object.assign(existing, values);
          else d.incomes.push({ id: R.uid(), createdAt: Date.now(), ...values });
        });
        u.toast(income ? 'عُدّل الدخل' : 'أُضيف الدخل');
      },
    });
  }

  Object.assign(R.actions, {
    'salary-new': () => salaryModal(null),
    'income-add': () => incomeForm(null),
    'income-edit': (id) => {
      const record = store.state.incomes.find((i) => i.id === id);
      if (record.type === 'salary') salaryModal(record);
      else incomeForm(record);
    },
    'income-delete': async (id) => {
      const u = ui();
      const i = store.state.incomes.find((x) => x.id === id);
      const ok = await u.confirmDialog({
        title: i.type === 'salary' ? 'حذف الراتب؟' : 'حذف الدخل؟',
        message: `سيُحذف «${u.esc(i.name)}» بمبلغ ${u.money(i.amount)}${i.type === 'salary' ? '، وتنضم عمليات هذه الدورة إلى الدورة السابقة إن وجدت' : ''}.`,
      });
      if (!ok) return;
      store.update((d) => { d.incomes = d.incomes.filter((x) => x.id !== id); });
      u.toast('حُذف السجل');
    },
  });

  /* ================================================================== */
  /* صفحة الادخار والأهداف                                               */
  /* ================================================================== */

  function goalCard(state, goal) {
    const u = ui();
    const p = calc.goalProgress(state, goal, u.today());
    const moves = state.savings.filter((t) => t.goalId === goal.id).sort((a, b) => calc.byDate(b, a));
    const pace = p.paceSource === 'plan' ? `بمعدل ${u.money(p.pace)} شهريًا` : p.paceSource === 'average' ? `بناءً على متوسط إيداعك ${u.money(p.pace)} شهريًا` : 'حدد مبلغًا شهريًا لتقدير التاريخ';
    return `<article class="goal ${p.done ? 'done' : ''}">
      <header><h3>${u.esc(goal.name)}</h3><div class="row-actions">${u.iconButton(`تعديل ${goal.name}`, 'goal-edit', 'pencil', goal.id)}${u.iconButton(`حذف ${goal.name}`, 'goal-delete', 'trash-2', goal.id, 'danger')}</div></header>
      <div class="goal-progress"><strong>${u.percentText(p.percent)}</strong>${p.done ? `<span class="badge ok">${u.icon('circle-check')}تحقق الهدف</span>` : p.late ? `<span class="badge warn">${goal.deadline < u.today() ? 'فات الموعد' : 'يُتوقع تأخره'}</span>` : ''}</div>
      ${u.bar(p.percent, '', `إنجاز ${goal.name}`)}
      <dl class="rows">
        <div><dt>المدخر</dt><dd>${u.money(p.saved)}</dd></div>
        <div><dt>المستهدف</dt><dd>${u.money(goal.target)}</dd></div>
        <div><dt>المتبقي</dt><dd>${u.money(p.remaining)}</dd></div>
        ${p.done ? '' : `<div><dt>التاريخ المتوقع<small>${pace}</small></dt><dd>${p.expectedDate ? u.dateHTML(p.expectedDate) : '—'}</dd></div>`}
        ${goal.deadline && !p.done ? `<div><dt>الموعد المطلوب${p.requiredMonthly ? `<small>يحتاج ${u.money(p.requiredMonthly)} شهريًا</small>` : ''}</dt><dd>${u.dateHTML(goal.deadline)}</dd></div>` : ''}
      </dl>
      <footer>${u.button('إيداع', 'goal-deposit', { id: goal.id, iconName: 'plus', tone: 'soft', small: true })}${p.saved > 0 ? u.button('سحب', 'goal-withdraw', { id: goal.id, small: true }) : ''}</footer>
      ${moves.length ? `<details><summary>الحركات (${moves.length})</summary><ul class="moves">${moves.map((t) => `
        <li><span>${t.kind === 'withdraw' ? 'سحب' : 'إيداع'} · ${u.formatDate(t.date)}</span><b class="${t.kind === 'withdraw' ? '' : 'positive'}">${u.money(t.amount, t.kind === 'withdraw' ? '−' : '+')}</b>${u.iconButton('حذف الحركة', 'saving-delete', 'x', t.id)}</li>`).join('')}</ul></details>` : ''}
    </article>`;
  }

  R.pages.savings = {
    title: 'الادخار والأهداف',
    render(state) {
      const u = ui();
      const s = calc.summary(state, u.today());
      const targetPercent = s.savingsTarget > 0 ? (Math.max(0, s.savedCycle) / s.savingsTarget) * 100 : 0;
      return `
        <div class="page-intro with-action"><p>ما تودعه هنا يُخصم من رصيدك المتبقي ويُضاف إلى هدفك.</p>
          ${u.button('هدف جديد', 'goal-add', { iconName: 'plus', tone: 'primary' })}</div>
        <div class="stats three">
          ${u.stat({ label: 'إجمالي المدخرات', iconName: 'piggy-bank', tone: 'strong', value: u.money(s.savedTotal), sub: state.goals.length ? u.plural(state.goals.length, ['هدف واحد', 'هدفان', 'أهداف', 'هدفًا']) : 'لا توجد أهداف' })}
          ${u.stat({ label: 'مدخر في هذه الدورة', iconName: 'trending-up', value: u.money(s.savedCycle), sub: s.savingsTarget ? u.bar(targetPercent, '', 'التقدم نحو الادخار المستهدف') : 'صافي الإيداع والسحب' })}
          ${u.stat({ label: 'المستهدف في كل دورة', iconName: 'target', value: u.money(s.savingsTarget), sub: '<a href="#daily">تعديل المبلغ المستهدف</a>' })}
        </div>
        ${state.goals.length ? `<div class="goals">${state.goals.map((g) => goalCard(state, g)).join('')}</div>`
          : `<section class="panel">${u.empty('target', 'ما الذي تدّخر من أجله؟', 'أنشئ هدفًا مثل صندوق الطوارئ أو السفر وتابع اقترابك منه.', u.button('هدف جديد', 'goal-add', { iconName: 'plus', tone: 'primary' }))}</section>`}`;
    },
  };

  function goalForm(goal) {
    const u = ui();
    const g = goal || {};
    u.formModal({
      title: goal ? 'تعديل الهدف' : 'هدف جديد',
      submitLabel: goal ? 'حفظ التعديل' : 'إنشاء الهدف',
      fields: [
        { name: 'name', label: 'اسم الهدف', required: true, value: g.name, placeholder: 'مثال: صندوق الطوارئ' },
        { name: 'target', label: 'المبلغ المستهدف', type: 'money', required: true, value: g.target },
        { name: 'initial', label: 'مبلغ مدخر مسبقًا', type: 'money', allowZero: true, value: g.initial || '', hint: 'ادخرته قبل استخدام التطبيق، ولا يُخصم من رصيدك.' },
        { name: 'monthly', label: 'المبلغ الشهري المخطط', type: 'money', allowZero: true, value: g.monthly || '', hint: 'يُستخدم لتقدير تاريخ تحقيق الهدف.' },
        { name: 'deadline', label: 'الموعد المطلوب', type: 'date', value: g.deadline || '' },
      ],
      onSubmit(values) {
        if (goal) {
          const moved = calc.goalSaved(store.state, goal) - goal.initial;
          if (values.initial + moved < 0) return { initial: 'المبلغ أقل مما سُحب من الهدف.' };
        } else if (values.deadline && values.deadline <= u.today()) {
          return { deadline: 'اختر موعدًا في المستقبل.' };
        }
        store.update((d) => {
          const existing = d.goals.find((x) => x.id === g.id);
          if (existing) Object.assign(existing, values);
          else d.goals.push({ id: R.uid(), createdAt: Date.now(), ...values });
        });
        u.toast(goal ? 'عُدّل الهدف' : 'أُنشئ الهدف');
        return null;
      },
    });
  }

  function savingForm(goalId, kind) {
    const u = ui();
    const goal = store.state.goals.find((g) => g.id === goalId);
    const deposit = kind === 'deposit';
    const saved = calc.goalSaved(store.state, goal);
    const { remaining } = calc.summary(store.state, u.today());
    u.formModal({
      title: `${deposit ? 'إيداع في' : 'سحب من'} «${u.esc(goal.name)}»`,
      submitLabel: deposit ? 'إيداع' : 'سحب',
      intro: deposit ? `رصيدك المتبقي ${u.money(remaining)}.` : `المدخر في الهدف ${u.money(saved)}. المبلغ المسحوب يعود إلى رصيدك.`,
      fields: [
        { name: 'amount', label: 'المبلغ', type: 'money', required: true },
        { name: 'date', label: 'التاريخ', type: 'date', required: true, value: u.today(), max: u.today(), maxMessage: 'لا يمكن اختيار تاريخ مستقبلي.' },
      ],
      onSubmit(values) {
        if (!deposit && values.amount > saved) return { amount: 'المبلغ أكبر من المدخر في الهدف.' };
        if (deposit && values.amount > remaining) return { amount: 'المبلغ أكبر من رصيدك المتبقي. إن ادخرته من قبل فأضفه إلى «مبلغ مدخر مسبقًا» في الهدف.' };
        store.update((d) => { d.savings.push({ id: R.uid(), createdAt: Date.now(), goalId, kind, ...values }); });
        const done = deposit && calc.goalSaved(store.state, goal) >= goal.target && saved < goal.target;
        u.toast(done ? `مبروك! حققت هدف «${goal.name}»` : deposit ? 'سُجل الإيداع' : 'سُجل السحب');
        return null;
      },
    });
  }

  Object.assign(R.actions, {
    'goal-add': () => goalForm(null),
    'goal-edit': (id) => goalForm(store.state.goals.find((g) => g.id === id)),
    'goal-deposit': (id) => savingForm(id, 'deposit'),
    'goal-withdraw': (id) => savingForm(id, 'withdraw'),
    'goal-delete': async (id) => {
      const u = ui();
      const goal = store.state.goals.find((g) => g.id === id);
      const net = calc.goalSaved(store.state, goal) - goal.initial;
      const ok = await u.confirmDialog({
        title: 'حذف الهدف؟',
        message: `سيُحذف «${u.esc(goal.name)}» وحركاته${net > 0 ? `، وتعود إيداعاته ${u.money(calc.round2(net))} إلى رصيدك` : ''}. إن صرفت المبلغ فاسحبه وسجّله كمصروف قبل الحذف.`,
      });
      if (!ok) return;
      store.update((d) => {
        d.goals = d.goals.filter((g) => g.id !== id);
        d.savings = d.savings.filter((t) => t.goalId !== id);
      });
      u.toast('حُذف الهدف');
    },
    'saving-delete': async (id) => {
      const u = ui();
      const tx = store.state.savings.find((t) => t.id === id);
      const goal = store.state.goals.find((g) => g.id === tx.goalId);
      if (calc.goalSaved(store.state, goal) - calc.signedSaving(tx) < 0) {
        u.toast('لا يمكن حذف هذا الإيداع لأن جزءًا منه سُحب. احذف السحب أولًا.', 'warn');
        return;
      }
      const ok = await u.confirmDialog({ title: 'حذف الحركة؟', message: `سيُحذف ${tx.kind === 'withdraw' ? 'سحب' : 'إيداع'} بمبلغ ${u.money(tx.amount)}.` });
      if (!ok) return;
      store.update((d) => { d.savings = d.savings.filter((t) => t.id !== id); });
      u.toast('حُذفت الحركة');
    },
  });
})(globalThis.Raseedi = globalThis.Raseedi || {});

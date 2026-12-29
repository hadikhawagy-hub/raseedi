/**
 * رَصيدي — app.js
 * أدوات الواجهة المشتركة (R.ui)، التنقل بين الصفحات، لوحة التحكم،
 * صفحة الحد اليومي، والتنبيهات. يُحمّل أخيرًا ويشغّل التطبيق.
 */
(function (R) {
  'use strict';

  const { calc, store, model } = R;
  R.pages = R.pages || {};
  R.actions = R.actions || {};

  /* ================================================================== */
  /* أدوات الواجهة                                                       */
  /* ================================================================== */

  const esc = (value) =>
    String(value == null ? '' : value).replace(/[&<>"']/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));

  const icon = (name, cls = '') => `<svg class="icon ${cls}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;

  const number = (value) => value.toLocaleString('en-US', {
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  });

  /** مبلغ بصيغة HTML. dir=ltr يبقي إشارة السالب في مكانها الصحيح داخل النص العربي. */
  const money = (value, sign = '') =>
    `<span class="money"><bdi dir="ltr">${sign}${number(value)}</bdi> <abbr title="ريال سعودي (SAR)">ر.س</abbr></span>`;

  /** مبلغ كنص عادي للرسائل والرسوم. */
  const moneyText = (value) => `\u2066${number(value)}\u2069 ر.س`;

  const percentText = (value) => (value === null ? '—' : `\u2066${(Math.round(value * 10) / 10).toLocaleString('en-US')}%\u2069`);

  const dateFormat = (options, calendar = 'gregory') =>
    new Intl.DateTimeFormat(`ar-SA-u-ca-${calendar}-nu-latn`, { timeZone: 'UTC', ...options });
  const FORMATS = {
    long: dateFormat({ day: 'numeric', month: 'long', year: 'numeric' }),
    short: dateFormat({ day: 'numeric', month: 'short' }),
    weekday: dateFormat({ weekday: 'long' }),
    month: dateFormat({ month: 'long', year: 'numeric' }),
    monthName: dateFormat({ month: 'long' }),
    hijri: dateFormat({ day: 'numeric', month: 'long', year: 'numeric' }, 'islamic-umalqura'),
  };
  const formatDate = (iso, style = 'long') => {
    const [y, m, d] = calc.partsOf(iso.length === 7 ? `${iso}-01` : iso);
    return FORMATS[style].format(new Date(Date.UTC(y, m - 1, d)));
  };
  const hijri = (iso) => (store.state.settings.hijri ? formatDate(iso, 'hijri') : '');

  /** تاريخ ميلادي وتحته الهجري عند تفعيله. */
  const dateHTML = (iso) => {
    const h = hijri(iso);
    return `<span class="date"><time datetime="${iso}">${formatDate(iso)}</time>${h ? `<small>${h}</small>` : ''}</span>`;
  };

  /** صياغة العدد مع المعدود. */
  const plural = (n, [one, two, few, many]) => {
    if (n === 1) return one;
    if (n === 2) return two;
    const rest = n % 100;
    return `${number(n)} ${rest >= 3 && rest <= 10 ? few : rest >= 11 ? many : one.split(' ')[0]}`;
  };
  const daysText = (n) => plural(n, ['يوم واحد', 'يومان', 'أيام', 'يومًا']);
  const opsText = (n) => plural(n, ['عملية واحدة', 'عمليتان', 'عمليات', 'عملية']);

  const category = (id) =>
    store.state.categories.find((c) => c.id === id)
    || store.state.categories.find((c) => c.id === model.FALLBACK_CATEGORY);

  const chip = (iconName, color) =>
    `<span class="chip" style="--chip: var(--c${color})">${icon(iconName)}</span>`;

  const bar = (value, tone = '', label = '') => {
    const width = Math.max(0, Math.min(100, value || 0));
    return `<div class="bar ${tone}" role="progressbar" aria-label="${esc(label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(width)}"><i style="width:${width}%"></i></div>`;
  };

  const empty = (iconName, title, hint, action = '') =>
    `<div class="empty">${icon(iconName)}<strong>${title}</strong><p>${hint}</p>${action}</div>`;

  const button = (label, action, { iconName = '', tone = '', id = '', small = false } = {}) =>
    `<button type="button" class="btn ${tone} ${small ? 'btn-sm' : ''}" data-action="${action}" ${id ? `data-id="${esc(id)}"` : ''}>${iconName ? icon(iconName) : ''}<span>${label}</span></button>`;

  const iconButton = (label, action, iconName, id = '', tone = '') =>
    `<button type="button" class="icon-btn ${tone}" data-action="${action}" data-id="${esc(id)}" aria-label="${esc(label)}" title="${esc(label)}">${icon(iconName)}</button>`;

  const stat = ({ label, value, sub = '', iconName, tone = '' }) =>
    `<article class="stat ${tone}"><header>${icon(iconName)}<h3>${label}</h3></header><p class="stat-value">${value}</p>${sub ? `<p class="stat-sub">${sub}</p>` : ''}</article>`;

  const segmented = (name, options, current) =>
    `<div class="segmented" role="group">${options.map(([value, label]) =>
      `<button type="button" data-action="${name}" data-id="${value}" aria-pressed="${value === current}">${label}</button>`).join('')}</div>`;

  const optionsHTML = (options, current) =>
    options.map(([value, label]) => `<option value="${esc(value)}" ${value === current ? 'selected' : ''}>${esc(label)}</option>`).join('');

  const entries = (dictionary, pick = (v) => v) => Object.entries(dictionary).map(([k, v]) => [k, pick(v)]);

  /* ---------------------------- الإشعارات ---------------------------- */

  function toast(message, tone = 'ok') {
    const box = document.getElementById('toasts');
    const item = document.createElement('div');
    item.className = `toast ${tone}`;
    item.setAttribute('role', tone === 'ok' ? 'status' : 'alert');
    item.innerHTML = `${icon(tone === 'ok' ? 'circle-check' : 'triangle-alert')}<span>${esc(message)}</span>`;
    box.appendChild(item);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => {
      item.classList.add('leaving');
      setTimeout(() => item.remove(), 250);
    }, tone === 'ok' ? 3200 : 6500);
  }

  /* ----------------------------- النماذج ----------------------------- */

  let fieldSeed = 0;

  function fieldHTML(field) {
    const id = `f${(fieldSeed += 1)}`;
    const value = field.value == null ? '' : field.value;
    const attrs = `id="${id}" name="${field.name}" aria-describedby="${id}-e" ${field.required ? 'aria-required="true"' : ''}`;
    let control;
    if (field.type === 'checkbox') {
      return `<div class="field wide" data-field="${field.name}"><label class="check"><input type="checkbox" ${attrs} ${value ? 'checked' : ''}><span>${field.label}</span></label>${field.hint ? `<p class="hint">${field.hint}</p>` : ''}<p class="error" id="${id}-e"></p></div>`;
    }
    if (field.type === 'select') {
      control = `<select ${attrs}>${optionsHTML(field.options, value)}</select>`;
    } else if (field.type === 'textarea') {
      control = `<textarea ${attrs} rows="2" maxlength="${field.maxLength || 300}">${esc(value)}</textarea>`;
    } else if (field.type === 'money') {
      control = `<span class="with-unit"><input type="text" inputmode="decimal" autocomplete="off" dir="ltr" ${attrs} value="${value === '' ? '' : value}" placeholder="${field.placeholder || '0.00'}"><b>ر.س</b></span>`;
    } else if (field.type === 'date') {
      control = `<input type="date" ${attrs} value="${value}" ${field.min ? `min="${field.min}"` : ''} ${field.max ? `max="${field.max}"` : ''}><small class="hijri-hint" data-hijri>${value ? hijri(value) : ''}</small>`;
    } else {
      control = `<input type="text" autocomplete="off" ${attrs} maxlength="${field.maxLength || 80}" value="${esc(value)}" placeholder="${esc(field.placeholder || '')}">`;
    }
    return `<div class="field ${field.wide ? 'wide' : ''}" data-field="${field.name}">
      <label for="${id}">${field.label}${field.required ? '' : ' <em>اختياري</em>'}</label>
      ${control}
      ${field.hint ? `<p class="hint">${field.hint}</p>` : ''}
      <p class="error" id="${id}-e"></p>
    </div>`;
  }

  const fieldsHTML = (fields) => `<div class="fields">${fields.map(fieldHTML).join('')}</div>`;

  /** يقرأ النموذج ويتحقق من كل حقل حسب تعريفه. */
  function readForm(form, fields) {
    const values = {};
    const errors = {};
    fields.forEach((field) => {
      const input = form.elements[field.name];
      if (field.type === 'checkbox') { values[field.name] = input.checked; return; }
      const raw = input.value.trim();
      if (!raw) {
        // حقل تاريخ مكتوب جزئيًا تكون قيمته فارغة لكن badInput صحيحة.
        if (field.required || (input.validity && input.validity.badInput)) {
          errors[field.name] = field.type === 'date' ? 'أدخل تاريخًا صحيحًا.' : 'هذا الحقل مطلوب.';
        }
        values[field.name] = field.type === 'money' ? 0 : field.type === 'date' ? null : '';
        return;
      }
      if (field.type === 'money') {
        const amount = calc.parseAmount(raw);
        if (/^[-−–]/.test(raw)) errors[field.name] = 'لا يمكن إدخال مبلغ سالب.';
        else if (Number.isNaN(amount)) errors[field.name] = 'أدخل مبلغًا صحيحًا بالأرقام فقط.';
        else if (amount === 0 && !field.allowZero) errors[field.name] = 'يجب أن يكون المبلغ أكبر من صفر.';
        values[field.name] = amount;
      } else if (field.type === 'date') {
        if (!calc.isISODate(raw)) errors[field.name] = 'أدخل تاريخًا صحيحًا.';
        else if (field.max && raw > field.max) errors[field.name] = field.maxMessage || `يجب ألا يتجاوز ${formatDate(field.max)}.`;
        else if (field.min && raw < field.min) errors[field.name] = field.minMessage || `يجب ألا يسبق ${formatDate(field.min)}.`;
        values[field.name] = raw;
      } else {
        values[field.name] = raw;
      }
    });
    return { values, errors };
  }

  function showErrors(form, errors) {
    form.querySelectorAll('[data-field]').forEach((box) => {
      const message = errors[box.dataset.field] || '';
      box.classList.toggle('invalid', Boolean(message));
      box.querySelector('.error').textContent = message;
      const input = form.elements[box.dataset.field];
      if (input) input.setAttribute('aria-invalid', String(Boolean(message)));
    });
    const first = Object.keys(errors)[0];
    if (first && form.elements[first]) form.elements[first].focus();
  }

  /**
   * ربط نموذج بتعريف حقوله.
   * onSubmit يعيد كائن أخطاء لإيقاف الحفظ، أو لا شيء عند النجاح.
   */
  function bindForm(form, fields, onSubmit) {
    form.noValidate = true;
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const { values, errors } = readForm(form, fields);
      if (Object.keys(errors).length) { showErrors(form, errors); return; }
      showErrors(form, onSubmit(values) || {});
    });
    form.addEventListener('input', (event) => {
      const box = event.target.closest('[data-field]');
      if (!box) return;
      box.classList.remove('invalid');
      box.querySelector('.error').textContent = '';
      const hint = box.querySelector('[data-hijri]');
      if (hint) hint.textContent = calc.isISODate(event.target.value) ? hijri(event.target.value) : '';
    });
  }

  function openDialog(html, cls = '') {
    const dialog = document.createElement('dialog');
    dialog.className = `dialog ${cls}`;
    dialog.innerHTML = html;
    document.body.appendChild(dialog);
    dialog.addEventListener('close', () => dialog.remove());
    dialog.addEventListener('click', (event) => {
      if (event.target.closest('[data-close]')) dialog.close();
    });
    dialog.showModal();
    return dialog;
  }

  function formModal({ title, intro = '', fields, submitLabel = 'حفظ', onSubmit, onMount }) {
    const dialog = openDialog(`
      <form class="dialog-form">
        <header><h2>${title}</h2><button type="button" class="icon-btn" data-close aria-label="إغلاق">${icon('x')}</button></header>
        <div class="dialog-body">${intro ? `<p class="intro">${intro}</p>` : ''}${fieldsHTML(fields)}</div>
        <footer><button type="submit" class="btn primary">${submitLabel}</button><button type="button" class="btn" data-close>إلغاء</button></footer>
      </form>`);
    const form = dialog.querySelector('form');
    bindForm(form, fields, (values) => {
      const errors = onSubmit(values);
      if (errors) return errors;
      dialog.close();
      return null;
    });
    const first = form.elements[fields[0].name];
    if (first) first.focus();
    if (onMount) onMount(form);
    return dialog;
  }

  /** رسالة تأكيد. typed: كلمة يجب كتابتها قبل تفعيل الزر (للعمليات النهائية). */
  function confirmDialog({ title, message, confirmLabel = 'حذف', tone = 'danger', typed = '' }) {
    return new Promise((resolve) => {
      const dialog = openDialog(`
        <form class="dialog-form">
          <header><h2>${title}</h2></header>
          <div class="dialog-body"><p>${message}</p>
            ${typed ? `<div class="field"><label for="typed">للتأكيد اكتب كلمة «${typed}»</label><input id="typed" type="text" autocomplete="off"></div>` : ''}
          </div>
          <footer><button type="submit" class="btn ${tone}" ${typed ? 'disabled' : ''}>${confirmLabel}</button><button type="button" class="btn" data-close>إلغاء</button></footer>
        </form>`, 'small');
      let accepted = false;
      const submit = dialog.querySelector('[type=submit]');
      if (typed) {
        dialog.querySelector('#typed').addEventListener('input', (event) => {
          submit.disabled = calc.normalizeText(event.target.value) !== calc.normalizeText(typed);
        });
      } else {
        dialog.querySelector('footer [data-close]').focus();
      }
      dialog.querySelector('form').addEventListener('submit', (event) => {
        event.preventDefault();
        if (submit.disabled) return;
        accepted = true;
        dialog.close();
      });
      dialog.addEventListener('close', () => resolve(accepted));
    });
  }

  const today = () => calc.todayISO();
  const methodOptions = () => entries(model.PAYMENT_METHODS);
  const categoryOptions = () => store.state.categories.map((c) => [c.id, c.name]);

  R.ui = {
    esc, icon, number, money, moneyText, percentText, formatDate, hijri, dateHTML, plural, daysText, opsText,
    category, chip, bar, empty, button, iconButton, stat, segmented, optionsHTML, entries, toast,
    fieldsHTML, bindForm, formModal, confirmDialog, today, methodOptions, categoryOptions,
  };

  /* ================================================================== */
  /* مكونات مشتركة بين لوحة التحكم وصفحة الحد اليومي                       */
  /* ================================================================== */

  const LEVELS = {
    ok: { tone: '', text: 'ضمن الحد' },
    warn: { tone: 'warn', text: 'اقتربت من الحد' },
    over: { tone: 'over', text: 'تجاوزت الحد' },
    none: { tone: '', text: 'لا يوجد مبلغ متاح' },
  };

  function limitHero(s, { link = false } = {}) {
    const level = LEVELS[s.level];
    const over = s.limitLeft < 0;
    return `<section class="hero ${level.tone}">
      <div class="hero-top">
        <h2>الحد اليومي المتاح للصرف</h2>
        <span class="badge ${level.tone}">${s.level === 'over' || s.level === 'warn' ? icon('triangle-alert') : ''}${level.text}</span>
      </div>
      <p class="hero-value">${money(s.limit)}</p>
      <p class="hero-note">${s.isManual
        ? `حد يدوي${s.level === 'none' ? '' : `، والمحسوب تلقائيًا ${money(s.autoLimit)}`}`
        : `محسوب لـ ${daysText(s.divisor)} حتى ${s.cycle.fallback ? 'نهاية الشهر' : 'الراتب القادم'}`}</p>
      <div class="meter" style="--mark:${store.state.budget.warnPercent}%">
        ${bar(s.limitPercent, level.tone, 'المصروف من الحد اليومي')}
        <span class="meter-mark" title="حد التنبيه ${store.state.budget.warnPercent}%"></span>
      </div>
      <dl class="hero-split">
        <div><dt>صرفت اليوم</dt><dd>${money(s.spentToday)}</dd></div>
        <div><dt>${over ? 'تجاوزت بمقدار' : 'متبقٍ لليوم'}</dt><dd>${money(Math.abs(s.limitLeft))}</dd></div>
        <div><dt>حد الغد المتوقع</dt><dd>${s.tomorrow === null ? '—' : money(s.tomorrow)}</dd></div>
      </dl>
      ${link ? `<a class="hero-link" href="#daily">تفاصيل الحساب ${icon('chevron-left')}</a>` : ''}
    </section>`;
  }

  function alertsHTML(s) {
    const warn = store.state.budget.warnPercent;
    const out = [];
    const add = (tone, iconName, body, action = '') =>
      out.push(`<div class="alert ${tone}" role="status">${icon(iconName)}<p>${body}</p>${action}</div>`);
    if (s.salaryDue) {
      add('info', 'banknote', '<strong>حان موعد الراتب.</strong> سجّل استلامه لتبدأ دورة جديدة ويُحسب الحد اليومي من جديد.',
        button('استلمت الراتب', 'salary-new', { tone: 'primary', small: true }));
    }
    if (s.level === 'over') {
      add('over', 'triangle-alert', `<strong>تجاوزت الحد اليومي</strong> بمقدار ${money(-s.limitLeft)}. سيُعاد توزيع الفرق على الأيام القادمة.`);
    } else if (s.level === 'warn') {
      add('warn', 'triangle-alert', s.limitLeft === 0
        ? '<strong>وصلت إلى الحد اليومي بالكامل.</strong> لم يتبقَّ شيء لبقية اليوم.'
        : `<strong>صرفت ${percentText(s.limitPercent)} من حدك اليومي</strong> (التنبيه عند ${warn}%). بقي ${money(s.limitLeft)}.`);
    }
    if (s.deficit > 0) {
      add('over', 'circle-alert', `الالتزامات والادخار المستهدف أكبر من رصيدك المتبقي بمقدار ${money(s.deficit)}. راجع هدف الادخار أو الالتزامات القادمة.`);
    }
    const overdue = store.state.commitments.filter((c) => calc.commitmentStatus(c, today()) === 'overdue');
    if (overdue.length) {
      add('warn', 'calendar-clock', `لديك ${plural(overdue.length, ['التزام متأخر واحد', 'التزامان متأخران', 'التزامات متأخرة', 'التزامًا متأخرًا'])} بمجموع ${money(calc.sum(overdue))}.`,
        '<a class="btn btn-sm" href="#commitments">عرض</a>');
    }
    return out.length ? `<div class="alerts">${out.join('')}</div>` : '';
  }

  /** مؤشر دائري لنسبة استهلاك الراتب. */
  function consumptionRing(s) {
    const value = s.consumption;
    const tone = value === null ? '' : value >= 100 ? 'over' : value >= 80 ? 'warn' : '';
    const length = 2 * Math.PI * 52;
    const filled = (Math.min(100, value || 0) / 100) * length;
    return `<section class="panel consumption">
      <h2>استهلاك الراتب</h2>
      <div class="consumption-body">
        <div class="ring ${tone}" role="img" aria-label="نسبة صرف الراتب ${percentText(value)}">
          <svg viewBox="0 0 120 120"><circle class="track" cx="60" cy="60" r="52"/>${filled > 0 ? `<circle class="fill" cx="60" cy="60" r="52" stroke-dasharray="${filled} ${length}"/>` : ''}</svg>
          <div><strong>${percentText(value)}</strong><span>نسبة الصرف</span></div>
        </div>
        <dl class="rows">
          <div><dt>الراتب</dt><dd>${money(s.salary)}</dd></div>
          <div><dt>المصروفات</dt><dd>${money(s.expenses)}</dd></div>
          <div class="total"><dt>المتبقي</dt><dd>${money(s.remaining)}</dd></div>
        </dl>
      </div>
    </section>`;
  }

  /* ================================================================== */
  /* لوحة التحكم                                                         */
  /* ================================================================== */

  const panel = (title, link, linkLabel, body) =>
    `<section class="panel"><header class="panel-head"><h2>${title}</h2><a href="#${link}">${linkLabel}</a></header>${body}</section>`;

  R.pages.dashboard = {
    title: 'لوحة التحكم',
    render(state) {
      const now = today();
      const s = calc.summary(state, now);
      const name = state.settings.userName;

      const recent = calc.ledger(state).slice(0, 6);
      const upcoming = state.commitments.filter((c) => !c.paid)
        .sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1)).slice(0, 4);
      const inCycle = state.expenses.filter((e) => e.date >= s.cycle.start);
      const top = calc.categoryTotals(inCycle).slice(0, 5);

      const onboarding = s.cycle.fallback ? `
        <section class="welcome">
          <div><h2>ابدأ بإضافة راتبك</h2>
          <p>أدخل الراتب وموعد الراتب القادم، وسيحسب رَصيدي كم يمكنك أن تصرف كل يوم.</p></div>
          ${button('إضافة الراتب', 'salary-new', { iconName: 'banknote', tone: 'light' })}
        </section>` : '';

      return `
        <div class="page-intro">
          <h2>${name ? `أهلًا ${esc(name)}` : 'نظرة على أموالك'}</h2>
          <p>${s.cycle.fallback ? 'الشهر الحالي' : 'دورة الراتب الحالية'}: من ${formatDate(s.cycle.start)} حتى ${formatDate(s.cycle.nextDate)}</p>
        </div>
        ${onboarding}
        ${alertsHTML(s)}
        <div class="lead-grid">${limitHero(s, { link: true })}${consumptionRing(s)}</div>
        <div class="stats">
          ${stat({ label: 'الراتب الشهري', value: money(s.salary), iconName: 'banknote', sub: s.cycle.fallback ? 'لم يُسجل بعد' : `استُلم في ${formatDate(s.cycle.start)}` })}
          ${stat({ label: 'إجمالي الدخل الإضافي', value: money(s.extra), iconName: 'coins', sub: 'منذ بداية الدورة' })}
          ${stat({ label: 'إجمالي المصروفات', value: money(s.expenses), iconName: 'receipt', sub: inCycle.length ? opsText(inCycle.length) : 'لا توجد مصروفات' })}
          ${stat({ label: 'إجمالي المبالغ المدخرة', value: money(s.savedTotal), iconName: 'piggy-bank', sub: `هذه الدورة: ${money(s.savedCycle)}` })}
          ${stat({ label: 'الرصيد المتبقي', value: money(s.remaining), iconName: 'wallet', tone: s.remaining < 0 ? 'negative' : 'strong', sub: s.carryIn ? `يشمل ${money(s.carryIn)} مُرحّلة` : 'بعد المصروفات والادخار' })}
          ${stat({ label: 'الأيام حتى الراتب القادم', value: s.cycle.fallback ? '—' : s.salaryDue ? 'حان الموعد' : daysText(s.daysLeft), iconName: 'hourglass', sub: s.cycle.fallback ? 'حدد موعد الراتب' : `${formatDate(s.cycle.nextDate)}${hijri(s.cycle.nextDate) ? `<br>${hijri(s.cycle.nextDate)}` : ''}` })}
        </div>
        <div class="two-col">
          ${panel('آخر العمليات', 'transactions', 'السجل الكامل', recent.length
            ? `<ul class="list">${recent.map(R.ledgerRow).join('')}</ul>`
            : empty('receipt', 'لا توجد عمليات بعد', 'سجّل أول مصروف ليظهر هنا.', button('إضافة مصروف', 'expense-add', { iconName: 'plus', tone: 'primary', small: true })))}
          <div class="stack">
            ${panel('أعلى التصنيفات صرفًا', 'reports', 'التقارير', top.length
              ? `<ul class="cat-bars">${top.map((t) => {
                const c = category(t.categoryId);
                return `<li style="--chip:var(--c${c.color})"><span>${esc(c.name)}</span><b>${money(t.total)}</b>${bar(t.percent, 'cat', c.name)}</li>`;
              }).join('')}</ul>`
              : '<p class="quiet">ستظهر التصنيفات بعد تسجيل المصروفات.</p>')}
            ${panel('التزامات قادمة', 'commitments', 'الكل', upcoming.length
              ? `<ul class="list">${upcoming.map((c) => R.commitmentRow(c, { compact: true })).join('')}</ul>`
              : '<p class="quiet">لا توجد التزامات غير مسددة.</p>')}
          </div>
        </div>`;
    },
  };

  /* ================================================================== */
  /* صفحة الحد اليومي                                                    */
  /* ================================================================== */

  const budgetFields = (state) => [
    { name: 'savingsTarget', label: 'مبلغ الادخار المستهدف في كل دورة', type: 'money', wide: true, allowZero: true, value: state.budget.savingsTarget || '', hint: 'يُحجز من رصيدك قبل حساب الحد. ما تودعه في أهدافك يُطرح منه.' },
    { name: 'commitmentScope', label: 'الالتزامات التي تُخصم', type: 'select', required: true, value: state.budget.commitmentScope, options: [['cycle', 'المستحقة قبل الراتب القادم'], ['all', 'جميع الالتزامات غير المسددة']] },
    { name: 'warnPercent', label: 'نبّهني عند صرف', type: 'select', required: true, value: String(state.budget.warnPercent), options: [...new Set([50, 60, 70, 80, 90, state.budget.warnPercent])].sort((a, b) => a - b).map((p) => [String(p), `${p}% من الحد اليومي`]) },
  ];

  R.pages.daily = {
    title: 'الحد اليومي',
    render(state) {
      const now = today();
      const s = calc.summary(state, now);
      const spent = state.expenses.filter((e) => e.date === now).sort((a, b) => b.createdAt - a.createdAt);
      const row = (op, label, value, note = '') =>
        `<div><dt><i>${op}</i><span>${label}${note ? `<small>${note}</small>` : ''}</span></dt><dd>${value}</dd></div>`;
      return `
        ${alertsHTML(s)}
        <div class="two-col even">
          <div class="stack">
          ${limitHero(s)}
          <section class="panel">
            <h2>تعديل الحد يدويًا</h2>
            ${s.isManual ? `<p class="manual-now">الحد اليدوي الحالي ${money(s.limit)} <span>${state.budget.manualLimit.scope === 'always' ? 'مستمر حتى إلغائه' : 'لليوم فقط'}</span>${button('العودة للحساب التلقائي', 'limit-auto', { iconName: 'undo-2', small: true })}</p>` : ''}
            <form id="manual-form">${fieldsHTML(manualFields(state, s))}<button class="btn primary" type="submit">تطبيق الحد</button></form>
          </section>
          </div>
          <div class="stack">
          <section class="panel">
            <h2>كيف حُسب الحد؟</h2>
            <dl class="equation">
              ${row('', 'الرصيد في بداية اليوم', money(s.startOfDay), s.spentToday ? `المتبقي الآن ${money(s.remaining)} + مصروف اليوم ${money(s.spentToday)}` : 'الرصيد المتبقي')}
              ${row('−', 'الالتزامات غير المسددة', money(s.commitments), s.reservedList.length ? plural(s.reservedList.length, ['التزام واحد', 'التزامان', 'التزامات', 'التزامًا']) : '')}
              ${row('−', 'الادخار المستهدف', money(s.savingsReserve), s.savedCycle > 0 && s.savingsTarget ? `المستهدف ${money(s.savingsTarget)}، أُودع منه ${money(Math.min(s.savedCycle, s.savingsTarget))}` : '')}
              ${row('÷', 'الأيام المتبقية', daysText(s.divisor), s.cycle.fallback ? 'حتى نهاية الشهر' : s.salaryDue ? 'بانتظار تسجيل الراتب' : `حتى ${formatDate(s.cycle.nextDate)}`)}
              <div class="total"><dt><i>=</i><span>الحد اليومي المحسوب</span></dt><dd>${money(s.autoLimit)}</dd></div>
            </dl>
            <p class="hint">يثبت الحد طوال اليوم ويُعاد حسابه تلقائيًا مع بداية اليوم التالي. سداد الالتزامات لا يُحسب من صرف اليوم لأنه محجوز مسبقًا.</p>
          </section>
          <section class="panel">
            <h2>إعدادات الحساب</h2>
            <form id="budget-form">${fieldsHTML(budgetFields(state))}<button class="btn primary" type="submit">حفظ الإعدادات</button></form>
          </section>
          </div>
        </div>
        <section class="panel">
          <header class="panel-head"><h2>مصروفات اليوم</h2>${button('إضافة مصروف', 'expense-add', { iconName: 'plus', small: true })}</header>
          ${spent.length ? `<ul class="list">${spent.map((e) => R.expenseRow(e)).join('')}</ul>` : '<p class="quiet">لم تسجل أي مصروف اليوم.</p>'}
        </section>`;
    },
    mount(root, state) {
      bindForm(root.querySelector('#budget-form'), budgetFields(state), (v) => {
        store.update((d) => {
          d.budget.savingsTarget = v.savingsTarget;
          d.budget.commitmentScope = v.commitmentScope;
          d.budget.warnPercent = Number(v.warnPercent);
        });
        toast('حُفظت إعدادات الحد اليومي');
      });
      const s = calc.summary(state, today());
      bindForm(root.querySelector('#manual-form'), manualFields(state, s), (v) => {
        const isHigh = v.amount > s.autoLimit;
        store.update((d) => { d.budget.manualLimit = { amount: v.amount, scope: v.scope, date: today() }; });
        toast(isHigh ? `طُبق الحد، لكنه أعلى من المحسوب (${moneyText(s.autoLimit)}) وقد ينفد رصيدك قبل الراتب` : 'طُبق الحد اليومي الجديد', isHigh ? 'warn' : 'ok');
      });
    },
  };

  const manualFields = (state, s) => [
    { name: 'amount', label: 'الحد اليومي الجديد', type: 'money', required: true, value: s.isManual ? s.limit : '', placeholder: String(s.autoLimit) },
    { name: 'scope', label: 'مدة التطبيق', type: 'select', required: true, value: s.isManual ? state.budget.manualLimit.scope : 'today', options: [['today', 'اليوم فقط'], ['always', 'كل يوم حتى ألغيه']] },
  ];

  R.actions['limit-auto'] = () => {
    store.update((d) => { d.budget.manualLimit = null; });
    toast('عاد الحد إلى الحساب التلقائي');
  };

  /* ================================================================== */
  /* الهيكل: التنقل والمظهر والقائمة الجانبية                             */
  /* ================================================================== */

  const view = document.getElementById('view');
  const shell = document.getElementById('shell');
  const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
  const isMobile = () => window.matchMedia('(max-width: 900px)').matches;

  let renderedDay = today();
  let lastLevel = null;
  let currentRoute = null;

  const routeFromHash = () => {
    const name = location.hash.replace(/^#\/?/, '');
    return Object.prototype.hasOwnProperty.call(R.pages, name) ? name : 'dashboard';
  };

  function render() {
    const page = R.pages[currentRoute];
    const focusId = document.activeElement && view.contains(document.activeElement) ? document.activeElement.id : '';
    R.charts.destroyAll();
    view.innerHTML = page.render(store.state);
    if (page.mount) page.mount(view, store.state);
    if (focusId) {
      const again = document.getElementById(focusId);
      if (again) again.focus({ preventScroll: true });
    }
    renderToday();
  }

  function navigate() {
    const next = routeFromHash();
    const changed = next !== currentRoute;
    currentRoute = next;
    const { title } = R.pages[next];
    document.title = `${title} | رَصيدي`;
    document.getElementById('page-title').textContent = title;
    document.querySelectorAll('.nav a').forEach((link) => {
      if (link.getAttribute('href') === `#${next}`) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    closeDrawer();
    render();
    if (changed) {
      window.scrollTo(0, 0);
      view.classList.remove('enter');
      void view.offsetWidth; // إعادة تشغيل حركة الدخول
      view.classList.add('enter');
    }
  }

  function renderToday() {
    const now = today();
    renderedDay = now;
    const h = hijri(now);
    document.getElementById('today').innerHTML =
      `<strong>${formatDate(now, 'weekday')}، ${formatDate(now)}</strong>${h ? `<small>${h}</small>` : ''}`;
  }

  function applyTheme() {
    const { theme } = store.state.settings;
    const dark = theme === 'dark' || (theme === 'auto' && darkQuery.matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.querySelector('meta[name=theme-color]').content = dark ? '#0c1411' : '#0a3527';
    const toggle = document.getElementById('theme-toggle');
    toggle.innerHTML = icon(dark ? 'sun' : 'moon');
    toggle.setAttribute('aria-label', dark ? 'تفعيل الوضع النهاري' : 'تفعيل الوضع الليلي');
    toggle.title = toggle.getAttribute('aria-label');
    R.charts.refreshTheme();
  }

  function applySidebar() {
    shell.classList.toggle('collapsed', store.state.settings.sidebarCollapsed);
    syncMenuButton();
  }

  function syncMenuButton() {
    const open = isMobile() ? shell.classList.contains('drawer-open') : !store.state.settings.sidebarCollapsed;
    document.getElementById('menu-toggle').setAttribute('aria-expanded', String(open));
    // القائمة المخفية خارج الشاشة في الجوال يجب ألا يصلها التركيز.
    document.getElementById('sidebar').inert = isMobile() && !open;
  }

  function closeDrawer() {
    shell.classList.remove('drawer-open');
    syncMenuButton();
  }

  R.actions['menu-toggle'] = () => {
    if (isMobile()) {
      shell.classList.toggle('drawer-open');
      syncMenuButton();
      if (shell.classList.contains('drawer-open')) document.querySelector('.nav a').focus();
    } else {
      store.update((d) => { d.settings.sidebarCollapsed = !d.settings.sidebarCollapsed; }, { silent: true });
    }
  };
  R.actions['drawer-close'] = closeDrawer;
  R.actions['theme-toggle'] = () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    store.update((d) => { d.settings.theme = next; }, { silent: true });
    if (currentRoute === 'settings') render();
  };

  /** تنبيه لحظة تجاوز 80% أو 100% من الحد، مرة واحدة لكل انتقال. */
  function checkLimitAlert() {
    const s = calc.summary(store.state, today());
    const rank = { none: 0, ok: 0, warn: 1, over: 2 };
    if (lastLevel !== null && rank[s.level] > rank[lastLevel]) {
      if (s.level === 'over') toast(`تجاوزت حدك اليومي بمقدار ${moneyText(-s.limitLeft)}`, 'over');
      else toast(`انتبه: صرفت ${percentText(s.limitPercent)} من حدك اليومي`, 'warn');
    }
    lastLevel = s.level;
  }

  /** بداية يوم جديد: يُعاد حساب الحد حتى لو بقيت الصفحة مفتوحة. */
  function checkNewDay() {
    if (today() === renderedDay || document.querySelector('dialog[open]')) return;
    lastLevel = null;
    render();
    checkLimitAlert();
    toast('بدأ يوم جديد وأُعيد حساب الحد اليومي');
  }

  R.app = { render };

  function start() {
    const problem = store.load();
    applyTheme();
    applySidebar();

    document.addEventListener('click', (event) => {
      const target = event.target.closest('[data-action]');
      if (!target) return;
      const action = R.actions[target.dataset.action];
      if (action) action(target.dataset.id || '', target);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && shell.classList.contains('drawer-open')) {
        closeDrawer();
        document.getElementById('menu-toggle').focus();
      }
    });
    window.addEventListener('hashchange', navigate);
    window.addEventListener('resize', syncMenuButton);
    darkQuery.addEventListener('change', applyTheme);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) checkNewDay(); });
    setInterval(checkNewDay, 20000);

    store.subscribe(({ saved, silent }) => {
      applyTheme();
      applySidebar();
      if (!silent) {
        render();
        checkLimitAlert();
      }
      if (!saved) toast('تعذّر حفظ البيانات في المتصفح. صدّر نسخة احتياطية الآن حتى لا تفقد التعديلات.', 'over');
    });

    navigate();
    checkLimitAlert();

    if (problem === 'corrupt') toast('تعذّرت قراءة البيانات المحفوظة. احتفظنا بنسخة منها، ويمكنك تنزيلها من الإعدادات.', 'over');
    if (problem === 'partial') toast('استُبعدت سجلات غير صالحة من البيانات المحفوظة. نسختها الأصلية متاحة في الإعدادات.', 'warn');
    if (problem === 'unavailable') toast('المتصفح يمنع التخزين المحلي، ولن تُحفظ بياناتك بعد الإغلاق.', 'over');
  }

  start();
})(globalThis.Raseedi = globalThis.Raseedi || {});

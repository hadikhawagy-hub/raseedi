/**
 * رَصيدي — settings.js
 * صفحة الإعدادات: المظهر، التصنيفات، والنسخ الاحتياطي ومسح البيانات.
 */
(function (R) {
  'use strict';

  const { calc, store, backup, model } = R;
  R.pages = R.pages || {};
  R.actions = R.actions || {};
  const ui = () => R.ui;

  const nameFields = (state) => [
    { name: 'userName', label: 'الاسم', value: state.settings.userName, maxLength: 40, hint: 'يظهر في ترحيب لوحة التحكم فقط.' },
  ];

  function categoryRow(state, c) {
    const u = ui();
    const used = state.expenses.filter((e) => e.categoryId === c.id).length;
    const locked = c.id === model.FALLBACK_CATEGORY;
    return `<li class="row">${u.chip(c.icon, c.color)}
      <div class="row-main"><strong>${u.esc(c.name)}</strong><small>${used ? u.opsText(used) : 'غير مستخدم'}${locked ? ' · تنتقل إليه مصروفات التصنيفات المحذوفة' : ''}</small></div>
      <div class="row-actions">${u.iconButton(`تعديل ${c.name}`, 'category-edit', 'pencil', c.id)}${locked ? '' : u.iconButton(`حذف ${c.name}`, 'category-delete', 'trash-2', c.id, 'danger')}</div></li>`;
  }

  R.pages.settings = {
    title: 'الإعدادات',
    render(state) {
      const u = ui();
      const counts = [
        ['المصروفات', state.expenses.length], ['سجلات الدخل', state.incomes.length],
        ['الالتزامات', state.commitments.length], ['الأهداف', state.goals.length],
      ];
      const task = (title, hint, action) => `<li><div><strong>${title}</strong><p>${hint}</p></div>${action}</li>`;
      return `
        <div class="two-col even">
          <div class="stack">
            <section class="panel">
              <h2>العرض</h2>
              <ul class="tasks">
                ${task('المظهر', 'التلقائي يتبع إعداد جهازك.', u.segmented('set-theme', [['light', 'نهاري'], ['dark', 'ليلي'], ['auto', 'تلقائي']], state.settings.theme))}
                ${task('التاريخ الهجري', 'يظهر بجانب التاريخ الميلادي حسب تقويم أم القرى.', `<label class="switch"><input id="set-hijri" type="checkbox" role="switch" aria-label="عرض التاريخ الهجري" ${state.settings.hijri ? 'checked' : ''}><i></i></label>`)}
              </ul>
              <form id="name-form">${u.fieldsHTML(nameFields(state))}<button class="btn" type="submit">حفظ الاسم</button></form>
            </section>
            <section class="panel">
              <h2>بياناتك</h2>
              <p class="hint">تُحفظ تلقائيًا في هذا المتصفح فقط، ولا تُرسل إلى أي خادم. مسح بيانات المتصفح يحذفها، لذلك صدّر نسخة احتياطية بانتظام.</p>
              <dl class="rows">${counts.map(([label, n]) => `<div><dt>${label}</dt><dd>${u.number(n)}</dd></div>`).join('')}<div><dt>المساحة المستخدمة</dt><dd>${u.number(Math.round(store.sizeInKB() * 10) / 10)} ك.ب</dd></div></dl>
              <ul class="tasks">
                ${task('نسخة احتياطية', 'ملف JSON يحتوي على كل بياناتك وإعداداتك.', u.button('تصدير', 'export-json', { iconName: 'download', small: true }))}
                ${task('استعادة نسخة', 'تحل محل البيانات الحالية بعد التأكيد.', u.button('استيراد', 'import-json', { iconName: 'upload', small: true }))}
                ${task('المصروفات إلى Excel', 'ملف CSV يفتح مباشرة في Excel.', u.button('تصدير', 'export-csv', { iconName: 'file-spreadsheet', small: true }))}
                ${store.damagedCopy() ? task('بيانات تعذرت قراءتها', 'النسخة الأصلية كما كانت محفوظة في المتصفح.', u.button('تنزيل', 'export-damaged', { iconName: 'download', small: true })) : ''}
                ${task('مسح كل البيانات', 'حذف نهائي لا يمكن التراجع عنه.', u.button('مسح', 'clear-data', { iconName: 'trash-2', small: true, tone: 'danger-soft' }))}
              </ul>
              <input id="import-file" type="file" accept=".json,application/json" hidden>
            </section>
          </div>
          <section class="panel">
            <header class="panel-head"><h2>تصنيفات المصروفات</h2>${u.button('تصنيف جديد', 'category-add', { iconName: 'plus', small: true })}</header>
            <ul class="list">${state.categories.map((c) => categoryRow(state, c)).join('')}</ul>
          </section>
        </div>`;
    },
    mount(root, state) {
      const u = ui();
      u.bindForm(root.querySelector('#name-form'), nameFields(state), (values) => {
        store.update((d) => { d.settings.userName = values.userName; });
        u.toast('حُفظ الاسم');
      });
      root.querySelector('#set-hijri').addEventListener('change', (event) => {
        store.update((d) => { d.settings.hijri = event.target.checked; });
      });
      root.querySelector('#import-file').addEventListener('change', async (event) => {
        const [file] = event.target.files;
        event.target.value = '';
        if (file) await importFile(file);
      });
    },
  };

  async function importFile(file) {
    const u = ui();
    let result;
    try {
      result = backup.parse(await file.text());
    } catch (error) {
      u.toast(`لم يُستورد الملف. ${error.message}`, 'over');
      return;
    }
    const { state, dropped } = result;
    const ok = await u.confirmDialog({
      title: 'استعادة النسخة الاحتياطية؟',
      message: `تحتوي على ${u.number(state.expenses.length)} من المصروفات و${u.number(state.incomes.length)} من سجلات الدخل و${u.number(state.commitments.length)} من الالتزامات و${u.number(state.goals.length)} من الأهداف.
        ${dropped ? `<br>سيُستبعد ${u.number(dropped)} من السجلات غير الصالحة.` : ''}
        ${store.isEmpty() ? '' : '<br><strong>ستحل محل بياناتك الحالية بالكامل.</strong>'}`,
      confirmLabel: 'استعادة',
      tone: 'primary',
    });
    if (!ok) return;
    if (store.replace(state)) u.toast('استُعيدت النسخة الاحتياطية');
  }

  function categoryForm(category) {
    const u = ui();
    const c = category || { icon: 'tag', color: 1 };
    const swatches = (name, values, current, body) => `<fieldset class="swatches"><legend>${name === 'icon' ? 'الأيقونة' : 'اللون'}</legend>${values.map((v, i) =>
      `<label><input type="radio" name="${name}" value="${v}" ${v === current ? 'checked' : ''} aria-label="${name === 'icon' ? 'أيقونة' : 'لون'} ${i + 1}">${body(v)}</label>`).join('')}</fieldset>`;
    const dialog = u.formModal({
      title: category ? 'تعديل التصنيف' : 'تصنيف جديد',
      submitLabel: category ? 'حفظ التعديل' : 'إضافة التصنيف',
      fields: [{ name: 'name', label: 'اسم التصنيف', required: true, value: c.name, maxLength: 40, wide: true }],
      onMount(form) {
        form.querySelector('.fields').insertAdjacentHTML('afterend',
          swatches('icon', model.CATEGORY_ICONS, c.icon, (v) => `<span>${u.icon(v)}</span>`)
          + swatches('color', Array.from({ length: model.COLOR_COUNT }, (_, i) => i + 1), c.color, (v) => `<span class="dot" style="background:var(--c${v})"></span>`));
      },
      onSubmit(values) {
        const same = store.state.categories.some((x) => x.id !== c.id && calc.normalizeText(x.name) === calc.normalizeText(values.name));
        if (same) return { name: 'يوجد تصنيف بهذا الاسم.' };
        const form = dialog.querySelector('form');
        const record = { name: values.name, icon: form.elements.icon.value, color: Number(form.elements.color.value) };
        store.update((d) => {
          const existing = d.categories.find((x) => x.id === c.id);
          if (existing) Object.assign(existing, record);
          else d.categories.splice(d.categories.length - 1, 0, { id: R.uid(), ...record });
        });
        u.toast(category ? 'عُدّل التصنيف' : 'أُضيف التصنيف');
        return null;
      },
    });
  }

  Object.assign(R.actions, {
    'set-theme': (theme) => store.update((d) => { d.settings.theme = theme; }),

    'category-add': () => categoryForm(null),
    'category-edit': (id) => categoryForm(store.state.categories.find((c) => c.id === id)),
    'category-delete': async (id) => {
      const u = ui();
      const c = store.state.categories.find((x) => x.id === id);
      const used = store.state.expenses.filter((e) => e.categoryId === id).length;
      const ok = await u.confirmDialog({
        title: 'حذف التصنيف؟',
        message: `سيُحذف «${u.esc(c.name)}»${used ? `، وتنتقل مصروفاته (${u.opsText(used)}) إلى «${u.esc(u.category(model.FALLBACK_CATEGORY).name)}»` : ''}.`,
      });
      if (!ok) return;
      store.update((d) => {
        d.categories = d.categories.filter((x) => x.id !== id);
        d.expenses.forEach((e) => { if (e.categoryId === id) e.categoryId = model.FALLBACK_CATEGORY; });
      });
      u.toast('حُذف التصنيف');
    },

    'export-json': () => {
      backup.download(`raseedi-backup-${ui().today()}.json`, backup.toJSON(), 'application/json');
      ui().toast('صُدّرت النسخة الاحتياطية');
    },
    'export-csv': () => {
      if (!store.state.expenses.length) { ui().toast('لا توجد مصروفات لتصديرها', 'warn'); return; }
      backup.download(`raseedi-expenses-${ui().today()}.csv`, backup.expensesCSV(), 'text/csv;charset=utf-8');
      ui().toast('صُدّرت جميع المصروفات');
    },
    'export-damaged': () => backup.download('raseedi-original-data.txt', store.damagedCopy(), 'text/plain;charset=utf-8'),
    'import-json': () => document.getElementById('import-file').click(),
    'clear-data': async () => {
      const u = ui();
      const ok = await u.confirmDialog({
        title: 'مسح كل البيانات؟',
        message: 'سيُحذف الراتب والمصروفات والالتزامات والأهداف والإعدادات نهائيًا. صدّر نسخة احتياطية أولًا إن كنت قد تحتاجها.',
        confirmLabel: 'مسح نهائي',
        typed: 'مسح',
      });
      if (!ok) return;
      store.clear();
      u.toast('مُسحت جميع البيانات');
    },
  });
})(globalThis.Raseedi = globalThis.Raseedi || {});

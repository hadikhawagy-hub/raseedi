/**
 * رَصيدي — storage.js
 * نموذج البيانات الافتراضي، التحقق من البيانات، الحفظ التلقائي في LocalStorage،
 * والنسخ الاحتياطي (JSON) والتصدير (CSV).
 */
(function (R) {
  'use strict';

  const { calc } = R;
  const KEY = 'raseedi.data';
  const CORRUPT_KEY = 'raseedi.data.corrupt';
  const VERSION = 1;

  /* ------------------------------------------------------------------ */
  /* القوائم الثابتة                                                     */
  /* ------------------------------------------------------------------ */

  const FALLBACK_CATEGORY = 'other';

  const DEFAULT_CATEGORIES = [
    { id: 'food', name: 'الطعام والمطاعم', icon: 'utensils', color: 2 },
    { id: 'grocery', name: 'المقاضي والسوبرماركت', icon: 'shopping-cart', color: 3 },
    { id: 'transport', name: 'البنزين والمواصلات', icon: 'fuel', color: 4 },
    { id: 'bills', name: 'الفواتير والخدمات', icon: 'file-text', color: 1 },
    { id: 'shopping', name: 'التسوق والملابس', icon: 'shirt', color: 5 },
    { id: 'health', name: 'الصحة والأدوية', icon: 'heart-pulse', color: 6 },
    { id: 'fun', name: 'الترفيه', icon: 'gamepad-2', color: 7 },
    { id: 'education', name: 'التعليم', icon: 'graduation-cap', color: 8 },
    { id: 'subs', name: 'الاشتراكات', icon: 'repeat', color: 9 },
    { id: FALLBACK_CATEGORY, name: 'أخرى', icon: 'ellipsis', color: 10 },
  ];

  const CATEGORY_ICONS = [
    'tag', 'utensils', 'coffee', 'shopping-cart', 'fuel', 'car', 'plane', 'house', 'file-text', 'smartphone',
    'shirt', 'heart-pulse', 'dumbbell', 'gamepad-2', 'graduation-cap', 'book', 'baby', 'paw-print', 'gift',
    'wrench', 'briefcase', 'repeat', 'credit-card', 'ellipsis',
  ];
  const COLOR_COUNT = 10;

  const PAYMENT_METHODS = {
    mada: 'مدى', cash: 'نقدًا', credit: 'بطاقة ائتمانية', applepay: 'Apple Pay',
    transfer: 'تحويل بنكي', wallet: 'محفظة رقمية', other: 'أخرى',
  };

  const INCOME_TYPES = {
    salary: { name: 'الراتب الشهري', icon: 'banknote' },
    bonus: { name: 'مكافأة', icon: 'gift' },
    freelance: { name: 'عمل حر', icon: 'briefcase' },
    overtime: { name: 'عمل إضافي', icon: 'history' },
    rent: { name: 'إيجار عقار', icon: 'house' },
    refund: { name: 'استرداد مبلغ', icon: 'undo-2' },
    previous: { name: 'رصيد سابق', icon: 'wallet' },
    other: { name: 'دخل آخر', icon: 'coins' },
  };

  const COMMITMENT_TYPES = {
    rent: { name: 'إيجار', icon: 'house', category: 'bills' },
    installment: { name: 'قسط', icon: 'landmark', category: 'other' },
    bill: { name: 'فاتورة', icon: 'file-text', category: 'bills' },
    subscription: { name: 'اشتراك شهري', icon: 'repeat', category: 'subs' },
    debt: { name: 'دين', icon: 'credit-card', category: 'other' },
    other: { name: 'التزام آخر', icon: 'calendar-clock', category: 'other' },
  };

  const REPEATS = { none: 'مرة واحدة', monthly: 'شهريًا', yearly: 'سنويًا' };

  const defaults = () => ({
    version: VERSION,
    settings: { userName: '', theme: 'auto', hijri: true, sidebarCollapsed: false },
    budget: { savingsTarget: 0, warnPercent: 80, commitmentScope: 'cycle', manualLimit: null },
    categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    incomes: [],
    expenses: [],
    commitments: [],
    goals: [],
    savings: [],
  });

  const uid = () =>
    `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 9)}`;

  /* ------------------------------------------------------------------ */
  /* التحقق: لا يدخل التطبيق سجل غير صالح، سواء من التخزين أو من ملف مستورد */
  /* ------------------------------------------------------------------ */

  const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
  const text = (v, max = 80) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, max) : '');
  const oneOf = (v, allowed, fallback) =>
    (typeof v === 'string' && Object.prototype.hasOwnProperty.call(allowed, v) ? v : fallback);
  const validId = (v) => typeof v === 'string' && /^[\w-]{1,64}$/.test(v);
  const amountOr = (v, fallback) => {
    const n = typeof v === 'number' ? calc.parseAmount(v) : NaN;
    return Number.isNaN(n) ? fallback : n;
  };

  /**
   * تنظيف كائن بيانات كامل. يعيد الحالة وعدد السجلات المستبعدة لعدم صلاحيتها.
   */
  function normalize(raw) {
    const base = defaults();
    if (!isObject(raw)) return { state: base, dropped: 0 };
    let dropped = 0;

    const collect = (list, build) => {
      if (!Array.isArray(list)) return [];
      const seen = new Set();
      return list.reduce((out, item) => {
        const record = isObject(item) && validId(item.id) && !seen.has(item.id) ? build(item) : null;
        if (record) {
          seen.add(item.id);
          out.push({ id: item.id, createdAt: Number.isFinite(item.createdAt) ? item.createdAt : 0, ...record });
        } else {
          dropped += 1;
        }
        return out;
      }, []);
    };

    const s = isObject(raw.settings) ? raw.settings : {};
    const settings = {
      userName: text(s.userName, 40),
      theme: ['light', 'dark', 'auto'].includes(s.theme) ? s.theme : 'auto',
      hijri: s.hijri !== false,
      sidebarCollapsed: s.sidebarCollapsed === true,
    };

    const b = isObject(raw.budget) ? raw.budget : {};
    const m = isObject(b.manualLimit) ? b.manualLimit : null;
    const manualAmount = m ? amountOr(m.amount, null) : null;
    const budget = {
      savingsTarget: amountOr(b.savingsTarget, 0),
      warnPercent: Number.isInteger(b.warnPercent) && b.warnPercent >= 10 && b.warnPercent <= 99 ? b.warnPercent : 80,
      commitmentScope: b.commitmentScope === 'all' ? 'all' : 'cycle',
      manualLimit: manualAmount > 0 && calc.isISODate(m.date)
        ? { amount: manualAmount, scope: m.scope === 'always' ? 'always' : 'today', date: m.date }
        : null,
    };

    let categories = Array.isArray(raw.categories)
      ? collect(raw.categories, (c) => {
        const name = text(c.name, 40);
        return name && {
          name,
          icon: CATEGORY_ICONS.includes(c.icon) ? c.icon : 'tag',
          color: Number.isInteger(c.color) && c.color >= 1 && c.color <= COLOR_COUNT ? c.color : COLOR_COUNT,
        };
      }).map(({ createdAt, ...c }) => c)
      : base.categories;
    if (!categories.some((c) => c.id === FALLBACK_CATEGORY)) {
      categories = [...categories, base.categories.find((c) => c.id === FALLBACK_CATEGORY)];
    }
    const categoryIds = new Set(categories.map((c) => c.id));

    const incomes = collect(raw.incomes, (i) => {
      const amount = amountOr(i.amount, 0);
      if (!(amount > 0) || !calc.isISODate(i.date)) return null;
      const type = oneOf(i.type, INCOME_TYPES, 'other');
      const record = {
        type,
        name: text(i.name) || INCOME_TYPES[type].name,
        amount,
        date: i.date,
        method: oneOf(i.method, PAYMENT_METHODS, 'transfer'),
        notes: text(i.notes, 300),
      };
      if (type === 'salary') {
        record.nextDate = calc.isISODate(i.nextDate) && i.nextDate > i.date ? i.nextDate : calc.addMonths(i.date, 1);
        record.carryOver = i.carryOver === true;
      }
      return record;
    });

    const commitments = collect(raw.commitments, (c) => {
      const amount = amountOr(c.amount, 0);
      const name = text(c.name);
      if (!name || !(amount > 0) || !calc.isISODate(c.dueDate)) return null;
      const paid = c.paid === true;
      return {
        name,
        type: oneOf(c.type, COMMITMENT_TYPES, 'other'),
        amount,
        dueDate: c.dueDate,
        repeat: oneOf(c.repeat, REPEATS, 'none'),
        anchorDay: Number.isInteger(c.anchorDay) && c.anchorDay >= 1 && c.anchorDay <= 31
          ? c.anchorDay : calc.partsOf(c.dueDate)[2],
        notes: text(c.notes, 300),
        paid,
        paidDate: paid && calc.isISODate(c.paidDate) ? c.paidDate : null,
        expenseId: paid && validId(c.expenseId) ? c.expenseId : null,
        nextId: paid && validId(c.nextId) ? c.nextId : null,
      };
    });

    const expenses = collect(raw.expenses, (e) => {
      const amount = amountOr(e.amount, 0);
      const name = text(e.name);
      if (!name || !(amount > 0) || !calc.isISODate(e.date)) return null;
      return {
        name,
        amount,
        categoryId: categoryIds.has(e.categoryId) ? e.categoryId : FALLBACK_CATEGORY,
        date: e.date,
        method: oneOf(e.method, PAYMENT_METHODS, 'other'),
        notes: text(e.notes, 300),
        // يبقى الربط حتى لو حُذف الالتزام، لأن السداد لا يُحسب من صرف اليوم.
        commitmentId: validId(e.commitmentId) ? e.commitmentId : null,
      };
    });

    const goals = collect(raw.goals, (g) => {
      const name = text(g.name);
      const target = amountOr(g.target, 0);
      if (!name || !(target > 0)) return null;
      return {
        name,
        target,
        initial: amountOr(g.initial, 0),
        monthly: amountOr(g.monthly, 0),
        deadline: calc.isISODate(g.deadline) ? g.deadline : null,
      };
    });
    const goalIds = new Set(goals.map((g) => g.id));

    const savings = collect(raw.savings, (t) => {
      const amount = amountOr(t.amount, 0);
      if (!(amount > 0) || !calc.isISODate(t.date) || !goalIds.has(t.goalId)) return null;
      return { goalId: t.goalId, amount, date: t.date, kind: t.kind === 'withdraw' ? 'withdraw' : 'deposit' };
    });

    return {
      state: { version: VERSION, settings, budget, categories, incomes, expenses, commitments, goals, savings },
      dropped,
    };
  }

  /* ------------------------------------------------------------------ */
  /* المخزن                                                              */
  /* ------------------------------------------------------------------ */

  const listeners = new Set();
  let state = defaults();

  const emit = (event) => listeners.forEach((fn) => fn(event));

  function read() {
    let rawText = null;
    try {
      rawText = localStorage.getItem(KEY);
      if (!rawText) return { state: defaults(), problem: null };
      const parsed = JSON.parse(rawText);
      if (!isObject(parsed)) throw new Error('invalid root');
      const result = normalize(parsed);
      if (result.dropped) localStorage.setItem(CORRUPT_KEY, rawText);
      return { state: result.state, problem: result.dropped ? 'partial' : null };
    } catch (error) {
      if (rawText) {
        // نحتفظ بالنص الأصلي حتى لا تضيع البيانات التالفة نهائيًا.
        try { localStorage.setItem(CORRUPT_KEY, rawText); } catch (e) { /* التخزين ممتلئ */ }
        return { state: defaults(), problem: 'corrupt' };
      }
      return { state: defaults(), problem: 'unavailable' };
    }
  }

  function persist() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      return true;
    } catch (error) {
      return false;
    }
  }

  const store = {
    get state() { return state; },

    /** يُستدعى مرة عند بدء التطبيق. يعيد وصف المشكلة إن وجدت. */
    load() {
      const result = read();
      state = result.state;
      // بعد الاحتفاظ بنسخة من الأصل نعتمد البيانات السليمة حتى لا يتكرر التنبيه.
      if (['partial', 'corrupt'].includes(result.problem) && store.damagedCopy()) persist();
      window.addEventListener('storage', (event) => {
        // تعديل من تبويب آخر: نعيد القراءة حتى لا يكتب تبويب فوق الآخر.
        if (event.key === KEY || event.key === null) {
          state = read().state;
          emit({ saved: true, external: true, silent: false });
        }
      });
      return result.problem;
    },

    /**
     * المسار الوحيد لتعديل البيانات: يعدّل نسخة، ثم يعتمدها ويحفظها ويبلغ الواجهة.
     * silent: تغيير شكلي (مثل طي القائمة) لا يحتاج إعادة رسم الصفحة.
     */
    update(mutator, { silent = false } = {}) {
      const draft = JSON.parse(JSON.stringify(state));
      mutator(draft);
      state = draft;
      const saved = persist();
      emit({ saved, external: false, silent });
      return saved;
    },

    replace(next) { return store.update((draft) => { Object.assign(draft, next); }); },

    clear() {
      try { localStorage.removeItem(CORRUPT_KEY); } catch (e) { /* غير متاح */ }
      return store.replace(defaults());
    },

    /** النص الأصلي لبيانات تعذرت قراءتها، إن وجد. */
    damagedCopy() {
      try { return localStorage.getItem(CORRUPT_KEY); } catch (e) { return null; }
    },

    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },

    sizeInKB: () => new Blob([JSON.stringify(state)]).size / 1024,
    isEmpty: () => ['incomes', 'expenses', 'commitments', 'goals'].every((k) => state[k].length === 0),
  };

  /* ------------------------------------------------------------------ */
  /* النسخ الاحتياطي والتصدير                                            */
  /* ------------------------------------------------------------------ */

  const backup = {
    toJSON: () => JSON.stringify({ app: 'raseedi', exportedAt: new Date().toISOString(), data: state }, null, 2),

    /** يعيد { state, dropped } أو يرمي خطأ برسالة مفهومة. */
    parse(fileText) {
      let parsed;
      try {
        parsed = JSON.parse(fileText.replace(/^\uFEFF/, ''));
      } catch (error) {
        throw new Error('الملف ليس بصيغة JSON صحيحة.');
      }
      const isBackup = isObject(parsed) && parsed.app === 'raseedi' && isObject(parsed.data)
        && Array.isArray(parsed.data.expenses) && Array.isArray(parsed.data.incomes);
      if (!isBackup) throw new Error('هذا الملف ليس نسخة احتياطية من رَصيدي.');
      if (parsed.data.version > VERSION) throw new Error('النسخة الاحتياطية من إصدار أحدث من التطبيق.');
      return normalize(parsed.data);
    },

    /** CSV بترميز UTF-8 مع BOM ليعرض Excel العربية بشكل صحيح. */
    expensesCSV() {
      const names = new Map(state.categories.map((c) => [c.id, c.name]));
      const cell = (value) => {
        let out = String(value);
        // منع تفسير النص كمعادلة داخل Excel.
        if (typeof value === 'string' && /^[=+\-@\t\r]/.test(out)) out = `'${out}`;
        return /[",\r\n]/.test(out) ? `"${out.replace(/"/g, '""')}"` : out;
      };
      const rows = [
        ['التاريخ', 'اسم المصروف', 'التصنيف', 'المبلغ (SAR)', 'طريقة الدفع', 'ملاحظات'],
        ...[...state.expenses].sort((a, b) => calc.byDate(b, a)).map((e) => [
          e.date, e.name, names.get(e.categoryId) || '', e.amount, PAYMENT_METHODS[e.method], e.notes,
        ]),
      ];
      return `\uFEFF${rows.map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`;
    },

    download(filename, content, mime) {
      const url = URL.createObjectURL(new Blob([content], { type: mime }));
      const link = Object.assign(document.createElement('a'), { href: url, download: filename });
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
  };

  R.store = store;
  R.backup = backup;
  R.uid = uid;
  R.model = {
    defaults, normalize, FALLBACK_CATEGORY, CATEGORY_ICONS, COLOR_COUNT,
    PAYMENT_METHODS, INCOME_TYPES, COMMITMENT_TYPES, REPEATS,
  };
})(globalThis.Raseedi = globalThis.Raseedi || {});

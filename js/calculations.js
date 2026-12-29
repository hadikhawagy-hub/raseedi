/**
 * رَصيدي — calculations.js
 * طبقة الحسابات: دوال نقية لا تتعامل مع الواجهة ولا مع LocalStorage.
 * كل الدوال تستقبل الحالة (state) وتعيد نتيجة دون تعديلها.
 */
(function (R) {
  'use strict';

  /* ------------------------------------------------------------------ */
  /* المبالغ                                                             */
  /* ------------------------------------------------------------------ */

  const MAX_AMOUNT = 1e9;

  /** تقريب إلى هللتين. */
  const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

  /** تقريب للأسفل حتى لا يتجاوز مجموع الحدود اليومية المبلغ المتاح. */
  const floor2 = (n) => Math.floor(round2(n * 100) + 1e-6) / 100;

  /** جمع بالهللات لتجنب أخطاء الفاصلة العائمة (0.1 + 0.2). */
  const sum = (list, pick = (x) => x.amount) =>
    list.reduce((total, item) => total + Math.round(pick(item) * 100), 0) / 100;

  const toLatinDigits = (text) =>
    String(text)
      .replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x0660)
      .replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 0x06f0);

  /**
   * تحويل نص يكتبه المستخدم إلى مبلغ. يقبل الأرقام العربية وفواصل الآلاف.
   * يعيد NaN لأي قيمة سالبة أو غير صحيحة.
   */
  function parseAmount(input) {
    if (typeof input === 'number') {
      return Number.isFinite(input) && input >= 0 && input <= MAX_AMOUNT ? round2(input) : NaN;
    }
    const text = toLatinDigits(input == null ? '' : input)
      .replace(/٫/g, '.')
      .replace(/٬/g, ',')
      .replace(/[\s\u200e\u200f]/g, '');
    const grouped = /^\d{1,3}(,\d{3})+(\.\d*)?$/.test(text);
    const plain = /^(\d+\.?\d*|\.\d+)$/.test(text);
    if (!grouped && !plain) return NaN;
    const value = Number(text.replace(/,/g, ''));
    return value <= MAX_AMOUNT ? round2(value) : NaN;
  }

  const percent = (part, whole) => (whole > 0 ? (part / whole) * 100 : null);

  /* ------------------------------------------------------------------ */
  /* التواريخ — تُخزن كنص YYYY-MM-DD بالتوقيت المحلي                       */
  /* ------------------------------------------------------------------ */

  const pad = (n) => String(n).padStart(2, '0');
  const isoOf = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
  const partsOf = (iso) => iso.split('-').map(Number);

  const todayISO = (now = new Date()) =>
    isoOf(now.getFullYear(), now.getMonth() + 1, now.getDate());

  const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

  function isISODate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [y, m, d] = partsOf(value);
    return y >= 1900 && y <= 2200 && m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
  }

  const utcDay = (iso) => {
    const [y, m, d] = partsOf(iso);
    return Date.UTC(y, m - 1, d) / 86400000;
  };

  const diffDays = (from, to) => utcDay(to) - utcDay(from);

  function addDays(iso, count) {
    const date = new Date((utcDay(iso) + count) * 86400000);
    return isoOf(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
  }

  /** إضافة أشهر مع الحفاظ على اليوم الأصلي (31 يناير ← 28 فبراير ← 31 مارس). */
  function addMonths(iso, count, anchorDay) {
    const [y, m, d] = partsOf(iso);
    const index = y * 12 + (m - 1) + count;
    const year = Math.floor(index / 12);
    const month = (index % 12) + 1;
    return isoOf(year, month, Math.min(anchorDay || d, daysInMonth(year, month)));
  }

  /** بداية الأسبوع: الأحد، كما هو متعارف عليه في السعودية. */
  const startOfWeek = (iso) => addDays(iso, -new Date(utcDay(iso) * 86400000).getUTCDay());
  const startOfMonth = (iso) => `${iso.slice(0, 7)}-01`;
  const monthKey = (iso) => iso.slice(0, 7);

  /** نطاق الفترات السريعة في صفحة المصروفات [from, to] شاملًا الطرفين. */
  function periodRange(period, today) {
    switch (period) {
      case 'day': return { from: today, to: today };
      case 'week': return { from: startOfWeek(today), to: addDays(startOfWeek(today), 6) };
      case 'month': return { from: startOfMonth(today), to: addDays(addMonths(startOfMonth(today), 1), -1) };
      default: return { from: '', to: '' };
    }
  }

  const inRange = (iso, from, to) => (!from || iso >= from) && (!to || iso <= to);

  /* ------------------------------------------------------------------ */
  /* البحث                                                               */
  /* ------------------------------------------------------------------ */

  /** توحيد النص العربي حتى يطابق البحث "الإيجار" و"ايجار". */
  const normalizeText = (text) =>
    toLatinDigits(text || '')
      .toLowerCase()
      .replace(/[\u064B-\u0652\u0640]/g, '')
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي')
      .trim();

  const matches = (query, ...fields) => {
    const needle = normalizeText(query);
    return !needle || fields.some((field) => normalizeText(String(field == null ? '' : field)).includes(needle));
  };

  /* ------------------------------------------------------------------ */
  /* دورات الراتب                                                        */
  /* ------------------------------------------------------------------ */

  const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.createdAt || 0) - (b.createdAt || 0));

  /** صافي حركات الادخار: الإيداع موجب والسحب سالب. */
  const signedSaving = (tx) => (tx.kind === 'withdraw' ? -tx.amount : tx.amount);

  /**
   * الدورة تبدأ يوم استلام الراتب وتنتهي قبل الراتب التالي.
   * الرصيد المُرحّل يُحسب من الدورة السابقة مباشرة، فيبقى صحيحًا
   * حتى لو عدّل المستخدم مصروفًا قديمًا.
   */
  function salaryCycles(state) {
    const salaries = state.incomes.filter((i) => i.type === 'salary').sort(byDate);
    let previousRemaining = 0;
    return salaries.map((record, index) => {
      const next = salaries[index + 1];
      const cycle = {
        id: record.id,
        start: record.date,
        end: next ? next.date : null,
        nextDate: record.nextDate,
        salary: record.amount,
        carryIn: index > 0 && record.carryOver ? previousRemaining : 0,
        fallback: false,
      };
      Object.assign(cycle, cycleTotals(state, cycle));
      previousRemaining = cycle.remaining;
      return cycle;
    });
  }

  function cycleTotals(state, cycle) {
    const inside = (item) => item.date >= cycle.start && (!cycle.end || item.date < cycle.end);
    const extra = sum(state.incomes.filter((i) => i.type !== 'salary' && inside(i)));
    const expenses = sum(state.expenses.filter(inside));
    const saved = sum(state.savings.filter(inside), signedSaving);
    return {
      extra,
      expenses,
      saved,
      remaining: round2(cycle.salary + cycle.carryIn + extra - expenses - saved),
    };
  }

  /** الدورة الحالية، أو الشهر الميلادي الحالي إذا لم يُسجل راتب بعد. */
  function currentCycle(state, today) {
    const started = salaryCycles(state).filter((c) => c.start <= today);
    if (started.length) return started[started.length - 1];
    const cycle = {
      id: null,
      start: startOfMonth(today),
      end: null,
      nextDate: addMonths(startOfMonth(today), 1),
      salary: 0,
      carryIn: 0,
      fallback: true,
    };
    return Object.assign(cycle, cycleTotals(state, cycle));
  }

  /* ------------------------------------------------------------------ */
  /* الالتزامات                                                          */
  /* ------------------------------------------------------------------ */

  function commitmentStatus(commitment, today) {
    if (commitment.paid) return 'paid';
    if (commitment.dueDate < today) return 'overdue';
    if (commitment.dueDate === today) return 'today';
    return 'upcoming';
  }

  /**
   * الالتزامات غير المسددة التي تُخصم من المتاح:
   * scope = 'cycle' ← المستحقة قبل الراتب القادم (والمتأخرة).
   * scope = 'all'   ← كل غير المسدد.
   */
  function reservedCommitments(state, cycle, today) {
    const unpaid = state.commitments.filter((c) => !c.paid);
    if (state.budget.commitmentScope === 'all') return unpaid;
    const limit = cycle.nextDate > today ? cycle.nextDate : addDays(today, 1);
    return unpaid.filter((c) => c.dueDate < limit);
  }

  /* ------------------------------------------------------------------ */
  /* الحد اليومي                                                         */
  /* ------------------------------------------------------------------ */

  /** المعادلة: (الرصيد المتبقي − الالتزامات − الادخار المستهدف) ÷ الأيام المتبقية */
  function dailyLimit({ balance, commitments, savings, days }) {
    return Math.max(0, floor2((balance - commitments - savings) / Math.max(1, days)));
  }

  function limitLevel(spent, limit, warnPercent) {
    if (spent > limit) return 'over';
    if (limit <= 0) return 'none';
    return (spent / limit) * 100 >= warnPercent ? 'warn' : 'ok';
  }

  /** ملخص شامل تستخدمه لوحة التحكم وصفحة الحد اليومي. */
  function summary(state, today) {
    const cycle = currentCycle(state, today);
    const rawDays = diffDays(today, cycle.nextDate);
    const daysLeft = Math.max(0, rawDays);
    const divisor = Math.max(1, rawDays);

    const reservedList = reservedCommitments(state, cycle, today);
    const commitments = sum(reservedList);
    const savingsTarget = state.budget.savingsTarget;
    // ما أُودع فعلًا خُصم من الرصيد، فلا يُخصم مرتين.
    const savingsReserve = Math.max(0, round2(savingsTarget - Math.max(0, cycle.saved)));

    // سداد الالتزام محجوز مسبقًا من الرصيد، فلا يُحسب ضمن صرف اليوم.
    const spentToday = sum(state.expenses.filter((e) => e.date === today && !e.commitmentId));

    // الحد يُحسب من رصيد بداية اليوم ليبقى ثابتًا طوال اليوم.
    const startOfDay = round2(cycle.remaining + spentToday);
    const autoLimit = dailyLimit({ balance: startOfDay, commitments, savings: savingsReserve, days: divisor });

    const manual = state.budget.manualLimit;
    const isManual = Boolean(manual && (manual.scope === 'always' || manual.date === today));
    const limit = isManual ? manual.amount : autoLimit;
    const free = round2(cycle.remaining - commitments - savingsReserve);

    return {
      cycle,
      salary: cycle.salary,
      extra: cycle.extra,
      carryIn: cycle.carryIn,
      expenses: cycle.expenses,
      remaining: cycle.remaining,
      savedCycle: cycle.saved,
      savedTotal: totalSaved(state),
      consumption: percent(cycle.expenses, cycle.salary),
      daysLeft,
      divisor,
      salaryDue: !cycle.fallback && rawDays <= 0,
      reservedList,
      commitments,
      savingsTarget,
      savingsReserve,
      spentToday,
      startOfDay,
      autoLimit,
      limit,
      isManual,
      limitLeft: round2(limit - spentToday),
      limitPercent: limit > 0 ? (spentToday / limit) * 100 : spentToday > 0 ? 100 : 0,
      level: limitLevel(spentToday, limit, state.budget.warnPercent),
      free,
      deficit: free < 0 ? -free : 0,
      tomorrow: rawDays > 1
        ? dailyLimit({ balance: cycle.remaining, commitments, savings: savingsReserve, days: rawDays - 1 })
        : null,
    };
  }

  /* ------------------------------------------------------------------ */
  /* الادخار                                                             */
  /* ------------------------------------------------------------------ */

  const goalSaved = (state, goal) =>
    round2(goal.initial + sum(state.savings.filter((t) => t.goalId === goal.id), signedSaving));

  const totalSaved = (state) =>
    round2(sum(state.goals, (g) => g.initial) + sum(state.savings, signedSaving));

  /** تقدم الهدف وتاريخ تحقيقه المتوقع. */
  function goalProgress(state, goal, today) {
    const saved = goalSaved(state, goal);
    const remaining = Math.max(0, round2(goal.target - saved));
    const done = remaining === 0;

    // الوتيرة: المبلغ الشهري المخطط، وإلا متوسط الإيداع الفعلي.
    let pace = goal.monthly;
    let paceSource = goal.monthly > 0 ? 'plan' : 'none';
    if (!pace) {
      const moves = state.savings.filter((t) => t.goalId === goal.id).sort(byDate);
      if (moves.length) {
        const months = Math.max(1, diffDays(moves[0].date, today) / 30.44);
        pace = Math.max(0, round2(sum(moves, signedSaving) / months));
        if (pace > 0) paceSource = 'average';
      }
    }
    const months = pace > 0 ? Math.ceil(round2(remaining / pace)) : null;
    const expectedDate = !done && months !== null && months <= 1200 ? addMonths(today, months) : null;

    let requiredMonthly = null;
    if (!done && goal.deadline && goal.deadline > today) {
      requiredMonthly = round2(remaining / Math.max(1, diffDays(today, goal.deadline) / 30.44));
    }
    return {
      saved,
      remaining,
      done,
      percent: Math.min(100, Math.max(0, percent(saved, goal.target) || 0)),
      pace,
      paceSource,
      expectedDate,
      requiredMonthly,
      late: Boolean(!done && goal.deadline && (goal.deadline < today || (expectedDate && expectedDate > goal.deadline))),
    };
  }

  /* ------------------------------------------------------------------ */
  /* التقارير (بالشهر الميلادي)                                          */
  /* ------------------------------------------------------------------ */

  function categoryTotals(expenses) {
    const groups = new Map();
    expenses.forEach((e) => {
      const group = groups.get(e.categoryId) || { categoryId: e.categoryId, items: [] };
      group.items.push(e);
      groups.set(e.categoryId, group);
    });
    const total = sum(expenses);
    return [...groups.values()]
      .map((g) => ({
        categoryId: g.categoryId,
        total: sum(g.items),
        count: g.items.length,
        percent: percent(sum(g.items), total) || 0,
      }))
      .sort((a, b) => b.total - a.total);
  }

  function monthTotals(state, key) {
    const inMonth = (item) => monthKey(item.date) === key;
    const incomes = state.incomes.filter(inMonth);
    const salary = sum(incomes.filter((i) => i.type === 'salary'));
    const income = sum(incomes);
    const expenseList = state.expenses.filter(inMonth);
    const expenses = sum(expenseList);
    // الراتب الساري: آخر راتب مستلم حتى نهاية الشهر، فقد يُصرف راتب الشهر في نهاية سابقه.
    const effective = state.incomes
      .filter((i) => i.type === 'salary' && monthKey(i.date) <= key)
      .sort(byDate).pop();
    const baseSalary = effective ? effective.amount : 0;
    return {
      key,
      baseSalary,
      salary,
      income,
      extra: round2(income - salary),
      expenses,
      expenseList,
      savings: sum(state.savings.filter(inMonth), signedSaving),
      ratio: percent(expenses, baseSalary),
    };
  }

  /** المصروف التراكمي لكل يوم. الأيام المستقبلية null كي لا يُرسم خط مضلل. */
  function cumulativeByDay(expenses, key, today) {
    const [y, m] = key.split('-').map(Number);
    const daily = new Array(daysInMonth(y, m)).fill(0);
    expenses.forEach((e) => { daily[partsOf(e.date)[2] - 1] += Math.round(e.amount * 100); });
    let running = 0;
    return daily.map((value, i) => {
      running += value;
      return isoOf(y, m, i + 1) > today ? null : running / 100;
    });
  }

  function monthReport(state, key, today) {
    const totals = monthTotals(state, key);
    const previousKey = monthKey(addMonths(`${key}-01`, -1));
    const previous = monthTotals(state, previousKey);
    return {
      ...totals,
      categories: categoryTotals(totals.expenseList),
      cumulative: cumulativeByDay(totals.expenseList, key, today),
      previous,
      previousCumulative: cumulativeByDay(previous.expenseList, previousKey, today),
      change: previous.expenses > 0 ? ((totals.expenses - previous.expenses) / previous.expenses) * 100 : null,
    };
  }

  const yearSeries = (state, year) =>
    Array.from({ length: 12 }, (_, i) => monthTotals(state, `${year}-${pad(i + 1)}`));

  const lastMonths = (state, key, count) =>
    Array.from({ length: count }, (_, i) => monthTotals(state, monthKey(addMonths(`${key}-01`, i - count + 1))));

  /* ------------------------------------------------------------------ */
  /* سجل العمليات الموحد                                                 */
  /* ------------------------------------------------------------------ */

  function ledger(state) {
    const goals = new Map(state.goals.map((g) => [g.id, g]));
    return [
      ...state.incomes.map((i) => ({
        id: i.id, kind: i.type === 'salary' ? 'salary' : 'income', name: i.name, categoryKey: `income:${i.type}`,
        amount: i.amount, sign: 1, date: i.date, method: i.method, notes: i.notes, createdAt: i.createdAt,
      })),
      ...state.expenses.map((e) => ({
        id: e.id, kind: e.commitmentId ? 'commitment' : 'expense', name: e.name, categoryKey: `expense:${e.categoryId}`,
        amount: e.amount, sign: -1, date: e.date, method: e.method, notes: e.notes, createdAt: e.createdAt,
      })),
      ...state.savings.map((t) => ({
        id: t.id, kind: t.kind === 'withdraw' ? 'withdraw' : 'saving', name: (goals.get(t.goalId) || {}).name || '',
        categoryKey: 'saving', amount: t.amount, sign: t.kind === 'withdraw' ? 1 : -1, date: t.date, method: '',
        notes: '', createdAt: t.createdAt,
      })),
    ].sort((a, b) => byDate(b, a));
  }

  R.calc = {
    MAX_AMOUNT, round2, floor2, sum, parseAmount, percent, toLatinDigits,
    todayISO, isISODate, partsOf, diffDays, addDays, addMonths, daysInMonth,
    startOfWeek, startOfMonth, monthKey, periodRange, inRange, byDate,
    normalizeText, matches, signedSaving,
    salaryCycles, currentCycle, commitmentStatus, reservedCommitments,
    dailyLimit, limitLevel, summary, goalSaved, totalSaved, goalProgress,
    categoryTotals, monthTotals, monthReport, yearSeries, lastMonths, ledger,
  };
})(globalThis.Raseedi = globalThis.Raseedi || {});

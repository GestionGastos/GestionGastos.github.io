const MONTH_NAMES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const ENGLISH_MONTH_NAMES = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

function normalizeMonth(month) {
  const value = String(month ?? '').trim().toLowerCase();
  const spanishIndex = MONTH_NAMES.indexOf(value);
  const index = spanishIndex >= 0 ? spanishIndex : ENGLISH_MONTH_NAMES.indexOf(value);
  const numeric = Number(value);
  const resolved = index >= 0 ? index : Number.isInteger(numeric) && numeric >= 1 && numeric <= 12 ? numeric - 1 : -1;
  return resolved >= 0 ? MONTH_NAMES[resolved][0].toUpperCase() + MONTH_NAMES[resolved].slice(1) : month ?? '';
}

export function createBudgetDraft(budget) {
  return {
    year: budget?.year ?? '',
    month: normalizeMonth(budget?.month),
    basics: {
      salary: String(budget?.basics?.salary ?? '0'),
      save: String(budget?.basics?.save ?? budget?.basics?.saving ?? budget?.basics?.savings ?? '0'),
      additionalIncome: String(budget?.basics?.additionalIncome ?? '0'),
      cash: String(budget?.basics?.cash ?? '0')
    },
    expenses: ensureRows(budget?.expenses, { expense: '', amount: '' }),
    additionals: ensureRows(budget?.additionals, { name: '', amount: '' }),
    tags: ensureRows(budget?.tags, { tag: '' }),
  };
}

export function applyBudgetDraft(budget, draft) {
  return {
    ...budget,
    year: draft.year,
    month: draft.month,
    basics: {
      ...(budget.basics ?? {}),
      salary: draft.basics.salary || '0',
      save: draft.basics.save || '0',
      additionalIncome: draft.basics.additionalIncome || '0',
      cash: draft.basics.cash || '0'
    },
    expenses: draft.expenses.filter((expense) => expense.expense && expense.amount),
    additionals: draft.additionals.filter((expense) => expense.name && expense.amount),
    tags: draft.tags.filter((tag) => tag.tag),
  };
}

function ensureRows(rows, fallback) {
  return rows?.length ? rows.map((row) => ({ ...fallback, ...row })) : [{ ...fallback }];
}

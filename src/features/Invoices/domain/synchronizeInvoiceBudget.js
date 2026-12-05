import * as budgets from '../../budgets/infrastructure/budgetRepository.js';

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

function monthNumber(value) {
  const normalized = String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const byName = MONTHS.indexOf(normalized);
  if (byName >= 0) return byName;
  const number = Number(normalized);
  return Number.isInteger(number) && number >= 1 && number <= 12 ? number - 1 : -1;
}

function unwrapBudget(response) {
  const value = response?.budget ?? response?.budgets ?? response;
  return Array.isArray(value) ? value : value ? [value] : [];
}

export async function synchronizeInvoiceBudget(invoice, direction, token, userId) {
  try {
    const issued = new Date(invoice?.issueDate);
    const service = String(invoice?.service ?? '').trim();
    const amount = Number(invoice?.amount);
    if (!Number.isFinite(issued.getTime()) || !service || !Number.isFinite(amount) || amount < 0) throw new Error();

    const response = await budgets.getBudgetsByUser(userId, token);
    const budget = unwrapBudget(response).find((row) => Number(row.year) === issued.getFullYear() && monthNumber(row.month ?? row.order) === issued.getMonth());
    if (!budget?._id) throw new Error();

    const additional = service.toLowerCase().startsWith('additional:');
    const name = additional ? service.slice('additional:'.length).trim() : service;
    if (!name) throw new Error();
    const rowsKey = additional ? 'additionals' : 'expenses';
    const rows = [...(budget[rowsKey] ?? [])];
    const nameKey = additional ? 'name' : 'expense';
    const index = rows.findIndex((row) => String(row?.[nameKey] ?? '').trim().toLowerCase() === name.toLowerCase());

    // On rollback, do not change a different budget item if the approval write failed partway.
    if (direction < 0 && index < 0) throw new Error();
    if (index < 0) rows.push({ [nameKey]: name, amount: String(amount) });
    else {
      const updated = Number(rows[index]?.amount ?? 0) + amount * direction;
      if (!Number.isFinite(updated) || updated < -0.01) throw new Error();
      rows[index] = { ...rows[index], amount: String(Math.max(0, updated)) };
    }

    await budgets.updateBudget(token, { ...budget, [rowsKey]: rows, expenses: additional ? (budget.expenses ?? []) : rows, additionals: additional ? rows : (budget.additionals ?? []), tags: budget.tags ?? [] });
  } catch {
    throw new Error('BUDGET_SYNC');
  }
}

import { describe, expect, it } from 'vitest';
import { calculateBudgetSummary, calculateBudgetSummaryTotals } from '../../../../src/features/budgets/domain/budgetCalculations.js';
import { applyBudgetDraft, createBudgetDraft } from '../../../../src/features/budgets/domain/budgetDraft.js';

const budget = {
  basics: { salary: '1000', additionalIncome: '100', save: '100', cash: '200' },
  expenses: [{ expense: 'Internet', amount: '150' }],
  additionals: [{ name: 'Mercado', amount: '50' }],
  tags: [],
};

describe('budget reconciliation', () => {
  it('keeps cash unchanged when editing expenses or savings', () => {
    const draft = createBudgetDraft(budget);
    draft.expenses[0].amount = '250';
    draft.basics.save = '150';
    const updated = applyBudgetDraft(budget, draft);
    expect(updated.basics.cash).toBe('200');
    expect(calculateBudgetSummary(updated).available).toBe(450);
  });

  it('shows a deficit instead of clamping the available balance', () => {
    const updated = { ...budget, expenses: [{ expense: 'Internet', amount: '1000' }] };
    expect(calculateBudgetSummary(updated).available).toBe(-250);
  });

  it('adds cash and additional expenses across budgets', () => {
    const totals = calculateBudgetSummaryTotals([budget, budget]);
    expect(totals.cash).toBe(400);
    expect(totals.additionalExpenses).toBe(100);
    expect(totals.available).toBe(1200);
  });
});

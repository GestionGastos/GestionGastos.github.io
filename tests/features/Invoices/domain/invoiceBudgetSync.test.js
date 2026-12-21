import { beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteInvoice, updateInvoice } from '../../../../src/features/Invoices/infrastructure/invoiceRepository.js';
import { synchronizeGoalsWithBudget } from '../../../../src/features/goals/domain/synchronizeGoalsWithBudget.js';
import { deleteSynchronizedInvoice, synchronizeInvoiceBudget } from '../../../../src/features/Invoices/domain/synchronizeInvoiceBudget.js';

vi.mock('../../../../src/features/Invoices/infrastructure/invoiceRepository.js', () => ({
  deleteInvoice: vi.fn(),
  updateInvoice: vi.fn(),
}));
vi.mock('../../../../src/features/goals/domain/synchronizeGoalsWithBudget.js', () => ({
  synchronizeGoalsWithBudget: vi.fn(),
}));

beforeEach(() => {
  vi.resetAllMocks();
  synchronizeGoalsWithBudget.mockResolvedValue(undefined);
});

describe('invoice budget synchronization', () => {
  it('approves through a single server operation', async () => {
    const budget = { _id: 'budget-1' };
    updateInvoice.mockResolvedValue({ invoice: { status: 'paid' }, budget });
    await synchronizeInvoiceBudget({ _id: 'invoice-1' }, 'token', 'user-1');
    expect(updateInvoice).toHaveBeenCalledExactlyOnceWith('token', 'invoice-1', { status: 'paid' });
    expect(synchronizeGoalsWithBudget).toHaveBeenCalledExactlyOnceWith(budget, 'user-1', 'token');
  });

  it('uses the server reversal when deleting a paid invoice', async () => {
    const budget = { _id: 'budget-1' };
    deleteInvoice.mockResolvedValue({ budget });
    await deleteSynchronizedInvoice('invoice-1', 'token', 'user-1');
    expect(deleteInvoice).toHaveBeenCalledExactlyOnceWith('token', 'invoice-1');
    expect(updateInvoice).not.toHaveBeenCalled();
    expect(synchronizeGoalsWithBudget).toHaveBeenCalledExactlyOnceWith(budget, 'user-1', 'token');
  });
});

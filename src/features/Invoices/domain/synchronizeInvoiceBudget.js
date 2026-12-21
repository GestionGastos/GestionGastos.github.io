import { deleteInvoice, updateInvoice } from '../infrastructure/invoiceRepository.js';
import { synchronizeGoalsWithBudget } from '../../goals/domain/synchronizeGoalsWithBudget.js';

export async function synchronizeInvoiceBudget(invoice, token, userId) {
  try {
    const response = await updateInvoice(token, invoice._id, { status: 'paid' });
    if (response?.budget) {
      await synchronizeGoalsWithBudget(response.budget, userId, token).catch(console.error);
    }
    return response;
  } catch {
    throw new Error('BUDGET_SYNC');
  }
}

export async function deleteSynchronizedInvoice(id, token, userId) {
  const response = await deleteInvoice(token, id);
  if (response?.budget) {
    await synchronizeGoalsWithBudget(response.budget, userId, token).catch(console.error);
  }
  return response;
}

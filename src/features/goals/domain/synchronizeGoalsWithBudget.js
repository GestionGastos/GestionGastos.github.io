import { getGoals, updateGoal } from '../infrastructure/goalRepository.js';

export async function synchronizeGoalsWithBudget(budget, userId, token) {
  if (!budget?._id) return;
  const response = await getGoals(userId, token);
  const goals = (response?.goals ?? []).filter((goal) => goal.status !== 'deleted');

  for (const goal of goals) {
    let current;
    if (goal.type === 'saving') {
      current = Number(budget.basics?.save ?? budget.basics?.savings ?? 0);
    } else if (goal.type === 'budget') {
      const rows = [...(budget.expenses ?? []), ...(budget.additionals ?? [])];
      const name = String(goal.subtype ?? '').trim().toLowerCase();
      const row = rows.find((entry) => String(entry.expense ?? entry.name ?? '').trim().toLowerCase() === name);
      if (!row) continue;
      current = Number(row.amount ?? 0);
    } else {
      continue;
    }

    const target = Number(goal.value ?? 0);
    const nextStatus = target > 0 && current >= target ? 'completed' : current > 0 ? 'in_progress' : 'pending';
    if (Number(goal.current ?? 0) === current && goal.status === nextStatus) continue;
    await updateGoal(token, { ...goal, current, status: nextStatus });
  }
}

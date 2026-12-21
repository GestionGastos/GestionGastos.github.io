import { Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useAuth } from '../../auth/presentation/useAuth.js';
import * as budgetRepository from '../infrastructure/budgetRepository.js';
import * as expenseTypeRepository from '../infrastructure/expenseTypeRepository.js';
import { useI18n } from '../../../shared/i18n/I18nProvider.jsx';
import { Button } from '../../../shared/presentation/Button.jsx';
import { PublicLayout } from '../../../shared/presentation/PublicLayout.jsx';
import { BudgetEditor } from './BudgetEditor.jsx';
import { BudgetFormModal } from './BudgetFormModal.jsx';
import { sortBudgetHistory } from '../domain/budgetHistory.js';
import { synchronizeGoalsWithBudget } from '../../goals/domain/synchronizeGoalsWithBudget.js';

export function BudgetsPage() {
  const { userId } = useParams();
  const { token, user } = useAuth();
  const { t } = useI18n();
  const [ budgets, setBudgets] = useState([]);
  const [ currentBudget, setCurrentBudget] = useState(null);
  const [ isModalOpen, setIsModalOpen] = useState(false);
  const [ status, setStatus] = useState({ loading: true, error: '' });
  const [ expenseTypes, setExpenseTypes ] = useState([]);
  const [isSavingEditor, setIsSavingEditor] = useState(false);
  const [editorRevision, setEditorRevision] = useState(0);

  const effectiveUserId = userId === 'me' ? user?.id : userId;

  const loadBudgets = async () => {
    setStatus({ loading: true, error: '' });

    try {
      const [budgetsResponse, currentResponse, expenseTypesResponse] = await Promise.all([
        budgetRepository.getBudgetsByUser(effectiveUserId, token),
        budgetRepository.getCurrentBudgetByUser(effectiveUserId, token),
        expenseTypeRepository.getExpenseTypes(token)
      ]);
      const nextBudgets = sortBudgetHistory(budgetsResponse?.budgets ?? []);
      const nextCurrentBudget = currentResponse?.budget?.[0] ?? currentResponse?.budget ?? nextBudgets[0] ?? null;

      setBudgets(nextBudgets);
      setCurrentBudget(nextCurrentBudget);
      setExpenseTypes(expenseTypesResponse.expenseTypes);

      setStatus({ loading: false, error: '' });
    } catch {
      setStatus({ loading: false, error: t('budget.loadError') });
    }
  };

  useEffect(() => {
    loadBudgets();
  }, [effectiveUserId, token]);

  const submitBudget = async (budget) => {
    const response = await budgetRepository.createBudget(effectiveUserId, token, budget);
    await synchronizeGoalsWithBudget(response?.budget ?? budget, effectiveUserId, token).catch(console.error);
    await loadBudgets();
  };

  const saveBudget = async (nextBudget) => {
    const response = await budgetRepository.updateBudget(token, nextBudget);
    const savedBudget = response?.budget ?? nextBudget;
    setCurrentBudget((current) => current?._id === savedBudget._id ? savedBudget : current);
    setBudgets((current) => sortBudgetHistory(current.map((budget) => (budget._id === savedBudget._id ? savedBudget : budget))));
    await synchronizeGoalsWithBudget(savedBudget, effectiveUserId, token).catch(console.error);
    return savedBudget;
  };

  const reloadBudget = async () => {
    const response = await budgetRepository.getBudgetById(token, currentBudget._id);
    if (!response?.budget) throw new Error('Budget not found');
    setCurrentBudget(response.budget);
    setBudgets((current) => sortBudgetHistory(current.map((budget) => budget._id === response.budget._id ? response.budget : budget)));
    setEditorRevision((revision) => revision + 1);
  };

  return (
    <PublicLayout>
      <main className="dashboard module-page module-page--budgets">
        <section className="dashboard-heading">
          <div>
            <h1>{t('budget.title')}</h1>
            <p>{t('budget.subtitle')}</p>
          </div>
            <Button type="button" disabled={isSavingEditor} onClick={() => setIsModalOpen(true)} data-action="open-create-budget">
            <Plus size={18} /> {t('budget.newBudget')}
          </Button>
        </section>

        {status.error ? <p className="form-error">{status.error}</p> : null}
        {status.loading ? <p className="muted">{t('dashboard.loading')}</p> : null}

        {!status.loading ? (
          <div className="dashboard-grid">
            <aside className="panel history-panel">
              <h2>{t('budget.history')}</h2>
              {budgets.length ? (
                <div className="history-list">
                  {budgets.map((budget) => (
                    <button key={budget._id ?? `${budget.year}-${budget.month}`} type="button" disabled={isSavingEditor} onClick={() => setCurrentBudget(budget)} aria-label={`${budget.month} ${budget.year}`}>
                      <strong>{budget.month}</strong>
                      <span>{budget.year}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="muted">{t('budget.apiEmpty')}</p>
              )}
            </aside>

            <section className="dashboard-main">
              {currentBudget ? (
                <BudgetEditor key={`${currentBudget._id}-${editorRevision}`} budget={currentBudget} onSave={saveBudget} onReload={reloadBudget} onPendingChange={setIsSavingEditor} expenseTypes={expenseTypes} />
              ) : (
                <section className="empty-state">
                  <h2>{t('budget.noBudget')}</h2>
                  <Button type="button" onClick={() => setIsModalOpen(true)}>
                    {t('budget.createFirst')}
                  </Button>
                </section>
              )}
            </section>
          </div>
        ) : null}
      </main>
      {isModalOpen ? <BudgetFormModal onClose={() => setIsModalOpen(false)} onSubmit={submitBudget} expenseTypes={expenseTypes} /> : null}
    </PublicLayout>
  );
}

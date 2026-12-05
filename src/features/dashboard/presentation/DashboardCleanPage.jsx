import {
  Plus,
  ReceiptText,
  TrendingUp,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { Button } from '../../../shared/presentation/Button.jsx';
import { PublicLayout } from '../../../shared/presentation/PublicLayout.jsx';
import { useEffect, useState } from 'react';
import { useAuth } from '../../auth/presentation/useAuth.js';
import { calculateBudgetSummary, calculateBudgetSummaryTotals } from '../../budgets/domain/budgetCalculations.js';
import { useI18n } from '../../../shared/i18n/I18nProvider.jsx';
import * as budgetRepository from '../../budgets/infrastructure/budgetRepository.js';
import { DashboardChart } from './DashboardChart.jsx';
import { formatCurrency } from '../../../shared/i18n/currency.js';

export function DashboardCleanPage() {
  const { userId } = useParams();
  const { t } = useI18n();
  const { token, user } = useAuth();
  const [ budgets, setBudgets ] = useState();
  const [ status, setStatus ] = useState({ loading: true, error: '' });
  const [ totals, setTotals ] = useState({ income: 0, savings: 0, fixedExpenses: 0, additionalExpenses: 0, available: 0 });
  const [ chart, setChart ] = useState([]);

  const effectiveUserId = userId === 'me' ? user?.id : userId;

  const loadBudgets = async () => {
    setStatus({ loading: true, error: '' });

    try {
      const [budgetsResponse] = await Promise.all([
        budgetRepository.getBudgetsByUser(effectiveUserId, token),
      ]);
      const nextBudgets = budgetsResponse?.budgets ?? [];

      const charts = nextBudgets.map((budget) => {
        const total = calculateBudgetSummary(budget)
        return {
          month: budget.month,
          income: total.income,
          expenses: total.fixedExpenses,
          additionals: total.additionalExpenses
        };
      })

      setChart(charts);

      const totals = calculateBudgetSummaryTotals(nextBudgets);
      setTotals(totals);

      setBudgets(nextBudgets);
      setStatus({ loading: false, error: '' });
    } catch(e) {
      setStatus({ loading: false, error: t('budget.loadError') });
    }
  };

  useEffect(() => {
    loadBudgets();
  }, [effectiveUserId, token]);

  return (
    <PublicLayout>
      <main className="finance-dashboard">
        <section className="finance-dashboard__hero">
          <img
            src="https://lh3.googleusercontent.com/aida-public/AB6AXuDul_-JfBOqqU_mYvUmpotut4u_cIi-XaYWJ_licGTR7ZZWFxb6n6odFBIJcaryxuEAonYJlFJbDFkIDVNyiE80nP-Dt71Bjv-PXglJ1pLX2TOx-A3gtppZrvPvTSYDiTDC-yxYaMa_adiEnQ0E7MIByZo_xEM-MyzOpW5rEYqaCafigIPbhEw2jtbS77Kjdfj9DN8YLqMG13bavUm9_LPtJmdKpTQuViI4aMSYQz_-Z-TcvS5yMFg4gjytgivUYxz9LfDPqPhkOxKR"
            alt="Ciudad moderna al atardecer"
          />
          <div className="finance-dashboard__hero-overlay" />
          <div className="finance-dashboard__hero-content">
            <h1>{t('dashboard.title')}</h1>
            <p>{t('dashboard.subtitle')}</p>
            <Button as={Link} to={`/app/users/${userId}/budgets`} variant="secondary">
              <Plus size={18} /> {t('budget.newBudget')}
            </Button>
          </div>
        </section>

        <div className="finance-dashboard__grid">
          <div className="finance-dashboard__main-column">
            {status.error !== '' && <p role="alert">{status.error}</p>}
            {status.loading && <p role="status">{t('dashboard.loading')}</p>}
            {!status.loading && 
              <section className="finance-card finance-overview">
                <div className="finance-card__heading">
                  <h2>{t('dashboard.overview')}</h2>
                  <div className="finance-legend">
                    <span><i className="finance-legend__dot finance-legend__dot--income" /> {t('dashboard.income')}</span>
                    <span><i className="finance-legend__dot finance-legend__dot--expense" /> {t('dashboard.expenses')}</span>
                  </div>
                </div>
                <div className="finance-chart" aria-label={t('dashboard.chartAccessible')}>
                  {/*chart.map(([day, income, expenses]) => (
                    <div className="finance-chart__day" key={day}>
                      <div className="finance-chart__bars">
                        <span className="finance-chart__bar finance-chart__bar--income" style={{ height: `${income}%` }} />
                        <span className="finance-chart__bar finance-chart__bar--expense" style={{ height: `${expenses}%` }} />
                      </div>
                      <small>{day}</small>
                    </div>
                  ))*/}
                  <DashboardChart monthlyBudget={chart} />
                </div>
                <div className="finance-summary-widgets">
                  <SummaryWidget icon={<TrendingUp size={22} />} label={t('dashboard.totalIncome')} value={formatCurrency(totals.income)} tone="income" />
                  <SummaryWidget icon={<ReceiptText size={22} />} label={t('dashboard.totalExpenses')} value={formatCurrency(totals.fixedExpenses + totals.additionalExpenses)} tone="expense" />
                </div>
              </section>
            }
            <section className="finance-budgets">
              <div className="finance-section-heading"><h2>{t('dashboard.budgetsTitle')}</h2><Link to={`/app/users/${userId}/budgets`}>{t('dashboard.viewAll')}</Link></div>
              {budgets?.length ? <div className="finance-budget-cards">{budgets.map((budget) => {
                const summary = calculateBudgetSummary(budget);
                const totalExpenses = summary.fixedExpenses + summary.additionalExpenses;
                const progress = summary.income > 0 ? Math.min(100, Math.round(totalExpenses / summary.income * 100)) : 0;
                return <BudgetCard key={budget._id ?? `${budget.year}-${budget.month}`} title={`${budget.month} ${budget.year}`} description={t('dashboard.budgetPeriod')} spent={formatCurrency(totalExpenses)} total={formatCurrency(summary.income)} progress={progress} t={t} />;
              })}</div> : <p className="suite-empty-state">{t('budgets.empty')}</p>}
            </section>
          </div>

          <aside className="finance-dashboard__sidebar">
            <section className="finance-health">
              <h2>{t('dashboard.health')}</h2>
              <div className="finance-health__score"><strong>{totals.income > 0 ? Math.round(Math.max(0, Math.min(100, totals.available / totals.income * 100))) : 0}%</strong><div><b>{t('dashboard.onTrack')}</b><p>{t('dashboard.healthDescription')}</p></div></div>
              <hr />
              <p className="finance-health__label">{t('dashboard.monthlySummary')}</p>
              <p>{t('dashboard.remaining')}: {formatCurrency(totals.available)}</p>
            </section>
            <section className="finance-card finance-transactions">
              <h2>{t('dashboard.recentTransactions')}</h2>
              <p className="suite-empty-state">{t('dashboard.emptyTransactions')}</p>
            </section>
          </aside>
        </div>
      </main>
    </PublicLayout>
  );
}

function SummaryWidget({ icon, label, value, tone }) {
  return <article className={`finance-summary-widget finance-summary-widget--${tone}`}><span>{icon}</span><div><small>{label}</small><strong>{value}</strong></div></article>;
}

function BudgetCard({ title, description, spent, total, progress, t }) {
  return <article className="finance-budget-card"><div className="finance-budget-card__top"><span className="finance-budget-card__icon"><ReceiptText size={22} /></span><span className="finance-budget-card__status">{t('dashboard.budgetPeriod')}</span></div><h3>{title}</h3><p>{description}</p><div className="finance-budget-card__amount"><span>{spent} {t('dashboard.spent')}</span><small>{t('dashboard.of')} {total}</small></div><div className="finance-progress"><span style={{ width: `${progress}%` }} /></div></article>;
}

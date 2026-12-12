import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Banknote,
  CalendarDays,
  Check,
  ChevronDown,
  CirclePlus,
  Clock3,
  Download,
  FileCheck2,
  FileText,
  Filter,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { PublicLayout } from '../../../shared/presentation/PublicLayout.jsx';
import { useAuth } from '../../auth/presentation/useAuth.js';
import { useI18n } from '../../../shared/i18n/I18nProvider.jsx';
import { formatCurrency } from '../../../shared/i18n/currency.js';
import { useParams } from 'react-router-dom';
import * as budgetRepository from '../../budgets/infrastructure/budgetRepository.js';
import { createServiceItem, listServiceItems, updateServiceItem } from '../infrastructure/serviceRepository.js';

const accountStatuses = ['all', 'draft', 'pending', 'collected', 'overdue'];
const emptyService = () => ({ description: '', period: '', amount: '' });

export function CollectionAccountsPage() {
  const { userId } = useParams();
  const { t, locale } = useI18n();
  const { token, user } = useAuth();
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [period, setPeriod] = useState('all');
  const [clientFilter, setClientFilter] = useState('all');
  const [template, setTemplate] = useState('honorarios');
  const [services, setServices] = useState([emptyService()]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const records = await listServiceItems('receivables', token);
      setAccounts(records);
      setError('');
    } catch {
      setError(t('receivable.loadError'));
    } finally {
      setLoading(false);
    }
  }, [token, t]);

  useEffect(() => {
    load();
  }, [load]);

  const totals = useMemo(() => summarizeAccounts(accounts), [accounts]);
  const clients = useMemo(() => [...new Set(accounts.map((account) => account.details?.client?.name || account.name).filter(Boolean))], [accounts]);
  const visibleAccounts = useMemo(() => accounts.filter((account) => {
    const status = getDisplayStatus(account);
    const client = account.details?.client?.name || account.name || '';
    const number = account.details?.number || '';
    const description = account.details?.deliverables?.map((item) => item.description).join(' ') || account.service || '';
    const matchesStatus = filter === 'all' || status === filter;
    const matchesClient = clientFilter === 'all' || client === clientFilter;
    const matchesSearch = !search.trim() || `${number} ${client} ${account.details?.client?.nit ?? ''} ${description}`.toLowerCase().includes(search.trim().toLowerCase());
    const matchesPeriod = period === 'all' || accountPeriod(account) === period;
    return matchesStatus && matchesClient && matchesSearch && matchesPeriod;
  }), [accounts, filter, clientFilter, search, period]);

  const openForm = () => {
    setError('');
    setNotice('');
    setTemplate('honorarios');
    setServices([emptyService()]);
    setFormOpen(true);
  };

  const submit = async (event, status) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    const items = services
      .map((item) => ({
        description: item.description.trim(),
        period: item.period.trim(),
        amount: Number(item.amount) || 0,
      }))
      .filter((item) => item.description || item.period || item.amount > 0);
    const grossAmount = items.reduce((sum, item) => sum + item.amount, 0);
    const sourceRate = Number(values.sourceRate) || 0;
    const icaRate = Number(values.icaRate) || 0;
    const sourceRetention = grossAmount * sourceRate / 100;
    const icaRetention = grossAmount * icaRate / 1000;
    const totalRetentions = sourceRetention + icaRetention;
    const netAmount = Math.max(0, grossAmount - totalRetentions);
    const details = {
      template,
      number: String(values.number).trim(),
      issueDate: values.issueDate,
      issuer: {
        name: String(values.issuerName).trim(),
        identification: String(values.issuerIdentification).trim(),
        phone: String(values.issuerPhone).trim(),
        address: String(values.issuerAddress).trim(),
        pilaAttached: values.pilaAttached === 'on',
        pilaNumber: String(values.pilaNumber ?? '').trim(),
        pilaPeriod: String(values.pilaPeriod ?? '').trim(),
      },
      client: {
        name: String(values.clientName).trim(),
        nit: String(values.clientNit).trim(),
        representative: String(values.clientRepresentative).trim(),
        email: String(values.clientEmail).trim(),
        contract: String(values.clientContract).trim(),
      },
      deliverables: items,
      retentions: {
        sourceRate,
        sourceAmount: sourceRetention,
        icaRate,
        icaAmount: icaRetention,
        total: totalRetentions,
      },
      payment: {
        bank: String(values.bank).trim(),
        account: String(values.bankAccount).trim(),
        transferKey: String(values.transferKey).trim(),
      },
      legal: {
        declaration: values.declaration === 'on',
        regime: 'simplified',
      },
      grossAmount,
      netAmount,
      incomeKind: 'additional',
      createdAt: new Date().toISOString(),
    };
    const account = {
      name: details.client.name,
      amount: netAmount,
      service: `additional:${items.map((item) => item.description).join(', ') || t('receivable.service')}`,
      dueDate: values.dueDate || undefined,
      status,
      details,
    };

    try {
      const response = await createServiceItem('receivables', token, account);
      const saved = response?.account ?? account;
      setAccounts((current) => [saved, ...current.filter((item) => item._id !== saved._id)]);
      setNotice(t(status === 'draft' ? 'receivable.draftSaved' : 'receivable.created'));
      setFormOpen(false);
    } catch {
      setError(t('receivable.actionError'));
    } finally {
      setSaving(false);
    }
  };

  const syncToBudget = async (account) => {
    setSaving(true);
    setError('');
    try {
      let response = await budgetRepository.getCurrentBudgetByUser(user?.id, token);
      let budget = Array.isArray(response?.budget) ? response.budget[0] : response?.budget;
      if (!budget?._id) {
        const now = new Date();
        const months = locale === 'en'
          ? ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
          : ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
        const draft = {
          order: String(now.getMonth() + 1),
          year: String(now.getFullYear()),
          month: months[now.getMonth()],
          basics: { salary: '0', save: '0', additionalIncome: '0', cash: '0' },
          expenses: [],
          additionals: [],
          tags: [],
        };
        response = await budgetRepository.createBudget(user?.id, token, draft);
        budget = response?.budget;
      }
      if (!budget?._id) throw new Error('BUDGET');
      const basics = { salary: '0', save: '0', additionalIncome: '0', cash: '0', ...budget.basics };
      const incomeField = account.details?.incomeKind === 'salary' || account.service.startsWith('salary:')
        ? 'salary'
        : 'additionalIncome';
      basics[incomeField] = String(Number(basics[incomeField] || 0) + Number(account.amount));
      await budgetRepository.updateBudget(token, {
        ...budget,
        basics,
        expenses: budget.expenses ?? [],
        additionals: budget.additionals ?? [],
        tags: budget.tags ?? [],
      });
      const updated = await updateServiceItem('receivables', token, account._id, {
        ...account,
        status: 'collected',
        collectedAt: new Date().toISOString(),
      });
      const saved = updated?.account ?? { ...account, status: 'collected' };
      setAccounts((current) => current.map((item) => item._id === account._id ? saved : item));
      setNotice(t('receivable.synced'));
    } catch {
      setError(t('receivable.syncError'));
    } finally {
      setSaving(false);
    }
  };

  const setStatus = async (account, status) => {
    setSaving(true);
    try {
      const updated = await updateServiceItem('receivables', token, account._id, {
        ...account,
        status,
        ...(status === 'collected' ? { collectedAt: new Date().toISOString() } : {}),
      });
      setAccounts((current) => current.map((item) => item._id === account._id
        ? updated?.account ?? { ...item, status }
        : item));
    } catch {
      setError(t('receivable.actionError'));
    } finally {
      setSaving(false);
    }
  };

  const exportAccounts = () => {
    const header = [t('receivable.number'), t('receivable.client'), t('receivable.service'), t('receivable.gross'), t('receivable.retention'), t('receivable.net'), t('receivable.status')];
    const rows = visibleAccounts.map((account) => [
      account.details?.number ?? '',
      account.details?.client?.name ?? account.name,
      account.details?.deliverables?.map((item) => item.description).join('; ') ?? account.service,
      account.details?.grossAmount ?? account.amount,
      account.details?.retentions?.total ?? 0,
      account.amount,
      getDisplayStatus(account),
    ]);
    const csv = [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'cuentas-de-cobro.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const updateService = (index, key, value) => {
    setServices((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, [key]: value } : item));
  };

  const addService = () => setServices((current) => [...current, emptyService()]);
  const removeService = (index) => setServices((current) => current.length > 1 ? current.filter((_, itemIndex) => itemIndex !== index) : current);

  return (
    <PublicLayout>
      <main className={`suite-page receivables-page${formOpen ? ' receivables-page--form' : ''}`}>
        {formOpen ? (
          <CollectionAccountForm
            accounts={accounts}
            locale={locale}
            saving={saving}
            services={services}
            template={template}
            updateService={updateService}
            addService={addService}
            removeService={removeService}
            setTemplate={setTemplate}
            onSubmit={submit}
            onCancel={() => setFormOpen(false)}
          />
        ) : (
          <CollectionAccountsDashboard
            accounts={accounts}
            clients={clients}
            error={error}
            filter={filter}
            loading={loading}
            notice={notice}
            period={period}
            search={search}
            saving={saving}
            clientFilter={clientFilter}
            userId={userId}
            totals={totals}
            visibleAccounts={visibleAccounts}
            onExport={exportAccounts}
            onFilter={setFilter}
            onNew={openForm}
            onPeriod={setPeriod}
            onSearch={setSearch}
            onClientFilter={setClientFilter}
            onRefresh={load}
            onStatus={setStatus}
            onSync={syncToBudget}
            t={t}
          />
        )}
      </main>
    </PublicLayout>
  );
}

function CollectionAccountsDashboard({
  accounts,
  clients,
  error,
  filter,
  loading,
  notice,
  period,
  search,
  saving,
  clientFilter,
  userId,
  totals,
  visibleAccounts,
  onExport,
  onFilter,
  onNew,
  onPeriod,
  onSearch,
  onClientFilter,
  onRefresh,
  onStatus,
  onSync,
  t,
}) {
  return (
    <>
      <header className="receivable-header">
        <div>
          <p className="suite-eyebrow"><span />{t('receivable.eyebrow')}</p>
          <h1>{t('receivable.title')}</h1>
          <p>{t('receivable.subtitle')}</p>
          <div className="receivable-header__badges">
            <span><i />{t('receivable.regime')}</span>
            <span><Check size={13} />{t('receivable.fintrackActive')}</span>
          </div>
        </div>
        <div className="receivable-header__actions">
          <button type="button" className="suite-button suite-button--secondary" onClick={onExport}>
            <Download size={16} />{t('receivable.export')}
          </button>
          <button type="button" className="suite-button suite-button--primary" onClick={onNew}>
            <CirclePlus size={17} />{t('receivable.new')}
          </button>
        </div>
      </header>

      {notice ? <p className="suite-notice" role="status">{notice}</p> : null}
      {error ? <p className="form-feedback form-feedback--error" role="alert">{error}</p> : null}

      <section className="receivable-metrics">
        <MetricCard icon={<Banknote size={20} />} label={t('receivable.collectedTotal')} value={formatCurrency(totals.collected)} detail={`${totals.collectedCount} ${t('receivable.accounts')}`} tone="green" />
        <MetricCard icon={<Clock3 size={20} />} label={t('receivable.pendingTotal')} value={formatCurrency(totals.pending)} detail={`${totals.pendingCount} ${t('receivable.pendingLabel')}`} />
        <MetricCard icon={<FileCheck2 size={20} />} label={t('receivable.withholdings')} value={formatCurrency(totals.withholdings)} detail={t('receivable.taxEstimated')} tone="orange" />
        <MetricCard icon={<CalendarDays size={20} />} label={t('receivable.paymentCycle')} value={totals.averageCycle === null ? '—' : `${totals.averageCycle} ${t('receivable.days')}`} detail={t('receivable.paymentCycleDetail')} />
      </section>

      <section className="receivable-sync-banner">
        <span><Banknote size={22} /></span>
        <div>
          <div className="receivable-sync-banner__title"><h2>{t('receivable.reconciliationTitle')}</h2><b>{t('receivable.automatic')}</b></div>
          <p>{t('receivable.reconciliationHelp')}</p>
        </div>
        <a href={`/app/users/${userId}/budgets`}>{t('receivable.budgetRules')}<ArrowRight size={15} /></a>
      </section>

      <section className="receivable-list-panel">
        <div className="receivable-filter-tabs" role="tablist" aria-label={t('receivable.filterByStatus')}>
          {accountStatuses.map((status) => (
            <button key={status} type="button" role="tab" aria-selected={filter === status} onClick={() => onFilter(status)}>
              {t(`receivable.filters.${status}`)}
              <span>{status === 'all' ? accounts.length : accounts.filter((item) => getDisplayStatus(item) === status).length}</span>
            </button>
          ))}
        </div>
        <div className="receivable-filters">
          <label><CalendarDays size={14} /><select aria-label={t('receivable.period')} value={period} onChange={(event) => onPeriod(event.target.value)}><option value="all">{t('receivable.allPeriods')}</option>{getPeriods(accounts).map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select><ChevronDown size={14} /></label>
          <label><select aria-label={t('receivable.clientFilter')} value={clientFilter} onChange={(event) => onClientFilter(event.target.value)}><option value="all">{t('receivable.allClients')}</option>{clients.map((client) => <option key={client} value={client}>{client}</option>)}</select><ChevronDown size={14} /></label>
          <button type="button" className="suite-button suite-button--secondary" onClick={onRefresh} disabled={loading}><RefreshCw size={14} />{t('receivable.refresh')}</button>
        </div>
        <div className="receivable-search-row">
          <label><Search size={16} /><input value={search} onChange={(event) => onSearch(event.target.value)} placeholder={t('receivable.search')} /></label>
          <button type="button" className="suite-button suite-button--secondary"><Filter size={14} />{t('receivable.advancedFilters')}</button>
        </div>
        {loading ? <p role="status">{t('goal.loading')}</p> : !visibleAccounts.length ? <p className="suite-empty-state">{t('receivable.empty')}</p> : (
          <div className="receivable-table-scroll">
            <table className="receivable-table">
              <thead><tr><th>{t('receivable.number')}</th><th>{t('receivable.issueDue')}</th><th>{t('receivable.client')}</th><th>{t('receivable.service')}</th><th>{t('receivable.gross')}</th><th>{t('receivable.retention')}</th><th>{t('receivable.net')}</th><th>{t('receivable.status')}</th><th>{t('common.actions')}</th></tr></thead>
              <tbody>
                {visibleAccounts.map((account) => <AccountRow key={account._id} account={account} saving={saving} onStatus={onStatus} onSync={onSync} t={t} />)}
              </tbody>
              <tfoot><tr><td colSpan="9">{t('receivable.showingCount', { shown: visibleAccounts.length, total: accounts.length })}</td></tr></tfoot>
            </table>
          </div>
        )}
      </section>

      <section className="receivable-lower-grid">
        <article className="receivable-info-card">
          <div><ShieldCheck size={18} /><h2>{t('receivable.legalTitle')}</h2></div>
          <p>{t('receivable.legalText')}</p>
          <small>{t('receivable.legalFootnote')}</small>
        </article>
        <article className="receivable-info-card receivable-info-card--tax">
          <div><Sparkles size={18} /><h2>{t('receivable.taxSummary')}</h2></div>
          <p><span>{t('receivable.sourceRetention')}</span><strong>{formatCurrency(totals.sourceRetention)}</strong></p>
          <p><span>{t('receivable.icaRetention')}</span><strong>{formatCurrency(totals.icaRetention)}</strong></p>
        </article>
        <article className="receivable-info-card">
          <small>{t('receivable.templateLabel')}</small>
          <h2>{t('receivable.templateDefault')}</h2>
          <p>{t('receivable.templateDescription')}</p>
          <button type="button" className="suite-button suite-button--secondary" onClick={onNew}><Plus size={14} />{t('receivable.createWithTemplate')}</button>
        </article>
      </section>
    </>
  );
}

function AccountRow({ account, saving, onStatus, onSync, t }) {
  const details = account.details ?? {};
  const status = getDisplayStatus(account);
  const client = details.client?.name || account.name;
  const deliverables = details.deliverables ?? [];
  const gross = Number(details.grossAmount ?? account.amount ?? 0);
  const retention = Number(details.retentions?.total ?? 0);
  return (
    <tr>
      <td><strong>{details.number || '—'}</strong><small>{details.template ? t(`receivable.templates.${details.template}`) : t('receivable.collectionAccount')}</small></td>
      <td>{formatDate(details.issueDate)}<small>{t('receivable.dueShort')}: {formatDate(account.dueDate)}</small></td>
      <td><strong>{client}</strong><small>{details.client?.nit ? `NIT: ${details.client.nit}` : ''}</small></td>
      <td>{deliverables.map((item) => item.description).filter(Boolean).join(', ') || account.service?.split(':').slice(1).join(':') || '—'}</td>
      <td>{formatCurrency(gross)}</td>
      <td className="receivable-amount-negative">-{formatCurrency(retention)}</td>
      <td className="receivable-amount-net">{formatCurrency(account.amount)}</td>
      <td>
        <span className={`receivable-status receivable-status--${status}`}>{t(`receivable.filters.${status}`)}</span>
        {status === 'overdue' ? <small className="receivable-overdue-detail">{t('receivable.overdue')}</small> : null}
      </td>
      <td>
        <div className="receivable-row-actions">
          <select aria-label={`${t('receivable.status')} ${details.number || client}`} disabled={saving || account.status === 'collected'} value={account.status || 'pending'} onChange={(event) => onStatus(account, event.target.value)}>
            <option value="draft">{t('receivable.filters.draft')}</option>
            <option value="pending">{t('receivable.filters.pending')}</option>
            <option value="next">{t('receivable.next')}</option>
            <option value="collected">{t('receivable.filters.collected')}</option>
          </select>
          {account.status !== 'collected' ? <button type="button" className="receivable-sync-button" disabled={saving || account.status === 'draft'} onClick={() => onSync(account)}>{t('receivable.sync')}</button> : null}
        </div>
      </td>
    </tr>
  );
}

function CollectionAccountForm({ accounts, locale, saving, services, template, updateService, addService, removeService, setTemplate, onSubmit, onCancel }) {
  const { t } = useI18n();
  const today = new Date().toISOString().slice(0, 10);
  const accountNumber = nextAccountNumber(accounts);
  const templateRates = template === 'honorarios' ? { source: '10', ica: '9.66' } : { source: template === 'consultoria' ? '11' : '0', ica: '6.9' };
  const [sourceRate, setSourceRate] = useState(templateRates.source);
  const [icaRate, setIcaRate] = useState(templateRates.ica);
  const [formValues, setFormValues] = useState({});
  useEffect(() => {
    setSourceRate(templateRates.source);
    setIcaRate(templateRates.ica);
  }, [template]);

  const amount = services.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const sourceValue = amount * Number(sourceRate || 0) / 100;
  const icaValue = amount * Number(icaRate || 0) / 1000;
  const net = Math.max(0, amount - sourceValue - icaValue);
  const currency = (value) => formatCurrency(value);
  const dateText = (value) => value ? new Date(`${value}T12:00:00`).toLocaleDateString(locale === 'en' ? 'en-US' : 'es-CO', { day: '2-digit', month: 'long', year: 'numeric' }) : '—';

  return (
    <>
      <header className="receivable-form-header">
        <div>
          <button type="button" className="receivable-back-button" onClick={onCancel}><ArrowLeft size={15} />{t('receivable.backToDashboard')}</button>
          <p className="receivable-form-kicker"><span />{t('receivable.formKicker')}</p>
          <div className="receivable-form-title-row"><h1>{t('receivable.newTitle')}</h1><span>{accountNumber}</span></div>
        </div>
        <div className="receivable-form-actions">
          <span><i />{t('receivable.autoSaved')}</span>
          <button type="button" className="suite-button suite-button--secondary" onClick={() => document.querySelector('#receivable-form [name="saveAs"][value="draft"]')?.click()} disabled={saving}><FileText size={15} />{t('receivable.saveDraft')}</button>
          <button type="button" className="suite-button suite-button--primary" onClick={() => document.getElementById('receivable-submit-issued')?.click()} disabled={saving}><Check size={15} />{t('receivable.issue')}</button>
        </div>
      </header>

      <div className="receivable-builder-layout">
        <form id="receivable-form" className="receivable-builder-form" onChange={(event) => {
          const { name, type, value, checked } = event.target;
          if (name) setFormValues((current) => ({ ...current, [name]: type === 'checkbox' ? checked : value }));
        }} onSubmit={(event) => onSubmit(event, event.nativeEvent.submitter?.value || 'draft')}>
          <FormSection number="1" title={t('receivable.templateTitle')} subtitle={t('receivable.templateSubtitle')}>
            <div className="receivable-template-grid">
              {['honorarios', 'consultoria', 'freelance'].map((value) => (
                <label key={value} className={`receivable-template-card${template === value ? ' is-selected' : ''}`}>
                  <input type="radio" name="template" value={value} checked={template === value} onChange={() => setTemplate(value)} />
                  <span className="receivable-template-card__icon">{value === 'honorarios' ? <FileCheck2 size={17} /> : value === 'consultoria' ? <Banknote size={17} /> : <Sparkles size={17} />}</span>
                  <strong>{t(`receivable.templates.${value}`)}</strong>
                  <small>{t(`receivable.templateDetails.${value}`)}</small>
                </label>
              ))}
            </div>
          </FormSection>

          <FormSection number="2" title={t('receivable.numberingTitle')} subtitle={t('receivable.numberingSubtitle')}>
            <div className="receivable-fields-grid">
              <Field label={t('receivable.number')}><input name="number" required defaultValue={accountNumber} /></Field>
              <Field label={t('receivable.issueDate')}><input name="issueDate" type="date" required defaultValue={today} /></Field>
              <Field label={t('receivable.dueDate')}><input name="dueDate" type="date" required defaultValue={defaultDueDate(today)} /></Field>
            </div>
          </FormSection>

          <FormSection number="3" title={t('receivable.issuerTitle')} subtitle={t('receivable.issuerSubtitle')}>
            <div className="receivable-fields-grid">
              <Field label={t('receivable.issuerName')}><input name="issuerName" autoComplete="name" required /></Field>
              <Field label={t('receivable.issuerIdentification')}><input name="issuerIdentification" required /></Field>
              <Field label={t('receivable.issuerPhone')}><input name="issuerPhone" type="tel" /></Field>
              <Field label={t('receivable.issuerAddress')}><input name="issuerAddress" /></Field>
            </div>
            <label className="receivable-check-card"><input name="pilaAttached" type="checkbox" /><span><strong>{t('receivable.pilaTitle')}</strong><small>{t('receivable.pilaHelp')}</small></span><ShieldCheck size={18} /></label>
            <div className="receivable-fields-grid">
              <Field label={t('receivable.pilaNumber')}><input name="pilaNumber" /></Field>
              <Field label={t('receivable.pilaPeriod')}><input name="pilaPeriod" placeholder={t('receivable.pilaPeriodPlaceholder')} /></Field>
            </div>
          </FormSection>

          <FormSection number="4" title={t('receivable.clientTitle')} subtitle={t('receivable.clientSubtitle')}>
            <div className="receivable-fields-grid">
              <Field label={t('receivable.clientName')} wide><input name="clientName" required /></Field>
              <Field label={t('receivable.clientNit')}><input name="clientNit" required /></Field>
              <Field label={t('receivable.representative')}><input name="clientRepresentative" /></Field>
              <Field label={t('receivable.clientEmail')}><input name="clientEmail" type="email" /></Field>
              <Field label={t('receivable.contract')}><input name="clientContract" /></Field>
            </div>
          </FormSection>

          <FormSection number="5" title={t('receivable.deliverablesTitle')} subtitle={t('receivable.deliverablesSubtitle')} action={<button className="receivable-add-link" type="button" onClick={addService}><CirclePlus size={14} />{t('receivable.addDeliverable')}</button>}>
            <div className="receivable-deliverables">
              {services.map((item, index) => (
                <div className="receivable-deliverable" key={index}>
                  <Field label={t('receivable.deliverableDescription')}><textarea rows="3" value={item.description} onChange={(event) => updateService(index, 'description', event.target.value)} required /></Field>
                  <Field label={t('receivable.executionPeriod')}><input value={item.period} onChange={(event) => updateService(index, 'period', event.target.value)} /></Field>
                  <Field label={t('receivable.deliverableAmount')}><input type="number" min="0.01" step="0.01" value={item.amount} onChange={(event) => updateService(index, 'amount', event.target.value)} required /></Field>
                  {services.length > 1 ? <button className="receivable-remove-line" type="button" onClick={() => removeService(index)} aria-label={t('receivable.removeDeliverable')}>×</button> : null}
                </div>
              ))}
            </div>
          </FormSection>

          <FormSection number="6" title={t('receivable.taxAndPaymentTitle')} subtitle={t('receivable.taxAndPaymentSubtitle')}>
            <div className="receivable-tax-grid">
              <article><strong>{t('receivable.sourceRetention')}</strong><small>{t('receivable.sourceRetentionHelp')}</small><select name="sourceRate" value={sourceRate} onChange={(event) => setSourceRate(event.target.value)}><option value="10">{t('receivable.sourceTen')}</option><option value="11">{t('receivable.sourceEleven')}</option><option value="0">{t('receivable.noRetention')}</option></select></article>
              <article><strong>{t('receivable.icaRetention')}</strong><small>{t('receivable.icaRetentionHelp')}</small><select name="icaRate" value={icaRate} onChange={(event) => setIcaRate(event.target.value)}><option value="9.66">{t('receivable.icaBogota')}</option><option value="6.9">{t('receivable.icaReduced')}</option><option value="0">{t('receivable.noRetention')}</option></select></article>
            </div>
            <div className="receivable-fields-grid">
              <Field label={t('receivable.bank')}><input name="bank" /></Field>
              <Field label={t('receivable.bankAccount')}><input name="bankAccount" /></Field>
              <Field label={t('receivable.transferKey')}><input name="transferKey" /></Field>
            </div>
          </FormSection>

          <FormSection number="7" title={t('receivable.declarationTitle')} subtitle={t('receivable.declarationSubtitle')}>
            <label className="receivable-declaration"><input name="declaration" type="checkbox" required /><span>{t('receivable.declarationText')}</span></label>
          </FormSection>

          <div className="receivable-form-footer">
            <span><ShieldCheck size={15} />{t('receivable.secureStorage')}</span>
            <button type="button" className="suite-button suite-button--secondary" onClick={onCancel}>{t('common.cancel')}</button>
          <button type="submit" name="saveAs" value="draft" formNoValidate className="suite-button suite-button--secondary" disabled={saving}>{t('receivable.saveDraft')}</button>
            <button id="receivable-submit-issued" type="submit" name="saveAs" value="pending" className="suite-button suite-button--primary" disabled={saving}>{t('receivable.issueAndFile')}</button>
          </div>
        </form>

        <aside className="receivable-preview-column">
          <div className="receivable-preview-toolbar"><span><i />{t('receivable.livePreview')}</span><button type="button" onClick={() => window.print()} aria-label={t('receivable.print')}><Download size={15} /></button></div>
          <div className="receivable-document">
            <div className="receivable-document__top"><span>{t('receivable.freelanceCertificate')}</span><small>{t('receivable.cityAndDate')}: {dateText(today)}</small></div>
            <h2>{t('receivable.documentTitle')}</h2>
            <strong className="receivable-document__number">N° {formValue('number') || accountNumber}</strong>
            <div className="receivable-document__parties">
              <section><small>{t('receivable.payee')}</small><b>{formValue('issuerName')}</b><span>{formValue('issuerIdentification')}</span><span>{formValue('issuerAddress')}</span><span>{formValue('issuerPhone')}</span></section>
              <section><small>{t('receivable.debtor')}</small><b>{formValue('clientName')}</b><span>{formValue('clientNit')}</span><span>{formValue('clientRepresentative')}</span><span>{formValue('clientEmail')}</span></section>
            </div>
            {formValue('pilaAttached') ? <p className="receivable-document__pila"><Check size={13} />{t('receivable.pilaPaid')} {formValue('pilaNumber')}</p> : null}
            <p className="receivable-document__intro">{t('receivable.documentIntro')}</p>
            <div className="receivable-document__items"><div><b>{t('receivable.deliverableDescription')}</b><b>{t('receivable.deliverableAmount')}</b></div>
              {services.map((item, index) => <div key={index}><span>{item.description || t('receivable.previewDeliverable')}<small>{item.period}</small></span><strong>{currency(Number(item.amount) || 0)}</strong></div>)}
            </div>
            <div className="receivable-document__totals">
              <p><span>{t('receivable.grossTotal')}</span><b>{currency(amount)}</b></p>
              <p><span>{t('receivable.sourceRetention')} ({sourceRate}%)</span><b>-{currency(sourceValue)}</b></p>
              <p><span>{t('receivable.icaRetention')} ({icaRate}‰)</span><b>-{currency(icaValue)}</b></p>
              <p className="receivable-document__net"><strong>{t('receivable.netToReceive')}</strong><strong>{currency(net)}</strong></p>
            </div>
            <p className="receivable-document__words">{t('receivable.amountWordsHelp')}</p>
            <div className="receivable-document__payment"><b>{t('receivable.paymentInstructions')}</b><span>{t('receivable.bank')}: {formValue('bank') || '—'}</span><span>{t('receivable.bankAccount')}: {formValue('bankAccount') || '—'}</span><span>{t('receivable.transferKey')}: {formValue('transferKey') || '—'}</span></div>
            <p className="receivable-document__legal">{t('receivable.legalDeclaration')}</p>
            <div className="receivable-document__signature"><b>{formValue('issuerName') || t('receivable.signatureName')}</b><span>{t('receivable.independentProvider')}</span></div>
          </div>
        </aside>
      </div>
    </>
  );

  function formValue(name) { return formValues[name] ?? ''; }
}

function FormSection({ number, title, subtitle, action, children }) {
  return (
    <section className="receivable-form-section">
      <header><span>{number}</span><div><h2>{title}</h2><p>{subtitle}</p></div>{action}</header>
      {children}
    </section>
  );
}

function Field({ label, wide = false, children }) {
  return <label className={`receivable-field${wide ? ' receivable-field--wide' : ''}`}><span>{label}</span>{children}</label>;
}

function MetricCard({ icon, label, value, detail, tone = 'blue' }) {
  return <article className={`receivable-metric-card receivable-metric-card--${tone}`}><span>{icon}</span><small>{label}</small><strong>{value}</strong><p>{detail}</p></article>;
}

function summarizeAccounts(accounts) {
  const now = new Date();
  const thisMonth = accounts.filter((account) => {
    const date = new Date(account.details?.issueDate || account.createdAt || account.dueDate);
    return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
  });
  const collected = thisMonth.filter((account) => account.status === 'collected');
  const pending = accounts.filter((account) => getDisplayStatus(account) === 'pending' || getDisplayStatus(account) === 'overdue');
  const cycles = collected.map((account) => {
    const start = new Date(account.details?.issueDate || account.createdAt);
    const end = new Date(account.collectedAt || account.updatedAt);
    const days = Math.round((end - start) / 86400000);
    return Number.isFinite(days) && days >= 0 ? days : null;
  }).filter((days) => days !== null);
  return {
    collected: collected.reduce((sum, account) => sum + Number(account.amount || 0), 0),
    collectedCount: collected.length,
    pending: pending.reduce((sum, account) => sum + Number(account.amount || 0), 0),
    pendingCount: pending.length,
    withholdings: thisMonth.reduce((sum, account) => sum + Number(account.details?.retentions?.total || 0), 0),
    sourceRetention: thisMonth.reduce((sum, account) => sum + Number(account.details?.retentions?.sourceAmount || 0), 0),
    icaRetention: thisMonth.reduce((sum, account) => sum + Number(account.details?.retentions?.icaAmount || 0), 0),
    averageCycle: cycles.length ? Math.round(cycles.reduce((sum, days) => sum + days, 0) / cycles.length) : null,
  };
}

function getDisplayStatus(account) {
  if (account.status === 'draft') return 'draft';
  if (account.status === 'collected') return 'collected';
  if (account.dueDate && new Date(account.dueDate).setHours(23, 59, 59, 999) < Date.now()) return 'overdue';
  return account.status === 'next' ? 'pending' : 'pending';
}

function getPeriods(accounts) {
  const values = [...new Set(accounts.map(accountPeriod).filter(Boolean))].sort().reverse();
  return values.map((value) => {
    const [year, month] = value.split('-').map(Number);
    return { value, label: new Date(year, month - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) };
  });
}

function accountPeriod(account) {
  const date = new Date(account.details?.issueDate || account.createdAt || account.dueDate);
  return Number.isNaN(date.getTime()) ? '' : `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function formatDate(value) {
  return value ? new Date(value).toLocaleDateString() : '—';
}

function nextAccountNumber(accounts) {
  const year = new Date().getFullYear();
  const current = accounts
    .map((account) => Number(String(account.details?.number ?? '').match(/-(\d+)$/)?.[1] ?? 0))
    .filter(Number.isFinite);
  const next = Math.max(0, ...current) + 1;
  return `CC-${year}-${String(next).padStart(3, '0')}`;
}

function defaultDueDate(issueDate) {
  const date = new Date(`${issueDate}T12:00:00`);
  date.setDate(date.getDate() + 30);
  return date.toISOString().slice(0, 10);
}

function csvCell(value) {
  const string = String(value ?? '');
  return `"${string.replaceAll('"', '""')}"`;
}

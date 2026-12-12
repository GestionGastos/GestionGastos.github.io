import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Download, FileText, PlusCircle, Search, Trash2 } from 'lucide-react';
import { useAuth } from '../../auth/presentation/useAuth.js';
import { synchronizeInvoiceBudget } from '../domain/synchronizeInvoiceBudget.js';
import { parseInvoiceAmount } from '../domain/invoiceAmount.js';
import { getExpenseTypes } from '../../budgets/infrastructure/expenseTypeRepository.js';
import { useI18n } from '../../../shared/i18n/I18nProvider.jsx';
import { formatCurrency } from '../../../shared/i18n/currency.js';
import { PublicLayout } from '../../../shared/presentation/PublicLayout.jsx';
import { createInvoice, deleteInvoice, downloadInvoiceExport, listInvoices, updateInvoice } from '../infrastructure/invoiceRepository.js';

export function InvoiceManagerPage() {
  const { t } = useI18n();
  const { token, user } = useAuth();
  const [invoices, setInvoices] = useState([]);
  const [expenseTypes, setExpenseTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [additionalSelected, setAdditionalSelected] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [rows, types] = await Promise.all([listInvoices(token), getExpenseTypes(token)]);
      setInvoices(rows);
      setExpenseTypes(types?.expenseTypes ?? []);
      setError('');
    } catch { setError(t('invoice.loadError')); }
    finally { setLoading(false); }
  }, [token, t]);
  useEffect(() => { load(); }, [load]);

  const allShown = useMemo(() => invoices.filter((invoice) => (filter === 'all' || invoice.status === filter) && `${invoice.number} ${invoice.customer} ${invoice.service}`.toLowerCase().includes(search.trim().toLowerCase())), [invoices, filter, search]);
  const processedCount = invoices.filter((invoice) => invoice.status === 'paid').length;
  const pendingCount = invoices.filter((invoice) => invoice.status === 'pending').length;
  const approvedTotal = invoices.filter((invoice) => invoice.status === 'paid').reduce((sum, invoice) => sum + parseInvoiceAmount(invoice.amount), 0);
  const pendingTotal = invoices.filter((invoice) => invoice.status === 'pending').reduce((sum, invoice) => sum + parseInvoiceAmount(invoice.amount), 0);
  const pageCount = Math.max(1, Math.ceil(allShown.length / pageSize));
  const shown = allShown.slice((page - 1) * pageSize, page * pageSize);
  useEffect(() => { setPage(1); }, [search, filter, pageSize]);

  const submitInvoice = async (event) => {
    event.preventDefault();
    setSaving(true);
    const form = event.currentTarget;
    const data = new FormData(form);
    const additional = data.get('expenseType') === '__additional__';
    const label = additional ? String(data.get('additionalName')).trim() : String(data.get('expenseType'));
    const amount = Number(data.get('amount'));
    const provider = String(data.get('provider')).trim();
    const nit = String(data.get('nit')).trim();
    const buyer = String(document.querySelector('input[name="buyer"]')?.value || '').trim();
    const buyerId = String(document.querySelector('input[name="buyerId"]')?.value || '').trim();
    const nextNumber = String(data.get('number')).trim() || nextInvoiceNumber(invoices, nit);
    try {
      const response = await createInvoice(token, {
        number: nextNumber,
        supplierNit: nit,
        customer: `${provider} · NIT ${nit}`,
        buyer,
        buyerId,
        service: additional ? `additional:${label}` : label,
        balanceSource: data.get('balanceSource') || 'available',
        amount,
        issueDate: data.get('issueDate'),
        dueDate: data.get('dueDate') || undefined,
        status: 'pending',
      });
      if (response?.invoice) setInvoices((current) => [response.invoice, ...current]); else await load();
      setCreateOpen(false); setNotice(t('invoice.created'));
    } catch { setError(t('invoice.saveError')); }
    finally { setSaving(false); }
  };

  const changeStatus = async (invoice, nextStatus) => {
    setSaving(true); setError('');
    let synced = false;
    try {
      if (nextStatus === 'paid') { await synchronizeInvoiceBudget(invoice, 1, token, user?.id); synced = true; }
      await updateInvoice(token, invoice._id, { status: nextStatus });
      setInvoices((current) => current.map((row) => row._id === invoice._id ? { ...row, status: nextStatus } : row));
      setNotice(t(nextStatus === 'paid' ? 'invoice.approved' : 'invoice.updated'));
    } catch (caught) {
      if (synced) await synchronizeInvoiceBudget(invoice, -1, token, user?.id).catch(() => {});
      setError(caught?.message === 'BUDGET_SYNC' ? t('invoice.budgetSyncError') : t('invoice.actionError'));
    }
    finally { setSaving(false); }
  };

  const remove = async (invoice) => {
    setSaving(true); setError('');
    let reversed = false;
    try {
      if (invoice.status === 'paid') { await synchronizeInvoiceBudget(invoice, -1, token, user?.id); reversed = true; }
      await deleteInvoice(token, invoice._id ?? invoice.id);
      setInvoices((current) => current.filter((row) => row._id !== invoice._id));
      setNotice(t('invoice.deleted'));
    } catch (caught) {
      if (reversed) await synchronizeInvoiceBudget(invoice, 1, token, user?.id).catch(() => {});
      setError(caught?.message === 'BUDGET_SYNC' ? t('invoice.budgetSyncError') : t('invoice.actionError'));
    } finally { setSaving(false); }
  };

  const exportAs = async (format) => { try { await downloadInvoiceExport(token, format); } catch { setError(t('invoice.exportError')); } };

  return (
    <PublicLayout>
      <main className="invoice-page">
        <div className="invoice-container">
          <header className="invoice-heading">
            <div>
              <div className="invoice-eyebrow"><span />{t('invoice.eyebrow')}</div>
              <h1>{t('invoice.title')}</h1>
              <p>{t('invoice.subtitle')}</p>
            </div>
            <div className="invoice-heading__actions">
              <button className="invoice-secondary-button" type="button" onClick={() => exportAs('csv')}>
                <Download size={17} />CSV
              </button>
              <button className="invoice-secondary-button" type="button" onClick={() => exportAs('pdf')}>
                <Download size={17} />PDF
              </button>
              <button className="invoice-primary-button" type="button" onClick={() => setCreateOpen(true)}>
                <PlusCircle size={18} />{t('invoice.new')}
              </button>
            </div>
          </header>

          {notice ? <p className="suite-notice" role="status">{notice}</p> : null}
          {error ? <p className="form-feedback form-feedback--error" role="alert">{error}</p> : null}

          <section className="invoice-metrics invoice-metrics--current">
            <Metric
              label={t('invoice.metrics.processed')}
              value={`${processedCount} · ${formatCurrency(approvedTotal)}`}
            />
            <Metric
              label={t('invoice.metrics.pending')}
              value={`${pendingCount} · ${formatCurrency(pendingTotal)}`}
            />
          </section>

          <section className="invoice-table-card">
            <div className="invoice-toolbar">
              <div className="invoice-filters" role="group" aria-label={t('invoice.filters.title')}>
                <Filter active={filter === 'all'} onClick={() => setFilter('all')}>
                  {t('invoice.filters.all')} ({invoices.length})
                </Filter>
                <Filter active={filter === 'pending'} onClick={() => setFilter('pending')}>
                  {t('invoice.filters.pending')} ({pendingCount})
                </Filter>
                <Filter active={filter === 'paid'} onClick={() => setFilter('paid')}>
                  {t('invoice.filters.processed')} ({processedCount})
                </Filter>
              </div>
              <div className="invoice-search">
                <Search size={17} />
                <input
                  aria-label={t('invoice.search')}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder={t('invoice.search')}
                />
              </div>
            </div>

            <div className="invoice-table-scroll">
              <table className="invoice-table">
                <thead>
                  <tr>
                    <th>{t('invoice.table.invoice')}</th>
                    <th>{t('invoice.table.supplier')}</th>
                    <th>{t('invoice.table.category')}</th>
                    <th>{t('invoice.table.due')}</th>
                    <th className="text-right">{t('invoice.table.amount')}</th>
                    <th>{t('invoice.table.status')}</th>
                    <th>{t('invoice.table.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((invoice) => (
                    <tr key={invoice._id}>
                      <td>
                        <div className="invoice-id">
                          <span className="invoice-row-icon invoice-row-icon--pending">
                            <FileText size={16} />
                          </span>
                          <div>
                            <strong>{invoice.number}</strong>
                            <small>{new Date(invoice.issueDate).toLocaleDateString()}</small>
                            <small>
                              {t(`invoice.source.${invoice.sourceType || 'manual'}`)}
                              {invoice.sourceId ? ` · ${String(invoice.sourceId).slice(-8)}` : ''}
                            </small>
                          </div>
                        </div>
                      </td>
                      <td>{invoice.customer}</td>
                      <td>
                        <span className="invoice-category">
                          {invoice.service.startsWith('additional:')
                            ? invoice.service.slice(11)
                            : invoice.service}
                        </span>
                      </td>
                      <td>{invoice.dueDate ? new Date(invoice.dueDate).toLocaleDateString() : '—'}</td>
                      <td className="text-right invoice-amount">{formatCurrency(invoice.amount)}</td>
                      <td>
                        <span
                          className={`invoice-status invoice-status--${invoice.status === 'paid'
                            ? 'processed'
                            : invoice.status === 'cancelled'
                              ? 'failed'
                              : 'pending'}`}
                        >
                          {t(`invoice.status.${invoice.status === 'paid'
                            ? 'processed'
                            : invoice.status === 'cancelled'
                              ? 'failed'
                              : 'pending'}`)}
                        </span>
                      </td>
                      <td>
                        <div className="invoice-actions">
                          {invoice.status === 'pending' ? (
                            <button
                              type="button"
                              disabled={saving}
                              className="invoice-row-action invoice-row-action--pending"
                              onClick={() => changeStatus(invoice, 'paid')}
                            >
                              <Check size={14} />{t('invoice.actions.approve')}
                            </button>
                          ) : null}
                          <button
                            type="button"
                            disabled={saving}
                            className="invoice-icon-action"
                            aria-label={`${t('invoice.actions.delete')} ${invoice.number}`}
                            onClick={() => remove(invoice)}
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {loading ? <p role="status">{t('goal.loading')}</p> : !shown.length ? <div className="invoice-empty">{t('invoice.empty')}</div> : null}
            </div>
          </section>

          <div className="invoice-pagination">
            <label>
              {t('invoice.showing')}
              <select value={pageSize} onChange={(event) => setPageSize(Number(event.target.value))}>
                <option value="5">5</option>
                <option value="10">10</option>
                <option value="25">25</option>
              </select>
            </label>
            <button type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>‹</button>
            <span>{page} / {pageCount}</span>
            <button type="button" disabled={page >= pageCount} onClick={() => setPage((current) => current + 1)}>›</button>
          </div>
          <p className="invoice-legal-note">{t('invoice.manual.legalNotice')}</p>
        </div>
        {createOpen ? (
          <div
            className="modal-backdrop"
            role="presentation"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget && !saving) setCreateOpen(false);
            }}
          >
            <section
              className="modal-sheet invoice-manual-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="invoice-create-title"
            >
              <header className="modal-heading">
                <h2 id="invoice-create-title">{t('invoice.manual.title')}</h2>
                <button type="button" aria-label={t('invoice.manual.cancel')} onClick={() => setCreateOpen(false)}>
                  ×
                </button>
              </header>
              <form className="form-stack invoice-manual-form" onSubmit={submitInvoice}>
                <div className="invoice-manual-grid">
                  <label>
                    {t('invoice.manual.number')}
                    <input name="number" required />
                  </label>
                  <label>
                    {t('invoice.manual.issueDate')}
                    <input
                      name="issueDate"
                      type="date"
                      defaultValue={new Date().toISOString().slice(0, 10)}
                      required
                    />
                  </label>
                  <label>
                    {t('invoice.provider')}
                    <input name="provider" required />
                  </label>
                  <label>
                    NIT
                    <input name="nit" required />
                  </label>
                  <label>
                    {t('invoice.manual.description')}
                    <select
                      name="expenseType"
                      required
                      defaultValue=""
                      onChange={(event) => setAdditionalSelected(event.target.value === '__additional__')}
                    >
                      <option value="" disabled>{t('invoice.chooseExpense')}</option>
                      {expenseTypes.map((type) => (
                        <option key={type._id} value={type.name}>{type.name}</option>
                      ))}
                      <option value="__additional__">{t('invoice.additionalExpense')}</option>
                    </select>
                  </label>
                  <label>
                    {t('invoice.manual.balanceSource')}
                    <select name="balanceSource" defaultValue="available">
                      <option value="available">{t('invoice.manual.availableBalance')}</option>
                      <option value="cash">{t('invoice.manual.cashBalance')}</option>
                    </select>
                  </label>
                  <label>
                    {t('invoice.manual.dueDate')}
                    <input name="dueDate" type="date" />
                  </label>
                  {additionalSelected ? (
                    <label className="invoice-manual-additional">
                      {t('invoice.additionalName')}
                      <input name="additionalName" required />
                    </label>
                  ) : null}
                  <label>
                    {t('invoice.amountTotal')}
                    <input name="amount" type="number" min="0.01" step="0.01" required />
                  </label>
                </div>
                <div className="modal-actions">
                  <button
                    type="button"
                    className="invoice-secondary-button"
                    onClick={() => setCreateOpen(false)}
                  >
                    {t('invoice.manual.cancel')}
                  </button>
                  <button type="submit" className="invoice-primary-button" disabled={saving}>
                    {t('invoice.manual.save')}
                  </button>
                </div>
              </form>
            </section>
          </div>
        ) : null}
        {createOpen ? <InvoiceCompatibilityFields t={t} /> : null}
      </main>
    </PublicLayout>
  );
}

function Metric({ label, value }) { return <article className="invoice-metric invoice-metric--green"><small>{label}</small><strong>{value}</strong></article>; }
function InvoiceCompatibilityFields({ t }) { return <div className="invoice-compatibility-fields"><label>{t('invoice.manual.buyer')}<input name="buyer" /></label><label>{t('invoice.manual.buyerId')}<input name="buyerId" /></label></div>; }
function Filter({ active, onClick, children }) { return <button className={`invoice-filter${active ? ' active' : ''}`} type="button" aria-pressed={active} onClick={onClick}>{children}</button>; }

function nextInvoiceNumber(invoices, supplierNit) {
  const prefix = `FAC-${new Date().getFullYear()}-`;
  const used = invoices.filter((invoice) => String(invoice.supplierNit ?? invoice.customer ?? '').includes(supplierNit)).map((invoice) => Number(String(invoice.number).replace(prefix, ''))).filter(Number.isFinite);
  return `${prefix}${String((used.length ? Math.max(...used) : 0) + 1).padStart(4, '0')}`;
}


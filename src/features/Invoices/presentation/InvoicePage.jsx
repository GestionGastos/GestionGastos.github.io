import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileCheck2,
  FileText,
  PlusCircle,
  ShieldCheck,
  Search,
  Timer,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../auth/presentation/useAuth.js';
import { synchronizeInvoiceBudget } from '../domain/synchronizeInvoiceBudget.js';
import { parseInvoiceAmount } from '../domain/invoiceAmount.js';
import { deleteInvoice, downloadInvoiceExport, listInvoices, updateInvoice } from '../infrastructure/invoiceRepository.js';
import { useI18n } from '../../../shared/i18n/I18nProvider.jsx';
import { PublicLayout } from '../../../shared/presentation/PublicLayout.jsx';
import { formatCurrency } from '../../../shared/i18n/currency.js';


const statusConfig = {
  processed: { icon: CheckCircle2, tone: 'processed' },
  pending: { icon: Timer, tone: 'pending' },
};

export function InvoicePage() {
  const { t } = useI18n();
  const { token, user } = useAuth();
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');
  const [error, setError] = useState('');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [manualInvoices, setManualInvoices] = useState(readManualInvoices);
  const [notice, setNotice] = useState('');
  const [remoteInvoices, setRemoteInvoices] = useState([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  useEffect(() => { listInvoices(token).then(setRemoteInvoices).catch(() => setRemoteInvoices([])); }, [token]);
  const loadInvoices = async () => { setLoading(true); try { setInvoices(await listInvoices(token)); setError(''); } catch { setError(t('invoice.loadError')); } finally { setLoading(false); } };
  useEffect(() => { loadInvoices(); }, [token]);
  const invoiceRecords = [...invoices, ...remoteInvoices.filter((remote) => !invoices.some((local) => local._id === remote._id || local.number === remote.number)), ...manualInvoices.map((row) => ({ ...row, status: row.status === 'processed' ? 'paid' : row.status, _id: row.id }))].map(normalizeInvoice);

  const visibleInvoices = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return invoiceRecords.filter((invoice) => {
      const matchesStatus = filter === 'all' || invoice.status === filter;
      const matchesSearch = !normalizedSearch || Object.values(invoice).join(' ').toLowerCase().includes(normalizedSearch);
      return matchesStatus && matchesSearch;
    });
  }, [filter, search, invoices, remoteInvoices]);
  const pageCount = Math.max(1, Math.ceil(visibleInvoices.length / pageSize));
  const pagedInvoices = visibleInvoices.slice((page - 1) * pageSize, page * pageSize);
  useEffect(() => setPage(1), [filter, search, pageSize]);
  const changeStatus = async (invoice, nextStatus) => {
    if (!invoice?._id || savingId) return;
    setSavingId(invoice._id); setError('');
    let synced = false;
    try {
      if (nextStatus === 'paid') { await synchronizeInvoiceBudget(invoice, 1, token, user?.id); synced = true; }
      await updateInvoice(token, invoice._id, { status: nextStatus });
      setRemoteInvoices((current) => current.map((row) => row._id === invoice._id ? { ...row, status: nextStatus } : row));
      await loadInvoices();
      setNotice(t(nextStatus === 'paid' ? 'invoice.approved' : 'invoice.updated'));
    } catch (caught) {
      if (synced) await synchronizeInvoiceBudget(invoice, -1, token, user?.id).catch(() => {});
      setError(caught?.message === 'BUDGET_SYNC' ? t('invoice.budgetSyncError') : t('invoice.actionError'));
    } finally { setSavingId(''); }
  };
  const remove = async (invoice) => {
    const invoiceId = invoice?._id ?? invoice?.id;
    if (!invoiceId || savingId) return;
    setSavingId(invoiceId); setError('');
    let reversed = false;
    try {
      if (invoice.createdManually) {
        const remaining = readManualInvoices().filter((row) => String(row.id) !== String(invoice.id));
        localStorage.setItem('lifesync.manualInvoices', JSON.stringify(remaining));
        setManualInvoices(remaining);
      } else {
        if (invoice.status === 'paid') { await synchronizeInvoiceBudget(invoice, -1, token, user?.id); reversed = true; }
        await deleteInvoice(token, invoiceId);
        await loadInvoices();
      }
      setNotice(t('invoice.deleted'));
    } catch (caught) {
      if (reversed) await synchronizeInvoiceBudget(invoice, 1, token, user?.id).catch(() => {});
      setError(caught?.message === 'BUDGET_SYNC' ? t('invoice.budgetSyncError') : t('invoice.actionError'));
    }
    finally { setSavingId(''); }
  };

  return (
    <PublicLayout>
      <main className="invoice-page">
        <div className="invoice-page__ambient invoice-page__ambient--green" />
        <div className="invoice-page__ambient invoice-page__ambient--orange" />
        <div className="invoice-container">
          <InvoiceHeader t={t} onCreate={() => setIsCreateOpen(true)} />
          {notice ? <p className="invoice-manual-notice" role="status">{notice}</p> : null}
          <InvoiceMetrics t={t} invoices={invoiceRecords} />
          {error ? <p role="alert" className="form-feedback form-feedback--error">{error}</p> : null}
          <section className="invoice-table-card">
            <div className="invoice-toolbar">
              <div className="invoice-filters" role="tablist" aria-label={t('invoice.filters.title')}>
                <FilterButton active={filter === 'all'} count={invoiceRecords.length} label={t('invoice.filters.all')} onClick={() => setFilter('all')} />
                <FilterButton active={filter === 'processed'} count={invoiceRecords.filter((item) => item.status === 'processed').length} label={t('invoice.filters.processed')} tone="processed" onClick={() => setFilter('processed')} />
                <FilterButton active={filter === 'pending'} count={invoiceRecords.filter((item) => item.status === 'pending').length} label={t('invoice.filters.pending')} tone="pending" onClick={() => setFilter('pending')} />
              </div>
              <div className="invoice-search"><Search size={18} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('invoice.search')} aria-label={t('invoice.search')} /></div>
            </div>
            <div className="invoice-table-scroll">
              <table className="invoice-table">
                <thead><tr><th>{t('invoice.table.invoice')}</th><th>{t('invoice.table.supplier')}</th><th>{t('invoice.table.category')}</th><th>{t('invoice.table.due')}</th><th className="text-right">{t('invoice.table.amount')}</th><th className="text-center">{t('invoice.table.status')}</th><th className="text-center">{t('invoice.table.actions')}</th></tr></thead>
                <tbody>{pagedInvoices.map((invoice) => <InvoiceRow key={invoice.id} invoice={invoice} t={t} onApprove={() => changeStatus(invoice.raw, 'paid')} onDelete={() => remove(invoice.raw)} disabled={savingId === invoice.id} />)}</tbody>
              </table>
              {loading ? <p role="status">{t('goal.loading')}</p> : !visibleInvoices.length ? <div className="invoice-empty">{t('invoice.empty')}</div> : null}
            </div>
            <div className="invoice-pagination"><label>{t('invoice.showing')} <select value={pageSize} onChange={(event) => setPageSize(Number(event.target.value))}><option value="5">5</option><option value="10">10</option><option value="25">25</option></select></label><div><button type="button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}><ChevronLeft size={17} /></button><span>{page} / {pageCount}</span><button type="button" disabled={page >= pageCount} onClick={() => setPage((value) => value + 1)}><ChevronRight size={17} /></button></div></div>
          </section>
        </div>
        {isCreateOpen ? <ManualInvoiceModal t={t} onClose={() => setIsCreateOpen(false)} onSave={(invoice) => { const next = [invoice, ...manualInvoices]; setManualInvoices(next); localStorage.setItem('lifesync.manualInvoices', JSON.stringify(next)); setNotice(t('invoice.manual.saved')); setIsCreateOpen(false); }} /> : null}
      </main>
    </PublicLayout>
  );
}

function InvoiceHeader({ t, onCreate }) {
  return (
    <section className="invoice-heading">
      <div>
        <div className="invoice-eyebrow"><span />{t('invoice.eyebrow')}</div>
        <h1>{t('invoice.title')}</h1>
        <p>{t('invoice.subtitle')}</p>
      </div>
      <div className="invoice-heading__actions">
        <button className="invoice-primary-button" type="button" onClick={onCreate}>
          <PlusCircle size={20} />
          {t('invoice.new')}
        </button>
      </div>
    </section>
  );
}

function ManualInvoiceModal({ t, onClose, onSave }) {
  const { locale } = useI18n();
  const [quantity, setQuantity] = useState('1');
  const [unitValue, setUnitValue] = useState('');
  const [vat, setVat] = useState('19');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const subtotal = Number(values.quantity) * Number(values.unitValue);
    const tax = subtotal * Number(values.vat) / 100;
    const issued = new Date(`${values.issueDate}T12:00:00`);
    const currencyLocale = locale === 'en' ? 'en-US' : 'es-CO';
    const amount = subtotal + tax;
    setSubmitting(true);
    onSave({
      id: values.number.trim(), date: issued.toLocaleDateString(currencyLocale), supplier: values.seller.trim(), detail: values.buyer.trim(), category: description.trim(), due: values.dueDate || '—',
      amount: formatCurrency(amount, undefined, locale), status: 'pending', sellerId: values.sellerId.trim(), buyerId: values.buyerId.trim(), quantity: Number(values.quantity), unitValue: Number(values.unitValue), vat: Number(values.vat), subtotal, tax, createdManually: true,
    });
  };

  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !submitting) onClose(); }}><section className="modal-sheet invoice-manual-modal" role="dialog" aria-modal="true" aria-labelledby="manual-invoice-title"><header className="modal-heading"><h2 id="manual-invoice-title">{t('invoice.manual.title')}</h2><button type="button" aria-label={t('invoice.manual.cancel')} onClick={onClose}>×</button></header><form className="form-stack invoice-manual-form" onSubmit={submit}><p className="invoice-manual-warning"><ShieldCheck size={16} />{t('invoice.manual.legalNotice')}</p><div className="invoice-manual-grid"><label>{t('invoice.manual.number')}<input name="number" required maxLength="30" /></label><label>{t('invoice.manual.issueDate')}<input name="issueDate" type="date" required defaultValue={new Date().toISOString().slice(0,10)} /></label><label>{t('invoice.manual.seller')}<input name="seller" required /></label><label>{t('invoice.manual.sellerId')}<input name="sellerId" required /></label><label>{t('invoice.manual.buyer')}<input name="buyer" required /></label><label>{t('invoice.manual.buyerId')}<input name="buyerId" required /></label><label className="invoice-manual-grid__wide">{t('invoice.manual.description')}<input name="description" required value={description} onChange={(event) => setDescription(event.target.value)} /></label><label>{t('invoice.manual.quantity')}<input name="quantity" type="number" min="0.01" step="0.01" required value={quantity} onChange={(event) => setQuantity(event.target.value)} /></label><label>{t('invoice.manual.unitValue')}<input name="unitValue" type="number" min="0" step="1" required value={unitValue} onChange={(event) => setUnitValue(event.target.value)} /></label><label>{t('invoice.manual.vat')}<input name="vat" type="number" min="0" max="100" step="0.1" value={vat} onChange={(event) => setVat(event.target.value)} /></label><label>{t('invoice.manual.dueDate')}<input name="dueDate" type="date" /></label></div><div className="invoice-manual-total"><span>{t('invoice.table.amount')}</span><strong>{formatCurrency(Number(quantity || 0) * Number(unitValue || 0) * (1 + Number(vat || 0) / 100))}</strong></div><div className="modal-actions"><button type="button" className="invoice-secondary-button" onClick={onClose}>{t('invoice.manual.cancel')}</button><button type="submit" className="invoice-primary-button" disabled={submitting}>{t('invoice.manual.save')}</button></div></form></section></div>;
}

function readManualInvoices() {
  try { return JSON.parse(localStorage.getItem('lifesync.manualInvoices')) ?? []; } catch { return []; }
}

function normalizeInvoice(invoice) {
  const status = invoice.status === 'paid' ? 'processed' : invoice.status === 'cancelled' ? 'failed' : 'pending';
  return { id: invoice.number ?? invoice._id, raw: invoice, date: invoice.issueDate ? new Date(invoice.issueDate).toLocaleDateString() : '—', supplier: invoice.customer ?? invoice.supplier ?? '—', detail: invoice.supplierNit ?? '', category: invoice.service?.startsWith('additional:') ? invoice.service.slice(11) : invoice.service ?? '—', due: invoice.dueDate ? new Date(invoice.dueDate).toLocaleDateString() : '—', amount: parseInvoiceAmount(invoice.amount), status };
}

function InvoiceMetrics({ t, invoices }) {
  const total = (status) => invoices.filter((invoice) => invoice.status === status).reduce((sum, invoice) => sum + invoice.amount, 0);
  const metrics = [
    { icon: <FileCheck2 />, label: t('invoice.metrics.processed'), value: formatCurrency(total('processed')), suffix: '', detail: '', badge: '', tone: 'green' },
    { icon: <Timer />, label: t('invoice.metrics.pending'), value: formatCurrency(total('pending')), suffix: '', detail: '', badge: '', tone: 'orange' },
  ];

  return <section className="invoice-metrics">{metrics.map((metric) => <MetricCard key={metric.label} {...metric} />)}</section>;
}

function MetricCard({ icon, label, value, suffix, detail, badge, tone }) {
  return (
    <article className={`invoice-metric invoice-metric--${tone}`}>
      <div className="invoice-metric__top">
        <span className="invoice-metric__icon">{icon}</span>
        <span className="invoice-metric__badge">{badge}</span>
      </div>
      <div>
        <small>{label}</small>
        <div className="invoice-metric__value"><strong>{value}</strong><span>{suffix}</span></div>
        <div className="invoice-metric__detail">{detail}</div>
      </div>
    </article>
  );
}

function SyncBanner({ t }) {
  return (
    <section className="invoice-sync">
      <div className="invoice-sync__icon"><Cloud size={25} /></div>
      <div>
        <div className="invoice-sync__label">{t('invoice.sync.label')} <span>• {t('invoice.sync.time')}</span></div>
        <h2>{t('invoice.sync.title')}</h2>
        <p>{t('invoice.sync.description')}</p>
      </div>
      <button className="invoice-sync__button" type="button"><RefreshCw size={16} />{t('invoice.sync.action')}</button>
    </section>
  );
}

function FilterButton({ active, count, label, tone, onClick }) {
  return (
    <button className={`invoice-filter ${active ? 'active' : ''}`} type="button" onClick={onClick}>
      {tone ? <span className={`invoice-status-dot invoice-status-dot--${tone}`} /> : null}
      <span>{label}</span>
      <small>{count}</small>
    </button>
  );
}

function InvoiceRow({ invoice, t, onApprove, onDelete, disabled }) {
  const config = statusConfig[invoice.status];
  const StatusIcon = config.icon;
  return (
    <tr>
      <td>
        <div className="invoice-id">
          <span className={`invoice-row-icon invoice-row-icon--${config.tone}`}><FileText size={17} /></span>
          <div><strong>{invoice.id}</strong><small>{invoice.date}</small></div>
        </div>
      </td>
      <td><strong>{invoice.supplier}</strong><small>{invoice.detail}</small></td>
      <td><span className="invoice-category">{invoice.category}</span></td>
      <td className={invoice.status === 'failed' ? 'invoice-date--failed' : ''}>{invoice.due}</td>
      <td className={`text-right invoice-amount ${invoice.status === 'failed' ? 'invoice-amount--failed' : ''}`}>{invoice.amount}</td>
      <td className="text-center">
        <span className={`invoice-status invoice-status--${config.tone}`}><StatusIcon size={14} />{t(`invoice.status.${invoice.status}`)}</span>
      </td>
      <td className="text-center">
        <div className="invoice-actions">
          {invoice.status === 'pending' ? <button type="button" disabled={disabled} className="invoice-row-action invoice-row-action--pending" onClick={onApprove}>{t('invoice.actions.approve')}</button> : null}
          <button type="button" disabled={disabled} className="invoice-icon-action" aria-label={t('common.delete')} onClick={onDelete}><Trash2 size={16} /></button>
        </div>
      </td>
    </tr>
  );
}


import { Minus, Plus, Trash2 } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '../../../shared/i18n/I18nProvider.jsx';
import { Button } from '../../../shared/presentation/Button.jsx';
import { applyBudgetDraft, createBudgetDraft } from '../domain/budgetDraft.js';
import { calculateBudgetSummary } from '../domain/budgetCalculations.js';
import { BUDGET_MONTHS } from '../domain/budgetActions.js';
import { BudgetChart } from './BudgetChart.jsx';
import { SelectExpenseTypes } from '../../../shared/presentation/SelectExpenseTypes.jsx';
import { formatCurrency } from '../../../shared/i18n/currency.js';


export function BudgetEditor({ budget, onSave, onReload, onPendingChange, expenseTypes }) {
  const { t } = useI18n();
  const [draft, setDraft] = useState(() => createBudgetDraft(budget));
  const [isSaving, setIsSaving] = useState(false);
  const [hasSaved, setHasSaved] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [openAdjustmentId, setOpenAdjustmentId] = useState('');
  const lastSavedDraftRef = useRef('');
  const previewBudget = useMemo(() => applyBudgetDraft(budget, draft), [budget, draft]);
  const summary = useMemo(() => calculateBudgetSummary(previewBudget), [previewBudget]);
  const draftSignature = useMemo(
    () => createPersistedDraftSignature(draft),
    [draft],
  );

  if (!lastSavedDraftRef.current) {
    lastSavedDraftRef.current = draftSignature;
  }

  const hasPendingChanges = lastSavedDraftRef.current !== draftSignature;
  const validPeriod = /^\d{4}$/.test(String(draft.year)) && BUDGET_MONTHS.includes(draft.month);
  useEffect(() => {
    onPendingChange?.(hasPendingChanges || isSaving);
    return () => onPendingChange?.(false);
  }, [hasPendingChanges, isSaving, onPendingChange]);

  useEffect(() => {
    if (lastSavedDraftRef.current === draftSignature || !validPeriod) {
      return undefined;
    }

    const timer = window.setTimeout(async () => {
      setIsSaving(true);
      setOpenAdjustmentId('');
      setSaveError(false);
      try {
        const nextBudget = applyBudgetDraft(budget, draft);
        const savedBudget = await onSave(nextBudget);
        const savedDraft = createBudgetDraft(savedBudget ?? nextBudget);
        lastSavedDraftRef.current = createPersistedDraftSignature(savedDraft);
        setDraft(savedDraft);
        setHasSaved(true);
      } catch (error) {
        setHasSaved(false);
        setSaveError(error?.status === 409 ? 'conflict' : 'save');
      } finally {
        setIsSaving(false);
      }
    }, 600);

    return () => window.clearTimeout(timer);
  }, [draftSignature, budget?._id, retry, validPeriod]);

  const updateDraft = (path, value) => {
    setDraft((current) => {
      const next = structuredClone(current);
      setByPath(next, path, value);
      return next;
    });
  };

  const addFromTag = (tag) => {
    setDraft((current) => ({
      ...current,
      additionals: [...current.additionals, { name: tag, amount: '' }],
    }));
  };

  return (
    <fieldset disabled={isSaving} className={`dashboard-main budget-editor${isSaving ? ' budget-editor--saving' : ''}`} aria-busy={isSaving} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
      <div className="summary-grid">
        <Metric label={t('budget.available')} value={summary.available} highlight />
        <Metric label={t('budget.salary')} value={draft.basics.salary} />
        <Metric label={t('budget.savings')} value={summary.savings} />
        <Metric label={t('budget.fixedExpenses')} value={summary.fixedExpenses} />
        <Metric label={t('budget.variableExpenses')} value={summary.additionalExpenses} />
        <Metric label={t('budget.cash')} value={summary.cash} />
      </div>

      <div className="content-grid">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>{t('budget.editBudget')}</h2>
              <p className="muted">
                {draft.month}, {draft.year}
              </p>
            </div>
            <span className={`autosave-status${isSaving ? ' autosave-status--saving' : ''}`} role="status" aria-live="polite">
              {!validPeriod ? t('budget.invalidPeriod') : isSaving ? t('budget.saving') : saveError === 'conflict' ? t('budget.conflict') : saveError ? t('auth.networkError') : hasPendingChanges ? t('budget.pendingChanges') : hasSaved ? t('budget.autoSaved') : t('budget.noPendingChanges')}
            </span>
            {saveError === 'save' && !isSaving ? <Button type="button" variant="secondary" onClick={() => setRetry((value) => value + 1)}>{t('budget.retrySave')}</Button> : null}
            {(saveError === 'conflict' || !validPeriod) && onReload ? <Button type="button" variant="secondary" onClick={async () => {
              if (!window.confirm(t('budget.discardConfirm'))) return;
              try { await onReload(); } catch { setSaveError('save'); }
            }}>{t('budget.reload')}</Button> : null}
          </div>
          <BudgetChart budget={previewBudget} />
        </section>

        <section className="panel">
          <h2>{t('budget.basicInfo')}</h2>
          <div className="editable-list">
            <div className="two-column">
              <label>
                {t('budget.year')}
                <input data-testid="budget-editor-year" value={draft.year} onChange={(event) => updateDraft(['year'], event.target.value)} />
              </label>
              <label>
                {t('budget.month')}
                <input data-testid="budget-editor-month" value={draft.month} onChange={(event) => updateDraft(['month'], event.target.value)} />
              </label>
            </div>
            <label>
              {t('budget.salary')}
              <IncrementAmount value={draft.basics.salary} label={t('budget.salary')} onChange={(value) => updateDraft(['basics', 'salary'], value)} dataTestId="budget-editor-salary" isOpen={openAdjustmentId === 'salary'} onToggle={(open) => setOpenAdjustmentId(open ? 'salary' : '')} />
            </label>
            <div className="two-column">
              <label>
                {t('budget.savings')}
                <IncrementAmount
                  value={draft.basics.save}
                  label={t('budget.savings')}
                  isOpen={openAdjustmentId === 'savings'}
                  onToggle={(open) => setOpenAdjustmentId(open ? 'savings' : '')}
                  onChange={(value) => updateDraft(['basics', 'save'], value)}
                />
              </label>
              <label>
                {t('budget.additionalIncome')}
                <IncrementAmount
                  value={draft.basics.additionalIncome}
                  label={t('budget.additionalIncome')}
                  isOpen={openAdjustmentId === 'additional-income'}
                  onToggle={(open) => setOpenAdjustmentId(open ? 'additional-income' : '')}
                  onChange={(value) => updateDraft(['basics', 'additionalIncome'], value)}
                  disabled={isSaving}
                />
                <input className="sr-only" data-testid="budget-editor-additional-income" value={draft.basics.additionalIncome} onChange={(event) => updateDraft(['basics', 'additionalIncome'], event.target.value)} />
              </label>
            </div>
            <label>
              {t('budget.cash')}
              <IncrementAmount
                value={draft.basics.cash}
                label={t('budget.cash')}
                isOpen={openAdjustmentId === 'cash'}
                onToggle={(open) => setOpenAdjustmentId(open ? 'cash' : '')}
                onChange={(value) => updateDraft(['basics', 'cash'], value)}
              />
            </label>
          </div>
        </section>
      </div>

      <div className="content-grid">
        <EditableRowsFixedExpenses
          disabled={isSaving}
          title={t('budget.fixedExpenses')}
          addLabel={t('budget.addFixedExpense')}
          rows={draft.expenses}
          nameField="expense"
          amountField="amount"
          nameLabel={t('budget.expense')}
          amountLabel={t('budget.amount')}
          onChange={(rows) => setDraft((current) => ({ ...current, expenses: rows }))}
          expenseTypes={expenseTypes}
          openAdjustmentId={openAdjustmentId}
          setOpenAdjustmentId={setOpenAdjustmentId}
        />
        <EditableRows
          disabled={isSaving}
          title={t('budget.variableExpenses')}
          addLabel={t('budget.addVariableExpense')}
          rows={draft.additionals}
          nameField="name"
          amountField="amount"
          nameLabel={t('budget.expense')}
          amountLabel={t('budget.amount')}
          onChange={(rows) => setDraft((current) => ({ ...current, additionals: rows }))}
          openAdjustmentId={openAdjustmentId}
          setOpenAdjustmentId={setOpenAdjustmentId}
        />
      </div>

      <section className="panel">
        <div className="panel-heading">
          <h2>{t('budget.tags')}</h2>
          <Button
            type="button"
            variant="secondary"
            onClick={() => setDraft((current) => ({ ...current, tags: [...current.tags, { tag: '' }] }))}
          >
            <Plus size={18} /> {t('budget.tags')}
          </Button>
        </div>
        <div className="tag-editor">
          {draft.tags.map((tag, index) => (
            <div className="tag-editor__row" key={index}>
              <label className="sr-only" htmlFor={`editor-tag-${index}`}>{t('budget.tagN', { n: index + 1 })}</label>
              <input id={`editor-tag-${index}`} value={tag.tag} onChange={(event) => updateDraft(['tags', index, 'tag'], event.target.value)} />
              <Button type="button" variant="ghost" onClick={() => addFromTag(tag.tag)} disabled={!tag.tag} aria-label={`${t('budget.addVariableExpense')} ${index + 1}`}>
                <Plus size={18} /> {t('budget.addVariableExpense')}
              </Button>
              <IconButton label={`${t('budget.remove')} ${t('budget.tagN', { n: index + 1 })}`} onClick={() => removeRow(setDraft, 'tags', index)} />
            </div>
          ))}
        </div>
      </section>
    </fieldset>
  );
}

function EditableRowsFixedExpenses({ title, addLabel, rows, nameField, amountField, nameLabel, amountLabel, onChange, expenseTypes, disabled = false, openAdjustmentId, setOpenAdjustmentId }) {
  const { t } = useI18n();

  const update = (index, field, value) => {
    onChange(rows.map((row, rowIndex) => (rowIndex === index ? { ...row, [field]: value } : row)));
  };

  const remove = (index) => {
    const nextRows = rows.filter((_, rowIndex) => rowIndex !== index);
    onChange(nextRows.length ? nextRows : [{ [nameField]: '', [amountField]: '' }]);
  };

  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>{title}</h2>
        <Button type="button" variant="secondary" disabled={disabled} aria-label={addLabel} title={addLabel} onClick={() => onChange([...rows, { [nameField]: '', [amountField]: '' }])}>
          <Plus size={18} />
        </Button>
      </div>
      <div className="editable-rows">
        {rows.map((row, index) => (
          <div className="editable-row" key={index}>
            <label htmlFor={`editor-fixed-expense-${index}`}>
              {t('budget.expenseType', { n: index + 1 })}
              <SelectExpenseTypes id={`editor-fixed-expense-${index}`} name={`editor-fixed-expense-${index}`} value={row[nameField]} expenseTypes={expenseTypes} update={update} index={index} nameField={nameField} t={t} disabled={disabled} />
            </label>
            <label>
              {t('budget.expenseAmount', { n: index + 1 })}
              <IncrementAmount
                value={row[amountField]}
                onChange={(value) => update(index, amountField, value)} disabled={disabled}
                label={t('budget.expenseAmount', { n: index + 1 })}
                isOpen={openAdjustmentId === `fixed-${index}`}
                onToggle={(open) => setOpenAdjustmentId(open ? `fixed-${index}` : '')}
              />
            </label>
            <IconButton disabled={disabled} label={`${t('budget.remove')} ${t('budget.expenseType', { n: index + 1 })}`} onClick={() => remove(index)} />
          </div>
        ))}
      </div>
    </section>
  );
}

function EditableRows({ title, addLabel, rows, nameField, amountField, nameLabel, amountLabel, onChange, disabled = false, openAdjustmentId, setOpenAdjustmentId }) {
  const { t } = useI18n();

  const update = (index, field, value) => {
    onChange(rows.map((row, rowIndex) => (rowIndex === index ? { ...row, [field]: value } : row)));
  };

  const remove = (index) => {
    const nextRows = rows.filter((_, rowIndex) => rowIndex !== index);
    onChange(nextRows.length ? nextRows : [{ [nameField]: '', [amountField]: '' }]);
  };

  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>{title}</h2>
        <Button type="button" variant="secondary" disabled={disabled} aria-label={addLabel} title={addLabel} onClick={() => onChange([...rows, { [nameField]: '', [amountField]: '' }])}>
          <Plus size={18} />
        </Button>
      </div>
      <div className="editable-rows">
        {rows.map((row, index) => (
          <div className="editable-row" key={index}>
            <label htmlFor={`editor-variable-expense-${index}`}>
              {t('budget.expenseType', { n: index + 1 })}
              <input id={`editor-variable-expense-${index}`} disabled={disabled} value={row[nameField]} onChange={(event) => update(index, nameField, event.target.value)} />
            </label>
            <label>
              {t('budget.expenseAmount', { n: index + 1 })}
              <IncrementAmount
                value={row[amountField]}
                onChange={(value) => update(index, amountField, value)} disabled={disabled}
                label={t('budget.expenseAmount', { n: index + 1 })}
                isOpen={openAdjustmentId === `additional-${index}`}
                onToggle={(open) => setOpenAdjustmentId(open ? `additional-${index}` : '')}
              />
            </label>
            <IconButton disabled={disabled} label={`${t('budget.remove')} ${t('budget.expenseType', { n: index + 1 })}`} onClick={() => remove(index)} />
          </div>
        ))}
      </div>
    </section>
  );
}

function IncrementAmount({ value, onChange, label, disabled = false, isOpen = false, onToggle = () => {}, dataTestId }) {
  const { t } = useI18n();
  const [operation, setOperation] = useState('add');
  const [adjustment, setAdjustment] = useState('');
  const [popoverPosition, setPopoverPosition] = useState(null);
  const triggerRef = useRef(null);
  const currentValue = Number(value || 0);
  const hasValue = value !== '' && value !== null && value !== undefined;

  const applyAdjustment = (event) => {
    event.preventDefault();
    const amount = Number(adjustment);

    if (!Number.isFinite(amount) || amount <= 0) {
      return;
    }

    const nextValue = operation === 'add' ? currentValue + amount : Math.max(0, currentValue - amount);
    onChange(String(nextValue));
    setAdjustment('');
    onToggle(false);
  };

  useLayoutEffect(() => {
    if (!isOpen || !triggerRef.current) return undefined;
    const updatePosition = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (rect) setPopoverPosition({ left: Math.max(12, Math.min(rect.left, window.innerWidth - Math.min(280, window.innerWidth - 24) - 12)), top: rect.bottom + 8, width: Math.min(280, window.innerWidth - 24) });
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isOpen]);

  return (
    <div className="increment-amount">
      <button
        className={`amount-trigger ${hasValue ? '' : 'amount-trigger--empty'}`.trim()}
        type="button"
        ref={triggerRef}
        aria-expanded={isOpen}
        aria-label={`${label}: ${hasValue ? formatCurrency(currentValue) : t('budget.addAmount')}`}
        data-testid={dataTestId ?? (label === t('budget.cash') ? 'budget-editor-cash' : label === t('budget.savings') ? 'budget-editor-savings' : undefined)}
        disabled={disabled} onClick={() => onToggle(!isOpen)}
      >
        {hasValue ? formatCurrency(currentValue) : t('budget.addAmount')}
        <Plus size={16} />
      </button>
      {isOpen && popoverPosition ? createPortal(
        <form className="increment-popover increment-popover--portal" style={popoverPosition} onSubmit={applyAdjustment}>
          <div className="increment-popover__header">
            <strong>{t('budget.adjustAmount')}</strong>
            <button type="button" className="increment-popover__close" onClick={() => onToggle(false)} aria-label={t('budget.cancel')}>
              ×
            </button>
          </div>
          <div className="increment-toggle" role="group" aria-label={t('budget.adjustAmount')}>
            <button className={operation === 'add' ? 'active' : ''} type="button" onClick={() => setOperation('add')}>
              <Plus size={15} /> {t('budget.add')}
            </button>
            <button className={operation === 'subtract' ? 'active' : ''} type="button" onClick={() => setOperation('subtract')}>
              <Minus size={15} /> {t('budget.subtract')}
            </button>
          </div>
          <label>
            {t('budget.adjustment')}
            <input
              autoFocus
              min="0"
              step="1"
              type="number"
              inputMode="decimal"
              value={adjustment}
              onChange={(event) => setAdjustment(event.target.value)}
              placeholder="0"
            />
          </label>
          <button className="button button--primary increment-popover__submit" type="submit">
            {t('budget.applyAdjustment')}
          </button>
        </form>, document.body) : null}
    </div>
  );
}

function IconButton({ label, onClick, disabled = false }) {
  return (
    <button className="icon-button" type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled}>
      <Trash2 size={18} />
    </button>
  );
}

function Metric({ label, value, highlight = false }) {
  return (
    <article className={`metric ${highlight ? 'metric--highlight' : ''}`}>
      <span>{label}</span>
      <strong>{formatCurrency(Number(value ?? 0))}</strong>
    </article>
  );
}

function removeRow(setDraft, collection, index) {
  setDraft((current) => {
    const nextRows = current[collection].filter((_, rowIndex) => rowIndex !== index);
    return { ...current, [collection]: nextRows.length ? nextRows : [{ tag: '' }] };
  });
}

function setByPath(target, path, value) {
  let cursor = target;
  path.slice(0, -1).forEach((key) => {
    cursor = cursor[key];
  });
  cursor[path.at(-1)] = value;
}

function createPersistedDraftSignature(value) {
  const normalizedDraft = value?.basics ? value : createBudgetDraft(value);
  const expenses = normalizedDraft.expenses.filter((expense) => expense.expense && expense.amount);
  const additionals = normalizedDraft.additionals.filter((expense) => expense.name && expense.amount);

  return JSON.stringify({
    year: normalizedDraft.year,
    month: normalizedDraft.month,
    basics: normalizedDraft.basics,
    expenses,
    additionals,
    tags: normalizedDraft.tags.filter((tag) => tag.tag),
  });
}

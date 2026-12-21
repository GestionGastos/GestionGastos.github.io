import { X } from "lucide-react";
import { useI18n } from "../../../shared/i18n/I18nProvider";
import { Button } from "../../../shared/presentation/Button";
import { Modal } from "../../../shared/presentation/Modal";
import { useMemo, useState } from "react";
import { GoalCard } from "./GoalCard";
import { SelectMonth } from "../../../shared/presentation/SelectMonth";

export const GoalFormModal = ({ onClose, onSubmit, initialGoal = null }) => {
    const currentDate = getCurrentDate();
    const { t, locale } = useI18n();
    const [step, setStep] = useState(initialGoal ? 1 : 0);
    const [message, setMessage] = useState("");
    const [isSaving, setIsSaving] = useState(false);
    const [ goal, setGoal ] = useState(() => initialGoal ? { ...initialGoal, value: String(initialGoal.value ?? ''), current: Number(initialGoal.current) || 0, objective_date: initialGoal.objective_date ? new Date(initialGoal.objective_date).toISOString().slice(0, 10) : '', month: initialGoal.month ?? '' } : { name: "", type: "", subtype: "", value: "", current: 0, objective_date: "", month: "", status: "pending", created_at: currentDate });
    const [ goalError, setGoalError ] = useState({ name: "", type: "", subtype: "", value: "" })

    const steps = useMemo(() => t('goal.form.steps'));
    const monthNames = useMemo(() => Array.from({ length: 12 }, (_, month) => new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'es-CO', { month: 'long' }).format(new Date(2020, month, 1))), [locale]);

    const goalType = useMemo(() => [
        { value: 'saving', description: 'goal.saving.description' },
        { value: 'travel', description: 'goal.travel.description' },
        { value: 'budget', description: 'goal.budget.description' },
        { value: 'emergency', description: 'goal.emergency.description' },
        { value: 'investment', description: 'goal.investment.description' }
    ]);

    const goalSubType = useMemo(() => [
        { value: 'rent' }, { value: 'utilities' }, { value: 'internet' },
        { value: 'groceries' }, { value: 'transportation' }, { value: 'education' }
    ]);

    const selectType = (e) => {
        setGoal({ ...goal, type: e.target.value });
        setMessage(t(`goal.${e.target.value}.description`));
    }

    const selectSubtype = (e) => {
        setGoal({ ...goal,subtype: e.target.value });
    }

    const completeStep = (index) => {
        if (step === 0 || index === 1) {
           if (goal.type === '') {
                setGoalError({ ...goalError, type: t('goal.form.selectTypeError') });
                return;
           }

           if (goal.type === 'budget') {
                if (goal.subtype === '') {
                    setGoalError({ ...goalError, subtype: t('goal.form.selectSubtypeError') });
                }
           }
        }

        if (step === 1 || index === 2) {
            let valid = true;
            if (goal.name === '') {
                setGoalError({ ...goalError, name: t('goal.form.nameError')});
                valid = false;
            }

            if (goal.value === '' || !Number.isFinite(Number(goal.value)) || Number(goal.value) < 0) {
                setGoalError({ ...goalError, value: t('goal.form.valueError')});
                valid = false;
            }

            if (goal.type === 'budget' && !goal.month) { setGoalError((current) => ({ ...current, month: t('goal.form.monthError') })); valid = false; }
            if (goal.type !== 'budget' && !goal.objective_date) { setGoalError((current) => ({ ...current, objective_date: t('goal.form.dateError') })); valid = false; }

            if (!valid) {
                return;
            }
        }

        index ? setStep(index) : setStep((current) => current + 1);
    }

    const save = async () => {
        if (isSaving) return;
        setIsSaving(true);
        try { await onSubmit({ ...goal, current: Number(goal.current) || 0, value: Number(goal.value), status: Number(goal.current) >= Number(goal.value) && Number(goal.value) > 0 ? 'completed' : 'pending' }); }
        finally { setIsSaving(false); }
    }

    return (
        <Modal>
            <div className="modal-heading">
                <div>
                    <p className="eyebrow">{initialGoal ? t('goal.form.edit') : t('goal.form.create')}</p>
                    <h2>{steps[step]}</h2>
                </div>
                <Button type="button" variant="ghost" onClick={onClose} aria-label={t('budget.cancel')}>
                    <X size={18} />
                </Button>
            </div>
            <div className="stepper">
                {steps.map((label, index) => (
                    <button className={index === step ? 'active' : ''} key={label} type="button" onClick={() =>completeStep(index)}>
                        {label}
                    </button>
                ))}
            </div>
            <div>
                <div className="form-stack">
                    {step === 0 &&
                        <>
                            <h4>{message}</h4>
                            <label>
                                {t('goal.form.type')}
                                <select value={goal.type} onChange={(e) => selectType(e) }>
                                    <option value="">{t('goal.form.chooseType')}</option>
                                    {goalType.map((type, index) => (
                                        <option key={index} value={type.value}>{t(`goal.form.goalTypes.${type.value}`)}</option>
                                    ))}
                                </select>
                                <small>{ goalError.type }</small>
                            </label>
                            { goal.type === 'budget' &&
                                <label>
                                    {t('goal.form.subtype')}
                                    <select value={goal.subtype} onChange={(e) => selectSubtype(e) }>
                                        <option value="">{t('goal.form.chooseSubtype')}</option>
                                        { goalSubType.map((type, index) => (
                                            <option key={index} value={type.value}>{t(`goal.form.subtypes.${type.value}`)}</option>
                                        ))}
                                    </select>
                                </label>
                            }       
                        </>
                    }
                    { step === 1 && <SecondForm goal={goal} setGoal={setGoal} goalError={goalError} t={t} monthNames={monthNames} /> }
                    { step === 2 && <GoalCard name={goal.name} target={goal.value} current={Number(goal.current) || 0} date={goal.objective_date} /> }
                </div>
                <div className="modal-actions">
                    <Button type="button" variant="secondary" className="form-cancel-button" onClick={onClose}>
                        {t('budget.cancel')}
                    </Button>
                    { step < 2 ? (
                         <Button type="button" onClick={() => completeStep() }>
                            {steps[step + 1]}
                        </Button>
                    ) : (
                        <Button type="button" disabled={isSaving} onClick={save}>
                            {t('goal.form.save')}
                        </Button>
                    )}
                </div>
            </div>
        </Modal>
    )
}

const SecondForm = ({ goal, setGoal, goalError, t, monthNames }) => {
    return (
        <>
            <div className="two-column">
                <label>
                    {t('goal.form.name')}
                    <input type="text" value={goal.name} onChange={(e) => setGoal({ ...goal, name: e.target.value })}/>
                    <small>{ goalError.name }</small>
                </label>
                
                <label>
                    {t('goal.form.value')}
                    <input type="number" value={goal.value} onChange={(e) => setGoal({ ...goal, value: e.target.value })}/>
                    <small>{ goalError.value }</small>
                </label>
            </div>
            {goal.type === 'budget' ? (
                <label>
                    {t('goal.form.month')}
                    <input
                        type="month"
                        value={goal.objective_date?.slice(0, 7) || ''}
                        onChange={(event) => {
                            const [year, month] = event.target.value.split('-');
                            setGoal({
                                ...goal,
                                month: month ? monthNames[Number(month) - 1] : '',
                                objective_date: month ? `${year}-${month}-01` : '',
                            });
                        }}
                        required
                    />
                    <small>{goalError.month}</small>
                </label>
            ) : (
                <label>
                    {t('goal.form.targetDate')}
                    <input type="date" value={goal.objective_date} onChange={(e) => setGoal({ ...goal, objective_date: e.target.value })} required />
                    <small>{goalError.objective_date}</small>
                </label>
            )}
        </>
    );
}

const getCurrentDate = () => {
    const currentDate = new Date();
    const year = currentDate.getFullYear();
    let month = currentDate.getMonth() + 1;
    if (month < 10) {
        month = `0${month}`;
    }
    let day = currentDate.getDate();
    if (day < 10) {
        day = `0${day}`;
    }

    return `${year}-${month}-${day}`;
}

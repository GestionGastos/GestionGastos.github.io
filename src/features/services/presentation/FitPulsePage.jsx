import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Activity, Check, CheckCircle2, CirclePlus, Clock3, Dumbbell, Pause, Play, RotateCcw, Timer, Upload, X, Trash2 } from 'lucide-react';
import { PublicLayout } from '../../../shared/presentation/PublicLayout.jsx';
import { useAuth } from '../../auth/presentation/useAuth.js';
import { useI18n } from '../../../shared/i18n/I18nProvider.jsx';
import { getServiceRecords, createServiceRecord } from '../infrastructure/serviceRepository.js';
import { authHeaders, httpClient } from '../../../shared/infrastructure/httpClient.js';
import { getUserPreferences, updateUserPreferences } from '../infrastructure/serviceRepository.js';

const ROUTINES = '/fitness/routines';
const EXERCISES = '/fitness/exercises';
const WEEKDAYS = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];

export function FitPulsePage() {
  const { token } = useAuth();
  const { t, locale } = useI18n();
  const [routines, setRoutines] = useState([]);
  const [sessionHistory, setSessionHistory] = useState([]);
  const [exerciseTypes, setExerciseTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [session, setSession] = useState(null);
  const [seconds, setSeconds] = useState(0);
  const [saving, setSaving] = useState(false);
  const [restSeconds, setRestSeconds] = useState(() => Math.max(0, Number(localStorage.getItem('fitpulse.restSeconds') ?? 60)));
  const [selectedRoutineId, setSelectedRoutineId] = useState('');
  const lastSignal = useRef('');
  const reload = useCallback(async () => { setLoading(true); try { const year = new Date().getFullYear(); const params = new URLSearchParams({ from: new Date(year, 0, 1).toISOString(), to: new Date(year, 11, 31, 23, 59, 59).toISOString() }); const [nextRoutines, nextExercises, preferences, history] = await Promise.all([getServiceRecords(ROUTINES, token, 'routines'), getServiceRecords(EXERCISES, token, 'exercises'), getUserPreferences(token), httpClient(`/fitness/sessions?${params}`, { headers: authHeaders(token) })]); setRoutines(nextRoutines.filter((routine) => routine.active !== false)); setExerciseTypes(nextExercises); setSessionHistory(history?.sessions ?? []); const rest = preferences?.preferences?.fitnessRestSeconds ?? preferences?.fitnessRestSeconds; if (Number.isInteger(rest)) { setRestSeconds(rest); localStorage.setItem('fitpulse.restSeconds', String(rest)); } setError(''); } catch { setError(t('fitpulse.loadError')); } finally { setLoading(false); } }, [token, t]);
  useEffect(() => { reload(); }, [reload]);

  useEffect(() => {
    if (!session?.running || seconds <= 0) return undefined;
    const timer = window.setInterval(() => setSeconds((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [session?.running, seconds]);

  useEffect(() => {
    if (!session || seconds !== 0 || !session.running) return;
    if (session.phase === 'exercise') {
      if (session.index < session.routine.exercises.length - 1 && restSeconds > 0) { setSession((current) => ({ ...current, phase: 'rest' })); setSeconds(restSeconds); }
      else if (session.index < session.routine.exercises.length - 1) { setSession((current) => ({ ...current, phase: 'exercise', index: current.index + 1 })); setSeconds(Number(session.routine.exercises[session.index + 1]?.durationSeconds) || 45); }
      else finishSession(session);
    } else { setSession((current) => ({ ...current, phase: 'exercise', index: current.index + 1 })); setSeconds(Number(session.routine.exercises[session.index + 1]?.durationSeconds) || 45); }
  }, [seconds, session, restSeconds]);

  useEffect(() => {
    if (!session) return;
    const key = `${session.phase}:${session.index}`;
    if (lastSignal.current === key) return;
    lastSignal.current = key;
    signalTone();
  }, [session?.phase, session?.index]);

  const finished = sessionHistory.filter((item) => item.status === 'completed');
  const selectedRoutine = routines.find((routine) => routine._id === selectedRoutineId) ?? routines[0] ?? null;
  const todaySessions = finished.filter((item) => new Date(item.scheduledDate).toDateString() === new Date().toDateString());
  const todayMinutes = Math.round(todaySessions.reduce((total, item) => total + Number(item.actualDurationSeconds || 0), 0) / 60);
  const completedExercises = finished.reduce((total, item) => total + (item.exercises ?? []).filter((exercise) => exercise.completed).length, 0);
  const weeklyStreak = useMemo(() => {
    const completedDays = new Set(finished.map((session) => new Date(session.scheduledDate).toDateString()));
    let streak = 0;
    for (let offset = 0; offset < 7; offset += 1) { const date = new Date(); date.setDate(date.getDate() - offset); if (completedDays.has(date.toDateString())) streak += 1; else if (offset) break; }
    return streak;
  }, [finished]);

  const finishSession = async (runningSession) => {
    if (saving) return;
    setSaving(true);
    try {
      await httpClient(`/fitness/sessions/${runningSession.backendSession._id}/complete`, { method: 'POST', headers: authHeaders(token), body: JSON.stringify({}) });
      setSession(null);
      setSeconds(0);
      setNotice(t('fitpulse.completed'));
      await reload();
    } catch { setError(t('fitpulse.saveError')); }
    finally { setSaving(false); }
  };

  const startSession = async (routine) => {
    if (saving || !routine.exercises?.length) return;
    setSaving(true);
    setError('');
    try {
      const created = await httpClient('/fitness/sessions', { method: 'POST', headers: authHeaders(token), body: JSON.stringify({ routine: routine._id, scheduledDate: new Date().toISOString() }) });
      const started = await httpClient(`/fitness/sessions/${created.session._id}`, { method: 'PATCH', headers: authHeaders(token), body: JSON.stringify({ status: 'in_progress', currentExerciseIndex: 0, currentPhase: 'exercise', secondsRemaining: Number(routine.exercises[0]?.durationSeconds) || 45 }) });
      setSession({ routine, backendSession: started.session, index: 0, phase: 'exercise', running: true, completedIndices: new Set() }); setSeconds(Number(routine.exercises[0]?.durationSeconds) || 45);
    } catch { setError(t('fitpulse.saveError')); }
    finally { setSaving(false); }
  };

  const markExerciseComplete = async (index) => {
    if (!session || saving) return;
    const completedIndices = new Set(session.completedIndices ?? []);
    if (completedIndices.has(index)) completedIndices.delete(index);
    else completedIndices.add(index);
    const exercises = session.routine.exercises.map((item, exerciseIndex) => ({
      exerciseType: item.exerciseType?._id ?? item.exerciseType,
      sets: item.sets,
      repetitions: item.repetitions,
      durationSeconds: item.durationSeconds,
      notes: item.notes,
      completed: completedIndices.has(exerciseIndex),
    }));
    setSaving(true);
    try {
      const result = await httpClient(`/fitness/sessions/${session.backendSession._id}`, {
        method: 'PATCH',
        headers: authHeaders(token),
        body: JSON.stringify({ exercises }),
      });
      setSession((current) => current ? { ...current, completedIndices, backendSession: result.session } : current);
    } catch { setError(t('fitpulse.saveError')); }
    finally { setSaving(false); }
  };

  const moveToExercise = async (index) => {
    if (!session || saving) return;
    const nextIndex = Math.max(0, Math.min(index, session.routine.exercises.length - 1));
    const remaining = Number(session.routine.exercises[nextIndex]?.durationSeconds) || 45;
    setSaving(true);
    try {
      const response = await httpClient(`/fitness/sessions/${session.backendSession._id}`, {
        method: 'PATCH',
        headers: authHeaders(token),
        body: JSON.stringify({ currentExerciseIndex: nextIndex, currentPhase: 'exercise', secondsRemaining: remaining }),
      });
      setSession((current) => current ? { ...current, index: nextIndex, phase: 'exercise', backendSession: response.session } : current);
      setSeconds(remaining);
    } catch { setError(t('fitpulse.saveError')); }
    finally { setSaving(false); }
  };

  const removeRoutine = async (routine) => {
    if (!window.confirm(t('fitpulse.deleteConfirm', { name: routine.name }))) return;
    setSaving(true); setError('');
    try { const response = await httpClient(`${ROUTINES}/${routine._id}`, { method: 'DELETE', headers: authHeaders(token) }); setRoutines((current) => current.filter((item) => item._id !== routine._id)); setNotice(response.archived ? t('fitpulse.archived') : t('fitpulse.deleted')); }
    catch { setError(t('fitpulse.saveError')); }
    finally { setSaving(false); }
  };

  const importWorkbook = async (event) => {
    const file = event.currentTarget.files?.[0]; if (!file) return;
    setSaving(true); setError('');
    try {
      const XLSX = await import('xlsx');
      const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
      const rows = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { defval: '' });
      const groups = new Map();
      for (const row of rows) {
        const key = `${row.routine_name}|${String(row.date).slice(0,10)}`;
        const exercise = exerciseTypes.find((item) => item.name.toLowerCase() === String(row.exercise_name).trim().toLowerCase());
        if (!exercise) throw new Error(`EXERCISE:${row.exercise_name}`);
        const record = groups.get(key) ?? { name: String(row.routine_name).trim(), date: new Date(row.date).toISOString(), monthlyGoal: Number(row.monthly_goal) || 12, active: true, exercises: [] };
        record.exercises.push({ exerciseType: exercise._id, sets: Number(row.sets) || 3, repetitions: Number(row.repetitions) || 10, durationSeconds: Number(row.duration_seconds) || undefined, order: record.exercises.length, notes: String(row.notes || '') }); groups.set(key, record);
      }
      const created = await Promise.all([...groups.values()].map((routine) => createServiceRecord(ROUTINES, token, routine)));
      setRoutines((current) => [...created.map((item) => item.routine).filter(Boolean), ...current]); setNotice(t('fitpulse.imported'));
    } catch (caught) { setError(caught.message.startsWith('EXERCISE:') ? t('fitpulse.exerciseMissing', { name: caught.message.slice(9) }) : t('fitpulse.importError')); }
    finally { setSaving(false); event.currentTarget.value = ''; }
  };

  const saveRoutine = async (event) => {
    event.preventDefault(); const form = event.currentTarget; setSaving(true); setError('');
    const data = new FormData(form); const selectedDays = data.getAll('weekday');
    const rawExercises = form.querySelectorAll('[data-exercise-row]');
    const exerciseRows = [...rawExercises].map((row, order) => ({ exerciseType: row.querySelector('[name="exerciseType"]').value, sets: Number(row.querySelector('[name="sets"]').value), repetitions: Number(row.querySelector('[name="repetitions"]').value), durationSeconds: Number(row.querySelector('[name="durationSeconds"]')?.value) || undefined, order, notes: row.querySelector('[name="notes"]').value })).filter((row) => row.exerciseType);
    try {
      const startDate = new Date(`${data.get('date')}T12:00:00`);
      const daysOfWeek = selectedDays.map((day) => WEEKDAYS.indexOf(day) === 6 ? 0 : WEEKDAYS.indexOf(day) + 1);
      if (!daysOfWeek.length) daysOfWeek.push(startDate.getDay());
      await updateUserPreferences(token, { fitnessRestSeconds: restSeconds });
      const saved = await createServiceRecord(ROUTINES, token, { name: String(data.get('name')).trim(), date: startDate.toISOString(), monthlyGoal: Number(data.get('monthlyGoal')) || 1, exercises: exerciseRows, active: true, recurrence: { daysOfWeek, startDate: startDate.toISOString(), timeZone: 'America/Bogota' } });
      setRoutines((current) => [saved.routine, ...current]); setNotice(t('fitpulse.created')); setOpen(false); form.reset();
    } catch { setError(t('fitpulse.saveError')); }
    finally { setSaving(false); }
  };

  const addExerciseRow = () => {
    const row = document.createElement('div'); row.className = 'fitpulse-exercise-row'; row.dataset.exerciseRow = 'true';
    row.innerHTML = `<label>${t('fitpulse.exercise')}<select name="exerciseType" required>${exerciseTypes.map((item) => `<option value="${escapeAttr(item._id)}">${escapeText(item.name)}</option>`).join('')}</select></label><label>${t('fitpulse.sets')}<input name="sets" type="number" min="1" value="3" required /></label><label>${t('fitpulse.repetitions')}<input name="repetitions" type="number" min="1" value="10" required /></label><label>${t('fitpulse.durationSeconds')}<input name="durationSeconds" type="number" min="1" value="45" /></label><label>${t('fitpulse.notes')}<input name="notes" /></label><button type="button" aria-label="${escapeAttr(t('common.cancel'))}" data-remove-row>×</button>`;
    row.querySelector('[data-remove-row]').addEventListener('click', () => row.remove()); document.getElementById('fitpulse-exercise-rows')?.append(row);
  };

  const changeRestDuration = async (amount) => {
    const next = Math.max(0, Math.min(180, restSeconds + amount));
    try {
      await updateUserPreferences(token, { fitnessRestSeconds: next });
      setRestSeconds(next);
      localStorage.setItem('fitpulse.restSeconds', String(next));
    } catch {
      setError(t('fitpulse.restSaveError'));
    }
  };

  const updateSessionTimer = async (nextSeconds) => {
    if (!session || saving) return;
    const previousSeconds = seconds;
    setSaving(true);
    setSeconds(nextSeconds);
    try {
      const response = await httpClient(`/fitness/sessions/${session.backendSession._id}`, {
        method: 'PATCH',
        headers: authHeaders(token),
        body: JSON.stringify({ currentExerciseIndex: session.index, currentPhase: session.phase, secondsRemaining: nextSeconds }),
      });
      setSession((current) => current ? { ...current, backendSession: response.session } : current);
    } catch {
      setSeconds(previousSeconds);
      setError(t('fitpulse.saveError'));
    } finally { setSaving(false); }
  };

  const toggleSession = async () => {
    if (!session || saving) return;
    const running = !session.running;
    setSaving(true);
    try {
      const response = await httpClient(`/fitness/sessions/${session.backendSession._id}`, {
        method: 'PATCH',
        headers: authHeaders(token),
        body: JSON.stringify({ status: running ? 'in_progress' : 'paused', currentExerciseIndex: session.index, currentPhase: session.phase, secondsRemaining: seconds }),
      });
      setSession((current) => current ? { ...current, running, backendSession: response.session } : current);
    } catch { setError(t('fitpulse.saveError')); }
    finally { setSaving(false); }
  };

  const activeMinutes = todayMinutes + (session?.running && session.backendSession.startedAt
    ? Math.floor((Date.now() - new Date(session.backendSession.startedAt).getTime()) / 60000)
    : 0);
  const exerciseCount = completedExercises;

  return (
    <PublicLayout>
      <main className="suite-page fitpulse-page">
        <header className="fitpulse-header">
          <div>
            <p className="suite-eyebrow"><span />FitPulse · {t('fitpulse.active')}</p>
            <h1>{t('fitpulse.dashboardTitle')}</h1>
            <p>{t('fitpulse.dashboardSubtitle')}</p>
          </div>
          <div className="suite-header-actions">
            <a className="suite-button suite-button--secondary" href="/fitpulse-routine-template.xlsx" download>
              <Upload size={16} />{t('fitpulse.template')}
            </a>
            <label className="suite-button suite-button--secondary fitpulse-import">
              {t('fitpulse.import')}
              <input type="file" accept=".xlsx,.xls" onChange={importWorkbook} hidden disabled={saving} />
            </label>
            <button className="suite-button suite-button--primary" type="button" onClick={() => setOpen(true)}>
              <CirclePlus size={18} />{t('fitpulse.newRoutine')}
            </button>
          </div>
        </header>

        {notice ? <p className="suite-notice" role="status">{notice}</p> : null}
        {error ? <p className="form-feedback form-feedback--error" role="alert">{error}</p> : null}

        <section className="fitpulse-metrics" aria-label={t('fitpulse.activitySummary')}>
          <Stat icon={<Timer />} label={t('fitpulse.activeMinutes')} value={`${activeMinutes} ${t('fitpulse.minutes')}`} detail={t('fitpulse.today')} />
          <Stat icon={<CheckCircle2 />} label={t('fitpulse.sessions')} value={finished.length} detail={t('fitpulse.allTime')} />
          <Stat icon={<Dumbbell />} label={t('fitpulse.completedExercises')} value={exerciseCount} detail={t('fitpulse.savedExercises')} />
          <Stat icon={<Activity />} label={t('fitpulse.streak')} value={`${weeklyStreak}/7`} detail={t('fitpulse.daysThisWeek')} />
        </section>

        {session ? (
          <section className="fitpulse-active-banner" aria-live="polite">
            <span className="fitpulse-active-dot" />
            <div><strong>{t('fitpulse.live')}</strong><small>{session.routine.name} · {session.index + 1} / {session.routine.exercises.length}</small></div>
            <strong className="fitpulse-active-time">{formatSeconds(seconds)}</strong>
            <button type="button" className="suite-button suite-button--secondary" disabled={saving} onClick={() => finishSession(session)}>{t('fitpulse.finish')}</button>
          </section>
        ) : null}

        <section className="suite-panel fitpulse-routine-panel">
          <div className="suite-panel-heading">
            <div><h2>{t('fitpulse.routines')}</h2><p>{t('fitpulse.routinesHelp')}</p></div>
            <span className="fitpulse-record-count">{t('fitpulse.routineCount', { count: routines.length })}</span>
          </div>
          {loading ? <p role="status">{t('goal.loading')}</p> : !routines.length ? (
            <div className="suite-empty-state"><p>{t('fitpulse.empty')}</p><button type="button" className="suite-button suite-button--primary" onClick={() => setOpen(true)}>{t('fitpulse.start')}</button></div>
          ) : (
            <>
              <div className="fitpulse-routine-tabs" role="tablist" aria-label={t('fitpulse.routines')}>
                {routines.map((routine) => (
                  <button key={routine._id} type="button" role="tab" aria-selected={selectedRoutine?._id === routine._id} disabled={Boolean(session && session.routine._id !== routine._id)} onClick={() => setSelectedRoutineId(routine._id)}>
                    <Dumbbell size={15} /><span>{routine.name}</span><small>{t('fitpulse.exerciseCount', { count: routine.exercises?.length ?? 0 })}</small>
                  </button>
                ))}
                <button type="button" className="fitpulse-add-routine-tab" onClick={() => setOpen(true)}><CirclePlus size={15} />{t('fitpulse.newRoutine')}</button>
              </div>

              {selectedRoutine ? (
                <div className="fitpulse-workout-layout">
                  <div className="fitpulse-exercise-list">
                    <div className="fitpulse-selected-routine">
                      <span className="fitpulse-exercise-icon"><Activity size={21} /></span>
                      <div><small>{t('fitpulse.selectedRoutine')}</small><h3>{selectedRoutine.name}</h3><p>{t('fitpulse.firstSessionDate')}: {new Date(selectedRoutine.date).toLocaleDateString(locale === 'en' ? 'en-US' : 'es-CO')}</p></div>
                      {!session ? <button type="button" className="suite-button suite-button--primary" disabled={!selectedRoutine.exercises?.length} onClick={() => startSession(selectedRoutine)}><Play size={16} />{t('fitpulse.begin')}</button> : null}
                      <button type="button" className="fitpulse-delete-button" disabled={saving || Boolean(session)} onClick={() => removeRoutine(selectedRoutine)} aria-label={`${t('common.delete')} ${selectedRoutine.name}`}><Trash2 size={17} /></button>
                    </div>
                    {!selectedRoutine.exercises?.length ? <p className="suite-empty-state">{t('fitpulse.noExercises')}</p> : selectedRoutine.exercises.map((exercise, index) => {
                      const isCurrent = Boolean(session && session.routine._id === selectedRoutine._id && session.index === index && session.phase === 'exercise');
                      const isComplete = Boolean(session && session.routine._id === selectedRoutine._id && session.completedIndices?.has(index));
                      return (
                        <article className={`fitpulse-exercise-card${isCurrent ? ' is-current' : ''}${isComplete ? ' is-complete' : ''}`} key={exercise._id ?? index}>
                          <span className="fitpulse-exercise-order">{index + 1}</span>
                          <div className="fitpulse-exercise-info"><h4>{exerciseName(exercise, exerciseTypes)}</h4><p>{exercise.sets || '—'} {t('fitpulse.sets').toLowerCase()} · {exercise.repetitions || '—'} {t('fitpulse.repetitions').toLowerCase()}{exercise.durationSeconds ? ` · ${exercise.durationSeconds} ${t('fitpulse.seconds')}` : ''}</p>{exercise.notes ? <small>{exercise.notes}</small> : null}</div>
                          {session?.routine._id === selectedRoutine._id ? <button type="button" className={`fitpulse-check-button${isComplete ? ' is-complete' : ''}`} disabled={saving} onClick={() => markExerciseComplete(index)} aria-label={isComplete ? t('fitpulse.markIncomplete') : t('fitpulse.markComplete')}>{isComplete ? <Check size={17} /> : <span />}</button> : <span className="fitpulse-exercise-duration">{exercise.durationSeconds ? `${exercise.durationSeconds} ${t('fitpulse.seconds')}` : t('fitpulse.routineExercise')}</span>}
                        </article>
                      );
                    })}
                    {session && session.routine._id === selectedRoutine._id ? (
                      <div className="fitpulse-session-controls">
                        <button type="button" className="suite-button suite-button--secondary" disabled={saving || session.index === 0} onClick={() => moveToExercise(session.index - 1)}><RotateCcw size={15} />{t('fitpulse.previous')}</button>
                        <button type="button" className="suite-button suite-button--primary" disabled={saving || session.index >= selectedRoutine.exercises.length - 1} onClick={() => moveToExercise(session.index + 1)}><Play size={15} />{t('fitpulse.next')}</button>
                      </div>
                    ) : null}
                  </div>

                  <aside className="fitpulse-session-sidebar">
                    <section className="fitpulse-rest-card">
                      <div className="fitpulse-rest-heading"><span><Clock3 size={17} /></span><div><strong>{session?.phase === 'rest' ? t('fitpulse.rest') : t('fitpulse.restBetweenSets')}</strong><small>{t('fitpulse.restHelp')}</small></div></div>
                      <strong className="fitpulse-rest-timer">{formatSeconds(session?.phase === 'rest' ? seconds : restSeconds)}</strong>
                      <div className="fitpulse-rest-settings">
                        <button type="button" onClick={() => changeRestDuration(-15)} disabled={restSeconds <= 0 || saving}>−15s</button>
                        <span>{restSeconds} {t('fitpulse.seconds')}</span>
                        <button type="button" onClick={() => changeRestDuration(15)} disabled={restSeconds >= 180 || saving}>+15s</button>
                      </div>
                      {session ? <div className="fitpulse-timer-controls"><button type="button" className="suite-button suite-button--secondary" disabled={saving} onClick={() => session.phase === 'rest' ? updateSessionTimer(restSeconds) : updateSessionTimer(seconds + 30)}>+30s</button><button type="button" className="suite-button suite-button--secondary" disabled={saving} onClick={() => updateSessionTimer(restSeconds)}><RotateCcw size={14} />{t('fitpulse.reset')}</button><button type="button" className="suite-button suite-button--primary" disabled={saving} onClick={toggleSession}>{session.running ? <Pause size={14} /> : <Play size={14} />}{session.running ? t('fitpulse.pause') : t('fitpulse.resume')}</button></div> : null}
                    </section>
                    <section className="fitpulse-sync-card"><div><CheckCircle2 size={17} /><strong>{t('fitpulse.accountSync')}</strong></div><p>{t('fitpulse.accountSyncHelp')}</p><span><i />{t('fitpulse.savedToAccount')}</span></section>
                  </aside>
                </div>
              ) : null}
            </>
          )}
        </section>

        <section className="suite-panel fitpulse-history-panel">
          <div className="suite-panel-heading"><div><h2>{t('fitpulse.historyTitle')}</h2><p>{t('fitpulse.historyHelp')}</p></div></div>
          {!finished.length ? <p className="suite-empty-state">{t('fitpulse.noHistory')}</p> : (
            <div className="fitpulse-history-list">{finished.slice(0, 8).map((item) => (
              <article key={item._id}><span className="fitpulse-history-icon"><CheckCircle2 size={17} /></span><div><strong>{item.routine?.name ?? routines.find((routine) => routine._id === item.routine)?.name ?? t('fitpulse.session')}</strong><small>{new Date(item.scheduledDate).toLocaleString(locale === 'en' ? 'en-US' : 'es-CO')}</small></div><span>{Math.round(Number(item.actualDurationSeconds || 0) / 60)} {t('fitpulse.minutes')}</span></article>
            ))}</div>
          )}
        </section>

        {open ? (
          <div className="modal-backdrop" role="presentation">
            <section className="modal-sheet fitpulse-modal" role="dialog" aria-modal="true" aria-labelledby="fitpulse-modal-title">
              <header className="modal-heading"><h2 id="fitpulse-modal-title">{t('fitpulse.newRoutine')}</h2><button type="button" aria-label={t('common.cancel')} onClick={() => setOpen(false)}><X size={18} /></button></header>
              <form className="form-stack" onSubmit={saveRoutine}>
                <label>{t('fitpulse.routineName')}<input name="name" required /></label>
                <label>{t('fitpulse.firstSessionDate')}<input name="date" type="date" defaultValue={new Date().toISOString().slice(0, 10)} required /></label>
                <label>{t('fitpulse.monthlyGoal')}<input name="monthlyGoal" type="number" min="1" defaultValue="12" /></label>
                <fieldset className="fitpulse-weekdays"><legend>{t('fitpulse.repeatDays')}</legend>{WEEKDAYS.map((day) => <label key={day}><input type="checkbox" name="weekday" value={day} />{t(`fitpulse.days.${day}`)}</label>)}</fieldset>
                <div id="fitpulse-exercise-rows"><div className="fitpulse-exercise-row" data-exercise-row="true"><label>{t('fitpulse.exercise')}<select name="exerciseType" required defaultValue=""><option value="" disabled>{t('fitpulse.chooseExercise')}</option>{exerciseTypes.map((item) => <option value={item._id} key={item._id}>{item.name}</option>)}</select></label><label>{t('fitpulse.sets')}<input name="sets" type="number" min="1" defaultValue="3" required /></label><label>{t('fitpulse.repetitions')}<input name="repetitions" type="number" min="1" defaultValue="10" required /></label><label>{t('fitpulse.durationSeconds')}<input name="durationSeconds" type="number" min="1" defaultValue="45" /></label><label>{t('fitpulse.notes')}<input name="notes" /></label></div></div>
                <button type="button" className="suite-button suite-button--secondary" onClick={addExerciseRow}><CirclePlus size={16} />{t('fitpulse.addExercise')}</button>
                <div className="modal-actions"><button type="button" className="suite-button suite-button--secondary" onClick={() => setOpen(false)}>{t('common.cancel')}</button><button type="submit" className="suite-button suite-button--primary" disabled={saving || !exerciseTypes.length}>{saving ? t('budget.saving') : t('common.saveChanges')}</button></div>
              </form>
            </section>
          </div>
        ) : null}
      </main>
    </PublicLayout>
  );
}

function Stat({ icon, label, value, detail }) {
  return <article className="suite-stat-card fitpulse-stat-card"><span className="fitpulse-stat-icon">{icon}</span><small>{label}</small><strong>{value}</strong>{detail ? <p>{detail}</p> : null}</article>;
}
function exerciseName(exercise, types) { return types.find((item) => item._id === (exercise.exerciseType?._id ?? exercise.exerciseType))?.name ?? '—'; }
function formatSeconds(value) { return `${String(Math.floor(value / 60)).padStart(2,'0')}:${String(value % 60).padStart(2,'0')}`; }
function recurringDates(start, selected, occurrences) { const wanted = new Set(selected.map((day) => WEEKDAYS.indexOf(day) + 1)); const dates = []; const cursor = new Date(start); while (dates.length < selected.length * occurrences) { const weekday = cursor.getDay() || 7; if (wanted.has(weekday) && cursor >= start) dates.push(new Date(cursor)); cursor.setDate(cursor.getDate() + 1); } return dates; }
function signalTone() { try { const Audio = window.AudioContext || window.webkitAudioContext; if (!Audio) return; const context = new Audio(); const oscillator = context.createOscillator(); const gain = context.createGain(); oscillator.frequency.value = 880; gain.gain.value = .08; oscillator.connect(gain); gain.connect(context.destination); oscillator.start(); oscillator.stop(context.currentTime + .16); oscillator.onended = () => context.close(); } catch { /* Audio is an enhancement; the timer remains usable without it. */ } }
function escapeText(value) { return String(value).replace(/[&<>"']/g, (char) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[char])); }
function escapeAttr(value) { return escapeText(value); }

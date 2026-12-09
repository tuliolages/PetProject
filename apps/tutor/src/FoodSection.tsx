import { createReference, normalizeErrorString } from '@medplum/core';
import type { Observation, Patient } from '@medplum/fhirtypes';
import { useMedplum, useMedplumProfile } from '@medplum/react-hooks';
import { useMemo, useState, type FormEvent } from 'react';
import { useData } from './data';
import {
  FOOD, SYS, customFoodCode, foodOptions, formatDate, keyTimestamp, localTimestamp, newFoodIntake, readIntake, recordKey,
  type Acceptance, type AmountUnit, type Intake,
} from './fhir';
import { FOOD_TYPES, type Food, type FoodType } from './foods';
import { t } from './i18n';
import { OriginBadge, Section, findGuardian } from './ui';

const OTHER = '__other__';
const RECENT = 5;
const TOP = 5;

/** Counts values, most frequent first. */
function ranking<T>(items: T[], key: (x: T) => string | undefined): [string, number][] {
  const counts = new Map<string, number>();
  for (const item of items) {
    const k = key(item);
    if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], t.locale));
}

export function FoodSection({ pet, intakes }: { pet: Patient; intakes: Observation[] }) {
  const medplum = useMedplum();
  const profile = useMedplumProfile();
  const { status, snapshot, refresh } = useData();
  const offline = status === 'offline';

  const [choice, setChoice] = useState('');
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<FoodType>('sachet');
  const [newBrand, setNewBrand] = useState('');
  const [amount, setAmount] = useState('');
  const [unit, setUnit] = useState<AmountUnit>('unit');
  const [acceptance, setAcceptance] = useState<Acceptance>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string }>();

  // Options include foods added for ANY pet, so a new food typed once is offered everywhere.
  const options = useMemo(() => foodOptions(snapshot?.foodIntakes ?? []), [snapshot]);
  const read = useMemo(() => intakes.map((o) => ({ o, i: readIntake(o) })), [intakes]);
  const eaten = read.filter((r) => r.i.acceptance !== 'refused');

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    let food: Food | undefined;
    let custom = false;
    if (choice === OTHER) {
      const name = newName.trim();
      if (!name) return setMessage({ kind: 'error', text: t.food.pickFood });
      food = { code: customFoodCode(name), name, type: newType, brand: newBrand.trim() };
      custom = true;
    } else {
      const opt = options.find((o) => `${o.custom ? 'c' : 'k'}:${o.food.code}` === choice);
      if (!opt) return setMessage({ kind: 'error', text: t.food.pickFood });
      ({ food, custom } = opt);
    }
    let parsedAmount: Intake['amount'];
    if (amount.trim()) {
      const n = Number(amount.trim().replace(',', '.'));
      if (!Number.isFinite(n) || n <= 0 || n > 5000) return setMessage({ kind: 'error', text: t.food.invalidAmount });
      parsedAmount = { value: n, unit };
    }
    setBusy(true);
    setMessage(undefined);
    try {
      // Owner screen: always "now". The key blocks double taps within the same minute.
      const timestamp = localTimestamp();
      const key = await recordKey(['alimento', pet.id as string, keyTimestamp(timestamp), custom ? FOOD.ownerFood : FOOD.catalog, food.code]);
      const guardian = await findGuardian(medplum, profile, pet);
      await medplum.createResourceIfNoneExist(
        newFoodIntake(createReference(pet), guardian && createReference(guardian), { food, custom, amount: parsedAmount, acceptance }, timestamp, key),
        `identifier=${SYS.record}|${key}`
      );
      setChoice(''); setNewName(''); setNewBrand(''); setAmount(''); setAcceptance(undefined);
      setMessage({ kind: 'ok', text: t.food.saved });
      await refresh();
    } catch (err) {
      setMessage({ kind: 'error', text: normalizeErrorString(err) });
    } finally {
      setBusy(false);
    }
  }

  async function markError(o: Observation, name: string) {
    if (!window.confirm(t.food.confirmMarkError(name, formatDate(o.effectiveDateTime, true)))) return;
    try {
      await medplum.updateResource<Observation>({ ...o, status: 'entered-in-error' });
      await refresh();
    } catch (err) {
      setMessage({ kind: 'error', text: normalizeErrorString(err) });
    }
  }

  const topFoods = ranking(eaten, (r) => r.i.food.name).slice(0, TOP);
  const topFlavors = ranking(eaten, (r) => (r.i.food.flavor ? t.food.flavorNames[r.i.food.flavor] : undefined)).slice(0, TOP);
  const topBrands = ranking(eaten, (r) => r.i.food.brand || undefined).slice(0, TOP);
  const refused = ranking(read.filter((r) => r.i.acceptance === 'refused'), (r) => r.i.food.name);
  const summary = (list: [string, number][]) => list.map(([name, n]) => `${name} ${t.food.times(n)}`).join(' · ');

  return (
    <Section title={t.food.title}>
      {!offline && (
        <form className="food-form" onSubmit={onSubmit}>
          <label>
            {t.food.food}
            <select value={choice} onChange={(e) => setChoice(e.target.value)} required>
              <option value="" disabled>{t.food.choose}</option>
              {FOOD_TYPES.map((type) => {
                const group = options.filter((o) => o.food.type === type);
                return group.length ? (
                  <optgroup key={type} label={t.food.types[type]}>
                    {group.map(({ food, custom }) => (
                      <option key={`${custom ? 'c' : 'k'}:${food.code}`} value={`${custom ? 'c' : 'k'}:${food.code}`}>{food.name}</option>
                    ))}
                  </optgroup>
                ) : null;
              })}
              <option value={OTHER}>{t.food.other}</option>
            </select>
          </label>

          {choice === OTHER && (
            <div className="new-food">
              <label>{t.food.newName}<input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={t.food.newNamePlaceholder} required /></label>
              <label>
                {t.food.type}
                <select value={newType} onChange={(e) => setNewType(e.target.value as FoodType)}>
                  {FOOD_TYPES.map((type) => <option key={type} value={type}>{t.food.types[type]}</option>)}
                </select>
              </label>
              <label>{t.food.brand}<input value={newBrand} onChange={(e) => setNewBrand(e.target.value)} /></label>
            </div>
          )}

          <div className="amount">
            <label>{t.food.amount}<input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
            <select value={unit} onChange={(e) => setUnit(e.target.value as AmountUnit)} aria-label={t.food.amount}>
              <option value="unit">{t.food.units.unit}</option>
              <option value="g">{t.food.units.g}</option>
            </select>
          </div>

          <fieldset className="chips">
            <legend>{t.food.acceptance}</legend>
            {(['all', 'partial', 'refused'] as Acceptance[]).map((a) => (
              <button key={a} type="button" className={`chip${acceptance === a ? ' on' : ''}`} aria-pressed={acceptance === a} onClick={() => setAcceptance(acceptance === a ? undefined : a)}>
                {t.food.acceptances[a]}
              </button>
            ))}
          </fieldset>

          <button className="button block" disabled={busy}>{busy ? t.food.saving : t.food.save}</button>
        </form>
      )}
      {offline && <p className="hint">{t.offline.readOnly}</p>}
      {message && <p className={message.kind === 'ok' ? 'success' : 'error'}>{message.text}</p>}

      {!read.length ? <p className="empty">{t.food.none}</p> : (
        <>
          <h3>{t.food.favorites}</h3>
          <ul className="rows">
            {topFoods.map(([name, n]) => <li key={name}><span className="main">{name}</span><strong>{t.food.times(n)}</strong></li>)}
          </ul>
          {topFlavors.length > 0 && <p className="hint"><strong>{t.food.flavors}:</strong> {summary(topFlavors)}</p>}
          {topBrands.length > 0 && <p className="hint"><strong>{t.food.brands}:</strong> {summary(topBrands)}</p>}
          {refused.length > 0 && <p className="hint"><strong>{t.food.refused}:</strong> {summary(refused)}</p>}

          <h3>{t.food.recent}</h3>
          <ul className="rows">
            {read.slice(0, RECENT).map(({ o, i }) => (
              <li key={o.id}>
                <span className="main">
                  {i.food.name}
                  <small>
                    {formatDate(o.effectiveDateTime, true)}
                    {i.amount && ` · ${i.amount.value.toLocaleString(t.locale)} ${t.food.units[i.amount.unit]}`}
                    {i.acceptance && ` · ${t.food.acceptances[i.acceptance]}`}
                  </small>
                </span>
                <OriginBadge resource={o} />
                {!offline && <button className="icon" onClick={() => markError(o, i.food.name)} aria-label={t.weight.markError} title={t.weight.markError}>⋯</button>}
              </li>
            ))}
          </ul>
        </>
      )}
    </Section>
  );
}

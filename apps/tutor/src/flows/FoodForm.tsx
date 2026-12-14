import { createReference, normalizeErrorString } from '@medplum/core';
import type { Patient } from '@medplum/fhirtypes';
import { useMedplum, useMedplumProfile } from '@medplum/react-hooks';
import { useMemo, useState, type FormEvent } from 'react';
import { useData } from '../data';
import {
  FOOD, SYS, customFoodCode, foodOptions, keyTimestamp, localTimestamp, newFoodIntake, petName, recordKey,
  type Acceptance, type AmountUnit, type Intake,
} from '../fhir';
import { FOOD_TYPES, type Food, type FoodType } from '../foods';
import { t } from '../i18n';
import { go, petPath } from '../nav';
import { findGuardian } from '../ui';
import { FlowShell } from './FlowShell';

const OTHER = '__other__';
const optionValue = (custom: boolean, code: string) => `${custom ? 'c' : 'k'}:${code}`;

export function FoodForm({ pet }: { pet: Patient }) {
  const medplum = useMedplum();
  const profile = useMedplumProfile();
  const { snapshot, submit } = useData();
  const [choice, setChoice] = useState('');
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<FoodType>('sachet');
  const [newBrand, setNewBrand] = useState('');
  const [amount, setAmount] = useState('');
  const [unit, setUnit] = useState<AmountUnit>('unit');
  const [acceptance, setAcceptance] = useState<Acceptance>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  // Options include foods added for ANY pet, so a new food typed once is offered everywhere.
  const options = useMemo(() => foodOptions(snapshot?.foodIntakes ?? []), [snapshot]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    let food: Food | undefined;
    let custom = false;
    if (choice === OTHER) {
      const name = newName.trim();
      if (!name) return setError(t.food.pickFood);
      food = { code: customFoodCode(name), name, type: newType, brand: newBrand.trim() };
      custom = true;
    } else {
      const opt = options.find((o) => optionValue(o.custom, o.food.code) === choice);
      if (!opt) return setError(t.food.pickFood);
      ({ food, custom } = opt);
    }
    let parsedAmount: Intake['amount'];
    if (amount.trim()) {
      const n = Number(amount.trim().replace(',', '.'));
      if (!Number.isFinite(n) || n <= 0 || n > 5000) return setError(t.food.invalidAmount);
      parsedAmount = { value: n, unit };
    }
    setBusy(true);
    setError(undefined);
    try {
      // Always "now". The key blocks double taps within the same minute.
      const timestamp = localTimestamp();
      const key = await recordKey(['alimento', pet.id as string, keyTimestamp(timestamp), custom ? FOOD.ownerFood : FOOD.catalog, food.code]);
      const guardian = await findGuardian(medplum, profile, pet);
      const result = await submit({
        kind: 'create',
        resource: newFoodIntake(createReference(pet), guardian && createReference(guardian), { food, custom, amount: parsedAmount, acceptance }, timestamp, key),
        ifNoneExist: `identifier=${SYS.record}|${key}`,
      });
      go(petPath(pet.id as string), result === 'queued' ? t.outbox.queued : t.food.saved);
    } catch (err) {
      setError(normalizeErrorString(err));
      setBusy(false);
    }
  }

  return (
    <FlowShell title={t.food.add} subtitle={petName(pet)}>
      <form className="flow-form" onSubmit={onSubmit}>
        <label>
          {t.food.food}
          <select value={choice} onChange={(e) => setChoice(e.target.value)} required>
            <option value="" disabled>{t.food.choose}</option>
            {FOOD_TYPES.map((type) => {
              const group = options.filter((o) => o.food.type === type);
              return group.length ? (
                <optgroup key={type} label={t.food.types[type]}>
                  {group.map(({ food, custom }) => <option key={optionValue(custom, food.code)} value={optionValue(custom, food.code)}>{food.name}</option>)}
                </optgroup>
              ) : null;
            })}
            <option value={OTHER}>{t.food.other}</option>
          </select>
        </label>

        {choice === OTHER && (
          <div className="subform">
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
        {error && <p className="error">{error}</p>}
      </form>
    </FlowShell>
  );
}

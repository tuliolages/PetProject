import { normalizeErrorString } from '@medplum/core';
import type { Observation } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react-hooks';
import { useMemo, useState } from 'react';
import { useData } from './data';
import { formatDate, readIntake } from './fhir';
import { t } from './i18n';
import { OriginBadge } from './ui';

/** Counts values, most frequent first. */
function ranking<T>(items: T[], key: (x: T) => string | undefined): [string, number][] {
  const counts = new Map<string, number>();
  for (const item of items) {
    const k = key(item);
    if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], t.locale));
}

const summary = (list: [string, number][]) => list.map(([name, n]) => `${name} ${t.food.times(n)}`).join(' · ');

/** Preferences (what the pet eats most, flavors, brands, refusals). */
export function FoodPreferences({ intakes, top = 5 }: { intakes: Observation[]; top?: number }) {
  const read = useMemo(() => intakes.map(readIntake), [intakes]);
  const eaten = read.filter((i) => i.acceptance !== 'refused');
  const foods = ranking(eaten, (i) => i.food.name).slice(0, top);
  const flavors = ranking(eaten, (i) => (i.food.flavor ? t.food.flavorNames[i.food.flavor] : undefined)).slice(0, top);
  const brands = ranking(eaten, (i) => i.food.brand || undefined).slice(0, top);
  const refused = ranking(read.filter((i) => i.acceptance === 'refused'), (i) => i.food.name);
  return (
    <>
      {foods.length > 0 && (
        <>
          <h3>{t.food.favorites}</h3>
          <ul className="rows">{foods.map(([name, n]) => <li key={name}><span className="main">{name}</span><strong>{t.food.times(n)}</strong></li>)}</ul>
        </>
      )}
      {flavors.length > 0 && <p className="hint"><strong>{t.food.flavors}:</strong> {summary(flavors)}</p>}
      {brands.length > 0 && <p className="hint"><strong>{t.food.brands}:</strong> {summary(brands)}</p>}
      {refused.length > 0 && <p className="hint"><strong>{t.food.refused}:</strong> {summary(refused)}</p>}
    </>
  );
}

/** List of food records; with `editable`, each row can be marked as error (soft delete). */
export function FoodList({ intakes, editable }: { intakes: Observation[]; editable?: boolean }) {
  const medplum = useMedplum();
  const { status, refresh } = useData();
  const [error, setError] = useState<string>();
  async function markError(o: Observation, name: string) {
    if (!window.confirm(t.food.confirmMarkError(name, formatDate(o.effectiveDateTime, true)))) return;
    try {
      await medplum.updateResource<Observation>({ ...o, status: 'entered-in-error' });
      await refresh();
    } catch (err) {
      setError(normalizeErrorString(err));
    }
  }
  return (
    <>
      {error && <p className="error">{error}</p>}
      <ul className="rows">
        {intakes.map((o) => {
          const i = readIntake(o);
          return (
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
              {editable && status !== 'offline' && <button className="icon" onClick={() => markError(o, i.food.name)} aria-label={t.weight.markError} title={t.weight.markError}>⋯</button>}
            </li>
          );
        })}
      </ul>
    </>
  );
}

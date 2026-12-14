import { normalizeErrorString } from '@medplum/core';
import type { Observation } from '@medplum/fhirtypes';
import { useState } from 'react';
import { useData } from '../data';
import { effectiveDate, formatDate, formatKg, originOf, petName, weighInDate, weightKg } from '../fhir';
import { t } from '../i18n';
import type { PetData } from '../petData';
import { OriginBadge } from '../ui';
import { WeightChart } from '../WeightChart';

export function WeightRows({ weights, editable }: { weights: Observation[]; editable?: boolean }) {
  const { submit } = useData();
  const [error, setError] = useState<string>();
  /** Soft delete: entered-in-error keeps the record (and its history) but hides it. */
  async function markError(o: Observation) {
    if (!window.confirm(t.weight.confirmMarkError(formatKg(weightKg(o)), formatDate(weighInDate(o), true)))) return;
    try {
      await submit({ kind: 'update', resource: { ...o, status: 'entered-in-error' } as Observation });
    } catch (err) {
      setError(normalizeErrorString(err));
    }
  }
  return (
    <>
      {error && <p className="error">{error}</p>}
      <ul className="rows">
        {weights.map((o) => (
          <li key={o.id}>
            <span className="main">
              {formatKg(weightKg(o))}
              <small>
                {formatDate(weighInDate(o), true)}
                {weighInDate(o).precision !== 'exact' && <> · <abbr title={t.weight.approxDate}>≈</abbr></>}
              </small>
            </span>
            <OriginBadge resource={o} />
            {editable && originOf(o) !== 'vet' && (
              <button className="icon" onClick={() => markError(o)} aria-label={t.weight.markError} title={t.weight.markError}>⋯</button>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

export const weightPoints = (weights: Observation[]) => weights.flatMap((o) => {
  const kg = weightKg(o), date = effectiveDate(o);
  return kg !== undefined && date ? [{ date, kg }] : [];
});

export function WeightHistory({ data }: { data: PetData }) {
  return (
    <div className="flow">
      <h1>{t.weight.title}</h1>
      <p className="flow-subtitle">{petName(data.pet)}</p>
      <section className="card">
        <WeightChart points={weightPoints(data.weights)} />
        {data.weights.length ? <WeightRows weights={data.weights} editable /> : <p className="empty">{t.weight.none}</p>}
      </section>
    </div>
  );
}

import type { AllergyIntolerance, Condition, Observation } from '@medplum/fhirtypes';
import { KEY_TESTS, dated, formatDate, testCode, testResult, type Dated } from './fhir';
import { t } from './i18n';
import { conceptLabel, type PetData } from './petData';

/** Latest result of each key test. Input sorted newest first. */
export function keyTests(tests: Observation[]) {
  return KEY_TESTS.map((k) => ({ ...k, latest: tests.find((o) => testCode(o) === k.code) }));
}

/** Month/year is enough here: the full date is in the Exames section. */
const monthYear = (d: Dated) => formatDate({ ...d, precision: d.precision === 'year' ? 'year' : 'month' });

const isActive = (r: Condition | AllergyIntolerance) => {
  const code = r.clinicalStatus?.coding?.[0]?.code;
  return !code || code === 'active' || code === 'recurrence' || code === 'relapse';
};

/** Always-visible facts under the pet's name: FIV/FeLV status and active long-term conditions/allergies. */
export function KeyStatus({ data, isCat }: { data: PetData; isCat: boolean }) {
  const tests = isCat ? keyTests(data.tests) : [];
  const conditions = [...data.conditions, ...data.allergies].filter(isActive);
  if (!tests.length && !conditions.length) return null;
  return (
    <ul className="key-status" aria-label={t.keyStatus.label}>
      {tests.map(({ code, short, latest }) => {
        const result = latest && testResult(latest);
        return (
          <li key={code} className={`status-chip ${result ?? 'unknown'}`}>
            <strong>{short}</strong>{' '}
            {latest ? (result ? t.keyStatus.results[result] : conceptLabel(latest.valueCodeableConcept)) : t.keyStatus.notTested}
            {latest?.effectiveDateTime && <small> · {monthYear(dated(latest, 'effectiveDateTime'))}</small>}
          </li>
        );
      })}
      {conditions.map((c) => (
        <li key={c.id} className={`status-chip ${c.resourceType === 'AllergyIntolerance' ? 'allergy' : 'condition'}`}>
          {c.resourceType === 'AllergyIntolerance' && <strong>{t.keyStatus.allergy} </strong>}
          {conceptLabel(c.code)}
        </li>
      ))}
    </ul>
  );
}

import { createReference, normalizeErrorString } from '@medplum/core';
import type { MedicationAdministration, MedicationStatement, Patient } from '@medplum/fhirtypes';
import { useMedplum, useMedplumProfile } from '@medplum/react-hooks';
import { useState } from 'react';
import { doseStatus } from './attention';
import { useData } from './data';
import {
  SYS, dated, formatDate, frequencyOf, hoursAgo, keyTimestamp, localTimestamp, newDoseGiven, recordKey,
} from './fhir';
import { t } from './i18n';
import { conceptLabel } from './petData';
import { isPending } from './outbox';
import { OriginBadge, findGuardian } from './ui';

/** Medications on the pet record: in use (with "Dei agora") and finished ones. */
export function Medications({ pet, medications, doses }: { pet: Patient; medications: MedicationStatement[]; doses: MedicationAdministration[] }) {
  const medplum = useMedplum();
  const profile = useMedplumProfile();
  const { submit } = useData();
  const [busy, setBusy] = useState<string>();
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string }>();
  const active = medications.filter((m) => m.status === 'active');
  const past = medications.filter((m) => m.status !== 'active');

  async function run(id: string, action: () => Promise<'sent' | 'queued'>, ok?: string) {
    setBusy(id);
    setMessage(undefined);
    try {
      const result = await action();
      if (result === 'queued') setMessage({ kind: 'ok', text: t.outbox.queued });
      else if (ok) setMessage({ kind: 'ok', text: ok });
    } catch (err) {
      setMessage({ kind: 'error', text: normalizeErrorString(err) });
    } finally {
      setBusy(undefined);
    }
  }

  function gaveNow(m: MedicationStatement) {
    if (!window.confirm(t.medication.gaveConfirm(conceptLabel(m.medicationCodeableConcept)))) return;
    void run(m.id as string, async () => {
      const timestamp = localTimestamp();
      // Same minute = same dose (protects against double taps).
      const key = await recordKey(['dose', m.id as string, keyTimestamp(timestamp)]);
      const guardian = await findGuardian(medplum, profile, pet);
      return submit({ kind: 'create', resource: newDoseGiven(m, guardian && createReference(guardian), timestamp, key), ifNoneExist: `identifier=${SYS.record}|${key}` });
    }, t.medication.doseSaved);
  }

  /** Stopping keeps the record: status "stopped" and an end date (reversible via history). */
  function stop(m: MedicationStatement) {
    if (!window.confirm(t.medication.stopConfirm(conceptLabel(m.medicationCodeableConcept)))) return;
    void run(m.id as string, () => submit({
      kind: 'update', resource: { ...m, status: 'stopped', effectivePeriod: { ...m.effectivePeriod, end: localTimestamp() } } as MedicationStatement,
    }));
  }

  const describe = (m: MedicationStatement) => {
    const f = frequencyOf(m);
    const start = dated(m.effectivePeriod, 'start');
    const end = dated(m.effectivePeriod, 'end');
    return [m.dosage?.[0]?.text, f && t.medication.frequencies[f], start.value && t.medication.since(formatDate(start)), end.value && t.medication.until(formatDate(end))]
      .filter(Boolean).join(' · ');
  };

  return (
    <>
      {message && <p className={message.kind === 'ok' ? 'success' : 'error'}>{message.text}</p>}
      {active.length ? (
        <ul className="rows">
          {active.map((m) => {
            const s = doseStatus(m, doses);
            return (
              <li key={m.id} className="medication">
                <span className="main">
                  {conceptLabel(m.medicationCodeableConcept)}
                  <small>{describe(m)}</small>
                  <span className={`due${s.late ? ' overdue' : ''}`}>
                    {s.hoursSince === undefined ? t.medication.noDoses : s.late ? t.medication.doseLate(hoursAgo(s.hoursSince)) : t.medication.lastDose(hoursAgo(s.hoursSince))}
                  </span>
                </span>
                <OriginBadge resource={m} />
                {!isPending(m) && (
                  <span className="medication-actions">
                    <button className="button small" disabled={busy === m.id} onClick={() => gaveNow(m)}>{busy === m.id ? t.medication.giving : t.medication.gaveNow}</button>
                    <button className="icon" onClick={() => stop(m)} aria-label={t.medication.stop} title={t.medication.stop}>⋯</button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      ) : <p className="empty">{t.medication.none}</p>}
      {past.length > 0 && (
        <details className="past">
          <summary>{t.medication.past} ({past.length})</summary>
          <ul className="rows">
            {past.map((m) => <li key={m.id}><span className="main">{conceptLabel(m.medicationCodeableConcept)}<small>{describe(m)}</small></span><OriginBadge resource={m} /></li>)}
          </ul>
        </details>
      )}
    </>
  );
}

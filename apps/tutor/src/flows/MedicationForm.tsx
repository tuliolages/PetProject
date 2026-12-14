import { createReference, normalizeErrorString } from '@medplum/core';
import type { Patient } from '@medplum/fhirtypes';
import { useMedplum, useMedplumProfile } from '@medplum/react-hooks';
import { useMemo, useState, type FormEvent } from 'react';
import { useData } from '../data';
import { FREQUENCIES, SYS, isTreatment, localInputValue, newMedication, petName, recordKey, type Frequency } from '../fhir';
import { t } from '../i18n';
import { go, petPath } from '../nav';
import { findGuardian } from '../ui';
import { FlowShell } from './FlowShell';

/** A medication the pet takes (in use or finished). Doses are marked later with "Dei agora" on the record. */
export function MedicationForm({ pet }: { pet: Patient }) {
  const medplum = useMedplum();
  const profile = useMedplumProfile();
  const { snapshot, submit } = useData();
  const today = localInputValue().slice(0, 10);
  const [name, setName] = useState('');
  const [dose, setDose] = useState('');
  const [frequency, setFrequency] = useState<Frequency | ''>('q24h');
  const [startDay, setStartDay] = useState(today);
  const [ongoing, setOngoing] = useState(true);
  const [endDay, setEndDay] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  // Names already used for any pet, offered as suggestions.
  const known = useMemo(
    () => [...new Set((snapshot?.parasiteControl ?? []).filter(isTreatment).map((m) => m.medicationCodeableConcept?.text).filter(Boolean) as string[])].sort(),
    [snapshot]
  );

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const n = name.trim();
    if (!n || !startDay) return;
    if (!ongoing && endDay && endDay < startDay) return setError(t.medication.endBeforeStart);
    setBusy(true);
    setError(undefined);
    try {
      const key = await recordKey(['remedio', pet.id as string, startDay, n.toLowerCase()]);
      const guardian = await findGuardian(medplum, profile, pet);
      const resource = newMedication(createReference(pet), guardian && createReference(guardian), {
        name: n, dose: dose.trim() || undefined, frequency: frequency || undefined, startDay,
        endDay: !ongoing && endDay ? endDay : undefined, note: note.trim() || undefined,
      }, key);
      const result = await submit({ kind: 'create', resource, ifNoneExist: `identifier=${SYS.record}|${key}` });
      go(petPath(pet.id as string), result === 'queued' ? t.outbox.queued : t.medication.saved);
    } catch (err) {
      setError(normalizeErrorString(err));
      setBusy(false);
    }
  }

  return (
    <FlowShell title={t.medication.add} subtitle={petName(pet)}>
      <form className="flow-form" onSubmit={onSubmit}>
        <label>{t.medication.name}<input value={name} onChange={(e) => setName(e.target.value)} placeholder={t.medication.namePlaceholder} list="known-medications" required autoFocus /></label>
        <datalist id="known-medications">{known.map((k) => <option key={k} value={k} />)}</datalist>
        <label>{t.medication.dose}<input value={dose} onChange={(e) => setDose(e.target.value)} placeholder={t.medication.dosePlaceholder} /></label>
        <label>
          {t.medication.frequency}
          <select value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency | '')}>
            {FREQUENCIES.map((f) => <option key={f} value={f}>{t.medication.frequencies[f]}</option>)}
            <option value="">{t.medication.noFrequency}</option>
          </select>
        </label>
        <label>{t.medication.start}<input type="date" value={startDay} max={today} onChange={(e) => setStartDay(e.target.value)} required /></label>
        <label className="check"><input type="checkbox" checked={ongoing} onChange={(e) => setOngoing(e.target.checked)} /> {t.medication.ongoing}</label>
        {!ongoing && <label>{t.medication.end}<input type="date" value={endDay} min={startDay} onChange={(e) => setEndDay(e.target.value)} /></label>}
        <label>{t.medication.note}<input value={note} onChange={(e) => setNote(e.target.value)} /></label>
        <button className="button block" disabled={busy}>{busy ? t.care.saving : t.care.save}</button>
        {error && <p className="error">{error}</p>}
      </form>
    </FlowShell>
  );
}

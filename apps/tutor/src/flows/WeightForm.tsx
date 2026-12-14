import { createReference, normalizeErrorString } from '@medplum/core';
import type { Patient } from '@medplum/fhirtypes';
import { useMedplum, useMedplumProfile } from '@medplum/react-hooks';
import { useState, type FormEvent } from 'react';
import { useData } from '../data';
import { SYS, keyTimestamp, localTimestamp, newWeighIn, parseKg, petName, recordKey } from '../fhir';
import { t } from '../i18n';
import { go, petPath } from '../nav';
import { findGuardian } from '../ui';
import { FlowShell } from './FlowShell';

export function WeightForm({ pet }: { pet: Patient }) {
  const medplum = useMedplum();
  const profile = useMedplumProfile();
  const { submit } = useData();
  const [kg, setKg] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const value = parseKg(kg);
    if (!value) return setError(t.weight.invalidKg);
    setBusy(true);
    setError(undefined);
    try {
      // Owner screen: a weigh-in is always "now". Back-dating stays a CLI-only operation.
      const timestamp = localTimestamp();
      // 'peso' is part of the stored key format shared with the CLI; do not translate it.
      const key = await recordKey(['peso', pet.id as string, keyTimestamp(timestamp), String(value)]);
      const guardian = await findGuardian(medplum, profile, pet);
      const result = await submit({ kind: 'create', resource: newWeighIn(createReference(pet), guardian && createReference(guardian), value, timestamp, key), ifNoneExist: `identifier=${SYS.record}|${key}` });
      go(petPath(pet.id as string), result === 'queued' ? t.outbox.queued : t.weight.saved);
    } catch (err) {
      setError(normalizeErrorString(err));
      setBusy(false);
    }
  }

  return (
    <FlowShell title={t.weight.add} subtitle={petName(pet)}>
      <form className="flow-form" onSubmit={onSubmit}>
        <label>{t.weight.kg}<input inputMode="decimal" placeholder={t.weight.kgPlaceholder} value={kg} onChange={(e) => setKg(e.target.value)} autoFocus required /></label>
        <button className="button block" disabled={busy}>{busy ? t.weight.saving : t.weight.save}</button>
        {error && <p className="error">{error}</p>}
      </form>
    </FlowShell>
  );
}

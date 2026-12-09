import { createReference, normalizeErrorString } from '@medplum/core';
import type { Patient } from '@medplum/fhirtypes';
import { useMedplum, useMedplumProfile } from '@medplum/react-hooks';
import { useState, type FormEvent } from 'react';
import { useData } from '../data';
import { SYS, careItemByCode, localInputValue, newNextDoseRecommendation, newParasiteControl, newVaccination, petName, recordKey, speciesOf, type CareEntry } from '../fhir';
import { t } from '../i18n';
import { go, petPath } from '../nav';
import { careItems } from '../preventive';
import { findGuardian } from '../ui';
import { FlowShell } from './FlowShell';

const OTHER = '__other__';

/** Vaccine or parasite-control entry, copied from the vaccination card (date chosen by the owner). */
export function CareForm({ pet, kind }: { pet: Patient; kind: 'vaccine' | 'parasite' }) {
  const medplum = useMedplum();
  const profile = useMedplumProfile();
  const { refresh } = useData();
  const labels = kind === 'vaccine' ? t.care.vaccine : t.care.parasite;
  const items = careItems(kind, speciesOf(pet));
  const today = localInputValue().slice(0, 10);

  const [code, setCode] = useState(items.length === 1 ? items[0].code : '');
  const [otherName, setOtherName] = useState('');
  const [day, setDay] = useState(today);
  const [nextDay, setNextDay] = useState('');
  const [product, setProduct] = useState('');
  const [lot, setLot] = useState('');
  const [clinic, setClinic] = useState('');
  const [vet, setVet] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const item = code === OTHER ? undefined : careItemByCode(code);
    if (!item && !otherName.trim()) return setError(labels.pick);
    if (!day || day > today) return setError(t.care.futureDate);
    if (nextDay && nextDay <= day) return setError(t.care.nextBeforeDay);
    const entry: CareEntry = {
      item, otherName: otherName.trim() || undefined, day, nextDay: nextDay || undefined,
      product: product.trim() || undefined, lot: lot.trim() || undefined, clinic: clinic.trim() || undefined, vet: vet.trim() || undefined,
    };
    setBusy(true);
    setError(undefined);
    try {
      // Same card line entered twice (same day, item and product) is not duplicated.
      const what = item?.code ?? `outro:${entry.otherName}`;
      const key = await recordKey([kind === 'vaccine' ? 'vacina' : 'antiparasitario', pet.id as string, day, what, entry.product ?? '']);
      if (kind === 'vaccine') {
        const imm = await medplum.createResourceIfNoneExist(newVaccination(createReference(pet), entry, key), `identifier=${SYS.record}|${key}`);
        if (entry.nextDay) {
          const recKey = await recordKey(['proxima-dose', imm.id as string]);
          await medplum.createResourceIfNoneExist(newNextDoseRecommendation(imm, entry.nextDay, recKey), `identifier=${SYS.record}|${recKey}`);
        }
      } else {
        const guardian = await findGuardian(medplum, profile, pet);
        await medplum.createResourceIfNoneExist(newParasiteControl(createReference(pet), guardian && createReference(guardian), entry, key), `identifier=${SYS.record}|${key}`);
      }
      await refresh();
      go(petPath(pet.id as string), t.care.saved);
    } catch (err) {
      setError(normalizeErrorString(err));
      setBusy(false);
    }
  }

  return (
    <FlowShell title={labels.add} subtitle={petName(pet)}>
      <form className="flow-form" onSubmit={onSubmit}>
        <label>
          {labels.which}
          <select value={code} onChange={(e) => setCode(e.target.value)} required>
            <option value="" disabled>{t.food.choose}</option>
            {items.map((i) => <option key={i.code} value={i.code}>{i.display}</option>)}
            <option value={OTHER}>{labels.other}</option>
          </select>
        </label>
        {code === OTHER && <label>{labels.otherName}<input value={otherName} onChange={(e) => setOtherName(e.target.value)} required /></label>}
        <label>{labels.product}<input value={product} onChange={(e) => setProduct(e.target.value)} placeholder={labels.productPlaceholder} /></label>
        <div className="two-cols">
          <label>{t.care.day}<input type="date" value={day} max={today} onChange={(e) => setDay(e.target.value)} required /></label>
          <label>{t.care.nextDay}<input type="date" value={nextDay} min={day} onChange={(e) => setNextDay(e.target.value)} /></label>
        </div>
        {kind === 'vaccine' && (
          <details className="subform">
            <summary>{t.care.moreDetails}</summary>
            <label>{t.care.lot}<input value={lot} onChange={(e) => setLot(e.target.value)} /></label>
            <label>{t.care.clinic}<input value={clinic} onChange={(e) => setClinic(e.target.value)} /></label>
            <label>{t.care.vet}<input value={vet} onChange={(e) => setVet(e.target.value)} /></label>
          </details>
        )}
        <p className="hint">{t.care.fromCard}</p>
        <button className="button block" disabled={busy}>{busy ? t.care.saving : t.care.save}</button>
        {error && <p className="error">{error}</p>}
      </form>
    </FlowShell>
  );
}

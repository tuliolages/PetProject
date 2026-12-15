import { createReference, normalizeErrorString } from '@medplum/core';
import type { Patient } from '@medplum/fhirtypes';
import { useMedplum, useMedplumProfile } from '@medplum/react-hooks';
import { useMemo, useState, type FormEvent } from 'react';
import { useData } from '../data';
import { SYS, localInputValue, newParasiteControl, newVaccination, petName, recordKey, speciesOf, type CareEntry } from '../fhir';
import { t } from '../i18n';
import { go, petPath } from '../nav';
import { knownProducts } from '../petData';
import { careItems } from '../preventive';
import { findGuardian } from '../ui';
import { FlowShell } from './FlowShell';

const OTHER = '__other__';

/** Vaccine or parasite-control entry, copied from the vaccination card (date chosen by the owner). */
export function CareForm({ pet, kind }: { pet: Patient; kind: 'vaccine' | 'parasite' }) {
  const medplum = useMedplum();
  const profile = useMedplumProfile();
  const { snapshot, submit } = useData();
  const labels = kind === 'vaccine' ? t.care.vaccine : t.care.parasite;
  const items = careItems(kind, speciesOf(pet));
  const today = localInputValue().slice(0, 10);

  // A vaccine is one item; one parasite-control product may cover several.
  const [codes, setCodes] = useState<string[]>(items.length === 1 ? [items[0].code] : []);
  const [touched, setTouched] = useState(false);
  const toggle = (c: string) => {
    setTouched(true);
    setCodes((cs) => (cs.includes(c) ? cs.filter((x) => x !== c) : [...cs, c]));
  };
  const products = useMemo(() => knownProducts(snapshot, kind), [snapshot, kind]);
  const [otherName, setOtherName] = useState('');
  const [day, setDay] = useState(today);
  const [nextDay, setNextDay] = useState('');
  const [product, setProduct] = useState('');
  const [lot, setLot] = useState('');
  const [clinic, setClinic] = useState('');
  const [vet, setVet] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  /** A parasite-control product used before brings what it covers, unless the owner already chose. */
  function changeProduct(value: string) {
    setProduct(value);
    if (kind !== 'parasite' || touched) return;
    const known = products.find((p) => p.name.toLowerCase() === value.trim().toLowerCase());
    setCodes(known ? known.codes.filter((c) => items.some((i) => i.code === c)) : []);
  }

  const productField = (
    <label>
      {labels.product}
      <input value={product} onChange={(e) => changeProduct(e.target.value)} placeholder={labels.productPlaceholder} list="known-products" autoComplete="off" />
      <datalist id="known-products">{products.map((p) => <option key={p.name} value={p.name} />)}</datalist>
    </label>
  );

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    // Catalog order, so the same choices always give the same record key.
    const picked = items.filter((i) => codes.includes(i.code));
    const other = codes.includes(OTHER) ? otherName.trim() : '';
    if (!picked.length && !other) return setError(labels.pick);
    if (!day || day > today) return setError(t.care.futureDate);
    if (nextDay && nextDay <= day) return setError(t.care.nextBeforeDay);
    const entry: CareEntry = {
      items: picked, otherName: other || undefined, day, nextDay: nextDay || undefined,
      product: product.trim() || undefined, lot: lot.trim() || undefined, clinic: clinic.trim() || undefined, vet: vet.trim() || undefined,
    };
    setBusy(true);
    setError(undefined);
    try {
      // Same card line entered twice (same day, items and product) is not duplicated.
      const what = [...picked.map((i) => i.code), ...(other ? [`outro:${other}`] : [])].join('+');
      const key = await recordKey([kind === 'vaccine' ? 'vacina' : 'antiparasitario', pet.id as string, day, what, entry.product ?? '']);
      const ifNoneExist = `identifier=${SYS.record}|${key}`;
      let result: 'sent' | 'queued';
      if (kind === 'vaccine') {
        // The next dose is created after the dose (it points to its server id), also when sent later.
        result = await submit({ kind: 'vaccine', resource: newVaccination(createReference(pet), entry, key), ifNoneExist, nextDay: entry.nextDay });
      } else {
        const guardian = await findGuardian(medplum, profile, pet);
        result = await submit({ kind: 'create', resource: newParasiteControl(createReference(pet), guardian && createReference(guardian), entry, key), ifNoneExist });
      }
      go(petPath(pet.id as string), result === 'queued' ? t.outbox.queued : t.care.saved);
    } catch (err) {
      setError(normalizeErrorString(err));
      setBusy(false);
    }
  }

  return (
    <FlowShell title={labels.add} subtitle={petName(pet)}>
      <form className="flow-form" onSubmit={onSubmit}>
        {kind === 'parasite' && productField}
        {kind === 'vaccine' ? (
          <label>
            {labels.which}
            <select value={codes[0] ?? ''} onChange={(e) => setCodes([e.target.value])} required>
              <option value="" disabled>{t.food.choose}</option>
              {items.map((i) => <option key={i.code} value={i.code}>{i.display}</option>)}
              <option value={OTHER}>{labels.other}</option>
            </select>
          </label>
        ) : (
          <fieldset className="options">
            <legend>{labels.which}</legend>
            {[...items.map((i) => ({ code: i.code, display: i.display })), { code: OTHER, display: labels.other }].map((i) => (
              <label key={i.code} className="option">
                <input type="checkbox" checked={codes.includes(i.code)} onChange={() => toggle(i.code)} />
                <span>{i.display}</span>
              </label>
            ))}
          </fieldset>
        )}
        {codes.includes(OTHER) && <label>{labels.otherName}<input value={otherName} onChange={(e) => setOtherName(e.target.value)} required /></label>}
        {kind === 'vaccine' && productField}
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

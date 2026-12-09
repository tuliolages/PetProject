import { createReference, normalizeErrorString } from '@medplum/core';
import type {
  AllergyIntolerance, CodeableConcept, Condition, Immunization, MedicationStatement, Observation, Patient, RelatedPerson, Resource,
} from '@medplum/fhirtypes';
import { useMedplum, useMedplumProfile } from '@medplum/react-hooks';
import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Avatar } from './Avatar';
import { useData } from './data';
import {
  SYS, age, animalInfo, birthDateEstimated, coatColor, effectiveDate, formatDate, formatKg, newWeighIn, originOf,
  parseKg, petName, recordKey, sexLabel, timeAgo, todayISO, weightKg,
} from './fhir';
import { t } from './i18n';
import { WeightChart } from './WeightChart';

type RecordData = {
  pet: Patient;
  weights: Observation[];
  vaccines: Immunization[];
  parasiteControl: MedicationStatement[];
  tests: Observation[];
  allergies: AllergyIntolerance[];
  conditions: Condition[];
};

const conceptKey = (c?: CodeableConcept) => c?.coding?.[0]?.code ?? c?.text ?? '?';
const conceptLabel = (c?: CodeableConcept) => c?.text ?? c?.coding?.[0]?.display ?? '—';

/** Groups by concept, keeping the latest item and the count. Input must be sorted newest first. */
function latestPerConcept<T>(items: T[], concept: (x: T) => CodeableConcept | undefined): { latest: T; count: number }[] {
  const groups = new Map<string, { latest: T; count: number }>();
  for (const item of items) {
    const k = conceptKey(concept(item));
    const g = groups.get(k);
    if (g) g.count++;
    else groups.set(k, { latest: item, count: 1 });
  }
  return [...groups.values()];
}

function OriginBadge({ resource }: { resource: Resource }) {
  const origin = originOf(resource);
  return <span className={`badge ${origin}`}>{t.origin[origin]}</span>;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

const bySubject = (id: string) => (ref?: { reference?: string }) => ref?.reference === `Patient/${id}`;
/** Newest first; partial dates compare correctly as strings. */
const newestFirst = <T,>(items: T[], date: (x: T) => string | undefined) => [...items].sort((a, b) => (date(b) ?? '').localeCompare(date(a) ?? ''));

export function PetRecord({ id }: { id: string }) {
  const { snapshot, status } = useData();

  const data = useMemo<RecordData | undefined>(() => {
    const pet = snapshot?.pets.find((p) => p.id === id);
    if (!snapshot || !pet) return undefined;
    const of = bySubject(id);
    return {
      pet,
      weights: newestFirst(snapshot.weights.filter((o) => of(o.subject)), effectiveDate),
      vaccines: newestFirst(snapshot.vaccines.filter((v) => of(v.patient)), (v) => v.occurrenceDateTime),
      parasiteControl: newestFirst(snapshot.parasiteControl.filter((m) => of(m.subject)), (m) => m.effectiveDateTime),
      tests: newestFirst(snapshot.tests.filter((o) => of(o.subject)), effectiveDate),
      allergies: snapshot.allergies.filter((a) => of(a.patient)),
      conditions: snapshot.conditions.filter((c) => of(c.subject)),
    };
  }, [snapshot, id]);

  if (!data) return snapshot || status === 'offline' ? <p className="empty">{t.pet.notFound}</p> : <div className="loading">{t.pet.loading}</div>;

  const { pet } = data;
  const { species, neuterStatus } = animalInfo(pet);
  const conditions = [...data.allergies, ...data.conditions];

  return (
    <>
      <div className="pet-header">
        <Avatar name={petName(pet)} large />
        <div>
          <h1>{petName(pet)}</h1>
          <p>{[species, sexLabel(pet), neuterStatus].filter(Boolean).join(' · ')}</p>
        </div>
      </div>

      <dl className="facts">
        <div>
          <dt>{t.pet.born}</dt>
          <dd>
            {formatDate(pet.birthDate)}
            {birthDateEstimated(pet) && <small> ({t.pet.estimated})</small>}
            {age(pet.birthDate) && <small><br />{age(pet.birthDate)}</small>}
          </dd>
        </div>
        <div><dt>{t.pet.coat}</dt><dd>{coatColor(pet) ?? '—'}</dd></div>
        <div><dt>{t.pet.microchip}</dt><dd>{pet.identifier?.find((i) => i.type?.text === 'microchip')?.value ?? t.pet.notInformed}</dd></div>
      </dl>

      <WeightSection pet={pet} weights={data.weights} />

      <Section title={t.sections.conditions}>
        {conditions.length ? (
          <ul className="rows">
            {conditions.map((c) => (
              <li key={c.id}><span className="main">{conceptLabel(c.code)}</span><OriginBadge resource={c} /></li>
            ))}
          </ul>
        ) : <p className="empty">{t.sections.noConditions}</p>}
      </Section>

      <Section title={t.sections.vaccines}>
        {data.vaccines.length ? (
          <ul className="rows">
            {latestPerConcept(data.vaccines, (v) => v.vaccineCode).map(({ latest, count }) => (
              <li key={latest.id}>
                <span className="main">
                  {conceptLabel(latest.vaccineCode)}
                  <small>{formatDate(latest.occurrenceDateTime)} · {timeAgo(latest.occurrenceDateTime)} · {t.sections.doses(count)}</small>
                </span>
                <OriginBadge resource={latest} />
              </li>
            ))}
          </ul>
        ) : <p className="empty">{t.sections.noVaccines}</p>}
      </Section>

      <Section title={t.sections.parasiteControl}>
        {data.parasiteControl.length ? (
          <ul className="rows">
            {latestPerConcept(data.parasiteControl, (m) => m.medicationCodeableConcept).map(({ latest }) => (
              <li key={latest.id}>
                <span className="main">
                  {conceptLabel(latest.medicationCodeableConcept)}
                  <small>{formatDate(latest.effectiveDateTime)} · {timeAgo(latest.effectiveDateTime)}</small>
                </span>
                <OriginBadge resource={latest} />
              </li>
            ))}
          </ul>
        ) : <p className="empty">{t.sections.noParasiteControl}</p>}
      </Section>

      <Section title={t.sections.tests}>
        {data.tests.length ? (
          <ul className="rows">
            {latestPerConcept(data.tests, (o) => o.code).map(({ latest }) => (
              <li key={latest.id}>
                <span className="main">
                  {conceptLabel(latest.code)}: <strong>{conceptLabel(latest.valueCodeableConcept)}</strong>
                  <small>{latest.effectiveDateTime ? `${formatDate(latest.effectiveDateTime)} · ${timeAgo(latest.effectiveDateTime)}` : t.sections.noDate}</small>
                </span>
                <OriginBadge resource={latest} />
              </li>
            ))}
          </ul>
        ) : <p className="empty">{t.sections.noTests}</p>}
      </Section>

      <p className="legend">{t.origin.legend}</p>
    </>
  );
}

const HISTORY_PREVIEW = 5;

function WeightSection({ pet, weights }: { pet: Patient; weights: Observation[] }) {
  const medplum = useMedplum();
  const { status, refresh: onChange } = useData();
  const offline = status === 'offline';
  const profile = useMedplumProfile();
  const [kg, setKg] = useState('');
  const [date, setDate] = useState(todayISO());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string }>();
  const [showAll, setShowAll] = useState(false);

  /** ADR 0003: one RelatedPerson per (owner, pet); its identifier is "<personId>.<petId>". */
  async function findGuardian(): Promise<RelatedPerson | undefined> {
    const own = profile?.identifier?.find((i) => i.system === SYS.guardianship)?.value;
    const personId = own?.split('.')[0];
    if (!personId) return undefined;
    return medplum.searchOne('RelatedPerson', { identifier: `${SYS.guardianship}|${personId}.${pet.id}` }) ;
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const value = parseKg(kg);
    if (!value) return setMessage({ kind: 'error', text: t.weight.invalidKg });
    if (date > todayISO()) return setMessage({ kind: 'error', text: t.weight.futureDate });
    setBusy(true);
    setMessage(undefined);
    try {
      // 'peso' is part of the stored key format shared with the CLI; do not translate it.
      const key = await recordKey(['peso', pet.id as string, date, String(value)]);
      const guardian = await findGuardian();
      await medplum.createResourceIfNoneExist(
        newWeighIn(createReference(pet), guardian && createReference(guardian), value, date, key),
        `identifier=${SYS.record}|${key}`
      );
      setKg('');
      setMessage({ kind: 'ok', text: t.weight.saved });
      await onChange();
    } catch (err) {
      setMessage({ kind: 'error', text: normalizeErrorString(err) });
    } finally {
      setBusy(false);
    }
  }

  /** Soft delete: entered-in-error keeps the record (and its history) but hides it. */
  async function markError(o: Observation) {
    if (!window.confirm(t.weight.confirmMarkError(formatKg(weightKg(o)), formatDate(effectiveDate(o))))) return;
    try {
      await medplum.updateResource<Observation>({ ...o, status: 'entered-in-error' });
      await onChange();
    } catch (err) {
      setMessage({ kind: 'error', text: normalizeErrorString(err) });
    }
  }

  const points = weights.flatMap((o) => {
    const k = weightKg(o), d = effectiveDate(o);
    return k !== undefined && d ? [{ date: d, kg: k }] : [];
  });
  const latest = weights[0];
  const shown = showAll ? weights : weights.slice(0, HISTORY_PREVIEW);

  return (
    <Section title={t.weight.title}>
      {latest ? (
        <p className="highlight">{t.weight.latest(formatKg(weightKg(latest)), formatDate(effectiveDate(latest)), weights.length)}</p>
      ) : <p className="empty">{t.weight.none}</p>}
      <WeightChart points={points} />

      {offline && <p className="hint">{t.offline.readOnly}</p>}
      <form className="weight-form" onSubmit={onSubmit} hidden={offline}>
        <label>{t.weight.kg}<input inputMode="decimal" placeholder={t.weight.kgPlaceholder} value={kg} onChange={(e) => setKg(e.target.value)} required /></label>
        <label>{t.weight.date}<input type="date" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} required /></label>
        <button className="button" disabled={busy}>{busy ? t.weight.saving : t.weight.save}</button>
      </form>
      {message && <p className={message.kind === 'ok' ? 'success' : 'error'}>{message.text}</p>}

      {weights.length > 0 && (
        <>
          <h3>{t.weight.history}</h3>
          <ul className="rows">
            {shown.map((o) => (
              <li key={o.id}>
                <span className="main">
                  {formatKg(weightKg(o))}
                  <small>
                    {formatDate(effectiveDate(o))}
                    {originOf(o) === 'spreadsheet' && <> · <abbr title={t.weight.approxDate}>≈</abbr></>}
                  </small>
                </span>
                <OriginBadge resource={o} />
                {originOf(o) !== 'vet' && !offline && (
                  <button className="icon" onClick={() => markError(o)} aria-label={t.weight.markError} title={t.weight.markError}>⋯</button>
                )}
              </li>
            ))}
          </ul>
          {weights.length > HISTORY_PREVIEW && !showAll && (
            <button className="link" onClick={() => setShowAll(true)}>{t.weight.showAll(weights.length)}</button>
          )}
        </>
      )}
    </Section>
  );
}

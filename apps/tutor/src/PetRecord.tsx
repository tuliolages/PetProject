import type { Immunization, ImmunizationRecommendation, MedicationStatement } from '@medplum/fhirtypes';
import { Medications } from './Medications';
import { KeyStatus } from './KeyStatus';
import { useState } from 'react';
import { Avatar } from './Avatar';
import { dueOf } from './attention';
import {
  age, animalInfo, birthDateEstimated, coatColor, dated, formatDate, formatKg, petName, sexLabel, timeAgo,
  speciesOf, weighInDate, weightKg,
} from './fhir';
import { FoodList, FoodPreferences } from './FoodSummary';
import { WeightRows, weightPoints } from './history/WeightHistory';
import { t } from './i18n';
import { petPath, takeFlash } from './nav';
import { conceptLabel, latestPerConcept, type PetData } from './petData';
import { OriginBadge, Section } from './ui';
import { WeightChart } from './WeightChart';

const PREVIEW = 3;

/** Next dose as written on the card: overdue, due soon, or just the date. */
function NextDose({ resource, recommendations }: { resource: Immunization | MedicationStatement; recommendations?: ImmunizationRecommendation[] }) {
  const due = dueOf(resource, recommendations);
  if (!due) return null;
  const date = formatDate(due.date);
  if (due.status === 'overdue') return <span className="due overdue">{t.care.overdue(date)}</span>;
  if (due.status === 'soon') return <span className="due soon">{t.care.dueSoon(date)}</span>;
  return <span className="due">{t.care.next(date)}</span>;
}

function SeeAll({ id, sub, count }: { id: string; sub: string; count: number }) {
  return <a className="see-all" href={`#${petPath(id, sub)}`}>{t.history.seeAll(count)}</a>;
}

export function PetRecord({ data }: { data: PetData }) {
  const [flash] = useState(takeFlash);
  const { pet } = data;
  const id = pet.id as string;
  const { species, neuterStatus } = animalInfo(pet);
  const conditions = [...data.allergies, ...data.conditions];
  const latestWeight = data.weights[0];

  return (
    <>
      {flash && <p className="flash" role="status">{flash}</p>}
      <div className="pet-header">
        <Avatar name={petName(pet)} large />
        <div>
          <h1>{petName(pet)}</h1>
          <p>{[species, sexLabel(pet), neuterStatus].filter(Boolean).join(' · ')}</p>
        </div>
      </div>
      <KeyStatus data={data} isCat={speciesOf(pet) === 'cat'} />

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

      <Section title={t.weight.title}>
        {latestWeight ? (
          <>
            <p className="highlight">{t.weight.latest(formatKg(weightKg(latestWeight)), formatDate(weighInDate(latestWeight)), data.weights.length)}</p>
            <WeightChart points={weightPoints(data.weights)} />
            <WeightRows weights={data.weights.slice(0, PREVIEW)} />
            {data.weights.length > PREVIEW && <SeeAll id={id} sub="/history/weight" count={data.weights.length} />}
          </>
        ) : <p className="empty">{t.weight.none}</p>}
      </Section>

      <Section title={t.food.title}>
        {data.foodIntakes.length ? (
          <>
            <FoodPreferences intakes={data.foodIntakes} top={3} />
            <h3>{t.food.recent}</h3>
            <FoodList intakes={data.foodIntakes.slice(0, PREVIEW)} />
            {data.foodIntakes.length > PREVIEW && <SeeAll id={id} sub="/history/food" count={data.foodIntakes.length} />}
          </>
        ) : <p className="empty">{t.food.none}</p>}
      </Section>

      <Section title={t.medication.title}>
        <Medications pet={pet} medications={data.medications} doses={data.doses} />
      </Section>

      <Section title={t.sections.vaccines}>
        {data.vaccines.length ? (
          <ul className="rows">
            {latestPerConcept(data.vaccines, (v) => v.vaccineCode).map(({ latest, count }) => (
              <li key={latest.id}>
                <span className="main">
                  {conceptLabel(latest.vaccineCode)}
                  <small>{formatDate(dated(latest, 'occurrenceDateTime'))} · {timeAgo(dated(latest, 'occurrenceDateTime'))} · {t.sections.doses(count)}</small>
                  <NextDose resource={latest} recommendations={data.recommendations} />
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
                  <small>{formatDate(dated(latest, 'effectiveDateTime'))} · {timeAgo(dated(latest, 'effectiveDateTime'))}</small>
                  <NextDose resource={latest} />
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
                  <small>{latest.effectiveDateTime ? `${formatDate(dated(latest, 'effectiveDateTime'))} · ${timeAgo(dated(latest, 'effectiveDateTime'))}` : t.sections.noDate}</small>
                </span>
                <OriginBadge resource={latest} />
              </li>
            ))}
          </ul>
        ) : <p className="empty">{t.sections.noTests}</p>}
        {/* Latest result per exam on the record; older ones behind "Ver tudo". */}
        {data.tests.length > latestPerConcept(data.tests, (o) => o.code).length && <SeeAll id={id} sub="/history/tests" count={data.tests.length} />}
      </Section>

      <Section title={t.sections.conditions}>
        {conditions.length ? (
          <ul className="rows">
            {conditions.map((c) => <li key={c.id}><span className="main">{conceptLabel(c.code)}</span><OriginBadge resource={c} /></li>)}
          </ul>
        ) : <p className="empty">{t.sections.noConditions}</p>}
      </Section>

      <p className="legend">{t.origin.legend}</p>
      <a className="fab" href={`#${petPath(id, '/add')}`}>{t.add.button}</a>
    </>
  );
}

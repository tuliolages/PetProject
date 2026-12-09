import type {
  AllergyIntolerance, CodeableConcept, Condition, Immunization, ImmunizationRecommendation, MedicationAdministration, MedicationStatement, Observation, Patient,
} from '@medplum/fhirtypes';
import { useMemo } from 'react';
import { useData } from './data';
import { effectiveDate, instant, isTreatment } from './fhir';

export type PetData = {
  pet: Patient;
  weights: Observation[];
  vaccines: Immunization[];
  parasiteControl: MedicationStatement[];
  medications: MedicationStatement[];
  doses: MedicationAdministration[];
  recommendations: ImmunizationRecommendation[];
  tests: Observation[];
  allergies: AllergyIntolerance[];
  conditions: Condition[];
  foodIntakes: Observation[];
};

const bySubject = (id: string) => (ref?: { reference?: string }) => ref?.reference === `Patient/${id}`;
/** Newest first, comparing real instants (legacy date-only values count as local noon). */
export const newestFirst = <T,>(items: T[], date: (x: T) => string | undefined) => [...items].sort((a, b) => instant(date(b)) - instant(date(a)));

/** Everything about one pet, derived from the snapshot (works offline). */
export function usePetData(id: string): { data?: PetData; loading: boolean } {
  const { snapshot, status } = useData();
  const data = useMemo<PetData | undefined>(() => {
    const pet = snapshot?.pets.find((p) => p.id === id);
    if (!snapshot || !pet) return undefined;
    const of = bySubject(id);
    return {
      pet,
      weights: newestFirst(snapshot.weights.filter((o) => of(o.subject)), effectiveDate),
      vaccines: newestFirst(snapshot.vaccines.filter((v) => of(v.patient)), (v) => v.occurrenceDateTime),
      parasiteControl: newestFirst(snapshot.parasiteControl.filter((m) => of(m.subject) && !isTreatment(m)), (m) => m.effectiveDateTime),
      medications: newestFirst(snapshot.parasiteControl.filter((m) => of(m.subject) && isTreatment(m)), (m) => m.effectivePeriod?.start),
      doses: newestFirst(snapshot.doses.filter((a) => of(a.subject)), (a) => a.effectiveDateTime),
      recommendations: snapshot.recommendations.filter((r) => of(r.patient)),
      tests: newestFirst(snapshot.tests.filter((o) => of(o.subject)), effectiveDate),
      allergies: snapshot.allergies.filter((a) => of(a.patient)),
      conditions: snapshot.conditions.filter((c) => of(c.subject)),
      foodIntakes: newestFirst(snapshot.foodIntakes.filter((o) => of(o.subject)), effectiveDate),
    };
  }, [snapshot, id]);
  return { data, loading: !snapshot && status !== 'offline' };
}

const conceptKey = (c?: CodeableConcept) => c?.coding?.[0]?.code ?? c?.text ?? '?';
export const conceptLabel = (c?: CodeableConcept) => c?.text ?? c?.coding?.[0]?.display ?? '—';

/** Groups by concept, keeping the latest item and the count. Input must be sorted newest first. */
export function latestPerConcept<T>(items: T[], concept: (x: T) => CodeableConcept | undefined): { latest: T; count: number }[] {
  const groups = new Map<string, { latest: T; count: number }>();
  for (const item of items) {
    const k = conceptKey(concept(item));
    const g = groups.get(k);
    if (g) g.count++;
    else groups.set(k, { latest: item, count: 1 });
  }
  return [...groups.values()];
}

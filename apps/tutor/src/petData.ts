import type {
  AllergyIntolerance, CodeableConcept, Condition, Immunization, ImmunizationRecommendation, MedicationAdministration, MedicationStatement, Observation, Patient,
} from '@medplum/fhirtypes';
import { useMemo } from 'react';
import { useData } from './data';
import type { Snapshot } from './data';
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

/**
 * Parasite control: one product may cover several things (worms + fleas), one coding each.
 * Keeps every record that is still the latest for something it covers, once, labelled with what it
 * is the latest for. Input must be sorted newest first.
 */
export function latestPerCoverage(items: MedicationStatement[]): { latest: MedicationStatement; label: string }[] {
  const seen = new Set<string>();
  return items.flatMap((m) => {
    const concept = m.medicationCodeableConcept;
    const codings = concept?.coding ?? [];
    if (codings.length < 2) {
      const key = conceptKey(concept);
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ latest: m, label: conceptLabel(concept) }];
    }
    const current = codings.filter((c) => !seen.has(c.code ?? ''));
    codings.forEach((c) => seen.add(c.code ?? ''));
    if (!current.length) return [];
    if (current.length === codings.length) return [{ latest: m, label: conceptLabel(concept) }];
    const product = productOf(m);
    return [{ latest: m, label: current.map((c) => c.display).join(' + ') + (product ? ` (${product})` : '') }];
  });
}

/** Product typed by the owner: manufacturer on vaccines, "Type (Product)" or a note on parasite control. */
function productOf(r: Immunization | MedicationStatement): string | undefined {
  if (r.resourceType === 'Immunization') return r.manufacturer?.display;
  // 'Produto: ' and 'produto não informado' are stored text (fhir.ts and the spreadsheet import).
  const product = r.medicationCodeableConcept?.text?.match(/ \((.+)\)$/)?.[1] ?? r.note?.find((n) => n.text?.startsWith('Produto: '))?.text?.slice('Produto: '.length);
  return product === 'produto não informado' ? undefined : product;
}

export type KnownProduct = { name: string; codes: string[] };

/** Products already used for any pet, most recent first, with what each one was last recorded for. */
export function knownProducts(snapshot: Snapshot | undefined, kind: 'vaccine' | 'parasite'): KnownProduct[] {
  if (!snapshot) return [];
  const records: (Immunization | MedicationStatement)[] = kind === 'vaccine' ? snapshot.vaccines : snapshot.parasiteControl.filter((m) => !isTreatment(m));
  // When it was typed, not when it was applied: what is being entered now comes first.
  const typedAt = (r: Immunization | MedicationStatement) => (r.resourceType === 'Immunization' ? r.recorded : r.dateAsserted);
  const found = new Map<string, KnownProduct>();
  for (const r of newestFirst(records, typedAt)) {
    const name = productOf(r)?.trim();
    const concept = r.resourceType === 'Immunization' ? r.vaccineCode : r.medicationCodeableConcept;
    if (name && !found.has(name.toLowerCase())) found.set(name.toLowerCase(), { name, codes: (concept?.coding ?? []).map((c) => c.code ?? '') });
  }
  return [...found.values()];
}

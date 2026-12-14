/**
 * "Needs attention" items: next doses (from the card) that are overdue or due soon, and
 * medication doses that are late. Only dates and frequencies the owner recorded are used.
 */
import type { Immunization, ImmunizationRecommendation, MedicationAdministration, MedicationStatement, Patient } from '@medplum/fhirtypes';
import type { Snapshot } from './data';
import { administrationOf, instant, intervalHours, isDeceased, isTreatment, nextDose, type Dated } from './fhir';
import { conceptLabel, latestPerConcept, newestFirst } from './petData';

export const DUE_SOON_DAYS = 30;
const DAY = 86_400_000;
const HOUR = 3_600_000;
/** A dose counts as late only after this grace period past the interval. */
const DOSE_GRACE_HOURS = 1;

export type DueStatus = 'overdue' | 'soon' | 'later';
export type Due = { date: Dated; status: DueStatus; days: number };

export function dueOf(r: Immunization | MedicationStatement, recommendations: ImmunizationRecommendation[] = [], now = Date.now()): Due | undefined {
  const date = nextDose(r, recommendations);
  if (!date?.value) return undefined;
  const days = Math.floor((instant(date.value) - now) / DAY);
  return { date, days, status: days < 0 ? 'overdue' : days <= DUE_SOON_DAYS ? 'soon' : 'later' };
}

/** Last dose given for a medication, and whether the next one is late. Undefined when there is no regular interval. */
export function doseStatus(m: MedicationStatement, doses: MedicationAdministration[], now = Date.now()): { last?: MedicationAdministration; late: boolean; hoursSince?: number } {
  const ref = `MedicationStatement/${m.id}`;
  const last = doses.filter((a) => administrationOf(a) === ref).sort((a, b) => instant(b.effectiveDateTime) - instant(a.effectiveDateTime))[0];
  const every = intervalHours(m);
  const hoursSince = last ? (now - instant(last.effectiveDateTime)) / HOUR : undefined;
  // Only flag once the owner has started tracking doses for this medication.
  const late = m.status === 'active' && every !== undefined && hoursSince !== undefined && hoursSince > every + DOSE_GRACE_HOURS;
  return { last, late, hoursSince };
}

export type AttentionItem =
  | { pet: Patient; label: string; kind: 'vaccine' | 'parasite'; due: Due; urgency: number }
  | { pet: Patient; label: string; kind: 'dose'; hoursSince: number; urgency: number };

/** Overdue and due-soon items across all pets, most urgent first. */
export function attentionItems(snapshot: Snapshot, now = Date.now()): AttentionItem[] {
  const items: AttentionItem[] = [];
  for (const pet of snapshot.pets.filter((p) => !isDeceased(p))) {
    const ref = `Patient/${pet.id}`;
    const vaccines = newestFirst(snapshot.vaccines.filter((v) => v.patient?.reference === ref), (v) => v.occurrenceDateTime);
    for (const { latest } of latestPerConcept(vaccines, (v) => v.vaccineCode)) {
      const due = dueOf(latest, snapshot.recommendations, now);
      if (due && due.status !== 'later') items.push({ pet, kind: 'vaccine', label: conceptLabel(latest.vaccineCode), due, urgency: due.days });
    }
    const statements = snapshot.parasiteControl.filter((m) => m.subject?.reference === ref);
    const parasite = newestFirst(statements.filter((m) => !isTreatment(m)), (m) => m.effectiveDateTime);
    for (const { latest } of latestPerConcept(parasite, (m) => m.medicationCodeableConcept)) {
      const due = dueOf(latest, [], now);
      if (due && due.status !== 'later') items.push({ pet, kind: 'parasite', label: conceptLabel(latest.medicationCodeableConcept), due, urgency: due.days });
    }
    for (const m of statements.filter(isTreatment)) {
      const s = doseStatus(m, snapshot.doses, now);
      // Late doses are the most urgent thing on the list.
      if (s.late && s.hoursSince !== undefined) items.push({ pet, kind: 'dose', label: conceptLabel(m.medicationCodeableConcept), hoursSince: s.hoursSince, urgency: -10_000 - s.hoursSince });
    }
  }
  return items.sort((a, b) => a.urgency - b.urgency);
}

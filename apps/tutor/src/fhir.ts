/**
 * FHIR constants and helpers. These MIRROR infra/medplum/src/config.ts and spreadsheet.ts:
 * record keys must match so the app and the CLI never duplicate weigh-ins.
 * (Extract into a shared package once there is a third consumer.)
 */
import type { Coding, Observation, Patient, Reference, RelatedPerson, Resource } from '@medplum/fhirtypes';
import { t } from './i18n';

const NS = 'https://petproject.example/fhir';
export const SYS = {
  source: `${NS}/CodeSystem/record-source`,
  channel: `${NS}/CodeSystem/record-channel`,
  catalog: `${NS}/CodeSystem/pet-preventive-care`,
  guardianship: `${NS}/identifier/tutela`,
  record: `${NS}/identifier/registro`,
  coatColor: `${NS}/StructureDefinition/coat-color`,
  birthDateEstimated: `${NS}/StructureDefinition/birthdate-estimated`,
} as const;
export const PATIENT_ANIMAL = 'http://hl7.org/fhir/StructureDefinition/patient-animal';
export const LOINC = 'http://loinc.org';
export const UCUM = 'http://unitsofmeasure.org';
export const BODY_WEIGHT = `${LOINC}|29463-7`;

export type Origin = 'vet' | 'owner' | 'spreadsheet' | 'unknown';

export function originOf(r: Resource): Origin {
  const tags = r.meta?.tag ?? [];
  const has = (system: string, code: string) => tags.some((tag) => tag.system === system && tag.code === code);
  if (has(SYS.source, 'clinician')) return 'vet';
  if (has(SYS.source, 'owner-reported')) return has(SYS.channel, 'spreadsheet-import') ? 'spreadsheet' : 'owner';
  return 'unknown';
}

/** sha256 hex, first 32 chars: same format as recordKey() in infra/medplum/src/spreadsheet.ts. */
export async function recordKey(parts: string[]): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(parts.join('|')));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

export function newWeighIn(pet: Reference<Patient>, guardian: Reference<RelatedPerson> | undefined, kg: number, date: string, key: string): Observation {
  return {
    resourceType: 'Observation',
    meta: {
      tag: [
        { system: SYS.source, code: 'owner-reported', display: 'Informado pelo tutor' },
        { system: SYS.channel, code: 'app', display: 'App do tutor' },
      ] as Coding[],
    },
    identifier: [{ system: SYS.record, value: key }],
    status: 'final',
    category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: 'vital-signs' }] }],
    code: { coding: [{ system: LOINC, code: '29463-7', display: 'Body weight' }], text: 'Peso corporal' },
    subject: pet,
    effectiveDateTime: date,
    valueQuantity: { value: kg, unit: 'kg', system: UCUM, code: 'kg' },
    ...(guardian ? { performer: [guardian] } : {}),
  };
}

// ---------- reading Patient ----------

export const petName = (p: Patient): string => p.name?.[0]?.text ?? p.name?.[0]?.given?.join(' ') ?? t.pet.noName;

export function animalInfo(p: Patient): { species?: string; neuterStatus?: string } {
  const ext = p.extension?.find((e) => e.url === PATIENT_ANIMAL)?.extension ?? [];
  return {
    species: ext.find((e) => e.url === 'species')?.valueCodeableConcept?.text,
    neuterStatus: ext.find((e) => e.url === 'genderStatus')?.valueCodeableConcept?.text,
  };
}

export const coatColor = (p: Patient): string | undefined => p.extension?.find((e) => e.url === SYS.coatColor)?.valueString;
export const birthDateEstimated = (p: Patient): boolean => !!p.extension?.find((e) => e.url === SYS.birthDateEstimated)?.valueBoolean;
export const sexLabel = (p: Patient): string | undefined => t.pet.sex[p.gender ?? ''];

export const weightKg = (o: Observation): number | undefined => o.valueQuantity?.value;
export const effectiveDate = (o: Observation): string | undefined => o.effectiveDateTime ?? o.effectivePeriod?.start;

// ---------- formatting ----------

export const normalize = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Whole months between a partial date (YYYY, YYYY-MM or YYYY-MM-DD) and today. */
export function monthsSince(date?: string): number | undefined {
  if (!date) return undefined;
  const [y, m = '06', d = '15'] = date.slice(0, 10).split('-');
  const now = new Date();
  let months = (now.getFullYear() - +y) * 12 + (now.getMonth() + 1 - +m);
  if (now.getDate() < +d) months--;
  return months;
}

export function age(birthDate?: string): string | undefined {
  const months = monthsSince(birthDate);
  if (months === undefined || months < 0) return undefined;
  return t.time.age(Math.floor(months / 12), months % 12);
}

export function timeAgo(date?: string): string {
  const months = monthsSince(date);
  if (months === undefined) return '';
  if (months < 1) return t.time.thisMonth;
  if (months < 12) return t.time.monthsAgo(months);
  return t.time.yearsAgo(Math.floor(months / 12), months % 12);
}

/** Formats partial dates in the active locale: day/month/year, month/year or year. */
export function formatDate(date?: string): string {
  if (!date) return '—';
  const [y, m, d] = date.slice(0, 10).split('-').map(Number);
  if (d) return new Date(y, m - 1, d).toLocaleDateString(t.locale);
  if (m) return new Date(y, m - 1, 1).toLocaleDateString(t.locale, { month: '2-digit', year: 'numeric' });
  return String(y);
}

export const formatShortDate = (date?: string): string => {
  const [y, m, d] = (date ?? '').slice(0, 10).split('-').map(Number);
  return d ? new Date(y, m - 1, d).toLocaleDateString(t.locale, { day: '2-digit', month: '2-digit' }) : formatDate(date);
};

export const formatKg = (n?: number): string =>
  n === undefined ? '—' : `${n.toLocaleString(t.locale, { minimumFractionDigits: 1, maximumFractionDigits: 2 })} kg`;

/** Accepts "4,3", "4.3" or "4,3 kg". */
export function parseKg(s: string): number | undefined {
  const n = Number(s.trim().replace(/\s*kg$/i, '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 && n < 200 ? n : undefined;
}

export const todayISO = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

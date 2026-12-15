/**
 * FHIR constants and helpers. These MIRROR infra/medplum/src/config.ts and spreadsheet.ts:
 * record keys must match so the app and the CLI never duplicate weigh-ins.
 * (Extract into a shared package once there is a third consumer.)
 */
import type { CodeableConcept, Coding, Extension, Immunization, ImmunizationRecommendation, MedicationAdministration, MedicationStatement, Observation, ObservationComponent, Patient, Reference, RelatedPerson, Resource } from '@medplum/fhirtypes';
import { FOODS, type Flavor, type Food, type FoodType } from './foods';
import { SPECIES_SNOMED, type CareItem, type Species } from './preventive';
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
  datePrecision: `${NS}/StructureDefinition/date-precision`,
  nextDoseDue: `${NS}/StructureDefinition/next-dose-due`,
  medicationUse: `${NS}/CodeSystem/medication-use`,
} as const;
export const PATIENT_ANIMAL = 'http://hl7.org/fhir/StructureDefinition/patient-animal';
export const LOINC = 'http://loinc.org';
export const UCUM = 'http://unitsofmeasure.org';
export const BODY_WEIGHT = `${LOINC}|29463-7`;

/** Who asserted the data. How it arrived (spreadsheet, app, CLI) stays in the channel tag but is not shown. */
export type Origin = 'vet' | 'owner' | 'unknown';

export function originOf(r: Resource): Origin {
  const tags = r.meta?.tag ?? [];
  const has = (system: string, code: string) => tags.some((tag) => tag.system === system && tag.code === code);
  if (has(SYS.source, 'clinician')) return 'vet';
  if (has(SYS.source, 'owner-reported')) return 'owner';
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

// ---------- dates ----------
// Convention: every stored date is a full timestamp (YYYY-MM-DDTHH:mm:ss±HH:MM). When only part of it
// is known, unknown parts are filled (month/day → 01, time → 12:00) and a primitive extension
// SYS.datePrecision (year | month | day) on the element says which parts to show. No extension = exact.
// Legacy values without time (YYYY, YYYY-MM, YYYY-MM-DD) are read with the precision of their length.

export type Precision = 'year' | 'month' | 'day' | 'exact';
export type Dated = { value?: string; precision: Precision };

const precisionFromLength = (v: string): Precision => (v.length <= 4 ? 'year' : v.length <= 7 ? 'month' : v.length <= 10 ? 'day' : 'exact');

/** Reads a dateTime element and its precision extension, e.g. dated(immunization, 'occurrenceDateTime'). */
export function dated(resource: object | undefined, field: string): Dated {
  const r = resource as Record<string, unknown> | undefined;
  const value = r?.[field] as string | undefined;
  const ext = (r?.[`_${field}`] as { extension?: { url?: string; valueCode?: string }[] } | undefined)?.extension;
  const declared = ext?.find((e) => e.url === SYS.datePrecision)?.valueCode as Precision | undefined;
  return { value, precision: declared ?? (value ? precisionFromLength(value) : 'exact') };
}

export const weighInDate = (o: Observation): Dated => dated(o, 'effectiveDateTime');

/** Milliseconds since epoch, for sorting and charts. Date-only legacy values count as local noon. */
export function instant(value?: string): number {
  if (!value) return 0;
  if (value.length <= 10) {
    const [y, m = 1, d = 1] = value.split('-').map(Number);
    return new Date(y, m - 1, d, 12).getTime();
  }
  return Date.parse(value);
}

/** Now (or a given local date-time) as a timestamp with the device's UTC offset. */
export function localTimestamp(date = new Date()): string {
  const pad = (n: number) => String(Math.trunc(Math.abs(n))).padStart(2, '0');
  const off = -date.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:00${sign}${pad(off / 60)}:${pad(off % 60)}`;
}

/** Value for <input type="datetime-local"> (YYYY-MM-DDTHH:mm, local time). */
export const localInputValue = (date = new Date()): string => localTimestamp(date).slice(0, 16);

/** Timestamp truncated to the minute with offset, as used in record keys: 2026-12-09T14:05-03:00. */
export const keyTimestamp = (ts: string): string => ts.slice(0, 16) + ts.slice(19);

// ---------- formatting ----------

export const normalize = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Whole months between a date (string or Dated) and today. Unknown parts count as mid-period. */
export function monthsSince(date?: string | Dated): number | undefined {
  const d = typeof date === 'string' || date === undefined ? { value: date, precision: date ? precisionFromLength(date) : ('exact' as Precision) } : date;
  if (!d.value) return undefined;
  const p = parts(d.value);
  const m = d.precision === 'year' ? 6 : p.m;
  const day = d.precision === 'year' || d.precision === 'month' ? 15 : p.d;
  const now = new Date();
  let months = (now.getFullYear() - p.y) * 12 + (now.getMonth() + 1 - m);
  if (now.getDate() < day) months--;
  return months;
}

export function age(birthDate?: string): string | undefined {
  const months = monthsSince(birthDate);
  if (months === undefined || months < 0) return undefined;
  return t.time.age(Math.floor(months / 12), months % 12);
}

export function timeAgo(date?: string | Dated): string {
  const months = monthsSince(date);
  if (months === undefined) return '';
  if (months < 1) return t.time.thisMonth;
  if (months < 12) return t.time.monthsAgo(months);
  return t.time.yearsAgo(Math.floor(months / 12), months % 12);
}

/** Calendar parts as written in the value (its own offset), so dates never shift across time zones. */
function parts(value: string): { y: number; m: number; d: number; time?: string } {
  const [y, m = 1, d = 1] = value.slice(0, 10).split('-').map(Number);
  return { y, m, d, time: value.length > 10 ? value.slice(11, 16) : undefined };
}

/** Formats a date respecting its precision: year, month/year, or day/month/year (plus time if asked and exact). */
export function formatDate(date?: string | Dated, withTime = false): string {
  const { value, precision } = typeof date === 'string' || date === undefined ? { value: date, precision: date ? precisionFromLength(date) : 'exact' } : date;
  if (!value) return '—';
  const { y, m, d, time } = parts(value);
  const local = new Date(y, m - 1, d);
  if (precision === 'year') return String(y);
  if (precision === 'month') return local.toLocaleDateString(t.locale, { month: '2-digit', year: 'numeric' });
  const day = local.toLocaleDateString(t.locale);
  return withTime && precision === 'exact' && time ? `${day} ${time}` : day;
}

export function formatShortDate(date?: string | Dated): string {
  const d = typeof date === 'string' || date === undefined ? { value: date, precision: date ? precisionFromLength(date) : ('exact' as Precision) } : date;
  if (!d.value || d.precision === 'year' || d.precision === 'month') return formatDate(d);
  const { y, m, d: day } = parts(d.value);
  return new Date(y, m - 1, day).toLocaleDateString(t.locale, { day: '2-digit', month: '2-digit' });
}

export const formatKg = (n?: number): string =>
  n === undefined ? '—' : `${n.toLocaleString(t.locale, { minimumFractionDigits: 1, maximumFractionDigits: 2 })} kg`;

/** Accepts "4,3", "4.3" or "4,3 kg". */
export function parseKg(s: string): number | undefined {
  const n = Number(s.trim().replace(/\s*kg$/i, '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 && n < 200 ? n : undefined;
}



// ---------- food intake ----------
// One Observation per "pet ate X": code food-intake, value = the food (catalog or owner-added),
// components = type, brand, flavor, amount and acceptance (all optional except type).

export const FOOD = {
  observationType: `${NS}/CodeSystem/pet-observation`,
  catalog: `${NS}/CodeSystem/food-catalog`,
  ownerFood: `${NS}/CodeSystem/owner-food`,
  component: `${NS}/CodeSystem/food-intake-component`,
  type: `${NS}/CodeSystem/food-type`,
  flavor: `${NS}/CodeSystem/food-flavor`,
  acceptance: `${NS}/CodeSystem/food-acceptance`,
} as const;
export const FOOD_INTAKE = `${FOOD.observationType}|food-intake`;

export type Acceptance = 'all' | 'partial' | 'refused';
export type AmountUnit = 'g' | 'unit';
export type Intake = { food: Food; custom: boolean; amount?: { value: number; unit: AmountUnit }; acceptance?: Acceptance };

const comp = (code: string, value: Partial<ObservationComponent>): ObservationComponent => ({ code: { coding: [{ system: FOOD.component, code }] }, ...value });

export function newFoodIntake(pet: Reference<Patient>, guardian: Reference<RelatedPerson> | undefined, intake: Intake, timestamp: string, key: string): Observation {
  const { food, amount, acceptance } = intake;
  const components: ObservationComponent[] = [
    comp('type', { valueCodeableConcept: { coding: [{ system: FOOD.type, code: food.type }] } }),
  ];
  if (food.brand) components.push(comp('brand', { valueString: food.brand }));
  if (food.flavor) components.push(comp('flavor', { valueCodeableConcept: { coding: [{ system: FOOD.flavor, code: food.flavor }] } }));
  if (amount) {
    components.push(comp('amount', {
      valueQuantity: amount.unit === 'g'
        ? { value: amount.value, unit: 'g', system: UCUM, code: 'g' }
        : { value: amount.value, unit: 'unidade', system: UCUM, code: '{unit}' },
    }));
  }
  if (acceptance) components.push(comp('acceptance', { valueCodeableConcept: { coding: [{ system: FOOD.acceptance, code: acceptance }] } }));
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
    code: { coding: [{ system: FOOD.observationType, code: 'food-intake', display: 'Food intake' }], text: 'Alimento consumido' },
    subject: pet,
    effectiveDateTime: timestamp,
    valueCodeableConcept: { coding: [{ system: intake.custom ? FOOD.ownerFood : FOOD.catalog, code: food.code, display: food.name }], text: food.name },
    component: components,
    ...(guardian ? { performer: [guardian] } : {}),
  };
}

const compCode = (o: Observation, code: string) => o.component?.find((c) => c.code.coding?.some((x) => x.system === FOOD.component && x.code === code));

/** Reads a food-intake Observation back into an Intake. */
export function readIntake(o: Observation): Intake {
  const coding = o.valueCodeableConcept?.coding?.[0];
  const catalog = coding?.system === FOOD.catalog ? FOODS.find((f) => f.code === coding.code) : undefined;
  const amountQ = compCode(o, 'amount')?.valueQuantity;
  return {
    custom: !catalog,
    food: catalog ?? {
      code: coding?.code ?? 'unknown',
      name: o.valueCodeableConcept?.text ?? coding?.display ?? '?',
      type: (compCode(o, 'type')?.valueCodeableConcept?.coding?.[0]?.code as FoodType) ?? 'other',
      brand: compCode(o, 'brand')?.valueString ?? '',
      flavor: compCode(o, 'flavor')?.valueCodeableConcept?.coding?.[0]?.code as Flavor | undefined,
    },
    amount: amountQ?.value !== undefined ? { value: amountQ.value, unit: amountQ.code === 'g' ? 'g' : 'unit' } : undefined,
    acceptance: compCode(o, 'acceptance')?.valueCodeableConcept?.coding?.[0]?.code as Acceptance | undefined,
  };
}

/** Catalog plus foods the owner added before (from history), so the picker list grows with use. */
export function foodOptions(intakes: Observation[]): { food: Food; custom: boolean }[] {
  const seen = new Set(FOODS.map((f) => f.code));
  const custom: Food[] = [];
  for (const o of intakes) {
    const i = readIntake(o);
    if (i.custom && !seen.has(i.food.code)) { seen.add(i.food.code); custom.push(i.food); }
  }
  return [...FOODS.map((food) => ({ food, custom: false })), ...custom.map((food) => ({ food, custom: true }))];
}

/** Stable code for an owner-added food, derived from its name. */
export const customFoodCode = (name: string): string => `custom-${normalize(name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;

// ---------- vaccines and parasite control (owner copies them from the vaccination card) ----------

/** Recorded as deceased (Patient.deceasedDateTime or deceasedBoolean). Hidden from the list and attention by default. */
export const isDeceased = (p: Patient): boolean => Boolean(p.deceasedDateTime) || p.deceasedBoolean === true;

export function speciesOf(p: Patient): Species | undefined {
  const ext = p.extension?.find((e) => e.url === PATIENT_ANIMAL)?.extension?.find((e) => e.url === 'species');
  const code = ext?.valueCodeableConcept?.coding?.find((c) => SPECIES_SNOMED[c.code ?? ''])?.code;
  return code ? SPECIES_SNOMED[code] : undefined;
}

const ownerAppMeta = () => ({
  tag: [
    { system: SYS.source, code: 'owner-reported', display: 'Informado pelo tutor' },
    { system: SYS.channel, code: 'app', display: 'App do tutor' },
  ] as Coding[],
});

/** A day picked in a date input (YYYY-MM-DD) as a timestamp at local noon, flagged with precision "day". */
export function dayTimestamp(day: string): { value: string; precision: Extension } {
  const [y, m, d] = day.split('-').map(Number);
  return { value: localTimestamp(new Date(y, m - 1, d, 12, 0)), precision: { url: SYS.datePrecision, valueCode: 'day' } };
}

/** Owner-entered "next dose due" (written on the vaccination card). Provisional extension until we model ImmunizationRecommendation. */
function nextDoseExtension(day?: string): Extension[] {
  if (!day) return [];
  const ts = dayTimestamp(day);
  return [{ url: SYS.nextDoseDue, valueDateTime: ts.value, _valueDateTime: { extension: [ts.precision] } } as Extension];
}

export const nextDoseDue = (r: Immunization | MedicationStatement): string | undefined =>
  r.extension?.find((e) => e.url === SYS.nextDoseDue)?.valueDateTime;

/** `items`: one vaccine, or everything a single parasite-control product covers (e.g. worms + fleas). */
export type CareEntry = { items: CareItem[]; otherName?: string; day: string; nextDay?: string; product?: string; lot?: string; clinic?: string; vet?: string };

function careConcept(e: CareEntry): CodeableConcept {
  if (!e.items.length) return { text: e.otherName ?? '?' };
  const names = [...e.items.map((i) => i.display), ...(e.otherName ? [e.otherName] : [])].join(' + ');
  return {
    coding: e.items.map((i) => ({ system: SYS.catalog, code: i.code, display: i.display })),
    text: e.product ? `${names} (${e.product})` : names,
  };
}

export function newVaccination(pet: Reference<Patient>, e: CareEntry, key: string): Immunization {
  const when = dayTimestamp(e.day);
  return {
    resourceType: 'Immunization',
    meta: ownerAppMeta(),
    identifier: [{ system: SYS.record, value: key }],
    // Next dose goes in an ImmunizationRecommendation (newNextDoseRecommendation), not here.
    status: 'completed',
    vaccineCode: careConcept(e),
    patient: pet,
    occurrenceDateTime: when.value,
    _occurrenceDateTime: { extension: [when.precision] },
    recorded: localTimestamp(),
    // Owner-reported, copied from the card: never primarySource (enforced by the access policy too).
    primarySource: false,
    reportOrigin: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/immunization-origin', code: 'record', display: 'Written Record' }], text: 'Carteirinha de vacinação' },
    ...(e.product ? { manufacturer: { display: e.product } } : {}),
    ...(e.lot ? { lotNumber: e.lot } : {}),
    ...(e.clinic ? { location: { display: e.clinic } } : {}),
    ...(e.vet ? { performer: [{ actor: { display: e.vet } }] } : {}),
  } as Immunization;
}

export function newParasiteControl(pet: Reference<Patient>, guardian: Reference<RelatedPerson> | undefined, e: CareEntry, key: string): MedicationStatement {
  const when = dayTimestamp(e.day);
  return {
    resourceType: 'MedicationStatement',
    meta: ownerAppMeta(),
    identifier: [{ system: SYS.record, value: key }],
    extension: nextDoseExtension(e.nextDay),
    status: 'completed',
    medicationCodeableConcept: careConcept(e),
    subject: pet,
    effectiveDateTime: when.value,
    _effectiveDateTime: { extension: [when.precision] },
    dateAsserted: localTimestamp(),
    category: { coding: [{ system: SYS.medicationUse, code: 'parasite-control', display: 'Antiparasitário' }] },
    ...(guardian ? { informationSource: guardian } : {}),
    // With a catalog item the product is part of the text (careConcept).
    ...(e.product && !e.items.length ? { note: [{ text: `Produto: ${e.product}` }] } : {}),
  } as MedicationStatement;
}

// ---------- next dose as ImmunizationRecommendation (replaces the provisional extension on vaccines) ----------

/** One recommendation per dose: "next dose due on X", copied from the card. Key: recordKey(['proxima-dose', immunizationId]). */
export function newNextDoseRecommendation(imm: Immunization, nextDay: string, key: string): ImmunizationRecommendation {
  const next = dayTimestamp(nextDay);
  return {
    resourceType: 'ImmunizationRecommendation',
    meta: ownerAppMeta(),
    identifier: [{ system: SYS.record, value: key }],
    patient: imm.patient,
    date: localTimestamp(),
    recommendation: [{
      vaccineCode: [imm.vaccineCode],
      forecastStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/immunization-recommendation-status', code: 'due' }] },
      dateCriterion: [{
        code: { coding: [{ system: 'http://loinc.org', code: '30980-7', display: 'Date vaccine due' }] },
        value: next.value,
        _value: { extension: [next.precision] },
      }],
      supportingImmunization: [{ reference: `Immunization/${imm.id}` }],
    }],
  } as unknown as ImmunizationRecommendation;
}

/** Next dose for a vaccine or parasite-control record: recommendation first, then the legacy extension. */
export function nextDose(r: Immunization | MedicationStatement, recommendations: ImmunizationRecommendation[] = []): Dated | undefined {
  if (r.resourceType === 'Immunization' && r.id) {
    const ref = `Immunization/${r.id}`;
    for (const ir of recommendations) {
      const rec = ir.recommendation?.find((x) => x.supportingImmunization?.some((s) => s.reference === ref));
      const dc = rec?.dateCriterion?.[0];
      if (dc?.value) return dated(dc, 'value');
    }
  }
  const ext = r.extension?.find((e) => e.url === SYS.nextDoseDue);
  return ext?.valueDateTime ? dated(ext, 'valueDateTime') : undefined;
}

// ---------- medications in use and doses given ----------

export const FREQUENCIES = ['q24h', 'q12h', 'q8h', 'weekly', 'prn'] as const;
export type Frequency = (typeof FREQUENCIES)[number];
const TIMING: Record<Exclude<Frequency, 'prn'>, { period: number; periodUnit: 'h' | 'wk' }> = {
  q24h: { period: 24, periodUnit: 'h' }, q12h: { period: 12, periodUnit: 'h' }, q8h: { period: 8, periodUnit: 'h' }, weekly: { period: 1, periodUnit: 'wk' },
};

export const isTreatment = (m: MedicationStatement) => m.category?.coding?.some((c) => c.system === SYS.medicationUse && c.code === 'treatment') ?? false;

export function frequencyOf(m: MedicationStatement): Frequency | undefined {
  const d = m.dosage?.[0];
  if (d?.asNeededBoolean) return 'prn';
  const r = d?.timing?.repeat;
  return (Object.keys(TIMING) as (keyof typeof TIMING)[]).find((f) => TIMING[f].period === r?.period && TIMING[f].periodUnit === r?.periodUnit);
}

/** Hours between doses, when the frequency is regular. */
export function intervalHours(m: MedicationStatement): number | undefined {
  const f = frequencyOf(m);
  if (!f || f === 'prn') return undefined;
  return TIMING[f].periodUnit === 'wk' ? TIMING[f].period * 168 : TIMING[f].period;
}

export type MedicationEntry = { name: string; dose?: string; frequency?: Frequency; startDay: string; startPrecision?: 'day' | 'month'; endDay?: string; note?: string };

export function newMedication(pet: Reference<Patient>, guardian: Reference<RelatedPerson> | undefined, e: MedicationEntry, key: string): MedicationStatement {
  const start = dayTimestamp(e.startDay);
  if (e.startPrecision === 'month') start.precision = { url: SYS.datePrecision, valueCode: 'month' };
  const end = e.endDay ? dayTimestamp(e.endDay) : undefined;
  const finished = !!e.endDay && e.endDay < localInputValue().slice(0, 10);
  return {
    resourceType: 'MedicationStatement',
    meta: ownerAppMeta(),
    identifier: [{ system: SYS.record, value: key }],
    status: finished ? 'completed' : 'active',
    category: { coding: [{ system: SYS.medicationUse, code: 'treatment', display: 'Tratamento' }] },
    medicationCodeableConcept: { text: e.name },
    subject: pet,
    effectivePeriod: { start: start.value, _start: { extension: [start.precision] }, ...(end ? { end: end.value, _end: { extension: [end.precision] } } : {}) },
    dateAsserted: localTimestamp(),
    ...(guardian ? { informationSource: guardian } : {}),
    dosage: [{
      ...(e.dose ? { text: e.dose } : {}),
      ...(e.frequency === 'prn' ? { asNeededBoolean: true } : e.frequency ? { timing: { repeat: { frequency: 1, ...TIMING[e.frequency] } } } : {}),
    }],
    ...(e.note ? { note: [{ text: e.note }] } : {}),
  } as MedicationStatement;
}

/** "Dei agora": one dose given by the owner, linked to the medication statement. */
export function newDoseGiven(m: MedicationStatement, guardian: Reference<RelatedPerson> | undefined, timestamp: string, key: string): MedicationAdministration {
  return {
    resourceType: 'MedicationAdministration',
    meta: ownerAppMeta(),
    identifier: [{ system: SYS.record, value: key }],
    status: 'completed',
    medicationCodeableConcept: m.medicationCodeableConcept,
    subject: m.subject,
    effectiveDateTime: timestamp,
    supportingInformation: [{ reference: `MedicationStatement/${m.id}` }],
    ...(guardian ? { performer: [{ actor: guardian }] } : {}),
    // dosage needs a structured dose (mad-1); the free-text dose goes in a note.
    ...(m.dosage?.[0]?.text ? { note: [{ text: `Dose: ${m.dosage[0].text}` }] } : {}),
  } as MedicationAdministration;
}

export const administrationOf = (a: MedicationAdministration) => a.supportingInformation?.find((s) => s.reference?.startsWith('MedicationStatement/'))?.reference;

/** "2 h", "35 min", "3 dias" — compact elapsed time for doses. */
export function hoursAgo(hours: number): string {
  if (hours < 1) return t.time.minutes(Math.max(1, Math.round(hours * 60)));
  if (hours < 48) return t.time.hours(Math.round(hours));
  return t.time.days(Math.round(hours / 24));
}

// ---------- key status (FIV/FeLV and other long-term facts shown on top of the record) ----------

const SNOMED_RESULT: Record<string, 'positive' | 'negative'> = { '10828004': 'positive', '260385009': 'negative' };

export function testResult(o: Observation): 'positive' | 'negative' | undefined {
  const code = o.valueCodeableConcept?.coding?.find((c) => SNOMED_RESULT[c.code ?? ''])?.code;
  return code ? SNOMED_RESULT[code] : undefined;
}

/** Retroviral screening tests that should always be visible for cats (catalog codes, stored data). */
export const KEY_TESTS = [{ code: 'teste-fiv', short: 'FIV' }, { code: 'teste-felv', short: 'FeLV' }] as const;

export const testCode = (o: Observation) => o.code?.coding?.find((c) => c.system === SYS.catalog)?.code;

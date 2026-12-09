/** Shared constants. The systems (URIs) are provisional until the project IG exists. Values are stored data: do not change. */
export const BASE_URL = process.env.MEDPLUM_BASE_URL ?? 'http://localhost:8103/';

const NS = 'https://petproject.example/fhir';
export const SYS = {
  /** Who asserted the data: owner-reported | clinician. Enforced by the AccessPolicies. */
  source: `${NS}/CodeSystem/record-source`,
  /** Input channel: spreadsheet-import | app | cli. */
  channel: `${NS}/CodeSystem/record-channel`,
  /** Preventive care catalog (vaccines, tests, parasite control). */
  catalog: `${NS}/CodeSystem/pet-preventive-care`,
  petKey: `${NS}/identifier/pet-key`,
  ownerKey: `${NS}/identifier/tutor-key`,
  guardianship: `${NS}/identifier/tutela`,
  importRow: `${NS}/identifier/import-row`,
  record: `${NS}/identifier/registro`,
  coatColor: `${NS}/StructureDefinition/coat-color`,
  birthDateEstimated: `${NS}/StructureDefinition/birthdate-estimated`,
  guardianshipRole: `${NS}/CodeSystem/tutela-role`,
  /** Precision of a dateTime whose source was partial: year | month | day (absent = exact). See dates.ts. */
  datePrecision: `${NS}/StructureDefinition/date-precision`,
  /** Provisional next-dose extension. Vaccines moved to ImmunizationRecommendation (migrate-next-dose.ts); parasite control still uses it. */
  nextDoseDue: `${NS}/StructureDefinition/next-dose-due`,
} as const;

export const PATIENT_ANIMAL = 'http://hl7.org/fhir/StructureDefinition/patient-animal';
export const SNOMED = 'http://snomed.info/sct';
export const LOINC = 'http://loinc.org';
export const UCUM = 'http://unitsofmeasure.org';

/** Local directory (gitignored) for generated credentials, import previews and PDFs. */
export const LOCAL_DIR = new URL('../.local/', import.meta.url);

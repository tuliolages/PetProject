/** Constantes compartilhadas. Os sistemas (URIs) são provisórios até o IG do projeto existir. */
export const BASE_URL = process.env.MEDPLUM_BASE_URL ?? 'http://localhost:8103/';

const NS = 'https://petproject.example/fhir';
export const SYS = {
  /** Origem do dado (quem afirmou): owner-reported | clinician. Imposta pelas AccessPolicies. */
  origem: `${NS}/CodeSystem/record-source`,
  /** Canal de entrada: spreadsheet-import | app | cli. */
  canal: `${NS}/CodeSystem/record-channel`,
  /** Catálogo de cuidados preventivos (vacinas, testes, antiparasitários). */
  catalogo: `${NS}/CodeSystem/pet-preventive-care`,
  petKey: `${NS}/identifier/pet-key`,
  tutorKey: `${NS}/identifier/tutor-key`,
  tutela: `${NS}/identifier/tutela`,
  importacao: `${NS}/identifier/import-row`,
  registro: `${NS}/identifier/registro`,
  pelagem: `${NS}/StructureDefinition/coat-color`,
  nascimentoEstimado: `${NS}/StructureDefinition/birthdate-estimated`,
  papelTutela: `${NS}/CodeSystem/tutela-role`,
} as const;

export const PATIENT_ANIMAL = 'http://hl7.org/fhir/StructureDefinition/patient-animal';
export const SNOMED = 'http://snomed.info/sct';
export const LOINC = 'http://loinc.org';
export const UCUM = 'http://unitsofmeasure.org';

/** Diretório local (gitignored) para credenciais geradas, prévias de importação e PDFs. */
export const LOCAL_DIR = new URL('../.local/', import.meta.url);

/**
 * AccessPolicies do projeto. Regras do CLAUDE.md (aprendidas no spike):
 * 1. todo membership tem a política-base (sem ela = acesso irrestrito);
 * 2. recursos clínicos sem a interação 'delete';
 * 3. origem imposta por writeConstraint; tutor nunca grava primarySource=true.
 */
import type { AccessPolicy } from '@medplum/fhirtypes';
import { SYS } from './config.ts';

export const NOME_BASE = 'petproject-base';
export const NOME_TUTOR = 'petproject-tutor';

export const CLINICOS = [
  'Immunization',
  'Observation',
  'MedicationStatement',
  'AllergyIntolerance',
  'Condition',
  'DiagnosticReport',
] as const;

const SEM_DELETE = ['read', 'vread', 'history', 'search', 'create', 'update'];
const LEITURA = ['read', 'vread', 'history', 'search'];
const TAG_TUTOR = `meta.tag.where(system='${SYS.origem}' and code='owner-reported').exists()`;

/** Só o próprio perfil. Garante que "sem pets" nunca vire "sem restrição". */
export function politicaBase(): AccessPolicy {
  return {
    resourceType: 'AccessPolicy',
    name: NOME_BASE,
    resource: [
      { resourceType: 'RelatedPerson', criteria: 'RelatedPerson?_id=%profile.id', readonly: true },
      { resourceType: 'Practitioner', criteria: 'Practitioner?_id=%profile.id', readonly: true },
    ],
  } as AccessPolicy;
}

/** Tutor, parametrizada por %pet: uma entrada de access por pet (ADR 0003). */
export function politicaTutor(): AccessPolicy {
  return {
    resourceType: 'AccessPolicy',
    name: NOME_TUTOR,
    resource: [
      // o tutor edita a ficha do pet, mas não cria pet (é o Bot/admin) nem apaga
      { resourceType: 'Patient', criteria: 'Patient?_compartment=%pet', interaction: [...LEITURA, 'update'] },
      // vínculos de tutela do pet: só leitura (quem cria é o Bot/admin)
      { resourceType: 'RelatedPerson', criteria: 'RelatedPerson?_compartment=%pet', interaction: LEITURA },
      ...CLINICOS.map((rt) => ({
        resourceType: rt,
        criteria: `${rt}?_compartment=%pet`,
        interaction: SEM_DELETE,
        writeConstraint: [
          { language: 'text/fhirpath', expression: `%before.exists() implies %before.${TAG_TUTOR}` },
          { language: 'text/fhirpath', expression: `%after.${TAG_TUTOR}` },
          ...(rt === 'Immunization' ? [{ language: 'text/fhirpath', expression: '%after.primarySource != true' }] : []),
        ],
      })),
    ],
  } as AccessPolicy;
}

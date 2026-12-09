/**
 * Project AccessPolicies. Rules from CLAUDE.md (learned in the spike):
 * 1. every membership has the base policy (without it = unrestricted access);
 * 2. clinical resources without the 'delete' interaction;
 * 3. origin enforced by writeConstraint; the owner never writes primarySource=true.
 */
import type { AccessPolicy } from '@medplum/fhirtypes';
import { SYS } from './config.ts';

// Policy names are looked up on the server: do not rename.
export const BASE_POLICY_NAME = 'petproject-base';
export const OWNER_POLICY_NAME = 'petproject-tutor';

export const CLINICAL_TYPES = [
  'Immunization',
  'ImmunizationRecommendation',
  'Observation',
  'MedicationAdministration',
  'MedicationStatement',
  'AllergyIntolerance',
  'Condition',
  'DiagnosticReport',
] as const;

const NO_DELETE = ['read', 'vread', 'history', 'search', 'create', 'update'];
const READ_ONLY = ['read', 'vread', 'history', 'search'];
const OWNER_TAG = `meta.tag.where(system='${SYS.source}' and code='owner-reported').exists()`;

/** Own profile only. Ensures "no pets" never becomes "no restrictions". */
export function basePolicy(): AccessPolicy {
  return {
    resourceType: 'AccessPolicy',
    name: BASE_POLICY_NAME,
    resource: [
      { resourceType: 'RelatedPerson', criteria: 'RelatedPerson?_id=%profile.id', readonly: true },
      { resourceType: 'Practitioner', criteria: 'Practitioner?_id=%profile.id', readonly: true },
    ],
  } as AccessPolicy;
}

/** Owner policy, parameterized by %pet: one access entry per pet (ADR 0003). */
export function ownerPolicy(): AccessPolicy {
  return {
    resourceType: 'AccessPolicy',
    name: OWNER_POLICY_NAME,
    resource: [
      // the owner edits the pet record, but does not create pets (Bot/admin does) nor delete
      { resourceType: 'Patient', criteria: 'Patient?_compartment=%pet', interaction: [...READ_ONLY, 'update'] },
      // the pet's guardianship links: read-only (created by the Bot/admin)
      { resourceType: 'RelatedPerson', criteria: 'RelatedPerson?_compartment=%pet', interaction: READ_ONLY },
      ...CLINICAL_TYPES.map((rt) => ({
        resourceType: rt,
        criteria: `${rt}?_compartment=%pet`,
        interaction: NO_DELETE,
        writeConstraint: [
          { language: 'text/fhirpath', expression: `%before.exists() implies %before.${OWNER_TAG}` },
          { language: 'text/fhirpath', expression: `%after.${OWNER_TAG}` },
          ...(rt === 'Immunization' ? [{ language: 'text/fhirpath', expression: '%after.primarySource != true' }] : []),
        ],
      })),
    ],
  } as AccessPolicy;
}

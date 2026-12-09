/**
 * Owner and pet registration in the ADR 0003 model (one RelatedPerson per pet + Person).
 * Runs with the ADMIN client: plays the "create-pet" Bot role until the Bot exists.
 * Idempotent: can run repeatedly without duplicating anything or overwriting owner edits.
 */
import { createReference, getReferenceString, type MedplumClient } from '@medplum/core';
import type { AccessPolicy, Patient, Person, ProjectMembership, Reference, RelatedPerson } from '@medplum/fhirtypes';
import { randomPassword, readState, saveState, type OwnerState } from './client.ts';
import { SYS } from './config.ts';
import { BASE_POLICY_NAME, OWNER_POLICY_NAME } from './policies.ts';

async function policyRef(m: MedplumClient, name: string): Promise<Reference<AccessPolicy>> {
  const p = await m.searchOne('AccessPolicy', { name });
  if (!p) throw new Error(`AccessPolicy ${name} não encontrada: rode "npm run setup" antes.`);
  return createReference(p);
}

/** Main owner's Person + local credentials. The membership is only created with the first pet (it needs a RelatedPerson). */
export async function ensureOwner(m: MedplumClient): Promise<OwnerState> {
  const person = await m.createResourceIfNoneExist<Person>(
    {
      resourceType: 'Person',
      identifier: [{ system: SYS.ownerKey, value: 'principal' }],
      name: [{ text: 'Tutor principal' }],
      active: true,
    },
    `identifier=${SYS.ownerKey}|principal`
  );
  const current = readState<OwnerState>('tutor');
  if (current?.personId === person.id) return current;
  const created: OwnerState = { email: `tutor-${Date.now()}@petproject.local`, password: randomPassword(), personId: person.id as string };
  saveState('tutor', created);
  return created;
}

export type EnsuredPet = { patient: Patient; guardianship: RelatedPerson; created: boolean };

export async function ensurePet(
  m: MedplumClient,
  projectId: string,
  state: OwnerState,
  petKey: string,
  data: Patient
): Promise<EnsuredPet> {
  const existing = await m.searchOne('Patient', { identifier: `${SYS.petKey}|${petKey}` });
  const patient =
    existing ??
    (await m.createResourceIfNoneExist<Patient>(
      { ...data, identifier: [{ system: SYS.petKey, value: petKey }, ...(data.identifier ?? [])] },
      `identifier=${SYS.petKey}|${petKey}`
    ));

  // one RelatedPerson per (owner, pet)
  const guardianshipId = `${state.personId}.${patient.id}`;
  const guardianship = await m.createResourceIfNoneExist<RelatedPerson>(
    {
      resourceType: 'RelatedPerson',
      identifier: [{ system: SYS.guardianship, value: guardianshipId }],
      active: true,
      patient: createReference(patient),
      relationship: [{ coding: [{ system: SYS.guardianshipRole, code: 'tutor', display: 'Tutor(a)' }], text: 'Tutor(a)' }],
      name: [{ text: 'Tutor principal' }],
      period: { start: new Date().toISOString().slice(0, 10) },
    },
    `identifier=${SYS.guardianship}|${guardianshipId}`
  );

  // Person.link → all of the owner's guardianship links
  const person = await m.readResource('Person', state.personId);
  const ref = getReferenceString(guardianship);
  if (!person.link?.some((l) => l.target.reference === ref)) {
    await m.updateResource<Person>({ ...person, link: [...(person.link ?? []), { target: createReference(guardianship) }] });
  }

  // access: base policy ALWAYS + one %pet entry per pet
  const base = { policy: await policyRef(m, BASE_POLICY_NAME) };
  const forPet = { policy: await policyRef(m, OWNER_POLICY_NAME), parameter: [{ name: 'pet', valueReference: createReference(patient) }] };
  if (!state.membershipId) {
    const membership = (await m.post(`admin/projects/${projectId}/invite`, {
      resourceType: 'RelatedPerson',
      firstName: 'Tutor',
      lastName: 'Principal',
      email: state.email,
      password: state.password,
      sendEmail: false,
      membership: { profile: createReference(guardianship), access: [base, forPet] },
    })) as ProjectMembership;
    state.membershipId = membership.id;
    saveState('tutor', state);
  } else {
    const membership = await m.readResource('ProjectMembership', state.membershipId);
    const access = membership.access ?? [];
    const hasBase = access.some((a) => a.policy?.reference === base.policy.reference);
    const hasPet = access.some((a) => a.parameter?.some((p) => p.valueReference?.reference === getReferenceString(patient)));
    if (!hasBase || !hasPet) {
      await m.updateResource<ProjectMembership>({
        ...membership,
        access: [...(hasBase ? [] : [base]), ...access, ...(hasPet ? [] : [forPet])],
      });
    }
  }
  return { patient, guardianship, created: !existing };
}

/**
 * Cadastro de tutor e pet no modelo do ADR 0003 (um RelatedPerson por pet + Person).
 * Roda com o cliente ADMIN: faz o papel do Bot "criar-pet" até ele existir.
 * Idempotente: pode rodar várias vezes sem duplicar nada e sem sobrescrever o que o tutor editou.
 */
import { createReference, getReferenceString, type MedplumClient } from '@medplum/core';
import type { AccessPolicy, Patient, Person, ProjectMembership, Reference, RelatedPerson } from '@medplum/fhirtypes';
import { lerEstado, salvarEstado, senhaAleatoria, type EstadoTutor } from './cliente.ts';
import { SYS } from './config.ts';
import { NOME_BASE, NOME_TUTOR } from './politicas.ts';

async function politica(m: MedplumClient, nome: string): Promise<Reference<AccessPolicy>> {
  const p = await m.searchOne('AccessPolicy', { name: nome });
  if (!p) throw new Error(`AccessPolicy ${nome} não encontrada: rode "npm run setup" antes.`);
  return createReference(p);
}

/** Person do tutor principal + credenciais locais. O membership só nasce com o primeiro pet (precisa de um RelatedPerson). */
export async function garantirTutor(m: MedplumClient): Promise<EstadoTutor> {
  const person = await m.createResourceIfNoneExist<Person>(
    {
      resourceType: 'Person',
      identifier: [{ system: SYS.tutorKey, value: 'principal' }],
      name: [{ text: 'Tutor principal' }],
      active: true,
    },
    `identifier=${SYS.tutorKey}|principal`
  );
  const atual = lerEstado<EstadoTutor>('tutor');
  if (atual?.personId === person.id) return atual;
  const novo: EstadoTutor = { email: `tutor-${Date.now()}@petproject.local`, password: senhaAleatoria(), personId: person.id as string };
  salvarEstado('tutor', novo);
  return novo;
}

export type PetGarantido = { patient: Patient; tutela: RelatedPerson; novo: boolean };

export async function garantirPet(
  m: MedplumClient,
  projectId: string,
  estado: EstadoTutor,
  chave: string,
  dados: Patient
): Promise<PetGarantido> {
  const antes = await m.searchOne('Patient', { identifier: `${SYS.petKey}|${chave}` });
  const patient =
    antes ??
    (await m.createResourceIfNoneExist<Patient>(
      { ...dados, identifier: [{ system: SYS.petKey, value: chave }, ...(dados.identifier ?? [])] },
      `identifier=${SYS.petKey}|${chave}`
    ));

  // 1 RelatedPerson por (tutor, pet)
  const idTutela = `${estado.personId}.${patient.id}`;
  const tutela = await m.createResourceIfNoneExist<RelatedPerson>(
    {
      resourceType: 'RelatedPerson',
      identifier: [{ system: SYS.tutela, value: idTutela }],
      active: true,
      patient: createReference(patient),
      relationship: [{ coding: [{ system: SYS.papelTutela, code: 'tutor', display: 'Tutor(a)' }], text: 'Tutor(a)' }],
      name: [{ text: 'Tutor principal' }],
      period: { start: new Date().toISOString().slice(0, 10) },
    },
    `identifier=${SYS.tutela}|${idTutela}`
  );

  // Person.link → todos os vínculos do tutor
  const person = await m.readResource('Person', estado.personId);
  const ref = getReferenceString(tutela);
  if (!person.link?.some((l) => l.target.reference === ref)) {
    await m.updateResource<Person>({ ...person, link: [...(person.link ?? []), { target: createReference(tutela) }] });
  }

  // acesso: política-base SEMPRE + uma entrada %pet por pet
  const base = { policy: await politica(m, NOME_BASE) };
  const doPet = { policy: await politica(m, NOME_TUTOR), parameter: [{ name: 'pet', valueReference: createReference(patient) }] };
  if (!estado.membershipId) {
    const mem = (await m.post(`admin/projects/${projectId}/invite`, {
      resourceType: 'RelatedPerson',
      firstName: 'Tutor',
      lastName: 'Principal',
      email: estado.email,
      password: estado.password,
      sendEmail: false,
      membership: { profile: createReference(tutela), access: [base, doPet] },
    })) as ProjectMembership;
    estado.membershipId = mem.id;
    salvarEstado('tutor', estado);
  } else {
    const mem = await m.readResource('ProjectMembership', estado.membershipId);
    const access = mem.access ?? [];
    const temBase = access.some((a) => a.policy?.reference === base.policy.reference);
    const temPet = access.some((a) => a.parameter?.some((p) => p.valueReference?.reference === getReferenceString(patient)));
    if (!temBase || !temPet) {
      await m.updateResource<ProjectMembership>({
        ...mem,
        access: [...(temBase ? [] : [base]), ...access, ...(temPet ? [] : [doPet])],
      });
    }
  }
  return { patient, tutela, novo: !antes };
}

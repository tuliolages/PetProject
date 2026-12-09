/** Owner-side helpers: find a pet by name and the guardianship link (ADR 0003). */
import type { MedplumClient } from '@medplum/core';
import type { Patient, RelatedPerson } from '@medplum/fhirtypes';
import { readState, type OwnerState } from './client.ts';
import { SYS } from './config.ts';

const normalize = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
export const petName = (p: Patient): string => p.name?.[0]?.text ?? p.name?.[0]?.given?.join(' ') ?? p.id ?? '?';

export async function myPets(c: MedplumClient): Promise<Patient[]> {
  const pets = await c.searchResources('Patient', { _count: '200', _sort: 'name' }, { cache: 'no-cache' } as never);
  return [...pets].sort((a, b) => petName(a).localeCompare(petName(b), 'pt-BR'));
}

export async function findPet(c: MedplumClient, name: string): Promise<Patient> {
  const pets = await myPets(c);
  const exact = pets.filter((p) => normalize(petName(p)) === normalize(name));
  const found = exact.length ? exact : pets.filter((p) => normalize(petName(p)).includes(normalize(name)));
  if (found.length === 1) return found[0];
  const list = pets.map((p) => `"${petName(p)}"`).join(', ');
  throw new Error(found.length ? `Mais de um pet corresponde a "${name}": seja mais específico.` : `Pet "${name}" não encontrado. Seus pets: ${list || 'nenhum'}`);
}

export async function myGuardianship(c: MedplumClient, pet: Patient): Promise<RelatedPerson> {
  const state = readState<OwnerState>('tutor');
  const rp = await c.searchOne('RelatedPerson', { identifier: `${SYS.guardianship}|${state?.personId}.${pet.id}` }, { cache: 'no-cache' } as never);
  if (!rp) throw new Error('Vínculo de tutela não encontrado para este pet.');
  return rp;
}

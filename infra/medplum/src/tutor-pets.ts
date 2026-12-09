/** Utilitários do lado do tutor: achar o pet pelo nome e o vínculo de tutela (ADR 0003). */
import type { MedplumClient } from '@medplum/core';
import type { Patient, RelatedPerson } from '@medplum/fhirtypes';
import { lerEstado, type EstadoTutor } from './cliente.ts';
import { SYS } from './config.ts';

const norm = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
export const nomeDoPet = (p: Patient): string => p.name?.[0]?.text ?? p.name?.[0]?.given?.join(' ') ?? p.id ?? '?';

export async function meusPets(t: MedplumClient): Promise<Patient[]> {
  const pets = await t.searchResources('Patient', { _count: '200', _sort: 'name' }, { cache: 'no-cache' } as never);
  return [...pets].sort((a, b) => nomeDoPet(a).localeCompare(nomeDoPet(b), 'pt-BR'));
}

export async function acharPet(t: MedplumClient, nome: string): Promise<Patient> {
  const pets = await meusPets(t);
  const exatos = pets.filter((p) => norm(nomeDoPet(p)) === norm(nome));
  const achados = exatos.length ? exatos : pets.filter((p) => norm(nomeDoPet(p)).includes(norm(nome)));
  if (achados.length === 1) return achados[0];
  const lista = pets.map((p) => `"${nomeDoPet(p)}"`).join(', ');
  throw new Error(achados.length ? `Mais de um pet corresponde a "${nome}": seja mais específico.` : `Pet "${nome}" não encontrado. Seus pets: ${lista || 'nenhum'}`);
}

export async function minhaTutela(t: MedplumClient, pet: Patient): Promise<RelatedPerson> {
  const estado = lerEstado<EstadoTutor>('tutor');
  const rp = await t.searchOne('RelatedPerson', { identifier: `${SYS.tutela}|${estado?.personId}.${pet.id}` }, { cache: 'no-cache' } as never);
  if (!rp) throw new Error('Vínculo de tutela não encontrado para este pet.');
  return rp;
}

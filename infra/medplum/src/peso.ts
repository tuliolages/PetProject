/**
 * Registra uma pesagem (histórico de peso).
 *   npm run peso -- "<nome do pet>" 4,3                  # data de hoje
 *   npm run peso -- "<nome do pet>" 4,3 --data 2026-11-20
 * Idempotente: registrar o mesmo peso na mesma data duas vezes não duplica.
 */
import { createReference } from '@medplum/core';
import type { Observation } from '@medplum/fhirtypes';
import { parseArgs } from 'node:util';
import { admin, descreverErro, tutor } from './cliente.ts';
import { LOINC, SYS } from './config.ts';
import { chaveRegistro, lerData, lerNumero, observacaoPeso } from './planilha.ts';
import { acharPet, minhaTutela } from './tutor-pets.ts';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { data: { type: 'string' } } });

async function main(): Promise<void> {
  const [nome, valor] = positionals;
  if (!nome || !valor) throw new Error('Uso: npm run peso -- "<nome do pet>" <kg> [--data AAAA-MM-DD]');
  const kg = lerNumero(valor);
  if (typeof kg !== 'number') throw new Error('Peso inválido (use kg, ex.: 4,3)');
  const data = values.data ? lerData(values.data) : new Date().toISOString().slice(0, 10);
  if (!data || data === 'invalida' || data.length !== 10) throw new Error('Data inválida (use AAAA-MM-DD ou DD/MM/AAAA)');

  const { projectId } = await admin();
  const t = await tutor(projectId);
  const pet = await acharPet(t, nome);
  const tutela = await minhaTutela(t, pet);
  const chave = chaveRegistro(['peso', pet.id as string, data, String(kg)]);
  const obs = await t.createResourceIfNoneExist<Observation>(
    observacaoPeso(createReference(pet), createReference(tutela), kg, data, 'cli', [{ system: SYS.registro, value: chave }]),
    `identifier=${SYS.registro}|${chave}`
  );
  const total = await t.searchResources('Observation', { subject: `Patient/${pet.id}`, code: `${LOINC}|29463-7`, _count: '1000' }, { cache: 'no-cache' } as never);
  console.log(`ok: pesagem registrada (Observation/${obs.id}). Pesagens deste pet: ${total.length}.`);
}

main().catch((e) => {
  console.error('ERRO', descreverErro(e));
  process.exitCode = 1;
});

/**
 * Records a weigh-in (weight history).
 *   npm run weight -- "<pet name>" 4,3                  # today
 *   npm run weight -- "<pet name>" 4,3 --date 2026-11-20
 * (--data still works.) Idempotent: the same weight on the same date twice does not duplicate.
 */
import { createReference } from '@medplum/core';
import type { Observation } from '@medplum/fhirtypes';
import { parseArgs } from 'node:util';
import { admin, describeError, owner } from './client.ts';
import { LOINC, SYS } from './config.ts';
import { findPet, myGuardianship } from './owner-pets.ts';
import { parseDate, parseNumber, recordKey, weightObservation } from './spreadsheet.ts';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { date: { type: 'string' }, data: { type: 'string' } } });
/** First part of the stored record key, shared with apps/tutor: data, do not translate. */
const KEY_PREFIX = 'peso';

async function main(): Promise<void> {
  const [name, value] = positionals;
  if (!name || !value) throw new Error('Uso: npm run weight -- "<nome do pet>" <kg> [--date AAAA-MM-DD]');
  const kg = parseNumber(value);
  if (typeof kg !== 'number') throw new Error('Peso inválido (use kg, ex.: 4,3)');
  const rawDate = values.date ?? values.data;
  const date = rawDate ? parseDate(rawDate) : new Date().toISOString().slice(0, 10);
  if (!date || date === 'invalid' || date.length !== 10) throw new Error('Data inválida (use AAAA-MM-DD ou DD/MM/AAAA)');

  const { projectId } = await admin();
  const o = await owner(projectId);
  const pet = await findPet(o, name);
  const guardianship = await myGuardianship(o, pet);
  const key = recordKey([KEY_PREFIX, pet.id as string, date, String(kg)]);
  const obs = await o.createResourceIfNoneExist<Observation>(
    weightObservation(createReference(pet), createReference(guardianship), kg, date, 'cli', [{ system: SYS.record, value: key }]),
    `identifier=${SYS.record}|${key}`
  );
  const total = await o.searchResources('Observation', { subject: `Patient/${pet.id}`, code: `${LOINC}|29463-7`, _count: '1000' }, { cache: 'no-cache' } as never);
  console.log(`ok: pesagem registrada (Observation/${obs.id}). Pesagens deste pet: ${total.length}.`);
}

main().catch((e) => {
  console.error('ERRO', describeError(e));
  process.exitCode = 1;
});

/**
 * Records a weigh-in (weight history).
 *   npm run weight -- "<pet name>" 4,3                          # now (exact)
 *   npm run weight -- "<pet name>" 4,3 --date 2026-11-20        # that day (stored at 12:00, precision 'day')
 *   npm run weight -- "<pet name>" 4,3 --date 2026-11-20T08:30  # exact time (São Paulo)
 * (--data still works.) Idempotent: the same weight at the same minute twice does not duplicate.
 * Key: ['peso', petId, minuteKey(timestamp), kg] (same as apps/tutor).
 */
import { createReference } from '@medplum/core';
import type { Observation } from '@medplum/fhirtypes';
import { parseArgs } from 'node:util';
import { admin, describeError, owner } from './client.ts';
import { LOINC, SYS } from './config.ts';
import { OFFSET, minuteKey, nowTimestamp, toTimestamp } from './dates.ts';
import { findPet, myGuardianship } from './owner-pets.ts';
import { parseDate, parseNumber, recordKey, weightObservation } from './spreadsheet.ts';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { date: { type: 'string' }, data: { type: 'string' } } });
/** First part of the stored record key, shared with apps/tutor: data, do not translate. */
const KEY_PREFIX = 'peso';

/**
 * No value → now (exact). YYYY-MM-DD or DD/MM/YYYY → that day (noon, precision 'day'). YYYY-MM-DDTHH:mm → exact.
 * Returns what to store (a day, which weightObservation turns into noon + precision, or an exact timestamp)
 * and the resulting timestamp (for the key).
 */
function parseWhen(raw: string | undefined): { stored: string; timestamp: string } {
  if (!raw) {
    const now = nowTimestamp();
    return { stored: now, timestamp: now };
  }
  const exact = raw.trim().match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})$/);
  if (exact) {
    const [, day, hh, mm] = exact;
    if (+hh > 23 || +mm > 59) throw new Error('Hora inválida (use AAAA-MM-DDTHH:mm)');
    const timestamp = `${day}T${hh}:${mm}:00${OFFSET}`;
    return { stored: timestamp, timestamp };
  }
  const day = parseDate(raw);
  if (!day || day === 'invalid' || day.length !== 10) throw new Error('Data inválida (use AAAA-MM-DD, DD/MM/AAAA ou AAAA-MM-DDTHH:mm)');
  return { stored: day, timestamp: toTimestamp(day).value };
}

async function main(): Promise<void> {
  const [name, value] = positionals;
  if (!name || !value) throw new Error('Uso: npm run weight -- "<nome do pet>" <kg> [--date AAAA-MM-DD | AAAA-MM-DDTHH:mm]');
  const kg = parseNumber(value);
  if (typeof kg !== 'number') throw new Error('Peso inválido (use kg, ex.: 4,3)');
  const when = parseWhen(values.date ?? values.data);

  const { projectId } = await admin();
  const o = await owner(projectId);
  const pet = await findPet(o, name);
  const guardianship = await myGuardianship(o, pet);
  const key = recordKey([KEY_PREFIX, pet.id as string, minuteKey(when.timestamp), String(kg)]);
  const obs = await o.createResourceIfNoneExist<Observation>(
    weightObservation(createReference(pet), createReference(guardianship), kg, when.stored, 'cli', [{ system: SYS.record, value: key }]),
    `identifier=${SYS.record}|${key}`
  );
  const total = await o.searchResources('Observation', { subject: `Patient/${pet.id}`, code: `${LOINC}|29463-7`, _count: '1000' }, { cache: 'no-cache' } as never);
  console.log(`ok: pesagem registrada (Observation/${obs.id}). Pesagens deste pet: ${total.length}.`);
}

main().catch((e) => {
  console.error('ERRO', describeError(e));
  process.exitCode = 1;
});

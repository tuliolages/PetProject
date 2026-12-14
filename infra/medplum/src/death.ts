/**
 * Records (or undoes) a pet's death. Dry-run by default; --apply writes. Idempotent.
 *   npm run death -- "<pet name>" --date 2026-12-12                      # dry-run
 *   npm run death -- "<pet name>" --date 2026-12-12 --note "..." --apply # writes
 *   npm run death -- "<pet name>" --undo --apply                         # reverses (no hard delete)
 *
 * Model (FHIR R4):
 * - Date: Patient.deceasedDateTime (full timestamp + date-precision extension, see dates.ts).
 * - Optional description: Observation LOINC 69453-9 "Cause of death", valueString, effective = death date,
 *   one per pet (key ['obito', petId]). Undo = status entered-in-error.
 * Logs show only IDs and actions, never the description.
 */
import { createReference } from '@medplum/core';
import type { Observation, Patient } from '@medplum/fhirtypes';
import { parseArgs } from 'node:util';
import { admin, describeError, owner } from './client.ts';
import { LOINC, SYS } from './config.ts';
import { stamp } from './dates.ts';
import { findPet, myGuardianship } from './owner-pets.ts';
import { ownerMeta, parseDate, recordKey } from './spreadsheet.ts';

/** First part of the stored record key: data, do not translate. */
const KEY_PREFIX = 'obito';
export const CAUSE_OF_DEATH = { system: LOINC, code: '69453-9', display: 'Cause of death' };

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { date: { type: 'string' }, note: { type: 'string' }, undo: { type: 'boolean' }, apply: { type: 'boolean' } },
});

/** True when the pet is recorded as deceased (dateTime or boolean). Mirrors apps/tutor isDeceased. */
export const isDeceased = (p: Patient): boolean => Boolean(p.deceasedDateTime) || p.deceasedBoolean === true;

async function main(): Promise<void> {
  const [name] = positionals;
  if (!name || (!values.undo && !values.date)) {
    throw new Error('Uso: npm run death -- "<nome do pet>" --date AAAA-MM-DD [--note "..."] [--apply] | --undo [--apply]');
  }
  const apply = Boolean(values.apply);
  const mode = apply ? 'APLICANDO' : 'DRY-RUN (use --apply para gravar)';
  console.log(mode);

  const { projectId } = await admin();
  const o = await owner(projectId);
  const pet = await findPet(o, name);
  const key = recordKey([KEY_PREFIX, pet.id as string]);
  const existing = await o.searchOne('Observation', { identifier: `${SYS.record}|${key}` }, { cache: 'no-cache' } as never);

  if (values.undo) {
    const { deceasedDateTime: _d, _deceasedDateTime: _p, deceasedBoolean: _b, ...rest } = pet as Patient & { _deceasedDateTime?: unknown };
    console.log(`Patient/${pet.id}: ${isDeceased(pet) ? 'remover data de óbito' : 'sem óbito registrado'}`);
    const obsActive = existing && existing.status !== 'entered-in-error';
    console.log(`descrição: ${obsActive ? `Observation/${existing.id} → entered-in-error` : 'nenhuma ativa'}`);
    if (!apply) return;
    if (isDeceased(pet)) await o.updateResource<Patient>(rest as Patient);
    if (obsActive) await o.updateResource<Observation>({ ...existing, status: 'entered-in-error' });
    console.log('ok');
    return;
  }

  const day = parseDate(values.date);
  if (!day || day === 'invalid') throw new Error('Data inválida (use AAAA-MM-DD ou DD/MM/AAAA)');
  const when = stamp('deceasedDateTime', day) as Pick<Patient, 'deceasedDateTime'>;
  const date = when.deceasedDateTime as string;

  const patientAction = pet.deceasedDateTime === date ? 'já registrado' : pet.deceasedDateTime ? 'ALTERAR data existente' : 'registrar data';
  console.log(`Patient/${pet.id}: ${patientAction}`);

  const note = values.note?.trim();
  let obsAction = 'sem descrição';
  if (note) {
    if (!existing) obsAction = 'criar descrição';
    else if (existing.valueString === note && existing.status === 'final' && existing.effectiveDateTime === date) obsAction = `Observation/${existing.id} já atualizada`;
    else obsAction = `Observation/${existing.id} → atualizar descrição`;
  }
  console.log(`descrição: ${obsAction}`);
  if (!apply) return;

  if (patientAction !== 'já registrado') {
    const { deceasedBoolean: _b, ...rest } = pet;
    await o.updateResource<Patient>({ ...rest, ...when });
  }
  if (note) {
    const guardianship = await myGuardianship(o, pet);
    const obs: Observation = {
      resourceType: 'Observation',
      meta: ownerMeta('cli'),
      identifier: [{ system: SYS.record, value: key }],
      status: 'final',
      code: { coding: [CAUSE_OF_DEATH], text: 'Óbito: descrição' },
      subject: createReference(pet),
      ...stamp('effectiveDateTime', day),
      valueString: note,
      performer: [createReference(guardianship)],
    };
    if (!existing) await o.createResource(obs);
    else if (!obsAction.endsWith('já atualizada')) await o.updateResource<Observation>({ ...obs, id: existing.id, meta: existing.meta });
  }
  console.log('ok');
}

main().catch((e) => {
  console.error('ERRO', describeError(e));
  process.exitCode = 1;
});

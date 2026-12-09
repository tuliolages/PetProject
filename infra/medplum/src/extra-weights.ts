/**
 * One-off script: imports the "extra" weights from the untitled columns after "Peso em kg".
 * DRY-RUN by default. Writes with --apply (or --aplicar).
 *
 *   npm run extra-weights -- path/sheet.csv [--apply]
 *
 * The spreadsheet does not store weigh-in dates. The owner said the columns are chronological
 * (main → extras, most recent on the right). Dates are approximate and 2 days apart: the most
 * recent gets the date the main weight was imported, and the main weight moves back.
 * Assumes the spreadsheet was already imported (npm run import).
 *
 * Idempotent: if the pet already has its extras, nothing changes. Output: lines, IDs and counts only.
 */
import { createReference } from '@medplum/core';
import type { Observation } from '@medplum/fhirtypes';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import Papa from 'papaparse';
import { admin, describeError, owner } from './client.ts';
import { SYS } from './config.ts';
import { myGuardianship } from './owner-pets.ts';
import { stamp, todaySaoPaulo } from './dates.ts';
import { mapColumns, mapRow, parseNumber, recordKey, weightObservation } from './spreadsheet.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { apply: { type: 'boolean', default: false }, aplicar: { type: 'boolean', default: false } },
});
const apply = values.apply || values.aplicar;

const NOTE = 'Data aproximada: a planilha não guarda a data da pesagem; a ordem das pesagens foi informada pelo tutor.';
const INTERVAL_DAYS = 2;
/** Prefix of the stored record key: data, do not translate. */
const KEY_PREFIX = 'planilha-peso-avulso';
const daysBefore = (date: string, days: number): string => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
};

async function main(): Promise<void> {
  const file = positionals[0];
  if (!file) throw new Error('Informe o arquivo CSV.');
  const csv = Papa.parse<Record<string, string>>(readFileSync(file, 'utf8'), { header: true, skipEmptyLines: 'greedy' });
  const fields = csv.meta.fields ?? [];
  const map = mapColumns(fields);
  const weightColumn = map.columns.weight;
  if (!weightColumn) throw new Error('Coluna de peso não encontrada.');
  // Columns after the weight column with an empty title (the parser renames duplicates to "_1", "_2"...).
  const extraColumns = fields.slice(fields.indexOf(weightColumn) + 1).filter((c) => c.trim() === '' || /^_\d+$/.test(c));
  const today = todaySaoPaulo();

  console.log(`${apply ? 'GRAVANDO' : 'PRÉVIA (dry-run, nada será gravado)'}: ${extraColumns.length} coluna(s) de pesos avulsos`);
  const { m, projectId } = await admin();
  const o = await owner(projectId);
  let changed = 0;

  for (const [i, row] of csv.data.entries()) {
    const kgs = extraColumns.map((c) => parseNumber(row[c])).filter((v): v is number => typeof v === 'number');
    if (!kgs.length) continue;
    const line = i + 2;
    const x = mapRow(row, line, map, { species: 'gato', today });
    if ('error' in x) { console.log(`  linha ${line}: IGNORADA`); continue; }
    const pet = await m.searchOne('Patient', { identifier: `${SYS.petKey}|${x.key}` });
    if (!pet) { console.log(`  linha ${line}: pet não importado ainda; rode npm run import antes`); continue; }

    const mainKey = x.clinical({ reference: 'Patient/x' }, { reference: 'RelatedPerson/x' })
      .find((c) => c.resource.resourceType === 'Observation' && (c.resource as Observation).valueQuantity)?.key;
    const main = mainKey ? await o.searchOne('Observation', { identifier: `${SYS.importRow}|${mainKey}` }, { cache: 'no-cache' } as never) : undefined;
    if (!main?.effectiveDateTime) { console.log(`  linha ${line}: peso principal não encontrado; nada feito`); continue; }

    const keys = kgs.map((kg, n) => recordKey([KEY_PREFIX, x.key, String(n), String(kg)]));
    const already = await o.searchResources('Observation', { identifier: keys.map((k) => `${SYS.record}|${k}`).join(',') }, { cache: 'no-cache' } as never);
    if (already.length === kgs.length) { console.log(`  linha ${line}: já registrado (Patient/${pet.id})`); continue; }

    // Most recent = current date of the main weight (the import date); earlier ones move back 2 days each.
    const base = main.effectiveDateTime.slice(0, 10);
    const dates = kgs.map((_, n) => daysBefore(base, INTERVAL_DAYS * (kgs.length - 1 - n)));
    const mainDate = daysBefore(base, INTERVAL_DAYS * kgs.length);
    console.log(`  linha ${line}: Patient/${pet.id}: peso principal recua para ${mainDate}; ${kgs.length} pesagem(ns) avulsa(s) em ${dates.join(', ')}`);
    if (!apply) continue;

    await o.updateResource<Observation>({ ...main, ...stamp('effectiveDateTime', mainDate), note: [{ text: NOTE }] });
    const guardianship = await myGuardianship(o, pet);
    for (const [n, kg] of kgs.entries()) {
      await o.createResourceIfNoneExist<Observation>(
        weightObservation(createReference(pet), createReference(guardianship), kg, dates[n], 'spreadsheet-import', [{ system: SYS.record, value: keys[n] }], NOTE),
        `identifier=${SYS.record}|${keys[n]}`
      );
    }
    changed++;
  }
  console.log(apply ? `ok: ${changed} pet(s) atualizado(s).` : 'Nada foi gravado. Para gravar, rode de novo com --apply.');
}

main().catch((e) => {
  console.error('ERRO', describeError(e));
  process.exitCode = 1;
});

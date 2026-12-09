/**
 * Migrates stored dates to the timestamp convention (see dates.ts). DRY-RUN by default; writes with --apply.
 *
 *   npm run migrate-timestamps              # preview: counts and ids only
 *   npm run migrate-timestamps -- --apply   # write
 *
 * Converts date-only/partial values (length ≤ 10) of:
 *   Immunization.occurrenceDateTime, MedicationStatement.effectiveDateTime / dateAsserted,
 *   Observation.effectiveDateTime
 * into `YYYY-MM-DDT12:00:00-03:00` + a date-precision extension (4 → year, 7 → month, 10 → day).
 * Nothing else changes (status, tags, values, identifiers stay as they are).
 *
 * Writes as the OWNER account, so the owner-reported write constraints of the access policies still apply.
 * Idempotent: values that are already timestamps are skipped. Reversible: Medplum keeps every previous
 * version in the resource history (`_history`).
 */
import type { MedplumClient } from '@medplum/core';
import type { Resource } from '@medplum/fhirtypes';
import { parseArgs } from 'node:util';
import { admin, describeError, owner } from './client.ts';
import { stamp } from './dates.ts';

const { values } = parseArgs({ options: { apply: { type: 'boolean', default: false }, aplicar: { type: 'boolean', default: false } } });
const apply = values.apply || values.aplicar;

const TARGETS: { type: 'Immunization' | 'MedicationStatement' | 'Observation'; fields: string[] }[] = [
  { type: 'Immunization', fields: ['occurrenceDateTime'] },
  { type: 'MedicationStatement', fields: ['effectiveDateTime', 'dateAsserted'] },
  { type: 'Observation', fields: ['effectiveDateTime'] },
];

const isPartial = (v: unknown): v is string => typeof v === 'string' && v.length <= 10;

async function migrateType(o: MedplumClient, type: (typeof TARGETS)[number]['type'], fields: string[]): Promise<{ total: number; changed: number }> {
  const resources = (await o.searchResources(type, { _count: '1000' }, { cache: 'no-cache' } as never)) as Resource[];
  let changed = 0;
  for (const r of resources) {
    const rec = r as unknown as Record<string, unknown>;
    const partial = fields.filter((f) => isPartial(rec[f]));
    if (!partial.length) continue;
    changed++;
    console.log(`  ${type}/${r.id}: ${partial.join(', ')}`);
    if (!apply) continue;
    const updated = { ...rec };
    for (const f of partial) Object.assign(updated, stamp(f, rec[f] as string));
    await o.updateResource(updated as unknown as Resource);
  }
  return { total: resources.length, changed };
}

async function main(): Promise<void> {
  console.log(apply ? 'GRAVANDO' : 'PRÉVIA (dry-run, nada será gravado)');
  const { projectId } = await admin();
  const o = await owner(projectId);
  const summary: string[] = [];
  for (const { type, fields } of TARGETS) {
    const { total, changed } = await migrateType(o, type, fields);
    summary.push(`${type}: ${changed} de ${total} ${apply ? 'convertido(s)' : 'a converter'}`);
  }
  console.log(summary.join('\n'));
  if (!apply) console.log('Nada foi gravado. Para gravar, rode de novo com --apply.');
}

main().catch((e) => {
  console.error('ERRO', describeError(e));
  process.exitCode = 1;
});

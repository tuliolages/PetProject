/**
 * Moves the vaccine "next dose" from the provisional extension (SYS.nextDoseDue on Immunization) to a FHIR
 * ImmunizationRecommendation. DRY-RUN by default; writes with --apply.
 *
 *   npm run migrate-next-dose              # preview: counts and ids only
 *   npm run migrate-next-dose -- --apply   # write
 *
 * For each Immunization carrying the extension:
 *   1. creates (if none exists) one ImmunizationRecommendation identified by recordKey(['proxima-dose', <immunizationId>]),
 *      with the same tags as the Immunization, the vaccine code, forecastStatus "due", and dateCriterion
 *      LOINC 30980-7 (Date vaccine due) = the extension's timestamp (+ date-precision extension, if any);
 *   2. then removes the extension from the Immunization.
 * MedicationStatement (parasite control) keeps the extension and is not touched.
 *
 * Writes as the OWNER account, so the owner-reported write constraints still apply. Idempotent: step 1 is
 * create-if-none-exist and Immunizations without the extension are skipped. Reversible: Medplum keeps every
 * previous version in the resource history (`_history`); the recommendations can be marked entered-in-error.
 */
import type { MedplumClient } from '@medplum/core';
import type { Extension, Immunization, ImmunizationRecommendation } from '@medplum/fhirtypes';
import { parseArgs } from 'node:util';
import { admin, describeError, owner } from './client.ts';
import { LOINC, SYS } from './config.ts';
import { nowTimestamp } from './dates.ts';
import { recordKey } from './spreadsheet.ts';

const RECOMMENDATION_STATUS = 'http://terminology.hl7.org/CodeSystem/immunization-recommendation-status';
const DATE_VACCINE_DUE = { system: LOINC, code: '30980-7', display: 'Date vaccine due' };

export const nextDoseKey = (immunizationId: string): string => recordKey(['proxima-dose', immunizationId]);

type DueExtension = Extension & { _valueDateTime?: { extension?: Extension[] } };

/** Builds the recommendation for an Immunization's next dose. Exported for the tests. */
export function recommendationFor(imm: Immunization, due: DueExtension, now = nowTimestamp()): ImmunizationRecommendation {
  const precision = due._valueDateTime?.extension?.filter((e) => e.url === SYS.datePrecision);
  return {
    resourceType: 'ImmunizationRecommendation',
    meta: { tag: imm.meta?.tag?.filter((t) => t.system === SYS.source || t.system === SYS.channel) },
    identifier: [{ system: SYS.record, value: nextDoseKey(imm.id as string) }],
    patient: imm.patient,
    date: now,
    recommendation: [
      {
        vaccineCode: imm.vaccineCode ? [imm.vaccineCode] : undefined,
        forecastStatus: { coding: [{ system: RECOMMENDATION_STATUS, code: 'due' }] },
        dateCriterion: [
          {
            code: { coding: [DATE_VACCINE_DUE] },
            value: due.valueDateTime as string,
            ...(precision?.length ? { _value: { extension: precision } } : {}),
          },
        ],
        supportingImmunization: [{ reference: `Immunization/${imm.id}` }],
      },
    ],
  } as ImmunizationRecommendation;
}

async function migrate(o: MedplumClient, apply: boolean): Promise<{ total: number; pending: number; created: number }> {
  const all = await o.searchResources('Immunization', { _count: '1000' }, { cache: 'no-cache' } as never);
  let pending = 0;
  let created = 0;
  for (const imm of all) {
    const due = imm.extension?.find((e) => e.url === SYS.nextDoseDue) as DueExtension | undefined;
    if (!due) continue;
    pending++;
    if (!due.valueDateTime) {
      console.log(`  Immunization/${imm.id}: extensão sem data, pulando`);
      continue;
    }
    if (!apply) {
      console.log(`  Immunization/${imm.id}`);
      continue;
    }
    const key = nextDoseKey(imm.id as string);
    const before = await o.searchOne('ImmunizationRecommendation', { identifier: `${SYS.record}|${key}` }, { cache: 'no-cache' } as never);
    const ir = before ?? (await o.createResourceIfNoneExist(recommendationFor(imm, due), `identifier=${SYS.record}|${key}`));
    if (!before) created++;
    const rest = imm.extension?.filter((e) => e.url !== SYS.nextDoseDue) ?? [];
    await o.updateResource<Immunization>({ ...imm, extension: rest.length ? rest : undefined });
    console.log(`  Immunization/${imm.id} → ImmunizationRecommendation/${ir.id}`);
  }
  return { total: all.length, pending, created };
}

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { apply: { type: 'boolean', default: false }, aplicar: { type: 'boolean', default: false } } });
  const apply = values.apply || values.aplicar;
  console.log(apply ? 'GRAVANDO' : 'PRÉVIA (dry-run, nada será gravado)');
  const { projectId } = await admin();
  const o = await owner(projectId);
  const { total, pending, created } = await migrate(o, apply);
  console.log(`Immunization: ${pending} de ${total} com próxima dose na extensão ${apply ? 'migrada(s)' : 'a migrar'}`);
  if (apply) console.log(`ImmunizationRecommendation: ${created} criada(s) (as demais já existiam)`);
  else console.log('Nada foi gravado. Para gravar, rode de novo com --apply.');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error('ERRO', describeError(e));
    process.exitCode = 1;
  });
}

/**
 * Imports the owner's spreadsheet (CSV). DRY-RUN by default: shows what would be created and writes nothing.
 *
 *   npm run import -- path/sheet.csv               # preview (dry-run)
 *   npm run import -- path/sheet.csv --details     # + full preview in .local/importacao-previa.json
 *   npm run import -- path/sheet.csv --apply       # write
 *   options: --species gato|cao (default: gato). Portuguese flags (--aplicar, --detalhes, --especie) still work.
 *
 * Idempotent: re-importing the same file never duplicates records (identifiers derived from content)
 * and never overwrites edits. Output shows only line numbers, IDs and counts.
 */
import { createReference, getReferenceString, type MedplumClient } from '@medplum/core';
import type { Bundle, Provenance, Reference, Resource } from '@medplum/fhirtypes';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import Papa from 'papaparse';
import { admin, describeError, owner, saveState } from './client.ts';
import { SPECIES } from './catalog.ts';
import { LOCAL_DIR, SYS } from './config.ts';
import { todaySaoPaulo } from './dates.ts';
import { ensureOwner, ensurePet } from './pets.ts';
import { mapColumns, mapRow, type MappedRow } from './spreadsheet.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    apply: { type: 'boolean', default: false },
    aplicar: { type: 'boolean', default: false },
    details: { type: 'boolean', default: false },
    detalhes: { type: 'boolean', default: false },
    species: { type: 'string' },
    especie: { type: 'string' },
  },
});
const apply = values.apply || values.aplicar;
const details = values.details || values.detalhes;
const species = values.species ?? values.especie ?? 'gato';

async function existingKeys(m: MedplumClient, records: { resource: Resource; key: string }[]): Promise<Set<string>> {
  const byType = new Map<string, string[]>();
  for (const r of records) byType.set(r.resource.resourceType, [...(byType.get(r.resource.resourceType) ?? []), r.key]);
  const found = new Set<string>();
  for (const [type, keys] of byType) {
    const res = await m.searchResources(type as 'Observation', { identifier: keys.map((k) => `${SYS.importRow}|${k}`).join(','), _count: '1000' });
    for (const r of res) for (const id of r.identifier ?? []) if (id.system === SYS.importRow && id.value) found.add(id.value);
  }
  return found;
}

async function main(): Promise<void> {
  const file = positionals[0];
  if (!file) throw new Error('Informe o arquivo CSV. Ex.: npm run import -- ~/Downloads/pets.csv');
  if (!(species in SPECIES)) throw new Error(`--species deve ser: ${Object.keys(SPECIES).join(', ')}`);
  const content = readFileSync(file, 'utf8');
  const fileHash = createHash('sha256').update(content).digest('hex');
  const csv = Papa.parse<Record<string, string>>(content, { header: true, skipEmptyLines: 'greedy' });
  const map = mapColumns(csv.meta.fields ?? []);
  const today = todaySaoPaulo();

  console.log(`${apply ? 'IMPORTAÇÃO' : 'PRÉVIA (dry-run, nada será gravado)'}: ${csv.data.length} linha(s), espécie padrão: ${species}`);
  console.log(`colunas reconhecidas: ${Object.keys(map.columns).length}${map.ignored.length ? ` | ignoradas: ${map.ignored.map((c) => `"${c}"`).join(', ')}` : ''}`);
  if (csv.errors.length) console.log(`avisos do leitor de CSV: ${csv.errors.length} (linhas ${[...new Set(csv.errors.map((e) => (e.row ?? 0) + 2))].join(', ')})`);

  const mapped = csv.data.map((row, i) => mapRow(row, i + 2, map, { species: species as 'gato', today }));
  const valid = mapped.filter((x): x is MappedRow => !('error' in x));
  for (const x of mapped) if ('error' in x) console.log(`  linha ${x.line}: IGNORADA (${x.error})`);

  const { m, projectId } = await admin();
  const state = await ensureOwner(m);

  if (details) {
    const preview = valid.map((x) => ({ line: x.line, pet: x.pet, records: x.clinical({ reference: 'Patient/<pet>' }, { reference: 'RelatedPerson/<tutela>' }).map((c) => c.resource), warnings: x.warnings }));
    writeFileSync(new URL('importacao-previa.json', LOCAL_DIR), JSON.stringify(preview, null, 2), { mode: 0o600 });
    console.log('prévia completa: infra/medplum/.local/importacao-previa.json');
  }

  if (!apply) {
    for (const x of valid) {
      const pet = await m.searchOne('Patient', { identifier: `${SYS.petKey}|${x.key}` });
      const records = x.clinical({ reference: 'Patient/x' }, { reference: 'RelatedPerson/x' });
      const existing = pet ? await existingKeys(m, records) : new Set<string>();
      const fresh = records.filter((r) => !existing.has(r.key));
      const types = Object.entries(fresh.reduce<Record<string, number>>((acc, r) => ({ ...acc, [r.resource.resourceType]: (acc[r.resource.resourceType] ?? 0) + 1 }), {}))
        .map(([t, n]) => `${n} ${t}`).join(', ');
      console.log(`  linha ${x.line}: pet ${pet ? `existente (${pet.id})` : 'NOVO'}; registros novos: ${fresh.length}${types ? ` (${types})` : ''}; já existentes: ${records.length - fresh.length}`);
      for (const w of x.warnings) console.log(`      aviso: ${w}`);
    }
    console.log('\nNada foi gravado. Para gravar, rode de novo com --apply.');
    return;
  }

  // 1) admin (Bot role): pets + guardianship links + access (ADR 0003)
  const pets: { x: MappedRow; pet: Reference; guardianship: Reference; created: boolean; id: string }[] = [];
  for (const x of valid) {
    const e = await ensurePet(m, projectId, state, x.key, x.pet);
    pets.push({ x, pet: createReference(e.patient), guardianship: createReference(e.guardianship), created: e.created, id: e.patient.id as string });
  }
  saveState('tutor', state);

  // 2) the owner writes the clinical records (meta.author = owner); conditional create = idempotent
  const o = await owner(projectId);
  for (const p of pets) {
    const records = p.x.clinical(p.pet as Reference<never>, p.guardianship as Reference<never>);
    if (!records.length) {
      console.log(`  linha ${p.x.line}: pet ${p.created ? 'criado' : 'existente'} (${p.id}); sem registros clínicos`);
      continue;
    }
    const bundle: Bundle = {
      resourceType: 'Bundle',
      type: 'transaction',
      entry: records.map((r) => ({
        resource: r.resource,
        request: { method: 'POST', url: r.resource.resourceType, ifNoneExist: `identifier=${SYS.importRow}|${r.key}` },
      })),
    };
    const resp = await o.executeBatch(bundle);
    const created = (resp.entry ?? []).filter((e) => e.response?.status?.startsWith('201'));
    console.log(`  linha ${p.x.line}: pet ${p.created ? 'criado' : 'existente'} (${p.id}); registros criados: ${created.length}; já existentes: ${records.length - created.length}`);
    for (const w of p.x.warnings) console.log(`      aviso: ${w}`);

    // 3) import provenance
    if (created.length) {
      await m.createResource<Provenance>({
        resourceType: 'Provenance',
        target: created.map((e) => ({ reference: (e.response?.location ?? '').split('/_history')[0] })),
        recorded: new Date().toISOString(),
        activity: { text: 'Importação de planilha do tutor' },
        agent: [{ who: p.guardianship as Reference<never>, type: { text: 'Informante (tutor)' } }],
        entity: [{ role: 'source', what: { identifier: { system: 'urn:ietf:rfc:3174', value: fileHash }, display: 'Planilha CSV (hash SHA-256)' } }],
      });
    }
  }
  console.log(`\nok. Tutor: ${getReferenceString({ resourceType: 'Person', id: state.personId })}. Gere o resumo com: npm run summary`);
}

main().catch((e) => {
  console.error('ERRO', describeError(e));
  process.exitCode = 1;
});

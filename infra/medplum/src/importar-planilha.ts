/**
 * Importa a planilha do tutor (CSV). Por padrão é DRY-RUN: mostra o que seria criado e não grava nada.
 *
 *   npm run importar -- caminho/planilha.csv               # prévia (dry-run)
 *   npm run importar -- caminho/planilha.csv --detalhes    # + prévia completa em .local/importacao-previa.json
 *   npm run importar -- caminho/planilha.csv --aplicar     # grava
 *   opções: --especie gato|cao (padrão: gato)
 *
 * Idempotente: reimportar o mesmo arquivo não duplica registros (identificadores derivados do conteúdo)
 * e não sobrescreve o que já foi editado. A saída mostra só números de linha, IDs e contagens.
 */
import { createReference, getReferenceString, type MedplumClient } from '@medplum/core';
import type { Bundle, Provenance, Reference, Resource } from '@medplum/fhirtypes';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import Papa from 'papaparse';
import { admin, descreverErro, salvarEstado, tutor } from './cliente.ts';
import { ESPECIES } from './catalogo.ts';
import { LOCAL_DIR, SYS } from './config.ts';
import { garantirPet, garantirTutor } from './pets.ts';
import { mapearColunas, mapearLinha, type LinhaMapeada } from './planilha.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    aplicar: { type: 'boolean', default: false },
    detalhes: { type: 'boolean', default: false },
    especie: { type: 'string', default: 'gato' },
  },
});

async function existentes(m: MedplumClient, recursos: { recurso: Resource; chave: string }[]): Promise<Set<string>> {
  const porTipo = new Map<string, string[]>();
  for (const r of recursos) porTipo.set(r.recurso.resourceType, [...(porTipo.get(r.recurso.resourceType) ?? []), r.chave]);
  const achados = new Set<string>();
  for (const [tipo, chaves] of porTipo) {
    const res = await m.searchResources(tipo as 'Observation', { identifier: chaves.map((c) => `${SYS.importacao}|${c}`).join(','), _count: '1000' });
    for (const r of res) for (const id of r.identifier ?? []) if (id.system === SYS.importacao && id.value) achados.add(id.value);
  }
  return achados;
}

async function main(): Promise<void> {
  const arquivo = positionals[0];
  if (!arquivo) throw new Error('Informe o arquivo CSV. Ex.: npm run importar -- ~/Downloads/pets.csv');
  if (!(values.especie! in ESPECIES)) throw new Error(`--especie deve ser: ${Object.keys(ESPECIES).join(', ')}`);
  const conteudo = readFileSync(arquivo, 'utf8');
  const hashArquivo = createHash('sha256').update(conteudo).digest('hex');
  const csv = Papa.parse<Record<string, string>>(conteudo, { header: true, skipEmptyLines: 'greedy' });
  const map = mapearColunas(csv.meta.fields ?? []);
  const hoje = new Date().toISOString().slice(0, 10);

  console.log(`${values.aplicar ? 'IMPORTAÇÃO' : 'PRÉVIA (dry-run, nada será gravado)'}: ${csv.data.length} linha(s), espécie padrão: ${values.especie}`);
  console.log(`colunas reconhecidas: ${Object.keys(map.colunas).length}${map.ignoradas.length ? ` | ignoradas: ${map.ignoradas.map((c) => `"${c}"`).join(', ')}` : ''}`);
  if (csv.errors.length) console.log(`avisos do leitor de CSV: ${csv.errors.length} (linhas ${[...new Set(csv.errors.map((e) => (e.row ?? 0) + 2))].join(', ')})`);

  const mapeadas = csv.data.map((l, i) => mapearLinha(l, i + 2, map, { especie: values.especie as 'gato', hoje }));
  const validas = mapeadas.filter((x): x is LinhaMapeada => !('erro' in x));
  for (const x of mapeadas) if ('erro' in x) console.log(`  linha ${x.linha}: IGNORADA (${x.erro})`);

  const { m, projectId } = await admin();
  const estado = await garantirTutor(m);

  if (values.detalhes) {
    const previa = validas.map((x) => ({ linha: x.linha, pet: x.pet, registros: x.clinicos({ reference: 'Patient/<pet>' }, { reference: 'RelatedPerson/<tutela>' }).map((c) => c.recurso), avisos: x.avisos }));
    writeFileSync(new URL('importacao-previa.json', LOCAL_DIR), JSON.stringify(previa, null, 2), { mode: 0o600 });
    console.log('prévia completa: infra/medplum/.local/importacao-previa.json');
  }

  if (!values.aplicar) {
    for (const x of validas) {
      const pet = await m.searchOne('Patient', { identifier: `${SYS.petKey}|${x.chave}` });
      const regs = x.clinicos({ reference: 'Patient/x' }, { reference: 'RelatedPerson/x' });
      const ja = pet ? await existentes(m, regs) : new Set<string>();
      const novos = regs.filter((r) => !ja.has(r.chave));
      const tipos = Object.entries(novos.reduce<Record<string, number>>((a, r) => ({ ...a, [r.recurso.resourceType]: (a[r.recurso.resourceType] ?? 0) + 1 }), {}))
        .map(([t, n]) => `${n} ${t}`).join(', ');
      console.log(`  linha ${x.linha}: pet ${pet ? `existente (${pet.id})` : 'NOVO'}; registros novos: ${novos.length}${tipos ? ` (${tipos})` : ''}; já existentes: ${regs.length - novos.length}`);
      for (const a of x.avisos) console.log(`      aviso: ${a}`);
    }
    console.log('\nNada foi gravado. Para gravar, rode de novo com --aplicar.');
    return;
  }

  // 1) admin (papel do Bot): pets + vínculos de tutela + acesso (ADR 0003)
  const pets: { x: LinhaMapeada; pet: Reference; tutela: Reference; novo: boolean; id: string }[] = [];
  for (const x of validas) {
    const g = await garantirPet(m, projectId, estado, x.chave, x.pet);
    pets.push({ x, pet: createReference(g.patient), tutela: createReference(g.tutela), novo: g.novo, id: g.patient.id as string });
  }
  salvarEstado('tutor', estado);

  // 2) tutor grava os registros clínicos (meta.author = tutor), criação condicional = idempotente
  const t = await tutor(projectId);
  for (const p of pets) {
    const regs = p.x.clinicos(p.pet as Reference<never>, p.tutela as Reference<never>);
    if (!regs.length) {
      console.log(`  linha ${p.x.linha}: pet ${p.novo ? 'criado' : 'existente'} (${p.id}); sem registros clínicos`);
      continue;
    }
    const bundle: Bundle = {
      resourceType: 'Bundle',
      type: 'transaction',
      entry: regs.map((r) => ({
        resource: r.recurso,
        request: { method: 'POST', url: r.recurso.resourceType, ifNoneExist: `identifier=${SYS.importacao}|${r.chave}` },
      })),
    };
    const resp = await t.executeBatch(bundle);
    const criados = (resp.entry ?? []).filter((e) => e.response?.status?.startsWith('201'));
    console.log(`  linha ${p.x.linha}: pet ${p.novo ? 'criado' : 'existente'} (${p.id}); registros criados: ${criados.length}; já existentes: ${regs.length - criados.length}`);
    for (const a of p.x.avisos) console.log(`      aviso: ${a}`);

    // 3) proveniência da importação
    if (criados.length) {
      await m.createResource<Provenance>({
        resourceType: 'Provenance',
        target: criados.map((e) => ({ reference: (e.response?.location ?? '').split('/_history')[0] })),
        recorded: new Date().toISOString(),
        activity: { text: 'Importação de planilha do tutor' },
        agent: [{ who: p.tutela as Reference<never>, type: { text: 'Informante (tutor)' } }],
        entity: [{ role: 'source', what: { identifier: { system: 'urn:ietf:rfc:3174', value: hashArquivo }, display: 'Planilha CSV (hash SHA-256)' } }],
      });
    }
  }
  console.log(`\nok. Tutor: ${getReferenceString({ resourceType: 'Person', id: estado.personId })}. Gere o resumo com: npm run resumo`);
}

main().catch((e) => {
  console.error('ERRO', descreverErro(e));
  process.exitCode = 1;
});

/**
 * Script pontual: importa os pesos "avulsos" das colunas sem título depois de "Peso em kg".
 * Por padrão é DRY-RUN. Grava com --aplicar.
 *
 *   npm run pesos-avulsos -- caminho/planilha.csv [--aplicar]
 *
 * A planilha não guarda datas de pesagem. O tutor informou que as colunas estão em ordem
 * cronológica (principal → avulsos, mais recente à direita). As datas ficam aproximadas e
 * espaçadas em 2 dias: o mais recente fica na data em que o peso principal foi importado e
 * o peso principal recua. Pressupõe que a planilha já foi importada (npm run importar).
 *
 * Idempotente: se o pet já tem os avulsos registrados, nada muda. Saída só com linhas, IDs e contagens.
 */
import { createReference } from '@medplum/core';
import type { Observation } from '@medplum/fhirtypes';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import Papa from 'papaparse';
import { admin, descreverErro, tutor } from './cliente.ts';
import { SYS } from './config.ts';
import { chaveRegistro, lerNumero, mapearColunas, mapearLinha, observacaoPeso, type LinhaMapeada } from './planilha.ts';
import { minhaTutela } from './tutor-pets.ts';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { aplicar: { type: 'boolean', default: false } } });

const NOTA = 'Data aproximada: a planilha não guarda a data da pesagem; a ordem das pesagens foi informada pelo tutor.';
const INTERVALO_DIAS = 2;
const menosDias = (data: string, dias: number): string => {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - dias);
  return d.toISOString().slice(0, 10);
};

async function main(): Promise<void> {
  const arquivo = positionals[0];
  if (!arquivo) throw new Error('Informe o arquivo CSV.');
  const csv = Papa.parse<Record<string, string>>(readFileSync(arquivo, 'utf8'), { header: true, skipEmptyLines: 'greedy' });
  const campos = csv.meta.fields ?? [];
  const map = mapearColunas(campos);
  const colPeso = map.colunas.peso;
  if (!colPeso) throw new Error('Coluna de peso não encontrada.');
  // Colunas depois da de peso cujo título está vazio (o leitor renomeia duplicadas para "_1", "_2"...).
  const avulsas = campos.slice(campos.indexOf(colPeso) + 1).filter((c) => c.trim() === '' || /^_\d+$/.test(c));
  const hoje = new Date().toISOString().slice(0, 10);

  console.log(`${values.aplicar ? 'GRAVANDO' : 'PRÉVIA (dry-run, nada será gravado)'}: ${avulsas.length} coluna(s) de pesos avulsos`);
  const { m, projectId } = await admin();
  const t = await tutor(projectId);
  let mudancas = 0;

  for (const [i, valores] of csv.data.entries()) {
    const kgs = avulsas.map((c) => lerNumero(valores[c])).filter((v): v is number => typeof v === 'number');
    if (!kgs.length) continue;
    const linha = i + 2;
    const x = mapearLinha(valores, linha, map, { especie: 'gato', hoje });
    if ('erro' in x) { console.log(`  linha ${linha}: IGNORADA`); continue; }
    const pet = await m.searchOne('Patient', { identifier: `${SYS.petKey}|${(x as LinhaMapeada).chave}` });
    if (!pet) { console.log(`  linha ${linha}: pet não importado ainda; rode npm run importar antes`); continue; }

    const chavePrincipal = x.clinicos({ reference: 'Patient/x' }, { reference: 'RelatedPerson/x' })
      .find((c) => c.recurso.resourceType === 'Observation' && (c.recurso as Observation).valueQuantity)?.chave;
    const principal = chavePrincipal ? await t.searchOne('Observation', { identifier: `${SYS.importacao}|${chavePrincipal}` }, { cache: 'no-cache' } as never) : undefined;
    if (!principal?.effectiveDateTime) { console.log(`  linha ${linha}: peso principal não encontrado; nada feito`); continue; }

    const chaves = kgs.map((kg, n) => chaveRegistro(['planilha-peso-avulso', x.chave, String(n), String(kg)]));
    const ja = await t.searchResources('Observation', { identifier: chaves.map((c) => `${SYS.registro}|${c}`).join(',') }, { cache: 'no-cache' } as never);
    if (ja.length === kgs.length) { console.log(`  linha ${linha}: já registrado (Patient/${pet.id})`); continue; }

    // Mais recente = data atual do peso principal (a da importação); os anteriores recuam 2 dias cada.
    const base = principal.effectiveDateTime.slice(0, 10);
    const datas = kgs.map((_, n) => menosDias(base, INTERVALO_DIAS * (kgs.length - 1 - n)));
    const dataPrincipal = menosDias(base, INTERVALO_DIAS * kgs.length);
    console.log(`  linha ${linha}: Patient/${pet.id}: peso principal recua para ${dataPrincipal}; ${kgs.length} pesagem(ns) avulsa(s) em ${datas.join(', ')}`);
    if (!values.aplicar) continue;

    await t.updateResource<Observation>({ ...principal, effectiveDateTime: dataPrincipal, note: [{ text: NOTA }] });
    const tutela = await minhaTutela(t, pet);
    for (const [n, kg] of kgs.entries()) {
      await t.createResourceIfNoneExist<Observation>(
        observacaoPeso(createReference(pet), createReference(tutela), kg, datas[n], 'spreadsheet-import', [{ system: SYS.registro, value: chaves[n] }], NOTA),
        `identifier=${SYS.registro}|${chaves[n]}`
      );
    }
    mudancas++;
  }
  console.log(values.aplicar ? `ok: ${mudancas} pet(s) atualizado(s).` : 'Nada foi gravado. Para gravar, rode de novo com --aplicar.');
}

main().catch((e) => {
  console.error('ERRO', descreverErro(e));
  process.exitCode = 1;
});

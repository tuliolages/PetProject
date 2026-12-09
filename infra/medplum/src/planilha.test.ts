import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import Papa from 'papaparse';
import { lerData, lerNumero, lerResultado, qualificadorResultado, mapearColunas, mapearLinha, type LinhaMapeada } from './planilha.ts';

const ref = (r: string) => ({ reference: r });

function carregarFixture() {
  const csv = readFileSync(new URL('../../../fixtures/planilha-exemplo.csv', import.meta.url), 'utf8');
  const p = Papa.parse<Record<string, string>>(csv, { header: true, skipEmptyLines: true });
  const map = mapearColunas(p.meta.fields ?? []);
  return { linhas: p.data, map };
}

test('datas em formatos comuns', () => {
  assert.equal(lerData('2026-02-14'), '2026-02-14');
  assert.equal(lerData('14/02/2026'), '2026-02-14');
  assert.equal(lerData('14/02/26'), '2026-02-14');
  assert.equal(lerData('2021-07'), '2021-07');
  assert.equal(lerData('07/2021'), '2021-07');
  assert.equal(lerData(''), undefined);
  assert.equal(lerData('sim'), 'invalida');
  assert.equal(lerData('31/13/2026'), 'invalida');
});

test('datas no formato do Google Sheets em pt-BR', () => {
  assert.equal(lerData('out./2021'), '2021-10');
  assert.equal(lerData('Fev./2020'), '2020-02');
  assert.equal(lerData('5/mai./2019'), '2019-05-05');
  assert.equal(lerData('15/set./2022'), '2022-09-15');
  assert.equal(lerData('15 de setembro de 2022'), '2022-09-15');
  assert.equal(lerData('foo./2021'), 'invalida');
});

test('resultado com observação entre parênteses', () => {
  assert.equal(lerResultado('Positivo (traço leve)'), 'positivo');
  assert.equal(qualificadorResultado('Positivo (traço leve)'), 'traço leve');
  assert.equal(qualificadorResultado('Negativo'), undefined);
});

test('resultados booleanos e textuais', () => {
  assert.equal(lerResultado('TRUE'), 'positivo');
  assert.equal(lerResultado('FALSE'), 'negativo');
  assert.equal(lerResultado('Verdadeiro'), 'positivo');
  assert.equal(lerResultado('Negativo'), 'negativo');
  assert.equal(lerResultado(''), undefined);
  assert.equal(lerResultado('talvez'), 'invalido');
});

test('peso com vírgula', () => {
  assert.equal(lerNumero('4,2'), 4.2);
  assert.equal(lerNumero('5.1 kg'), 5.1);
  assert.equal(lerNumero('abc'), 'invalido');
});

test('todas as colunas da planilha são reconhecidas', () => {
  const { map } = carregarFixture();
  assert.deepEqual(map.ignoradas, []);
  assert.equal(Object.keys(map.colunas).length, 15);
});

test('fixture: pets e recursos clínicos esperados', () => {
  const { linhas, map } = carregarFixture();
  const r = linhas.map((l, i) => mapearLinha(l, i + 2, map, { especie: 'gato', hoje: '2026-12-09' })) as LinhaMapeada[];
  assert.ok(r.every((x) => !('erro' in x)));

  const [a, b, c] = r;
  assert.equal(a.pet.birthDate, '2019-03-10');
  assert.equal(a.pet.gender, 'male');
  const ra = a.clinicos(ref('Patient/a'), ref('RelatedPerson/ta'));
  // 3 vacinas + 2 antiparasitários + 2 testes + 1 peso
  assert.equal(ra.length, 8);
  assert.ok(ra.every((x) => x.recurso.meta?.tag?.some((t) => t.code === 'owner-reported')));
  assert.ok(ra.filter((x) => x.recurso.resourceType === 'Immunization').every((x) => (x.recurso as { primarySource?: boolean }).primarySource === false));

  assert.equal(b.pet.birthDate, '2021-07'); // data parcial
  assert.equal(b.clinicos(ref('Patient/b'), ref('RelatedPerson/tb')).length, 7); // sem vacina FeLV

  // sem nascimento: estimado pela idade (3 anos)
  assert.equal(c.pet.birthDate, '2023-12');
  assert.ok(c.avisos.some((x) => x.includes('estimado')));
  assert.equal(c.clinicos(ref('Patient/c'), ref('RelatedPerson/tc')).length, 3); // V4 + FeLV + peso
});

test('idempotência: mesma linha gera as mesmas chaves', () => {
  const { linhas, map } = carregarFixture();
  const k = () => (mapearLinha(linhas[0], 2, map, { especie: 'gato', hoje: '2026-12-09' }) as LinhaMapeada).clinicos(ref('Patient/a'), ref('RelatedPerson/t')).map((x) => x.chave);
  assert.deepEqual(k(), k());
  assert.equal(new Set(k()).size, k().length);
});

test('avisos não expõem valores das células', () => {
  const { map } = carregarFixture();
  const r = mapearLinha({ Nome: 'Pet X', Nascimento: 'segredo-123', FIV: 'talvez' }, 2, map, { especie: 'gato', hoje: '2026-12-09' }) as LinhaMapeada;
  assert.ok(r.avisos.length >= 2);
  assert.ok(r.avisos.every((x) => !x.includes('segredo') && !x.includes('talvez')));
});

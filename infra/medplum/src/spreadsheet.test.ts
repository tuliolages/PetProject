import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import Papa from 'papaparse';
import { mapColumns, mapRow, parseDate, parseNumber, parseResult, recordKey, resultQualifier, type MappedRow } from './spreadsheet.ts';

const ref = (r: string) => ({ reference: r });
const OPTS = { species: 'gato', today: '2026-12-09' } as const;

function loadFixture() {
  const csv = readFileSync(new URL('../../../fixtures/planilha-exemplo.csv', import.meta.url), 'utf8');
  const p = Papa.parse<Record<string, string>>(csv, { header: true, skipEmptyLines: true });
  const map = mapColumns(p.meta.fields ?? []);
  return { rows: p.data, map };
}

test('dates in common formats', () => {
  assert.equal(parseDate('2026-02-14'), '2026-02-14');
  assert.equal(parseDate('14/02/2026'), '2026-02-14');
  assert.equal(parseDate('14/02/26'), '2026-02-14');
  assert.equal(parseDate('2021-07'), '2021-07');
  assert.equal(parseDate('07/2021'), '2021-07');
  assert.equal(parseDate(''), undefined);
  assert.equal(parseDate('sim'), 'invalid');
  assert.equal(parseDate('31/13/2026'), 'invalid');
});

test('Google Sheets pt-BR date format', () => {
  assert.equal(parseDate('out./2021'), '2021-10');
  assert.equal(parseDate('Fev./2020'), '2020-02');
  assert.equal(parseDate('5/mai./2019'), '2019-05-05');
  assert.equal(parseDate('15/set./2022'), '2022-09-15');
  assert.equal(parseDate('15 de setembro de 2022'), '2022-09-15');
  assert.equal(parseDate('foo./2021'), 'invalid');
});

test('result with a note in parentheses', () => {
  assert.equal(parseResult('Positivo (traço leve)'), 'positive');
  assert.equal(resultQualifier('Positivo (traço leve)'), 'traço leve');
  assert.equal(resultQualifier('Negativo'), undefined);
});

test('boolean and text results', () => {
  assert.equal(parseResult('TRUE'), 'positive');
  assert.equal(parseResult('FALSE'), 'negative');
  assert.equal(parseResult('Verdadeiro'), 'positive');
  assert.equal(parseResult('Negativo'), 'negative');
  assert.equal(parseResult(''), undefined);
  assert.equal(parseResult('talvez'), 'invalid');
});

test('weight with decimal comma', () => {
  assert.equal(parseNumber('4,2'), 4.2);
  assert.equal(parseNumber('5.1 kg'), 5.1);
  assert.equal(parseNumber('abc'), 'invalid');
});

test('every spreadsheet column is recognized', () => {
  const { map } = loadFixture();
  assert.deepEqual(map.ignored, []);
  assert.equal(Object.keys(map.columns).length, 15);
});

test('fixture: expected pets and clinical records', () => {
  const { rows, map } = loadFixture();
  const r = rows.map((row, i) => mapRow(row, i + 2, map, OPTS)) as MappedRow[];
  assert.ok(r.every((x) => !('error' in x)));

  const [a, b, c] = r;
  assert.equal(a.pet.birthDate, '2019-03-10');
  assert.equal(a.pet.gender, 'male');
  const ra = a.clinical(ref('Patient/a'), ref('RelatedPerson/ta'));
  // 3 vaccines + 2 parasite control + 2 tests + 1 weight
  assert.equal(ra.length, 8);
  assert.ok(ra.every((x) => x.resource.meta?.tag?.some((t) => t.code === 'owner-reported')));
  assert.ok(ra.filter((x) => x.resource.resourceType === 'Immunization').every((x) => (x.resource as { primarySource?: boolean }).primarySource === false));

  // clinical dates are full timestamps; partial sources carry a precision extension
  const precisionExt = (r: any, f: string) => r[`_${f}`]?.extension?.[0]?.valueCode;
  for (const { resource } of ra) {
    const r = resource as any;
    const field = r.resourceType === 'Immunization' ? 'occurrenceDateTime' : 'effectiveDateTime';
    if (!r[field]) continue;
    assert.match(r[field], /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-03:00$/);
    assert.equal(precisionExt(r, field), 'day');
    if (r.dateAsserted) assert.equal(precisionExt(r, 'dateAsserted'), 'day');
  }
  const weight = ra.find((x) => (x.resource as any).valueQuantity)!.resource as any;
  assert.equal(weight.effectiveDateTime, '2026-12-09T12:00:00-03:00'); // import date, noon

  assert.equal(b.pet.birthDate, '2021-07'); // partial date (Patient.birthDate stays a FHIR date)
  assert.equal(b.clinical(ref('Patient/b'), ref('RelatedPerson/tb')).length, 7); // no FeLV vaccine

  // no birth date: estimated from age (3 years)
  assert.equal(c.pet.birthDate, '2023-12');
  assert.ok(c.warnings.some((x) => x.includes('estimado')));
  assert.equal(c.clinical(ref('Patient/c'), ref('RelatedPerson/tc')).length, 3); // V4 + FeLV + weight
});

test('idempotency: the same row yields the same keys', () => {
  const { rows, map } = loadFixture();
  const keys = () => (mapRow(rows[0], 2, map, OPTS) as MappedRow).clinical(ref('Patient/a'), ref('RelatedPerson/t')).map((x) => x.key);
  assert.deepEqual(keys(), keys());
  assert.equal(new Set(keys()).size, keys().length);
});

test('keys are stable across code changes (data already imported depends on them)', () => {
  // Values produced by the original implementation; if this fails, a re-import would duplicate records.
  const { rows, map } = loadFixture();
  const row = mapRow(rows[0], 2, map, OPTS) as MappedRow;
  assert.equal(row.key, 'gato-teste-a-2019-03-10');
  assert.deepEqual(row.clinical(ref('Patient/a'), ref('RelatedPerson/t')).map((x) => x.key), [
    '5b72cc2ae945f60afd890c09886b805e', '1897cfa6e4c908e5197455c39406681d', '15a3056c96f08be163c3341828bd0264',
    'd6afa4e8e6183b8070019777a4b5927a', '0f38d341f5e17afa62d1f421cb93cf8f', 'd245505c4ba9b57d644bb5d8859d1644',
    '8a7c2553fafbb1ec70992b50f29c54c5', 'e6d85913fd01784ef60019f4f537a9da',
  ]);
  assert.equal(recordKey(['peso', 'abc', '2026-12-09', '4.3']).length, 32);
});

test('warnings never expose cell values', () => {
  const { map } = loadFixture();
  const r = mapRow({ Nome: 'Pet X', Nascimento: 'segredo-123', FIV: 'talvez' }, 2, map, OPTS) as MappedRow;
  assert.ok(r.warnings.length >= 2);
  assert.ok(r.warnings.every((x) => !x.includes('segredo') && !x.includes('talvez')));
});

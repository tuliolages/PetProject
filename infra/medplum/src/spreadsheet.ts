/**
 * Owner spreadsheet → FHIR resources (see docs/importacao-planilha.md). Pure code: no network, no side effects.
 * Warnings cite the row number and column name, never the cell value.
 *
 * DATA COMPATIBILITY: import identifiers are hashes of `${petKey}|${legacy field name}|${value}`, and
 * the pet key is `${slug(name)}-${birthDate ?? 'sem-data'}`. The legacy (Portuguese) field names,
 * 'sem-data', and 'positivo'/'negativo' below are part of those hashes: never change them, or a
 * re-import would duplicate records that already exist. Hashes use the ORIGINAL partial date string
 * (e.g. '2021-07'); the stored dateTime is the filled timestamp + precision extension (see dates.ts).
 */
import type {
  Annotation,
  Coding,
  Extension,
  Immunization,
  MedicationStatement,
  Meta,
  Observation,
  Patient,
  Reference,
  RelatedPerson,
  Resource,
} from '@medplum/fhirtypes';
import { createHash } from 'node:crypto';
import { concept, RESULT, SPECIES, type TestResult } from './catalog.ts';
import { LOINC, PATIENT_ANIMAL, SYS, UCUM } from './config.ts';
import { stamp } from './dates.ts';

export type Field =
  | 'name' | 'birthDate' | 'ageYears' | 'ageMonths' | 'sex' | 'coat'
  | 'rabies' | 'v4' | 'felvVaccine' | 'dewormer' | 'fleaTick'
  | 'fivFelvTestDate' | 'fiv' | 'felv' | 'weight';

/** Field names as they were when the first import ran; they feed the import hashes. */
const LEGACY_FIELD_NAME: Partial<Record<Field, string>> = {
  rabies: 'antirrabica',
  v4: 'v4',
  felvVaccine: 'vacinaFelv',
  dewormer: 'vermifugo',
  fleaTick: 'antipulgas',
  fiv: 'fiv',
  felv: 'felv',
  weight: 'peso',
};
const LEGACY_RESULT: Record<TestResult, string> = { positive: 'positivo', negative: 'negativo' };
const NO_DATE = 'sem-data';

const normalize = (s: string): string =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Accepted spreadsheet headers (normalized). These are the owner's Portuguese column names: data, not code. */
const ALIASES: Record<Field, string[]> = {
  name: ['nome'],
  birthDate: ['nascimento', 'data de nascimento'],
  ageYears: ['idade (anos)', 'idade'],
  ageMonths: ['meses'],
  sex: ['sexo'],
  coat: ['pelagem', 'cor'],
  rabies: ['antirrabica', 'anti-rabica', 'raiva'],
  v4: ['v4'],
  felvVaccine: ['vacina felv'],
  dewormer: ['vermicida', 'vermifugo'],
  fleaTick: ['anti-pulgas', 'antipulgas', 'anti pulgas'],
  fivFelvTestDate: ['teste fiv-felv mais recente', 'teste fiv felv mais recente', 'teste fiv/felv'],
  fiv: ['fiv'],
  felv: ['felv'],
  weight: ['peso em kg', 'peso (kg)', 'peso'],
};

export type ColumnMap = { columns: Partial<Record<Field, string>>; ignored: string[] };

export function mapColumns(header: string[]): ColumnMap {
  const columns: Partial<Record<Field, string>> = {};
  const ignored: string[] = [];
  for (const col of header) {
    const n = normalize(col);
    const field = (Object.keys(ALIASES) as Field[]).find((f) => !columns[f] && ALIASES[f].includes(n));
    if (field) columns[field] = col;
    else if (col.trim()) ignored.push(col);
  }
  return { columns, ignored };
}

/** Accepted dates: YYYY-MM-DD, DD/MM/YYYY, DD/MM/YY, MM/YYYY, YYYY-MM, YYYY. Returns a FHIR date (may be partial). */
export function parseDate(raw: string | undefined): string | undefined | 'invalid' {
  const s = (raw ?? '').trim();
  if (!s) return undefined;
  let m: RegExpMatchArray | null;
  const ok = (y: number, month?: number, d?: number): string | 'invalid' => {
    if (y < 1990 || y > 2100 || (month !== undefined && (month < 1 || month > 12)) || (d !== undefined && (d < 1 || d > 31))) return 'invalid';
    const p2 = (n: number) => String(n).padStart(2, '0');
    return d !== undefined ? `${y}-${p2(month!)}-${p2(d)}` : month !== undefined ? `${y}-${p2(month)}` : `${y}`;
  };
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) return ok(+m[1], +m[2], +m[3]);
  if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/))) return ok(+m[3], +m[2], +m[1]);
  if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2})$/))) return ok(2000 + +m[3], +m[2], +m[1]);
  if ((m = s.match(/^(\d{4})-(\d{1,2})$/))) return ok(+m[1], +m[2]);
  if ((m = s.match(/^(\d{1,2})\/(\d{4})$/))) return ok(+m[2], +m[1]);
  if ((m = s.match(/^(\d{4})$/))) return ok(+m[1]);
  // Google Sheets pt-BR format: "out./2021", "5/out./2021", "15 de outubro de 2021"
  const t = normalize(s).replace(/\s+de\s+/g, '/').replace(/\s+/g, '/');
  if ((m = t.match(/^(?:(\d{1,2})\/)?([a-z]+)\.?\/(\d{4})$/))) {
    const month = monthFromName(m[2]);
    if (!month) return 'invalid';
    return m[1] ? ok(+m[3], month, +m[1]) : ok(+m[3], month);
  }
  return 'invalid';
}

const MONTHS_PT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MONTHS_EN = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
function monthFromName(name: string): number | undefined {
  const p = name.slice(0, 3);
  const i = MONTHS_PT.indexOf(p) >= 0 ? MONTHS_PT.indexOf(p) : MONTHS_EN.indexOf(p);
  return i >= 0 ? i + 1 : undefined;
}

/** Text in parentheses after the result, e.g. "Positivo (traço leve)" → "traço leve". */
export function resultQualifier(raw: string | undefined): string | undefined {
  return (raw ?? '').match(/\(([^)]+)\)\s*$/)?.[1]?.trim() || undefined;
}

/** FIV/FeLV: boolean (true = positive) or text (Portuguese or English). */
export function parseResult(raw: string | undefined): TestResult | undefined | 'invalid' {
  const s = normalize((raw ?? '').replace(/\([^)]*\)\s*$/, ''));
  if (!s) return undefined;
  if (['true', 'verdadeiro', 'sim', 's', '1', 'x', 'positivo', 'positive', 'pos', '+'].includes(s)) return 'positive';
  if (['false', 'falso', 'nao', 'n', '0', 'negativo', 'negative', 'neg', '-'].includes(s)) return 'negative';
  return 'invalid';
}

export function parseNumber(raw: string | undefined): number | undefined | 'invalid' {
  const s = (raw ?? '').trim().replace(/\s*kg$/i, '').replace(',', '.');
  if (!s) return undefined;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 && n < 200 ? n : 'invalid';
}

const slug = (s: string): string => normalize(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const hash = (s: string): string => createHash('sha256').update(s).digest('hex').slice(0, 32);

export type Channel = 'spreadsheet-import' | 'cli' | 'app';

export function ownerMeta(channel: Channel): Meta {
  const displays = { 'spreadsheet-import': 'Importado de planilha', cli: 'Linha de comando', app: 'App do tutor' };
  return {
    tag: [
      { system: SYS.source, code: 'owner-reported', display: 'Informado pelo tutor' },
      { system: SYS.channel, code: channel, display: displays[channel] },
    ] as Coding[],
  };
}

export type ClinicalRecord = { resource: Resource; key: string };
export type MappedRow = {
  line: number; // line number in the file (header = 1)
  key: string; // pet key
  pet: Patient;
  clinical: (pet: Reference<Patient>, guardianship: Reference<RelatedPerson>) => ClinicalRecord[];
  warnings: string[];
};

export function mapRow(
  values: Record<string, string>,
  line: number,
  map: ColumnMap,
  opts: { species: keyof typeof SPECIES; today: string }
): MappedRow | { line: number; error: string } {
  const v = (f: Field): string | undefined => (map.columns[f] ? values[map.columns[f]!]?.trim() : undefined);
  const warnings: string[] = [];
  const col = (f: Field) => map.columns[f] ?? f;

  const name = v('name');
  if (!name) return { line, error: 'sem nome do pet' };

  // birth date (or estimate from age)
  const petExtensions: Extension[] = [
    {
      url: PATIENT_ANIMAL,
      extension: [{ url: 'species', valueCodeableConcept: SPECIES[opts.species] }],
    },
  ];
  let birthDate: string | undefined;
  const born = parseDate(v('birthDate'));
  if (born === 'invalid') warnings.push(`coluna "${col('birthDate')}": data não reconhecida`);
  else if (born) birthDate = born;
  else {
    const years = Number((v('ageYears') ?? '').replace(',', '.')) || 0;
    const months = Number(v('ageMonths') ?? '') || 0;
    if (years || months) {
      const d = new Date(`${opts.today}T00:00:00Z`);
      d.setUTCMonth(d.getUTCMonth() - Math.round(years * 12 + months));
      birthDate = d.toISOString().slice(0, 7);
      petExtensions.push({ url: SYS.birthDateEstimated, valueBoolean: true });
      warnings.push('nascimento estimado pela idade (mês aproximado)');
    }
  }

  const sex = normalize(v('sex') ?? '');
  const gender = sex.startsWith('m') ? 'male' : sex.startsWith('f') ? 'female' : sex ? 'unknown' : undefined;
  if (sex && gender === 'unknown') warnings.push(`coluna "${col('sex')}": valor não reconhecido`);
  const coat = v('coat');
  if (coat) petExtensions.push({ url: SYS.coatColor, valueString: coat });

  const key = `${slug(name)}-${birthDate ?? NO_DATE}`;
  const pet: Patient = {
    resourceType: 'Patient',
    meta: ownerMeta('spreadsheet-import'),
    active: true,
    name: [{ text: name }],
    ...(gender ? { gender } : {}),
    ...(birthDate ? { birthDate } : {}),
    extension: petExtensions,
  };

  // validate the clinical columns (so the dry-run warns before writing)
  const dates: Partial<Record<Field, string>> = {};
  for (const f of ['rabies', 'v4', 'felvVaccine', 'dewormer', 'fleaTick', 'fivFelvTestDate'] as Field[]) {
    const d = parseDate(v(f));
    if (d === 'invalid') warnings.push(`coluna "${col(f)}": data não reconhecida`);
    else if (d) dates[f] = d;
  }
  const results: Partial<Record<'fiv' | 'felv', TestResult>> = {};
  for (const f of ['fiv', 'felv'] as const) {
    const r = parseResult(v(f));
    if (r === 'invalid') warnings.push(`coluna "${col(f)}": resultado não reconhecido`);
    else if (r) results[f] = r;
  }
  if ((results.fiv || results.felv) && !dates.fivFelvTestDate) warnings.push('resultado de teste sem data do teste');
  const weight = parseNumber(v('weight'));
  if (weight === 'invalid') warnings.push(`coluna "${col('weight')}": peso não reconhecido`);

  const clinical = (petRef: Reference<Patient>, guardianship: Reference<RelatedPerson>): ClinicalRecord[] => {
    const out: ClinicalRecord[] = [];
    const meta = ownerMeta('spreadsheet-import');
    const importId = (field: Field, value: string) => {
      const importKey = hash(`${key}|${LEGACY_FIELD_NAME[field]}|${value}`);
      return { key: importKey, identifier: [{ system: SYS.importRow, value: importKey }] };
    };

    const vaccines: [Field, string][] = [['rabies', 'antirrabica'], ['v4', 'v4-felina'], ['felvVaccine', 'felv']];
    for (const [field, code] of vaccines) {
      if (!dates[field]) continue;
      const id = importId(field, dates[field]!);
      out.push({
        key: id.key,
        resource: {
          resourceType: 'Immunization',
          meta,
          identifier: id.identifier,
          status: 'completed',
          vaccineCode: concept(code),
          patient: petRef,
          ...stamp('occurrenceDateTime', dates[field]!),
          primarySource: false,
          reportOrigin: {
            coding: [{ system: 'http://terminology.hl7.org/CodeSystem/immunization-origin', code: 'record', display: 'Written Record' }],
            text: 'Planilha do tutor',
          },
          note: [{ authorReference: guardianship, text: 'Registrado pelo tutor (planilha); dose mais recente informada.' } as Annotation],
        } as Immunization,
      });
    }

    const parasiteControl: [Field, string, string][] = [
      ['dewormer', 'vermifugo', 'Vermífugo (produto não informado)'],
      ['fleaTick', 'antipulgas', 'Antipulgas (produto não informado)'],
    ];
    for (const [field, code, text] of parasiteControl) {
      if (!dates[field]) continue;
      const id = importId(field, dates[field]!);
      out.push({
        key: id.key,
        resource: {
          resourceType: 'MedicationStatement',
          meta,
          identifier: id.identifier,
          status: 'completed',
          medicationCodeableConcept: concept(code, text),
          subject: petRef,
          ...stamp('effectiveDateTime', dates[field]!),
          ...stamp('dateAsserted', opts.today),
          informationSource: guardianship,
        } as MedicationStatement,
      });
    }

    for (const [field, code] of [['fiv', 'teste-fiv'], ['felv', 'teste-felv']] as const) {
      const r = results[field];
      if (!r) continue;
      const qualifier = resultQualifier(v(field));
      const id = importId(field, `${dates.fivFelvTestDate ?? NO_DATE}|${LEGACY_RESULT[r]}`);
      out.push({
        key: id.key,
        resource: {
          resourceType: 'Observation',
          meta,
          identifier: id.identifier,
          status: 'final',
          category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: 'laboratory' }] }],
          code: concept(code),
          subject: petRef,
          ...(dates.fivFelvTestDate ? stamp('effectiveDateTime', dates.fivFelvTestDate) : {}),
          valueCodeableConcept: qualifier ? { ...RESULT[r], text: `${RESULT[r].text} (${qualifier})` } : RESULT[r],
          performer: [guardianship],
          note: [{ text: 'Resultado informado pelo tutor (planilha); laudo não anexado.' + (qualifier ? ` Observação do tutor: ${qualifier}.` : '') }],
        } as Observation,
      });
    }

    if (typeof weight === 'number') {
      const id = importId('weight', String(weight));
      out.push({
        key: id.key,
        resource: weightObservation(petRef, guardianship, weight, opts.today, 'spreadsheet-import', id.identifier, 'Data da importação: a planilha não guarda a data da pesagem.'),
      });
    }
    return out;
  };

  return { line, key, pet, clinical, warnings };
}

/** `date` may be partial (YYYY-MM-DD → noon + precision 'day') or an exact timestamp (no precision extension). */
export function weightObservation(
  petRef: Reference<Patient>,
  guardianship: Reference<RelatedPerson>,
  kg: number,
  date: string,
  channel: Channel,
  identifier: Observation['identifier'],
  note?: string
): Observation {
  return {
    resourceType: 'Observation',
    meta: ownerMeta(channel),
    identifier,
    status: 'final',
    category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: 'vital-signs' }] }],
    code: { coding: [{ system: LOINC, code: '29463-7', display: 'Body weight' }], text: 'Peso corporal' },
    subject: petRef,
    ...stamp('effectiveDateTime', date),
    valueQuantity: { value: kg, unit: 'kg', system: UCUM, code: 'kg' },
    performer: [guardianship],
    ...(note ? { note: [{ text: note }] } : {}),
  };
}

/**
 * Idempotency key for records not tied to an import row. Shared with apps/tutor.
 * Weigh-ins: ['peso', petId, minuteKey(timestamp), kg]; legacy records used a YYYY-MM-DD date instead.
 */
export const recordKey = (parts: string[]): string => hash(parts.join('|'));

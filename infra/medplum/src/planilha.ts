/**
 * Planilha do tutor → recursos FHIR (ver docs/importacao-planilha.md). Código puro: sem rede, sem efeitos.
 * Os avisos citam número da linha e nome da coluna, nunca o valor da célula.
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
import { conceito, ESPECIES, RESULTADO } from './catalogo.ts';
import { LOINC, PATIENT_ANIMAL, SYS, UCUM } from './config.ts';

export type Campo =
  | 'nome' | 'nascimento' | 'idadeAnos' | 'idadeMeses' | 'sexo' | 'pelagem'
  | 'antirrabica' | 'v4' | 'vacinaFelv' | 'vermifugo' | 'antipulgas'
  | 'dataTesteFivFelv' | 'fiv' | 'felv' | 'peso';

const normalizar = (s: string): string =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

const ALIASES: Record<Campo, string[]> = {
  nome: ['nome'],
  nascimento: ['nascimento', 'data de nascimento'],
  idadeAnos: ['idade (anos)', 'idade'],
  idadeMeses: ['meses'],
  sexo: ['sexo'],
  pelagem: ['pelagem', 'cor'],
  antirrabica: ['antirrabica', 'anti-rabica', 'raiva'],
  v4: ['v4'],
  vacinaFelv: ['vacina felv'],
  vermifugo: ['vermicida', 'vermifugo'],
  antipulgas: ['anti-pulgas', 'antipulgas', 'anti pulgas'],
  dataTesteFivFelv: ['teste fiv-felv mais recente', 'teste fiv felv mais recente', 'teste fiv/felv'],
  fiv: ['fiv'],
  felv: ['felv'],
  peso: ['peso em kg', 'peso (kg)', 'peso'],
};

export type Mapeamento = { colunas: Partial<Record<Campo, string>>; ignoradas: string[] };

export function mapearColunas(cabecalho: string[]): Mapeamento {
  const colunas: Partial<Record<Campo, string>> = {};
  const ignoradas: string[] = [];
  for (const col of cabecalho) {
    const n = normalizar(col);
    const campo = (Object.keys(ALIASES) as Campo[]).find((c) => !colunas[c] && ALIASES[c].includes(n));
    if (campo) colunas[campo] = col;
    else if (col.trim()) ignoradas.push(col);
  }
  return { colunas, ignoradas };
}

/** Datas aceitas: AAAA-MM-DD, DD/MM/AAAA, DD/MM/AA, MM/AAAA, AAAA-MM, AAAA. Retorna data FHIR (pode ser parcial). */
export function lerData(bruto: string | undefined): string | undefined | 'invalida' {
  const s = (bruto ?? '').trim();
  if (!s) return undefined;
  let m: RegExpMatchArray | null;
  const ok = (a: number, mes?: number, d?: number): string | 'invalida' => {
    if (a < 1990 || a > 2100 || (mes !== undefined && (mes < 1 || mes > 12)) || (d !== undefined && (d < 1 || d > 31))) return 'invalida';
    const p2 = (n: number) => String(n).padStart(2, '0');
    return d !== undefined ? `${a}-${p2(mes!)}-${p2(d)}` : mes !== undefined ? `${a}-${p2(mes)}` : `${a}`;
  };
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) return ok(+m[1], +m[2], +m[3]);
  if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/))) return ok(+m[3], +m[2], +m[1]);
  if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2})$/))) return ok(2000 + +m[3], +m[2], +m[1]);
  if ((m = s.match(/^(\d{4})-(\d{1,2})$/))) return ok(+m[1], +m[2]);
  if ((m = s.match(/^(\d{1,2})\/(\d{4})$/))) return ok(+m[2], +m[1]);
  if ((m = s.match(/^(\d{4})$/))) return ok(+m[1]);
  // Formato do Google Sheets em pt-BR: "out./2021", "5/out./2021", "15 de outubro de 2021"
  const t = normalizar(s).replace(/\s+de\s+/g, '/').replace(/\s+/g, '/');
  if ((m = t.match(/^(?:(\d{1,2})\/)?([a-z]+)\.?\/(\d{4})$/))) {
    const mes = mesPorNome(m[2]);
    if (!mes) return 'invalida';
    return m[1] ? ok(+m[3], mes, +m[1]) : ok(+m[3], mes);
  }
  return 'invalida';
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MESES_EN = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
function mesPorNome(nome: string): number | undefined {
  const p = nome.slice(0, 3);
  const i = MESES.indexOf(p) >= 0 ? MESES.indexOf(p) : MESES_EN.indexOf(p);
  return i >= 0 ? i + 1 : undefined;
}

/** Texto entre parênteses depois do resultado, ex.: "Positivo (traço leve)" → "traço leve". */
export function qualificadorResultado(bruto: string | undefined): string | undefined {
  return (bruto ?? '').match(/\(([^)]+)\)\s*$/)?.[1]?.trim() || undefined;
}

/** FIV/FeLV: booleano (verdadeiro = positivo) ou texto. */
export function lerResultado(bruto: string | undefined): 'positivo' | 'negativo' | undefined | 'invalido' {
  const s = normalizar((bruto ?? '').replace(/\([^)]*\)\s*$/, ''));
  if (!s) return undefined;
  if (['true', 'verdadeiro', 'sim', 's', '1', 'x', 'positivo', 'pos', '+'].includes(s)) return 'positivo';
  if (['false', 'falso', 'nao', 'n', '0', 'negativo', 'neg', '-'].includes(s)) return 'negativo';
  return 'invalido';
}

export function lerNumero(bruto: string | undefined): number | undefined | 'invalido' {
  const s = (bruto ?? '').trim().replace(/\s*kg$/i, '').replace(',', '.');
  if (!s) return undefined;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 && n < 200 ? n : 'invalido';
}

const slug = (s: string): string => normalizar(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const hash = (s: string): string => createHash('sha256').update(s).digest('hex').slice(0, 32);

export function metaTutor(canal: 'spreadsheet-import' | 'cli' | 'app'): Meta {
  const displays = { 'spreadsheet-import': 'Importado de planilha', cli: 'Linha de comando', app: 'App do tutor' };
  return {
    tag: [
      { system: SYS.origem, code: 'owner-reported', display: 'Informado pelo tutor' },
      { system: SYS.canal, code: canal, display: displays[canal] },
    ] as Coding[],
  };
}

export type Clinico = { recurso: Resource; chave: string };
export type LinhaMapeada = {
  linha: number; // número da linha no arquivo (cabeçalho = 1)
  chave: string;
  pet: Patient;
  clinicos: (pet: Reference<Patient>, tutela: Reference<RelatedPerson>) => Clinico[];
  avisos: string[];
};

export function mapearLinha(
  valores: Record<string, string>,
  linha: number,
  map: Mapeamento,
  opts: { especie: keyof typeof ESPECIES; hoje: string }
): LinhaMapeada | { linha: number; erro: string } {
  const v = (c: Campo): string | undefined => (map.colunas[c] ? valores[map.colunas[c]!]?.trim() : undefined);
  const avisos: string[] = [];
  const col = (c: Campo) => map.colunas[c] ?? c;

  const nome = v('nome');
  if (!nome) return { linha, erro: 'sem nome do pet' };

  // nascimento (ou estimativa por idade)
  const extPet: Extension[] = [
    {
      url: PATIENT_ANIMAL,
      extension: [{ url: 'species', valueCodeableConcept: ESPECIES[opts.especie] }],
    },
  ];
  let birthDate: string | undefined;
  const nasc = lerData(v('nascimento'));
  if (nasc === 'invalida') avisos.push(`coluna "${col('nascimento')}": data não reconhecida`);
  else if (nasc) birthDate = nasc;
  else {
    const anos = Number((v('idadeAnos') ?? '').replace(',', '.')) || 0;
    const meses = Number(v('idadeMeses') ?? '') || 0;
    if (anos || meses) {
      const d = new Date(`${opts.hoje}T00:00:00Z`);
      d.setUTCMonth(d.getUTCMonth() - Math.round(anos * 12 + meses));
      birthDate = d.toISOString().slice(0, 7);
      extPet.push({ url: SYS.nascimentoEstimado, valueBoolean: true });
      avisos.push('nascimento estimado pela idade (mês aproximado)');
    }
  }

  const sexo = normalizar(v('sexo') ?? '');
  const gender = sexo.startsWith('m') ? 'male' : sexo.startsWith('f') ? 'female' : sexo ? 'unknown' : undefined;
  if (sexo && gender === 'unknown') avisos.push(`coluna "${col('sexo')}": valor não reconhecido`);
  const pelagem = v('pelagem');
  if (pelagem) extPet.push({ url: SYS.pelagem, valueString: pelagem });

  const chave = `${slug(nome)}-${birthDate ?? 'sem-data'}`;
  const pet: Patient = {
    resourceType: 'Patient',
    meta: metaTutor('spreadsheet-import'),
    active: true,
    name: [{ text: nome }],
    ...(gender ? { gender } : {}),
    ...(birthDate ? { birthDate } : {}),
    extension: extPet,
  };

  // validações das colunas clínicas (para o dry-run avisar antes de gravar)
  const datas: Partial<Record<Campo, string>> = {};
  for (const c of ['antirrabica', 'v4', 'vacinaFelv', 'vermifugo', 'antipulgas', 'dataTesteFivFelv'] as Campo[]) {
    const d = lerData(v(c));
    if (d === 'invalida') avisos.push(`coluna "${col(c)}": data não reconhecida`);
    else if (d) datas[c] = d;
  }
  const resultados: Partial<Record<'fiv' | 'felv', 'positivo' | 'negativo'>> = {};
  for (const c of ['fiv', 'felv'] as const) {
    const r = lerResultado(v(c));
    if (r === 'invalido') avisos.push(`coluna "${col(c)}": resultado não reconhecido`);
    else if (r) resultados[c] = r;
  }
  if ((resultados.fiv || resultados.felv) && !datas.dataTesteFivFelv) avisos.push('resultado de teste sem data do teste');
  const peso = lerNumero(v('peso'));
  if (peso === 'invalido') avisos.push(`coluna "${col('peso')}": peso não reconhecido`);

  const clinicos = (petRef: Reference<Patient>, tutela: Reference<RelatedPerson>): Clinico[] => {
    const out: Clinico[] = [];
    const meta = metaTutor('spreadsheet-import');
    const ident = (campo: string, valor: string) => {
      const chaveImp = hash(`${chave}|${campo}|${valor}`);
      return { chave: chaveImp, identifier: [{ system: SYS.importacao, value: chaveImp }] };
    };

    const vacinas: [Campo, string][] = [['antirrabica', 'antirrabica'], ['v4', 'v4-felina'], ['vacinaFelv', 'felv']];
    for (const [campo, code] of vacinas) {
      if (!datas[campo]) continue;
      const id = ident(campo, datas[campo]!);
      out.push({
        chave: id.chave,
        recurso: {
          resourceType: 'Immunization',
          meta,
          identifier: id.identifier,
          status: 'completed',
          vaccineCode: conceito(code),
          patient: petRef,
          occurrenceDateTime: datas[campo],
          primarySource: false,
          reportOrigin: {
            coding: [{ system: 'http://terminology.hl7.org/CodeSystem/immunization-origin', code: 'record', display: 'Written Record' }],
            text: 'Planilha do tutor',
          },
          note: [{ authorReference: tutela, text: 'Registrado pelo tutor (planilha); dose mais recente informada.' } as Annotation],
        } as Immunization,
      });
    }

    const antiparasitarios: [Campo, string, string][] = [
      ['vermifugo', 'vermifugo', 'Vermífugo (produto não informado)'],
      ['antipulgas', 'antipulgas', 'Antipulgas (produto não informado)'],
    ];
    for (const [campo, code, texto] of antiparasitarios) {
      if (!datas[campo]) continue;
      const id = ident(campo, datas[campo]!);
      out.push({
        chave: id.chave,
        recurso: {
          resourceType: 'MedicationStatement',
          meta,
          identifier: id.identifier,
          status: 'completed',
          medicationCodeableConcept: conceito(code, texto),
          subject: petRef,
          effectiveDateTime: datas[campo],
          dateAsserted: opts.hoje,
          informationSource: tutela,
        } as MedicationStatement,
      });
    }

    for (const [campo, code] of [['fiv', 'teste-fiv'], ['felv', 'teste-felv']] as const) {
      const r = resultados[campo];
      if (!r) continue;
      const qualificador = qualificadorResultado(v(campo));
      const id = ident(campo, `${datas.dataTesteFivFelv ?? 'sem-data'}|${r}`);
      out.push({
        chave: id.chave,
        recurso: {
          resourceType: 'Observation',
          meta,
          identifier: id.identifier,
          status: 'final',
          category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: 'laboratory' }] }],
          code: conceito(code),
          subject: petRef,
          ...(datas.dataTesteFivFelv ? { effectiveDateTime: datas.dataTesteFivFelv } : {}),
          valueCodeableConcept: qualificador ? { ...RESULTADO[r], text: `${RESULTADO[r].text} (${qualificador})` } : RESULTADO[r],
          performer: [tutela],
          note: [{ text: 'Resultado informado pelo tutor (planilha); laudo não anexado.' + (qualificador ? ` Observação do tutor: ${qualificador}.` : '') }],
        } as Observation,
      });
    }

    if (typeof peso === 'number') {
      const id = ident('peso', String(peso));
      out.push({ chave: id.chave, recurso: observacaoPeso(petRef, tutela, peso, opts.hoje, 'spreadsheet-import', id.identifier, 'Data da importação: a planilha não guarda a data da pesagem.') });
    }
    return out;
  };

  return { linha, chave, pet, clinicos, avisos };
}

export function observacaoPeso(
  petRef: Reference<Patient>,
  tutela: Reference<RelatedPerson>,
  kg: number,
  data: string,
  canal: 'spreadsheet-import' | 'cli' | 'app',
  identifier: Observation['identifier'],
  nota?: string
): Observation {
  return {
    resourceType: 'Observation',
    meta: metaTutor(canal),
    identifier,
    status: 'final',
    category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: 'vital-signs' }] }],
    code: { coding: [{ system: LOINC, code: '29463-7', display: 'Body weight' }], text: 'Peso corporal' },
    subject: petRef,
    effectiveDateTime: data,
    valueQuantity: { value: kg, unit: 'kg', system: UCUM, code: 'kg' },
    performer: [tutela],
    ...(nota ? { note: [{ text: nota }] } : {}),
  };
}

export const chaveRegistro = (partes: string[]): string => hash(partes.join('|'));

/**
 * Generates the PDF health summary (one per pet) to bring to the vet.
 *   npm run summary                       # all pets
 *   npm run summary -- --pet "<name>"     # one pet
 * Output: infra/medplum/.local/resumos/ (not versioned; served on the tailnet). Shows the origin of every item.
 * The PDF text is Portuguese.
 */
import type {
  AllergyIntolerance,
  Bundle,
  Condition,
  Immunization,
  MedicationStatement,
  Observation,
  Patient,
  Resource,
} from '@medplum/fhirtypes';
import { mkdirSync, createWriteStream } from 'node:fs';
import { createRequire } from 'node:module';
import { parseArgs } from 'node:util';
import { admin, describeError, owner, PROFILE } from './client.ts';
import { LOCAL_DIR, PATIENT_ANIMAL, SYS } from './config.ts';
import { formatDateBR, precisionOf, todaySaoPaulo, type Precision } from './dates.ts';
import { findPet, myPets, petName } from './owner-pets.ts';

const require = createRequire(import.meta.url);
const PdfPrinter = require('pdfmake');
const vfsModule = require('pdfmake/build/vfs_fonts.js');
const vfs: Record<string, string> = vfsModule.pdfMake?.vfs ?? vfsModule;
const font = (f: string) => Buffer.from(vfs[f], 'base64');
const printer = new PdfPrinter({
  Roboto: { normal: font('Roboto-Regular.ttf'), bold: font('Roboto-Medium.ttf'), italics: font('Roboto-Italic.ttf'), bolditalics: font('Roboto-MediumItalic.ttf') },
});

const { values } = parseArgs({ options: { pet: { type: 'string' } } });

// ---------- formatting ----------
/** Respects the stored precision (year → AAAA, month → MM/AAAA, day/exact → DD/MM/AAAA); time is never shown. */
const formatDate = (d?: string, precision?: Precision): string => formatDateBR(d, precision);
const formatKg = (n?: number): string => (n === undefined ? '—' : `${n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 })} kg`);

type Origin = 'vet' | 'spreadsheet' | 'owner' | 'unknown';
const ORIGIN_LABEL: Record<Origin, string> = { vet: 'Veterinário', spreadsheet: 'Tutor (planilha)', owner: 'Tutor', unknown: 'Não informada' };

function originOf(r: Resource): Origin {
  const tags = r.meta?.tag ?? [];
  const has = (system: string, code: string) => tags.some((t) => t.system === system && t.code === code);
  if (has(SYS.source, 'clinician')) return 'vet';
  if (has(SYS.source, 'owner-reported')) return has(SYS.channel, 'spreadsheet-import') ? 'spreadsheet' : 'owner';
  return 'unknown';
}
const originLabel = (r: Resource): string => ORIGIN_LABEL[originOf(r)];

function age(birth?: string): string {
  if (!birth) return '';
  const [y, m = '06'] = birth.split('-');
  const months = (new Date().getFullYear() - +y) * 12 + (new Date().getMonth() + 1 - +m);
  if (months < 0) return '';
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return years ? `${years} ano${years > 1 ? 's' : ''}${rest ? ` e ${rest} ${rest > 1 ? 'meses' : 'mês'}` : ''}` : `${rest} ${rest === 1 ? 'mês' : 'meses'}`;
}

// ---------- weight chart (SVG) ----------
function weightChart(points: { date: string; kg: number }[]): string {
  const W = 500, H = 140, pl = 44, pr = 12, pt = 12, pb = 28;
  const ts = points.map((p) => Date.parse(p.date));
  const t0 = Math.min(...ts), t1 = Math.max(...ts);
  const kgs = points.map((p) => p.kg);
  const margin = Math.max(0.2, (Math.max(...kgs) - Math.min(...kgs)) * 0.2);
  const y0 = Math.min(...kgs) - margin, y1 = Math.max(...kgs) + margin;
  const x = (t: number) => pl + ((t - t0) / (t1 - t0 || 1)) * (W - pl - pr);
  const y = (v: number) => pt + (1 - (v - y0) / (y1 - y0)) * (H - pt - pb);
  const gridLines = [0, 0.5, 1].map((f) => y0 + f * (y1 - y0));
  const pts = points.map((p, i) => `${x(ts[i]).toFixed(1)},${y(p.kg).toFixed(1)}`).join(' ');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  ${gridLines.map((v) => `<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" stroke="#dddddd" stroke-width="0.8"/>
  <text x="${pl - 6}" y="${y(v) + 3}" font-size="8" text-anchor="end" fill="#666666">${v.toFixed(1).replace('.', ',')}</text>`).join('')}
  <polyline points="${pts}" fill="none" stroke="#2f6f9f" stroke-width="2"/>
  ${points.map((p, i) => `<circle cx="${x(ts[i])}" cy="${y(p.kg)}" r="3" fill="#2f6f9f"/>`).join('')}
  <text x="${pl}" y="${H - 8}" font-size="8" fill="#666666">${formatDate(points[0].date)}</text>
  <text x="${W - pr}" y="${H - 8}" font-size="8" text-anchor="end" fill="#666666">${formatDate(points.at(-1)!.date)}</text>
  <text x="6" y="${pt + 4}" font-size="8" fill="#666666">kg</text>
</svg>`;
}

// ---------- document ----------
const table = (header: string[], rows: string[][], widths?: (string | number)[]) => ({
  table: { headerRows: 1, widths: widths ?? header.map(() => '*'), body: [header.map((c) => ({ text: c, bold: true, fillColor: '#eef3f7' })), ...rows] },
  layout: 'lightHorizontalLines',
  margin: [0, 2, 0, 10],
});
const section = (t: string) => ({ text: t, style: 'section' });
const empty = (t: string) => ({ text: t, italics: true, color: '#666666', margin: [0, 0, 0, 10] });

function buildDocument(pet: Patient, resources: Resource[]): object {
  const ofType = <T extends Resource>(type: T['resourceType']) => resources.filter((r) => r.resourceType === type && (r as { status?: string }).status !== 'entered-in-error') as T[];
  const animal = pet.extension?.find((e) => e.url === PATIENT_ANIMAL)?.extension ?? [];
  const species = animal.find((e) => e.url === 'species')?.valueCodeableConcept?.text ?? '—';
  const neuterStatus = animal.find((e) => e.url === 'genderStatus')?.valueCodeableConcept?.text;
  const estimated = pet.extension?.some((e) => e.url === SYS.birthDateEstimated && e.valueBoolean);
  const coat = pet.extension?.find((e) => e.url === SYS.coatColor)?.valueString ?? '—';
  const microchip = pet.identifier?.find((i) => i.system === 'urn:iso:std:iso:11784')?.value ?? 'não informado';
  const sex = { male: 'Macho', female: 'Fêmea', unknown: 'Não informado', other: 'Outro' }[pet.gender ?? 'unknown'];

  // vaccines grouped by type: last dose + number of doses
  const vaccines = new Map<string, Immunization[]>();
  for (const i of ofType<Immunization>('Immunization')) {
    const k = i.vaccineCode?.coding?.[0]?.code ?? i.vaccineCode?.text ?? '?';
    vaccines.set(k, [...(vaccines.get(k) ?? []), i]);
  }
  const vaccineRows = [...vaccines.values()].map((doses) => {
    const sorted = [...doses].sort((a, b) => (b.occurrenceDateTime ?? '').localeCompare(a.occurrenceDateTime ?? ''));
    return [sorted[0].vaccineCode?.text ?? '—', formatDate(sorted[0].occurrenceDateTime, precisionOf(sorted[0], 'occurrenceDateTime')), String(doses.length), [...new Set(doses.map(originLabel))].join(', ')];
  });

  const meds = ofType<MedicationStatement>('MedicationStatement');
  const latestMeds = new Map<string, MedicationStatement>();
  for (const s of meds) {
    // One product may cover several things (worms + fleas): one coding each.
    const codes = s.medicationCodeableConcept?.coding?.map((c) => c.code ?? '?') ?? [];
    for (const k of codes.length ? codes : [s.medicationCodeableConcept?.text ?? '?']) {
      const current = latestMeds.get(k);
      if (!current || (s.effectiveDateTime ?? '') > (current.effectiveDateTime ?? '')) latestMeds.set(k, s);
    }
  }

  const obs = ofType<Observation>('Observation');
  const weights = obs
    .filter((o) => o.code?.coding?.some((c) => c.code === '29463-7') && o.valueQuantity?.value !== undefined && o.effectiveDateTime)
    // Full timestamp: the chart's X axis uses the exact time even though only the date is printed.
    .map((o) => ({ date: o.effectiveDateTime!, kg: o.valueQuantity!.value!, o, precision: precisionOf(o, 'effectiveDateTime') }))
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  const tests = obs.filter((o) => o.category?.some((c) => c.coding?.some((x) => x.code === 'laboratory')));
  const allergies = ofType<AllergyIntolerance>('AllergyIntolerance');
  const conditions = ofType<Condition>('Condition');
  const hasSpreadsheet = resources.some((r) => originOf(r) === 'spreadsheet');
  const latestWeight = weights.at(-1);
  const approx = (r: Resource) => (originOf(r) === 'spreadsheet' ? '*' : '');

  return {
    info: { title: `Resumo de saúde - ${petName(pet)}` },
    pageMargins: [40, 40, 40, 50],
    defaultStyle: { font: 'Roboto', fontSize: 9.5 },
    styles: {
      title: { fontSize: 18, bold: true, color: '#1d3f5c' },
      section: { fontSize: 11.5, bold: true, color: '#1d3f5c', margin: [0, 10, 0, 3] },
      note: { fontSize: 8, color: '#555555' },
    },
    footer: (page: number, total: number) => ({
      columns: [
        { text: 'Origem: "Tutor" = informado pelo tutor, sem verificação veterinária · "Veterinário" = registrado por médico-veterinário', style: 'note' },
        { text: `${page}/${total}`, alignment: 'right', style: 'note', width: 30 },
      ],
      margin: [40, 10, 40, 0],
    }),
    content: [
      { text: `Resumo de saúde · ${petName(pet)}`, style: 'title' },
      { text: `Gerado em ${formatDate(todaySaoPaulo())}`, style: 'note', margin: [0, 2, 0, hasSpreadsheet ? 2 : 8] },
      ...(hasSpreadsheet
        ? [{
            text: 'Itens "Tutor (planilha)" vieram da planilha do tutor: ela guarda só a dose/aplicação mais recente, sem produto, lote ou laudo. ' +
              'Pesos marcados com * vieram da planilha, que não guarda a data da pesagem: a data é aproximada.',
            style: 'note',
            margin: [0, 0, 0, 8],
          }]
        : []),

      section('Identificação'),
      table(['Espécie', 'Sexo', 'Nascimento', 'Pelagem', 'Microchip'], [[
        species,
        neuterStatus ? `${sex} (${neuterStatus})` : sex,
        pet.birthDate ? `${formatDate(pet.birthDate)}${estimated ? ' (estimado)' : ''}\n${age(pet.birthDate)}` : '—',
        coat,
        microchip,
      ]]),

      section('Alergias e condições'),
      allergies.length || conditions.length
        ? table(['Tipo', 'Descrição', 'Origem'], [
            ...allergies.map((a) => ['Alergia', a.code?.text ?? '—', originLabel(a)]),
            ...conditions.map((c) => ['Condição', c.code?.text ?? '—', originLabel(c)]),
          ], [70, '*', 90])
        : empty('Nenhuma alergia ou condição registrada.'),

      section('Vacinas'),
      vaccineRows.length ? table(['Vacina', 'Última dose', 'Doses registradas', 'Origem'], vaccineRows, ['*', 80, 90, 90]) : empty('Nenhuma vacina registrada.'),

      section('Antiparasitários'),
      latestMeds.size
        ? table(['Tipo', 'Última aplicação', 'Origem'], [...new Set(latestMeds.values())].map((s) => [s.medicationCodeableConcept?.text ?? '—', formatDate(s.effectiveDateTime, precisionOf(s, 'effectiveDateTime')), originLabel(s)]), ['*', 90, 90])
        : empty('Nenhum antiparasitário registrado.'),

      section('Testes'),
      tests.length
        ? table(['Teste', 'Resultado', 'Data', 'Origem'], tests.map((o) => [o.code?.text ?? '—', o.valueCodeableConcept?.text ?? '—', formatDate(o.effectiveDateTime, precisionOf(o, 'effectiveDateTime')), originLabel(o)]), ['*', 80, 80, 90])
        : empty('Nenhum teste registrado.'),

      section('Peso'),
      latestWeight
        ? { text: [{ text: 'Último: ', bold: true }, `${formatKg(latestWeight.kg)} em ${formatDate(latestWeight.date, latestWeight.precision)}${approx(latestWeight.o)} · ${weights.length} pesagem(ns) registrada(s)`], margin: [0, 0, 0, 4] }
        : empty('Nenhuma pesagem registrada.'),
      ...(weights.length >= 2 ? [{ svg: weightChart(weights), width: 480, margin: [0, 0, 0, 4] }] : []),
      ...(weights.length
        ? [table(['Data', 'Peso', 'Origem'], weights.slice(-8).reverse().map((p) => [
            `${formatDate(p.date, p.precision)}${approx(p.o)}`,
            formatKg(p.kg),
            originLabel(p.o),
          ]), [90, 80, '*'])]
        : []),
    ],
  };
}

async function main(): Promise<void> {
  const { projectId } = await admin();
  const o = await owner(projectId);
  const pets = values.pet ? [await findPet(o, values.pet)] : await myPets(o);
  if (!pets.length) throw new Error('Nenhum pet cadastrado.');
  const dir = new URL('resumos/', LOCAL_DIR);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const today = new Date().toISOString().slice(0, 10);
  for (const pet of pets) {
    const everything = (await o.readPatientEverything(pet.id as string, { cache: 'no-cache' } as never)) as Bundle;
    const resources = (everything.entry ?? []).map((e) => e.resource).filter((r): r is Resource => !!r);
    const slug = petName(pet).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const file = new URL(`${PROFILE}-resumo-${slug}-${today}.pdf`, dir);
    await new Promise<void>((resolve, reject) => {
      const doc = printer.createPdfKitDocument(buildDocument(pet, resources));
      const out = createWriteStream(file, { mode: 0o600 });
      out.on('finish', resolve).on('error', reject);
      doc.pipe(out);
      doc.end();
    });
    console.log(`ok: Patient/${pet.id} → ${file.pathname}`);
  }
}

main().catch((e) => {
  console.error('ERRO', describeError(e));
  process.exitCode = 1;
});

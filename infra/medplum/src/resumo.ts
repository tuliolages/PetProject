/**
 * Gera o resumo de saúde em PDF (1 por pet) para levar à consulta.
 *   npm run resumo                       # todos os pets
 *   npm run resumo -- --pet "<nome>"     # um pet
 * Saída: infra/medplum/.local/resumos/ (não versionado). Mostra a origem de cada dado.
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
import { admin, descreverErro, PERFIL, tutor } from './cliente.ts';
import { LOCAL_DIR, PATIENT_ANIMAL, SYS } from './config.ts';
import { acharPet, meusPets, nomeDoPet } from './tutor-pets.ts';

const require = createRequire(import.meta.url);
const PdfPrinter = require('pdfmake');
const vfsMod = require('pdfmake/build/vfs_fonts.js');
const vfs: Record<string, string> = vfsMod.pdfMake?.vfs ?? vfsMod;
const fonte = (f: string) => Buffer.from(vfs[f], 'base64');
const printer = new PdfPrinter({
  Roboto: { normal: fonte('Roboto-Regular.ttf'), bold: fonte('Roboto-Medium.ttf'), italics: fonte('Roboto-Italic.ttf'), bolditalics: fonte('Roboto-MediumItalic.ttf') },
});

const { values } = parseArgs({ options: { pet: { type: 'string' } } });

// ---------- formatação ----------
const dataBR = (d?: string): string => {
  if (!d) return '—';
  const [a, m, dia] = d.slice(0, 10).split('-');
  return dia ? `${dia}/${m}/${a}` : m ? `${m}/${a}` : a;
};
const kgBR = (n?: number): string => (n === undefined ? '—' : `${n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 })} kg`);

function origem(r: Resource): string {
  const tags = r.meta?.tag ?? [];
  const tem = (sys: string, code: string) => tags.some((t) => t.system === sys && t.code === code);
  if (tem(SYS.origem, 'clinician')) return 'Veterinário';
  if (tem(SYS.origem, 'owner-reported')) return tem(SYS.canal, 'spreadsheet-import') ? 'Tutor (planilha)' : 'Tutor';
  return 'Não informada';
}

function idade(birth?: string): string {
  if (!birth) return '';
  const [a, m = '06'] = birth.split('-');
  const meses = (new Date().getFullYear() - +a) * 12 + (new Date().getMonth() + 1 - +m);
  if (meses < 0) return '';
  const anos = Math.floor(meses / 12);
  const resto = meses % 12;
  return anos ? `${anos} ano${anos > 1 ? 's' : ''}${resto ? ` e ${resto} ${resto > 1 ? 'meses' : 'mês'}` : ''}` : `${resto} ${resto === 1 ? 'mês' : 'meses'}`;
}

// ---------- gráfico de peso (SVG) ----------
function graficoPeso(pontos: { data: string; kg: number }[]): string {
  const W = 500, H = 140, pl = 44, pr = 12, pt = 12, pb = 28;
  const ts = pontos.map((p) => Date.parse(p.data));
  const t0 = Math.min(...ts), t1 = Math.max(...ts);
  const kgs = pontos.map((p) => p.kg);
  const margem = Math.max(0.2, (Math.max(...kgs) - Math.min(...kgs)) * 0.2);
  const y0 = Math.min(...kgs) - margem, y1 = Math.max(...kgs) + margem;
  const x = (t: number) => pl + ((t - t0) / (t1 - t0 || 1)) * (W - pl - pr);
  const y = (v: number) => pt + (1 - (v - y0) / (y1 - y0)) * (H - pt - pb);
  const linhas = [0, 0.5, 1].map((f) => y0 + f * (y1 - y0));
  const pts = pontos.map((p, i) => `${x(ts[i]).toFixed(1)},${y(p.kg).toFixed(1)}`).join(' ');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  ${linhas.map((v) => `<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" stroke="#dddddd" stroke-width="0.8"/>
  <text x="${pl - 6}" y="${y(v) + 3}" font-size="8" text-anchor="end" fill="#666666">${v.toFixed(1).replace('.', ',')}</text>`).join('')}
  <polyline points="${pts}" fill="none" stroke="#2f6f9f" stroke-width="2"/>
  ${pontos.map((p, i) => `<circle cx="${x(ts[i])}" cy="${y(p.kg)}" r="3" fill="#2f6f9f"/>`).join('')}
  <text x="${pl}" y="${H - 8}" font-size="8" fill="#666666">${dataBR(pontos[0].data)}</text>
  <text x="${W - pr}" y="${H - 8}" font-size="8" text-anchor="end" fill="#666666">${dataBR(pontos.at(-1)!.data)}</text>
  <text x="6" y="${pt + 4}" font-size="8" fill="#666666">kg</text>
</svg>`;
}

// ---------- documento ----------
const tabela = (cab: string[], linhas: string[][], larguras?: (string | number)[]) => ({
  table: { headerRows: 1, widths: larguras ?? cab.map(() => '*'), body: [cab.map((c) => ({ text: c, bold: true, fillColor: '#eef3f7' })), ...linhas] },
  layout: 'lightHorizontalLines',
  margin: [0, 2, 0, 10],
});
const secao = (t: string) => ({ text: t, style: 'secao' });
const vazio = (t: string) => ({ text: t, italics: true, color: '#666666', margin: [0, 0, 0, 10] });

function montar(pet: Patient, recursos: Resource[]): object {
  const de = <T extends Resource>(tipo: T['resourceType']) => recursos.filter((r) => r.resourceType === tipo && (r as { status?: string }).status !== 'entered-in-error') as T[];
  const animal = pet.extension?.find((e) => e.url === PATIENT_ANIMAL)?.extension ?? [];
  const especie = animal.find((e) => e.url === 'species')?.valueCodeableConcept?.text ?? '—';
  const castracao = animal.find((e) => e.url === 'genderStatus')?.valueCodeableConcept?.text;
  const estimado = pet.extension?.some((e) => e.url === SYS.nascimentoEstimado && e.valueBoolean);
  const pelagem = pet.extension?.find((e) => e.url === SYS.pelagem)?.valueString ?? '—';
  const microchip = pet.identifier?.find((i) => i.system === 'urn:iso:std:iso:11784')?.value ?? 'não informado';
  const sexo = { male: 'Macho', female: 'Fêmea', unknown: 'Não informado', other: 'Outro' }[pet.gender ?? 'unknown'];

  // vacinas agrupadas por tipo: última dose + nº de doses
  const vacinas = new Map<string, Immunization[]>();
  for (const i of de<Immunization>('Immunization')) {
    const k = i.vaccineCode?.coding?.[0]?.code ?? i.vaccineCode?.text ?? '?';
    vacinas.set(k, [...(vacinas.get(k) ?? []), i]);
  }
  const linhasVacina = [...vacinas.values()].map((doses) => {
    const ord = [...doses].sort((a, b) => (b.occurrenceDateTime ?? '').localeCompare(a.occurrenceDateTime ?? ''));
    return [ord[0].vaccineCode?.text ?? '—', dataBR(ord[0].occurrenceDateTime), String(doses.length), [...new Set(doses.map(origem))].join(', ')];
  });

  const meds = de<MedicationStatement>('MedicationStatement');
  const ultimosMeds = new Map<string, MedicationStatement>();
  for (const s of meds) {
    const k = s.medicationCodeableConcept?.coding?.[0]?.code ?? s.medicationCodeableConcept?.text ?? '?';
    const atual = ultimosMeds.get(k);
    if (!atual || (s.effectiveDateTime ?? '') > (atual.effectiveDateTime ?? '')) ultimosMeds.set(k, s);
  }

  const obs = de<Observation>('Observation');
  const pesos = obs
    .filter((o) => o.code?.coding?.some((c) => c.code === '29463-7') && o.valueQuantity?.value !== undefined && o.effectiveDateTime)
    .map((o) => ({ data: o.effectiveDateTime!.slice(0, 10), kg: o.valueQuantity!.value!, o }))
    .sort((a, b) => a.data.localeCompare(b.data));
  const testes = obs.filter((o) => o.category?.some((c) => c.coding?.some((x) => x.code === 'laboratory')));
  const alergias = de<AllergyIntolerance>('AllergyIntolerance');
  const condicoes = de<Condition>('Condition');
  const temPlanilha = recursos.some((r) => origem(r) === 'Tutor (planilha)');
  const ultimoPeso = pesos.at(-1);

  return {
    info: { title: `Resumo de saúde - ${nomeDoPet(pet)}` },
    pageMargins: [40, 40, 40, 50],
    defaultStyle: { font: 'Roboto', fontSize: 9.5 },
    styles: {
      titulo: { fontSize: 18, bold: true, color: '#1d3f5c' },
      secao: { fontSize: 11.5, bold: true, color: '#1d3f5c', margin: [0, 10, 0, 3] },
      nota: { fontSize: 8, color: '#555555' },
    },
    footer: (pagina: number, total: number) => ({
      columns: [
        { text: 'Origem: "Tutor" = informado pelo tutor, sem verificação veterinária · "Veterinário" = registrado por médico-veterinário', style: 'nota' },
        { text: `${pagina}/${total}`, alignment: 'right', style: 'nota', width: 30 },
      ],
      margin: [40, 10, 40, 0],
    }),
    content: [
      { text: `Resumo de saúde · ${nomeDoPet(pet)}`, style: 'titulo' },
      { text: `Gerado em ${dataBR(new Date().toISOString())}`, style: 'nota', margin: [0, 2, 0, temPlanilha ? 2 : 8] },
      ...(temPlanilha
        ? [{
            text: 'Itens "Tutor (planilha)" vieram da planilha do tutor: ela guarda só a dose/aplicação mais recente, sem produto, lote ou laudo. ' +
              'Pesos marcados com * vieram da planilha, que não guarda a data da pesagem: a data é aproximada.',
            style: 'nota',
            margin: [0, 0, 0, 8],
          }]
        : []),

      secao('Identificação'),
      tabela(['Espécie', 'Sexo', 'Nascimento', 'Pelagem', 'Microchip'], [[
        especie,
        castracao ? `${sexo} (${castracao})` : sexo,
        pet.birthDate ? `${dataBR(pet.birthDate)}${estimado ? ' (estimado)' : ''}\n${idade(pet.birthDate)}` : '—',
        pelagem,
        microchip,
      ]]),

      secao('Alergias e condições'),
      alergias.length || condicoes.length
        ? tabela(['Tipo', 'Descrição', 'Origem'], [
            ...alergias.map((a) => ['Alergia', a.code?.text ?? '—', origem(a)]),
            ...condicoes.map((c) => ['Condição', c.code?.text ?? '—', origem(c)]),
          ], [70, '*', 90])
        : vazio('Nenhuma alergia ou condição registrada.'),

      secao('Vacinas'),
      linhasVacina.length ? tabela(['Vacina', 'Última dose', 'Doses registradas', 'Origem'], linhasVacina, ['*', 80, 90, 90]) : vazio('Nenhuma vacina registrada.'),

      secao('Antiparasitários'),
      ultimosMeds.size
        ? tabela(['Tipo', 'Última aplicação', 'Origem'], [...ultimosMeds.values()].map((s) => [s.medicationCodeableConcept?.text ?? '—', dataBR(s.effectiveDateTime), origem(s)]), ['*', 90, 90])
        : vazio('Nenhum antiparasitário registrado.'),

      secao('Testes'),
      testes.length
        ? tabela(['Teste', 'Resultado', 'Data', 'Origem'], testes.map((o) => [o.code?.text ?? '—', o.valueCodeableConcept?.text ?? '—', dataBR(o.effectiveDateTime), origem(o)]), ['*', 80, 80, 90])
        : vazio('Nenhum teste registrado.'),

      secao('Peso'),
      ultimoPeso
        ? { text: [{ text: 'Último: ', bold: true }, `${kgBR(ultimoPeso.kg)} em ${dataBR(ultimoPeso.data)}${origem(ultimoPeso.o) === 'Tutor (planilha)' ? '*' : ''} · ${pesos.length} pesagem(ns) registrada(s)`], margin: [0, 0, 0, 4] }
        : vazio('Nenhuma pesagem registrada.'),
      ...(pesos.length >= 2 ? [{ svg: graficoPeso(pesos), width: 480, margin: [0, 0, 0, 4] }] : []),
      ...(pesos.length
        ? [tabela(['Data', 'Peso', 'Origem'], pesos.slice(-8).reverse().map((p) => [
            origem(p.o) === 'Tutor (planilha)' ? `${dataBR(p.data)}*` : dataBR(p.data),
            kgBR(p.kg),
            origem(p.o),
          ]), [90, 80, '*'])]
        : []),

    ],
  };
}

async function main(): Promise<void> {
  const { projectId } = await admin();
  const t = await tutor(projectId);
  const pets = values.pet ? [await acharPet(t, values.pet)] : await meusPets(t);
  if (!pets.length) throw new Error('Nenhum pet cadastrado.');
  const dir = new URL('resumos/', LOCAL_DIR);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const hoje = new Date().toISOString().slice(0, 10);
  for (const pet of pets) {
    const ev = (await t.readPatientEverything(pet.id as string, { cache: 'no-cache' } as never)) as Bundle;
    const recursos = (ev.entry ?? []).map((e) => e.resource).filter((r): r is Resource => !!r);
    const slug = nomeDoPet(pet).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const arquivo = new URL(`${PERFIL}-resumo-${slug}-${hoje}.pdf`, dir);
    await new Promise<void>((ok, erro) => {
      const doc = printer.createPdfKitDocument(montar(pet, recursos));
      const out = createWriteStream(arquivo, { mode: 0o600 });
      out.on('finish', ok).on('error', erro);
      doc.pipe(out);
      doc.end();
    });
    console.log(`ok: Patient/${pet.id} → ${arquivo.pathname}`);
  }
}

main().catch((e) => {
  console.error('ERRO', descreverErro(e));
  process.exitCode = 1;
});

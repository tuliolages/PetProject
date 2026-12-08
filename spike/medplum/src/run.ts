/**
 * Spike Medplum: verifica os critérios do ADR 0001 contra uma instância LOCAL.
 * Somente dados sintéticos. Não registrar conteúdo clínico em log: só IDs e resultados.
 *
 * Uso: npm run spike   (requer `docker compose up -d` neste diretório)
 */
import { MedplumClient, createReference, getReferenceString } from '@medplum/core';
import type {
  AccessPolicy,
  Bundle,
  Immunization,
  Observation,
  Patient,
  Practitioner,
  ProjectMembership,
  Reference,
  RelatedPerson,
} from '@medplum/fhirtypes';
import { SHL, SHLManifestBuilder, SHLViewer } from 'kill-the-clipboard';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const BASE = 'http://localhost:8103/';
const STATE = new URL('../.spike-state.json', import.meta.url);
const SRC = 'https://petproject.example/fhir/CodeSystem/record-source';

// ---------- resultado ----------
type Res = { id: string; nome: string; ok: boolean; nota: string; parcial?: boolean };
const resultados: Res[] = [];
function registrar(id: string, nome: string, ok: boolean, nota: string, parcial = false): void {
  resultados.push({ id, nome, ok, nota, parcial });
  console.log(`${!ok ? 'FAIL' : parcial ? 'PARCIAL' : 'PASS'}  [${id}] ${nome}: ${nota}`);
}
function issue(e: unknown): string {
  const x = e as { outcome?: { issue?: { code?: string; details?: { text?: string } }[] }; message?: string };
  const i = x?.outcome?.issue?.[0];
  return i ? `${i.code}: ${i.details?.text ?? ''}` : String(x?.message ?? e);
}
async function falha(p: Promise<unknown>): Promise<string | undefined> {
  try {
    await p;
    return undefined;
  } catch (e) {
    return issue(e);
  }
}

// ---------- setup: usuário/projeto do spike (reaproveitado entre execuções, por causa do rate limit de auth) ----------
type State = { email: string; password: string; projectId: string };
async function admin(): Promise<{ m: MedplumClient; projectId: string }> {
  const m = new MedplumClient({ baseUrl: BASE });
  if (existsSync(STATE)) {
    const s = JSON.parse(readFileSync(STATE, 'utf8')) as State;
    const r = await m.startLogin({ email: s.email, password: s.password, projectId: s.projectId } as never);
    await m.processCode(r.code as string);
    return { m, projectId: s.projectId };
  }
  const ts = Date.now();
  const s = { email: `spike-admin-${ts}@example.test`, password: randomBytes(18).toString('base64url') };
  const r = await m.startNewUser({ firstName: 'Spike', lastName: 'Admin', ...s, recaptchaToken: '' } as never);
  const np = await m.startNewProject({ login: r.login as string, projectName: `petproject-spike-${ts}` });
  await m.processCode(np.code as string);
  const projectId = m.getProject()?.id as string;
  writeFileSync(STATE, JSON.stringify({ ...s, projectId }, null, 2));
  return { m, projectId };
}

// ---------- políticas de acesso ----------
const CLINICOS = ['Immunization', 'Observation', 'AllergyIntolerance', 'Condition', 'MedicationStatement', 'DiagnosticReport'] as const;
const TAG_TUTOR = `meta.tag.where(system='${SRC}' and code='owner-reported').exists()`;
const TAG_VET = `meta.tag.where(system='${SRC}' and code='clinician').exists()`;
// sem 'delete': registro clínico nunca é apagado; "remover" = status entered-in-error (reversível, mantém histórico)
const SEM_DELETE = ['read', 'vread', 'history', 'search', 'create', 'update'] as const;

function politicaTutor(): AccessPolicy {
  return {
    resourceType: 'AccessPolicy',
    name: 'spike-tutor',
    resource: [
      { resourceType: 'Patient', criteria: 'Patient?_compartment=%pet' },
      ...CLINICOS.map((rt) => ({
        resourceType: rt,
        criteria: `${rt}?_compartment=%pet`,
        interaction: [...SEM_DELETE],
        writeConstraint: [
          // tutor nunca altera registro do vet e só cria registros marcados como do tutor
          { language: 'text/fhirpath', expression: `%before.exists() implies %before.${TAG_TUTOR}` },
          { language: 'text/fhirpath', expression: `%after.${TAG_TUTOR}` },
          // vacina informada pelo tutor nunca é "fonte primária"
          ...(rt === 'Immunization'
            ? [{ language: 'text/fhirpath', expression: `%after.primarySource != true` }]
            : []),
        ],
      })),
    ],
  } as AccessPolicy;
}
function politicaVet(): AccessPolicy {
  return {
    resourceType: 'AccessPolicy',
    name: 'spike-vet',
    resource: [
      { resourceType: 'Patient', criteria: 'Patient?_compartment=%pet', readonly: true },
      ...CLINICOS.map((rt) => ({
        resourceType: rt,
        criteria: `${rt}?_compartment=%pet`,
        interaction: [...SEM_DELETE],
        writeConstraint: [
          // o vet escreve só registros marcados como clínicos e não reescreve o que o tutor registrou
          { language: 'text/fhirpath', expression: `%after.${TAG_VET}` },
          { language: 'text/fhirpath', expression: `%before.exists() implies %before.${TAG_VET}` },
        ],
      })),
    ],
  } as AccessPolicy;
}

async function convidar(
  m: MedplumClient,
  projectId: string,
  resourceType: 'RelatedPerson' | 'Practitioner',
  nome: string,
  access: ProjectMembership['access'],
  profile?: Reference
): Promise<{ email: string; password: string; membership: ProjectMembership }> {
  const email = `spike-${resourceType.toLowerCase()}-${Date.now()}@example.test`;
  const password = randomBytes(18).toString('base64url');
  const membership = (await m.post(`admin/projects/${projectId}/invite`, {
    resourceType,
    firstName: nome,
    lastName: 'Spike',
    email,
    password,
    sendEmail: false,
    membership: { access, ...(profile ? { profile } : {}) },
  })) as ProjectMembership;
  return { email, password, membership };
}
async function entrar(email: string, password: string, projectId: string): Promise<MedplumClient> {
  const c = new MedplumClient({ baseUrl: BASE });
  const r = await c.startLogin({ email, password, projectId } as never);
  await c.processCode(r.code as string);
  return c;
}
const tag = (code: 'owner-reported' | 'clinician') => ({ tag: [{ system: SRC, code }] });

// ---------- main ----------
async function main(): Promise<void> {
  const { m, projectId } = await admin();
  console.log(`projeto do spike: ${projectId}`);

  // política-base em TODO membership: sem ela, um membership sem acessos vira acesso IRRESTRITO ao projeto
  const pBase = await m.createResource<AccessPolicy>({
    resourceType: 'AccessPolicy',
    name: 'spike-base',
    resource: [
      { resourceType: 'Practitioner', criteria: 'Practitioner?_id=%profile.id', readonly: true },
      { resourceType: 'RelatedPerson', criteria: 'RelatedPerson?_id=%profile.id', readonly: true },
    ],
  } as AccessPolicy);
  const base = { policy: createReference(pBase) };
  const pTutor = await m.createResource(politicaTutor());
  const pVet = await m.createResource(politicaVet());

  // [1] Patient animal com extensão patient-animal (R4)
  const petA = await m.createResource<Patient>({
    resourceType: 'Patient',
    name: [{ text: 'Gato Teste A' }],
    gender: 'male',
    birthDate: '2019-03',
    identifier: [{ system: 'urn:iso:std:iso:11784', value: '076000000000001' }],
    extension: [
      {
        url: 'http://hl7.org/fhir/StructureDefinition/patient-animal',
        extension: [
          { url: 'species', valueCodeableConcept: { text: 'Gato' } },
          { url: 'genderStatus', valueCodeableConcept: { text: 'castrado' } },
        ],
      },
    ],
  });
  const petB = await m.createResource<Patient>({ resourceType: 'Patient', name: [{ text: 'Cão Teste B' }] });
  const ext = (await m.readResource('Patient', petA.id as string)).extension?.[0]?.url;
  registrar('1', 'Patient animal (extensão patient-animal)', ext === 'http://hl7.org/fhir/StructureDefinition/patient-animal',
    'extensão aceita e persistida; validação de PERFIL próprio fica para quando o IG (FSH/SUSHI) existir');

  // [2] Tutor (RelatedPerson) com login próprio escrevendo com autoria própria
  // RelatedPerson.patient é 1..1 no R4: o perfil de login do tutor fica ancorado no primeiro pet
  const rpTutor = await m.createResource<RelatedPerson>({
    resourceType: 'RelatedPerson',
    patient: createReference(petA),
    relationship: [{ text: 'tutor' }],
    name: [{ given: ['Tutor'], family: 'Spike' }],
  });
  const tutor = await convidar(m, projectId, 'RelatedPerson', 'Tutor', [
    base,
    { policy: createReference(pTutor), parameter: [{ name: 'pet', valueReference: createReference(petA) }] },
  ], createReference(rpTutor));
  const ct = await entrar(tutor.email, tutor.password, projectId);
  const tutorRef = getReferenceString(ct.getProfile() as RelatedPerson);
  const vacTutor = await ct.createResource<Immunization>({
    resourceType: 'Immunization',
    meta: tag('owner-reported'),
    status: 'completed',
    patient: createReference(petA),
    vaccineCode: { text: 'Antirrábica' },
    occurrenceDateTime: '2026-02-14',
    primarySource: false,
    reportOrigin: { text: 'tutor' },
  });
  registrar('2', 'Tutor (RelatedPerson) com login e autoria',
    ct.getProfile()?.resourceType === 'RelatedPerson' && vacTutor.meta?.author?.reference === tutorRef,
    `perfil=${ct.getProfile()?.resourceType}; meta.author preenchido pelo servidor = ${vacTutor.meta?.author?.reference === tutorRef}`);

  const naoVePetB = await falha(ct.readResource('Patient', petB.id as string));
  const bloqueiaPrimary = await falha(ct.createResource<Immunization>({
    ...vacTutor, id: undefined, meta: tag('owner-reported'), primarySource: true,
  }));
  registrar('2b', 'Tutor isolado e sem "fonte primária"', !!naoVePetB && !!bloqueiaPrimary,
    `ler pet de outro tutor → ${naoVePetB ?? 'PERMITIDO'}; vacina com primarySource=true → ${bloqueiaPrimary ?? 'PERMITIDO'}`);

  // [3] Vet com acesso parametrizado por pet; revogação imediata
  // (no produto o vínculo seria derivado de um Consent do tutor por um Bot/subscription; aqui o admin faz o papel do Bot)
  const vet = await convidar(m, projectId, 'Practitioner', 'Vet', [
    base,
    { policy: createReference(pVet), parameter: [{ name: 'pet', valueReference: createReference(petA) }] },
  ]);
  const cv = await entrar(vet.email, vet.password, projectId);
  const vetLeA = !(await falha(cv.readResource('Patient', petA.id as string)));
  const vetLeB = !(await falha(cv.readResource('Patient', petB.id as string)));
  const vacVet = await cv.createResource<Immunization>({
    resourceType: 'Immunization',
    meta: tag('clinician'),
    status: 'completed',
    patient: createReference(petA),
    vaccineCode: { text: 'V4 felina' },
    occurrenceDateTime: '2026-11-10',
    primarySource: true,
    lotNumber: 'LOTE-TESTE-01',
  });

  // [4] tutor NÃO altera registro do vet, vet NÃO reescreve registro do tutor
  const tutorEditaVet = await falha(ct.updateResource<Immunization>({ ...vacVet, lotNumber: 'ALTERADO' }));
  const tutorApagaVet = await falha(ct.deleteResource('Immunization', vacVet.id as string));
  const tutorApagaProprio = await falha(ct.deleteResource('Immunization', vacTutor.id as string));
  const vetEditaTutor = await falha(cv.updateResource<Immunization>({ ...vacTutor, meta: { ...vacTutor.meta, ...tag('clinician') } }));
  registrar('4', 'Imutabilidade por autoria (servidor)', !!tutorEditaVet && !!tutorApagaVet && !!tutorApagaProprio && !!vetEditaTutor,
    `tutor edita reg. do vet → ${tutorEditaVet ?? 'PERMITIDO'}; tutor apaga reg. do vet → ${tutorApagaVet ?? 'PERMITIDO'}; tutor apaga o próprio (hard delete) → ${tutorApagaProprio ?? 'PERMITIDO'}; vet reescreve reg. do tutor → ${vetEditaTutor ?? 'PERMITIDO'}`);

  // revogação: remove a entrada de acesso do membership e testa com o MESMO token já emitido
  const mem = await m.readResource('ProjectMembership', vet.membership.id as string);
  await m.updateResource<ProjectMembership>({ ...mem, access: [base] });
  const tRev = performance.now();
  let aposRevogar = await falha(cv.readResource('Patient', petA.id as string, { cache: 'no-cache' } as never));
  while (!aposRevogar && performance.now() - tRev < 90_000) {
    await new Promise((r) => setTimeout(r, 2000));
    aposRevogar = await falha(cv.readResource('Patient', petA.id as string, { cache: 'no-cache' } as never));
  }
  const segRev = Math.round((performance.now() - tRev) / 1000);
  registrar('3', 'Acesso do vet por pet + revogação imediata', vetLeA && !vetLeB && !!aposRevogar && segRev <= 1,
    `lê pet consentido=${vetLeA}; lê outro pet=${vetLeB}; após revogar (mesmo token) → ${aposRevogar ? `bloqueado em ~${segRev}s (${aposRevogar})` : 'AINDA LÊ após 90s'}`);
  await m.updateResource<ProjectMembership>({ ...(await m.readResource('ProjectMembership', vet.membership.id as string)), access: mem.access });

  // [5] Proveniência/auditoria
  const hist = (await m.readHistory('Immunization', vacVet.id as string)) as Bundle;
  const audit = await m.searchResources('AuditEvent', { _count: '50', _sort: '-_lastUpdated' });
  registrar('5', 'Proveniência e auditoria',
    vacVet.meta?.author?.reference === getReferenceString(cv.getProfile() as Practitioner) && (hist.entry?.length ?? 0) >= 1,
    `meta.author automático=ok; _history=${hist.entry?.length} versão(ões); AuditEvents visíveis no projeto=${audit.length} ` +
      `(${audit.length ? 'gerados' : 'NÃO gerados por padrão: avaliar config do servidor ou Bot/Subscription'}); Provenance explícito ainda não testado`,
    audit.length === 0);

  // [7] $everything com volume
  const N = 300;
  const entries = Array.from({ length: N }, (_, i) => ({
    request: { method: 'POST' as const, url: 'Observation' },
    resource: {
      resourceType: 'Observation',
      meta: tag('owner-reported'),
      status: 'final',
      code: { coding: [{ system: 'http://loinc.org', code: '29463-7' }], text: 'Peso corporal' },
      subject: createReference(petA) as Reference<Patient>,
      effectiveDateTime: new Date(Date.UTC(2020, 0, 1) + i * 86400000 * 7).toISOString(),
      valueQuantity: { value: 4 + (i % 20) / 10, unit: 'kg', system: 'http://unitsofmeasure.org', code: 'kg' },
    } as Observation,
  }));
  await ct.executeBatch({ resourceType: 'Bundle', type: 'batch', entry: entries });
  const t0 = performance.now();
  const ev = (await cv.readPatientEverything(petA.id as string, { cache: 'no-cache' } as never)) as Bundle;
  const ms = Math.round(performance.now() - t0);
  registrar('7', `$everything com ${N}+ recursos (como vet)`, (ev.entry?.length ?? 0) > N && ms < 3000,
    `${ev.entry?.length} entradas em ${ms} ms (local)`);

  // [8] SMART Health Link com bundle do pet (kill-the-clipboard), servidor/armazenamento simulados em memória
  const arquivos = new Map<string, string>();
  const shl = SHL.generate({ baseManifestURL: 'https://shl.petproject.example/m/', manifestPath: '/manifest.json', label: 'Resumo do pet (spike)' });
  const deps = {
    uploadFile: async (c: string) => { const p = `f${arquivos.size + 1}`; arquivos.set(p, c); return p; },
    getFileURL: async (p: string) => `https://files.petproject.example/${p}`,
    loadFile: async (p: string) => arquivos.get(p) as string,
  };
  const b = new SHLManifestBuilder({ shl, ...deps });
  const resumo: Bundle = {
    resourceType: 'Bundle',
    type: 'collection',
    entry: (ev.entry ?? [])
      .filter((e) => ['Patient', 'Immunization'].includes(e.resource?.resourceType ?? ''))
      .map((e) => ({ fullUrl: `urn:uuid:${e.resource?.id}`, resource: e.resource })),
  };
  await b.addFHIRResource({ content: resumo as never });
  const attrs = b.toDBAttrs();
  const fakeFetch = async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST' && url === shl.url) {
      const mb = SHLManifestBuilder.fromDBAttrs({ shl: shl.payload, attrs, ...deps });
      const body = JSON.parse(String(init.body));
      return new Response(JSON.stringify(await mb.buildManifest({ embeddedLengthMax: body.embeddedLengthMax })), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    const id = url.split('/').pop() as string;
    return arquivos.has(id) ? new Response(arquivos.get(id), { status: 200 }) : new Response('', { status: 404 });
  };
  const viewer = new SHLViewer({ shlinkURI: `https://viewer.petproject.example/#${shl.toURI()}`, fetch: fakeFetch as never });
  const resolvido = await viewer.resolveSHL({ recipient: 'clinica-teste', embeddedLengthMax: 4096 });
  const tipos = (resolvido.fhirResources as Bundle[]).flatMap((x) => x.entry?.map((e) => e.resource?.resourceType) ?? []);
  const qr = await shl.asQR();
  registrar('8', 'SMART Health Link com bundle de pet', tipos.includes('Patient') && tipos.filter((t) => t === 'Immunization').length === 2,
    `recursos resolvidos=${tipos.length} (${[...new Set(tipos)].join(', ')}); QR gerado=${Array.isArray(qr) ? qr.length : 1} imagem(ns)`);

  registrar('6', 'Self-hosting sem recurso exclusivo do hospedado', true,
    'tudo acima rodou em Docker local; Bots via vmcontext estão habilitados no compose mas ainda NÃO foram exercitados', true);

  const ok = resultados.filter((r) => r.ok).length;
  const parciais = resultados.filter((r) => r.ok && r.parcial).length;
  console.log(`\n${ok}/${resultados.length} verificações passaram (${parciais} parcialmente)`);
  writeFileSync(new URL('../resultado.json', import.meta.url), JSON.stringify({ data: new Date().toISOString(), medplum: '5.2.17', resultados }, null, 2));
  process.exitCode = ok === resultados.length ? 0 : 1;
}

main().catch((e) => {
  console.error('ERRO', issue(e));
  process.exitCode = 2;
});

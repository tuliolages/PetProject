/** Investiga como cortar o acesso de um vet já logado (critério 3). Dados sintéticos, só IDs no log. */
import { MedplumClient, createReference } from '@medplum/core';
import type { AccessPolicy, Patient, ProjectMembership } from '@medplum/fhirtypes';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
const BASE = 'http://localhost:8103/';
const s = JSON.parse(readFileSync(new URL('../.spike-state.json', import.meta.url), 'utf8'));
const lê = async (c: MedplumClient, id: string) => { try { await c.readResource('Patient', id, { cache: 'no-cache' } as never); return 'LÊ'; } catch (e: any) { return 'bloqueado (' + e?.outcome?.issue?.[0]?.code + ')'; } };
const login = async (email: string, password: string) => { const c = new MedplumClient({ baseUrl: BASE }); const r = await c.startLogin({ email, password, projectId: s.projectId } as never); await c.processCode(r.code as string); return c; };

const m = await login(s.email, s.password);
const pol = await m.createResource<AccessPolicy>({ resourceType: 'AccessPolicy', name: 'rev-pet', resource: [{ resourceType: 'Patient', criteria: 'Patient?_compartment=%pet' }] } as AccessPolicy);
// política-base: o vet só enxerga o próprio perfil. Garante que "sem pets" nunca vire "sem restrição".
const base = await m.createResource<AccessPolicy>({ resourceType: 'AccessPolicy', name: 'rev-base', resource: [{ resourceType: 'Practitioner', criteria: 'Practitioner?_id=%profile.id', readonly: true }] } as AccessPolicy);
const pet = await m.createResource<Patient>({ resourceType: 'Patient', name: [{ text: 'Pet Revogação' }] });
const outro = await m.createResource<Patient>({ resourceType: 'Patient', name: [{ text: 'Outro Pet' }] });
const email = `spike-rev-${Date.now()}@example.test`, password = randomBytes(18).toString('base64url');
const mem = (await m.post(`admin/projects/${s.projectId}/invite`, { resourceType: 'Practitioner', firstName: 'Vet', lastName: 'Rev', email, password, sendEmail: false,
  membership: { access: [{ policy: createReference(base) }, { policy: createReference(pol), parameter: [{ name: 'pet', valueReference: createReference(pet) }] }] } })) as ProjectMembership;
const vet = await login(email, password);
console.log('A) antes de revogar: pet consentido', await lê(vet, pet.id!), '| outro pet', await lê(vet, outro.id!));

await m.updateResource<ProjectMembership>({ ...(await m.readResource('ProjectMembership', mem.id!)), access: [{ policy: createReference(base) }] });
const t0 = Date.now();
let r = await lê(vet, pet.id!);
while (r === 'LÊ' && Date.now() - t0 < 120_000) { await new Promise((x) => setTimeout(x, 2000)); r = await lê(vet, pet.id!); }
console.log(`B) após revogar (só política-base), token antigo: ${r} em ~${Math.round((Date.now() - t0) / 1000)}s`);

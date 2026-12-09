/** Prepares the local project: admin, policies, catalog and owner. Idempotent. Usage: npm run setup */
import type { AccessPolicy, CodeSystem } from '@medplum/fhirtypes';
import { admin, describeError } from './client.ts';
import { SYS } from './config.ts';
import { codeSystem } from './catalog.ts';
import { ensureOwner } from './pets.ts';
import { BASE_POLICY_NAME, OWNER_POLICY_NAME, basePolicy, ownerPolicy } from './policies.ts';

try {
  const { m, projectId } = await admin();
  console.log(`projeto: ${projectId}`);
  for (const [name, p] of [[BASE_POLICY_NAME, basePolicy()], [OWNER_POLICY_NAME, ownerPolicy()]] as const) {
    const r = await m.upsertResource<AccessPolicy>(p, { name });
    console.log(`AccessPolicy ${name}: ${r.id}`);
  }
  const cs = await m.upsertResource<CodeSystem>(codeSystem(), { url: SYS.catalog });
  console.log(`CodeSystem catálogo: ${cs.id} (${cs.concept?.length} itens)`);
  const o = await ensureOwner(m);
  console.log(`tutor: Person/${o.personId} (${o.membershipId ? 'com acesso' : 'acesso será criado com o primeiro pet'})`);
  console.log('ok. Credenciais locais em infra/medplum/.local/ (não versionado).');
} catch (e) {
  console.error('ERRO', describeError(e));
  process.exitCode = 1;
}

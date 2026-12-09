/** Prepara o projeto local: admin, políticas, catálogo e tutor. Idempotente. Uso: npm run setup */
import type { AccessPolicy, CodeSystem } from '@medplum/fhirtypes';
import { admin, descreverErro } from './cliente.ts';
import { SYS } from './config.ts';
import { codeSystem } from './catalogo.ts';
import { garantirTutor } from './pets.ts';
import { NOME_BASE, NOME_TUTOR, politicaBase, politicaTutor } from './politicas.ts';

try {
  const { m, projectId } = await admin();
  console.log(`projeto: ${projectId}`);
  for (const [nome, p] of [[NOME_BASE, politicaBase()], [NOME_TUTOR, politicaTutor()]] as const) {
    const r = await m.upsertResource<AccessPolicy>(p, { name: nome });
    console.log(`AccessPolicy ${nome}: ${r.id}`);
  }
  const cs = await m.upsertResource<CodeSystem>(codeSystem(), { url: SYS.catalogo });
  console.log(`CodeSystem catálogo: ${cs.id} (${cs.concept?.length} itens)`);
  const t = await garantirTutor(m);
  console.log(`tutor: Person/${t.personId} (${t.membershipId ? 'com acesso' : 'acesso será criado com o primeiro pet'})`);
  console.log('ok. Credenciais locais em infra/medplum/.local/ (não versionado).');
} catch (e) {
  console.error('ERRO', descreverErro(e));
  process.exitCode = 1;
}

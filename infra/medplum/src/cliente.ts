/** Login no Medplum local e estado gerado (credenciais), guardado em .local/ com permissão 600. */
import { MedplumClient } from '@medplum/core';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { BASE_URL, LOCAL_DIR } from './config.ts';

/** PERFIL=teste usa outro projeto Medplum e outras credenciais (dados sintéticos); padrão: dev (dados reais). */
export const PERFIL = (process.env.PERFIL ?? 'dev').replace(/[^a-z0-9-]/g, '');
const arquivo = (nome: string) => new URL(`${PERFIL}-${nome}.json`, LOCAL_DIR);

export function lerEstado<T>(nome: string): T | undefined {
  const url = arquivo(nome);
  return existsSync(url) ? (JSON.parse(readFileSync(url, 'utf8')) as T) : undefined;
}

export function salvarEstado(nome: string, dados: unknown): void {
  mkdirSync(LOCAL_DIR, { recursive: true, mode: 0o700 });
  writeFileSync(arquivo(nome), JSON.stringify(dados, null, 2), { mode: 0o600 });
}

export const senhaAleatoria = (): string => randomBytes(18).toString('base64url');

export function descreverErro(e: unknown): string {
  const x = e as { outcome?: { issue?: { code?: string; details?: { text?: string }; diagnostics?: string }[] }; message?: string };
  const i = x?.outcome?.issue?.[0];
  return i ? `${i.code}: ${i.details?.text ?? ''}` : String(x?.message ?? e);
}

/** O servidor limita autenticações (~5/min). Em caso de 429, espera o tempo pedido e tenta de novo (uma vez). */
async function comRetentativa<T>(f: () => Promise<T>): Promise<T> {
  try {
    return await f();
  } catch (e) {
    const issue = (e as { outcome?: { issue?: { code?: string; diagnostics?: string }[] } })?.outcome?.issue?.[0];
    if (issue?.code !== 'throttled') throw e;
    let ms = 60_000;
    try {
      ms = Number(JSON.parse(issue.diagnostics ?? '{}')._msBeforeNext) + 1000 || ms;
    } catch {
      /* usa o padrão */
    }
    console.log(`  (limite de login do servidor: aguardando ${Math.ceil(ms / 1000)}s)`);
    await new Promise((r) => setTimeout(r, ms));
    return f();
  }
}

export async function entrar(email: string, password: string, projectId: string): Promise<MedplumClient> {
  const m = new MedplumClient({ baseUrl: BASE_URL });
  await comRetentativa(async () => {
    const r = await m.startLogin({ email, password, projectId } as never);
    await m.processCode(r.code as string);
  });
  return m;
}

type EstadoAdmin = { email: string; password: string; projectId: string };

/** Admin do projeto local. Na primeira vez, cria usuário + projeto. Faz o papel do "Bot" enquanto ele não existe. */
export async function admin(): Promise<{ m: MedplumClient; projectId: string }> {
  const s = lerEstado<EstadoAdmin>('admin');
  if (s) return { m: await entrar(s.email, s.password, s.projectId), projectId: s.projectId };

  const m = new MedplumClient({ baseUrl: BASE_URL });
  const novo = { email: `admin-${Date.now()}@petproject.local`, password: senhaAleatoria() };
  await comRetentativa(async () => {
    const r = await m.startNewUser({ firstName: 'Admin', lastName: 'PetProject', ...novo, recaptchaToken: '' } as never);
    const np = await m.startNewProject({ login: r.login as string, projectName: `petproject-${PERFIL}` });
    await m.processCode(np.code as string);
  });
  const projectId = m.getProject()?.id as string;
  salvarEstado('admin', { ...novo, projectId });
  return { m, projectId };
}

export type EstadoTutor = { email: string; password: string; personId: string; membershipId?: string };

export async function tutor(projectId: string): Promise<MedplumClient> {
  const s = lerEstado<EstadoTutor>('tutor');
  if (!s?.membershipId) throw new Error('Tutor ainda sem acesso: importe a planilha (npm run importar -- <arquivo> --aplicar) ou cadastre um pet primeiro.');
  return entrar(s.email, s.password, projectId);
}

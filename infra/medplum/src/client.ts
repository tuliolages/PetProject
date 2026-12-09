/** Sign-in to the local Medplum and generated state (credentials), kept in .local/ with mode 600. */
import { MedplumClient } from '@medplum/core';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { BASE_URL, LOCAL_DIR } from './config.ts';

/**
 * PERFIL=teste (or PROFILE=teste) uses another Medplum project and other credentials (synthetic data).
 * Default: dev (real data). The env var name PERFIL and the state file names are kept for compatibility.
 */
export const PROFILE = (process.env.PERFIL ?? process.env.PROFILE ?? 'dev').replace(/[^a-z0-9-]/g, '');
const stateFile = (name: string) => new URL(`${PROFILE}-${name}.json`, LOCAL_DIR);

export function readState<T>(name: string): T | undefined {
  const url = stateFile(name);
  return existsSync(url) ? (JSON.parse(readFileSync(url, 'utf8')) as T) : undefined;
}

export function saveState(name: string, data: unknown): void {
  mkdirSync(LOCAL_DIR, { recursive: true, mode: 0o700 });
  writeFileSync(stateFile(name), JSON.stringify(data, null, 2), { mode: 0o600 });
}

export const randomPassword = (): string => randomBytes(18).toString('base64url');

export function describeError(e: unknown): string {
  const x = e as { outcome?: { issue?: { code?: string; details?: { text?: string }; diagnostics?: string }[] }; message?: string };
  const i = x?.outcome?.issue?.[0];
  return i ? `${i.code}: ${i.details?.text ?? ''}` : String(x?.message ?? e);
}

/** The server rate-limits authentication (~5/min). On 429, waits the requested time and retries once. */
async function withRetry<T>(f: () => Promise<T>): Promise<T> {
  try {
    return await f();
  } catch (e) {
    const issue = (e as { outcome?: { issue?: { code?: string; diagnostics?: string }[] } })?.outcome?.issue?.[0];
    if (issue?.code !== 'throttled') throw e;
    let ms = 60_000;
    try {
      ms = Number(JSON.parse(issue.diagnostics ?? '{}')._msBeforeNext) + 1000 || ms;
    } catch {
      /* use the default */
    }
    console.log(`  (limite de login do servidor: aguardando ${Math.ceil(ms / 1000)}s)`);
    await new Promise((r) => setTimeout(r, ms));
    return f();
  }
}

export async function signIn(email: string, password: string, projectId: string): Promise<MedplumClient> {
  const m = new MedplumClient({ baseUrl: BASE_URL });
  await withRetry(async () => {
    const r = await m.startLogin({ email, password, projectId } as never);
    await m.processCode(r.code as string);
  });
  return m;
}

type AdminState = { email: string; password: string; projectId: string };

/** Local project admin. On first run, creates user + project. Plays the "Bot" role until the Bot exists. */
export async function admin(): Promise<{ m: MedplumClient; projectId: string }> {
  const s = readState<AdminState>('admin');
  if (s) return { m: await signIn(s.email, s.password, s.projectId), projectId: s.projectId };

  const m = new MedplumClient({ baseUrl: BASE_URL });
  const created = { email: `admin-${Date.now()}@petproject.local`, password: randomPassword() };
  await withRetry(async () => {
    const r = await m.startNewUser({ firstName: 'Admin', lastName: 'PetProject', ...created, recaptchaToken: '' } as never);
    const np = await m.startNewProject({ login: r.login as string, projectName: `petproject-${PROFILE}` });
    await m.processCode(np.code as string);
  });
  const projectId = m.getProject()?.id as string;
  saveState('admin', { ...created, projectId });
  return { m, projectId };
}

/** Stored in .local/<profile>-tutor.json; field names are part of the file format. */
export type OwnerState = { email: string; password: string; personId: string; membershipId?: string };

export async function owner(projectId: string): Promise<MedplumClient> {
  const s = readState<OwnerState>('tutor');
  if (!s?.membershipId) throw new Error('Tutor ainda sem acesso: importe a planilha (npm run import -- <arquivo> --aplicar) ou cadastre um pet primeiro.');
  return signIn(s.email, s.password, projectId);
}

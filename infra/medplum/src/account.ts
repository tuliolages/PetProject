/**
 * Changes the owner's sign-in email and/or password. DRY-RUN by default; writes with --apply.
 *
 *   NEW_PASSWORD='...' npm run account -- --apply
 *   NEW_EMAIL=you@example.com SUPER_EMAIL=... SUPER_PASSWORD=... npm run account -- --apply
 *
 * - Password: changed by the owner account itself (auth/changepassword).
 * - Email: owner users are server-scoped, so only a Medplum super admin can edit their User
 *   resource. Pass the super admin credentials in SUPER_EMAIL / SUPER_PASSWORD.
 *
 * Values come from environment variables so they stay out of the process list; nothing secret is
 * printed. Idempotent: values already in place are skipped. Updates .local/<profile>-tutor.json.
 */
import { MedplumClient } from '@medplum/core';
import type { ProjectMembership, User } from '@medplum/fhirtypes';
import { parseArgs } from 'node:util';
import { admin, describeError, readState, saveState, signIn, type OwnerState } from './client.ts';
import { BASE_URL } from './config.ts';

const { values } = parseArgs({ options: { apply: { type: 'boolean', default: false } } });

async function signInSuperAdmin(): Promise<MedplumClient> {
  const email = process.env.SUPER_EMAIL, password = process.env.SUPER_PASSWORD;
  if (!email || !password) throw new Error('Changing the email needs SUPER_EMAIL and SUPER_PASSWORD (Medplum super admin).');
  const c = new MedplumClient({ baseUrl: BASE_URL });
  const r = await c.startLogin({ email, password });
  if (r.code) await c.processCode(r.code);
  else if (r.memberships?.length) {
    const p = await c.post<{ code: string }>('auth/profile', { login: r.login, profile: r.memberships[0].id });
    await c.processCode(p.code);
  }
  if (!c.isSuperAdmin()) throw new Error('SUPER_EMAIL is not a super admin.');
  return c;
}

async function main(): Promise<void> {
  const newEmail = process.env.NEW_EMAIL?.trim().toLowerCase();
  const newPassword = process.env.NEW_PASSWORD;
  if (!newEmail && !newPassword) throw new Error('Set NEW_EMAIL and/or NEW_PASSWORD.');
  if (newEmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(newEmail)) throw new Error('NEW_EMAIL is not a valid email.');
  if (newPassword !== undefined && newPassword.length < 8) throw new Error('NEW_PASSWORD must have at least 8 characters.');

  const state = readState<OwnerState>('tutor');
  if (!state?.membershipId) throw new Error('Owner account not set up yet.');
  const changeEmail = !!newEmail && state.email.toLowerCase() !== newEmail;
  const changePassword = !!newPassword && newPassword !== state.password;
  console.log(values.apply ? 'APPLYING' : 'DRY-RUN (nothing will be written)');
  console.log(`  email: ${changeEmail ? 'will change' : 'unchanged'}`);
  console.log(`  password: ${changePassword ? 'will change' : 'unchanged'}`);
  if (!values.apply) return console.log('Run again with --apply to write.');

  const { m, projectId } = await admin();
  if (changeEmail) {
    const superAdmin = await signInSuperAdmin();
    const membership = (await m.readResource('ProjectMembership', state.membershipId)) as ProjectMembership;
    const userId = membership.user?.reference?.replace(/^User\//, '');
    if (!userId) throw new Error('Membership has no User reference.');
    const taken = await superAdmin.searchOne('User', { email: newEmail! });
    if (taken && taken.id !== userId) throw new Error('Another account already uses this email.');
    const user = await superAdmin.readResource('User', userId);
    await superAdmin.updateResource<User>({ ...user, email: newEmail! });
    state.email = newEmail!;
    saveState('tutor', state);
    console.log(`  email changed (User/${userId})`);
  }
  if (changePassword) {
    const owner = await signIn(state.email, state.password, projectId);
    await owner.post('auth/changepassword', { oldPassword: state.password, newPassword });
    state.password = newPassword!;
    saveState('tutor', state);
    console.log('  password changed');
  }
  // Prove the current credentials work.
  await signIn(state.email, state.password, projectId);
  console.log('ok: sign-in with the current credentials works.');
}

main().catch((e) => {
  console.error('ERROR', describeError(e));
  process.exitCode = 1;
});

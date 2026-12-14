/**
 * Offline outbox: writes made while the server is unreachable are kept on the device and sent later.
 *
 * - Every create carries an idempotency identifier (record key + conditional create), so resending
 *   after a dropped connection never duplicates.
 * - Updates are sent with If-Match (the version the app knew); if the record changed meanwhile the
 *   server refuses and the item moves to "failed" instead of overwriting.
 * - Order is preserved: while anything is pending, new writes join the queue behind it.
 * - Stored in localStorage per login (like the snapshot); the entries leave the device once sent.
 *   Logs: none (the queue holds clinical data; errors are shown on screen only).
 */
import type { MedplumClient } from '@medplum/core';
import type { Immunization, Resource } from '@medplum/fhirtypes';
import { SYS, newNextDoseRecommendation, recordKey } from './fhir';
import { t } from './i18n';

export type OutboxOp =
  | { id: string; kind: 'create'; resource: Resource; ifNoneExist: string; queuedAt: string }
  /** Immunization + optional next-dose recommendation (needs the server id of the dose first). */
  | { id: string; kind: 'vaccine'; resource: Immunization; ifNoneExist: string; nextDay?: string; queuedAt: string }
  | { id: string; kind: 'update'; resource: Resource; queuedAt: string };

export type NewOp = OutboxOp extends infer O ? (O extends OutboxOp ? Omit<O, 'id' | 'queuedAt'> : never) : never;
export type FailedOp = OutboxOp & { error: string };
export type Outbox = { owner: string; pending: OutboxOp[]; failed: FailedOp[] };

const STORAGE_KEY = 'petproject.outbox.v1';
/** Temporary id given to queued creates so they show up (and can be removed) before reaching the server. */
export const PENDING_PREFIX = 'pending-';
export const isPending = (r: Resource): boolean => !!r.id?.startsWith(PENDING_PREFIX);

const empty = (owner: string): Outbox => ({ owner, pending: [], failed: [] });

export function readOutbox(owner: string): Outbox {
  try {
    const o = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Outbox | null;
    return o && o.owner === owner ? o : empty(owner);
  } catch {
    return empty(owner);
  }
}

const listeners = new Set<() => void>();
export function onOutboxChange(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

function save(o: Outbox): void {
  // If storage is full the write throws and the caller shows the error: never lose data silently.
  localStorage.setItem(STORAGE_KEY, JSON.stringify(o));
  listeners.forEach((f) => f());
}

export function clearOutbox(): void {
  localStorage.removeItem(STORAGE_KEY);
}

const newId = () => (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`);

/**
 * Network trouble, server down, rate limit or expired session: keep the item and retry later.
 * Anything else (validation, permission, version conflict) will not fix itself: report it.
 */
export function isRetryable(err: unknown): boolean {
  if (err instanceof TypeError) return true; // fetch failed (no network, Tailscale off, DNS)
  const outcome = (err as { outcome?: { issue?: { code?: string }[] } })?.outcome;
  const code = outcome?.issue?.[0]?.code;
  if (!code) return true; // non-FHIR response, e.g. a 502 page from the proxy
  return ['exception', 'transient', 'timeout', 'throttled', 'login', 'expired', 'unknown'].includes(code);
}

async function execute(medplum: MedplumClient, op: OutboxOp): Promise<void> {
  switch (op.kind) {
    case 'create':
      await medplum.createResourceIfNoneExist(op.resource, op.ifNoneExist);
      return;
    case 'vaccine': {
      const imm = await medplum.createResourceIfNoneExist(op.resource, op.ifNoneExist);
      if (op.nextDay) {
        const recKey = await recordKey(['proxima-dose', imm.id as string]);
        await medplum.createResourceIfNoneExist(newNextDoseRecommendation(imm, op.nextDay, recKey), `identifier=${SYS.record}|${recKey}`);
      }
      return;
    }
    case 'update': {
      const version = op.resource.meta?.versionId;
      await medplum.updateResource(op.resource, version ? { headers: { 'If-Match': `W/"${version}"` } } : undefined);
      return;
    }
  }
}

/**
 * Sends now if possible, otherwise queues. Returns 'sent' or 'queued'; throws only for errors that
 * retrying would not fix (shown to the user like before).
 */
export async function submit(medplum: MedplumClient, owner: string, op: NewOp): Promise<'sent' | 'queued'> {
  const box = readOutbox(owner);
  // Editing or removing something that is still queued: change the queued item instead.
  if (op.kind === 'update' && op.resource.id && isPending(op.resource)) {
    const queuedId = op.resource.id.slice(PENDING_PREFIX.length);
    const removed = (op.resource as { status?: string }).status === 'entered-in-error';
    const { id: _tmp, ...resource } = op.resource;
    box.pending = box.pending.flatMap((p) => (p.id !== queuedId ? [p] : removed ? [] : [{ ...p, resource } as OutboxOp]));
    save(box);
    return 'queued';
  }
  const full = { ...op, id: newId(), queuedAt: new Date().toISOString() } as OutboxOp;
  if (box.pending.length === 0) {
    try {
      await execute(medplum, full);
      return 'sent';
    } catch (err) {
      if (!isRetryable(err)) throw isConflict(err) ? new Error(t.outbox.conflict) : err;
    }
  }
  box.pending.push(full);
  save(box);
  return 'queued';
}

let flushing: Promise<number> | undefined;

/** Sends queued items in order. Stops at the first retryable failure. Returns how many were sent. */
export function flush(medplum: MedplumClient, owner: string): Promise<number> {
  flushing ??= (async () => {
    let sent = 0;
    try {
      for (;;) {
        const box = readOutbox(owner);
        const op = box.pending[0];
        if (!op) break;
        try {
          await execute(medplum, op);
          sent++;
          box.pending.shift();
        } catch (err) {
          if (isRetryable(err)) break;
          box.pending.shift();
          box.failed.push({ ...op, error: errorText(err) });
        }
        save(box);
      }
    } finally {
      flushing = undefined;
    }
    return sent;
  })();
  return flushing;
}

export function discardFailed(owner: string, id: string): void {
  const box = readOutbox(owner);
  box.failed = box.failed.filter((f) => f.id !== id);
  save(box);
}

/** The update was based on an older version (If-Match refused: 412 Precondition Failed). */
const isConflict = (err: unknown) => /precondition/i.test(rawErrorText(err));

const errorText = (err: unknown) => (isConflict(err) ? t.outbox.conflict : rawErrorText(err));

function rawErrorText(err: unknown): string {
  const outcome = (err as { outcome?: { issue?: { details?: { text?: string }; diagnostics?: string }[] } })?.outcome;
  const issue = outcome?.issue?.[0];
  return issue?.details?.text ?? issue?.diagnostics ?? (err instanceof Error ? err.message : String(err));
}

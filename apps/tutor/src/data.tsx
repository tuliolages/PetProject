/**
 * Data layer shared by the list and the pet record.
 *
 * Everything the app shows is loaded in a few bulk searches (not one per pet) and kept as a
 * snapshot in localStorage, so the app still opens and shows the last known data when the
 * server is unreachable. The snapshot belongs to one login and is wiped on sign-out.
 * Writes go through `submit` (outbox.ts): sent right away, or queued on the device and shown
 * on top of the snapshot until they reach the server.
 */
import type { MedplumClient } from '@medplum/core';
import type {
  AllergyIntolerance, Condition, Immunization, ImmunizationRecommendation, MedicationAdministration, MedicationStatement, Observation, Patient, RelatedPerson, Resource,
} from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react-hooks';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { BODY_WEIGHT, FOOD_INTAKE, newNextDoseRecommendation } from './fhir';
import { PENDING_PREFIX, discardFailed, flush, onOutboxChange, readOutbox, submit as submitOp, type FailedOp, type NewOp, type Outbox } from './outbox';

export type Snapshot = {
  owner: string; // profile reference of the login this data belongs to
  savedAt: string; // ISO timestamp
  pets: Patient[];
  weights: Observation[];
  vaccines: Immunization[];
  /** All MedicationStatements: parasite control and medications (split by category in petData). */
  parasiteControl: MedicationStatement[];
  recommendations: ImmunizationRecommendation[];
  doses: MedicationAdministration[];
  tests: Observation[];
  allergies: AllergyIntolerance[];
  conditions: Condition[];
  foodIntakes: Observation[];
  /** The owner's guardianship links (one per pet), so records can name the performer while offline. */
  guardians: RelatedPerson[];
};

type Status = 'loading' | 'online' | 'offline';
type DataState = {
  snapshot?: Snapshot;
  status: Status;
  error?: string;
  refresh: () => Promise<void>;
  /** Saves a record: sent now, or queued on the device when the server is unreachable. */
  submit: (op: NewOp) => Promise<'sent' | 'queued'>;
  pendingCount: number;
  failed: FailedOp[];
  syncNow: () => Promise<void>;
  discard: (id: string) => void;
};

const STORAGE_KEY = 'petproject.snapshot.v1';
const NOT_ERROR = { 'status:not': 'entered-in-error' };
const NO_CACHE = { cache: 'no-cache' as RequestCache };

export function readSnapshot(owner?: string): Snapshot | undefined {
  try {
    const s = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Snapshot | null;
    // Snapshots saved by older versions may lack newer fields.
    return s && (!owner || s.owner === owner) ? { ...s, foodIntakes: s.foodIntakes ?? [], recommendations: s.recommendations ?? [], doses: s.doses ?? [], guardians: s.guardians ?? [] } : undefined;
  } catch {
    return undefined;
  }
}

export function clearSnapshot(): void {
  localStorage.removeItem(STORAGE_KEY);
}

export const activeOwner = (medplum: MedplumClient): string | undefined => medplum.getActiveLogin()?.profile?.reference;

async function fetchSnapshot(medplum: MedplumClient, owner: string): Promise<Snapshot> {
  // Doses: only the recent ones matter on screen (last dose, pending dose).
  const since = new Date(Date.now() - 60 * 86_400_000).toISOString();
  const [pets, weights, vaccines, parasiteControl, tests, allergies, conditions, foodIntakes, recommendations, doses, guardians] = await Promise.all([
    medplum.searchResources('Patient', { _count: '500' }, NO_CACHE),
    medplum.searchResources('Observation', { code: BODY_WEIGHT, ...NOT_ERROR, _sort: '-date', _count: '1000' }, NO_CACHE),
    medplum.searchResources('Immunization', { ...NOT_ERROR, _sort: '-date', _count: '1000' }, NO_CACHE),
    medplum.searchResources('MedicationStatement', { ...NOT_ERROR, _sort: '-effective', _count: '1000' }, NO_CACHE),
    medplum.searchResources('Observation', { category: 'laboratory', ...NOT_ERROR, _sort: '-date', _count: '1000' }, NO_CACHE),
    medplum.searchResources('AllergyIntolerance', { _count: '500' }, NO_CACHE),
    medplum.searchResources('Condition', { _count: '500' }, NO_CACHE),
    medplum.searchResources('Observation', { code: FOOD_INTAKE, ...NOT_ERROR, _sort: '-date', _count: '1000' }, NO_CACHE),
    medplum.searchResources('ImmunizationRecommendation', { _count: '1000' }, NO_CACHE),
    medplum.searchResources('MedicationAdministration', { ...NOT_ERROR, 'effective-time': `ge${since}`, _sort: '-effective-time', _count: '1000' }, NO_CACHE),
    medplum.searchResources('RelatedPerson', { _count: '500' }, NO_CACHE),
  ]);
  return { owner, savedAt: new Date().toISOString(), pets, weights, vaccines, parasiteControl, tests, allergies, conditions, foodIntakes, recommendations, doses, guardians };
}

type ListKey = 'weights' | 'foodIntakes' | 'vaccines' | 'parasiteControl' | 'doses' | 'recommendations';

function listOf(r: Resource): ListKey | undefined {
  switch (r.resourceType) {
    case 'Observation': {
      const codes = (r.code?.coding ?? []).map((c) => `${c.system}|${c.code}`);
      return codes.includes(BODY_WEIGHT) ? 'weights' : codes.includes(FOOD_INTAKE) ? 'foodIntakes' : undefined;
    }
    case 'Immunization': return 'vaccines';
    case 'MedicationStatement': return 'parasiteControl';
    case 'MedicationAdministration': return 'doses';
    case 'ImmunizationRecommendation': return 'recommendations';
    default: return undefined;
  }
}

/** The snapshot as it will be once the queue is sent: queued creates on top (temporary ids), queued updates applied. */
export function withPending(s: Snapshot, box: Outbox): Snapshot {
  if (!box.pending.length) return s;
  const out = { ...s } as Snapshot;
  const lists = out as unknown as Record<ListKey, Resource[]>;
  const add = (r: Resource) => {
    const k = listOf(r);
    if (k) lists[k] = [r, ...lists[k]];
  };
  for (const op of box.pending) {
    if (op.kind === 'update') {
      const k = listOf(op.resource);
      if (!k) continue;
      const removed = (op.resource as { status?: string }).status === 'entered-in-error';
      lists[k] = lists[k].flatMap((r) => (r.id !== op.resource.id ? [r] : removed ? [] : [op.resource]));
      continue;
    }
    const resource = { ...op.resource, id: `${PENDING_PREFIX}${op.id}` } as Resource;
    add(resource);
    if (op.kind === 'vaccine' && op.nextDay) add(newNextDoseRecommendation(resource as Immunization, op.nextDay, ''));
  }
  return out;
}

const DataContext = createContext<DataState | undefined>(undefined);

export function DataProvider({ children }: { children: ReactNode }) {
  const medplum = useMedplum();
  const owner = activeOwner(medplum);
  const [snapshot, setSnapshot] = useState<Snapshot | undefined>(() => readSnapshot(owner));
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState<string>();
  const [box, setBox] = useState<Outbox | undefined>(() => (owner ? readOutbox(owner) : undefined));
  useEffect(() => (owner ? onOutboxChange(() => setBox(readOutbox(owner))) : undefined), [owner]);

  const refresh = useCallback(async () => {
    if (!owner) return;
    try {
      const fresh = await fetchSnapshot(medplum, owner);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
      } catch {
        // Storage full or blocked: keep working online without the offline copy.
      }
      setSnapshot(fresh);
      setStatus('online');
      setError(undefined);
    } catch (e) {
      setStatus('offline');
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [medplum, owner]);

  /** Sends the queue, then reloads (which also tells whether the server is reachable). */
  const syncNow = useCallback(async () => {
    if (!owner) return;
    await flush(medplum, owner);
    await refresh();
  }, [medplum, owner, refresh]);

  const submit = useCallback(async (op: NewOp) => {
    if (!owner) throw new Error('not signed in');
    const result = await submitOp(medplum, owner, op);
    if (result === 'sent') await refresh();
    return result;
  }, [medplum, owner, refresh]);

  const pendingCount = box?.pending.length ?? 0;

  useEffect(() => {
    void syncNow();
    const onOnline = () => void syncNow();
    const onVisible = () => document.visibilityState === 'visible' && void syncNow();
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [syncNow]);

  // While something is queued, retry every 30 s.
  useEffect(() => {
    if (!pendingCount) return;
    const timer = window.setInterval(() => void syncNow(), 30_000);
    return () => window.clearInterval(timer);
  }, [pendingCount, syncNow]);

  const view = useMemo(() => (snapshot && box ? withPending(snapshot, box) : snapshot), [snapshot, box]);
  const discard = useCallback((id: string) => owner && discardFailed(owner, id), [owner]);

  return (
    <DataContext.Provider value={{ snapshot: view, status, error, refresh, submit, pendingCount, failed: box?.failed ?? [], syncNow, discard }}>
      {children}
    </DataContext.Provider>
  );
}

export function useData(): DataState {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used inside DataProvider');
  return ctx;
}

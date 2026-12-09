/**
 * Data layer shared by the list and the pet record.
 *
 * Everything the app shows is loaded in a few bulk searches (not one per pet) and kept as a
 * snapshot in localStorage, so the app still opens and shows the last known data when the
 * server is unreachable. The snapshot belongs to one login and is wiped on sign-out.
 */
import type { MedplumClient } from '@medplum/core';
import type {
  AllergyIntolerance, Condition, Immunization, ImmunizationRecommendation, MedicationAdministration, MedicationStatement, Observation, Patient,
} from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react-hooks';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { BODY_WEIGHT, FOOD_INTAKE } from './fhir';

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
};

type Status = 'loading' | 'online' | 'offline';
type DataState = { snapshot?: Snapshot; status: Status; error?: string; refresh: () => Promise<void> };

const STORAGE_KEY = 'petproject.snapshot.v1';
const NOT_ERROR = { 'status:not': 'entered-in-error' };
const NO_CACHE = { cache: 'no-cache' as RequestCache };

export function readSnapshot(owner?: string): Snapshot | undefined {
  try {
    const s = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Snapshot | null;
    // Snapshots saved by older versions may lack newer fields.
    return s && (!owner || s.owner === owner) ? { ...s, foodIntakes: s.foodIntakes ?? [], recommendations: s.recommendations ?? [], doses: s.doses ?? [] } : undefined;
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
  const [pets, weights, vaccines, parasiteControl, tests, allergies, conditions, foodIntakes, recommendations, doses] = await Promise.all([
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
  ]);
  return { owner, savedAt: new Date().toISOString(), pets, weights, vaccines, parasiteControl, tests, allergies, conditions, foodIntakes, recommendations, doses };
}

const DataContext = createContext<DataState | undefined>(undefined);

export function DataProvider({ children }: { children: ReactNode }) {
  const medplum = useMedplum();
  const owner = activeOwner(medplum);
  const [snapshot, setSnapshot] = useState<Snapshot | undefined>(() => readSnapshot(owner));
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState<string>();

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

  useEffect(() => {
    refresh();
    const onOnline = () => refresh();
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [refresh]);

  return <DataContext.Provider value={{ snapshot, status, error, refresh }}>{children}</DataContext.Provider>;
}

export function useData(): DataState {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used inside DataProvider');
  return ctx;
}

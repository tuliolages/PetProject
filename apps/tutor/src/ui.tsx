import type { MedplumClient, ProfileResource } from '@medplum/core';
import type { Identifier, Patient, RelatedPerson, Resource } from '@medplum/fhirtypes';
import type { ReactNode } from 'react';
import { isPending } from './outbox';
import { readSnapshot } from './data';
import { SYS, originOf } from './fhir';
import { t } from './i18n';

export function OriginBadge({ resource }: { resource: Resource }) {
  const origin = originOf(resource);
  if (isPending(resource)) return <span className="badge pending" title={t.outbox.pendingHint}>{t.outbox.pendingBadge}</span>;
  return <span className={`badge ${origin}`}>{t.origin[origin]}</span>;
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

/** ADR 0003: one RelatedPerson per (owner, pet); its identifier is "<personId>.<petId>". Uses the offline copy first, so it works without the server. */
export async function findGuardian(medplum: MedplumClient, profile: ProfileResource | undefined, pet: Patient): Promise<RelatedPerson | undefined> {
  const snapshot = readSnapshot();
  const linkOf = (r?: { identifier?: Identifier[] }) => r?.identifier?.find((i: Identifier) => i.system === SYS.guardianship)?.value;
  // Offline the profile never loads: the login's profile is one of the cached guardianship links.
  const own = linkOf(profile) ?? linkOf(snapshot?.guardians.find((g) => `RelatedPerson/${g.id}` === snapshot.owner));
  const personId = own?.split('.')[0];
  if (!personId) return undefined;
  const value = `${personId}.${pet.id}`;
  const cached = snapshot?.guardians.find((g) => linkOf(g) === value);
  if (cached) return cached;
  return medplum.searchOne('RelatedPerson', { identifier: `${SYS.guardianship}|${personId}.${pet.id}` });
}

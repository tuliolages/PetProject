import type { MedplumClient, ProfileResource } from '@medplum/core';
import type { Identifier, Patient, RelatedPerson, Resource } from '@medplum/fhirtypes';
import type { ReactNode } from 'react';
import { SYS, originOf } from './fhir';
import { t } from './i18n';

export function OriginBadge({ resource }: { resource: Resource }) {
  const origin = originOf(resource);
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

/** ADR 0003: one RelatedPerson per (owner, pet); its identifier is "<personId>.<petId>". */
export async function findGuardian(medplum: MedplumClient, profile: ProfileResource | undefined, pet: Patient): Promise<RelatedPerson | undefined> {
  const own = profile?.identifier?.find((i: Identifier) => i.system === SYS.guardianship)?.value;
  const personId = own?.split('.')[0];
  if (!personId) return undefined;
  return medplum.searchOne('RelatedPerson', { identifier: `${SYS.guardianship}|${personId}.${pet.id}` });
}

import type { Patient } from '@medplum/fhirtypes';
import { petName } from '../fhir';
import { t } from '../i18n';
import { petPath } from '../nav';
import { FlowShell } from './FlowShell';

export const FLOW_KINDS = ['weight', 'food', 'medication', 'vaccine', 'parasite'] as const;
export type FlowKind = (typeof FLOW_KINDS)[number];

export function AddMenu({ pet }: { pet: Patient }) {
  return (
    <FlowShell title={t.add.title} subtitle={petName(pet)}>
      <ul className="menu">
        {FLOW_KINDS.map((kind) => (
          <li key={kind}>
            <a href={`#${petPath(pet.id as string, `/add/${kind}`)}`}>
              <span className="menu-icon" aria-hidden>{t.add.icons[kind]}</span>
              <span>{t.add.items[kind]}</span>
            </a>
          </li>
        ))}
      </ul>
    </FlowShell>
  );
}

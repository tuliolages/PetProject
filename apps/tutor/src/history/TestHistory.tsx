import { dated, formatDate, petName, timeAgo } from '../fhir';
import { t } from '../i18n';
import { conceptLabel, type PetData } from '../petData';
import { OriginBadge } from '../ui';

/** Every lab result (FIV/FeLV and future exams), newest first. */
export function TestHistory({ data }: { data: PetData }) {
  return (
    <div className="flow">
      <h1>{t.sections.tests}</h1>
      <p className="flow-subtitle">{petName(data.pet)}</p>
      <section className="card">
        {data.tests.length ? (
          <ul className="rows">
            {data.tests.map((o) => (
              <li key={o.id}>
                <span className="main">
                  {conceptLabel(o.code)}: <strong>{conceptLabel(o.valueCodeableConcept)}</strong>
                  <small>{o.effectiveDateTime ? `${formatDate(dated(o, 'effectiveDateTime'))} · ${timeAgo(dated(o, 'effectiveDateTime'))}` : t.sections.noDate}</small>
                </span>
                <OriginBadge resource={o} />
              </li>
            ))}
          </ul>
        ) : <p className="empty">{t.sections.noTests}</p>}
      </section>
    </div>
  );
}

import { useMemo, useState } from 'react';
import { attentionItems } from './attention';
import { useData } from './data';
import { formatDate, hoursAgo, petName } from './fhir';
import { t } from './i18n';
import { petPath } from './nav';

/** Phones show fewer items so the pet list stays near the top. */
const preview = () => (window.matchMedia('(min-width: 900px)').matches ? 8 : 3);

/** Home-screen summary of what needs action across all pets. */
export function AttentionCard() {
  const { snapshot } = useData();
  const [showAll, setShowAll] = useState(false);
  const items = useMemo(() => (snapshot ? attentionItems(snapshot) : []), [snapshot]);
  if (!items.length) return null;
  const overdue = items.filter((i) => i.kind === 'dose' || i.due.status === 'overdue').length;
  const shown = showAll ? items : items.slice(0, preview());
  return (
    <section className="card attention">
      <h2>{t.attention.title}</h2>
      <p className="hint">{t.attention.summary(overdue, items.length - overdue)}</p>
      <ul className="rows">
        {shown.map((i, n) => (
          <li key={n}>
            <a className="main attention-link" href={`#${petPath(i.pet.id as string)}`}>
              <span><strong>{petName(i.pet)}</strong> · {i.label}</span>
              {i.kind === 'dose' ? (
                <small className="due overdue">{t.medication.doseLate(hoursAgo(i.hoursSince))}</small>
              ) : (
                <small className={`due ${i.due.status}`}>
                  {i.due.status === 'overdue' ? t.care.overdue(formatDate(i.due.date)) : t.care.dueSoon(formatDate(i.due.date))}
                </small>
              )}
            </a>
          </li>
        ))}
      </ul>
      {items.length > preview() && !showAll && <button className="link" onClick={() => setShowAll(true)}>{t.history.seeAll(items.length)}</button>}
    </section>
  );
}

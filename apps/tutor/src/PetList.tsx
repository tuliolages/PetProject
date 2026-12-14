import type { Immunization, Observation, Patient } from '@medplum/fhirtypes';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Avatar } from './Avatar';
import { AttentionCard } from './AttentionCard';
import { keyTests } from './KeyStatus';
import { useData } from './data';
import { age, animalInfo, formatKg, formatShortDate, isDeceased, normalize, petName, sexLabel, testResult, weighInDate, weightKg } from './fhir';
import { t } from './i18n';

type Row = { pet: Patient; weight?: Observation; lastVaccine?: string; positives: string[] };
type SortBy = 'name' | 'age' | 'vaccine' | 'heaviest' | 'lightest';

/** Cards rendered per page; more are added as the list's end scrolls into view. */
const PAGE = 20;
/** Wide layout: two columns and a list box one viewport tall. Phones keep the normal page scroll. */
const WIDE = '(min-width: 900px)';

function useMedia(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setMatches(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}

/** Keeps the first item per key; inputs are sorted newest first, so this is the latest one. */
function latestBy<T>(items: T[], key: (x: T) => string | undefined): Map<string, T> {
  const map = new Map<string, T>();
  for (const item of items) {
    const k = key(item);
    if (k && !map.has(k)) map.set(k, item);
  }
  return map;
}

export function PetList() {
  const { snapshot, status, error } = useData();
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortBy>('name');
  const [limit, setLimit] = useState(PAGE);
  const scrollBox = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLLIElement>(null);
  const wide = useMedia(WIDE);

  const rows = useMemo<Row[] | undefined>(() => {
    if (!snapshot) return undefined;
    const weightByPet = latestBy(snapshot.weights, (o) => o.subject?.reference);
    const vaccineByPet = latestBy(snapshot.vaccines, (i: Immunization) => i.patient?.reference);
    // Deceased pets are hidden by default (filters to show them come later).
    return snapshot.pets.filter((pet) => !isDeceased(pet)).map((pet) => ({
      pet,
      weight: weightByPet.get(`Patient/${pet.id}`),
      lastVaccine: vaccineByPet.get(`Patient/${pet.id}`)?.occurrenceDateTime,
      // Latest FIV/FeLV result per pet; only positives are flagged on the list.
      positives: keyTests(snapshot.tests.filter((o) => o.subject?.reference === `Patient/${pet.id}`))
        .filter((k) => k.latest && testResult(k.latest) === 'positive').map((k) => k.short),
    }));
  }, [snapshot]);

  const visible = useMemo(() => {
    if (!rows) return [];
    const q = normalize(query);
    const filtered = q ? rows.filter((r) => normalize(petName(r.pet)).includes(q)) : rows;
    const byName = (a: Row, b: Row) => petName(a.pet).localeCompare(petName(b.pet), t.locale);
    const byWeight = (a: Row, b: Row, dir: 1 | -1) => {
      const ka = a.weight && weightKg(a.weight), kb = b.weight && weightKg(b.weight);
      if (ka === undefined || kb === undefined) return ka === kb ? 0 : ka === undefined ? 1 : -1;
      return dir * (ka - kb);
    };
    const compare: Record<SortBy, (a: Row, b: Row) => number> = {
      name: byName,
      age: (a, b) => (a.pet.birthDate ?? '9999').localeCompare(b.pet.birthDate ?? '9999') || byName(a, b),
      // Oldest vaccine first: pets that may need attention come to the top.
      vaccine: (a, b) => (a.lastVaccine ?? '0000').localeCompare(b.lastVaccine ?? '0000') || byName(a, b),
      // Latest weigh-in; pets never weighed go last in both directions.
      heaviest: (a, b) => byWeight(a, b, -1) || byName(a, b),
      lightest: (a, b) => byWeight(a, b, 1) || byName(a, b),
    };
    return [...filtered].sort(compare[sortBy]);
  }, [rows, query, sortBy]);

  // New search or order: back to the first page, at the top.
  useEffect(() => {
    setLimit(PAGE);
    scrollBox.current?.scrollTo({ top: 0 });
  }, [query, sortBy]);

  // Infinite scroll inside the list box.
  const hasMore = visible.length > limit;
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasMore) return;
    // Wide: the box scrolls. Phone: the page scrolls (root = viewport).
    const io = new IntersectionObserver(([entry]) => entry.isIntersecting && setLimit((n) => n + PAGE), { root: wide ? scrollBox.current : null, rootMargin: '300px' });
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, limit, wide]);

  if (!rows) {
    if (status === 'offline') return <p className="error">{t.petList.loadError(error ?? '')}</p>;
    return <div className="loading">{t.petList.loading}</div>;
  }

  return (
    <div className="home">
      <AttentionCard />
      <section className="home-list">
      <div className="search">
        <input type="search" placeholder={t.petList.search(rows.length)} value={query} onChange={(e) => setQuery(e.target.value)} aria-label={t.petList.searchLabel} />
        <select value={sortBy} onChange={(e) => setSortBy(e.target.value as SortBy)} aria-label={t.petList.sortLabel}>
          <option value="name">{t.petList.sortByName}</option>
          <option value="age">{t.petList.sortByAge}</option>
          <option value="vaccine">{t.petList.sortByVaccine}</option>
          <option value="heaviest">{t.petList.sortByHeaviest}</option>
          <option value="lightest">{t.petList.sortByLightest}</option>
        </select>
      </div>
      {!visible.length && <p className="empty">{t.petList.empty}</p>}
      <div className="list-scroll" ref={scrollBox}>
      <ul className="pet-list">
        {visible.slice(0, limit).map(({ pet, weight, positives }) => {
          const details = [animalInfo(pet).species, sexLabel(pet), age(pet.birthDate)].filter(Boolean).join(' · ');
          return (
            <li key={pet.id}>
              <a href={`#/pet/${pet.id}`} className="pet-card">
                <Avatar name={petName(pet)} />
                <span className="info">
                  <strong>
                    {petName(pet)}
                    {positives.map((p) => <span key={p} className="flag positive">{t.keyStatus.flag(p)}</span>)}
                  </strong>
                  <small>{details || '—'}</small>
                </span>
                {weight && (
                  <span className="list-weight">
                    {formatKg(weightKg(weight))}
                    <small>{formatShortDate(weighInDate(weight))}</small>
                  </span>
                )}
              </a>
            </li>
          );
        })}
        {hasMore && <li ref={sentinel} className="loading-more" aria-hidden>…</li>}
      </ul>
      </div>
      </section>
    </div>
  );
}

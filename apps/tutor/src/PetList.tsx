import type { Immunization, Observation, Patient } from '@medplum/fhirtypes';
import { useMemo, useState } from 'react';
import { Avatar } from './Avatar';
import { AttentionCard } from './AttentionCard';
import { useData } from './data';
import { age, animalInfo, formatKg, formatShortDate, normalize, petName, sexLabel, weighInDate, weightKg } from './fhir';
import { t } from './i18n';

type Row = { pet: Patient; weight?: Observation; lastVaccine?: string };
type SortBy = 'name' | 'age' | 'vaccine';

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

  const rows = useMemo<Row[] | undefined>(() => {
    if (!snapshot) return undefined;
    const weightByPet = latestBy(snapshot.weights, (o) => o.subject?.reference);
    const vaccineByPet = latestBy(snapshot.vaccines, (i: Immunization) => i.patient?.reference);
    return snapshot.pets.map((pet) => ({
      pet,
      weight: weightByPet.get(`Patient/${pet.id}`),
      lastVaccine: vaccineByPet.get(`Patient/${pet.id}`)?.occurrenceDateTime,
    }));
  }, [snapshot]);

  const visible = useMemo(() => {
    if (!rows) return [];
    const q = normalize(query);
    const filtered = q ? rows.filter((r) => normalize(petName(r.pet)).includes(q)) : rows;
    const byName = (a: Row, b: Row) => petName(a.pet).localeCompare(petName(b.pet), t.locale);
    const compare: Record<SortBy, (a: Row, b: Row) => number> = {
      name: byName,
      age: (a, b) => (a.pet.birthDate ?? '9999').localeCompare(b.pet.birthDate ?? '9999') || byName(a, b),
      // Oldest vaccine first: pets that may need attention come to the top.
      vaccine: (a, b) => (a.lastVaccine ?? '0000').localeCompare(b.lastVaccine ?? '0000') || byName(a, b),
    };
    return [...filtered].sort(compare[sortBy]);
  }, [rows, query, sortBy]);

  if (!rows) {
    if (status === 'offline') return <p className="error">{t.petList.loadError(error ?? '')}</p>;
    return <div className="loading">{t.petList.loading}</div>;
  }

  return (
    <>
      <AttentionCard />
      <div className="search">
        <input type="search" placeholder={t.petList.search(rows.length)} value={query} onChange={(e) => setQuery(e.target.value)} aria-label={t.petList.searchLabel} />
        <select value={sortBy} onChange={(e) => setSortBy(e.target.value as SortBy)} aria-label={t.petList.sortLabel}>
          <option value="name">{t.petList.sortByName}</option>
          <option value="age">{t.petList.sortByAge}</option>
          <option value="vaccine">{t.petList.sortByVaccine}</option>
        </select>
      </div>
      {!visible.length && <p className="empty">{t.petList.empty}</p>}
      <ul className="pet-list">
        {visible.map(({ pet, weight }) => {
          const details = [animalInfo(pet).species, sexLabel(pet), age(pet.birthDate)].filter(Boolean).join(' · ');
          return (
            <li key={pet.id}>
              <a href={`#/pet/${pet.id}`} className="pet-card">
                <Avatar name={petName(pet)} />
                <span className="info">
                  <strong>{petName(pet)}</strong>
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
      </ul>
    </>
  );
}

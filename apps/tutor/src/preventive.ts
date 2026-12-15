/**
 * Preventive-care catalog. MIRRORS infra/medplum/src/catalog.ts (codes are stored data: never rename).
 * Draft; needs review by a veterinarian (docs/catalogo-cuidados-preventivos.md).
 */
export type Species = 'cat' | 'dog';
export type CareCategory = 'vaccine' | 'test' | 'parasite';
export type CareItem = { code: string; display: string; category: CareCategory; species: Species[] };

export const CARE_ITEMS: CareItem[] = [
  { code: 'antirrabica', display: 'Antirrábica', category: 'vaccine', species: ['cat', 'dog'] },
  { code: 'v3-felina', display: 'V3 felina', category: 'vaccine', species: ['cat'] },
  { code: 'v4-felina', display: 'V4 felina', category: 'vaccine', species: ['cat'] },
  { code: 'v5-felina', display: 'V5 felina', category: 'vaccine', species: ['cat'] },
  { code: 'felv', display: 'FeLV (vacina)', category: 'vaccine', species: ['cat'] },
  { code: 'v8-canina', display: 'V8 canina', category: 'vaccine', species: ['dog'] },
  { code: 'v10-canina', display: 'V10 canina', category: 'vaccine', species: ['dog'] },
  { code: 'gripe-canina', display: 'Gripe canina', category: 'vaccine', species: ['dog'] },
  { code: 'giardia', display: 'Giárdia (vacina)', category: 'vaccine', species: ['dog'] },
  { code: 'teste-fiv', display: 'Teste FIV', category: 'test', species: ['cat'] },
  { code: 'teste-felv', display: 'Teste FeLV', category: 'test', species: ['cat'] },
  { code: 'vermifugo', display: 'Vermífugo', category: 'parasite', species: ['cat', 'dog'] },
  { code: 'antipulgas', display: 'Antipulgas', category: 'parasite', species: ['cat', 'dog'] },
  { code: 'anticarrapatos', display: 'Anticarrapatos', category: 'parasite', species: ['cat', 'dog'] },
];

/** SNOMED species codes used on Patient (patient-animal extension) [verificar]. */
export const SPECIES_SNOMED: Record<string, Species> = { '448169003': 'cat', '448771007': 'dog' };

export const careItems = (category: CareCategory, species?: Species): CareItem[] =>
  CARE_ITEMS.filter((i) => i.category === category && (!species || i.species.includes(species)));

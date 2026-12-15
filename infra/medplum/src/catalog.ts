/**
 * Minimal catalog for Phase 1 (covers the current spreadsheet). The full catalog is in
 * docs/catalogo-cuidados-preventivos.md and NEEDS review by a veterinarian.
 *
 * Codes, category values ('vacina', 'teste', 'antiparasitario') and species values ('gato', 'cao')
 * are stored data in the CodeSystem: do not translate them.
 */
import type { CodeableConcept, CodeSystem } from '@medplum/fhirtypes';
import { SNOMED, SYS } from './config.ts';

type Item = { code: string; display: string; category: 'vacina' | 'teste' | 'antiparasitario'; species: string[] };

export const ITEMS: Item[] = [
  { code: 'antirrabica', display: 'Antirrábica', category: 'vacina', species: ['gato', 'cao'] },
  { code: 'v3-felina', display: 'V3 felina', category: 'vacina', species: ['gato'] },
  { code: 'v4-felina', display: 'V4 felina', category: 'vacina', species: ['gato'] },
  { code: 'v5-felina', display: 'V5 felina', category: 'vacina', species: ['gato'] },
  { code: 'felv', display: 'FeLV (vacina)', category: 'vacina', species: ['gato'] },
  { code: 'v8-canina', display: 'V8 canina', category: 'vacina', species: ['cao'] },
  { code: 'v10-canina', display: 'V10 canina', category: 'vacina', species: ['cao'] },
  { code: 'gripe-canina', display: 'Gripe canina', category: 'vacina', species: ['cao'] },
  { code: 'giardia', display: 'Giárdia (vacina)', category: 'vacina', species: ['cao'] },
  { code: 'teste-fiv', display: 'Teste FIV', category: 'teste', species: ['gato'] },
  { code: 'teste-felv', display: 'Teste FeLV', category: 'teste', species: ['gato'] },
  { code: 'vermifugo', display: 'Vermífugo', category: 'antiparasitario', species: ['gato', 'cao'] },
  { code: 'antipulgas', display: 'Antipulgas', category: 'antiparasitario', species: ['gato', 'cao'] },
  { code: 'anticarrapatos', display: 'Anticarrapatos', category: 'antiparasitario', species: ['gato', 'cao'] },
];

export function concept(code: string, text?: string): CodeableConcept {
  const item = ITEMS.find((i) => i.code === code);
  if (!item) throw new Error(`Item fora do catálogo: ${code}`);
  return { coding: [{ system: SYS.catalog, code, display: item.display }], text: text ?? item.display };
}

/** Keyed by the --especie CLI value ('gato' | 'cao'). */
export const SPECIES: Record<string, CodeableConcept> = {
  // SNOMED species codes [verificar com o release VetSCT/SNOMED usado]
  gato: { coding: [{ system: SNOMED, code: '448169003', display: 'Felis catus' }], text: 'Gato' },
  cao: { coding: [{ system: SNOMED, code: '448771007', display: 'Canis lupus familiaris' }], text: 'Cão' },
};

export type TestResult = 'positive' | 'negative';

export const RESULT: Record<TestResult, CodeableConcept> = {
  positive: { coding: [{ system: SNOMED, code: '10828004', display: 'Positive' }], text: 'Positivo' },
  negative: { coding: [{ system: SNOMED, code: '260385009', display: 'Negative' }], text: 'Negativo' },
};

export function codeSystem(): CodeSystem {
  return {
    resourceType: 'CodeSystem',
    url: SYS.catalog,
    name: 'PetPreventiveCare',
    title: 'Catálogo de cuidados preventivos (rascunho)',
    status: 'draft',
    content: 'complete',
    concept: ITEMS.map((i) => ({
      code: i.code,
      display: i.display,
      property: [
        { code: 'categoria', valueString: i.category },
        ...i.species.map((e) => ({ code: 'especie', valueString: e })),
      ],
    })),
    property: [
      { code: 'categoria', type: 'string' },
      { code: 'especie', type: 'string' },
    ],
  } as CodeSystem;
}

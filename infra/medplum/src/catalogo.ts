/**
 * Catálogo mínimo para a Fase 1 (cobre a planilha atual). O catálogo completo está em
 * docs/catalogo-cuidados-preventivos.md e PRECISA de revisão por veterinário.
 */
import type { CodeableConcept, CodeSystem } from '@medplum/fhirtypes';
import { SNOMED, SYS } from './config.ts';

type Item = { code: string; display: string; categoria: 'vacina' | 'teste' | 'antiparasitario'; especies: string[] };

export const ITENS: Item[] = [
  { code: 'antirrabica', display: 'Antirrábica', categoria: 'vacina', especies: ['gato', 'cao'] },
  { code: 'v3-felina', display: 'V3 felina', categoria: 'vacina', especies: ['gato'] },
  { code: 'v4-felina', display: 'V4 felina', categoria: 'vacina', especies: ['gato'] },
  { code: 'v5-felina', display: 'V5 felina', categoria: 'vacina', especies: ['gato'] },
  { code: 'felv', display: 'FeLV (vacina)', categoria: 'vacina', especies: ['gato'] },
  { code: 'v8-canina', display: 'V8 canina', categoria: 'vacina', especies: ['cao'] },
  { code: 'v10-canina', display: 'V10 canina', categoria: 'vacina', especies: ['cao'] },
  { code: 'gripe-canina', display: 'Gripe canina', categoria: 'vacina', especies: ['cao'] },
  { code: 'giardia', display: 'Giárdia (vacina)', categoria: 'vacina', especies: ['cao'] },
  { code: 'teste-fiv', display: 'Teste FIV', categoria: 'teste', especies: ['gato'] },
  { code: 'teste-felv', display: 'Teste FeLV', categoria: 'teste', especies: ['gato'] },
  { code: 'vermifugo', display: 'Vermífugo', categoria: 'antiparasitario', especies: ['gato', 'cao'] },
  { code: 'antipulgas', display: 'Antipulgas / carrapatos', categoria: 'antiparasitario', especies: ['gato', 'cao'] },
];

export function conceito(code: string, texto?: string): CodeableConcept {
  const item = ITENS.find((i) => i.code === code);
  if (!item) throw new Error(`Item fora do catálogo: ${code}`);
  return { coding: [{ system: SYS.catalogo, code, display: item.display }], text: texto ?? item.display };
}

export const ESPECIES: Record<string, CodeableConcept> = {
  // códigos SNOMED de espécie [verificar com o release VetSCT/SNOMED usado]
  gato: { coding: [{ system: SNOMED, code: '448169003', display: 'Felis catus' }], text: 'Gato' },
  cao: { coding: [{ system: SNOMED, code: '448771007', display: 'Canis lupus familiaris' }], text: 'Cão' },
};

export const RESULTADO: Record<'positivo' | 'negativo', CodeableConcept> = {
  positivo: { coding: [{ system: SNOMED, code: '10828004', display: 'Positive' }], text: 'Positivo' },
  negativo: { coding: [{ system: SNOMED, code: '260385009', display: 'Negative' }], text: 'Negativo' },
};

export function codeSystem(): CodeSystem {
  return {
    resourceType: 'CodeSystem',
    url: SYS.catalogo,
    name: 'PetPreventiveCare',
    title: 'Catálogo de cuidados preventivos (rascunho)',
    status: 'draft',
    content: 'complete',
    concept: ITENS.map((i) => ({
      code: i.code,
      display: i.display,
      property: [
        { code: 'categoria', valueString: i.categoria },
        ...i.especies.map((e) => ({ code: 'especie', valueString: e })),
      ],
    })),
    property: [
      { code: 'categoria', type: 'string' },
      { code: 'especie', type: 'string' },
    ],
  } as CodeSystem;
}

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Immunization } from '@medplum/fhirtypes';
import { SYS } from './config.ts';
import { nextDoseKey, recommendationFor } from './migrate-next-dose.ts';

const imm: Immunization = {
  resourceType: 'Immunization',
  id: 'imm-1',
  meta: { tag: [{ system: SYS.source, code: 'owner-reported' }, { system: SYS.channel, code: 'app' }, { system: 'other', code: 'x' }] },
  status: 'completed',
  patient: { reference: 'Patient/p1' },
  vaccineCode: { coding: [{ system: SYS.catalog, code: 'v4' }] },
  occurrenceDateTime: '2026-03-01T12:00:00-03:00',
  primarySource: false,
};

test('recommendation mirrors the immunization and keeps the precision', () => {
  const precision = { url: SYS.datePrecision, valueCode: 'day' };
  const ir = recommendationFor(imm, { url: SYS.nextDoseDue, valueDateTime: '2027-03-01T12:00:00-03:00', _valueDateTime: { extension: [precision] } }, 'NOW');
  assert.deepEqual(ir.meta?.tag?.map((t) => t.code), ['owner-reported', 'app']);
  assert.equal(ir.identifier?.[0].value, nextDoseKey('imm-1'));
  assert.equal(ir.patient.reference, 'Patient/p1');
  const r = ir.recommendation[0];
  assert.equal(r.vaccineCode?.[0].coding?.[0].code, 'v4');
  assert.equal(r.forecastStatus.coding?.[0].code, 'due');
  assert.equal(r.dateCriterion?.[0].code.coding?.[0].code, '30980-7');
  assert.equal(r.dateCriterion?.[0].value, '2027-03-01T12:00:00-03:00');
  assert.deepEqual((r.dateCriterion?.[0] as { _value?: unknown })._value, { extension: [precision] });
  assert.equal(r.supportingImmunization?.[0].reference, 'Immunization/imm-1');
});

test('exact next dose has no precision element', () => {
  const ir = recommendationFor(imm, { url: SYS.nextDoseDue, valueDateTime: '2027-03-01T09:30:00-03:00' }, 'NOW');
  assert.equal('_value' in (ir.recommendation[0].dateCriterion?.[0] ?? {}), false);
});

/**
 * Date convention (shared with apps/tutor):
 * - Every stored dateTime is a full timestamp `YYYY-MM-DDTHH:mm:ss±HH:MM`, even when parts are unknown.
 * - Unknown parts are filled: month → 01, day → 01, time → 12:00:00.
 * - When the source was partial, the element carries a FHIR primitive extension
 *   (`_effectiveDateTime: { extension: [{ url: SYS.datePrecision, valueCode: 'year'|'month'|'day' }] }`).
 *   No extension = exact (to the minute).
 * - Exception: Patient.birthDate is a FHIR `date` by spec and stays partial.
 */
import type { Element, Extension } from '@medplum/fhirtypes';
import { SYS } from './config.ts';

export type Precision = 'year' | 'month' | 'day';
/** America/Sao_Paulo (no DST since 2019). */
export const OFFSET = '-03:00';
const OFFSET_MINUTES = -180;
const FILL_TIME = '12:00:00';

const PRECISION_BY_LENGTH: Record<number, Precision> = { 4: 'year', 7: 'month', 10: 'day' };

/** Converts a partial FHIR date (YYYY, YYYY-MM, YYYY-MM-DD) to a timestamp + its precision. Full timestamps pass through. */
export function toTimestamp(value: string): { value: string; precision?: Precision } {
  const precision = PRECISION_BY_LENGTH[value.length];
  if (!precision) return { value };
  const [y, m = '01', d = '01'] = value.split('-');
  return { value: `${y}-${m}-${d}T${FILL_TIME}${OFFSET}`, precision };
}

export const precisionElement = (precision: Precision): Element => ({
  extension: [{ url: SYS.datePrecision, valueCode: precision } as Extension],
});

/**
 * Returns `{ [field]: timestamp, [_field]: precision extension }` for spreading into a resource.
 * Example: `...stamp('effectiveDateTime', '2021-07')`.
 */
export function stamp<F extends string>(field: F, partialOrFull: string): Record<string, unknown> {
  const t = toTimestamp(partialOrFull);
  return { [field]: t.value, ...(t.precision ? { [`_${field}`]: precisionElement(t.precision) } : {}) };
}

/** Reads the precision of a dateTime element from its `_field` sibling. Undefined = exact. */
export function precisionOf(resource: object, field: string): Precision | undefined {
  const el = (resource as Record<string, Element | undefined>)[`_${field}`];
  return el?.extension?.find((e) => e.url === SYS.datePrecision)?.valueCode as Precision | undefined;
}

/** Now in São Paulo time, truncated to the minute: `YYYY-MM-DDTHH:mm:00-03:00`. */
export function nowTimestamp(now = new Date()): string {
  const local = new Date(now.getTime() + OFFSET_MINUTES * 60_000);
  return `${local.toISOString().slice(0, 16)}:00${OFFSET}`;
}

/** Today's date in São Paulo time (YYYY-MM-DD). */
export const todaySaoPaulo = (now = new Date()): string => nowTimestamp(now).slice(0, 10);

/** Key form of an exact timestamp: truncated to the minute, keeping the offset (e.g. 2026-12-09T14:05-03:00). */
export const minuteKey = (timestamp: string): string => `${timestamp.slice(0, 16)}${timestamp.slice(19)}`;

/** Brazilian display respecting precision: year → AAAA, month → MM/AAAA, day/exact → DD/MM/AAAA (time never shown). */
export function formatDateBR(value?: string, precision?: Precision): string {
  if (!value) return '—';
  const [y, m, d] = value.slice(0, 10).split('-');
  const p = precision ?? PRECISION_BY_LENGTH[value.length];
  if (p === 'year' || !m) return y;
  if (p === 'month' || !d) return `${m}/${y}`;
  return `${d}/${m}/${y}`;
}

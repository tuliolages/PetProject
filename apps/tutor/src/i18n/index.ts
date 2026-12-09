import { ptBR, type Messages } from './pt-BR';

/**
 * Minimal typed i18n: labels are accessed as properties (t.weight.save), so a missing key is a
 * compile error. To add a locale, create a file exporting a `Messages` object and register it here.
 */
const locales: Record<string, Messages> = { 'pt-BR': ptBR };
const DEFAULT = 'pt-BR';

function pick(): Messages {
  for (const lang of navigator.languages ?? [navigator.language]) {
    if (locales[lang]) return locales[lang];
    const base = Object.keys(locales).find((k) => k.split('-')[0] === lang.split('-')[0]);
    if (base) return locales[base];
  }
  return locales[DEFAULT];
}

export const t: Messages = pick();
document.documentElement.lang = t.locale;

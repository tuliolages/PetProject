/** Hash navigation and a one-shot "flash" message shown on the next screen (e.g. "Registrado."). */
let flash: string | undefined;

export function go(path: string, message?: string): void {
  flash = message;
  window.location.hash = path;
}

export function takeFlash(): string | undefined {
  const m = flash;
  flash = undefined;
  return m;
}

export const petPath = (id: string, sub = '') => `/pet/${id}${sub}`;

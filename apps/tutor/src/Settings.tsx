import { useState } from 'react';
import { t } from './i18n';
import { THEMES, getTheme, setTheme, type Theme } from './theme';

export function Settings() {
  const [theme, setThemeState] = useState<Theme>(getTheme);
  const choose = (value: Theme) => {
    setThemeState(value);
    setTheme(value);
  };
  return (
    <div className="flow">
      <h1>{t.settings.title}</h1>
      <section className="card">
        <fieldset className="options">
          <legend>{t.settings.theme}</legend>
          {THEMES.map((value) => (
            <label key={value} className="option">
              <input type="radio" name="theme" value={value} checked={theme === value} onChange={() => choose(value)} />
              <span>
                {t.settings.themes[value]}
                {value === 'system' && <small>{t.settings.systemHint}</small>}
              </span>
            </label>
          ))}
        </fieldset>
        <p className="hint">{t.settings.deviceOnly}</p>
      </section>
    </div>
  );
}

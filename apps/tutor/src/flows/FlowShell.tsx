import type { ReactNode } from 'react';
import { useData } from '../data';
import { t } from '../i18n';

/** Frame for a data-entry flow: title, and a read-only notice instead of the form when offline. */
export function FlowShell({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  const { status } = useData();
  return (
    <div className="flow">
      <h1>{title}</h1>
      {subtitle && <p className="flow-subtitle">{subtitle}</p>}
      {status === 'offline' ? <p className="hint">{t.offline.readOnly}</p> : children}
    </div>
  );
}

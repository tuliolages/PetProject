import { useMedplumContext } from '@medplum/react-hooks';
import { useEffect, useState } from 'react';
import { DataProvider, activeOwner, clearSnapshot, readSnapshot, useData } from './data';
import { clearOutbox, readOutbox } from './outbox';
import { t } from './i18n';
import { PetList } from './PetList';
import { PetRecord } from './PetRecord';
import { Settings } from './Settings';
import { AddMenu, FLOW_KINDS, type FlowKind } from './flows/AddMenu';
import { CareForm } from './flows/CareForm';
import { FoodForm } from './flows/FoodForm';
import { MedicationForm } from './flows/MedicationForm';
import { WeightForm } from './flows/WeightForm';
import { FoodHistory } from './history/FoodHistory';
import { TestHistory } from './history/TestHistory';
import { WeightHistory } from './history/WeightHistory';
import { petPath } from './nav';
import { usePetData } from './petData';
import { SignIn } from './SignIn';

/** Hash routes (#/ and #/pet/<id>) work on any static server. */
function useRoute(): string {
  const [route, setRoute] = useState(window.location.hash.slice(1) || '/');
  useEffect(() => {
    const onChange = () => { setRoute(window.location.hash.slice(1) || '/'); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

export function App() {
  const { medplum, profile, loading } = useMedplumContext();
  const owner = activeOwner(medplum);
  // With the server unreachable the client never finishes loading the profile. If this login has
  // an offline copy, open the app anyway; the data layer shows it as offline.
  const canOpen = !!profile || (!!owner && !!readSnapshot(owner));
  if (!canOpen) return loading && owner ? <div className="loading">{t.app.loading}</div> : <SignIn />;

  async function signOut() {
    const pending = owner ? readOutbox(owner).pending.length : 0;
    if (pending && !window.confirm(t.outbox.signOutConfirm(pending))) return;
    clearSnapshot();
    clearOutbox();
    await medplum.signOut().catch(() => undefined);
    window.location.hash = '/';
    window.location.reload();
  }

  return (
    <DataProvider>
      <Shell onSignOut={signOut} />
    </DataProvider>
  );
}

type Route =
  | { page: 'list' }
  | { page: 'settings' }
  | { page: 'record' | 'add'; petId: string }
  | { page: 'flow'; petId: string; kind: FlowKind }
  | { page: 'history'; petId: string; kind: 'weight' | 'food' | 'tests' };

function parseRoute(route: string): Route {
  if (route === '/settings') return { page: 'settings' };
  const m = route.match(/^\/pet\/([\w-]+)(?:\/(add|history)(?:\/([\w-]+))?)?$/);
  if (!m) return { page: 'list' };
  const [, petId, section, kind] = m;
  if (section === 'add' && kind && (FLOW_KINDS as readonly string[]).includes(kind)) return { page: 'flow', petId, kind: kind as FlowKind };
  if (section === 'add') return { page: 'add', petId };
  if (section === 'history' && (kind === 'weight' || kind === 'food' || kind === 'tests')) return { page: 'history', petId, kind };
  return { page: 'record', petId };
}

function Shell({ onSignOut }: { onSignOut: () => void }) {
  const route = parseRoute(useRoute());
  // Back goes one level up: sub-screens return to the pet record, the record returns to the list.
  const back = route.page === 'list' ? undefined : route.page === 'record' || route.page === 'settings' ? '/' : petPath(route.petId);
  return (
    <>
      <header className="top-bar">
        {back ? <a href={`#${back}`} className="back" aria-label={t.app.backLabel}>{route.page === 'record' || route.page === 'settings' ? t.app.back : t.app.backToPet}</a> : <span className="brand">{t.app.title}</span>}
        <span className="top-actions">
          {route.page !== 'settings' && <a href="#/settings" className="gear" aria-label={t.settings.title} title={t.settings.title}>⚙︎</a>}
          <button className="link" onClick={onSignOut}>{t.app.signOut}</button>
        </span>
      </header>
      <OfflineBanner />
      <OutboxBanner />
      <main>{route.page === 'list' ? <PetList /> : route.page === 'settings' ? <Settings /> : <PetPage route={route} />}</main>
      <footer className="version">{t.app.version(__APP_VERSION__, __GIT_SHA__)}</footer>
    </>
  );
}

function PetPage({ route }: { route: Exclude<Route, { page: 'list' | 'settings' }> }) {
  const { data, loading } = usePetData(route.petId);
  if (!data) return loading ? <div className="loading">{t.pet.loading}</div> : <p className="empty">{t.pet.notFound}</p>;
  switch (route.page) {
    case 'record': return <PetRecord data={data} />;
    case 'add': return <AddMenu pet={data.pet} />;
    case 'history':
      if (route.kind === 'weight') return <WeightHistory data={data} />;
      return route.kind === 'food' ? <FoodHistory data={data} /> : <TestHistory data={data} />;
    case 'flow':
      if (route.kind === 'weight') return <WeightForm pet={data.pet} />;
      if (route.kind === 'food') return <FoodForm pet={data.pet} />;
      if (route.kind === 'medication') return <MedicationForm pet={data.pet} />;
      return <CareForm pet={data.pet} kind={route.kind} />;
  }
}

/** Queued records waiting for the server, and the ones it refused. */
function OutboxBanner() {
  const { pendingCount, failed, syncNow, discard } = useData();
  const [sending, setSending] = useState(false);
  if (!pendingCount && !failed.length) return null;
  return (
    <>
      {pendingCount > 0 && (
        <div className="offline-banner" role="status">
          <span>{t.outbox.pending(pendingCount)}</span>
          <button className="link" disabled={sending} onClick={() => { setSending(true); syncNow().finally(() => setSending(false)); }}>
            {sending ? t.outbox.sending : t.outbox.sendNow}
          </button>
        </div>
      )}
      {failed.map((f) => (
        <div key={f.id} className="offline-banner failed" role="alert">
          <span>{t.outbox.failed(f.error)}</span>
          <button className="link" onClick={() => window.confirm(t.outbox.discardConfirm) && discard(f.id)}>{t.outbox.discard}</button>
        </div>
      ))}
    </>
  );
}

function OfflineBanner() {
  const { status, snapshot, refresh } = useData();
  const [retrying, setRetrying] = useState(false);
  if (status !== 'offline') return null;
  const when = snapshot ? new Date(snapshot.savedAt).toLocaleString(t.locale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : undefined;
  return (
    <div className="offline-banner" role="status">
      <span>{when ? t.offline.showingCopy(when) : t.offline.noCopy}</span>
      <button className="link" disabled={retrying} onClick={() => { setRetrying(true); refresh().finally(() => setRetrying(false)); }}>
        {retrying ? t.offline.retrying : t.offline.retry}
      </button>
    </div>
  );
}

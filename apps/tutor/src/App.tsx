import { useMedplumContext } from '@medplum/react-hooks';
import { useEffect, useState } from 'react';
import { DataProvider, activeOwner, clearSnapshot, readSnapshot, useData } from './data';
import { t } from './i18n';
import { PetList } from './PetList';
import { PetRecord } from './PetRecord';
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
    clearSnapshot();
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

function Shell({ onSignOut }: { onSignOut: () => void }) {
  const route = useRoute();
  const petId = route.match(/^\/pet\/([\w-]+)$/)?.[1];
  return (
    <>
      <header className="top-bar">
        {petId ? <a href="#/" className="back" aria-label={t.app.backLabel}>{t.app.back}</a> : <span className="brand">{t.app.title}</span>}
        <button className="link" onClick={onSignOut}>{t.app.signOut}</button>
      </header>
      <OfflineBanner />
      <main>{petId ? <PetRecord id={petId} /> : <PetList />}</main>
      <footer className="version">{t.app.version(__APP_VERSION__, __GIT_SHA__)}</footer>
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

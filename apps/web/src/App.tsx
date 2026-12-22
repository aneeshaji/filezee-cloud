import { Navigate, Outlet, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { Images, Loader2, RefreshCw } from 'lucide-react';
import { useMe } from './lib/auth';
import { AppShell } from './components/AppShell';
import { AlbumsPage } from './pages/AlbumsPage';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { LibraryPage } from './pages/LibraryPage';
import { MapPage } from './pages/MapPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PeoplePage } from './pages/PeoplePage';
import { SettingsPage } from './pages/SettingsPage';
import { SharePage } from './pages/SharePage';
import { SharesPage } from './pages/SharesPage';
import { TrashPage } from './pages/TrashPage';

function Splash({ label = 'Opening your library…' }: { label?: string }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-zinc-950 text-zinc-100">
      <div className="flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-fuchsia-500 shadow-xl shadow-indigo-950/60">
        <Images className="size-7 text-white" />
      </div>
      <div className="flex items-center gap-2 text-sm text-zinc-400">
        <Loader2 className="size-4 animate-spin text-indigo-400" />
        {label}
      </div>
    </div>
  );
}

/** Guards every owner route: waits for the session check, then redirects visitors to sign in. */
function RequireAuth() {
  const me = useMe();
  const location = useLocation();

  if (me.isLoading) return <Splash />;
  if (me.isError) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-zinc-950 px-4 text-center text-zinc-100">
        <div className="text-sm text-red-300">{(me.error as Error).message || 'Could not reach the server.'}</div>
        <button type="button" className="btn btn-secondary" onClick={() => void me.refetch()}>
          <RefreshCw className="size-4" /> Try again
        </button>
      </div>
    );
  }
  if (!me.data?.user) {
    const isRoot = location.pathname === '/' && !location.search;
    return (
      <Navigate
        to="/login"
        replace
        state={isRoot ? undefined : { from: `${location.pathname}${location.search}` }}
      />
    );
  }
  return <Outlet />;
}

function AlbumDetailRoute() {
  const { albumId } = useParams<{ albumId: string }>();
  return <LibraryPage title="Album" albumId={albumId} />;
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<AuthPage mode="login" />} />
      <Route path="/register" element={<AuthPage mode="register" />} />
      <Route path="/s/:token" element={<SharePage />} />

      <Route element={<RequireAuth />}>
        <Route element={<AppShell />}>
          <Route index element={<LibraryPage title="All files" />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="photos" element={<LibraryPage title="Photos" preset={{ kind: 'image' }} />} />
          <Route path="videos" element={<LibraryPage title="Videos" preset={{ kind: 'video' }} />} />
          <Route path="favorites" element={<LibraryPage title="Favorites" preset={{ favorite: true }} />} />
          <Route path="albums" element={<AlbumsPage />} />
          <Route path="albums/:albumId" element={<AlbumDetailRoute />} />
          <Route path="people" element={<PeoplePage />} />
          <Route path="map" element={<MapPage />} />
          <Route path="shares" element={<SharesPage />} />
          <Route path="trash" element={<TrashPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

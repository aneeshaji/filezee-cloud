import { useEffect, useRef, useState, type DragEvent } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Film,
  Folder,
  Heart,
  Image as ImageIcon,
  Images,
  LayoutDashboard,
  Link2,
  LogOut,
  Map as MapIcon,
  Menu,
  Settings,
  Trash2,
  UploadCloud,
  Users,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import { api, setAuthToken } from '../lib/api';
import { useMe } from '../lib/auth';
import { initials } from '../lib/format';
import type { Bootstrap } from '../lib/types';
import { UploadProvider, useUpload } from './Uploader';

const NAV_MAIN = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/', label: 'Library', icon: Images, end: true },
  { to: '/photos', label: 'Photos', icon: ImageIcon },
  { to: '/videos', label: 'Videos', icon: Film },
  { to: '/favorites', label: 'Favorites', icon: Heart },
];

const NAV_ORGANIZE = [
  { to: '/albums', label: 'Albums', icon: Folder },
  { to: '/map', label: 'Map', icon: MapIcon },
];

const NAV_MANAGE = [
  { to: '/users', label: 'Users', icon: Users },
  { to: '/shares', label: 'Shared links', icon: Link2 },
  { to: '/trash', label: 'Trash', icon: Trash2 },
];

function NavItem({ to, label, icon: Icon, end, onNavigate }: { to: string; label: string; icon: any; end?: boolean; onNavigate?: () => void }) {
  return (
    <NavLink
      to={to}
      end={end}
      onClick={onNavigate}
      className={({ isActive }) =>
        clsx(
          'group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
          isActive ? 'bg-indigo-500/15 text-indigo-300' : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-100',
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon className={clsx('size-[18px] shrink-0', isActive ? 'text-indigo-400' : 'text-zinc-500 group-hover:text-zinc-300')} />
          <span>{label}</span>
        </>
      )}
    </NavLink>
  );
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { openPicker, isUploading } = useUpload();
  const me = useMe().data?.user;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [loggingOut, setLoggingOut] = useState(false);
  const bootstrap = useQuery({
    queryKey: ['bootstrap'],
    queryFn: () => api<Bootstrap>('/api/auth/bootstrap'),
    staleTime: 60_000,
  });
  const appName = bootstrap.data?.appName?.trim() || 'Filezee';
  useEffect(() => {
    document.title = appName;
  }, [appName]);

  const logout = async () => {
    setLoggingOut(true);
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } finally {
      setAuthToken(null);
      queryClient.clear();
      navigate('/login', { replace: true });
    }
  };

  return (
    <div className="flex h-full w-full flex-col">
      <div className="flex items-center gap-2.5 px-4 pb-4 pt-5">
        <div className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-fuchsia-500 shadow-lg shadow-indigo-950">
          <Images className="size-5 text-white" />
        </div>
        <div className="leading-tight">
          <div className="max-w-[11rem] truncate text-[15px] font-bold tracking-tight text-white" title={appName}>
            {appName}
          </div>
          <div className="text-[11px] text-zinc-500">Your private library</div>
        </div>
      </div>

      <div className="px-3 pb-3">
        <button type="button" className="btn btn-primary w-full" onClick={() => { openPicker(); onNavigate?.(); }}>
          <UploadCloud className="size-4" />
          {isUploading ? 'Uploading…' : 'Upload files'}
        </button>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-4">
        <div className="space-y-0.5">
          {NAV_MAIN.map((item) => (
            <NavItem key={item.to} {...item} onNavigate={onNavigate} />
          ))}
        </div>
        <div>
          <div className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-widest text-zinc-600">Organize</div>
          <div className="space-y-0.5">
            {NAV_ORGANIZE.map((item) => (
              <NavItem key={item.to} {...item} onNavigate={onNavigate} />
            ))}
          </div>
        </div>
        <div>
          <div className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-widest text-zinc-600">Manage</div>
          <div className="space-y-0.5">
            {NAV_MANAGE.filter((item) => item.to !== '/users' || me?.role === 'admin' || Boolean((me as any)?.is_admin)).map((item) => (
              <NavItem key={item.to} {...item} onNavigate={onNavigate} />
            ))}
          </div>
        </div>
      </nav>

      <div className="border-t border-white/5 p-3">
        <NavItem to="/settings" label="Settings" icon={Settings} onNavigate={onNavigate} />
        <div className="mt-1 flex items-center gap-2.5 rounded-lg px-2 py-2">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-zinc-700 to-zinc-800 text-xs font-semibold text-zinc-200 ring-1 ring-white/10">
            {initials(me?.name || me?.email || '?')}
          </div>
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-sm font-medium text-zinc-200">{me?.name || 'Account'}</div>
            <div className="truncate text-[11px] text-zinc-500">{me?.email}</div>
          </div>
          <button type="button" className="btn-icon p-1.5" onClick={logout} disabled={loggingOut} title="Sign out" aria-label="Sign out">
            <LogOut className="size-4" />
          </button>
        </div>
        <div className="px-2 pt-1 text-[10px] text-zinc-500">
          Developed by{' '}
          <a
            href="http://aneeshajithkumar.online/"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-indigo-400 underline-offset-2 hover:text-indigo-300 hover:underline"
          >
            Aneesh ajithkumar
          </a>
        </div>
      </div>
    </div>
  );
}

function ShellInner() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { addFiles, openPicker } = useUpload();
  const [dragging, setDragging] = useState(false);
  const depthRef = useRef(0);
  const mainRef = useRef<HTMLElement>(null);
  const { pathname } = useLocation();

  // Reset the content scroll position when navigating between sections.
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [pathname]);

  const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');

  const onDragEnter = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depthRef.current += 1;
    setDragging(true);
  };
  const onDragOver = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };
  const onDragLeave = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    depthRef.current = Math.max(0, depthRef.current - 1);
    if (depthRef.current === 0) setDragging(false);
  };
  const onDrop = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depthRef.current = 0;
    setDragging(false);
    if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
  };

  return (
    <div
      className="flex h-dvh overflow-hidden bg-zinc-950 text-zinc-100"
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <aside className="hidden w-60 shrink-0 border-r border-white/5 bg-zinc-950 md:block">
        <SidebarContent />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm animate-fade-in" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-68 max-w-[85vw] flex-col border-r border-white/10 bg-zinc-950 shadow-2xl animate-fade-in">
            <button
              type="button"
              className="btn-icon absolute right-2 top-3.5 z-10"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation"
            >
              <X className="size-5" />
            </button>
            <SidebarContent onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-13 shrink-0 items-center gap-2 border-b border-white/5 bg-zinc-950/90 px-2 md:hidden">
          <button type="button" className="btn-icon" onClick={() => setMobileOpen(true)} aria-label="Open navigation">
            <Menu className="size-5" />
          </button>
          <div className="flex items-center gap-2">
            <div className="flex size-7 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-fuchsia-500">
              <Images className="size-4 text-white" />
            </div>
            <span className="text-sm font-bold tracking-tight">Filezee</span>
          </div>
          <div className="flex-1" />
          <button type="button" className="btn btn-primary h-8 px-2.5 text-xs" onClick={() => openPicker()}>
            <UploadCloud className="size-4" /> Upload
          </button>
        </header>

        <main ref={mainRef} className="min-h-0 flex-1 overflow-y-auto">
          <Outlet />
        </main>
      </div>

      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-[100] flex items-center justify-center bg-indigo-950/70 p-6 backdrop-blur-sm animate-fade-in">
          <div className="flex w-full max-w-md flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-indigo-400/70 bg-zinc-950/80 px-8 py-12 text-center shadow-2xl">
            <div className="flex size-14 items-center justify-center rounded-2xl bg-indigo-500/20">
              <UploadCloud className="size-7 text-indigo-300" />
            </div>
            <div className="text-lg font-semibold text-white">Drop to upload</div>
            <div className="text-sm text-zinc-400">Photos, videos and files are stored at original quality. Duplicates are detected automatically.</div>
          </div>
        </div>
      )}
    </div>
  );
}

export function AppShell() {
  return (
    <UploadProvider>
      <ShellInner />
    </UploadProvider>
  );
}

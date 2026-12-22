import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Clock, FolderOpen, Heart, Image as ImageIcon, Images, Film, Music, Share2, Tag, Users, HardDrive, Loader2, ArrowUpRight, Sparkles } from 'lucide-react';
import { api } from '../lib/api';
import { formatBytes, pluralize, relativeTime } from '../lib/format';
import { useMedia } from '../lib/media';
import type { Stats } from '../lib/types';

function StatCard({ icon: Icon, label, value, to, accent }: { icon: any; label: string; value: string | number; to: string; accent: string }) {
  return (
    <Link to={to} className="group relative overflow-hidden rounded-2xl border border-white/10 bg-zinc-900/70 p-4 transition hover:-translate-y-0.5 hover:border-white/20 hover:bg-zinc-900">
      <div className={`absolute -right-4 -top-4 size-20 rounded-full blur-2xl ${accent}`} />
      <div className="relative flex items-start justify-between gap-3">
        <div>
          <div className="text-2xl font-bold tracking-tight text-white">{typeof value === 'number' ? value.toLocaleString() : value}</div>
          <div className="mt-1 text-xs font-medium text-zinc-400">{label}</div>
        </div>
        <div className="flex size-10 items-center justify-center rounded-xl bg-white/5 text-zinc-300 ring-1 ring-white/10 group-hover:text-white">
          <Icon className="size-5" />
        </div>
      </div>
      <div className="relative mt-3 flex items-center gap-1 text-[11px] text-zinc-500 group-hover:text-indigo-300">
        Open <ArrowUpRight className="size-3" />
      </div>
    </Link>
  );
}

export function DashboardPage() {
  const media = useMedia();
  const statsQuery = useQuery({
    queryKey: ['stats'],
    queryFn: () => api<Stats>('/api/stats'),
  });

  const totals = statsQuery.data?.totals;
  const recent = statsQuery.data?.recent ?? [];

  return (
    <div className="px-3 pb-10 sm:px-5">
      <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-indigo-950/60 via-zinc-900 to-zinc-950 p-5 sm:p-7 mt-4">
        <div className="absolute -right-10 -top-10 size-40 rounded-full bg-indigo-500/20 blur-3xl" />
        <div className="absolute bottom-0 right-20 size-32 rounded-full bg-fuchsia-500/10 blur-3xl" />
        <div className="relative">
          <div className="inline-flex items-center gap-2 rounded-full border border-indigo-400/20 bg-indigo-500/10 px-3 py-1 text-[11px] font-medium text-indigo-200">
            <Sparkles className="size-3.5" /> Your private cloud overview
          </div>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-white sm:text-3xl">Dashboard</h1>
          <p className="mt-1.5 max-w-2xl text-sm text-zinc-400">
            Keep track of your library, storage, albums, and recent uploads in one place.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link to="/" className="btn btn-primary h-9 px-4 text-sm">Open library</Link>
            <Link to="/albums" className="btn btn-secondary h-9 px-4 text-sm">View albums</Link>
          </div>
        </div>
      </div>

      {statsQuery.isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="size-7 animate-spin text-indigo-400" /></div>
      ) : statsQuery.isError ? (
        <div className="mt-4 card p-6 text-sm text-red-300">{(statsQuery.error as Error).message}</div>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
            <StatCard icon={Images} label="Total files" value={totals?.files ?? 0} to="/" accent="bg-indigo-500/20" />
            <StatCard icon={ImageIcon} label="Photos" value={totals?.images ?? 0} to="/photos" accent="bg-sky-500/20" />
            <StatCard icon={Film} label="Videos" value={totals?.videos ?? 0} to="/videos" accent="bg-violet-500/20" />
            <StatCard icon={Heart} label="Favorites" value={totals?.favorites ?? 0} to="/favorites" accent="bg-rose-500/20" />
            <StatCard icon={FolderOpen} label="Albums" value={totals?.albums ?? 0} to="/albums" accent="bg-amber-500/20" />
            <StatCard icon={Share2} label="Shared links" value={totals?.shares ?? 0} to="/shares" accent="bg-emerald-500/20" />
            <StatCard icon={Tag} label="Tags" value={totals?.tags ?? 0} to="/" accent="bg-cyan-500/20" />
            <StatCard icon={Users} label="People" value={totals?.persons ?? 0} to="/people" accent="bg-fuchsia-500/20" />
          </div>

          <div className="mt-4 grid gap-4 xl:grid-cols-3">
            <div className="rounded-2xl border border-white/10 bg-zinc-900/70 p-5">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <div className="flex size-8 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-300"><HardDrive className="size-4" /></div>
                Storage overview
              </div>
              <div className="mt-4 space-y-3 text-sm">
                <div className="flex items-center justify-between rounded-xl bg-white/[0.03] px-3 py-2.5">
                  <span className="text-zinc-400">Library size</span>
                  <span className="font-medium text-zinc-100">{formatBytes(totals?.bytes ?? 0)}</span>
                </div>
                <div className="flex items-center justify-between rounded-xl bg-white/[0.03] px-3 py-2.5">
                  <span className="text-zinc-400">Trash size</span>
                  <span className="font-medium text-zinc-100">{formatBytes(totals?.trash_bytes ?? 0)}</span>
                </div>
                <div className="flex items-center justify-between rounded-xl bg-white/[0.03] px-3 py-2.5">
                  <span className="text-zinc-400">In trash</span>
                  <span className="font-medium text-zinc-100">{(totals?.trash ?? 0).toLocaleString()}</span>
                </div>
                <div className="flex items-center justify-between rounded-xl bg-white/[0.03] px-3 py-2.5">
                  <span className="text-zinc-400">Audio / Other</span>
                  <span className="font-medium text-zinc-100">{(totals?.audio ?? 0).toLocaleString()} / {(totals?.other ?? 0).toLocaleString()}</span>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-zinc-900/70 p-5 xl:col-span-2">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                  <div className="flex size-8 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-300"><Clock className="size-4" /></div>
                  Recent uploads
                </div>
                <Link to="/" className="text-xs font-medium text-indigo-400 hover:text-indigo-300">View all</Link>
              </div>
              {recent.length === 0 ? (
                <div className="mt-5 rounded-xl border border-dashed border-white/10 px-4 py-10 text-center text-sm text-zinc-500">
                  No files uploaded yet. Your latest uploads will appear here.
                </div>
              ) : (
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                  {recent.map((file) => (
                    <Link key={file.id} to={file.kind === 'video' ? '/videos' : file.kind === 'image' ? '/photos' : '/'} className="group overflow-hidden rounded-xl border border-white/5 bg-zinc-950/40 transition hover:border-white/15">
                      <div className="aspect-square overflow-hidden bg-zinc-900">
                        {file.hasThumb ? (
                          <img src={media.thumb(file.id)} alt="" loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.04]" />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-zinc-600">
                            {file.kind === 'video' ? <Film className="size-5" /> : file.kind === 'audio' ? <Music className="size-5" /> : <ImageIcon className="size-5" />}
                          </div>
                        )}
                      </div>
                      <div className="px-2 py-1.5">
                        <div className="truncate text-[10px] font-medium text-zinc-200">{file.name}</div>
                        <div className="truncate text-[9px] text-zinc-500">{relativeTime(file.createdAt) || 'Recently'}</div>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
              {recent.length > 0 && (
                <div className="mt-4 rounded-xl bg-white/[0.03] px-3 py-2 text-[11px] text-zinc-500">
                  Last upload {relativeTime(recent[0]?.createdAt) || 'recently'} · {pluralize(totals?.files ?? 0, 'file')} total in your library
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Clock, FolderOpen, Heart, Image as ImageIcon, Images, Film, Music, Share2, Tag, Users, HardDrive, Loader2 } from 'lucide-react';
import { api } from '../lib/api';
import { formatBytes, pluralize, relativeTime } from '../lib/format';
import { useMedia } from '../lib/media';
import type { Stats } from '../lib/types';

function StatCard({ icon: Icon, label, value, to, tone = 'text-zinc-200' }: { icon: any; label: string; value: string | number; to: string; tone?: string }) {
  return (
    <Link to={to} className="card group flex items-center gap-3 p-4 transition hover:border-white/15 hover:bg-zinc-900">
      <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/5 text-zinc-400 group-hover:text-indigo-300">
        <Icon className="size-5" />
      </div>
      <div className="min-w-0">
        <div className={`text-lg font-semibold ${tone}`}>{typeof value === 'number' ? value.toLocaleString() : value}</div>
        <div className="text-xs text-zinc-500">{label}</div>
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
      <div className="pb-4 pt-4 sm:pt-5">
        <h1 className="text-xl font-bold tracking-tight sm:text-2xl">Dashboard</h1>
        <p className="mt-0.5 text-sm text-zinc-500">Overview of your library, storage, and recent activity.</p>
      </div>

      {statsQuery.isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="size-7 animate-spin text-indigo-400" /></div>
      ) : statsQuery.isError ? (
        <div className="card p-6 text-sm text-red-300">{(statsQuery.error as Error).message}</div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard icon={Images} label="Total files" value={totals?.files ?? 0} to="/" />
            <StatCard icon={ImageIcon} label="Photos" value={totals?.images ?? 0} to="/photos" />
            <StatCard icon={Film} label="Videos" value={totals?.videos ?? 0} to="/videos" />
            <StatCard icon={Heart} label="Favorites" value={totals?.favorites ?? 0} to="/favorites" />
            <StatCard icon={FolderOpen} label="Albums" value={totals?.albums ?? 0} to="/albums" />
            <StatCard icon={Share2} label="Shared links" value={totals?.shares ?? 0} to="/shares" />
            <StatCard icon={Tag} label="Tags" value={totals?.tags ?? 0} to="/" />
            <StatCard icon={Users} label="People" value={totals?.persons ?? 0} to="/people" />
          </div>

          <div className="mt-4 grid gap-3 lg:grid-cols-3">
            <div className="card p-4 lg:col-span-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <HardDrive className="size-4 text-indigo-400" /> Storage
              </div>
              <div className="mt-3 space-y-2 text-sm">
                <div className="flex justify-between text-zinc-400"><span>Library size</span><span className="text-zinc-200">{formatBytes(totals?.bytes ?? 0)}</span></div>
                <div className="flex justify-between text-zinc-400"><span>Trash size</span><span className="text-zinc-200">{formatBytes(totals?.trash_bytes ?? 0)}</span></div>
                <div className="flex justify-between text-zinc-400"><span>Audio files</span><span className="text-zinc-200">{(totals?.audio ?? 0).toLocaleString()}</span></div>
                <div className="flex justify-between text-zinc-400"><span>Other files</span><span className="text-zinc-200">{(totals?.other ?? 0).toLocaleString()}</span></div>
                <div className="flex justify-between text-zinc-400"><span>In trash</span><span className="text-zinc-200">{(totals?.trash ?? 0).toLocaleString()}</span></div>
              </div>
            </div>

            <div className="card p-4 lg:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                  <Clock className="size-4 text-indigo-400" /> Recent uploads
                </div>
                <Link to="/" className="text-xs text-indigo-400 hover:text-indigo-300">View library</Link>
              </div>
              {recent.length === 0 ? (
                <div className="mt-4 rounded-lg border border-dashed border-white/10 px-4 py-8 text-center text-sm text-zinc-500">
                  No files uploaded yet.
                </div>
              ) : (
                <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
                  {recent.map((file) => (
                    <Link key={file.id} to={file.kind === 'video' ? '/videos' : file.kind === 'image' ? '/photos' : '/'} className="group relative aspect-square overflow-hidden rounded-lg bg-zinc-900">
                      {file.has_thumb ? (
                        <img src={media.thumb(file.id)} alt="" loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.04]" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-zinc-600">
                          {file.kind === 'video' ? <Film className="size-5" /> : file.kind === 'audio' ? <Music className="size-5" /> : <ImageIcon className="size-5" />}
                        </div>
                      )}
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-1.5 pb-1 pt-5 opacity-0 transition group-hover:opacity-100">
                        <div className="truncate text-[9px] text-white/90">{file.name}</div>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
              {recent.length > 0 && (
                <div className="mt-2 text-[11px] text-zinc-500">
                  Last upload {relativeTime(recent[0]?.created_at) || 'recently'} · {pluralize(totals?.files ?? 0, 'file')} total
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

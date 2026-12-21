import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin, Loader2, Map as MapIcon } from 'lucide-react';
import { api } from '../lib/api';
import { formatDate } from '../lib/format';
import type { FileDetail, MapItem } from '../lib/types';
import { Lightbox } from '../components/Lightbox';
import { useToast } from '../components/Toast';

function markerIcon(item: MapItem): L.DivIcon {
  const inner = item.hasThumb
    ? `<img src="/api/files/${encodeURIComponent(item.id)}/thumb" alt="" loading="lazy" />`
    : `<div class="fz-map-pin-empty"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/></svg></div>`;
  return L.divIcon({
    className: 'fz-map-marker',
    html: `<div class="fz-map-pin"><div class="fz-map-pin-inner">${inner}</div></div>`,
    iconSize: [44, 54],
    iconAnchor: [22, 52],
    popupAnchor: [0, -46],
  });
}

function popupElement(item: MapItem, onView: (id: string) => void): HTMLElement {
  const root = document.createElement('div');
  root.className = 'fz-map-popup';

  if (item.hasThumb) {
    const img = document.createElement('img');
    img.src = `/api/files/${encodeURIComponent(item.id)}/thumb`;
    img.alt = '';
    img.loading = 'lazy';
    img.className = 'fz-map-popup-img';
    img.addEventListener('click', () => onView(item.id));
    root.appendChild(img);
  }

  const name = document.createElement('div');
  name.className = 'fz-map-popup-name';
  name.textContent = item.name;
  name.title = item.name;
  root.appendChild(name);

  const meta = document.createElement('div');
  meta.className = 'fz-map-popup-meta';
  const parts = [item.place, item.takenAt ? formatDate(item.takenAt) : null].filter(Boolean) as string[];
  meta.textContent = parts.length ? parts.join(' · ') : `${item.lat.toFixed(4)}, ${item.lon.toFixed(4)}`;
  root.appendChild(meta);

  const actions = document.createElement('div');
  actions.className = 'fz-map-popup-actions';

  const view = document.createElement('button');
  view.type = 'button';
  view.textContent = 'View';
  view.className = 'fz-map-popup-btn fz-map-popup-btn-primary';
  view.addEventListener('click', () => onView(item.id));
  actions.appendChild(view);

  const download = document.createElement('a');
  download.href = `/api/files/${encodeURIComponent(item.id)}/download`;
  download.textContent = 'Download';
  download.className = 'fz-map-popup-btn';
  actions.appendChild(download);

  root.appendChild(actions);
  return root;
}

export function MapPage() {
  const [searchParams] = useSearchParams();
  const { toast } = useToast();
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const fittedRef = useRef(false);
  const handledFileRef = useRef<string | null>(null);
  const [viewer, setViewer] = useState<FileDetail | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);

  const latParam = searchParams.get('lat');
  const lonParam = searchParams.get('lon');
  const fileParam = searchParams.get('file');

  const itemsQuery = useQuery({
    queryKey: ['map'],
    queryFn: () => api<{ items: MapItem[] }>('/api/map'),
    staleTime: 30_000,
  });
  const items = itemsQuery.data?.items ?? [];

  const openViewer = useCallback(
    async (id: string) => {
      setOpeningId(id);
      try {
        const detail = await api<FileDetail>(`/api/files/${encodeURIComponent(id)}`);
        setViewer(detail);
      } catch (error) {
        toast((error as Error).message, 'error');
      } finally {
        setOpeningId(null);
      }
    },
    [toast],
  );

  // Initialise the map once.
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const lat = Number(latParam);
    const lon = Number(lonParam);
    const hasPoint = latParam !== null && lonParam !== null && Number.isFinite(lat) && Number.isFinite(lon);

    const map = L.map(containerRef.current, {
      center: hasPoint ? [lat, lon] : [25, 10],
      zoom: hasPoint ? 12 : 2,
      minZoom: 2,
      worldCopyJump: true,
      zoomControl: false,
    });
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
    }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const onResize = () => map.invalidateSize();
    window.addEventListener('resize', onResize);
    const timer = window.setTimeout(() => map.invalidateSize(), 150);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', onResize);
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
      fittedRef.current = false;
    };
    // Only run on mount: query params are read once for the initial view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Draw markers whenever items change.
  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    for (const item of items) {
      if (!Number.isFinite(item.lat) || !Number.isFinite(item.lon)) continue;
      const marker = L.marker([item.lat, item.lon], { icon: markerIcon(item), title: item.name });
      marker.bindPopup(popupElement(item, (id) => void openViewer(id)), {
        minWidth: 184,
        maxWidth: 220,
        autoPanPadding: [24, 24],
      });
      marker.addTo(layer);
    }
    if (!fittedRef.current && items.length > 0) {
      fittedRef.current = true;
      const lat = Number(latParam);
      const lon = Number(lonParam);
      if (latParam !== null && lonParam !== null && Number.isFinite(lat) && Number.isFinite(lon)) return;
      const bounds = L.latLngBounds(items.map((i) => [i.lat, i.lon] as [number, number]));
      if (items.length === 1) map.setView(bounds.getCenter(), 12);
      else map.fitBounds(bounds.pad(0.2), { maxZoom: 12 });
    }
  }, [items, openViewer, latParam, lonParam]);

  // Open a specific file when arriving from the lightbox ("Show on map").
  useEffect(() => {
    if (!fileParam || handledFileRef.current === fileParam) return;
    handledFileRef.current = fileParam;
    void openViewer(fileParam);
  }, [fileParam, openViewer]);

  // Make sure the map resizes if the container dimensions settle after mount.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const t = window.setTimeout(() => map.invalidateSize(), 300);
    return () => window.clearTimeout(t);
  }, []);

  return (
    <div className="relative isolate z-0 h-full w-full overflow-hidden bg-zinc-900">
      <div ref={containerRef} className="fz-map-dark absolute inset-0" />

      <div className="pointer-events-none absolute left-3 top-3 z-[1001] max-w-[min(80vw,320px)] rounded-xl border border-white/10 bg-zinc-950/80 px-3.5 py-3 shadow-xl shadow-black/40 backdrop-blur-xl">
        <div className="flex items-center gap-2">
          <MapPin className="size-4 text-indigo-400" />
          <h1 className="text-sm font-semibold text-white">Map</h1>
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
          {itemsQuery.isLoading
            ? 'Loading geo-tagged photos…'
            : items.length > 0
              ? `${items.length.toLocaleString()} geo-tagged item${items.length === 1 ? '' : 's'} · click a pin to preview`
              : 'Geo-tagged photos and videos appear here automatically.'}
        </p>
      </div>

      {itemsQuery.isLoading && (
        <div className="pointer-events-none absolute inset-0 z-[400] flex items-center justify-center bg-zinc-950/40">
          <Loader2 className="size-8 animate-spin text-indigo-400" />
        </div>
      )}

      {!itemsQuery.isLoading && !itemsQuery.isError && items.length === 0 && (
        <div className="pointer-events-none absolute inset-0 z-[400] flex items-center justify-center p-4">
          <div className="max-w-sm rounded-2xl border border-white/10 bg-zinc-950/90 px-6 py-6 text-center shadow-2xl backdrop-blur-xl">
            <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-xl bg-zinc-900 text-zinc-500">
              <MapIcon className="size-6" />
            </div>
            <h2 className="text-sm font-semibold text-zinc-100">No locations yet</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
              Upload photos straight from a phone or camera with location data turned on — Filezee reads the GPS coordinates from
              EXIF and plots them here. Nothing is sent anywhere else.
            </p>
          </div>
        </div>
      )}

      {itemsQuery.isError && (
        <div className="absolute inset-0 z-[400] flex items-center justify-center p-4">
          <div className="max-w-sm rounded-2xl border border-white/10 bg-zinc-950/90 px-6 py-6 text-center shadow-2xl">
            <div className="text-sm text-red-300">{(itemsQuery.error as Error).message}</div>
            <button type="button" className="btn btn-secondary mt-4" onClick={() => void itemsQuery.refetch()}>
              Try again
            </button>
          </div>
        </div>
      )}

      {(openingId || viewer) && (
        <div className="pointer-events-none absolute bottom-4 left-1/2 z-[500] -translate-x-1/2">
          {openingId && !viewer && (
            <div className="flex items-center gap-2 rounded-full border border-white/10 bg-zinc-950/85 px-3.5 py-1.5 text-xs text-zinc-300 shadow-xl backdrop-blur">
              <Loader2 className="size-3.5 animate-spin text-indigo-400" /> Opening…
            </div>
          )}
        </div>
      )}

      {viewer && (
        <Lightbox
          items={[viewer]}
          index={0}
          onIndex={() => {}}
          onClose={() => setViewer(null)}
          onChanged={() => {
            void itemsQuery.refetch();
          }}
        />
      )}
    </div>
  );
}

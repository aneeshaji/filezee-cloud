import { createContext, useContext } from 'react';
import { api } from './api';

export type MediaUrls = {
  mode: 'owner' | 'share';
  thumb: (id: string) => string;
  preview: (id: string) => string;
  content: (id: string) => string;
  download: (id: string) => string | null;
  hlsPlaylist: (id: string) => string;
  hlsSegmentBase: (id: string) => string;
  requestHls: ((id: string) => Promise<{ status: string }>) | null;
  downloadAllUrl: string | null;
};

export const ownerMedia: MediaUrls = {
  mode: 'owner',
  thumb: (id) => `/api/files/${id}/thumb`,
  preview: (id) => `/api/files/${id}/preview`,
  content: (id) => `/api/files/${id}/content`,
  download: (id) => `/api/files/${id}/download`,
  hlsPlaylist: (id) => `/api/files/${id}/hls/index.m3u8`,
  hlsSegmentBase: (id) => `/api/files/${id}/hls/`,
  requestHls: (id) => api(`/api/files/${id}/hls`, { method: 'POST' }),
  downloadAllUrl: null,
};

export function publicMedia(token: string, allowDownload: boolean): MediaUrls {
  const encoded = encodeURIComponent(token);
  const base = `/api/public/shares/${encoded}/files`;
  return {
    mode: 'share',
    thumb: (id) => `${base}/${id}/thumb`,
    preview: (id) => `${base}/${id}/preview`,
    content: (id) => `${base}/${id}/content`,
    download: allowDownload ? (id) => `${base}/${id}/download` : () => null,
    hlsPlaylist: (id) => `${base}/${id}/hls/index.m3u8`,
    hlsSegmentBase: (id) => `${base}/${id}/hls/`,
    requestHls: (id) => api(`${base}/${id}/hls`, { method: 'POST' }),
    downloadAllUrl: allowDownload ? `/api/public/shares/${encoded}/download` : null,
  };
}

export const MediaContext = createContext<MediaUrls>(ownerMedia);
export const useMedia = () => useContext(MediaContext);

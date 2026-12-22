export type User = { id: string; email: string; name: string; role: 'admin' | 'user'; created_at?: string; last_login_at?: string | null };

export type MeResponse = {
  user: User | null;
  needsSetup: boolean;
  allowRegistration: boolean;
};

export type Bootstrap = { needsSetup: boolean; allowRegistration: boolean; appName: string; version: string };

export type Tag = { id: string; name: string; color: string | null };

export type FileKind = 'image' | 'video' | 'audio' | 'other';

export type FileItem = {
  id: string;
  name: string;
  ext: string;
  mime: string;
  size: number;
  kind: FileKind;
  status: 'processing' | 'ready' | 'failed';
  width: number | null;
  height: number | null;
  durationMs: number | null;
  takenAt: string | null;
  createdAt: string;
  deletedAt?: string | null;
  favorite: boolean;
  rating: number;
  description: string;
  camera: { make: string | null; model: string | null } | null;
  lens: string | null;
  iso: number | null;
  fNumber: number | null;
  exposureTime: string | null;
  focalLength: number | null;
  gps: { lat: number; lon: number; alt: number | null } | null;
  place: string | null;
  hasThumb: boolean;
  hasPreview: boolean;
  hlsStatus: 'pending' | 'ready' | 'failed' | null;
  error: string | null;
  tags: Tag[];
  persons: { id: string; name: string }[];
  albums?: { id: string; name: string }[];
};

export type FileDetail = FileItem & { albums: { id: string; name: string }[]; hash?: string };

export type FileListResponse = {
  items: FileItem[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
};

export type Album = {
  id: string;
  name: string;
  description: string;
  cover_id: string | null;
  file_count: number;
  created_at: string;
  updated_at: string;
  share_count?: number;
  view_count?: number;
};

export type AlbumDetail = {
  album: { id: string; name: string; description: string; coverFileId: string | null; createdAt: string; updatedAt: string };
  items: FileItem[];
  total: number;
};

export type Person = { id: string; name: string; file_count: number; cover_id: string | null; created_at: string };

export type TagWithCount = Tag & { file_count: number; created_at?: string };

export type Share = {
  id: string;
  token: string;
  kind: 'file' | 'album';
  title: string | null;
  fileId: string | null;
  albumId: string | null;
  targetName: string | null;
  hasPassword: boolean;
  expiresAt: string | null;
  allowDownload: boolean;
  maxViews: number | null;
  viewCount: number;
  createdAt: string;
  revokedAt: string | null;
  expired: boolean;
  exhausted: boolean;
  active: boolean;
  url: string;
};

export type Stats = {
  totals: {
    files: number;
    images: number;
    videos: number;
    audio: number;
    other: number;
    favorites: number;
    processing: number;
    trash: number;
    bytes: number;
    trash_bytes: number;
    albums: number;
    tags: number;
    persons: number;
    shares: number;
  };
  recent: FileItem[];
  capabilities: Capabilities;
  queue: Record<string, number>;
};

export type Capabilities = { ffmpeg: boolean; ffprobe: boolean; videoThumbnails: boolean; hls: boolean };

export type MapItem = { id: string; name: string; kind: string; lat: number; lon: number; takenAt: string | null; hasThumb: number; place: string | null };

export type PublicShareMeta = {
  kind: 'file' | 'album';
  needsPassword: boolean;
  passwordProtected?: boolean;
  allowDownload: boolean;
  expiresAt: string | null;
  ownerName: string;
  title?: string;
  description?: string;
  fileCount?: number;
  files?: FileItem[];
  limit?: number;
  offset?: number;
  hasMore?: boolean;
};

export type SettingsInfo = {
  allowRegistration: boolean;
  appName: string;
  isAdmin: boolean;
  capabilities: Capabilities;
};

export type SessionInfo = {
  id: string;
  created_at: string;
  expires_at: string;
  user_agent: string | null;
  ip: string | null;
  isCurrent: boolean;
};

<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Album;
use App\Models\FileItem;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class FileController extends Controller
{
    public function index(Request $request)
    {
        $user = $this->user($request);
        if (!$user) return response()->json(['message' => 'Unauthenticated.'], 401);

        $q = FileItem::query()->where('owner_id', $user->id)->with(['albums:id,name']);
        if ($request->boolean('trashed')) $q->onlyTrashed();
        if ($request->filled('kind')) $q->where('kind', $request->string('kind'));
        if ($request->boolean('favorite')) $q->where('favorite', true);
        if ($request->filled('album')) {
            $albumId = $request->string('album');
            $q->whereHas('albums', fn ($aq) => $aq->where('albums.id', $albumId));
        }
        if ($request->filled('q')) {
            $term = '%' . $request->string('q') . '%';
            $q->where(function ($w) use ($term) { $w->where('name', 'like', $term)->orWhere('description', 'like', $term); });
        }

        $sort = $request->string('sort', 'taken_desc');
        match ((string) $sort) {
            'taken_asc', 'oldest' => $q->orderByRaw('COALESCE(taken_at, created_at) asc'),
            'name_asc' => $q->orderBy('name', 'asc'),
            'size_desc' => $q->orderBy('size', 'desc'),
            'recent' => $q->orderBy('created_at', 'desc'),
            default => $q->orderByRaw('COALESCE(taken_at, created_at) desc'),
        };

        $limit = min(max((int) $request->input('limit', 100), 1), 500);
        $offset = max((int) $request->input('offset', 0), 0);
        $total = (clone $q)->count();
        $items = $q->skip($offset)->take($limit)->get();

        return response()->json([
            'items' => $items->map(fn (FileItem $f) => $this->dto($f))->values(),
            'total' => $total,
            'limit' => $limit,
            'offset' => $offset,
            'hasMore' => $offset + $items->count() < $total,
        ]);
    }

    public function show(Request $request, string $id)
    {
        $user = $this->user($request);
        if (!$user) return response()->json(['message' => 'Unauthenticated.'], 401);
        $file = FileItem::withTrashed()->where('owner_id', $user->id)->with(['albums:id,name'])->find($id);
        if (!$file) return response()->json(['error' => 'File not found', 'code' => 'not_found'], 404);
        return response()->json($this->dto($file, true));
    }

    public function upload(Request $request)
    {
        $user = $this->user($request);
        if (!$user) return response()->json(['message' => 'Unauthenticated.'], 401);

        $request->validate([
            'folder' => ['nullable', 'string', 'max:120'],
            'album_id' => ['nullable', 'string', 'max:32'],
        ]);

        $album = null;
        $albumId = trim((string) $request->input('album_id', ''));
        if ($albumId !== '') {
            $album = Album::where('owner_id', $user->id)->find($albumId);
            if (!$album) {
                return response()->json(['error' => 'Album not found'], 404);
            }
        }

        $uploaded = [];
        $files = $request->allFiles();
        // support "file" or "files" or any key
        $bag = [];
        foreach ($files as $value) {
            if (is_array($value)) foreach ($value as $v) $bag[] = $v;
            else $bag[] = $value;
        }
        if (empty($bag) && $request->hasFile('file')) $bag = [$request->file('file')];

        $maxBytes = 512 * 1024 * 1024; // 500 MB
        $duplicates = 0;
        foreach ($bag as $file) {
            if (!$file || !$file->isValid()) continue;
            if (($file->getSize() ?: 0) > $maxBytes) {
                return response()->json(['message' => 'File too large. Max 500 MB per file.'], 422);
            }
            $ext = strtolower($file->getClientOriginalExtension() ?: $file->guessExtension() ?: '');
            $mime = $file->getMimeType() ?: 'application/octet-stream';
            $folder = trim((string) $request->input('folder', ''), "/\\ ");
            $result = $this->persistUploadedFile(
                $user,
                $file->getRealPath(),
                $file->getClientOriginalName(),
                $ext,
                $mime,
                (int) ($file->getSize() ?: 0),
                $folder,
                $album,
            );
            $uploaded[] = $result['dto'];
            if ($result['duplicate']) $duplicates++;
        }

        if ($album && !empty($uploaded)) {
            $album->touch();
        }

        return response()->json(['files' => $uploaded, 'duplicates' => $duplicates], 201);
    }

    public function initChunkedUpload(Request $request)
    {
        $user = $this->user($request);
        if (!$user) return response()->json(['message' => 'Unauthenticated.'], 401);

        $data = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'size' => ['required', 'integer', 'min:1', 'max:' . (4 * 1024 * 1024 * 1024)],
            'totalChunks' => ['required', 'integer', 'min:1', 'max:10000'],
            'album_id' => ['nullable', 'string', 'max:32'],
        ]);

        if (!empty($data['album_id'])) {
            $album = Album::where('owner_id', $user->id)->find($data['album_id']);
            if (!$album) return response()->json(['error' => 'Album not found'], 404);
        }

        $uploadId = (string) Str::ulid();
        $dir = $this->chunkDir($user->id, $uploadId);
        if (!is_dir($dir)) mkdir($dir, 0775, true);

        return response()->json(['uploadId' => $uploadId], 201);
    }

    public function uploadChunk(Request $request)
    {
        $user = $this->user($request);
        if (!$user) return response()->json(['message' => 'Unauthenticated.'], 401);

        $data = $request->validate([
            'upload_id' => ['required', 'string', 'regex:/^[A-Za-z0-9_-]{10,40}$/'],
            'chunk_index' => ['required', 'integer', 'min:0', 'max:10000'],
            'chunk' => ['sometimes', 'file'],
        ]);

        $dir = $this->chunkDir($user->id, $data['upload_id']);
        if (!is_dir($dir)) return response()->json(['error' => 'Upload session not found'], 404);

        $dest = $dir . DIRECTORY_SEPARATOR . 'part_' . $data['chunk_index'];

        if ($request->hasFile('chunk')) {
            $chunkFile = $request->file('chunk');
            if (!$chunkFile || !$chunkFile->isValid()) {
                return response()->json(['error' => 'Invalid chunk'], 422);
            }
            $chunkFile->move($dir, 'part_' . $data['chunk_index']);
            return response()->json(['ok' => true]);
        }

        $raw = $request->getContent();
        if ($raw === '' || $raw === false) {
            return response()->json(['error' => 'Empty chunk'], 422);
        }
        if (file_put_contents($dest, $raw) === false) {
            return response()->json(['error' => 'Failed to write chunk'], 500);
        }
        return response()->json(['ok' => true]);
    }

    public function completeChunkedUpload(Request $request)
    {
        $user = $this->user($request);
        if (!$user) return response()->json(['message' => 'Unauthenticated.'], 401);

        $data = $request->validate([
            'upload_id' => ['required', 'string', 'regex:/^[A-Za-z0-9_-]{10,40}$/'],
            'name' => ['required', 'string', 'max:255'],
            'mime' => ['nullable', 'string', 'max:255'],
            'total_chunks' => ['required', 'integer', 'min:1', 'max:10000'],
            'folder' => ['nullable', 'string', 'max:120'],
            'album_id' => ['nullable', 'string', 'max:32'],
        ]);

        $album = null;
        if (!empty($data['album_id'])) {
            $album = Album::where('owner_id', $user->id)->find($data['album_id']);
            if (!$album) return response()->json(['error' => 'Album not found'], 404);
        }

        $dir = $this->chunkDir($user->id, $data['upload_id']);
        if (!is_dir($dir)) return response()->json(['error' => 'Upload session not found'], 404);

        $assembledPath = $dir . DIRECTORY_SEPARATOR . 'assembled';
        $out = fopen($assembledPath, 'wb');
        if ($out === false) {
            return response()->json(['error' => 'Failed to assemble file'], 500);
        }

        $totalChunks = (int) $data['total_chunks'];
        for ($i = 0; $i < $totalChunks; $i++) {
            $partPath = $dir . DIRECTORY_SEPARATOR . 'part_' . $i;
            if (!is_file($partPath)) {
                fclose($out);
                $this->cleanupDir($dir);
                return response()->json(['error' => "Missing chunk {$i}"], 422);
            }
            $in = fopen($partPath, 'rb');
            if ($in !== false) {
                stream_copy_to_stream($in, $out);
                fclose($in);
            }
        }
        fclose($out);

        try {
            $size = filesize($assembledPath) ?: 0;
            $ext = strtolower(pathinfo($data['name'], PATHINFO_EXTENSION));
            $mime = !empty($data['mime']) ? $data['mime'] : (mime_content_type($assembledPath) ?: 'application/octet-stream');
            $folder = trim((string) ($data['folder'] ?? ''), "/\\ ");

            $result = $this->persistUploadedFile(
                $user,
                $assembledPath,
                $data['name'],
                $ext,
                $mime,
                $size,
                $folder,
                $album,
            );

            if ($album) $album->touch();

            return response()->json([
                'files' => [$result['dto']],
                'duplicates' => $result['duplicate'] ? 1 : 0,
            ], 201);
        } finally {
            $this->cleanupDir($dir);
        }
    }

    public function abortChunkedUpload(Request $request, string $uploadId)
    {
        $user = $this->user($request);
        if (!$user) return response()->json(['message' => 'Unauthenticated.'], 401);
        if (!preg_match('/^[A-Za-z0-9_-]{10,40}$/', $uploadId)) {
            return response()->json(['error' => 'Invalid upload id'], 422);
        }
        $this->cleanupDir($this->chunkDir($user->id, $uploadId));
        return response()->json(['ok' => true]);
    }

    private function persistUploadedFile($user, string $sourcePath, string $originalName, string $ext, string $mime, int $size, string $folder, ?Album $album): array
    {
        $hash = hash_file('sha256', $sourcePath);
        $existing = FileItem::where('owner_id', $user->id)->where('hash', $hash)->first();
        if ($existing) {
            if ($existing->trashed()) $existing->restore();
            if ($album) $this->attachToAlbum($album, $existing->id);
            return ['dto' => $this->dto($existing), 'duplicate' => true];
        }

        $kind = $this->kindFor($mime);
        $id = (string) Str::ulid();
        $disk = $this->storageDisk();
        $date = now();
        $baseName = pathinfo($originalName, PATHINFO_FILENAME);
        $slug = Str::slug($baseName) ?: 'file';
        $slug = substr($slug, 0, 80);
        $filename = $slug . '-' . strtolower(Str::random(6)) . ($ext ? '.' . $ext : '');

        $parts = ['uploads', $date->format('Y'), $date->format('m'), $date->format('d')];
        if ($folder !== '') {
            $safeFolder = collect(preg_split('/[\/\\\\]+/', $folder))
                ->map(fn ($p) => Str::slug((string) $p))
                ->filter()
                ->take(4)
                ->implode('/');
            if ($safeFolder !== '') $parts = ['uploads', $safeFolder, $date->format('Y'), $date->format('m')];
        }
        $dir = implode('/', $parts);
        $stored = Storage::disk($disk)->putFileAs($dir, new \Illuminate\Http\File($sourcePath), $filename);
        if (!$stored) {
            throw new \RuntimeException('Failed to store uploaded file');
        }

        $record = FileItem::create([
            'id' => $id,
            'owner_id' => $user->id,
            'name' => $originalName,
            'original_name' => $originalName,
            'ext' => $ext,
            'mime' => $mime,
            'size' => $size,
            'kind' => $kind,
            'disk' => $disk,
            'path' => $stored,
            'hash' => $hash,
            'status' => 'ready',
        ]);
        if ($album) $this->attachToAlbum($album, $record->id);
        if ($kind === 'image') {
            try {
                $record->ensureThumbnail();
            } catch (\Throwable) {
                // Non-fatal: thumbnail can be generated lazily on demand.
            }
        }
        return ['dto' => $this->dto($record), 'duplicate' => false];
    }

    private function chunkDir($userId, string $uploadId): string
    {
        return storage_path('app/chunks/' . $userId . '/' . $uploadId);
    }

    private function cleanupDir(string $dir): void
    {
        if (!is_dir($dir)) return;
        foreach (scandir($dir) ?: [] as $entry) {
            if ($entry === '.' || $entry === '..') continue;
            $path = $dir . DIRECTORY_SEPARATOR . $entry;
            if (is_file($path)) @unlink($path);
        }
        @rmdir($dir);
    }

    public function content(Request $request, string $id)
    {
        $user = $this->user($request);
        $file = FileItem::withTrashed()->find($id);
        if (!$file || ($user && $file->owner_id !== $user->id)) return response()->json(['error' => 'Not found'], 404);
        if (!Storage::disk($file->disk)->exists($file->path)) return response()->json(['error' => 'Missing'], 404);
        return Storage::disk($file->disk)->response($file->path, $file->name, [
            'Content-Type' => $file->mime ?: 'application/octet-stream',
            'Cache-Control' => 'private, max-age=3600',
        ]);
    }

    public function download(Request $request, string $id)
    {
        $user = $this->user($request);
        $file = FileItem::withTrashed()->find($id);
        if (!$file || !$user || $file->owner_id !== $user->id) return response()->json(['error' => 'Not found'], 404);
        if (!Storage::disk($file->disk)->exists($file->path)) return response()->json(['error' => 'Missing'], 404);
        return Storage::disk($file->disk)->download($file->path, $file->name);
    }

    public function thumb(Request $request, string $id)
    {
        $file = FileItem::withTrashed()->find($id);
        if (!$file) return response()->json(['error' => 'Not found'], 404);
        if ($file->kind === 'image' && Storage::disk($file->disk)->exists($file->path)) {
            $thumb = $file->ensureThumbnail();
            if ($thumb) {
                return response()->file($thumb[0], [
                    'Content-Type' => $thumb[1],
                    'Cache-Control' => 'private, max-age=86400',
                ]);
            }
            return Storage::disk($file->disk)->response($file->path, $file->name, [
                'Content-Type' => $file->mime ?: 'image/jpeg',
                'Cache-Control' => 'private, max-age=3600',
            ]);
        }
        return response()->json(['error' => 'No thumbnail', 'code' => 'no_thumb'], 404);
    }

    public function preview(Request $request, string $id)
    {
        $file = FileItem::withTrashed()->find($id);
        if (!$file) return response()->json(['error' => 'Not found'], 404);
        if ($file->kind === 'image' && Storage::disk($file->disk)->exists($file->path)) {
            $preview = $file->ensurePreview();
            if ($preview) {
                return response()->file($preview[0], [
                    'Content-Type' => $preview[1],
                    'Cache-Control' => 'private, max-age=86400',
                ]);
            }
            return Storage::disk($file->disk)->response($file->path, $file->name, [
                'Content-Type' => $file->mime ?: 'image/jpeg',
                'Cache-Control' => 'private, max-age=3600',
            ]);
        }
        return response()->json(['error' => 'No preview', 'code' => 'no_preview'], 404);
    }

    public function update(Request $request, string $id)
    {
        $user = $this->user($request);
        if (!$user) return response()->json(['message' => 'Unauthenticated.'], 401);
        $file = FileItem::withTrashed()->where('owner_id', $user->id)->find($id);
        if (!$file) return response()->json(['error' => 'Not found'], 404);
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:255'],
            'description' => ['sometimes', 'nullable', 'string'],
            'favorite' => ['sometimes', 'boolean'],
            'rating' => ['sometimes', 'integer', 'min:0', 'max:5'],
        ]);
        $file->fill($data);
        $file->save();
        return response()->json($this->dto($file, true));
    }

    public function destroy(Request $request, string $id)
    {
        $user = $this->user($request);
        if (!$user) return response()->json(['message' => 'Unauthenticated.'], 401);
        $file = FileItem::withTrashed()->where('owner_id', $user->id)->find($id);
        if (!$file) return response()->json(['error' => 'Not found'], 404);
        $permanent = $request->boolean('permanent') || $request->query('permanent') == '1';
        if ($permanent || $file->trashed()) {
            $file->purge();
            return response()->json(['ok' => true]);
        }
        $file->delete();
        return response()->json(['ok' => true]);
    }

    public function restore(Request $request, string $id)
    {
        $user = $this->user($request);
        if (!$user) return response()->json(['message' => 'Unauthenticated.'], 401);
        $file = FileItem::onlyTrashed()->where('owner_id', $user->id)->find($id);
        if (!$file) return response()->json(['error' => 'Not found'], 404);
        $file->restore();
        return response()->json($this->dto($file));
    }

    public function bulk(Request $request)
    {
        $user = $this->user($request);
        if (!$user) return response()->json(['message' => 'Unauthenticated.'], 401);
        $ids = (array) $request->input('ids', []);
        $action = (string) $request->input('action');
        $files = FileItem::withTrashed()->where('owner_id', $user->id)->whereIn('id', $ids)->get();
        foreach ($files as $file) {
            match ($action) {
                'trash' => $file->trashed() ? null : $file->delete(),
                'restore' => $file->trashed() ? $file->restore() : null,
                'favorite' => $file->update(['favorite' => true]),
                'unfavorite' => $file->update(['favorite' => false]),
                'delete' => $file->purge(),
                default => null,
            };
        }
        return response()->json(['ok' => true, 'count' => $files->count(), 'affected' => $files->count()]);
    }

    private function attachToAlbum(Album $album, string $fileId): void
    {
        if (!$album->files()->where('files.id', $fileId)->exists()) {
            $pos = (int) ($album->files()->max('album_file.position') ?? 0) + 1;
            $album->files()->attach($fileId, ['position' => $pos]);
        }
    }

    private function dto(FileItem $f, bool $detail = false): array
    {
        return [
            'id' => $f->id,
            'name' => $f->name,
            'ext' => $f->ext,
            'mime' => $f->mime,
            'size' => $f->size,
            'kind' => $f->kind,
            'status' => $f->status ?? 'ready',
            'width' => $f->width,
            'height' => $f->height,
            'durationMs' => $f->duration_ms,
            'takenAt' => optional($f->taken_at)->toISOString(),
            'createdAt' => optional($f->created_at)->toISOString(),
            'updatedAt' => optional($f->updated_at)->toISOString(),
            'deletedAt' => optional($f->deleted_at)->toISOString(),
            'favorite' => (bool) $f->favorite,
            'rating' => (int) ($f->rating ?? 0),
            'description' => $f->description ?? '',
            'tags' => [],
            'persons' => [],
            'albums' => $f->relationLoaded('albums') ? $f->albums->map(fn ($a) => ['id' => $a->id, 'name' => $a->name])->values()->all() : [],
            'camera' => null,
            'lens' => null,
            'iso' => null,
            'fNumber' => null,
            'exposureTime' => null,
            'focalLength' => null,
            'gps' => null,
            'place' => null,
            'hasThumb' => $this->isBrowserImage($f),
            'hasPreview' => $this->isBrowserImage($f),
            'hlsStatus' => null,
            'error' => null,
            'hash' => $detail ? $f->hash : null,
        ];
    }

    private function isBrowserImage(FileItem $f): bool
    {
        if ($f->kind !== 'image') return false;
        $mime = strtolower((string) $f->mime);
        return in_array($mime, [
            'image/jpeg',
            'image/jpg',
            'image/png',
            'image/gif',
            'image/webp',
            'image/avif',
            'image/bmp',
        ], true);
    }

    private function kindFor(string $mime): string
    {
        if (str_starts_with($mime, 'image/')) return 'image';
        if (str_starts_with($mime, 'video/')) return 'video';
        if (str_starts_with($mime, 'audio/')) return 'audio';
        return 'other';
    }

    private function storageDisk(): string
    {
        $driver = strtolower((string) env('STORAGE_DRIVER', 'local'));
        return $driver === 'r2' ? 'r2' : 'local';
    }

    private function user(Request $request)
    {
        $user = $request->user();
        if (!$user && $request->bearerToken()) {
            $accessToken = \Laravel\Sanctum\PersonalAccessToken::findToken($request->bearerToken());
            $user = $accessToken?->tokenable;
        }
        return $user;
    }
}

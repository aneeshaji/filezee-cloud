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

        $q = FileItem::query()->where('owner_id', $user->id);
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
        $file = FileItem::withTrashed()->where('owner_id', $user->id)->find($id);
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
            $hash = hash_file('sha256', $file->getRealPath());
            $existing = FileItem::where('owner_id', $user->id)->where('hash', $hash)->first();
            if ($existing) {
                if ($existing->trashed()) $existing->restore();
                if ($album) $this->attachToAlbum($album, $existing->id);
                $uploaded[] = $this->dto($existing);
                $duplicates++;
                continue;
            }
            $ext = strtolower($file->getClientOriginalExtension() ?: $file->guessExtension() ?: '');
            $mime = $file->getMimeType() ?: 'application/octet-stream';
            $kind = $this->kindFor($mime);
            $id = (string) Str::ulid();
            $disk = $this->storageDisk();
            $date = now();
            $folder = trim((string) $request->input('folder', ''), "/\\ ");
            $baseName = pathinfo($file->getClientOriginalName(), PATHINFO_FILENAME);
            $slug = Str::slug($baseName);
            if ($slug === '') $slug = 'file';
            $slug = substr($slug, 0, 80);
            $suffix = strtolower(Str::random(6));
            $filename = $slug . '-' . $suffix . ($ext ? '.' . $ext : '');

            // Organize by date (and optional user-selected folder/event/person name)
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
            $stored = $file->storeAs($dir, $filename, $disk);

            $record = FileItem::create([
                'id' => $id,
                'owner_id' => $user->id,
                'name' => $file->getClientOriginalName(),
                'original_name' => $file->getClientOriginalName(),
                'ext' => $ext,
                'mime' => $mime,
                'size' => $file->getSize() ?: 0,
                'kind' => $kind,
                'disk' => $disk,
                'path' => $stored,
                'hash' => $hash,
                'status' => 'ready',
            ]);
            if ($album) $this->attachToAlbum($album, $record->id);
            $uploaded[] = $this->dto($record);
        }

        if ($album && !empty($uploaded)) {
            $album->touch();
        }

        return response()->json(['files' => $uploaded, 'duplicates' => $duplicates], 201);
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
        // No thumbnail generation yet; serve original for images, 404 otherwise.
        $file = FileItem::withTrashed()->find($id);
        if (!$file) return response()->json(['error' => 'Not found'], 404);
        if ($file->kind === 'image' && Storage::disk($file->disk)->exists($file->path)) {
            return Storage::disk($file->disk)->response($file->path, $file->name, [
                'Content-Type' => $file->mime ?: 'image/jpeg',
                'Cache-Control' => 'private, max-age=3600',
            ]);
        }
        return response()->json(['error' => 'No thumbnail', 'code' => 'no_thumb'], 404);
    }

    public function preview(Request $request, string $id)
    {
        return $this->thumb($request, $id);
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
            Storage::disk($file->disk)->delete($file->path);
            $file->forceDelete();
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
                'delete' => (function () use ($file) { Storage::disk($file->disk)->delete($file->path); $file->forceDelete(); })(),
                default => null,
            };
        }
        return response()->json(['ok' => true, 'count' => $files->count()]);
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
            'albums' => [],
            'camera' => null,
            'lens' => null,
            'iso' => null,
            'fNumber' => null,
            'exposureTime' => null,
            'focalLength' => null,
            'gps' => null,
            'place' => null,
            'hasThumb' => $f->kind === 'image',
            'hasPreview' => $f->kind === 'image',
            'hlsStatus' => null,
            'error' => null,
            'hash' => $detail ? $f->hash : null,
        ];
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

<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Album;
use App\Models\FileItem;
use App\Models\Share;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class PublicShareController extends Controller
{
    public function index(Request $request)
    {
        $user = $this->user($request);
        if (!$user) return response()->json(['message' => 'Unauthenticated.'], 401);
        $shares = Share::where('owner_id', $user->id)->orderByDesc('created_at')->get()->map(fn ($s) => $this->dto($s));
        return response()->json(['shares' => $shares]);
    }

    public function store(Request $request)
    {
        $user = $this->user($request);
        if (!$user) return response()->json(['message' => 'Unauthenticated.'], 401);
        $data = $request->validate([
            'kind' => ['required', 'in:file,album'],
            'fileId' => ['nullable', 'string'],
            'albumId' => ['nullable', 'string'],
            'title' => ['nullable', 'string', 'max:200'],
            'password' => ['nullable', 'string', 'max:200'],
            'expiresAt' => ['nullable', 'date'],
            'allowDownload' => ['nullable', 'boolean'],
            'maxViews' => ['nullable', 'integer', 'min:1', 'max:100000'],
        ]);

        if ($data['kind'] === 'file') {
            $file = !empty($data['fileId']) ? FileItem::where('owner_id', $user->id)->find($data['fileId']) : null;
            if (!$file) return response()->json(['error' => 'File not found'], 404);
        } else {
            $album = !empty($data['albumId']) ? Album::where('owner_id', $user->id)->find($data['albumId']) : null;
            if (!$album) return response()->json(['error' => 'Album not found'], 404);
        }

        $share = Share::create([
            'id' => (string) Str::ulid(),
            'owner_id' => $user->id,
            'token' => Str::random(32),
            'kind' => $data['kind'],
            'file_id' => $data['kind'] === 'file' ? ($data['fileId'] ?? null) : null,
            'album_id' => $data['kind'] === 'album' ? ($data['albumId'] ?? null) : null,
            'title' => $data['title'] ?? null,
            'password_hash' => !empty($data['password']) ? Hash::make($data['password']) : null,
            'expires_at' => $data['expiresAt'] ?? null,
            'allow_download' => $data['allowDownload'] ?? true,
            'max_views' => $data['maxViews'] ?? null,
        ]);
        return response()->json(['share' => $this->dto($share)], 201);
    }

    public function update(Request $request, string $id)
    {
        $user = $this->user($request);
        if (!$user) return response()->json(['message' => 'Unauthenticated.'], 401);

        $query = ($user->role ?? 'user') === 'admin'
            ? Share::query()
            : Share::where('owner_id', $user->id);
        $share = $query->findOrFail($id);

        $data = $request->validate([
            'password' => ['sometimes', 'nullable', 'string', 'max:200'],
            'title' => ['sometimes', 'nullable', 'string', 'max:200'],
            'allowDownload' => ['sometimes', 'boolean'],
            'expiresAt' => ['sometimes', 'nullable', 'date'],
            'maxViews' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:100000'],
        ]);

        if (array_key_exists('password', $data)) {
            $pw = (string) ($data['password'] ?? '');
            if ($pw === '') {
                $share->password_hash = null;
            } elseif (strlen($pw) < 4) {
                return response()->json(['message' => 'Password must be at least 4 characters.'], 422);
            } else {
                $share->password_hash = Hash::make($pw);
            }
        }
        if (array_key_exists('title', $data)) $share->title = $data['title'];
        if (array_key_exists('allowDownload', $data)) $share->allow_download = (bool) $data['allowDownload'];
        if (array_key_exists('expiresAt', $data)) $share->expires_at = $data['expiresAt'];
        if (array_key_exists('maxViews', $data)) $share->max_views = $data['maxViews'];

        $share->save();
        return response()->json(['share' => $this->dto($share)]);
    }

    public function destroy(Request $request, string $id)
    {
        $user = $this->user($request);
        if (!$user) return response()->json(['message' => 'Unauthenticated.'], 401);
        $share = Share::where('owner_id', $user->id)->findOrFail($id);
        $share->revoked_at = now(); $share->save();
        return response()->json(['ok' => true]);
    }

    public function previewMeta(Request $request, string $token)
    {
        $index = public_path('index.html');
        if (!file_exists($index)) {
            return view('welcome');
        }

        $html = file_get_contents($index) ?: '';
        $share = Share::where('token', $token)->first();

        $title = 'Shared link · Filezee';
        $description = 'Private file sharing via Filezee.';

        if (!$share) {
            $title = 'Link not found · Filezee';
            $description = 'This share link could not be found.';
        } elseif ($share->revoked_at) {
            $title = 'Link revoked · Filezee';
            $description = 'This share link was revoked by its owner.';
        } elseif ($share->expires_at && $share->expires_at->isPast()) {
            $title = 'Link expired · Filezee';
            $description = 'This share link has expired.';
        } elseif ($share->max_views && $share->view_count >= $share->max_views) {
            $title = 'View limit reached · Filezee';
            $description = 'This share link has reached its maximum view limit.';
        } elseif (!empty($share->password_hash)) {
            $kindLabel = $share->kind === 'album' ? 'Protected album' : 'Protected file';
            $shareTitle = $share->title ?: $kindLabel;
            $title = $shareTitle . ' · Filezee';
            $ownerName = optional($share->owner)->name;
            $description = ($ownerName ? "{$ownerName} shared a password-protected " : 'Password-protected ')
                . ($share->kind === 'album' ? 'album' : 'file')
                . '. Enter the password to view.';
        } else {
            $file = $share->kind === 'file' ? FileItem::find($share->file_id) : null;
            $album = $share->kind === 'album' ? Album::find($share->album_id) : null;
            $name = $share->title ?: ($file?->name ?? $album?->name ?? 'Shared item');
            $title = $name . ' · Filezee';
            $ownerName = optional($share->owner)->name;
            if ($share->kind === 'album') {
                $count = $album ? $album->files()->count() : 0;
                $itemLabel = $count === 1 ? '1 item' : "{$count} items";
                $parts = ["Shared album ({$itemLabel})"];
                if ($ownerName) $parts[] = "by {$ownerName}";
                if ($album && $album->description) $parts[] = $album->description;
                $description = implode(' · ', $parts);
            } else {
                $description = $ownerName ? "Shared file by {$ownerName} · Original quality" : 'Shared file · Original quality';
            }
        }

        $e = static fn (string $v): string => htmlspecialchars($v, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $ogUrl = $e($request->fullUrl());
        $ogImage = $e(url('/icons/icon-512.png'));

        $meta = implode("\n    ", [
            '<meta name="robots" content="noindex, nofollow, noarchive" />',
            '<meta name="referrer" content="no-referrer" />',
            '<meta property="og:site_name" content="Filezee" />',
            '<meta property="og:type" content="website" />',
            '<meta property="og:url" content="' . $ogUrl . '" />',
            '<meta property="og:title" content="' . $e($title) . '" />',
            '<meta property="og:description" content="' . $e($description) . '" />',
            '<meta property="og:image" content="' . $ogImage . '" />',
            '<meta name="twitter:card" content="summary" />',
            '<meta name="twitter:title" content="' . $e($title) . '" />',
            '<meta name="twitter:description" content="' . $e($description) . '" />',
            '<meta name="twitter:image" content="' . $ogImage . '" />',
        ]);

        $html = preg_replace('/<title>.*?<\/title>/is', '<title>' . $e($title) . '</title>', $html, 1) ?? $html;
        $html = preg_replace(
            '/<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i',
            '<meta name="description" content="' . $e($description) . '" />' . "\n    " . $meta,
            $html,
            1
        ) ?? $html;

        return response($html, 200, [
            'Content-Type' => 'text/html; charset=UTF-8',
            'Cache-Control' => 'private, no-store',
        ])->withHeaders($this->securityHeaders());
    }

    public function showPublic(Request $request, string $token)
    {
        $share = $this->findActive($token);
        $needsPassword = $this->needsPassword($share, $request);

        if (!$needsPassword && $request->hasSession()) {
            $viewedKey = 'share_viewed_' . $share->id;
            if (!$request->session()->get($viewedKey)) {
                $share->increment('view_count');
                $share->refresh();
                $request->session()->put($viewedKey, true);
            }
        }

        $file = !$needsPassword && $share->kind === 'file' ? FileItem::find($share->file_id) : null;
        $album = !$needsPassword && $share->kind === 'album' ? Album::find($share->album_id) : null;
        $title = $needsPassword
            ? ($share->title ?: ($share->kind === 'album' ? 'Protected album' : 'Protected file'))
            : ($share->title ?: ($file?->name ?? $album?->name ?? 'Shared'));
        $fileCount = $needsPassword
            ? null
            : ($share->kind === 'file' ? ($file ? 1 : 0) : ($album ? $album->files()->count() : 0));

        return response()->json([
            'kind' => $share->kind,
            'title' => $title,
            'description' => $needsPassword ? '' : ($album?->description ?? ''),
            'ownerName' => optional($share->owner)->name ?? '',
            'allowDownload' => (bool) $share->allow_download,
            'expiresAt' => optional($share->expires_at)->toISOString(),
            'maxViews' => $share->max_views,
            'viewCount' => (int) $share->view_count,
            'fileCount' => $fileCount,
            'needsPassword' => $needsPassword,
            'passwordProtected' => !empty($share->password_hash),
            'file' => $file ? $this->fileDto($file) : null,
            'album' => $album ? ['id' => $album->id, 'name' => $album->name, 'description' => $album->description ?? ''] : null,
        ])->withHeaders($this->securityHeaders());
    }

    public function unlock(Request $request, string $token)
    {
        $share = $this->findActive($token);
        $password = (string) $request->input('password', '');
        if (empty($share->password_hash) || Hash::check($password, $share->password_hash)) {
            if ($request->hasSession()) {
                $request->session()->migrate(true);
                $request->session()->put('share_unlocked_' . $share->id, hash('sha256', (string) $share->password_hash));
            }
            return response()->json(['ok' => true])->withHeaders($this->securityHeaders());
        }
        return response()->json(['error' => 'Wrong password', 'code' => 'wrong_password'], 401);
    }

    public function lock(Request $request, string $token)
    {
        $share = Share::where('token', $token)->first();
        if ($share && $request->hasSession()) {
            $request->session()->forget('share_unlocked_' . $share->id);
        }
        return response()->json(['ok' => true]);
    }

    public function publicFiles(Request $request, string $token)
    {
        $share = $this->findActive($token);
        if ($this->needsPassword($share, $request)) return response()->json(['error' => 'Password required', 'code' => 'password_required'], 401);
        if ($share->kind === 'file') {
            $file = FileItem::find($share->file_id);
            $items = $file ? [$this->fileDto($file)] : [];
            return response()->json(['items' => $items, 'total' => count($items), 'limit' => 100, 'offset' => 0, 'hasMore' => false]);
        }
        $album = Album::find($share->album_id);
        if (!$album) {
            return response()->json(['items' => [], 'total' => 0, 'limit' => 100, 'offset' => 0, 'hasMore' => false]);
        }

        $limit = min(max((int) $request->input('limit', 60), 1), 500);
        $offset = max((int) $request->input('offset', 0), 0);
        $q = $album->files();
        $total = (clone $q)->count();
        $items = $q->skip($offset)->take($limit)->get()->map(fn ($f) => $this->fileDto($f))->values();

        return response()->json([
            'items' => $items,
            'total' => $total,
            'limit' => $limit,
            'offset' => $offset,
            'hasMore' => $offset + $items->count() < $total,
        ]);
    }

    public function publicFileThumb(Request $request, string $token, string $fileId) { return $this->publicFile($request, $token, $fileId, 'thumb'); }
    public function publicFilePreview(Request $request, string $token, string $fileId) { return $this->publicFile($request, $token, $fileId, 'preview'); }
    public function publicFileContent(Request $request, string $token, string $fileId) { return $this->publicFile($request, $token, $fileId, 'content'); }
    public function publicFileDownload(Request $request, string $token, string $fileId) { return $this->publicFile($request, $token, $fileId, 'download'); }

    public function publicDownloadAll(Request $request, string $token)
    {
        $share = $this->findActive($token);
        if ($this->needsPassword($share, $request)) {
            return response()->json(['error' => 'Password required', 'code' => 'password_required'], 401);
        }
        if (!$share->allow_download) {
            return response()->json(['error' => 'Downloads disabled'], 403);
        }

        if ($share->kind === 'file') {
            $file = FileItem::find($share->file_id);
            if (!$file || !Storage::disk($file->disk)->exists($file->path)) {
                return response()->json(['error' => 'Not found'], 404);
            }
            return Storage::disk($file->disk)->download($file->path, $file->name);
        }

        $album = Album::find($share->album_id);
        if (!$album) {
            return response()->json(['error' => 'Not found'], 404);
        }

        $files = $album->files()->get()->filter(fn (FileItem $f) => Storage::disk($f->disk)->exists($f->path))->values();
        if ($files->isEmpty()) {
            return response()->json(['error' => 'No files to download'], 404);
        }
        if ($files->count() === 1) {
            $single = $files->first();
            return Storage::disk($single->disk)->download($single->path, $single->name);
        }

        if (!class_exists(\ZipArchive::class)) {
            return response()->json(['error' => 'ZIP downloads are not supported on this server'], 501);
        }

        $tmpZip = tempnam(sys_get_temp_dir(), 'fz_zip_');
        if ($tmpZip === false) {
            return response()->json(['error' => 'Could not create archive'], 500);
        }

        $zip = new \ZipArchive();
        if ($zip->open($tmpZip, \ZipArchive::CREATE | \ZipArchive::OVERWRITE) !== true) {
            @unlink($tmpZip);
            return response()->json(['error' => 'Could not create archive'], 500);
        }

        $usedNames = [];
        foreach ($files as $f) {
            $name = $f->name ?: ($f->id . ($f->ext ? '.' . $f->ext : ''));
            if (isset($usedNames[$name])) {
                $usedNames[$name]++;
                $base = pathinfo($name, PATHINFO_FILENAME);
                $ext = pathinfo($name, PATHINFO_EXTENSION);
                $name = $base . ' (' . $usedNames[$name] . ')' . ($ext ? '.' . $ext : '');
            } else {
                $usedNames[$name] = 1;
            }
            $zip->addFromString($name, Storage::disk($f->disk)->get($f->path));
        }
        $zip->close();

        $downloadName = (Str::slug($share->title ?: $album->name ?: 'album') ?: 'album') . '.zip';
        return response()->download($tmpZip, $downloadName, ['Content-Type' => 'application/zip'])->deleteFileAfterSend(true);
    }

    private function publicFile(Request $request, string $token, string $fileId, string $mode)
    {
        $share = $this->findActive($token);
        if ($this->needsPassword($share, $request)) return response()->json(['error' => 'Password required', 'code' => 'password_required'], 401);
        if ($mode === 'download' && !$share->allow_download) return response()->json(['error' => 'Downloads disabled'], 403);
        $file = $this->fileInShare($share, $fileId);
        if (!$file) return response()->json(['error' => 'Not found'], 404);
        if (!Storage::disk($file->disk)->exists($file->path)) return response()->json(['error' => 'Missing'], 404);
        if ($mode === 'thumb' || $mode === 'preview') {
            if ($file->kind !== 'image') return response()->json(['error' => 'No thumbnail', 'code' => 'no_thumb'], 404);
            if ($mode === 'thumb') {
                $thumb = $file->ensureThumbnail();
                if ($thumb) {
                    return response()->file($thumb[0], array_merge([
                        'Content-Type' => $thumb[1],
                        'Cache-Control' => !empty($share->password_hash) ? 'private, no-store' : 'private, max-age=86400',
                    ], $this->securityHeaders()));
                }
            }
        }
        if ($mode === 'download') return Storage::disk($file->disk)->download($file->path, $file->name, $this->securityHeaders());
        $mime = strtolower($file->mime ?: 'application/octet-stream');
        $unsafeInline = in_array($mime, [
            'text/html',
            'application/xhtml+xml',
            'image/svg+xml',
            'text/xml',
            'application/xml',
            'application/javascript',
            'text/javascript',
        ], true);
        if ($unsafeInline) {
            return Storage::disk($file->disk)->download($file->path, $file->name, $this->securityHeaders());
        }
        return Storage::disk($file->disk)->response($file->path, $file->name, array_merge([
            'Content-Type' => $file->mime ?: 'application/octet-stream',
            'Cache-Control' => !empty($share->password_hash) ? 'private, no-store' : 'private, max-age=3600',
        ], $this->securityHeaders()));
    }

    private function securityHeaders(): array
    {
        return [
            'X-Content-Type-Options' => 'nosniff',
            'X-Robots-Tag' => 'noindex, nofollow, noarchive',
            'Referrer-Policy' => 'no-referrer',
        ];
    }

    private function fileInShare(Share $share, string $fileId): ?FileItem
    {
        if ($share->kind === 'file') return $share->file_id === $fileId ? FileItem::find($fileId) : null;
        $album = Album::find($share->album_id);
        if (!$album) return null;
        return $album->files()->where('files.id', $fileId)->first();
    }

    private function findActive(string $token): Share
    {
        $share = Share::where('token', $token)->first();
        if (!$share) abort(response()->json(['error' => 'Not found'], 404));
        if ($share->revoked_at) abort(response()->json(['error' => 'This link was revoked', 'code' => 'revoked'], 410));
        if ($share->expires_at && $share->expires_at->isPast()) abort(response()->json(['error' => 'This link has expired', 'code' => 'expired'], 410));
        if ($share->max_views && $share->view_count >= $share->max_views) abort(response()->json(['error' => 'View limit reached', 'code' => 'view_limit'], 410));
        return $share;
    }

    private function needsPassword(Share $share, Request $request): bool
    {
        if (empty($share->password_hash)) return false;
        if (!$request->hasSession()) return true;
        $stored = (string) $request->session()->get('share_unlocked_' . $share->id, '');
        return !hash_equals(hash('sha256', (string) $share->password_hash), $stored);
    }

    private function dto(Share $s): array {
        $file = $s->kind === 'file' ? FileItem::find($s->file_id) : null;
        $album = $s->kind === 'album' ? Album::find($s->album_id) : null;
        $expired = $s->expires_at ? $s->expires_at->isPast() : false;
        $exhausted = $s->max_views ? ($s->view_count >= $s->max_views) : false;
        $revoked = !empty($s->revoked_at);
        return [
            'id' => $s->id,
            'token' => $s->token,
            'kind' => $s->kind,
            'fileId' => $s->file_id,
            'albumId' => $s->album_id,
            'title' => $s->title ?: ($file?->name ?? $album?->name ?? 'Shared'),
            'targetName' => $file?->name ?? $album?->name,
            'allowDownload' => (bool) $s->allow_download,
            'maxViews' => $s->max_views,
            'viewCount' => (int) $s->view_count,
            'expiresAt' => optional($s->expires_at)->toISOString(),
            'createdAt' => optional($s->created_at)->toISOString(),
            'revokedAt' => optional($s->revoked_at)->toISOString(),
            'hasPassword' => !empty($s->password_hash),
            'expired' => $expired,
            'exhausted' => $exhausted,
            'active' => !$revoked && !$expired && !$exhausted,
            'url' => url('/s/' . $s->token),
            'fileName' => $file?->name,
            'albumName' => $album?->name,
        ];
    }

    private function fileDto(FileItem $f): array {
        return [
            'id'=>$f->id,'name'=>$f->name,'ext'=>$f->ext,'mime'=>$f->mime,'size'=>$f->size,'kind'=>$f->kind,
            'status'=>$f->status ?? 'ready','width'=>$f->width,'height'=>$f->height,'durationMs'=>$f->duration_ms,
            'takenAt'=>optional($f->taken_at)->toISOString(),'createdAt'=>optional($f->created_at)->toISOString(),
            'favorite'=>(bool)$f->favorite,'rating'=>(int)($f->rating ?? 0),'description'=>$f->description ?? '',
            'tags'=>[],'persons'=>[],'camera'=>null,'lens'=>null,'iso'=>null,'fNumber'=>null,'exposureTime'=>null,
            'focalLength'=>null,'gps'=>null,'place'=>null,'hasThumb'=>$this->isBrowserImage($f),'hasPreview'=>$this->isBrowserImage($f),
            'hlsStatus'=>null,'error'=>null,
        ];
    }

    private function isBrowserImage(FileItem $f): bool
    {
        if ($f->kind !== 'image') return false;
        return in_array(strtolower((string) $f->mime), [
            'image/jpeg',
            'image/jpg',
            'image/png',
            'image/gif',
            'image/webp',
            'image/avif',
            'image/bmp',
        ], true);
    }

    private function user(Request $request) { $user = $request->user(); if (!$user && $request->bearerToken()) { $at = \Laravel\Sanctum\PersonalAccessToken::findToken($request->bearerToken()); $user = $at?->tokenable; } return $user; }
}

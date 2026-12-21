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
            'kind' => ['required','in:file,album'],
            'fileId' => ['nullable','string'],
            'albumId' => ['nullable','string'],
            'title' => ['nullable','string','max:200'],
            'password' => ['nullable','string','max:200'],
            'expiresAt' => ['nullable','date'],
            'allowDownload' => ['nullable','boolean'],
            'maxViews' => ['nullable','integer','min:1','max:100000'],
        ]);
        $share = Share::create([
            'id' => (string) Str::ulid(),
            'owner_id' => $user->id,
            'token' => Str::random(32),
            'kind' => $data['kind'],
            'file_id' => $data['fileId'] ?? null,
            'album_id' => $data['albumId'] ?? null,
            'title' => $data['title'] ?? null,
            'password_hash' => !empty($data['password']) ? Hash::make($data['password']) : null,
            'expires_at' => $data['expiresAt'] ?? null,
            'allow_download' => $data['allowDownload'] ?? true,
            'max_views' => $data['maxViews'] ?? null,
        ]);
        return response()->json(['share' => $this->dto($share)], 201);
    }

    public function destroy(Request $request, string $id)
    {
        $user = $this->user($request);
        if (!$user) return response()->json(['message' => 'Unauthenticated.'], 401);
        $share = Share::where('owner_id', $user->id)->findOrFail($id);
        $share->revoked_at = now(); $share->save();
        return response()->json(['ok' => true]);
    }

    public function showPublic(Request $request, string $token)
    {
        $share = $this->findActive($token);
        $needsPassword = $this->needsPassword($share, $request);
        $file = $share->kind === 'file' ? FileItem::find($share->file_id) : null;
        $album = $share->kind === 'album' ? Album::find($share->album_id) : null;
        $title = $share->title ?: ($file?->name ?? $album?->name ?? 'Shared');
        return response()->json([
            'kind' => $share->kind,
            'title' => $title,
            'ownerName' => optional($share->owner)->name ?? '',
            'allowDownload' => (bool) $share->allow_download,
            'expiresAt' => optional($share->expires_at)->toISOString(),
            'maxViews' => $share->max_views,
            'viewCount' => $share->view_count,
            'needsPassword' => $needsPassword,
            'passwordProtected' => !empty($share->password_hash),
            'file' => $file ? $this->fileDto($file) : null,
            'album' => $album ? ['id'=>$album->id,'name'=>$album->name,'description'=>$album->description ?? ''] : null,
        ]);
    }

    public function unlock(Request $request, string $token)
    {
        $share = Share::where('token', $token)->firstOrFail();
        $password = (string) $request->input('password', '');
        if (empty($share->password_hash) || Hash::check($password, $share->password_hash)) {
            if ($request->hasSession()) $request->session()->put('share_unlocked_'.$share->id, true);
            return response()->json(['ok' => true]);
        }
        return response()->json(['error' => 'Wrong password', 'code' => 'wrong_password'], 401);
    }

    public function publicFiles(Request $request, string $token)
    {
        $share = $this->findActive($token);
        if ($this->needsPassword($share, $request)) return response()->json(['error' => 'Password required', 'code' => 'password_required'], 401);
        if ($share->kind === 'file') {
            $file = FileItem::find($share->file_id);
            $items = $file ? [ $this->fileDto($file) ] : [];
            return response()->json(['items' => $items, 'total' => count($items), 'limit' => 100, 'offset' => 0, 'hasMore' => false]);
        }
        $album = Album::find($share->album_id);
        $items = $album ? $album->files()->get()->map(fn ($f) => $this->fileDto($f))->values() : collect();
        return response()->json(['items' => $items, 'total' => $items->count(), 'limit' => $items->count(), 'offset' => 0, 'hasMore' => false]);
    }

    public function publicFileThumb(Request $request, string $token, string $fileId) { return $this->publicFile($request, $token, $fileId, 'thumb'); }
    public function publicFilePreview(Request $request, string $token, string $fileId) { return $this->publicFile($request, $token, $fileId, 'preview'); }
    public function publicFileContent(Request $request, string $token, string $fileId) { return $this->publicFile($request, $token, $fileId, 'content'); }
    public function publicFileDownload(Request $request, string $token, string $fileId) { return $this->publicFile($request, $token, $fileId, 'download'); }

    public function publicDownloadAll(Request $request, string $token)
    {
        return response()->json(['error' => 'Zip download not implemented yet'], 501);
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
        }
        if ($mode === 'download') return Storage::disk($file->disk)->download($file->path, $file->name);
        return Storage::disk($file->disk)->response($file->path, $file->name, [
            'Content-Type' => $file->mime ?: 'application/octet-stream',
            'Cache-Control' => 'private, max-age=3600',
        ]);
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
        return !($request->hasSession() && $request->session()->get('share_unlocked_'.$share->id));
    }

    private function dto(Share $s): array {
        $file = $s->kind === 'file' ? FileItem::find($s->file_id) : null;
        $album = $s->kind === 'album' ? Album::find($s->album_id) : null;
        $expired = $s->expires_at ? $s->expires_at->isPast() : false;
        $limitReached = $s->max_views ? ($s->view_count >= $s->max_views) : false;
        $revoked = !empty($s->revoked_at);
        return [
            'id' => $s->id,
            'token' => $s->token,
            'kind' => $s->kind,
            'fileId' => $s->file_id,
            'albumId' => $s->album_id,
            'title' => $s->title ?: ($file?->name ?? $album?->name ?? 'Shared'),
            'allowDownload' => (bool) $s->allow_download,
            'maxViews' => $s->max_views,
            'viewCount' => (int) $s->view_count,
            'expiresAt' => optional($s->expires_at)->toISOString(),
            'createdAt' => optional($s->created_at)->toISOString(),
            'revokedAt' => optional($s->revoked_at)->toISOString(),
            'hasPassword' => !empty($s->password_hash),
            'expired' => $expired,
            'active' => !$revoked && !$expired && !$limitReached,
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
            'focalLength'=>null,'gps'=>null,'place'=>null,'hasThumb'=>$f->kind==='image','hasPreview'=>$f->kind==='image',
            'hlsStatus'=>null,'error'=>null,
        ];
    }

    private function user(Request $request) { $user = $request->user(); if (!$user && $request->bearerToken()) { $at = \Laravel\Sanctum\PersonalAccessToken::findToken($request->bearerToken()); $user = $at?->tokenable; } return $user; }
}

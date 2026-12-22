<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;

class SettingsController extends Controller
{
    public function bootstrap()
    {
        $hasUsers = \App\Models\User::query()->exists();
        return response()->json([
            'needsSetup' => !$hasUsers,
            'allowRegistration' => true,
            'appName' => config('app.name', 'Filezee'),
            'version' => '0.1.0',
        ]);
    }

    public function settings(Request $request)
    {
        $user = $request->user();
        if (!$user && $request->bearerToken()) {
            $accessToken = \Laravel\Sanctum\PersonalAccessToken::findToken($request->bearerToken());
            $user = $accessToken?->tokenable;
        }
        return response()->json([
            'allowRegistration' => true,
            'appName' => config('app.name', 'Filezee'),
            'isAdmin' => $user?->isAdmin() ?? false,
            'capabilities' => [
                'ffmpeg' => false,
                'ffprobe' => false,
                'videoThumbnails' => false,
                'hls' => false,
            ],
        ]);
    }

    public function updateSettings(Request $request)
    {
        $user = $request->user();
        if (!$user || !$user->isAdmin()) return response()->json(['message' => 'Admin access required.'], 403);
        // Minimal: accept but keep env-driven for now.
        return response()->json(['ok' => true]);
    }

    public function albumStats(Request $request)
    {
        $user = $request->user();
        if (!$user || !$user->isAdmin()) return response()->json(['message' => 'Admin access required.'], 403);

        $albums = \App\Models\Album::withCount('files')->orderByDesc('updated_at')->get();
        $items = $albums->map(function ($album) {
            $shareViews = (int) \App\Models\Share::where('album_id', $album->id)->sum('view_count');
            $shareCount = (int) \App\Models\Share::where('album_id', $album->id)->count();
            return [
                'id' => $album->id,
                'name' => $album->name,
                'file_count' => (int) $album->files_count,
                'share_count' => $shareCount,
                'view_count' => $shareViews,
                'created_at' => optional($album->created_at)->toISOString(),
                'updated_at' => optional($album->updated_at)->toISOString(),
            ];
        });

        return response()->json(['albums' => $items]);
    }

    public function stats(Request $request)
    {
        $user = $this->user($request);
        if (!$user) {
            return response()->json([
                'totals' => [
                    'files' => 0, 'images' => 0, 'videos' => 0, 'audio' => 0, 'other' => 0,
                    'favorites' => 0, 'processing' => 0, 'trash' => 0, 'bytes' => 0, 'trash_bytes' => 0,
                    'albums' => 0, 'tags' => 0, 'persons' => 0, 'shares' => 0,
                ],
                'recent' => [],
                'capabilities' => ['ffmpeg' => false, 'ffprobe' => false, 'videoThumbnails' => false, 'hls' => false],
                'queue' => [],
            ]);
        }

        $files = \App\Models\FileItem::where('owner_id', $user->id);
        $trashed = \App\Models\FileItem::onlyTrashed()->where('owner_id', $user->id);

        $totals = [
            'files' => (clone $files)->count(),
            'images' => (clone $files)->where('kind', 'image')->count(),
            'videos' => (clone $files)->where('kind', 'video')->count(),
            'audio' => (clone $files)->where('kind', 'audio')->count(),
            'other' => (clone $files)->whereNotIn('kind', ['image', 'video', 'audio'])->count(),
            'favorites' => (clone $files)->where('favorite', true)->count(),
            'processing' => (clone $files)->where('status', 'processing')->count(),
            'trash' => (clone $trashed)->count(),
            'bytes' => (int) ((clone $files)->sum('size') ?? 0),
            'trash_bytes' => (int) ((clone $trashed)->sum('size') ?? 0),
            'albums' => (int) \App\Models\Album::where('owner_id', $user->id)->count(),
            'tags' => (int) \App\Models\Tag::where('owner_id', $user->id)->count(),
            'persons' => (int) \App\Models\Person::where('owner_id', $user->id)->count(),
            'shares' => (int) \App\Models\Share::where('owner_id', $user->id)->count(),
        ];

        $recent = (clone $files)->orderByDesc('created_at')->limit(12)->get()->map(function ($f) {
            $isImage = $f->kind === 'image';
            return [
                'id' => $f->id,
                'name' => $f->name,
                'ext' => $f->ext,
                'mime' => $f->mime,
                'size' => (int) $f->size,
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
                'hasThumb' => $isImage,
                'hasPreview' => $isImage,
                'hlsStatus' => null,
                'error' => null,
                'hash' => null,
            ];
        })->values();

        return response()->json([
            'totals' => $totals,
            'recent' => $recent,
            'capabilities' => ['ffmpeg' => false, 'ffprobe' => false, 'videoThumbnails' => false, 'hls' => false],
            'queue' => [],
        ]);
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

    public function map(Request $request)
    {
        return response()->json(['items' => []]);
    }
}

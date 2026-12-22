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
        return response()->json([
            'totals' => [
                'files' => 0, 'images' => 0, 'videos' => 0, 'audio' => 0, 'other' => 0,
                'favorites' => 0, 'processing' => 0, 'trash' => 0, 'bytes' => 0, 'trash_bytes' => 0,
                'albums' => 0, 'tags' => 0, 'persons' => 0, 'shares' => 0,
            ],
            'recent' => [],
            'capabilities' => [
                'ffmpeg' => false,
                'ffprobe' => false,
                'videoThumbnails' => false,
                'hls' => false,
            ],
            'queue' => [],
        ]);
    }

    public function map(Request $request)
    {
        return response()->json(['items' => []]);
    }
}

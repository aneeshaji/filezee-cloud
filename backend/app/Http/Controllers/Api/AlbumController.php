<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Album;
use App\Models\FileItem;
use App\Models\Share;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class AlbumController extends Controller
{
    public function index(Request $request)
    {
        $user = $this->user($request);
        if (!$user) return response()->json(['message' => 'Unauthenticated.'], 401);
        $albums = Album::where('owner_id', $user->id)->orderByDesc('updated_at')->get();
        $items = $albums->map(function (Album $a) {
            $count = $a->files()->count();
            $cover = $a->cover_file_id ?: $a->files()->orderByPivot('position')->value('files.id');
            $shareViews = (int) \App\Models\Share::where('album_id', $a->id)->sum('view_count');
            $shareCount = (int) \App\Models\Share::where('album_id', $a->id)->count();
            return [
                'id' => $a->id,
                'name' => $a->name,
                'description' => $a->description ?? '',
                'created_at' => optional($a->created_at)->toISOString(),
                'updated_at' => optional($a->updated_at)->toISOString(),
                'file_count' => $count,
                'cover_id' => $cover,
                'share_count' => $shareCount,
                'view_count' => $shareViews,
            ];
        });
        return response()->json(['albums' => $items]);
    }

    public function store(Request $request)
    {
        $user = $this->user($request);
        if (!$user) return response()->json(['message' => 'Unauthenticated.'], 401);
        $data = $request->validate(['name' => ['required', 'string', 'max:120'], 'description' => ['nullable', 'string', 'max:2000']]);
        $album = Album::create(['id' => (string) Str::ulid(), 'owner_id' => $user->id, 'name' => $data['name'], 'description' => $data['description'] ?? null]);
        return response()->json(['id' => $album->id, 'album' => $album], 201);
    }

    public function show(Request $request, string $id)
    {
        $user = $this->user($request);
        if (!$user) return response()->json(['message' => 'Unauthenticated.'], 401);
        $album = Album::where('owner_id', $user->id)->find($id);
        if (!$album) return response()->json(['error' => 'Not found'], 404);
        return response()->json(['album' => [
            'id' => $album->id,
            'name' => $album->name,
            'description' => $album->description ?? '',
            'createdAt' => optional($album->created_at)->toISOString(),
            'updatedAt' => optional($album->updated_at)->toISOString(),
            'coverId' => $album->cover_file_id,
        ]]);
    }

    public function update(Request $request, string $id)
    {
        $user = $this->user($request);
        if (!$user) return response()->json(['message' => 'Unauthenticated.'], 401);
        $album = Album::where('owner_id', $user->id)->find($id);
        if (!$album) return response()->json(['error' => 'Not found'], 404);
        $data = $request->validate(['name' => ['sometimes', 'string', 'max:120'], 'description' => ['sometimes', 'nullable', 'string', 'max:2000']]);
        $album->fill($data); $album->save();
        return response()->json(['ok' => true]);
    }

    public function destroy(Request $request, string $id)
    {
        $user = $this->user($request);
        if (!$user) return response()->json(['message' => 'Unauthenticated.'], 401);
        $album = Album::where('owner_id', $user->id)->find($id);
        if (!$album) return response()->json(['error' => 'Not found'], 404);
        $deleteFiles = $request->boolean('deleteFiles') || $request->boolean('delete_files');
        if ($deleteFiles) {
            $files = $album->files()->withTrashed()->get();
            foreach ($files as $file) {
                if ((string) $file->owner_id === (string) $user->id) {
                    $file->purge();
                }
            }
        } else {
            $album->files()->detach();
        }
        Share::where('kind', 'album')->where('album_id', $album->id)->delete();
        $album->delete();
        return response()->json(['ok' => true]);
    }

    public function addFiles(Request $request, string $id)
    {
        $user = $this->user($request);
        if (!$user) return response()->json(['message' => 'Unauthenticated.'], 401);
        $album = Album::where('owner_id', $user->id)->find($id);
        if (!$album) return response()->json(['error' => 'Not found'], 404);
        $ids = (array) $request->input('ids', []);
        $pos = (int) ($album->files()->max('album_file.position') ?? 0);
        foreach ($ids as $fid) {
            $file = FileItem::where('owner_id', $user->id)->find($fid);
            if (!$file) continue;
            $pos++;
            $album->files()->syncWithoutDetaching([$fid => ['position' => $pos]]);
        }
        $album->touch();
        return response()->json(['ok' => true]);
    }

    public function removeFile(Request $request, string $id, string $fileId)
    {
        $user = $this->user($request);
        if (!$user) return response()->json(['message' => 'Unauthenticated.'], 401);
        $album = Album::where('owner_id', $user->id)->find($id);
        if (!$album) return response()->json(['error' => 'Not found'], 404);
        $album->files()->detach($fileId);
        $album->touch();
        return response()->json(['ok' => true]);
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

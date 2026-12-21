<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Tag;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class TagController extends Controller
{
    public function index(Request $request)
    {
        $user = $this->user($request);
        if (!$user) return response()->json(['message' => 'Unauthenticated.'], 401);
        $tags = Tag::where('owner_id', $user->id)->orderBy('name')->get()->map(fn ($t) => [
            'id' => $t->id, 'name' => $t->name, 'color' => $t->color, 'fileCount' => $t->files()->count(),
        ]);
        return response()->json(['tags' => $tags]);
    }
    public function store(Request $request)
    {
        $user = $this->user($request);
        if (!$user) return response()->json(['message' => 'Unauthenticated.'], 401);
        $data = $request->validate(['name' => ['required', 'string', 'max:60'], 'color' => ['nullable', 'string', 'max:20']]);
        $tag = Tag::firstOrCreate(['owner_id' => $user->id, 'name' => $data['name']], ['id' => (string) Str::ulid(), 'color' => $data['color'] ?? null]);
        return response()->json(['tag' => $tag], 201);
    }
    public function update(Request $request, string $id)
    {
        $user = $this->user($request);
        if (!$user) return response()->json(['message' => 'Unauthenticated.'], 401);
        $tag = Tag::where('owner_id', $user->id)->findOrFail($id);
        $tag->fill($request->validate(['name' => ['sometimes','string','max:60'], 'color' => ['sometimes','nullable','string','max:20']]))->save();
        return response()->json(['ok' => true]);
    }
    public function destroy(Request $request, string $id)
    {
        $user = $this->user($request);
        if (!$user) return response()->json(['message' => 'Unauthenticated.'], 401);
        $tag = Tag::where('owner_id', $user->id)->findOrFail($id);
        $tag->files()->detach();
        $tag->delete();
        return response()->json(['ok' => true]);
    }
    private function user(Request $request) { $user = $request->user(); if (!$user && $request->bearerToken()) { $at = \Laravel\Sanctum\PersonalAccessToken::findToken($request->bearerToken()); $user = $at?->tokenable; } return $user; }
}

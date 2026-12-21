<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Person;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class PersonController extends Controller
{
    public function index(Request $request)
    {
        $user = $this->user($request);
        if (!$user) return response()->json(['message' => 'Unauthenticated.'], 401);
        $people = Person::where('owner_id', $user->id)->orderBy('name')->get()->map(fn ($p) => [
            'id' => $p->id, 'name' => $p->name, 'fileCount' => $p->files()->count(), 'coverId' => $p->cover_file_id,
        ]);
        return response()->json(['persons' => $people]);
    }
    public function store(Request $request)
    {
        $user = $this->user($request);
        if (!$user) return response()->json(['message' => 'Unauthenticated.'], 401);
        $data = $request->validate(['name' => ['required', 'string', 'max:80']]);
        $p = Person::firstOrCreate(['owner_id' => $user->id, 'name' => $data['name']], ['id' => (string) Str::ulid()]);
        return response()->json(['person' => $p], 201);
    }
    public function update(Request $request, string $id)
    {
        $user = $this->user($request);
        if (!$user) return response()->json(['message' => 'Unauthenticated.'], 401);
        $p = Person::where('owner_id', $user->id)->findOrFail($id);
        $p->fill($request->validate(['name' => ['sometimes','string','max:80']]))->save();
        return response()->json(['ok' => true]);
    }
    public function destroy(Request $request, string $id)
    {
        $user = $this->user($request);
        if (!$user) return response()->json(['message' => 'Unauthenticated.'], 401);
        $p = Person::where('owner_id', $user->id)->findOrFail($id);
        $p->files()->detach();
        $p->delete();
        return response()->json(['ok' => true]);
    }
    private function user(Request $request) { $user = $request->user(); if (!$user && $request->bearerToken()) { $at = \Laravel\Sanctum\PersonalAccessToken::findToken($request->bearerToken()); $user = $at?->tokenable; } return $user; }
}

<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rule;

class AdminUserController extends Controller
{
    public function index(Request $request)
    {
        $admin = $this->admin($request);
        if (!$admin) return response()->json(['message' => 'Admin access required.'], 403);

        $users = User::query()->orderByDesc('created_at')->get()->map(fn (User $u) => $this->dto($u));
        return response()->json(['users' => $users]);
    }

    public function store(Request $request)
    {
        $admin = $this->admin($request);
        if (!$admin) return response()->json(['message' => 'Admin access required.'], 403);

        $data = $request->validate([
            'name' => ['required', 'string', 'max:100'],
            'email' => ['required', 'email', 'max:255', 'unique:users,email'],
            'password' => ['required', 'string', 'min:8'],
            'role' => ['required', Rule::in(['admin', 'user'])],
        ]);

        $user = User::create([
            'name' => $data['name'],
            'email' => $data['email'],
            'password' => $data['password'],
            'role' => $data['role'],
        ]);

        return response()->json(['user' => $this->dto($user)], 201);
    }

    public function update(Request $request, string $id)
    {
        $admin = $this->admin($request);
        if (!$admin) return response()->json(['message' => 'Admin access required.'], 403);

        $user = User::find($id);
        if (!$user) return response()->json(['message' => 'User not found.'], 404);

        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:100'],
            'email' => ['sometimes', 'email', 'max:255', Rule::unique('users', 'email')->ignore($user->id)],
            'role' => ['sometimes', Rule::in(['admin', 'user'])],
            'password' => ['sometimes', 'nullable', 'string', 'min:8'],
        ]);

        if (($data['role'] ?? $user->role) !== 'admin' && $user->isAdmin() && User::where('role', 'admin')->count() <= 1) {
            return response()->json(['message' => 'Cannot demote the last admin.'], 422);
        }

        if (isset($data['name'])) $user->name = $data['name'];
        if (isset($data['email'])) $user->email = $data['email'];
        if (isset($data['role'])) $user->role = $data['role'];
        if (!empty($data['password'])) $user->password = $data['password'];
        $user->save();

        return response()->json(['user' => $this->dto($user)]);
    }

    public function destroy(Request $request, string $id)
    {
        $admin = $this->admin($request);
        if (!$admin) return response()->json(['message' => 'Admin access required.'], 403);

        $user = User::find($id);
        if (!$user) return response()->json(['message' => 'User not found.'], 404);
        if ($user->id === $admin->id) return response()->json(['message' => 'You cannot delete your own account.'], 422);
        if ($user->isAdmin() && User::where('role', 'admin')->count() <= 1) {
            return response()->json(['message' => 'Cannot delete the last admin.'], 422);
        }

        $user->tokens()->delete();
        $user->delete();
        return response()->json(['ok' => true]);
    }

    private function dto(User $user): array
    {
        return [
            'id' => (string) $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'role' => $user->role,
            'created_at' => optional($user->created_at)->toISOString(),
            'last_login_at' => optional($user->last_login_at)->toISOString(),
        ];
    }

    private function admin(Request $request): ?User
    {
        $user = $request->user();
        if (!$user && $request->bearerToken()) {
            $accessToken = \Laravel\Sanctum\PersonalAccessToken::findToken($request->bearerToken());
            $user = $accessToken?->tokenable;
        }
        return ($user && $user->isAdmin()) ? $user : null;
    }
}

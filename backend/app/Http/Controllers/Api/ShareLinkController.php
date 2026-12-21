<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ShareLink;
use App\Models\ShareLinkPermission;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class ShareLinkController extends Controller
{
    public function index(Request $request)
    {
        $user = $request->user();

        $owned = ShareLink::where('owner_id', $user->id)
            ->with(['permissions.user:id,name,email'])
            ->latest()
            ->get();

        $sharedWithMe = ShareLink::whereHas('permissions', function ($q) use ($user) {
            $q->where('user_id', $user->id)->orWhere('email', $user->email);
        })
            ->with(['owner:id,name,email'])
            ->latest()
            ->get()
            ->map(function (ShareLink $link) use ($user) {
                $link->setAttribute('my_permission', $link->permissionFor($user));
                return $link;
            });

        return response()->json([
            'owned' => $owned,
            'shared_with_me' => $sharedWithMe,
        ]);
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'title' => ['nullable', 'string', 'max:255'],
            'target_url' => ['nullable', 'string', 'max:2048'],
            'default_permission' => ['nullable', Rule::in(ShareLinkPermission::PERMISSIONS)],
            'expires_at' => ['nullable', 'date'],
        ]);

        $link = ShareLink::create([
            'owner_id' => $request->user()->id,
            'token' => Str::random(40),
            'title' => $validated['title'] ?? null,
            'target_url' => $validated['target_url'] ?? null,
            'default_permission' => $validated['default_permission'] ?? 'view',
            'expires_at' => $validated['expires_at'] ?? null,
            'is_active' => true,
        ]);

        return response()->json([
            'share' => $link->load('permissions.user:id,name,email'),
            'share_url' => $this->shareUrl($link),
        ], 201);
    }

    public function showByToken(Request $request, string $token)
    {
        $link = ShareLink::where('token', $token)->with(['owner:id,name,email', 'permissions.user:id,name,email'])->firstOrFail();

        $user = $request->user();
        if (!$user && $request->bearerToken()) {
            $accessToken = \Laravel\Sanctum\PersonalAccessToken::findToken($request->bearerToken());
            $user = $accessToken?->tokenable;
        }
        $permission = $link->permissionFor($user);
        $isOwner = $user && $user->id === $link->owner_id;
        $isAdmin = $user?->isAdmin() ?? false;

        // Public metadata is limited; full details require access.
        if (!$link->isAccessible()) {
            return response()->json(['message' => 'This share link is inactive or expired.'], 410);
        }

        $canView = $isOwner || $isAdmin || $permission !== null || $link->default_permission === 'view';

        if (!$canView) {
            return response()->json([
                'token' => $link->token,
                'title' => $link->title,
                'owner' => $link->owner,
                'message' => 'You do not have permission to view this link.',
            ], 403);
        }

        return response()->json([
            'share' => [
                'id' => $isOwner || $isAdmin ? $link->id : null,
                'token' => $link->token,
                'title' => $link->title,
                'target_url' => $link->target_url,
                'is_active' => $link->is_active,
                'expires_at' => $link->expires_at,
                'owner' => $link->owner,
                'permissions' => ($isOwner || $isAdmin) ? $link->permissions : [],
            ],
            'my_permission' => $isOwner ? 'owner' : ($permission ?? $link->default_permission),
            'share_url' => $this->shareUrl($link),
        ]);
    }

    public function addPermission(Request $request, ShareLink $share)
    {
        $this->authorizeManage($request, $share);

        $validated = $request->validate([
            'email' => ['required_without:user_id', 'nullable', 'email', 'max:255'],
            'user_id' => ['required_without:email', 'nullable', 'integer', 'exists:users,id'],
            'permission' => ['required', Rule::in(ShareLinkPermission::PERMISSIONS)],
        ]);

        $userId = $validated['user_id'] ?? null;
        $email = $validated['email'] ?? null;
        if ($userId && !$email) {
            $email = User::where('id', $userId)->value('email');
        }
        if (!$userId && $email) {
            $userId = User::where('email', $email)->value('id');
        }

        if ($userId && (int) $userId === (int) $share->owner_id) {
            return response()->json(['message' => 'Owner already has full access.'], 422);
        }

        $permission = ShareLinkPermission::updateOrCreate(
            [
                'share_link_id' => $share->id,
                'email' => $email,
            ],
            [
                'user_id' => $userId,
                'permission' => $validated['permission'],
            ]
        );

        return response()->json([
            'message' => 'Permission saved.',
            'permission' => $permission->load('user:id,name,email'),
        ], 201);
    }

    public function updatePermission(Request $request, ShareLink $share, ShareLinkPermission $permission)
    {
        $this->authorizeManage($request, $share);
        if ($permission->share_link_id !== $share->id) {
            abort(404);
        }

        $validated = $request->validate([
            'permission' => ['required', Rule::in(ShareLinkPermission::PERMISSIONS)],
        ]);

        $permission->update(['permission' => $validated['permission']]);

        return response()->json([
            'message' => 'Permission updated.',
            'permission' => $permission->load('user:id,name,email'),
        ]);
    }

    public function removePermission(Request $request, ShareLink $share, ShareLinkPermission $permission)
    {
        $this->authorizeManage($request, $share);
        if ($permission->share_link_id !== $share->id) {
            abort(404);
        }
        $permission->delete();

        return response()->json(['message' => 'Permission removed.']);
    }

    public function destroy(Request $request, ShareLink $share)
    {
        $this->authorizeManage($request, $share);
        $share->update(['is_active' => false]);

        return response()->json(['message' => 'Share link revoked.']);
    }

    private function authorizeManage(Request $request, ShareLink $share): void
    {
        $user = $request->user();
        $isOwner = $user && $user->id === $share->owner_id;
        $isAdmin = $user?->isAdmin() ?? false;
        $hasOwnerPermission = $share->permissions()
            ->where(function ($q) use ($user) {
                $q->where('user_id', $user->id)->orWhere('email', $user->email);
            })
            ->where('permission', 'owner')
            ->exists();

        if (!$isOwner && !$isAdmin && !$hasOwnerPermission) {
            abort(403, 'You do not have permission to manage this share link.');
        }
    }

    private function shareUrl(ShareLink $link): string
    {
        $base = rtrim(config('app.url'), '/');
        return $base . '/s/' . $link->token;
    }
}

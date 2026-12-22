<?php

use App\Http\Controllers\Api\AdminUserController;
use App\Http\Controllers\Api\AlbumController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\FileController;
use App\Http\Controllers\Api\PersonController;
use App\Http\Controllers\Api\PublicShareController;
use App\Http\Controllers\Api\SettingsController;
use App\Http\Controllers\Api\ShareLinkController;
use App\Http\Controllers\Api\TagController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Route;

Route::prefix('auth')->group(function () {
    Route::post('/register', [AuthController::class, 'register']);
    Route::post('/login', [AuthController::class, 'login']);
    Route::get('/me', [AuthController::class, 'me']);

    Route::middleware('auth:sanctum')->group(function () {
        Route::post('/logout', [AuthController::class, 'logout']);
        Route::get('/sessions', function (Request $request) {
            $token = $request->user()?->currentAccessToken();
            return response()->json(['sessions' => [[
                'id' => (string) ($token?->id ?? 'current'),
                'created_at' => optional($token?->created_at)->toISOString(),
                'expires_at' => optional($token?->expires_at)->toISOString(),
                'user_agent' => substr((string) $request->userAgent(), 0, 200),
                'ip' => $request->ip(),
                'isCurrent' => true,
            ]]]);
        });
        Route::delete('/sessions/{id}', function () { return response()->json(['ok' => true]); });
        Route::patch('/profile', function (Request $request) {
            $data = $request->validate(['name' => ['required','string','max:100'], 'email' => ['required','email','max:255']]);
            $user = $request->user();
            $user->fill($data); $user->save();
            return response()->json(['ok' => true, 'user' => $user]);
        });
        Route::post('/password', function (Request $request) {
            $data = $request->validate(['current' => ['required','string'], 'next' => ['required','string','min:8']]);
            $user = $request->user();
            if (!Hash::check($data['current'], $user->password)) return response()->json(['error' => 'Current password is incorrect', 'code' => 'bad_password'], 422);
            $user->password = $data['next'];
            $user->save();
            $current = $user->currentAccessToken();
            $user->tokens()->where('id', '!=', $current?->id)->delete();
            return response()->json(['ok' => true]);
        });
    });
});

// Public share-link lookup (friend permission model)
Route::get('/share-links/{token}', [ShareLinkController::class, 'showByToken']);

// Filezee public share (file/album share links used by the UI)
Route::middleware([
    \Illuminate\Cookie\Middleware\EncryptCookies::class,
    \Illuminate\Cookie\Middleware\AddQueuedCookiesToResponse::class,
    \Illuminate\Session\Middleware\StartSession::class,
])->group(function () {
    Route::get('/public/shares/{token}', [PublicShareController::class, 'showPublic']);
    Route::post('/public/shares/{token}/unlock', [PublicShareController::class, 'unlock'])->middleware('throttle:10,1');
    Route::post('/public/shares/{token}/lock', [PublicShareController::class, 'lock']);
    Route::get('/public/shares/{token}/files', [PublicShareController::class, 'publicFiles']);
    Route::get('/public/shares/{token}/files/{fileId}/thumb', [PublicShareController::class, 'publicFileThumb']);
    Route::get('/public/shares/{token}/files/{fileId}/preview', [PublicShareController::class, 'publicFilePreview']);
    Route::get('/public/shares/{token}/files/{fileId}/content', [PublicShareController::class, 'publicFileContent']);
    Route::get('/public/shares/{token}/files/{fileId}/download', [PublicShareController::class, 'publicFileDownload']);
    Route::post('/public/shares/{token}/files/{fileId}/hls', function () { return response()->json(['error' => 'ffmpeg not available', 'code' => 'ffmpeg_missing'], 503); });
    Route::get('/public/shares/{token}/download', [PublicShareController::class, 'publicDownloadAll']);
});

// Filezee UI compatibility
Route::get('/auth/bootstrap', [SettingsController::class, 'bootstrap']);
Route::get('/settings', [SettingsController::class, 'settings']);
Route::get('/stats', [SettingsController::class, 'stats']);
Route::get('/map', [SettingsController::class, 'map']);

Route::get('/files', [FileController::class, 'index']);
Route::get('/files/{id}', [FileController::class, 'show']);
Route::get('/files/{id}/thumb', [FileController::class, 'thumb']);
Route::get('/files/{id}/preview', [FileController::class, 'preview']);
Route::get('/files/{id}/content', [FileController::class, 'content']);
Route::get('/files/{id}/download', [FileController::class, 'download']);

Route::get('/albums', [AlbumController::class, 'index']);
Route::get('/albums/{id}', [AlbumController::class, 'show']);

Route::get('/tags', [TagController::class, 'index']);
Route::get('/persons', [PersonController::class, 'index']);

Route::get('/shares', [PublicShareController::class, 'index']);

Route::middleware('auth:sanctum')->group(function () {
    Route::post('/upload', [FileController::class, 'upload']);
    Route::post('/upload/init', [FileController::class, 'initChunkedUpload']);
    Route::post('/upload/chunk', [FileController::class, 'uploadChunk']);
    Route::post('/upload/complete', [FileController::class, 'completeChunkedUpload']);
    Route::delete('/upload/{uploadId}', [FileController::class, 'abortChunkedUpload']);
    Route::patch('/files/{id}', [FileController::class, 'update']);
    Route::delete('/files/{id}', [FileController::class, 'destroy']);
    Route::post('/files/{id}/restore', [FileController::class, 'restore']);
    Route::post('/files/bulk', [FileController::class, 'bulk']);
    Route::post('/files/zip', function () { return response()->json(['error' => 'Not implemented'], 501); });
    Route::post('/files/{id}/hls', function () { return response()->json(['error' => 'ffmpeg not available', 'code' => 'ffmpeg_missing'], 503); });

    Route::post('/albums', [AlbumController::class, 'store']);
    Route::patch('/albums/{id}', [AlbumController::class, 'update']);
    Route::delete('/albums/{id}', [AlbumController::class, 'destroy']);
    Route::post('/albums/{id}/files', [AlbumController::class, 'addFiles']);
    Route::delete('/albums/{id}/files/{fileId}', [AlbumController::class, 'removeFile']);

    Route::post('/tags', [TagController::class, 'store']);
    Route::patch('/tags/{id}', [TagController::class, 'update']);
    Route::delete('/tags/{id}', [TagController::class, 'destroy']);

    Route::post('/persons', [PersonController::class, 'store']);
    Route::patch('/persons/{id}', [PersonController::class, 'update']);
    Route::delete('/persons/{id}', [PersonController::class, 'destroy']);

    Route::post('/shares', [PublicShareController::class, 'store']);
    Route::patch('/shares/{id}', [PublicShareController::class, 'update']);
    Route::delete('/shares/{id}', [PublicShareController::class, 'destroy']);

    Route::patch('/settings', [SettingsController::class, 'updateSettings']);
    Route::get('/admin/albums/stats', [SettingsController::class, 'albumStats']);

    Route::get('/admin/users', [AdminUserController::class, 'index']);
    Route::post('/admin/users', [AdminUserController::class, 'store']);
    Route::patch('/admin/users/{id}', [AdminUserController::class, 'update']);
    Route::delete('/admin/users/{id}', [AdminUserController::class, 'destroy']);

    // Friend-permission share links
    Route::get('/share-links', [ShareLinkController::class, 'index']);
    Route::post('/share-links', [ShareLinkController::class, 'store']);
    Route::delete('/share-links/{share}', [ShareLinkController::class, 'destroy']);
    Route::post('/share-links/{share}/permissions', [ShareLinkController::class, 'addPermission']);
    Route::patch('/share-links/{share}/permissions/{permission}', [ShareLinkController::class, 'updatePermission']);
    Route::delete('/share-links/{share}/permissions/{permission}', [ShareLinkController::class, 'removePermission']);
});

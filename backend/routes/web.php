<?php

use App\Http\Controllers\Api\PublicShareController;
use Illuminate\Support\Facades\Route;

// Inject OpenGraph / chat link-preview metadata for public share links while serving the React SPA.
Route::get('/s/{token}', [PublicShareController::class, 'previewMeta']);

// SPA fallback (React build copied into public/). API routes live in routes/api.php.
Route::get('/{any?}', function () {
    $index = public_path('index.html');
    if (file_exists($index)) {
        return response()->file($index);
    }
    return view('welcome');
})->where('any', '^(?!api|up|storage).*$');

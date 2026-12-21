<?php

use Illuminate\Support\Facades\Route;

// SPA fallback (React build copied into public/). API routes live in routes/api.php.
Route::get('/{any?}', function () {
    $index = public_path('index.html');
    if (file_exists($index)) {
        return response()->file($index);
    }
    return view('welcome');
})->where('any', '^(?!api|up|storage).*$');

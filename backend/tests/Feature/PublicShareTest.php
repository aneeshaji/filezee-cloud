<?php

namespace Tests\Feature;

use App\Models\Album;
use App\Models\FileItem;
use App\Models\Share;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

class PublicShareTest extends TestCase
{
    use RefreshDatabase;

    public function test_password_protected_share_persists_across_reloads_and_serves_thumbnails_and_lock(): void
    {
        Storage::fake('local');
        Storage::disk('local')->put('uploads/test.jpg', 'fake-image-bytes');

        $user = User::factory()->create();
        $album = Album::create([
            'id' => (string) Str::ulid(),
            'owner_id' => $user->id,
            'name' => 'Trip',
            'description' => 'Private trip',
        ]);
        $file = FileItem::create([
            'id' => (string) Str::ulid(),
            'owner_id' => $user->id,
            'name' => 'test.jpg',
            'original_name' => 'test.jpg',
            'ext' => 'jpg',
            'mime' => 'image/jpeg',
            'size' => 16,
            'kind' => 'image',
            'disk' => 'local',
            'path' => 'uploads/test.jpg',
            'hash' => hash('sha256', 'fake-image-bytes'),
            'status' => 'ready',
        ]);
        $album->files()->attach($file->id, ['position' => 1]);

        $share = Share::create([
            'id' => (string) Str::ulid(),
            'owner_id' => $user->id,
            'token' => Str::random(32),
            'kind' => 'album',
            'album_id' => $album->id,
            'password_hash' => Hash::make('secret123'),
            'allow_download' => true,
        ]);

        // Locked initially
        $this->getJson("/api/public/shares/{$share->token}")
            ->assertOk()
            ->assertJsonPath('needsPassword', true)
            ->assertJsonPath('album', null);

        $this->getJson("/api/public/shares/{$share->token}/files")
            ->assertUnauthorized();

        $this->get("/api/public/shares/{$share->token}/files/{$file->id}/thumb")
            ->assertUnauthorized();

        // Wrong password
        $this->postJson("/api/public/shares/{$share->token}/unlock", ['password' => 'wrong'])
            ->assertUnauthorized();

        // Unlock sets session cookie
        $this->postJson("/api/public/shares/{$share->token}/unlock", ['password' => 'secret123'])
            ->assertOk();

        // Reloading metadata & loading thumbnail work with session cookie
        $this->getJson("/api/public/shares/{$share->token}")
            ->assertOk()
            ->assertJsonPath('needsPassword', false)
            ->assertJsonPath('viewCount', 1)
            ->assertJsonPath('fileCount', 1);

        $this->get("/api/public/shares/{$share->token}/files/{$file->id}/thumb")
            ->assertOk();

        $this->get("/api/public/shares/{$share->token}/download")
            ->assertOk();

        // Lock clears session unlock
        $this->postJson("/api/public/shares/{$share->token}/lock")
            ->assertOk();

        $this->getJson("/api/public/shares/{$share->token}")
            ->assertOk()
            ->assertJsonPath('needsPassword', true);
    }
}

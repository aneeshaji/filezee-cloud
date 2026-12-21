<?php

namespace Tests\Feature;

use App\Models\Album;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AlbumUploadTest extends TestCase
{
    use RefreshDatabase;

    public function test_uploading_with_album_id_attaches_new_and_duplicate_files_to_album(): void
    {
        Storage::fake('local');

        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $album = Album::create([
            'id' => (string) Str::ulid(),
            'owner_id' => $user->id,
            'name' => 'Trip 2026',
        ]);

        $file = UploadedFile::fake()->image('photo.jpg', 100, 100);

        $res = $this->postJson('/api/upload', [
            'file' => $file,
            'album_id' => $album->id,
        ]);

        $res->assertCreated()
            ->assertJsonPath('duplicates', 0)
            ->assertJsonCount(1, 'files');

        $fileId = $res->json('files.0.id');

        $this->assertDatabaseHas('album_file', [
            'album_id' => $album->id,
            'file_id' => $fileId,
        ]);

        $listRes = $this->getJson("/api/files?album={$album->id}");
        $listRes->assertOk()
            ->assertJsonPath('total', 1)
            ->assertJsonPath('items.0.id', $fileId);

        // Uploading the same file into a second album attaches the existing copy to that album.
        $secondAlbum = Album::create([
            'id' => (string) Str::ulid(),
            'owner_id' => $user->id,
            'name' => 'Favorites',
        ]);

        $dupRes = $this->postJson('/api/upload', [
            'file' => $file,
            'album_id' => $secondAlbum->id,
        ]);

        $dupRes->assertCreated()
            ->assertJsonPath('duplicates', 1)
            ->assertJsonPath('files.0.id', $fileId);

        $this->assertDatabaseHas('album_file', [
            'album_id' => $secondAlbum->id,
            'file_id' => $fileId,
        ]);
    }

    public function test_uploading_to_nonexistent_or_unowned_album_returns_404(): void
    {
        Storage::fake('local');

        $owner = User::factory()->create();
        $other = User::factory()->create();
        $album = Album::create([
            'id' => (string) Str::ulid(),
            'owner_id' => $owner->id,
            'name' => 'Private',
        ]);

        Sanctum::actingAs($other);

        $file = UploadedFile::fake()->image('photo.jpg', 50, 50);

        $this->postJson('/api/upload', [
            'file' => $file,
            'album_id' => $album->id,
        ])->assertNotFound();
    }
}

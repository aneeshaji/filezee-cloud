<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class FileItem extends Model
{
    use SoftDeletes;

    protected $table = 'files';
    public $incrementing = false;
    protected $keyType = 'string';

    protected $fillable = [
        'id', 'owner_id', 'name', 'original_name', 'ext', 'mime', 'size', 'kind',
        'disk', 'path', 'hash', 'favorite', 'rating', 'description', 'status',
        'taken_at', 'width', 'height', 'duration_ms',
    ];

    protected $casts = [
        'favorite' => 'boolean',
        'size' => 'integer',
        'rating' => 'integer',
        'width' => 'integer',
        'height' => 'integer',
        'duration_ms' => 'integer',
        'taken_at' => 'datetime',
    ];

    protected static function booted(): void
    {
        static::creating(function (FileItem $file) {
            if (!$file->id) $file->id = (string) Str::ulid();
        });
    }

    public function owner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'owner_id');
    }

    public function albums() { return $this->belongsToMany(Album::class, 'album_file', 'file_id', 'album_id')->withPivot('position')->withTimestamps(); }
    public function tags() { return $this->belongsToMany(Tag::class, 'file_tag', 'file_id', 'tag_id'); }
    public function persons() { return $this->belongsToMany(Person::class, 'file_person', 'file_id', 'person_id'); }

    /** Permanently deletes a file from storage and cleans up all related database records. */
    public function purge(): void
    {
        if ($this->path && Storage::disk($this->disk)->exists($this->path)) {
            Storage::disk($this->disk)->delete($this->path);
        }
        $this->albums()->detach();
        $this->tags()->detach();
        $this->persons()->detach();
        Share::where('kind', 'file')->where('file_id', $this->id)->delete();
        Album::where('cover_file_id', $this->id)->update(['cover_file_id' => null]);
        Person::where('cover_file_id', $this->id)->update(['cover_file_id' => null]);
        foreach (['thumbs', 'previews'] as $sub) {
            foreach (['webp', 'jpg'] as $thumbExt) {
                $derivedPath = storage_path('app/derived/' . $sub . '/' . $this->id . '.' . $thumbExt);
                if (is_file($derivedPath)) @unlink($derivedPath);
            }
        }
        $this->forceDelete();
    }

    /** Returns [localPath, mimeType] for a cached small thumbnail (480px), generating it on demand if possible. */
    public function ensureThumbnail(): ?array
    {
        return $this->ensureDerived('thumbs', 480, 82);
    }

    /** Returns [localPath, mimeType] for a cached screen-sized preview (1600px), generating it on demand if possible. */
    public function ensurePreview(): ?array
    {
        return $this->ensureDerived('previews', 1600, 85);
    }

    private function ensureDerived(string $subdir, int $maxDim, int $quality): ?array
    {
        $dir = storage_path('app/derived/' . $subdir);
        $useWebp = function_exists('imagewebp');
        $ext = $useWebp ? 'webp' : 'jpg';
        $mime = $useWebp ? 'image/webp' : 'image/jpeg';
        $derivedPath = $dir . DIRECTORY_SEPARATOR . $this->id . '.' . $ext;

        if (is_file($derivedPath) && filesize($derivedPath) > 0) {
            return [$derivedPath, $mime];
        }

        if (!function_exists('imagecreatefromstring') || !Storage::disk($this->disk)->exists($this->path)) {
            return null;
        }

        $raw = Storage::disk($this->disk)->get($this->path);
        if (!$raw) return null;

        $src = @imagecreatefromstring($raw);
        unset($raw);
        if (!$src) return null;

        try {
            // Apply EXIF orientation for JPEGs if available.
            if (function_exists('exif_read_data') && in_array(strtolower((string) $this->mime), ['image/jpeg', 'image/jpg'], true)) {
                $abs = $this->disk === 'local' ? Storage::disk('local')->path($this->path) : null;
                if ($abs && is_file($abs)) {
                    $exif = @exif_read_data($abs);
                    $orientation = (int) ($exif['Orientation'] ?? 1);
                    $src = match ($orientation) {
                        3 => imagerotate($src, 180, 0) ?: $src,
                        6 => imagerotate($src, -90, 0) ?: $src,
                        8 => imagerotate($src, 90, 0) ?: $src,
                        default => $src,
                    };
                }
            }

            $w = imagesx($src);
            $h = imagesy($src);
            if ($w <= 0 || $h <= 0) return null;

            if ($w > $maxDim || $h > $maxDim) {
                $scale = min($maxDim / $w, $maxDim / $h);
                $nw = max(1, (int) round($w * $scale));
                $nh = max(1, (int) round($h * $scale));
                $dst = imagecreatetruecolor($nw, $nh);
                if (!$dst) return null;
                imagealphablending($dst, false);
                imagesavealpha($dst, true);
                imagecopyresampled($dst, $src, 0, 0, 0, 0, $nw, $nh, $w, $h);
                imagedestroy($src);
                $src = $dst;
            }

            if (!is_dir($dir)) @mkdir($dir, 0775, true);
            $ok = $useWebp ? @imagewebp($src, $derivedPath, $quality) : @imagejpeg($src, $derivedPath, $quality);
            if ($ok && is_file($derivedPath) && filesize($derivedPath) > 0) {
                return [$derivedPath, $mime];
            }
            @unlink($derivedPath);
            return null;
        } finally {
            imagedestroy($src);
        }
    }
}

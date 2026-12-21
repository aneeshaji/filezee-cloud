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
        $this->forceDelete();
    }
}

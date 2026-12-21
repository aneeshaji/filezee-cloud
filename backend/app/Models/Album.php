<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;

class Album extends Model
{
    public $incrementing = false;
    protected $keyType = 'string';
    protected $fillable = ['id', 'owner_id', 'name', 'description', 'cover_file_id'];
    protected static function booted(): void { static::creating(function ($m) { if (!$m->id) $m->id = (string) Str::ulid(); }); }
    public function files() { return $this->belongsToMany(FileItem::class, 'album_file', 'album_id', 'file_id')->withPivot('position')->withTimestamps()->orderByPivot('position'); }
}

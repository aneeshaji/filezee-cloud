<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;

class Tag extends Model
{
    public $incrementing = false;
    protected $keyType = 'string';
    protected $fillable = ['id', 'owner_id', 'name', 'color'];
    protected static function booted(): void { static::creating(function ($m) { if (!$m->id) $m->id = (string) Str::ulid(); }); }
    public function files() { return $this->belongsToMany(FileItem::class, 'file_tag', 'tag_id', 'file_id'); }
}

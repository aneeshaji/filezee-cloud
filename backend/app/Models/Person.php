<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;

class Person extends Model
{
    protected $table = 'persons';
    public $incrementing = false;
    protected $keyType = 'string';
    protected $fillable = ['id', 'owner_id', 'name', 'cover_file_id'];
    protected static function booted(): void { static::creating(function ($m) { if (!$m->id) $m->id = (string) Str::ulid(); }); }
    public function files() { return $this->belongsToMany(FileItem::class, 'file_person', 'person_id', 'file_id'); }
}

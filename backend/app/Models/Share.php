<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;

class Share extends Model
{
    public $incrementing = false;
    protected $keyType = 'string';
    protected $fillable = [
        'id','owner_id','token','kind','file_id','album_id','title','password_hash',
        'expires_at','allow_download','max_views','view_count','revoked_at',
    ];
    protected $casts = [
        'expires_at' => 'datetime',
        'revoked_at' => 'datetime',
        'allow_download' => 'boolean',
        'max_views' => 'integer',
        'view_count' => 'integer',
    ];
    protected static function booted(): void { static::creating(function ($m) { if (!$m->id) $m->id = (string) Str::ulid(); if (!$m->token) $m->token = Str::random(40); }); }
    public function owner() { return $this->belongsTo(User::class, 'owner_id'); }
    public function file() { return $this->belongsTo(FileItem::class, 'file_id'); }
    public function album() { return $this->belongsTo(Album::class, 'album_id'); }
}

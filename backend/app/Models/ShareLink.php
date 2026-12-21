<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

class ShareLink extends Model
{
    use HasFactory;

    protected $fillable = [
        'owner_id',
        'token',
        'title',
        'target_url',
        'default_permission',
        'is_active',
        'expires_at',
    ];

    protected $casts = [
        'is_active' => 'boolean',
        'expires_at' => 'datetime',
    ];

    protected static function booted(): void
    {
        static::creating(function (ShareLink $link) {
            if (!$link->token) {
                $link->token = Str::random(40);
            }
        });
    }

    public function owner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'owner_id');
    }

    public function permissions(): HasMany
    {
        return $this->hasMany(ShareLinkPermission::class);
    }

    public function isExpired(): bool
    {
        return $this->expires_at !== null && $this->expires_at->isPast();
    }

    public function isAccessible(): bool
    {
        return $this->is_active && !$this->isExpired();
    }

    /**
     * Resolve the effective permission for a user/email.
     * Owner always has "owner". Otherwise check explicit permission rows.
     */
    public function permissionFor(?User $user, ?string $email = null): ?string
    {
        if (!$this->isAccessible()) {
            return null;
        }
        if ($user && $user->id === $this->owner_id) {
            return 'owner';
        }
        $email = $email ?? $user?->email;
        $query = $this->permissions();
        $query->where(function ($q) use ($user, $email) {
            if ($user) {
                $q->where('user_id', $user->id);
            }
            if ($email) {
                $user ? $q->orWhere('email', $email) : $q->where('email', $email);
            }
        });
        $row = $query->first();
        return $row?->permission;
    }
}

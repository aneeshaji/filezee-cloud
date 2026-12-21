<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ShareLinkPermission extends Model
{
    use HasFactory;

    public const PERMISSIONS = ['view', 'edit', 'owner'];

    protected $fillable = [
        'share_link_id',
        'user_id',
        'email',
        'permission',
    ];

    public function shareLink(): BelongsTo
    {
        return $this->belongsTo(ShareLink::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}

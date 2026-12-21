<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('share_link_permissions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('share_link_id')->constrained('share_links')->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('email')->nullable(); // invite by email (friend may not have account yet)
            $table->string('permission')->default('view'); // view | edit | owner
            $table->timestamps();

            $table->unique(['share_link_id', 'user_id']);
            $table->unique(['share_link_id', 'email']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('share_link_permissions');
    }
};

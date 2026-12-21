<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('files', function (Blueprint $table) {
            $table->string('id', 32)->primary();
            $table->foreignId('owner_id')->constrained('users')->cascadeOnDelete();
            $table->string('name');
            $table->string('original_name');
            $table->string('ext', 20)->nullable();
            $table->string('mime', 120)->nullable();
            $table->unsignedBigInteger('size')->default(0);
            $table->string('kind', 20)->default('other'); // image|video|audio|other
            $table->string('disk', 40)->default('local');
            $table->string('path');
            $table->string('hash', 64)->nullable()->index();
            $table->boolean('favorite')->default(false);
            $table->unsignedTinyInteger('rating')->default(0);
            $table->text('description')->nullable();
            $table->string('status', 20)->default('ready');
            $table->timestamp('taken_at')->nullable();
            $table->unsignedInteger('width')->nullable();
            $table->unsignedInteger('height')->nullable();
            $table->unsignedInteger('duration_ms')->nullable();
            $table->timestamps();
            $table->softDeletes();
            $table->index(['owner_id', 'deleted_at', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('files');
    }
};

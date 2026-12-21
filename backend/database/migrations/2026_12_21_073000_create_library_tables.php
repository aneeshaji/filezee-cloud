<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('albums', function (Blueprint $table) {
            $table->string('id', 32)->primary();
            $table->foreignId('owner_id')->constrained('users')->cascadeOnDelete();
            $table->string('name');
            $table->text('description')->nullable();
            $table->string('cover_file_id', 32)->nullable();
            $table->timestamps();
        });

        Schema::create('album_file', function (Blueprint $table) {
            $table->string('album_id', 32);
            $table->string('file_id', 32);
            $table->integer('position')->default(0);
            $table->timestamps();
            $table->primary(['album_id', 'file_id']);
            $table->index(['album_id', 'position']);
        });

        Schema::create('tags', function (Blueprint $table) {
            $table->string('id', 32)->primary();
            $table->foreignId('owner_id')->constrained('users')->cascadeOnDelete();
            $table->string('name');
            $table->string('color', 20)->nullable();
            $table->timestamps();
            $table->unique(['owner_id', 'name']);
        });

        Schema::create('file_tag', function (Blueprint $table) {
            $table->string('file_id', 32);
            $table->string('tag_id', 32);
            $table->primary(['file_id', 'tag_id']);
        });

        Schema::create('persons', function (Blueprint $table) {
            $table->string('id', 32)->primary();
            $table->foreignId('owner_id')->constrained('users')->cascadeOnDelete();
            $table->string('name');
            $table->string('cover_file_id', 32)->nullable();
            $table->timestamps();
            $table->unique(['owner_id', 'name']);
        });

        Schema::create('file_person', function (Blueprint $table) {
            $table->string('file_id', 32);
            $table->string('person_id', 32);
            $table->primary(['file_id', 'person_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('file_person');
        Schema::dropIfExists('persons');
        Schema::dropIfExists('file_tag');
        Schema::dropIfExists('tags');
        Schema::dropIfExists('album_file');
        Schema::dropIfExists('albums');
    }
};

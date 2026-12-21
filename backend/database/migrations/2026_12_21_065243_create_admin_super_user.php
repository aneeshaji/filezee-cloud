<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasTable('users')) {
            return;
        }

        $email = env('ADMIN_EMAIL', 'admin@filezee.local');
        $name = env('ADMIN_NAME', 'Administrator');
        $password = env('ADMIN_PASSWORD', 'ChangeMe123!');

        $now = now();
        $existing = DB::table('users')->where('email', $email)->first();

        if ($existing) {
            DB::table('users')->where('email', $email)->update([
                'name' => $name,
                'role' => 'admin',
                'email_verified_at' => $existing->email_verified_at ?? $now,
                'updated_at' => $now,
            ]);
            return;
        }

        DB::table('users')->insert([
            'name' => $name,
            'email' => $email,
            'role' => 'admin',
            'password' => Hash::make($password),
            'email_verified_at' => $now,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }

    public function down(): void
    {
        $email = env('ADMIN_EMAIL', 'admin@filezee.local');
        DB::table('users')->where('email', $email)->where('role', 'admin')->delete();
    }
};

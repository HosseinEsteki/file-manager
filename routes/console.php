<?php

use Illuminate\Support\Facades\Artisan;

Artisan::command('drive:local-login {userId?} {username?}', function () {
    $userId = $this->argument('userId');
    if ($userId === null) {
        $accounts = AbrDrive\query("SELECT id, email FROM users WHERE password_hash IS NULL AND uid NOT LIKE 'local:%' ORDER BY id")->fetchAll();
        $this->table(['ID', 'Email'], array_map(
            static fn (array $account) => [$account['id'], preg_replace('/[\x00-\x1F\x7F]/', '', $account['email'])],
            $accounts,
        ));
        $this->info(count($accounts) . ' accounts need local credentials.');
        return 0;
    }

    try {
        $id = AbrDrive\id($userId);
        $name = AbrDrive\username($this->argument('username'));
        if ($id === null || $name === (AbrDrive\adminConfig()[0] ?? null)) {
            throw new AbrDrive\ApiError('Invalid user ID or reserved username.');
        }
        $account = AbrDrive\row("SELECT id FROM users WHERE id = ? AND password_hash IS NULL AND uid NOT LIKE 'local:%'", [$id]);
        if (!$account) throw new AbrDrive\ApiError('This account does not need migration.');
        $password = $this->secret('Temporary password (at least 16 characters)', false);
        if (!is_string($password) || mb_strlen($password) < 16 || $password !== $this->secret('Repeat password', false)) {
            throw new AbrDrive\ApiError('Passwords do not match or are too short.');
        }
        $hash = AbrDrive\passwordHash($password);
        AbrDrive\lock('accounts', static function () use ($id, $name, $hash) {
            if (AbrDrive\row('SELECT id FROM users WHERE username = ? AND id <> ?', [$name, $id])) {
                throw new AbrDrive\ApiError('Username already in use.');
            }
            if (AbrDrive\query("UPDATE users SET username = ?, password_hash = ?
                WHERE id = ? AND password_hash IS NULL AND uid NOT LIKE 'local:%'", [$name, $hash, $id])->rowCount() !== 1) {
                throw new AbrDrive\ApiError('This account does not need migration.');
            }
        });
    } catch (AbrDrive\ApiError $error) {
        $this->error($error->getMessage());
        return 1;
    }
    $this->info("Local credentials enabled for account #$id.");
    return 0;
})->purpose('List or provision local credentials for legacy accounts');

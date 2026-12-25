<?php
declare(strict_types=1);

namespace AbrDrive;

use RuntimeException;

const SESSION_SECONDS = 604800;

function sessionSecret(): string {
    $secret = env('SESSION_SECRET');
    if ($secret === '') throw new RuntimeException('SESSION_SECRET is required.');
    return $secret;
}

function needsAdminSetup(): bool {
    return !row("SELECT id FROM users WHERE role = 'admin' AND password_hash IS NOT NULL LIMIT 1");
}

function username(mixed $raw): string {
    $name = strtolower(trim(str($raw)));
    if (!preg_match('/^[a-z0-9._-]{3,32}$/D', $name)) fail(400, 'نام کاربری نامعتبر است.');
    return $name;
}

function passwordHash(mixed $raw): string {
    $password = str($raw);
    $length = strlen(mb_convert_encoding($password, 'UTF-16LE', 'UTF-8')) / 2;
    if ($length < 3 || $length > 128) fail(400, 'رمز عبور باید بین ۳ تا ۱۲۸ کاراکتر باشد.');
    return password_hash($password, PASSWORD_ARGON2ID);
}

function matchesPassword(string $password, ?string $hash): bool {
    if (!$hash || strlen($password) > 512) return false;
    if (preg_match('/^([a-f0-9]{32}):([a-f0-9]{128})$/D', $hash, $parts)) {
        $derived = sodium_crypto_pwhash_scryptsalsa208sha256(64, $password, $parts[1], 524288, 16777216);
        return hash_equals($parts[2], bin2hex($derived));
    }
    return password_verify($password, $hash);
}

function b64(string $value): string {
    return rtrim(strtr(base64_encode($value), '+/', '-_'), '=');
}

function unb64(string $value): string {
    return base64_decode(strtr($value, '-_', '+/'), true) ?: '';
}

function fingerprint(array $user): string {
    $name = $user['username'] ?? '';
    $hash = $user['password_hash'] ?? '';
    return substr(hash_hmac('sha256', "db:$name:$hash", sessionSecret()), 0, 24);
}

function cookie(string $token, ?int $age): void {
    replyHeader('Set-Cookie', 'abrdrive_session=' . $token . '; Path=/; HttpOnly; Secure; SameSite=None; Partitioned' .
        ($age === null ? '' : '; Max-Age=' . $age));
}

function issueToken(array $user, bool $remember = true): string {
    $payload = b64(json_encode([
        'userId' => (int) $user['id'], 'uid' => $user['uid'], 'username' => $user['username'] ?? '',
        'role' => $user['role'], 'credFp' => fingerprint($user), 'exp' => (time() + SESSION_SECONDS) * 1000,
    ], JSON_THROW_ON_ERROR));
    $token = 'local.' . $payload . '.' . b64(hash_hmac('sha256', $payload, sessionSecret(), true));
    cookie($token, $remember ? SESSION_SECONDS : null);
    return $token;
}

function csrf(): void {
    if (in_array($_SERVER['REQUEST_METHOD'], ['GET', 'HEAD', 'OPTIONS'], true) ||
        ($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') === 'XMLHttpRequest') return;
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    $host = parse_url($origin, PHP_URL_HOST);
    $port = parse_url($origin, PHP_URL_PORT);
    if ($host && strcasecmp($host . ($port ? ':' . $port : ''), $_SERVER['HTTP_HOST'] ?? '') === 0) return;
    fail(403, 'درخواست نامعتبر است.');
}

function requireUser(): array {
    $authorization = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
    $bearer = str_starts_with($authorization, 'Bearer ') ? trim(substr($authorization, 7)) : '';
    $token = $bearer ?: str($_COOKIE['abrdrive_session'] ?? null);
    if (!$token || strlen($token) > 16384) fail(401, 'احراز هویت الزامی است.');
    if (!$bearer) csrf();
    $parts = explode('.', $token);
    if ($parts[0] === 'local') {
        if (count($parts) === 3 && hash_equals(b64(hash_hmac('sha256', $parts[1], sessionSecret(), true)), $parts[2])) {
            $data = json_decode(unb64($parts[1]), true);
            if (is_int($data['userId'] ?? null) && ($data['exp'] ?? 0) >= microtime(true) * 1000) {
                $user = row('SELECT * FROM users WHERE id = ?', [$data['userId']]);
                if ($user && $user['uid'] === ($data['uid'] ?? null) && hash_equals(fingerprint($user), str($data['credFp'] ?? null))) return $user;
            }
        }

    }
    fail(401, 'نشست کاربری نامعتبر یا منقضی شده است.');
}

function rate(string $key, int $limit, int $window, bool $reset = false): void {
    storageDir();
    $path = PENDING . '/rate-' . (crc32($key) % 64) . '.json';
    $handle = fopen($path . '.lock', 'c');
    if (!$handle || !flock($handle, LOCK_EX)) throw new RuntimeException('Cannot lock rate limits.');
    try {
        $buckets = is_file($path) ? json_decode(file_get_contents($path), true) : [];
        $now = time();
        $buckets = array_filter($buckets ?: [], static fn (array $entry) => $entry['until'] > $now);
        $bucket = $buckets[$key] ?? ['until' => $now + $window, 'count' => 0];
        if ($reset) {
            unset($buckets[$key]);
        } else {
            if ($bucket['count'] >= $limit) {
                replyHeader('Retry-After', (string) ($bucket['until'] - $now));
                fail(429, 'تعداد درخواست‌ها بیش از حد مجاز است.');
            }
            if (!isset($buckets[$key]) && count($buckets) >= 256) fail(429, 'سرور مشغول است.');
            $bucket['count']++;
            $buckets[$key] = $bucket;
        }
        atomicWrite($path, json_encode($buckets, JSON_THROW_ON_ERROR));
    } finally {
        fclose($handle);
    }
}

function profile(array $user): array {
    return [
        'id' => (int) $user['id'], 'uid' => $user['uid'], 'username' => $user['username'],
        'role' => $user['role'], 'email' => $user['email'], 'displayName' => $user['display_name'],
        'photoUrl' => $user['photo_url'], 'storageQuotaBytes' => (int) $user['storage_quota_bytes'],
        'authProvider' => 'password',
    ];
}

function authRoute(string $action, string $method): never {
    if ($action === 'status' && $method === 'GET') {
        reply(['needsAdminSetup' => needsAdminSetup()]);
    }
    if ($method !== 'POST' || !in_array($action, ['logout', 'login', 'register', 'setup-admin', 'change-password', 'update-credentials'], true)) {
        fail(404, 'مسیر API یافت نشد.');
    }
    if ($action === 'logout') {
        csrf();
        cookie('', 0);
        reply(['ok' => true]);
    }
    sessionSecret();
    $ip = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
    rate("$action:$ip", $action === 'login' ? 30 : 10, 900);
    $data = body();
    $remember = ($data['rememberMe'] ?? true) !== false;
    $status = 200;
    if ($action === 'login') {
        $name = strtolower(trim(str($data['username'] ?? null)));
        $password = str($data['password'] ?? null);
        if ($name === '' || $password === '') fail(400, 'نام کاربری و رمز عبور الزامی است.');
        $account = 'account:' . $ip . ':' . substr($name, 0, 64);
        rate($account, 10, 900);
        $user = row('SELECT * FROM users WHERE username = ?', [$name]);
        if (!$user || !matchesPassword($password, $user['password_hash'])) fail(401, 'نام کاربری یا رمز عبور اشتباه است.');
        rate($account, 10, 900, true);
    } elseif ($action === 'register' || $action === 'setup-admin') {
        csrf();
        $setup = $action === 'setup-admin';
        $name = username($data['username'] ?? ($setup ? 'admin' : null));
        $hash = passwordHash($data['password'] ?? null);
        $display = mb_substr(trim(str($data['displayName'] ?? null)), 0, 80) ?: ($setup ? 'مدیر سیستم' : $name);
        $user = lock('accounts', function () use ($setup, $name, $hash, $display) {
            $needsSetup = needsAdminSetup();
            if ($setup && !$needsSetup) {
                fail(409, 'حساب مدیر قبلاً تنظیم شده است.');
            }
            if (!$setup && $needsSetup) {
                fail(409, 'ابتدا حساب مدیر را بسازید.');
            }
            if (row('SELECT id FROM users WHERE username = ? OR uid = ?', [$name, "local:$name"])) {
                fail(400, 'این نام کاربری قبلاً ثبت شده است.');
            }
            query('INSERT INTO users (uid, username, password_hash, role, email, display_name) VALUES (?, ?, ?, ?, ?, ?)',
                ["local:$name", $name, $hash, $setup ? 'admin' : 'user', "$name@abrdrive.local", $display]);
            return row('SELECT * FROM users WHERE id = ?', [db()->lastInsertId()]);
        });
        $remember = $setup || $remember;
        $status = 201;
    } else {
        $user = requireUser();
        $change = $action === 'change-password';
        $user = lock('accounts', function () use ($user, $data, $change) {
            $fresh = row('SELECT * FROM users WHERE id = ?', [$user['id']]);
            if (!$fresh || fingerprint($fresh) !== fingerprint($user)) fail(401, 'نشست کاربری منقضی شده است.');
            if (!$fresh['password_hash']) fail(400, 'این حساب رمز عبور محلی ندارد.');
            if (!matchesPassword(str($data['currentPassword'] ?? null), $fresh['password_hash'])) fail(401, 'رمز عبور فعلی نادرست است.');
            $name = trim(str($data['newUsername'] ?? null));
            $password = str($data['newPassword'] ?? null);
            if (!$change && $name === '' && $password === '') fail(400, 'نام کاربری یا رمز عبور جدید را وارد کنید.');
            $name = !$change && $name !== '' ? username($name) : $fresh['username'];
            $uid = str_starts_with($fresh['uid'], 'local:') && $name !== $fresh['username'] ? "local:$name" : $fresh['uid'];
            $email = $uid !== $fresh['uid'] ? "$name@abrdrive.local" : $fresh['email'];
            if (row('SELECT id FROM users WHERE id <> ? AND (username = ? OR uid = ?)', [$fresh['id'], $name, $uid])) {
                fail(400, 'این نام کاربری قبلاً ثبت شده است.');
            }
            $hash = $change || $password !== '' ? passwordHash($password) : $fresh['password_hash'];
            query('UPDATE users SET uid = ?, username = ?, email = ?, password_hash = ? WHERE id = ?', [$uid, $name, $email, $hash, $fresh['id']]);
            return row('SELECT * FROM users WHERE id = ?', [$fresh['id']]);
        });
        $token = issueToken($user);
        reply($change ? ['ok' => true, 'token' => $token] : ['token' => $token, 'user' => profile($user)]);
    }
    reply(['token' => issueToken($user, $remember), 'user' => profile($user), 'stats' => stats((int) $user['id'])], $status);
}


<?php
declare(strict_types=1);

namespace AbrDrive;

use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use PDO;
use PDOStatement;
use RuntimeException;
use Throwable;

const ROOT = __DIR__ . '/..';
const UPLOADS = ROOT . '/uploads';
const PENDING = UPLOADS . '/.pending';

function env(string $key, string $default = ''): string {
    static $file;
    $file ??= is_file(ROOT . '/.env') ? (parse_ini_file(ROOT . '/.env', false, INI_SCANNER_RAW) ?: []) : [];
    $value = getenv($key);
    return $value === false ? ($file[$key] ?? $default) : $value;
}

final class ApiError extends RuntimeException {}

function fail(int $status, string $message): never {
    throw new ApiError($message, $status);
}

function reply(array $data, int $status = 200): never {
    throw new HttpResponseException(jsonReply($data, $status));
}

function responseHeaders(): array {
    return [
        'X-Content-Type-Options' => 'nosniff',
        'Referrer-Policy' => 'strict-origin-when-cross-origin',
        'Cache-Control' => 'private, no-store',
    ];
}

function jsonReply(array $data, int $status = 200, array $headers = []): JsonResponse {
    return new JsonResponse($data, $status, $headers + request()->attributes->get('drive.headers', []) + responseHeaders(),
        JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
}

function replyHeader(string $name, string $value): void {
    $attributes = request()->attributes;
    $attributes->set('drive.headers', [$name => $value] + $attributes->get('drive.headers', []));
}

function body(): array {
    $raw = file_get_contents('php://input', false, null, 0, 5 * 1024 ** 2 + 1);
    if (strlen($raw) > 5 * 1024 ** 2) fail(413, 'حجم درخواست بیش از حد مجاز است.');
    if ($raw === '') return [];
    $value = json_decode($raw, true);
    if (!is_array($value)) fail(400, 'درخواست نامعتبر است.');
    return $value;
}

function str(mixed $value): string {
    return is_string($value) ? $value : '';
}

function id(mixed $value): ?int {
    if (in_array($value, [null, '', 'null', 'root'], true)) return null;
    if ((!is_int($value) && !is_string($value)) ||
        ($number = filter_var($value, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 2147483647]])) === false) {
        fail(400, 'شناسه نامعتبر است.');
    }
    return $number;
}

function db(): PDO {
    $connection = DB::connection();
    if ($connection->getConfig('ssl_servername') !== $connection->getConfig('host')) {
        throw new RuntimeException('SQL_SSL_SERVERNAME must match SQL_HOST for PDO TLS verification.');
    }
    return $connection->getPdo();
}

function query(string $sql, array $params = []): PDOStatement {
    $statement = db()->prepare($sql);
    $statement->execute($params);
    return $statement;
}

function row(string $sql, array $params = []): ?array {
    return query($sql, $params)->fetch() ?: null;
}

function transaction(callable $work): mixed {
    db()->beginTransaction();
    try {
        $result = $work();
        db()->commit();
        return $result;
    } catch (Throwable $error) {
        if (db()->inTransaction()) db()->rollBack();
        throw $error;
    }
}

function lock(string $key, callable $work): mixed {
    $key = hash('sha256', DB::connection()->getDatabaseName() . ':' . $key);
    if (!(int) query('SELECT GET_LOCK(?, 10)', [$key])->fetchColumn()) fail(503, 'سرور مشغول است.');
    try {
        return $work();
    } finally {
        query('SELECT RELEASE_LOCK(?)', [$key]);
    }
}

function ownerWrite(callable $work, bool $files = false): mixed {
    $user = requireUser();
    $owner = (int) $user['id'];
    return lock("owner:$owner", static function () use ($work, $files, $owner, $user) {
        if ($files) {
            storageDir();
            expireUploads($owner);
        }
        return $work($owner, $user);
    });
}

function storageDir(): void {
    if (!is_dir(PENDING) && !@mkdir(PENDING, 0700, true) && !is_dir(PENDING)) {
        throw new RuntimeException('Cannot create upload directory.');
    }
}

function uuid(): string {
    $hex = bin2hex(random_bytes(16));
    return substr($hex, 0, 8) . '-' . substr($hex, 8, 4) . '-4' . substr($hex, 13, 3) .
        '-' . dechex(8 | (hexdec($hex[16]) & 3)) . substr($hex, 17, 3) . '-' . substr($hex, 20);
}

function validUuid(string $key): bool {
    return preg_match('/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iD', $key) === 1;
}

function storagePath(string $key): string {
    if (!validUuid($key)) throw new RuntimeException('Invalid storage key.');
    $path = UPLOADS . '/' . $key;
    if (is_link($path)) throw new RuntimeException('Invalid storage path.');
    return $path;
}

function removeStored(array $keys): void {
    foreach (array_filter($keys) as $key) {
        try {
            $path = storagePath($key);
            if (is_file($path) && !unlink($path)) throw new RuntimeException('Unlink failed.');
        } catch (Throwable $error) {
            error_log($error->getMessage());
        }
    }
}

function atomicWrite(string $path, string $data): void {
    $temp = $path . '.' . bin2hex(random_bytes(8)) . '.tmp';
    try {
        if (file_put_contents($temp, $data) !== strlen($data) || !rename($temp, $path)) {
            throw new RuntimeException('Cannot write file.');
        }
    } finally {
        if (is_file($temp)) unlink($temp);
    }
}

function iso(?string $date): ?string {
    return $date === null ? null : str_replace(' ', 'T', $date) . '.000Z';
}


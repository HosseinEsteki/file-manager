<?php
declare(strict_types=1);

namespace AbrDrive;

use Generator;
use RuntimeException;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

const CHUNK_BYTES = 8 * 1024 ** 2;
const TEXT_BYTES = 2 * 1024 ** 2;

function downloadSharedFolder(array $folder): Response {
    if (!class_exists(\ZipArchive::class)) fail(503, 'افزونه ZIP روی سرور فعال نیست.');
    $path = tempnam(sys_get_temp_dir(), 'abrdrive-');
    if ($path === false) throw new RuntimeException('Cannot create temporary archive.');
    $zip = new \ZipArchive();
    $success = false;
    try {
        if ($zip->open($path, \ZipArchive::CREATE | \ZipArchive::OVERWRITE) !== true) throw new RuntimeException('Cannot create archive.');
        $children = [];
        foreach (query('SELECT * FROM items WHERE owner_id = ? AND is_trashed = 0', [(int) $folder['owner_id']]) as $entry) {
            $children[(int) $entry['parent_id']][] = $entry;
        }
        $rootName = name($folder['name']);
        if (!$zip->addEmptyDir($rootName)) throw new RuntimeException('Cannot add directory to archive.');
        $pending = [[(int) $folder['id'], $rootName . '/']];
        $seen = [(int) $folder['id'] => true];
        for ($index = 0; $index < count($pending); $index++) {
            [$parent, $prefix] = $pending[$index];
            foreach ($children[$parent] ?? [] as $entry) {
                $id = (int) $entry['id'];
                if (isset($seen[$id])) continue;
                $seen[$id] = true;
                $archiveName = $prefix . name($entry['name']);
                if ($entry['kind'] === 'folder') {
                    if (!$zip->addEmptyDir($archiveName)) throw new RuntimeException('Cannot add directory to archive.');
                    $pending[] = [$id, $archiveName . '/'];
                } else {
                    $filePath = $entry['storage_key'] ? storagePath($entry['storage_key']) : '';
                    if (!is_file($filePath) || !$zip->addFile($filePath, $archiveName)) throw new RuntimeException('Cannot add file to archive.');
                }
            }
        }
        if (!$zip->close()) throw new RuntimeException('Cannot finish archive.');
        $response = response()->download($path, 'folder.zip', ['Content-Type' => 'application/zip'] + responseHeaders());
        $response->setContentDisposition('attachment', $folder['name'] . '.zip', 'folder.zip');
        $response->deleteFileAfterSend(true);
        $success = true;
        return $response;
    } finally {
        if (!$success) {
            @$zip->close();
            @unlink($path);
        }
    }
}

function uploadSessions(int $owner): Generator {
    foreach (glob(PENDING . '/*.json') ?: [] as $path) {
        $id = basename($path, '.json');
        if (!validUuid($id)) continue;
        $session = json_decode(file_get_contents($path), true);
        if (($session['ownerId'] ?? null) === $owner) yield $id => $session;
    }
}

function expireUploads(int $owner): void {
    foreach (uploadSessions($owner) as $id => $session) {
        $meta = PENDING . '/' . $id . '.json';
        if (filemtime($meta) > time() - 86400) continue;
        $key = $session['storageKey'];
        if (empty($session['completed']) && !row('SELECT id FROM items WHERE owner_id = ? AND storage_key = ?', [$owner, $key])) {
            removeStored([$key]);
        }
        $part = PENDING . '/' . $id . '.part';
        if (is_file($part)) unlink($part);
        unlink($meta);
    }
}

function quota(array $user, int $extra, int $status = 400, ?string $except = null): void {
    $owner = (int) $user['id'];
    $used = (int) query('SELECT COALESCE(SUM(size_bytes), 0) FROM items WHERE owner_id = ?', [$owner])->fetchColumn();
    foreach (uploadSessions($owner) as $id => $session) {
        if ($id !== $except && empty($session['completed'])) $used += $session['size'];
    }
    if ($used + $extra > (int) $user['storage_quota_bytes']) fail($status, 'فضای ذخیره‌سازی کافی نیست.');
}

function textFile(array $user, ?int $id, array $data): array {
    $owner = (int) $user['id'];
    $content = $id === null ? str($data['content'] ?? null) : ($data['content'] ?? null);
    if (!is_string($content) || strlen($content) > TEXT_BYTES) fail(400, 'محتوا نامعتبر است یا بیش از ۲ مگابایت حجم دارد.');
    $size = strlen($content);
    if ($id !== null) {
        $existing = item($owner, $id);
        if (!$existing || $existing['kind'] !== 'file' || !$existing['storage_key'] || $existing['is_trashed']) fail(404, 'فایل یافت نشد.');
        if ($size > $existing['size_bytes']) quota($user, $size - (int) $existing['size_bytes']);
        $path = storagePath($existing['storage_key']);
        if (!is_file($path)) fail(404, 'محتوای فایل یافت نشد.');
        $backup = $path . '.' . bin2hex(random_bytes(8)) . '.bak';
        if (!link($path, $backup)) throw new RuntimeException('Cannot back up file.');
        try {
            atomicWrite($path, $content);
            query('UPDATE items SET size_bytes = ?, updated_at = NOW() WHERE owner_id = ? AND id = ?', [$size, $owner, $id]);
        } catch (Throwable $error) {
            if (!rename($backup, $path)) throw new RuntimeException('Cannot restore original file.', 0, $error);
            throw $error;
        }
        unlink($backup);
        return ['item' => itemJson(item($owner, $id))];
    }
    $name = name(str($data['name'] ?? null));
    $parent = id($data['parentId'] ?? null);
    checkParent($owner, $parent);
    quota($user, $size);
    $key = uuid();
    $mime = match (strtolower(pathinfo($name, PATHINFO_EXTENSION))) {
        'md' => 'text/markdown', 'json' => 'application/json', 'csv' => 'text/csv', 'js' => 'text/javascript',
        'ts' => 'text/typescript', 'css' => 'text/css', 'html' => 'text/html', default => 'text/plain',
    };
    try {
        atomicWrite(storagePath($key), $content);
        return ['item' => itemJson(createItem($owner, $parent, $name, 'file', $mime, $size, $key))];
    } catch (Throwable $error) {
        removeStored([$key]);
        throw $error;
    }
}

function multipart(array $user): array {
    $owner = (int) $user['id'];
    $files = $_FILES['files'] ?? [];
    if (!$files) fail(400, 'هیچ فایلی برای بارگذاری انتخاب نشده است.');
    if (!is_array($files['name'])) $files = array_map(static fn ($field) => [$field], $files);
    if (count($files['name']) > 40) fail(400, 'تعداد فایل‌ها بیش از حد مجاز است.');
    foreach ($files['error'] as $index => $error) {
        if ($error !== UPLOAD_ERR_OK || !is_uploaded_file($files['tmp_name'][$index]) || $files['size'][$index] > 50 * 1024 ** 2) {
            fail(400, 'دریافت فایل ناموفق بود یا حجم آن بیش از ۵۰ مگابایت است.');
        }
    }
    quota($user, array_sum($files['size']));
    $parent = id($_POST['parentId'] ?? null);
    checkParent($owner, $parent);
    $relative = json_decode(str($_POST['relativePaths'] ?? null), true);
    $keys = [];
    try {
        return transaction(function () use ($owner, $files, $parent, $relative, &$keys) {
            $items = [];
            foreach ($files['name'] as $index => $filename) {
                $folders = array_values(array_filter(explode('/', str($relative[$index] ?? null)), 'strlen'));
                array_pop($folders);
                if (count($folders) > 15) fail(400, 'مسیر آپلود نامعتبر است.');
                $target = folderPath($owner, $parent, $folders);
                $key = uuid();
                $keys[] = $key;
                if (!move_uploaded_file($files['tmp_name'][$index], storagePath($key))) throw new RuntimeException('Cannot move uploaded file.');
                $mime = $files['type'][$index];
                if (!validMime($mime) || $mime === '') $mime = 'application/octet-stream';
                $items[] = itemJson(createItem($owner, $target, $filename, 'file', $mime, $files['size'][$index], $key));
            }
            return ['items' => $items];
        });
    } catch (Throwable $error) {
        removeStored($keys);
        throw $error;
    }
}

function validMime(mixed $value): bool {
    return is_string($value) && strlen($value) <= 255 && preg_match('/^[\x20-\x7e]*$/D', $value) === 1;
}

function validUploadName(mixed $value): bool {
    return is_string($value) && mb_strlen($value) <= 255 && !in_array(trim($value), ['', '.', '..'], true) &&
        !preg_match('~[\x00-\x1f\x7f/\\\\]~', $value);
}

function resumable(array $user, string $id, string $method, bool $complete): never {
    if (!validUuid($id)) fail(404, 'آپلود پیدا نشد.');
    $id = strtolower($id);
    $owner = (int) $user['id'];
    [$data, $status] = lock("upload:$id", fn () => lock("owner:$owner", function () use ($user, $id, $method, $complete, $owner) {
        storageDir();
        expireUploads($owner);
        $meta = PENDING . '/' . $id . '.json';
        $part = PENDING . '/' . $id . '.part';
        $session = is_file($meta) ? json_decode(file_get_contents($meta), true, 512, JSON_THROW_ON_ERROR) : null;
        if ($session && $session['ownerId'] !== $owner) fail(404, 'آپلود پیدا نشد.');
        if (!$complete && $method === 'PUT') {
            $data = body();
            if (($data['ownerId'] ?? null) !== $owner) fail(403, 'حساب کاربری آپلود تغییر کرده است.');
            $size = $data['size'] ?? null;
            $name = $data['name'] ?? null;
            $mime = $data['mimeType'] ?? null;
            $parent = $data['parentId'] ?? null;
            $folders = $data['folders'] ?? null;
            if (!is_int($size) || $size < 0 || !validUploadName($name) || !validMime($mime) ||
                ($parent !== null && (!is_int($parent) || id($parent) === null)) ||
                !is_array($folders) || !array_is_list($folders) || count($folders) > 15 ||
                count(array_filter($folders, __NAMESPACE__ . '\\validUploadName')) !== count($folders)) {
                fail(400, 'اطلاعات فایل یا مسیر آپلود نامعتبر است.');
            }
            $max = (int) env('MAX_RESUMABLE_UPLOAD_BYTES');
            if ($size > ($max > 0 ? $max : 5 * 1024 ** 3)) fail(413, 'حجم فایل بیش از حد مجاز است.');
            $shape = ['ownerId' => $owner, 'size' => $size, 'name' => $name, 'mimeType' => $mime, 'parentId' => $parent, 'folders' => $folders];
            if ($session) {
                foreach ($shape as $key => $value) if (($session[$key] ?? null) !== $value) fail(422, 'اطلاعات فایل با آپلود قبلی مطابقت ندارد.');
            } else {
                checkParent($owner, $parent);
                quota($user, $size, 413);
                $pending = 0;
                foreach (uploadSessions($owner) as $entry) $pending += empty($entry['completed']);
                if ($pending >= 64) fail(429, 'تعداد آپلودهای ناتمام بیش از حد مجاز است.');
                $session = $shape + ['storageKey' => uuid()];
                atomicWrite($part, '');
                atomicWrite($meta, json_encode($session, JSON_THROW_ON_ERROR));
            }
            touch($meta);
            return [['offset' => !empty($session['completed']) ? $size : partSize($part), 'chunkBytes' => CHUNK_BYTES], 200];
        }
        if (!$session) fail(404, 'آپلود پیدا نشد.');
        if (!$complete) {
            if (!empty($session['completed'])) fail(409, 'آپلود کامل است.');
            if (strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0])) !== 'application/octet-stream' ||
                !in_array(strtolower($_SERVER['HTTP_CONTENT_ENCODING'] ?? ''), ['', 'identity'], true)) {
                fail(415, 'نوع تکهٔ آپلود نامعتبر است.');
            }
            $offset = partSize($part);
            $requested = $_SERVER['HTTP_UPLOAD_OFFSET'] ?? '';
            if (!ctype_digit($requested) || (int) $requested !== $offset) fail(409, 'موقعیت آپلود تغییر کرده است.');
            $chunk = file_get_contents('php://input', false, null, 0, CHUNK_BYTES + 1);
            $length = strlen($chunk);
            if ($length > CHUNK_BYTES) fail(413, 'حجم تکهٔ آپلود بیش از حد مجاز است.');
            if ($length === 0 || $offset + $length > $session['size']) fail(400, 'حجم تکهٔ آپلود نامعتبر است.');
            $handle = fopen($part, 'ab');
            if (!$handle) throw new RuntimeException('Cannot append upload.');
            try {
                if (fwrite($handle, $chunk) !== $length) {
                    ftruncate($handle, $offset);
                    throw new RuntimeException('Incomplete upload write.');
                }
            } finally {
                fclose($handle);
            }
            touch($meta);
            return [['offset' => $offset + $length], 200];
        }
        $key = $session['storageKey'];
        $final = storagePath($key);
        $record = row('SELECT * FROM items WHERE owner_id = ? AND storage_key = ?', [$owner, $key]);
        $status = 200;
        if (!$record) {
            if (!empty($session['completed'])) fail(410, 'فایل بارگذاری‌شده دیگر وجود ندارد.');
            if (partSize($part) !== $session['size']) fail(400, 'هنوز همهٔ تکه‌های فایل دریافت نشده‌اند.');
            quota($user, $session['size'], 413, $id);
            $record = transaction(function () use ($owner, $session, $part, $final, $key) {
                $parent = folderPath($owner, $session['parentId'], $session['folders']);
                if (!is_file($final) && !link($part, $final)) throw new RuntimeException('Cannot finalize upload.');
                return createItem($owner, $parent, $session['name'], 'file', $session['mimeType'] ?: 'application/octet-stream', $session['size'], $key);
            });
            $status = 201;
        }
        $session['completed'] = true;
        atomicWrite($meta, json_encode($session, JSON_THROW_ON_ERROR));
        if (is_file($part)) unlink($part);
        return [['items' => [itemJson($record)]], $status];
    }));
    reply($data, $status);
}

function partSize(string $path): int {
    $size = is_file($path) ? filesize($path) : false;
    if ($size === false) fail(409, 'فایل موقت آپلود یافت نشد.');
    return $size;
}

function sendFile(array $item, bool $inline, bool $public): Response {
    $path = storagePath($item['storage_key']);
    $file = is_file($path) ? @fopen($path, 'rb') : false;
    if (!$file) fail(404, 'محتوای فایل روی سرور یافت نشد.');
    $size = fstat($file)['size'];
    $mime = strtolower(trim(explode(';', $item['mime_type'] ?? '')[0]));
    $type = 'application/octet-stream';
    if ($inline) {
        $type = match (true) {
            preg_match('~^(image/(png|jpe?g|gif|webp|avif|bmp|x-icon)|video/(mp4|webm|ogg)|audio/(mpeg|mp3|ogg|wav|webm|mp4|aac|flac)|application/pdf)$~D', $mime) === 1 => $mime,
            str_starts_with($mime, 'text/'), in_array($mime, ['application/json', 'application/xml', 'application/javascript', 'image/svg+xml'], true) => 'text/plain; charset=utf-8',
            default => $type,
        };
    }
    $mode = $type === 'application/octet-stream' ? 'attachment' : 'inline';
    $filename = trim(preg_replace('/[\x00-\x1f\x7f]/', '', $item['name'])) ?: 'file';
    $fallback = str_replace(['"', '\\'], '_', preg_replace('/[^\x20-\x7e]/', '_', $filename));
    $headers = [
        'Content-Disposition' => "$mode; filename=\"$fallback\"; filename*=UTF-8''" . rawurlencode($filename),
        'Content-Type' => $type,
        'Content-Security-Policy' => $type === 'application/pdf' ? "default-src 'none'; object-src 'self'" : "default-src 'none'; sandbox",
        'Cache-Control' => $public ? 'public, max-age=60' : 'private, no-store',
    ] + responseHeaders();
    $status = 200;
    $start = 0;
    $length = $size;
    if (!$public) {
        $headers['Accept-Ranges'] = 'bytes';
        $range = $_SERVER['HTTP_RANGE'] ?? '';
        if ($inline && preg_match('/^bytes=(\d+)-(\d*)$/D', $range, $match)) {
            $start = (int) $match[1];
            $end = $match[2] === '' ? $size - 1 : (int) $match[2];
            if ($start >= $size || $end >= $size || $start > $end) {
                fclose($file);
                return response('', 416, $headers + ['Content-Range' => "bytes */$size"]);
            }
            $status = 206;
            $headers['Content-Range'] = "bytes $start-$end/$size";
            $length = $end - $start + 1;
        }
    }
    $headers['Content-Length'] = (string) $length;
    if (request()->isMethod('HEAD') || $length === 0) {
        fclose($file);
        return response('', $status, $headers);
    }
    return response()->stream(static function () use ($file, $start, $length) {
        try {
            fseek($file, $start);
            stream_copy_to_stream($file, fopen('php://output', 'wb'), $length);
        } finally {
            fclose($file);
        }
    }, $status, $headers);
}


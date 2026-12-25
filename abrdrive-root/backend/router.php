<?php
declare(strict_types=1);

require __DIR__ . '/bootstrap.php';
require __DIR__ . '/auth.php';
require __DIR__ . '/items.php';
require __DIR__ . '/files.php';

header_remove('X-Powered-By');
ini_set('display_errors', '0');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: strict-origin-when-cross-origin');

$path = rawurldecode(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?? '/');
$method = $_SERVER['REQUEST_METHOD'];
$read = $method === 'GET' || $method === 'HEAD';

try {
    if ($path !== '/api' && !str_starts_with($path, '/api/')) {
        if (!$read || PHP_SAPI !== 'cli-server') fail(404, 'ØµÙØ­Ù‡ ÛŒØ§ÙØª Ù†Ø´Ø¯.');
        $dist = realpath(ROOT);
        if (!$dist) fail(404, 'Ø§Ø¨ØªØ¯Ø§ Ø±Ø§Ø¨Ø· Ø±Ø§ Ø¨Ø§ bun run build Ø¨Ø³Ø§Ø²ÛŒØ¯.');
        if (str_contains($path, "\0")) fail(404, 'ØµÙØ­Ù‡ ÛŒØ§ÙØª Ù†Ø´Ø¯.');
        $file = realpath($dist . $path);
        if (!$file || !str_starts_with($file, $dist . DIRECTORY_SEPARATOR) || !is_file($file)) {
            $file = $dist . '/index.html';
        }
        if (!is_file($file)) fail(404, 'ØµÙØ­Ù‡ ÛŒØ§ÙØª Ù†Ø´Ø¯.');
        $mime = match (strtolower(pathinfo($file, PATHINFO_EXTENSION))) {
            'html' => 'text/html; charset=utf-8', 'js', 'mjs' => 'text/javascript', 'css' => 'text/css',
            'svg' => 'image/svg+xml', 'json', 'map' => 'application/json', 'woff2' => 'font/woff2', 'woff' => 'font/woff',
            'png' => 'image/png', 'jpg', 'jpeg' => 'image/jpeg', 'webp' => 'image/webp', 'avif' => 'image/avif',
            'gif' => 'image/gif', 'ico' => 'image/x-icon', default => 'application/octet-stream',
        };
        header('Content-Type: ' . $mime);
        header('Content-Length: ' . filesize($file));
        if ($method !== 'HEAD') readfile($file);
        exit;
    }
    header('Cache-Control: no-store');
    if (preg_match('~^/api/auth/([a-z-]+)$~D', $path, $match)) authRoute($match[1], $read ? 'GET' : $method);
    if ($read && preg_match('~^/api/shared/([a-zA-Z0-9_-]{1,100})(/download)?$~D', $path, $match)) {
        rate('shared:' . ($_SERVER['REMOTE_ADDR'] ?? 'unknown'), 60, 300);
        $file = row("SELECT * FROM items WHERE share_token = ? AND is_shared = 1 AND is_trashed = 0 AND kind = 'file'", [$match[1]]);
        if (!$file) fail(404, 'ÙØ§ÛŒÙ„ Ø§Ø´ØªØ±Ø§Ú©ÛŒ ÛŒØ§ÙØª Ù†Ø´Ø¯ ÛŒØ§ Ù„ØºÙˆ Ø´Ø¯Ù‡ Ø§Ø³Øª.');
        if (isset($match[2])) {
            if (!$file['storage_key']) fail(404, 'ÙØ§ÛŒÙ„ ÛŒØ§ÙØª Ù†Ø´Ø¯.');
            sendFile($file, ($_GET['inline'] ?? '') === '1', true);
        }
        reply(['file' => ['name' => $file['name'], 'mimeType' => $file['mime_type'], 'sizeBytes' => (int) $file['size_bytes'],
            'updatedAt' => iso($file['updated_at'])]]);
    }

    $route = ($read ? 'GET' : $method) . ' ' . $path;
    if (!in_array($route, [
        'GET /api/me', 'GET /api/items', 'GET /api/folders/tree', 'POST /api/folders', 'POST /api/files/upload',
        'POST /api/files/create-text', 'DELETE /api/trash',
    ], true) &&
        !preg_match('~^(?:PATCH /api/items/\d+|POST /api/items/(?:move|trash|restore|delete)|GET /api/files/\d+/content|PUT /api/files/\d+/text|(?:PUT|PATCH) /api/files/uploads/[^/]+|POST /api/files/uploads/[^/]+/complete)$~D', $route)) {
        fail(404, 'Ù…Ø³ÛŒØ± API ÛŒØ§ÙØª Ù†Ø´Ø¯.');
    }
    $user = requireUser();
    $owner = (int) $user['id'];
    if ($read) {
        if ($path === '/api/me') reply(['user' => profile($user), 'stats' => stats($owner)]);
        if ($path === '/api/items') reply(listing($owner));
        if ($path === '/api/folders/tree') {
            $folders = query("SELECT * FROM items WHERE owner_id = ? AND kind = 'folder' AND is_trashed = 0 ORDER BY name", [$owner])->fetchAll();
            reply(['folders' => array_map('itemJson', $folders)]);
        }
        preg_match('~^/api/files/(\d+)/content$~D', $path, $match);
        $file = item($owner, id($match[1]) ?? 0);
        if (!$file || $file['kind'] !== 'file' || !$file['storage_key']) fail(404, 'ÙØ§ÛŒÙ„ ÛŒØ§ÙØª Ù†Ø´Ø¯.');
        sendFile($file, ($_GET['download'] ?? '') !== '1', false);
    }

    if (preg_match('~^/api/files/uploads/([^/]+)(/complete)?$~D', $path, $match)) {
        resumable($user, $match[1], $method, isset($match[2]));
    }

    [$data, $status] = lock("owner:$owner", function () use ($owner, $path, $user, $method) {
        if ($path === '/api/folders') {
            $input = body();
            return [['item' => itemJson(createItem($owner, id($input['parentId'] ?? null), str($input['name'] ?? null), 'folder'))], 201];
        }
        if ($path === '/api/trash') {
            deleteStoredItems('owner_id = ? AND is_trashed = 1', [$owner]);
            return [['ok' => true], 200];
        }
        if (str_starts_with($path, '/api/files/')) {
            storageDir();
            expireUploads($owner);
            if ($path === '/api/files/upload') return [multipart($user), 201];
            if ($path === '/api/files/create-text') return [textFile($user, null, body()), 201];
            preg_match('~^/api/files/(\d+)/text$~D', $path, $match);
            return [textFile($user, id($match[1]), body()), 200];
        }
        $action = basename($path);
        return [$method === 'PATCH' ? modifyItem($owner, id($action), body()) : batch($owner, $action, body()), 200];
    });
    reply($data, $status);
} catch (ApiError $error) {
    reply(['error' => $error->getMessage()], $error->getCode());
} catch (Throwable $error) {
    error_log(get_class($error) . ' at ' . $error->getFile() . ':' . $error->getLine());
    reply(['error' => 'Ø®Ø·Ø§ÛŒ Ø¯Ø§Ø®Ù„ÛŒ Ø³Ø±ÙˆØ±.'], 500);
}



<?php
declare(strict_types=1);

namespace AbrDrive;

use Illuminate\Support\Facades\Route;

Route::prefix('api')->group(static function () {
    Route::get('auth/status', fn () => authRoute('status', 'GET'));
    Route::post('auth/{action}', fn (string $action) => authRoute($action, 'POST'))
        ->whereIn('action', ['setup-admin', 'login', 'register', 'logout', 'change-password', 'update-credentials']);

    Route::get('shared/{token}/{download?}', static function (string $token, ?string $download = null) {
        rate('shared:' . ($_SERVER['REMOTE_ADDR'] ?? 'unknown'), 60, 300);
        $file = row('SELECT * FROM items WHERE BINARY share_token = BINARY ? AND is_shared = 1 AND is_trashed = 0', [$token]);
        if (!$file) fail(404, 'فایل اشتراکی یافت نشد یا لغو شده است.');
        if ($download !== null) {
            if ($file['kind'] === 'folder') return downloadSharedFolder($file);
            if (!$file['storage_key']) fail(404, 'فایل یافت نشد.');
            return sendFile($file, request()->query('inline') === '1', true);
        }
        return jsonReply(['file' => ['name' => $file['name'], 'kind' => $file['kind'], 'mimeType' => $file['mime_type'],
            'sizeBytes' => (int) $file['size_bytes'], 'updatedAt' => iso($file['updated_at'])]]);
    })->where(['token' => '[a-zA-Z0-9_-]{1,100}', 'download' => 'download']);

    Route::get('me', static function () {
        $user = requireUser();
        return jsonReply(['user' => profile($user), 'stats' => stats((int) $user['id'])]);
    });
    Route::get('items', fn () => jsonReply(listing((int) requireUser()['id'])));
    Route::get('folders/tree', static function () {
        $owner = (int) requireUser()['id'];
        $folders = query("SELECT * FROM items WHERE owner_id = ? AND kind = 'folder' AND is_trashed = 0 ORDER BY name", [$owner])->fetchAll();
        return jsonReply(['folders' => array_map(__NAMESPACE__ . '\itemJson', $folders)]);
    });
    Route::post('folders', fn () => ownerWrite(static function (int $owner) {
        $input = body();
        return jsonReply(['item' => itemJson(createItem($owner, id($input['parentId'] ?? null), str($input['name'] ?? null), 'folder'))], 201);
    }));
    Route::patch('items/{itemId}', fn (string $itemId) =>
        ownerWrite(fn (int $owner) => jsonReply(modifyItem($owner, id($itemId), body()))))->whereNumber('itemId');
    Route::post('items/{action}', fn (string $action) =>
        ownerWrite(fn (int $owner) => jsonReply(batch($owner, $action, body()))))
        ->whereIn('action', ['move', 'trash', 'restore', 'delete']);
    Route::delete('trash', fn () => ownerWrite(static function (int $owner) {
        deleteStoredItems('owner_id = ? AND is_trashed = 1', [$owner]);
        return jsonReply(['ok' => true]);
    }));

    Route::get('files/{itemId}/content', static function (string $itemId) {
        $owner = (int) requireUser()['id'];
        $file = item($owner, id($itemId));
        if (!$file || $file['kind'] !== 'file' || !$file['storage_key']) fail(404, 'فایل یافت نشد.');
        return sendFile($file, request()->query('download') !== '1', false);
    })->whereNumber('itemId');
    Route::post('files/upload', fn () => ownerWrite(fn (int $owner, array $user) => jsonReply(multipart($user), 201), true));
    Route::post('files/create-text', fn () => ownerWrite(fn (int $owner, array $user) => jsonReply(textFile($user, null, body()), 201), true));
    Route::put('files/{itemId}/text', fn (string $itemId) =>
        ownerWrite(fn (int $owner, array $user) => jsonReply(textFile($user, id($itemId), body())), true))->whereNumber('itemId');
    Route::match(['PUT', 'PATCH'], 'files/uploads/{uploadId}', fn (string $uploadId) =>
        resumable(requireUser(), $uploadId, request()->method(), false));
    Route::post('files/uploads/{uploadId}/complete', fn (string $uploadId) =>
        resumable(requireUser(), $uploadId, 'POST', true));
});

Route::get('/{path?}', static function (?string $path = null) {
    $dist = realpath(base_path('dist'));
    abort_unless($dist && is_file($dist . '/index.html'), 404, 'ابتدا رابط را با bun run build بسازید.');
    abort_if(str_contains($path ?? '', "\0"), 404);
    $file = realpath($dist . DIRECTORY_SEPARATOR . ($path ?? ''));
    if (!$file || !str_starts_with($file, $dist . DIRECTORY_SEPARATOR) || !is_file($file)) {
        abort_if(pathinfo($path ?? '', PATHINFO_EXTENSION) !== '', 404);
        $file = $dist . '/index.html';
    }
    $headers = ['X-Content-Type-Options' => 'nosniff'];
    $contentType = match (strtolower(pathinfo($file, PATHINFO_EXTENSION))) {
        'css' => 'text/css; charset=UTF-8',
        'js', 'mjs' => 'text/javascript; charset=UTF-8',
        default => null,
    };
    if ($contentType) $headers['Content-Type'] = $contentType;
    return response()->file($file, $headers);
})->where('path', '(?!api(?:/|$)).*');

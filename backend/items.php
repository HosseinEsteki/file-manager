<?php
declare(strict_types=1);

namespace AbrDrive;

use PDO;

function item(int $owner, int $id): ?array {
    return row('SELECT * FROM items WHERE owner_id = ? AND id = ?', [$owner, $id]);
}

function itemJson(array $item): array {
    return [
        'id' => (int) $item['id'], 'ownerId' => (int) $item['owner_id'], 'parentId' => isset($item['parent_id']) ? (int) $item['parent_id'] : null,
        'kind' => $item['kind'], 'name' => $item['name'], 'mimeType' => $item['mime_type'], 'sizeBytes' => (int) $item['size_bytes'],
        'storageKey' => $item['storage_key'], 'isStarred' => (bool) $item['is_starred'], 'isTrashed' => (bool) $item['is_trashed'],
        'isShared' => (bool) $item['is_shared'], 'shareToken' => $item['share_token'], 'createdAt' => iso($item['created_at']),
        'updatedAt' => iso($item['updated_at']), 'trashedAt' => iso($item['trashed_at']),
    ];
}

function stats(int $owner): array {
    $used = $trashed = $files = $folders = 0;
    $categories = ['images' => 0, 'documents' => 0, 'media' => 0, 'code' => 0, 'other' => 0];
    foreach (query('SELECT kind, name, mime_type, size_bytes, is_trashed FROM items WHERE owner_id = ?', [$owner]) as $record) {
        if ($record['kind'] === 'folder') {
            $folders += !$record['is_trashed'];
            continue;
        }
        $size = (int) $record['size_bytes'];
        $used += $size;
        $trashed += $record['is_trashed'] ? $size : 0;
        $files += !$record['is_trashed'];
        $mime = strtolower($record['mime_type'] ?? '');
        $ext = strtolower(pathinfo($record['name'], PATHINFO_EXTENSION));
        $category = match (true) {
            str_starts_with($mime, 'image/') => 'images',
            str_starts_with($mime, 'video/'), str_starts_with($mime, 'audio/') => 'media',
            preg_match('/pdf|word|document|sheet|excel|presentation/', $mime) === 1,
            in_array($ext, ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt'], true) => 'documents',
            str_starts_with($mime, 'text/'), preg_match('/json|javascript|xml/', $mime) === 1,
            in_array($ext, ['ts', 'tsx', 'js', 'jsx', 'py', 'sql', 'md', 'css', 'html', 'json', 'txt', 'csv', 'yml', 'yaml', 'sh'], true) => 'code',
            default => 'other',
        };
        $categories[$category] += $size;
    }
    return ['usedBytes' => $used, 'trashedBytes' => $trashed, 'totalFiles' => $files, 'totalFolders' => $folders, 'byCategory' => $categories];
}

function name(string $raw): string {
    $name = trim(preg_replace('/[\x00-\x1f\x7f]/', '', str_replace(['/', '\\'], '-', $raw)));
    if ($name === '' || $name === '.' || $name === '..') fail(400, 'نام فایل یا پوشه نامعتبر است.');
    return mb_substr($name, 0, 255);
}

function checkParent(int $owner, ?int $parent): void {
    if ($parent === null) return;
    $item = item($owner, $parent);
    if (!$item || $item['kind'] !== 'folder' || $item['is_trashed']) fail(400, 'پوشه مقصد نامعتبر است.');
}

function uniqueName(int $owner, ?int $parent, string $name, string $kind, ?int $except = null): string {
    $siblings = query('SELECT id, name FROM items WHERE owner_id = ? AND parent_id <=> ? AND is_trashed = 0', [$owner, $parent]);
    $names = [];
    foreach ($siblings as $sibling) {
        if ((int) $sibling['id'] !== $except) $names[mb_strtolower($sibling['name'])] = true;
    }
    if (!isset($names[mb_strtolower($name)])) return $name;
    $dot = strrpos($name, '.');
    $ext = $kind === 'file' && $dot > 0 ? substr($name, $dot) : '';
    $base = $ext === '' ? $name : substr($name, 0, $dot);
    for ($counter = 1; $counter < 1000; $counter++) {
        $candidate = "$base ($counter)$ext";
        if (!isset($names[mb_strtolower($candidate)])) return $candidate;
    }
    return $base . '-' . bin2hex(random_bytes(8)) . $ext;
}

function createItem(int $owner, ?int $parent, string $rawName, string $kind, ?string $mime = null, int $size = 0, ?string $key = null): array {
    checkParent($owner, $parent);
    query('INSERT INTO items (owner_id, parent_id, name, kind, mime_type, size_bytes, storage_key) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [$owner, $parent, uniqueName($owner, $parent, name($rawName), $kind), $kind, $mime, $size, $key]);
    return item($owner, (int) db()->lastInsertId());
}

function folderPath(int $owner, ?int $parent, array $names): ?int {
    checkParent($owner, $parent);
    foreach ($names as $raw) {
        $name = name($raw);
        $folder = row("SELECT id FROM items WHERE owner_id = ? AND parent_id <=> ? AND kind = 'folder'
            AND is_trashed = 0 AND BINARY name = BINARY ? ORDER BY id LIMIT 1", [$owner, $parent, $name]);
        $parent = (int) ($folder ?? createItem($owner, $parent, $name, 'folder'))['id'];
    }
    return $parent;
}

function listing(int $owner): array {
    $view = str($_GET['view'] ?? null);
    $parent = id($_GET['parentId'] ?? null);
    $search = mb_substr(trim(str($_GET['search'] ?? null)), 0, 200);
    $params = [$owner];
    if ($search !== '') {
        $condition = "is_trashed = ? AND LOWER(name) LIKE ? ESCAPE '!' ORDER BY kind, updated_at DESC LIMIT 200";
        $params[] = (int) ($view === 'trash');
        $params[] = '%' . strtr(mb_strtolower($search), ['!' => '!!', '%' => '!%', '_' => '!_']) . '%';
    } else {
        $condition = match ($view) {
            'recent' => "is_trashed = 0 AND kind = 'file' ORDER BY updated_at DESC LIMIT 50",
            'starred' => 'is_trashed = 0 AND is_starred = 1 ORDER BY updated_at DESC',
            'trash' => 'is_trashed = 1 ORDER BY trashed_at DESC, updated_at DESC',
            default => 'is_trashed = 0 AND parent_id <=> ? ORDER BY updated_at DESC',
        };
        if (!in_array($view, ['recent', 'starred', 'trash'], true)) $params[] = $parent;
    }
    $items = query("SELECT * FROM items WHERE owner_id = ? AND $condition", $params)->fetchAll();
    if ($view === 'trash' && $search === '') {
        $trashed = array_fill_keys(array_column($items, 'id'), true);
        $items = array_values(array_filter($items, static fn (array $item) => !isset($trashed[$item['parent_id']])));
    }
    $breadcrumbs = [];
    $seen = [];
    if (!in_array($view, ['recent', 'starred', 'trash'], true) && $search === '') {
        while ($parent && !isset($seen[$parent]) && count($breadcrumbs) < 30) {
            $folder = item($owner, $parent);
            if (!$folder || $folder['kind'] !== 'folder' || $folder['is_trashed']) break;
            $seen[$parent] = true;
            array_unshift($breadcrumbs, ['id' => $parent, 'name' => $folder['name']]);
            $parent = (int) $folder['parent_id'];
        }
    }
    return ['items' => array_map(__NAMESPACE__ . '\\itemJson', $items), 'breadcrumbs' => $breadcrumbs, 'stats' => stats($owner)];
}

function marks(array $ids): string {
    return implode(',', array_fill(0, count($ids), '?'));
}

function descendants(int $owner, array $ids): array {
    $children = [];
    foreach (query('SELECT id, parent_id FROM items WHERE owner_id = ?', [$owner]) as $item) {
        $children[(int) $item['parent_id']][] = (int) $item['id'];
    }
    $seen = array_fill_keys($ids, true);
    for ($index = 0; $index < count($ids); $index++) {
        foreach ($children[$ids[$index]] ?? [] as $child) {
            if (isset($seen[$child])) continue;
            $seen[$child] = true;
            $ids[] = $child;
        }
    }
    return $ids;
}

function modifyItem(int $owner, int $id, array $data): array {
    $current = item($owner, $id);
    if (!$current) fail(404, 'فایل یا پوشه یافت نشد.');
    $name = is_string($data['name'] ?? null)
        ? uniqueName($owner, isset($current['parent_id']) ? (int) $current['parent_id'] : null, name($data['name']), $current['kind'], $id) : $current['name'];
    $star = is_bool($data['isStarred'] ?? null) ? $data['isStarred'] : $current['is_starred'];
    $shared = (bool) $current['is_shared'];
    $token = $current['share_token'];
    if (is_bool($data['isShared'] ?? null)) {
        if ($current['is_trashed']) fail(400, 'این مورد قابل اشتراک‌گذاری نیست.');
        $shared = $data['isShared'];
        $token = $shared ? ($token ?: b64(random_bytes(24))) : null;
    }
    query('UPDATE items SET name = ?, is_starred = ?, is_shared = ?, share_token = ?, updated_at = NOW() WHERE owner_id = ? AND id = ?',
        [$name, (int) $star, (int) $shared, $token, $owner, $id]);
    return ['item' => itemJson(item($owner, $id))];
}

function batch(int $owner, string $action, array $data): array {
    $selected = [];
    foreach (is_array($data['ids'] ?? null) ? $data['ids'] : [] as $value) {
        try {
            if ($value = id($value)) $selected[$value] = $value;
        } catch (ApiError) {
            continue;
        }
        if (count($selected) === 500) break;
    }
    if (!$selected) fail(400, 'هیچ موردی انتخاب نشده است.');
    $top = query('SELECT * FROM items WHERE owner_id = ? AND id IN (' . marks($selected) . ')', [$owner, ...array_values($selected)])->fetchAll();
    if ($action === 'move') $top = array_values(array_filter($top, static fn (array $item) => !$item['is_trashed']));
    if ($action === 'delete') {
        foreach ($top as $entry) if (!$entry['is_trashed']) fail(400, 'ابتدا فایل را به سطل زباله منتقل کنید.');
    }
    if (!$top) return match ($action) {
        'move' => ['items' => []], 'delete' => ['deletedCount' => count($selected)], default => ['count' => 0],
    };
    $ids = array_map('intval', array_column($top, 'id'));
    $all = descendants($owner, $ids);
    $condition = 'owner_id = ? AND id IN (' . marks($all) . ')';
    $params = [$owner, ...$all];
    if ($action === 'move') {
        $parent = id($data['targetParentId'] ?? null);
        checkParent($owner, $parent);
        if (in_array($parent, $all, true)) fail(400, 'انتقال پوشه به خودش یا زیرپوشه مجاز نیست.');
        $topCondition = 'owner_id = ? AND id IN (' . marks($ids) . ')';
        query("UPDATE items SET parent_id = ?, updated_at = NOW() WHERE $topCondition", [$parent, $owner, ...$ids]);
        return ['items' => array_map(__NAMESPACE__ . '\\itemJson', query("SELECT * FROM items WHERE $topCondition", [$owner, ...$ids])->fetchAll())];
    }
    if ($action === 'delete') {
        deleteStoredItems("$condition AND is_trashed = 1", $params);
        return ['deletedCount' => count($selected)];
    }
    if ($action === 'trash') {
        $updated = query("UPDATE items SET is_trashed = 1, trashed_at = NOW(), is_shared = 0, updated_at = NOW() WHERE $condition", $params);
        return ['count' => $updated->rowCount()];
    }
    transaction(function () use ($condition, $params, $top, $owner) {
        query("UPDATE items SET is_trashed = 0, trashed_at = NULL, updated_at = NOW() WHERE $condition", $params);
        foreach ($top as $record) {
            if ($record['parent_id'] === null) continue;
            $parent = item($owner, (int) $record['parent_id']);
            if (!$parent || $parent['is_trashed']) query('UPDATE items SET parent_id = NULL WHERE owner_id = ? AND id = ?', [$owner, $record['id']]);
        }
    });
    return ['count' => count($all)];
}

function deleteStoredItems(string $condition, array $params): void {
    $keys = transaction(function () use ($condition, $params) {
        $keys = query("SELECT storage_key FROM items WHERE $condition FOR UPDATE", $params)->fetchAll(PDO::FETCH_COLUMN);
        query("DELETE FROM items WHERE $condition", $params);
        return $keys;
    });
    removeStored($keys);
}


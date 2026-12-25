import { getSessionToken } from './session.ts';
import type {
  AuthStatusResponse,
  BreadcrumbItem,
  DriveItem,
  DriveView,
  StorageStats,
  UserProfile,
} from '../types/drive.ts';

async function publicFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(url, { ...init, headers, credentials: 'include' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'خطا در ارتباط با سرور.');
  }
  return data as T;
}

async function apiFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const token = getSessionToken();
  const headers = new Headers(init.headers);
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...init, headers, credentials: 'include' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, data.error || 'خطا در ارتباط با سرور.');
  }
  return data as T;
}

class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export async function uploadResumable(
  id: string,
  ownerId: number,
  file: File,
  parentId: number | null,
  relativePath: string | undefined,
  onProgress: (percent: number) => void
) {
  const url = '/api/files/uploads/' + id;
  const metadata = JSON.stringify({
    ownerId,
    size: file.size,
    name: file.name,
    mimeType: file.type,
    parentId,
    folders: relativePath?.split('/').slice(0, -1) ?? [],
  });
  let failures = 0;
  for (;;) {
    try {
      let { offset, chunkBytes } = await apiFetch<{ offset: number; chunkBytes: number }>(url, {
        method: 'PUT', body: metadata, signal: AbortSignal.timeout(60_000),
      });
      if (!Number.isSafeInteger(offset) || offset < 0 || offset > file.size ||
        !Number.isSafeInteger(chunkBytes) || chunkBytes <= 0) {
        throw new Error('پاسخ موقعیت آپلود نامعتبر است.');
      }
      while (offset < file.size) {
        onProgress(Math.floor(offset / file.size * 100));
        const end = Math.min(offset + chunkBytes, file.size);
        const result = await apiFetch<{ offset: number }>(url, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/octet-stream', 'Upload-Offset': String(offset) },
          body: file.slice(offset, end),
          signal: AbortSignal.timeout(300_000),
        });
        if (result.offset !== end) throw new Error('پاسخ موقعیت آپلود نامعتبر است.');
        offset = end;
        failures = 0;
      }
      onProgress(99);
      await apiFetch(url + '/complete', { method: 'POST', signal: AbortSignal.timeout(60_000) });
      onProgress(100);
      return;
    } catch (error) {
      const retryable = error instanceof TypeError ||
        error instanceof DOMException && error.name === 'TimeoutError' ||
        error instanceof ApiError && [408, 409, 500, 502, 503, 504].includes(error.status);
      if (!retryable) throw error;
      if (failures >= 4) throw new Error('ارتباط یا ذخیره‌سازی آپلود ناموفق بود. دوباره تلاش کنید.');
      await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** failures));
      failures++;
    }
  }
}

export async function fetchAuthStatus(): Promise<AuthStatusResponse> {
  return publicFetch('/api/auth/status');
}

export async function setupInitialAdminApi(payload: {
  username: string;
  password: string;
  displayName?: string;
}): Promise<{ token: string; user: UserProfile; stats: StorageStats }> {
  return publicFetch('/api/auth/setup-admin', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function loginWithPasswordApi(payload: {
  username: string;
  password: string;
  rememberMe?: boolean;
}): Promise<{ token: string; user: UserProfile; stats: StorageStats }> {
  return publicFetch('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function registerWithPasswordApi(payload: {
  username: string;
  password: string;
  displayName?: string;
  rememberMe?: boolean;
}): Promise<{ token: string; user: UserProfile; stats: StorageStats }> {
  return publicFetch('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function logoutApi(): Promise<{ ok: boolean }> {
  return publicFetch('/api/auth/logout', {
    method: 'POST',
  });
}

export async function changePasswordApi(payload: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ ok: boolean }> {
  return apiFetch('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateCredentialsApi(payload: {
  currentPassword: string;
  newUsername?: string;
  newPassword?: string;
}): Promise<{ token: string; user: UserProfile }> {
  return apiFetch('/api/auth/update-credentials', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchMe(): Promise<{ user: UserProfile; stats: StorageStats }> {
  return apiFetch('/api/me');
}

export async function fetchItems(params: {
  view: DriveView;
  parentId?: number | null;
  search?: string;
}): Promise<{
  items: DriveItem[];
  breadcrumbs: BreadcrumbItem[];
  stats: StorageStats;
}> {
  const qs = new URLSearchParams();
  qs.set('view', params.view);
  if (params.parentId !== undefined && params.parentId !== null) {
    qs.set('parentId', String(params.parentId));
  }
  if (params.search && params.search.trim()) {
    qs.set('search', params.search.trim());
  }
  return apiFetch(`/api/items?${qs.toString()}`);
}

export async function fetchFolderTree(): Promise<{ folders: DriveItem[] }> {
  return apiFetch('/api/folders/tree');
}

export async function createFolderApi(
  name: string,
  parentId: number | null
): Promise<{ item: DriveItem }> {
  return apiFetch('/api/folders', {
    method: 'POST',
    body: JSON.stringify({ name, parentId }),
  });
}

export async function createTextFileApi(
  name: string,
  content: string,
  parentId: number | null
): Promise<{ item: DriveItem }> {
  return apiFetch('/api/files/create-text', {
    method: 'POST',
    body: JSON.stringify({ name, content, parentId }),
  });
}

export async function updateItemApi(
  id: number,
  patch: { name?: string; isStarred?: boolean; isShared?: boolean }
): Promise<{ item: DriveItem }> {
  return apiFetch(`/api/items/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export async function moveItemsApi(
  ids: number[],
  targetParentId: number | null
): Promise<{ items: DriveItem[] }> {
  return apiFetch('/api/items/move', {
    method: 'POST',
    body: JSON.stringify({ ids, targetParentId }),
  });
}

export async function trashItemsApi(ids: number[]): Promise<{ count: number }> {
  return apiFetch('/api/items/trash', {
    method: 'POST',
    body: JSON.stringify({ ids }),
  });
}

export async function restoreItemsApi(ids: number[]): Promise<{ count: number }> {
  return apiFetch('/api/items/restore', {
    method: 'POST',
    body: JSON.stringify({ ids }),
  });
}

export async function deleteItemsPermanentlyApi(
  ids: number[]
): Promise<{ deletedCount: number }> {
  return apiFetch('/api/items/delete', {
    method: 'POST',
    body: JSON.stringify({ ids }),
  });
}

export async function emptyTrashApi(): Promise<{ ok: boolean }> {
  return apiFetch('/api/trash', {
    method: 'DELETE',
  });
}

export async function saveTextFileApi(
  id: number,
  content: string
): Promise<{ item: DriveItem }> {
  return apiFetch(`/api/files/${id}/text`, {
    method: 'PUT',
    body: JSON.stringify({ content }),
  });
}

export async function fetchFileBlob(id: number, download = false): Promise<Blob> {
  const token = getSessionToken();
  const url = `/api/files/${id}/content${download ? '?download=1' : ''}`;
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(url, {
    headers,
    credentials: 'include',
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'خطا در دریافت فایل.');
  }
  return await res.blob();
}

export async function downloadFileToDevice(item: DriveItem): Promise<void> {
  const blob = await fetchFileBlob(item.id, true);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = item.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export async function uploadFileWithProgress(
  file: File,
  parentId: number | null,
  relativePath: string | undefined,
  onProgress: (pct: number) => void
): Promise<DriveItem[]> {
  const token = getSessionToken();

  return new Promise((resolve, reject) => {
    const formData = new FormData();
    if (parentId !== null) {
      formData.append('parentId', String(parentId));
    }
    if (relativePath) {
      formData.append('relativePaths', JSON.stringify([relativePath]));
    }
    formData.append('files[]', file);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/files/upload');
    xhr.withCredentials = true;
    xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        const pct = Math.min(99, Math.round((event.loaded / event.total) * 100));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300) {
          onProgress(100);
          resolve(data.items || []);
        } else {
          reject(new Error(data.error || 'خطا در بارگذاری فایل.'));
        }
      } catch {
        reject(new Error('پاسخ نامعتبر از سرور هنگام بارگذاری.'));
      }
    };

    xhr.onerror = () => {
      reject(new Error('خطای شبکه هنگام بارگذاری فایل.'));
    };

    xhr.send(formData);
  });
}

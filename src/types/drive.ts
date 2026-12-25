export type DriveView = 'drive' | 'recent' | 'starred' | 'trash';

export type FileCategory = 'all' | 'folder' | 'image' | 'document' | 'media' | 'code';

export type SortField = 'name' | 'updatedAt' | 'sizeBytes';
export type SortDirection = 'asc' | 'desc';

export interface UserProfile {
  id: number;
  uid: string;
  username: string | null;
  role: string;
  email: string;
  displayName: string | null;
  photoUrl: string | null;
  storageQuotaBytes: number;
  authProvider: 'password' | 'google';
}

export interface AuthStatusResponse {
  needsAdminSetup: boolean;
}

export interface DriveItem {
  id: number;
  ownerId: number;
  parentId: number | null;
  name: string;
  kind: 'folder' | 'file';
  mimeType: string | null;
  sizeBytes: number;
  storageKey: string | null;
  isStarred: boolean;
  isTrashed: boolean;
  trashedAt: string | null;
  isShared: boolean;
  shareToken: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BreadcrumbItem {
  id: number;
  name: string;
}

export interface StorageStats {
  usedBytes: number;
  trashedBytes: number;
  totalFiles: number;
  totalFolders: number;
  byCategory: {
    images: number;
    documents: number;
    media: number;
    code: number;
    other: number;
  };
}

export interface UploadTask {
  id: string;
  name: string;
  size: number;
  progress: number;
  status: 'queued' | 'uploading' | 'done' | 'error';
  error?: string;
}

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'info' | 'success' | 'error';
}

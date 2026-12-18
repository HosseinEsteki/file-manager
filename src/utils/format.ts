import type { DriveItem, FileCategory } from '../types/drive.ts';

export function formatBytes(bytes: number): string {
  const num = Number(bytes) || 0;
  if (num === 0) return '۰ بایت';
  const units = ['بایت', 'کیلوبایت', 'مگابایت', 'گیگابایت', 'ترابایت'];
  const k = 1024;
  const i = Math.min(Math.floor(Math.log(num) / Math.log(k)), units.length - 1);
  const value = num / Math.pow(k, i);
  const formatted = value >= 100 || i === 0 ? value.toFixed(0) : value.toFixed(1);
  return `${formatted} ${units[i]}`;
}

export function formatPersianDate(dateInput: string | Date | null | undefined): string {
  if (!dateInput) return '—';
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return date.toLocaleDateString();
  }
}

export function formatShortDate(dateInput: string | Date | null | undefined): string {
  if (!dateInput) return '—';
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(date);
  } catch {
    return date.toLocaleDateString();
  }
}

export function getFileExtension(name: string): string {
  const idx = name.lastIndexOf('.');
  if (idx <= 0 || idx === name.length - 1) return '';
  return name.slice(idx + 1).toLowerCase();
}

export function isPreviewableImage(item: Pick<DriveItem, 'kind' | 'mimeType' | 'name'>): boolean {
  if (item.kind !== 'file') return false;
  const mime = (item.mimeType || '').toLowerCase();
  const ext = getFileExtension(item.name);
  if (mime === 'image/svg+xml' || ext === 'svg') return false; // Served as text for XSS safety
  return mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'avif'].includes(ext);
}

export function isPreviewablePdf(item: Pick<DriveItem, 'kind' | 'mimeType' | 'name'>): boolean {
  if (item.kind !== 'file') return false;
  const mime = (item.mimeType || '').toLowerCase();
  return mime === 'application/pdf' || getFileExtension(item.name) === 'pdf';
}

export function isPreviewableVideo(item: Pick<DriveItem, 'kind' | 'mimeType' | 'name'>): boolean {
  if (item.kind !== 'file') return false;
  const mime = (item.mimeType || '').toLowerCase();
  const ext = getFileExtension(item.name);
  return mime.startsWith('video/') || ['mp4', 'webm', 'ogg', 'mov'].includes(ext);
}

export function isPreviewableAudio(item: Pick<DriveItem, 'kind' | 'mimeType' | 'name'>): boolean {
  if (item.kind !== 'file') return false;
  const mime = (item.mimeType || '').toLowerCase();
  const ext = getFileExtension(item.name);
  return mime.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a', 'flac'].includes(ext);
}

export function isPreviewableText(item: Pick<DriveItem, 'kind' | 'mimeType' | 'name'>): boolean {
  if (item.kind !== 'file') return false;
  const mime = (item.mimeType || '').toLowerCase();
  const ext = getFileExtension(item.name);
  return (
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    mime === 'application/xml' ||
    mime === 'application/javascript' ||
    [
      'txt', 'md', 'markdown', 'json', 'csv', 'xml', 'yaml', 'yml',
      'js', 'jsx', 'ts', 'tsx', 'css', 'scss', 'html', 'htm', 'svg',
      'py', 'sql', 'sh', 'env', 'ini', 'log', 'php', 'java', 'go', 'rs', 'c', 'cpp', 'h',
    ].includes(ext)
  );
}

export function getItemCategory(item: DriveItem): Exclude<FileCategory, 'all'> {
  if (item.kind === 'folder') return 'folder';
  if (isPreviewableImage(item)) return 'image';
  if (isPreviewableVideo(item) || isPreviewableAudio(item)) return 'media';

  const mime = (item.mimeType || '').toLowerCase();
  const ext = getFileExtension(item.name);

  if (
    mime.includes('pdf') ||
    mime.includes('word') ||
    mime.includes('document') ||
    mime.includes('sheet') ||
    mime.includes('excel') ||
    mime.includes('presentation') ||
    ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'rtf'].includes(ext)
  ) {
    return 'document';
  }
  if (isPreviewableText(item)) return 'code';
  return 'document';
}

export function getFileTypeLabel(item: DriveItem): string {
  if (item.kind === 'folder') return 'پوشه';
  const ext = getFileExtension(item.name);
  const mime = (item.mimeType || '').toLowerCase();

  if (mime === 'application/pdf' || ext === 'pdf') return 'سند PDF';
  if (isPreviewableImage(item)) return ext ? `تصویر ${ext.toUpperCase()}` : 'تصویر';
  if (isPreviewableVideo(item)) return ext ? `ویدیو ${ext.toUpperCase()}` : 'ویدیو';
  if (isPreviewableAudio(item)) return ext ? `صوت ${ext.toUpperCase()}` : 'فایل صوتی';
  if (['doc', 'docx', 'odt', 'rtf'].includes(ext)) return 'سند متنی Word';
  if (['xls', 'xlsx', 'csv'].includes(ext)) return 'صفحه گسترده';
  if (['ppt', 'pptx'].includes(ext)) return 'ارائه';
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) return 'فایل فشرده';
  if (['js', 'ts', 'tsx', 'jsx', 'py', 'sql', 'html', 'css', 'json', 'php'].includes(ext)) {
    return `کد ${ext.toUpperCase()}`;
  }
  if (ext === 'md' || ext === 'txt') return 'فایل متنی';
  return ext ? `فایل ${ext.toUpperCase()}` : 'فایل';
}

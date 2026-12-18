import React, { useEffect, useState } from 'react';
import {
  File,
  FileArchive,
  FileAudio,
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Folder,
  Presentation,
} from 'lucide-react';
import type { DriveItem } from '../types/drive.ts';
import {
  getFileExtension,
  isPreviewableAudio,
  isPreviewableImage,
  isPreviewablePdf,
  isPreviewableText,
  isPreviewableVideo,
} from '../utils/format.ts';
import { fetchFileBlob } from '../lib/api.ts';

interface FileIconProps {
  item: Pick<DriveItem, 'kind' | 'mimeType' | 'name'>;
  className?: string;
}

export function FileIcon({ item, className = 'w-5 h-5' }: FileIconProps) {
  if (item.kind === 'folder') {
    return (
      <Folder
        className={`${className} text-blue-600 dark:text-blue-400 fill-blue-500/20`}
      />
    );
  }

  const ext = getFileExtension(item.name);

  if (isPreviewableImage(item)) {
    return <FileImage className={`${className} text-rose-500 dark:text-rose-400`} />;
  }
  if (isPreviewablePdf(item)) {
    return <FileText className={`${className} text-red-600 dark:text-red-400`} />;
  }
  if (isPreviewableVideo(item)) {
    return <FileVideo className={`${className} text-indigo-600 dark:text-indigo-400`} />;
  }
  if (isPreviewableAudio(item)) {
    return <FileAudio className={`${className} text-amber-600 dark:text-amber-400`} />;
  }
  if (['xls', 'xlsx', 'csv'].includes(ext)) {
    return <FileSpreadsheet className={`${className} text-emerald-600 dark:text-emerald-400`} />;
  }
  if (['ppt', 'pptx'].includes(ext)) {
    return <Presentation className={`${className} text-orange-600 dark:text-orange-400`} />;
  }
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) {
    return <FileArchive className={`${className} text-slate-600 dark:text-slate-400`} />;
  }
  if (['doc', 'docx', 'odt', 'rtf'].includes(ext)) {
    return <FileText className={`${className} text-blue-600 dark:text-blue-400`} />;
  }
  if (isPreviewableText(item)) {
    return <FileCode2 className={`${className} text-sky-600 dark:text-sky-400`} />;
  }

  return <File className={`${className} text-slate-500 dark:text-slate-400`} />;
}

// Bounded in-memory thumbnail cache keyed by `${item.id}:${item.updatedAt}`
const MAX_THUMBNAIL_CACHE = 100;
const thumbnailCache = new Map<string, string>();

function setCachedThumbnail(key: string, url: string) {
  if (thumbnailCache.has(key)) {
    const existing = thumbnailCache.get(key)!;
    if (existing !== url) {
      URL.revokeObjectURL(existing);
    }
    thumbnailCache.delete(key);
  }
  thumbnailCache.set(key, url);
  while (thumbnailCache.size > MAX_THUMBNAIL_CACHE) {
    const oldestKey = thumbnailCache.keys().next().value;
    if (oldestKey === undefined) break;
    const oldestUrl = thumbnailCache.get(oldestKey);
    if (oldestUrl) URL.revokeObjectURL(oldestUrl);
    thumbnailCache.delete(oldestKey);
  }
}

export function clearThumbnailCache() {
  for (const url of thumbnailCache.values()) {
    URL.revokeObjectURL(url);
  }
  thumbnailCache.clear();
}

export function ImageThumbnail({ item }: { item: DriveItem }) {
  const cacheKey = `${item.id}:${item.updatedAt}`;
  const [src, setSrc] = useState<string | null>(() => thumbnailCache.get(cacheKey) || null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!isPreviewableImage(item)) return;
    const cached = thumbnailCache.get(cacheKey);
    if (cached) {
      setSrc(cached);
      return;
    }

    let cancelled = false;
    fetchFileBlob(item.id, false)
      .then((blob) => {
        if (cancelled) return;
        const objectUrl = URL.createObjectURL(blob);
        setCachedThumbnail(cacheKey, objectUrl);
        setSrc(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
    };
  }, [cacheKey, item]);

  if (!src || failed) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-slate-100 dark:bg-slate-800/60">
        <FileIcon item={item} className="w-10 h-10" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={item.name}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
    />
  );
}

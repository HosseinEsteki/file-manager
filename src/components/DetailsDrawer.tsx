import React from 'react';
import {
  Download,
  FolderInput,
  Pencil,
  Share2,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { DriveItem } from '../types/drive.ts';
import {
  formatBytes,
  formatPersianDate,
  getFileTypeLabel,
  isPreviewableImage,
} from '../utils/format.ts';
import { FileIcon, ImageThumbnail } from './FileIcon.tsx';

interface DetailsDrawerProps {
  item: DriveItem | null;
  isOverlay?: boolean;
  onClose: () => void;
  onPreview: (item: DriveItem) => void;
  onDownload: (item: DriveItem) => void;
  onRename: (item: DriveItem) => void;
  onMove: (ids: number[]) => void;
  onToggleStar: (item: DriveItem) => void;
  onShare: (item: DriveItem) => void;
  onTrash: (ids: number[]) => void;
}

export function DetailsDrawer({
  item,
  isOverlay = false,
  onClose,
  onPreview,
  onDownload,
  onRename,
  onMove,
  onToggleStar,
  onShare,
  onTrash,
}: DetailsDrawerProps) {
  if (!item) return null;

  return (
    <aside
      className={`w-80 max-w-[90vw] shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col overflow-y-auto ${
        isOverlay ? 'h-full shadow-2xl' : 'h-[calc(100vh-4rem)] sticky top-16'
      }`}
    >
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <FileIcon item={item} className="w-4.5 h-4.5 shrink-0" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
            {item.name}
          </h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          aria-label="بستن جزئیات"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Preview Thumbnail */}
      <div className="p-5 border-b border-slate-200 dark:border-slate-800">
        <div
          onClick={() => item.kind === 'file' && onPreview(item)}
          className={`aspect-16/10 w-full rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-center ${
            item.kind === 'file' ? 'cursor-pointer group' : ''
          }`}
        >
          {isPreviewableImage(item) ? (
            <ImageThumbnail item={item} />
          ) : (
            <FileIcon item={item} className="w-12 h-12" />
          )}
        </div>

        {/* Quick Actions */}
        {!item.isTrashed && (
          <div className="mt-4 grid grid-cols-2 gap-2">
            {item.kind === 'file' && (
              <button
                type="button"
                onClick={() => onDownload(item)}
                className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>دانلود</span>
              </button>
            )}

            {item.kind === 'file' && (
              <button
                type="button"
                onClick={() => onShare(item)}
                className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>اشتراک</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onRename(item)}
              className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>تغییر نام</span>
            </button>

            <button
              type="button"
              onClick={() => onMove([item.id])}
              className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <FolderInput className="w-3.5 h-3.5" />
              <span>انتقال</span>
            </button>
          </div>
        )}
      </div>

      {/* Metadata List */}
      <div className="p-5 space-y-4 text-xs">
        <h4 className="font-semibold text-slate-900 dark:text-white">مشخصات</h4>

        <dl className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <dt className="text-slate-500 dark:text-slate-400">نوع</dt>
            <dd className="text-slate-800 dark:text-slate-200 font-medium">
              {getFileTypeLabel(item)}
            </dd>
          </div>

          {item.kind === 'file' && (
            <div className="flex items-center justify-between gap-3">
              <dt className="text-slate-500 dark:text-slate-400">حجم</dt>
              <dd className="text-slate-800 dark:text-slate-200 tabular-nums">
                {formatBytes(item.sizeBytes)}
              </dd>
            </div>
          )}

          <div className="flex items-center justify-between gap-3">
            <dt className="text-slate-500 dark:text-slate-400">ایجاد شده</dt>
            <dd className="text-slate-800 dark:text-slate-200 tabular-nums">
              {formatPersianDate(item.createdAt)}
            </dd>
          </div>

          <div className="flex items-center justify-between gap-3">
            <dt className="text-slate-500 dark:text-slate-400">آخرین تغییر</dt>
            <dd className="text-slate-800 dark:text-slate-200 tabular-nums">
              {formatPersianDate(item.updatedAt)}
            </dd>
          </div>

          {item.kind === 'file' && (
            <div className="flex items-center justify-between gap-3">
              <dt className="text-slate-500 dark:text-slate-400">وضعیت اشتراک</dt>
              <dd className="text-slate-800 dark:text-slate-200">
                {item.isShared ? 'دارای لینک عمومی' : 'خصوصی'}
              </dd>
            </div>
          )}
        </dl>

        {!item.isTrashed && (
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <button
              type="button"
              onClick={() => onToggleStar(item)}
              className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-amber-600 dark:hover:text-amber-400 flex items-center gap-1.5 cursor-pointer"
            >
              <Star
                className={`w-4 h-4 ${
                  item.isStarred ? 'fill-amber-400 text-amber-500' : ''
                }`}
              />
              <span>{item.isStarred ? 'حذف ستاره' : 'ستاره‌دار کردن'}</span>
            </button>

            <button
              type="button"
              onClick={() => onTrash([item.id])}
              className="text-xs font-medium text-red-600 dark:text-red-400 hover:underline flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>حذف</span>
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}

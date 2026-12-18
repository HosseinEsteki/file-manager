import React, { useEffect, useState } from 'react';
import {
  Check,
  Download,
  Edit3,
  Loader2,
  Save,
  Share2,
  Star,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { DriveItem } from '../types/drive.ts';
import {
  formatBytes,
  formatPersianDate,
  getFileTypeLabel,
  isPreviewableAudio,
  isPreviewableImage,
  isPreviewablePdf,
  isPreviewableText,
  isPreviewableVideo,
} from '../utils/format.ts';
import { fetchFileBlob, saveTextFileApi } from '../lib/api.ts';
import { FileIcon } from './FileIcon.tsx';

interface FilePreviewModalProps {
  item: DriveItem | null;
  onClose: () => void;
  onDownload: (item: DriveItem) => void;
  onToggleStar: (item: DriveItem) => void;
  onShare: (item: DriveItem) => void;
  onTrash: (item: DriveItem) => void;
  onItemUpdated: (item: DriveItem) => void;
}

export function FilePreviewModal({
  item,
  onClose,
  onDownload,
  onToggleStar,
  onShare,
  onTrash,
  onItemUpdated,
}: FilePreviewModalProps) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [textContent, setTextContent] = useState<string>('');
  const [isEditing, setIsEditing] = useState(false);
  const [savingText, setSavingText] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [zoomed, setZoomed] = useState(false);

  const isImage = item ? isPreviewableImage(item) : false;
  const isPdf = item ? isPreviewablePdf(item) : false;
  const isVideo = item ? isPreviewableVideo(item) : false;
  const isAudio = item ? isPreviewableAudio(item) : false;
  const isText = item ? isPreviewableText(item) : false;

  useEffect(() => {
    if (!item) return;
    setIsEditing(false);
    setZoomed(false);
    setError(null);
    setBlobUrl(null);
    setTextContent('');

    if (!isImage && !isPdf && !isVideo && !isAudio && !isText) {
      return;
    }

    let revoked = false;
    let createdUrl: string | null = null;
    setLoading(true);

    fetchFileBlob(item.id, false)
      .then(async (blob) => {
        if (revoked) return;
        if (isText) {
          const text = await blob.text();
          setTextContent(text);
        } else {
          createdUrl = URL.createObjectURL(blob);
          setBlobUrl(createdUrl);
        }
      })
      .catch((err) => {
        if (!revoked) {
          setError(err instanceof Error ? err.message : 'خطا در بارگذاری پیش‌نمایش.');
        }
      })
      .finally(() => {
        if (!revoked) setLoading(false);
      });

    return () => {
      revoked = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [item, isImage, isPdf, isVideo, isAudio, isText]);

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, onClose]);

  if (!item) return null;

  const handleSaveText = async () => {
    setSavingText(true);
    setError(null);
    try {
      const { item: updated } = await saveTextFileApi(item.id, textContent);
      onItemUpdated(updated);
      setIsEditing(false);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در ذخیره فایل.');
    } finally {
      setSavingText(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-950/85 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Top Action Bar */}
      <div className="h-16 px-4 sm:px-6 bg-slate-900/95 border-b border-slate-800 flex items-center justify-between gap-4 text-white shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <FileIcon item={item} className="w-5 h-5 shrink-0" />
          <div className="min-w-0">
            <h2 className="text-sm font-semibold truncate">{item.name}</h2>
            <div className="text-xs text-slate-400 flex items-center gap-2 tabular-nums">
              <span>{getFileTypeLabel(item)}</span>
              <span aria-hidden="true">·</span>
              <span>{formatBytes(item.sizeBytes)}</span>
              <span className="hidden sm:inline" aria-hidden="true">·</span>
              <span className="hidden sm:inline">{formatPersianDate(item.updatedAt)}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isImage && blobUrl && (
            <button
              type="button"
              onClick={() => setZoomed((z) => !z)}
              title={zoomed ? 'بزرگنمایی عادی' : 'بزرگنمایی'}
              className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {zoomed ? <ZoomOut className="w-4.5 h-4.5" /> : <ZoomIn className="w-4.5 h-4.5" />}
            </button>
          )}

          {isText && !item.isTrashed && !loading && (
            isEditing ? (
              <button
                type="button"
                onClick={handleSaveText}
                disabled={savingText}
                className="h-9 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                {savingText ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>ذخیره</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setIsEditing(true)}
                className="h-9 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                {savedNotice ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>ذخیره شد</span>
                  </>
                ) : (
                  <>
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>ویرایش</span>
                  </>
                )}
              </button>
            )
          )}

          {!item.isTrashed && (
            <>
              <button
                type="button"
                onClick={() => onToggleStar(item)}
                title={item.isStarred ? 'حذف از ستاره‌دارها' : 'افزودن به ستاره‌دارها'}
                className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Star
                  className={`w-4.5 h-4.5 ${
                    item.isStarred ? 'fill-amber-400 text-amber-400' : ''
                  }`}
                />
              </button>

              <button
                type="button"
                onClick={() => onShare(item)}
                title="اشتراک‌گذاری"
                className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Share2 className="w-4.5 h-4.5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => onDownload(item)}
            title="دانلود"
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Download className="w-4.5 h-4.5" />
          </button>

          {!item.isTrashed && (
            <button
              type="button"
              onClick={() => {
                onTrash(item);
                onClose();
              }}
              title="انتقال به سطل زباله"
              className="p-2 rounded-lg text-slate-300 hover:text-red-400 hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Trash2 className="w-4.5 h-4.5" />
            </button>
          )}

          <div className="w-px h-5 bg-slate-700 mx-1" />

          <button
            type="button"
            onClick={onClose}
            title="بستن"
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Content Area */}
      <div className="flex-1 overflow-auto flex items-center justify-center p-4 sm:p-8">
        {loading ? (
          <div className="flex flex-col items-center gap-3 text-slate-300">
            <Loader2 className="w-8 h-8 animate-spin text-blue-400" />
            <span className="text-sm">در حال بارگذاری پیش‌نمایش...</span>
          </div>
        ) : error ? (
          <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-6 text-center space-y-4">
            <p className="text-sm text-red-400">{error}</p>
            <button
              type="button"
              onClick={() => onDownload(item)}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium cursor-pointer"
            >
              دانلود فایل
            </button>
          </div>
        ) : isImage && blobUrl ? (
          <img
            src={blobUrl}
            alt={item.name}
            referrerPolicy="no-referrer"
            onClick={() => setZoomed((z) => !z)}
            className={`rounded-lg shadow-2xl transition-transform duration-200 cursor-zoom-in ${
              zoomed
                ? 'max-w-none w-auto max-h-none cursor-zoom-out'
                : 'max-w-full max-h-[82vh] object-contain'
            }`}
          />
        ) : isPdf && blobUrl ? (
          <iframe
            src={blobUrl}
            title={item.name}
            className="w-full max-w-5xl h-[82vh] rounded-xl bg-white border border-slate-700"
          />
        ) : isVideo && blobUrl ? (
          <video
            src={blobUrl}
            controls
            autoPlay={false}
            className="max-w-full max-h-[80vh] rounded-xl shadow-2xl bg-black"
          />
        ) : isAudio && blobUrl ? (
          <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-8 flex flex-col items-center gap-6">
            <div className="w-16 h-16 rounded-2xl bg-amber-500/10 flex items-center justify-center">
              <FileIcon item={item} className="w-9 h-9" />
            </div>
            <div className="text-center space-y-1">
              <p className="text-base font-medium text-white break-all">{item.name}</p>
              <p className="text-xs text-slate-400 tabular-nums">{formatBytes(item.sizeBytes)}</p>
            </div>
            <audio src={blobUrl} controls className="w-full" />
          </div>
        ) : isText ? (
          <div className="w-full max-w-4xl h-[80vh] bg-slate-900 border border-slate-800 rounded-xl overflow-hidden flex flex-col">
            {isEditing ? (
              <textarea
                dir="auto"
                value={textContent}
                onChange={(e) => setTextContent(e.target.value)}
                spellCheck={false}
                className="flex-1 w-full p-5 bg-slate-950 text-slate-100 font-mono-code text-sm leading-6 resize-none focus:outline-none"
              />
            ) : (
              <pre
                dir="auto"
                className="flex-1 overflow-auto p-5 text-slate-100 font-mono-code text-sm leading-6 whitespace-pre-wrap break-words"
              >
                {textContent || '(این فایل خالی است)'}
              </pre>
            )}
          </div>
        ) : (
          <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center space-y-5">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-slate-800 flex items-center justify-center">
              <FileIcon item={item} className="w-9 h-9" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-semibold text-white break-all">{item.name}</h3>
              <p className="text-xs text-slate-400">
                پیش‌نمایش مستقیم برای این نوع فایل پشتیبانی نمی‌شود.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onDownload(item)}
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>دانلود فایل ({formatBytes(item.sizeBytes)})</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

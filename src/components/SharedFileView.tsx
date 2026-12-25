import React, { useEffect, useState } from 'react';
import { Cloud, Download, Loader2 } from 'lucide-react';
import {
  formatBytes,
  formatPersianDate,
  isPreviewableImage,
} from '../utils/format.ts';
import { FileIcon } from './FileIcon.tsx';

interface SharedFileMeta {
  name: string;
  kind: 'file' | 'folder';
  mimeType: string | null;
  sizeBytes: number;
  updatedAt: string;
}

export function SharedFileView({ token }: { token: string }) {
  const [file, setFile] = useState<SharedFileMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/shared/${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || 'فایل اشتراکی یافت نشد.');
        }
        setFile(data.file);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'خطا در دریافت فایل.');
      })
      .finally(() => setLoading(false));
  }, [token]);

  const downloadUrl = `/api/shared/${encodeURIComponent(token)}/download`;
  const inlineUrl = `${downloadUrl}?inline=1`;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <header className="h-16 px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <a
          href="/"
          className="flex items-center gap-2.5 text-slate-900 dark:text-white font-bold"
        >
          <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center">
            <Cloud className="w-4.5 h-4.5" />
          </div>
          <span>ابردرایو</span>
        </a>
        <a
          href="/"
          className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
        >
          ورود به حساب کاربری
        </a>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        {loading ? (
          <div className="flex flex-col items-center gap-3 text-slate-500">
            <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
            <span className="text-sm">در حال دریافت اطلاعات فایل...</span>
          </div>
        ) : error || !file ? (
          <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center space-y-4">
            <p className="text-sm text-red-600 dark:text-red-400">
              {error || 'فایل مورد نظر در دسترس نیست.'}
            </p>
            <a
              href="/"
              className="inline-flex px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-medium hover:bg-blue-700"
            >
              بازگشت به ابردرایو
            </a>
          </div>
        ) : (
          <div className="max-w-xl w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            {file.kind !== 'folder' && isPreviewableImage({
              kind: 'file',
              mimeType: file.mimeType,
              name: file.name,
            }) && (
              <div className="bg-slate-100 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-center max-h-80 overflow-hidden">
                <img
                  src={inlineUrl}
                  alt={file.name}
                  referrerPolicy="no-referrer"
                  className="max-h-80 w-auto object-contain"
                />
              </div>
            )}

            <div className="p-8 text-center space-y-5">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                <FileIcon
                  item={{ kind: file.kind || 'file', mimeType: file.mimeType, name: file.name }}
                  className="w-8 h-8"
                />
              </div>

              <div className="space-y-1.5">
                <h1 className="text-lg font-bold text-slate-900 dark:text-white break-all">
                  {file.name}
                </h1>
                <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-center gap-2 tabular-nums">
                  {file.kind !== 'folder' && <><span>{formatBytes(file.sizeBytes)}</span><span aria-hidden="true">·</span></>}
                  <span>بروزرسانی: {formatPersianDate(file.updatedAt)}</span>
                </div>
              </div>

              <a
                href={downloadUrl}
                download={file.kind === 'folder' ? `${file.name}.zip` : file.name}
                className="inline-flex items-center justify-center gap-2 h-11 px-6 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>{file.kind === 'folder' ? 'دانلود پوشه' : 'دانلود فایل'}</span>
              </a>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

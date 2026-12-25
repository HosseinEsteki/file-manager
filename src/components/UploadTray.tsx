import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  X,
} from 'lucide-react';
import type { UploadTask } from '../types/drive.ts';
import { formatBytes } from '../utils/format.ts';

interface UploadTrayProps {
  tasks: UploadTask[];
  onDismiss: () => void;
  onRetry: (id: string) => void;
}

export function UploadTray({ tasks, onDismiss, onRetry }: UploadTrayProps) {
  const [collapsed, setCollapsed] = useState(false);

  if (tasks.length === 0) return null;

  const uploadingCount = tasks.filter((t) => t.status === 'uploading').length;
  const queuedCount = tasks.filter((task) => task.status === 'queued').length;
  const doneCount = tasks.filter((t) => t.status === 'done').length;

  return (
    <div className="fixed bottom-4 left-4 z-40 w-80 max-w-[calc(100vw-2rem)] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden">
      <div className="px-4 py-3 bg-slate-900 dark:bg-slate-800 text-white flex items-center justify-between gap-2">
        <div className="text-xs font-medium truncate">
          {uploadingCount > 0
            ? `در حال بارگذاری ${uploadingCount} فایل...`
            : `${doneCount} فایل بارگذاری شد`}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="p-1 rounded hover:bg-white/10 cursor-pointer"
            aria-label="جمع یا باز کردن"
          >
            {collapsed ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </button>
          {uploadingCount === 0 && queuedCount === 0 && (
            <button
              type="button"
              onClick={onDismiss}
              className="p-1 rounded hover:bg-white/10 cursor-pointer"
              aria-label="بستن"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {!collapsed && (
        <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {tasks.map((task) => (
            <div key={task.id} className="px-4 py-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                  {task.name}
                </span>
                {task.status === 'queued' ? (
                  <span className="text-[11px] text-slate-500 shrink-0">در صف</span>
                ) : task.status === 'uploading' ? (
                  <Loader2 className="w-3.5 h-3.5 text-blue-600 animate-spin shrink-0" />
                ) : task.status === 'done' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                )}
              </div>

              {task.status === 'uploading' && (
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-blue-600 rounded-full transition-all duration-150"
                      style={{ width: `${task.progress}%` }}
                    />
                  </div>
                  <span className="text-[11px] tabular-nums text-slate-500">
                    {task.progress}%
                  </span>
                </div>
              )}

              {task.status === 'error' && (
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <p className="text-red-600 dark:text-red-400">{task.error || 'بارگذاری ناموفق بود.'}</p>
                  <button type="button" onClick={() => onRetry(task.id)} className="shrink-0 text-blue-600 dark:text-blue-400 cursor-pointer">
                    تلاش دوباره
                  </button>
                </div>
              )}

              {task.status === 'done' && (
                <p className="text-[11px] text-slate-500 tabular-nums">
                  {formatBytes(task.size)}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

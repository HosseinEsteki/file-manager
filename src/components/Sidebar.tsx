import React, { useEffect, useRef, useState } from 'react';
import {
  Clock,
  Cloud,
  FilePlus2,
  FolderPlus,
  FolderUp,
  HardDrive,
  Plus,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { DriveView, StorageStats } from '../types/drive.ts';
import { formatBytes } from '../utils/format.ts';

interface SidebarProps {
  activeView: DriveView;
  onSelectView: (view: DriveView) => void;
  onCreateFolderClick: () => void;
  onCreateTextClick: () => void;
  onTriggerFileUpload: () => void;
  onTriggerFolderUpload: () => void;
  stats: StorageStats | null;
  quotaBytes: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  draggingItemIds: number[];
  onDropToRoot: (ids: number[]) => void;
  onDropToTrash: (ids: number[]) => void;
}

export function Sidebar({
  activeView,
  onSelectView,
  onCreateFolderClick,
  onCreateTextClick,
  onTriggerFileUpload,
  onTriggerFolderUpload,
  stats,
  quotaBytes,
  mobileOpen,
  onCloseMobile,
  draggingItemIds,
  onDropToRoot,
  onDropToTrash,
}: SidebarProps) {
  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const [dropTarget, setDropTarget] = useState<'drive' | 'trash' | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setNewMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const usedBytes = stats?.usedBytes ?? 0;
  const pct = quotaBytes > 0 ? Math.min(100, (usedBytes / quotaBytes) * 100) : 0;

  const navItems: {
    id: DriveView;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    droppable?: boolean;
  }[] = [
    { id: 'drive', label: 'درایو من', icon: HardDrive, droppable: true },
    { id: 'recent', label: 'اخیر', icon: Clock },
    { id: 'starred', label: 'ستاره‌دار', icon: Star },
    { id: 'trash', label: 'سطل زباله', icon: Trash2, droppable: true },
  ];

  const handleNavDragOver = (e: React.DragEvent, id: DriveView) => {
    if ((id === 'drive' || id === 'trash') && draggingItemIds.length > 0) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      setDropTarget(id);
    }
  };

  const handleNavDrop = (e: React.DragEvent, id: DriveView) => {
    e.preventDefault();
    setDropTarget(null);
    if (draggingItemIds.length === 0) return;
    if (id === 'drive') {
      onDropToRoot(draggingItemIds);
    } else if (id === 'trash') {
      onDropToTrash(draggingItemIds);
    }
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 select-none">
      {/* Brand */}
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800">
        <button
          type="button"
          onClick={() => {
            onSelectView('drive');
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-slate-900 dark:text-white cursor-pointer"
        >
          <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
            <Cloud className="w-4.5 h-4.5" />
          </div>
          <span className="text-lg font-bold tracking-tight whitespace-nowrap">
            ابردرایو
          </span>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          aria-label="بستن منو"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Primary New Button */}
      <div className="p-4" ref={menuRef}>
        <div className="relative">
          <button
            type="button"
            onClick={() => setNewMenuOpen((v) => !v)}
            className="w-full h-11 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Plus className="w-4.5 h-4.5 shrink-0" />
            <span className="whitespace-nowrap">جدید</span>
          </button>

          {newMenuOpen && (
            <div className="absolute right-0 left-0 top-12 z-40 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg py-1.5">
              <button
                type="button"
                onClick={() => {
                  setNewMenuOpen(false);
                  onCreateFolderClick();
                  onCloseMobile();
                }}
                className="w-full px-3.5 py-2.5 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
              >
                <FolderPlus className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <span>پوشه جدید</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setNewMenuOpen(false);
                  onCreateTextClick();
                  onCloseMobile();
                }}
                className="w-full px-3.5 py-2.5 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
              >
                <FilePlus2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                <span>سند متنی جدید</span>
              </button>

              <div className="my-1.5 border-t border-slate-100 dark:border-slate-800" />

              <button
                type="button"
                onClick={() => {
                  setNewMenuOpen(false);
                  onTriggerFileUpload();
                  onCloseMobile();
                }}
                className="w-full px-3.5 py-2.5 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
              >
                <Upload className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                <span>بارگذاری فایل</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setNewMenuOpen(false);
                  onTriggerFolderUpload();
                  onCloseMobile();
                }}
                className="w-full px-3.5 py-2.5 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
              >
                <FolderUp className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                <span>بارگذاری پوشه</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          const isDropHovered = dropTarget === item.id;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectView(item.id);
                onCloseMobile();
              }}
              onDragOver={(e) => handleNavDragOver(e, item.id)}
              onDragLeave={() => {
                if (dropTarget === item.id) setDropTarget(null);
              }}
              onDrop={(e) => handleNavDrop(e, item.id)}
              className={`w-full h-10 px-3 rounded-lg text-sm font-medium flex items-center gap-3 transition-colors cursor-pointer ${
                isDropHovered
                  ? item.id === 'trash'
                    ? 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 ring-2 ring-red-500/60'
                    : 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 ring-2 ring-blue-500/60'
                  : active
                    ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
              }`}
            >
              <Icon
                className={`w-4.5 h-4.5 shrink-0 ${
                  active
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Storage Quota Footer */}
      <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-slate-700 dark:text-slate-300">
            فضای ذخیره‌سازی
          </span>
          <span className="tabular-nums text-slate-500 dark:text-slate-400">
            {pct.toFixed(1)}%
          </span>
        </div>

        <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              pct > 90
                ? 'bg-red-600'
                : pct > 75
                  ? 'bg-amber-500'
                  : 'bg-blue-600 dark:bg-blue-500'
            }`}
            style={{ width: `${Math.max(pct, usedBytes > 0 ? 2 : 0)}%` }}
          />
        </div>

        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          <span>{formatBytes(usedBytes)}</span>
          <span>از {formatBytes(quotaBytes)}</span>
        </div>

        {stats && (
          <div className="pt-1 text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2 tabular-nums">
            <span>{stats.totalFiles} فایل</span>
            <span aria-hidden="true">·</span>
            <span>{stats.totalFolders} پوشه</span>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 w-72 max-w-[82vw] h-full">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}

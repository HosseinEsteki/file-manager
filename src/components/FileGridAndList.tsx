import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Check,
  Download,
  Eye,
  FolderInput,
  FolderPlus,
  Info,
  Link2,
  MoreVertical,
  Pencil,
  RotateCcw,
  Share2,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import type { DriveItem, DriveView } from '../types/drive.ts';
import {
  formatBytes,
  formatShortDate,
  getFileTypeLabel,
  isPreviewableImage,
} from '../utils/format.ts';
import { FileIcon, ImageThumbnail } from './FileIcon.tsx';

export interface ContextMenuState {
  x: number;
  y: number;
  item: DriveItem | null;
  trigger?: HTMLElement;
}

interface FileGridAndListProps {
  items: DriveItem[];
  viewMode: 'grid' | 'list';
  activeView: DriveView;
  selectedIds: Set<number>;
  draggingIds: number[];
  onToggleSelect: (id: number, multi: boolean) => void;
  onSelectAll: () => void;
  onOpenItem: (item: DriveItem) => void;
  onContextMenu: (e: React.MouseEvent, item: DriveItem) => void;
  onToggleStar: (item: DriveItem) => void;
  onDownload: (item: DriveItem) => void;
  onInspect: (item: DriveItem) => void;
  onDragStartItem: (e: React.DragEvent, item: DriveItem) => void;
  onDragEndItem: () => void;
  onDropOnFolder: (targetFolderId: number, e: React.DragEvent) => void;
}

export function FileGridAndList({
  items,
  viewMode,
  activeView,
  selectedIds,
  draggingIds,
  onToggleSelect,
  onSelectAll,
  onOpenItem,
  onContextMenu,
  onToggleStar,
  onDownload,
  onInspect,
  onDragStartItem,
  onDragEndItem,
  onDropOnFolder,
}: FileGridAndListProps) {
  const [hoveredFolderId, setHoveredFolderId] = useState<number | null>(null);

  const folders = items.filter((i) => i.kind === 'folder');
  const files = items.filter((i) => i.kind === 'file');

  const isTrash = activeView === 'trash';
  const allSelected = items.length > 0 && selectedIds.size === items.length;

  const canDropIntoFolder = (folderId: number) =>
    !isTrash && !draggingIds.includes(folderId);

  const handleFolderDragOver = (e: React.DragEvent, folderId: number) => {
    if (!canDropIntoFolder(folderId)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = draggingIds.length > 0 ? 'move' : 'copy';
    setHoveredFolderId(folderId);
  };

  const handleFolderDrop = (e: React.DragEvent, folderId: number) => {
    e.preventDefault();
    e.stopPropagation();
    setHoveredFolderId(null);
    if (!canDropIntoFolder(folderId)) return;
    onDropOnFolder(folderId, e);
  };

  if (viewMode === 'list') {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900/70">
                <th className="w-10 py-3 pr-4 pl-2">
                  <button
                    type="button"
                    onClick={onSelectAll}
                    aria-label="انتخاب همه"
                    className={`w-4.5 h-4.5 rounded border flex items-center justify-center transition-colors cursor-pointer ${
                      allSelected
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'border-slate-300 dark:border-slate-600 hover:border-blue-500'
                    }`}
                  >
                    {allSelected && <Check className="w-3 h-3" />}
                  </button>
                </th>
                <th className="py-3 px-3">نام</th>
                <th className="py-3 px-3 hidden md:table-cell w-36">نوع</th>
                <th className="py-3 px-3 hidden sm:table-cell w-28">حجم</th>
                <th className="py-3 px-3 hidden lg:table-cell w-36">آخرین تغییر</th>
                <th className="py-3 pl-4 pr-2 w-24 text-left">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
              {[...folders, ...files].map((item) => {
                const selected = selectedIds.has(item.id);
                const isFolder = item.kind === 'folder';
                const isDropTarget = isFolder && hoveredFolderId === item.id;

                return (
                  <tr
                    key={item.id}
                    draggable={!isTrash}
                    onDragStart={(e) => onDragStartItem(e, item)}
                    onDragEnd={onDragEndItem}
                    onDragOver={(e) => isFolder && handleFolderDragOver(e, item.id)}
                    onDragLeave={() => {
                      if (hoveredFolderId === item.id) setHoveredFolderId(null);
                    }}
                    onDrop={(e) => isFolder && handleFolderDrop(e, item.id)}
                    onClick={(e) => onToggleSelect(item.id, e.ctrlKey || e.metaKey)}
                    onDoubleClick={() => onOpenItem(item)}
                    onContextMenu={(e) => onContextMenu(e, item)}
                    className={`group h-12 transition-colors select-none cursor-pointer ${
                      isDropTarget
                        ? 'bg-blue-50 dark:bg-blue-950/50 ring-2 ring-inset ring-blue-500'
                        : selected
                          ? 'bg-blue-50/70 dark:bg-blue-950/30'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <td
                      className="py-2 pr-4 pl-2"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleSelect(item.id, true);
                      }}
                    >
                      <button
                        type="button"
                        aria-label={`انتخاب ${item.name}`}
                        className={`w-4.5 h-4.5 rounded border flex items-center justify-center transition-colors cursor-pointer ${
                          selected
                            ? 'bg-blue-600 border-blue-600 text-white'
                            : 'border-slate-300 dark:border-slate-600 group-hover:border-slate-400'
                        }`}
                      >
                        {selected && <Check className="w-3 h-3" />}
                      </button>
                    </td>

                    <td className="py-2 px-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <FileIcon item={item} className="w-5 h-5 shrink-0" />
                        <span className="font-medium text-slate-900 dark:text-slate-100 truncate max-w-xs sm:max-w-md">
                          {item.name}
                        </span>
                        {item.isShared && !isTrash && (
                          <span
                            title="اشتراک‌گذاری فعال"
                            className="text-blue-600 dark:text-blue-400 shrink-0"
                          >
                            <Link2 className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-2 px-3 hidden md:table-cell text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {getFileTypeLabel(item)}
                    </td>

                    <td className="py-2 px-3 hidden sm:table-cell text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                      {isFolder ? '—' : formatBytes(item.sizeBytes)}
                    </td>

                    <td className="py-2 px-3 hidden lg:table-cell text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                      {formatShortDate(item.updatedAt)}
                    </td>

                    <td
                      className="py-2 pl-4 pr-2 text-left"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center justify-end gap-1">
                        {!isTrash && (
                          <button
                            type="button"
                            onClick={() => onToggleStar(item)}
                            title={item.isStarred ? 'حذف ستاره' : 'ستاره‌دار'}
                            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                              item.isStarred
                                ? 'text-amber-500'
                                : 'text-slate-400 opacity-0 group-hover:opacity-100 hover:text-amber-500'
                            }`}
                          >
                            <Star
                              className={`w-4 h-4 ${item.isStarred ? 'fill-amber-400' : ''}`}
                            />
                          </button>
                        )}

                        {!isFolder && !isTrash && (
                          <button
                            type="button"
                            onClick={() => onDownload(item)}
                            title="دانلود"
                            className="p-1.5 rounded-lg text-slate-400 opacity-0 group-hover:opacity-100 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-700/70 transition-colors cursor-pointer"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={(e) => onContextMenu(e, item)}
                          title="گزینه‌های بیشتر"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-700/70 transition-colors cursor-pointer"
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // Grid View
  return (
    <div className="space-y-8">
      {folders.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            پوشه‌ها ({folders.length})
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3.5">
            {folders.map((folder) => {
              const selected = selectedIds.has(folder.id);
              const isDropTarget = hoveredFolderId === folder.id;

              return (
                <div
                  key={folder.id}
                  draggable={!isTrash}
                  onDragStart={(e) => onDragStartItem(e, folder)}
                  onDragEnd={onDragEndItem}
                  onDragOver={(e) => handleFolderDragOver(e, folder.id)}
                  onDragLeave={() => {
                    if (hoveredFolderId === folder.id) setHoveredFolderId(null);
                  }}
                  onDrop={(e) => handleFolderDrop(e, folder.id)}
                  onClick={(e) => onToggleSelect(folder.id, e.ctrlKey || e.metaKey)}
                  onDoubleClick={() => onOpenItem(folder)}
                  onContextMenu={(e) => onContextMenu(e, folder)}
                  className={`group relative h-14 px-3.5 rounded-xl border flex items-center gap-3 select-none cursor-pointer transition-colors ${
                    isDropTarget
                      ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-500 ring-2 ring-blue-500/40'
                      : selected
                        ? 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-500/70'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleSelect(folder.id, true);
                    }}
                    aria-label={`انتخاب پوشه ${folder.name}`}
                    className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-opacity cursor-pointer ${
                      selected
                        ? 'bg-blue-600 border-blue-600 text-white opacity-100'
                        : 'border-slate-300 dark:border-slate-600 opacity-0 group-hover:opacity-100'
                    }`}
                  >
                    {selected && <Check className="w-2.5 h-2.5" />}
                  </button>

                  <FileIcon item={folder} className="w-5 h-5 shrink-0" />

                  <span className="flex-1 text-sm font-medium text-slate-800 dark:text-slate-100 truncate">
                    {folder.name}
                  </span>

                  <div
                    className="flex items-center gap-0.5 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {!isTrash && folder.isStarred && (
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                    )}
                    <button
                      type="button"
                      onClick={(e) => onContextMenu(e, folder)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-700 cursor-pointer"
                      aria-label="منوی پوشه"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {files.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            فایل‌ها ({files.length})
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4">
            {files.map((file) => {
              const selected = selectedIds.has(file.id);
              const isImg = isPreviewableImage(file);

              return (
                <div
                  key={file.id}
                  draggable={!isTrash}
                  onDragStart={(e) => onDragStartItem(e, file)}
                  onDragEnd={onDragEndItem}
                  onClick={(e) => onToggleSelect(file.id, e.ctrlKey || e.metaKey)}
                  onDoubleClick={() => onOpenItem(file)}
                  onContextMenu={(e) => onContextMenu(e, file)}
                  className={`group rounded-xl border overflow-hidden select-none cursor-pointer transition-colors flex flex-col ${
                    selected
                      ? 'bg-blue-50/60 dark:bg-blue-950/30 border-blue-500/80'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  {/* Preview Thumb */}
                  <div className="relative aspect-16/10 bg-slate-100/80 dark:bg-slate-950/70 border-b border-slate-100 dark:border-slate-800/80 overflow-hidden flex items-center justify-center">
                    {isImg ? (
                      <ImageThumbnail item={file} />
                    ) : (
                      <FileIcon item={file} className="w-10 h-10" />
                    )}

                    {/* Top Selection Checkbox */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleSelect(file.id, true);
                      }}
                      aria-label={`انتخاب ${file.name}`}
                      className={`absolute top-2.5 right-2.5 w-5 h-5 rounded-md border flex items-center justify-center transition-opacity cursor-pointer ${
                        selected
                          ? 'bg-blue-600 border-blue-600 text-white opacity-100'
                          : 'bg-white/90 dark:bg-slate-900/90 border-slate-300 dark:border-slate-600 opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      {selected && <Check className="w-3 h-3" />}
                    </button>

                    {/* Top Left Star & Menu */}
                    <div
                      className="absolute top-2 left-2 flex items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {!isTrash && (
                        <button
                          type="button"
                          onClick={() => onToggleStar(file)}
                          className={`p-1.5 rounded-lg bg-white/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-700/80 transition-opacity cursor-pointer ${
                            file.isStarred
                              ? 'opacity-100 text-amber-500'
                              : 'opacity-0 group-hover:opacity-100 text-slate-500 hover:text-amber-500'
                          }`}
                          title={file.isStarred ? 'حذف ستاره' : 'ستاره‌دار'}
                        >
                          <Star
                            className={`w-3.5 h-3.5 ${file.isStarred ? 'fill-amber-400' : ''}`}
                          />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => onContextMenu(e, file)}
                        className="p-1.5 rounded-lg bg-white/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-700/80 text-slate-600 dark:text-slate-300 opacity-0 group-hover:opacity-100 hover:text-slate-900 dark:hover:text-white transition-opacity cursor-pointer"
                        title="گزینه‌های بیشتر"
                      >
                        <MoreVertical className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Card Footer */}
                  <div className="p-3 space-y-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileIcon item={file} className="w-4 h-4 shrink-0" />
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {file.name}
                      </p>
                      {file.isShared && !isTrash && (
                        <Link2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      <span>{formatBytes(file.sizeBytes)}</span>
                      <span>{formatShortDate(file.updatedAt)}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

interface ItemContextMenuProps {
  menu: ContextMenuState | null;
  onClose: () => void;
  onCreateFolder: () => void;
  onUpload: () => void;
  onOpen: (item: DriveItem) => void;
  onDownload: (item: DriveItem) => void;
  onRename: (item: DriveItem) => void;
  onMove: (ids: number[]) => void;
  onToggleStar: (item: DriveItem) => void;
  onShare: (item: DriveItem) => void;
  onInspect: (item: DriveItem) => void;
  onTrash: (ids: number[]) => void;
  onRestore: (ids: number[]) => void;
  onDeletePermanent: (ids: number[]) => void;
}

export function ItemContextMenu({
  menu,
  onClose,
  onCreateFolder,
  onUpload,
  onOpen,
  onDownload,
  onRename,
  onMove,
  onToggleStar,
  onShare,
  onInspect,
  onTrash,
  onRestore,
  onDeletePermanent,
}: ItemContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const panel = menuRef.current;
    if (!menu || !panel) return;

    const position = () => {
      panel.style.left = `${Math.max(8, Math.min(menu.x, window.innerWidth - panel.offsetWidth - 8))}px`;
      panel.style.top = `${Math.max(8, Math.min(menu.y, window.innerHeight - panel.offsetHeight - 8))}px`;
    };
    position();
    panel.querySelector('button')?.focus({ preventScroll: true });
    window.addEventListener('resize', position);
    return () => window.removeEventListener('resize', position);
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    const dismissOutside = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) onClose();
    };
    document.addEventListener('pointerdown', dismissOutside);
    return () => document.removeEventListener('pointerdown', dismissOutside);
  }, [menu, onClose]);

  if (!menu) return null;
  const { item } = menu;

  return (
      <div
        ref={menuRef}
        role="group"
        aria-label="عملیات"
        onContextMenu={(event) => event.preventDefault()}
        onBlur={(event) => {
          if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) onClose();
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          event.stopPropagation();
          menu.trigger?.focus();
          onClose();
        }}
        className="fixed z-50 w-52 max-w-[calc(100vw-1rem)] max-h-[calc(100dvh-1rem)] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl py-1.5 text-sm"
      >
        {!item ? (
          <>
            <button
              type="button"
              onClick={() => { onClose(); onCreateFolder(); }}
              className="w-full px-3.5 py-2 text-right text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
            >
              <FolderPlus className="w-4 h-4 text-slate-500" />
              <span>پوشه جدید</span>
            </button>
            <button
              type="button"
              onClick={() => { onClose(); onUpload(); }}
              className="w-full px-3.5 py-2 text-right text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
            >
              <Upload className="w-4 h-4 text-slate-500" />
              <span>بارگذاری فایل</span>
            </button>
          </>
        ) : !item.isTrashed ? (
          <>
            <button
              type="button"
              onClick={() => {
                onOpen(item);
                onClose();
              }}
              className="w-full px-3.5 py-2 text-right text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
            >
              <Eye className="w-4 h-4 text-slate-500" />
              <span>{item.kind === 'folder' ? 'باز کردن پوشه' : 'پیش‌نمایش'}</span>
            </button>

            {item.kind === 'file' && (
              <button
                type="button"
                onClick={() => {
                  onDownload(item);
                  onClose();
                }}
                className="w-full px-3.5 py-2 text-right text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
              >
                <Download className="w-4 h-4 text-slate-500" />
                <span>دانلود</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                onRename(item);
                onClose();
              }}
              className="w-full px-3.5 py-2 text-right text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
            >
              <Pencil className="w-4 h-4 text-slate-500" />
              <span>تغییر نام</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onMove([item.id]);
                onClose();
              }}
              className="w-full px-3.5 py-2 text-right text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
            >
              <FolderInput className="w-4 h-4 text-slate-500" />
              <span>انتقال به پوشه...</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onToggleStar(item);
                onClose();
              }}
              className="w-full px-3.5 py-2 text-right text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
            >
              <Star
                className={`w-4 h-4 ${
                  item.isStarred ? 'fill-amber-400 text-amber-500' : 'text-slate-500'
                }`}
              />
              <span>{item.isStarred ? 'حذف از ستاره‌دار' : 'افزودن به ستاره‌دار'}</span>
            </button>

              <button
                type="button"
                onClick={() => {
                  onShare(item);
                  onClose();
                }}
                className="w-full px-3.5 py-2 text-right text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
              >
                <Share2 className="w-4 h-4 text-slate-500" />
                <span>اشتراک‌گذاری</span>
              </button>

            <button
              type="button"
              onClick={() => {
                onInspect(item);
                onClose();
              }}
              className="w-full px-3.5 py-2 text-right text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
            >
              <Info className="w-4 h-4 text-slate-500" />
              <span>مشاهده جزئیات</span>
            </button>

            <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

            <button
              type="button"
              onClick={() => {
                onTrash([item.id]);
                onClose();
              }}
              className="w-full px-3.5 py-2 text-right text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-2.5 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>انتقال به سطل زباله</span>
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => {
                onRestore([item.id]);
                onClose();
              }}
              className="w-full px-3.5 py-2 text-right text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 text-emerald-600" />
              <span>بازیابی</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onDeletePermanent([item.id]);
                onClose();
              }}
              className="w-full px-3.5 py-2 text-right text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-2.5 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>حذف دائمی</span>
            </button>
          </>
        )}
      </div>
  );
}

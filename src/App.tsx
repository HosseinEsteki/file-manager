import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownAZ,
  ArrowUpAZ,
  ChevronLeft,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Info,
  KeyRound,
  LayoutGrid,
  List,
  Loader2,
  LogOut,
  Menu,
  Moon,
  RotateCcw,
  Search,
  Sun,
  Trash2,
  Upload,
  UploadCloud,
  X,
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { LoginScreen } from './components/LoginScreen.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import {
  FileGridAndList,
  ItemContextMenu,
  type ContextMenuState,
} from './components/FileGridAndList.tsx';
import { FilePreviewModal } from './components/FilePreviewModal.tsx';
import { DetailsDrawer } from './components/DetailsDrawer.tsx';
import {
  ChangePasswordModal,
  ConfirmDeleteModal,
  CreateFolderModal,
  CreateTextFileModal,
  MoveModal,
  RenameModal,
  ShareModal,
} from './components/Modals.tsx';
import { UploadTray } from './components/UploadTray.tsx';
import { SharedFileView } from './components/SharedFileView.tsx';
import type {
  BreadcrumbItem,
  DriveItem,
  DriveView,
  FileCategory,
  SortDirection,
  SortField,
  ToastMessage,
  UploadTask,
} from './types/drive.ts';
import {
  createFolderApi,
  createTextFileApi,
  deleteItemsPermanentlyApi,
  downloadFileToDevice,
  emptyTrashApi,
  fetchFolderTree,
  fetchItems,
  moveItemsApi,
  restoreItemsApi,
  trashItemsApi,
  updateItemApi,
  uploadResumable,
} from './lib/api.ts';
import { getItemCategory } from './utils/format.ts';
import {
  extractFilesFromDataTransfer,
  type ExtractedUploadFile,
} from './utils/dropUpload.ts';

function WorkspaceApp() {
  const {
    isAuthenticated,
    profile,
    stats,
    setStats,
    loading: authLoading,
    signOut,
    updateCredentials,
  } = useAuth();

  // Theme state
  const [darkMode, setDarkMode] = useState(() => {
    try {
      return localStorage.getItem('abrdrive_theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('abrdrive_theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkMode]);

  // Navigation & View state
  const [activeView, setActiveView] = useState<DriveView>('drive');
  const [currentFolderId, setCurrentFolderId] = useState<number | null>(null);
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbItem[]>([]);
  const [items, setItems] = useState<DriveItem[]>([]);
  const [loadingItems, setLoadingItems] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filters & Layout
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<FileCategory>('all');
  const [sortField, setSortField] = useState<SortField>('updatedAt');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');

  // Selection & Panels
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [inspectedItem, setInspectedItem] = useState<DriveItem | null>(null);
  const [previewItem, setPreviewItem] = useState<DriveItem | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);

  // Modals
  const [createFolderOpen, setCreateFolderOpen] = useState(false);
  const [createTextOpen, setCreateTextOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<DriveItem | null>(null);
  const [shareTarget, setShareTarget] = useState<DriveItem | null>(null);
  const [moveModalIds, setMoveModalIds] = useState<number[] | null>(null);
  const [allFolders, setAllFolders] = useState<DriveItem[]>([]);
  const [confirmDeleteState, setConfirmDeleteState] = useState<{
    mode: 'items' | 'empty_trash';
    ids?: number[];
  } | null>(null);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);

  // Drag & Drop & Uploads
  const [isExternalDragging, setIsExternalDragging] = useState(false);
  const dragDepthRef = useRef(0);
  const [draggingItemIds, setDraggingItemIds] = useState<number[]>([]);
  const [hoveredBreadcrumbId, setHoveredBreadcrumbId] = useState<number | 'root' | null>(null);
  const [uploadTasks, setUploadTasks] = useState<UploadTask[]>([]);
  const uploads = useRef({
    active: 0,
    waiting: [] as (() => Promise<void>)[],
    retries: new Map<string, () => void>(),
  });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  const pushToast = useCallback(
    (text: string, tone: ToastMessage['tone'] = 'info') => {
      const id = `${Date.now()}-${Math.random()}`;
      setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    []
  );

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery), 220);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Close account dropdown on outside click
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  // Load items from Cloud SQL via API
  const loadItems = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoadingItems(true);
    setLoadError(null);
    try {
      const data = await fetchItems({
        view: activeView,
        parentId: activeView === 'drive' ? currentFolderId : null,
        search: debouncedSearch,
      });
      setItems(data.items);
      setBreadcrumbs(data.breadcrumbs);
      setStats(data.stats);
      setSelectedIds(new Set());
      // Keep inspectedItem synced
      setInspectedItem((prev) =>
        prev ? data.items.find((i) => i.id === prev.id) ?? null : null
      );
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'خطا در دریافت فهرست فایل‌ها.'
      );
    } finally {
      setLoadingItems(false);
    }
  }, [isAuthenticated, activeView, currentFolderId, debouncedSearch, setStats]);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  // Filtered and sorted items
  const displayedItems = useMemo(() => {
    let list = items;
    if (categoryFilter !== 'all') {
      list = list.filter((item) => getItemCategory(item) === categoryFilter);
    }

    const sorted = [...list].sort((a, b) => {
      // Keep folders before files when sorting by name or date
      if (a.kind !== b.kind) {
        return a.kind === 'folder' ? -1 : 1;
      }

      let cmp = 0;
      if (sortField === 'name') {
        cmp = a.name.localeCompare(b.name, 'fa');
      } else if (sortField === 'sizeBytes') {
        cmp = Number(a.sizeBytes) - Number(b.sizeBytes);
      } else {
        cmp = new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime();
      }
      return sortDirection === 'asc' ? cmp : -cmp;
    });

    return sorted;
  }, [items, categoryFilter, sortField, sortDirection]);

  // Upload batch handler (used by drag-and-drop, file picker, and folder picker)
  const uploadExtractedFiles = useCallback(
    async (filesToUpload: ExtractedUploadFile[], targetFolderId: number | null) => {
      if (filesToUpload.length === 0 || !profile) return;
      const ownerId = profile.id;

      const batchTasks: UploadTask[] = filesToUpload.map((entry) => ({
        id: crypto.randomUUID(),
        name: entry.file.name,
        size: entry.file.size,
        progress: 0,
        status: 'queued',
      }));

      setUploadTasks((prev) => [...batchTasks, ...prev]);

      const queue = uploads.current;
      const drain = () => {
        while (queue.active < 3 && queue.waiting.length > 0) {
          const next = queue.waiting.shift()!;
          queue.active++;
          void next().finally(() => {
            queue.active--;
            drain();
          });
        }
      };
      const run = (entry: ExtractedUploadFile, task: UploadTask) => new Promise<boolean>((resolve) => {
        const update = (patch: Partial<UploadTask>) =>
          setUploadTasks((prev) => prev.map((item) => item.id === task.id ? { ...item, ...patch } : item));
        update({ status: 'queued', error: undefined });
        queue.retries.delete(task.id);
        queue.waiting.push(async () => {
          update({ status: 'uploading' });
          try {
            await uploadResumable(
              task.id,
              ownerId,
              entry.file,
              targetFolderId,
              entry.relativePath,
              (progress) => update({ progress })
            );
            update({ progress: 100, status: 'done' });
            resolve(true);
          } catch (error) {
            queue.retries.set(task.id, () => {
              void run(entry, task).then((success) => {
                if (success) void loadItems();
              });
            });
            update({ status: 'error', error: error instanceof Error ? error.message : 'خطا در بارگذاری' });
            resolve(false);
          }
        });
        drain();
      });

      const results = await Promise.all(filesToUpload.map((entry, index) => run(entry, batchTasks[index])));
      const successCount = results.filter(Boolean).length;
      if (successCount > 0) {
        pushToast(`${successCount} فایل با موفقیت بارگذاری شد.`, 'success');
        await loadItems();
      }
    },
    [loadItems, profile, pushToast]
  );

  // Actions
  const handleSelectView = (view: DriveView) => {
    setActiveView(view);
    if (view === 'drive') {
      setCurrentFolderId(null);
    }
    setSearchQuery('');
    setCategoryFilter('all');
    setSelectedIds(new Set());
  };

  const handleOpenItem = (item: DriveItem) => {
    if (item.isTrashed) return;
    if (item.kind === 'folder') {
      setActiveView('drive');
      setCurrentFolderId(item.id);
      setSearchQuery('');
      setCategoryFilter('all');
    } else {
      setPreviewItem(item);
    }
  };

  const handleCreateFolder = async (name: string) => {
    try {
      const parentId = activeView === 'drive' ? currentFolderId : null;
      await createFolderApi(name, parentId);
      pushToast(`پوشه «${name}» ایجاد شد.`, 'success');
      if (activeView !== 'drive') {
        setActiveView('drive');
        setCurrentFolderId(null);
      } else {
        await loadItems();
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'خطا در ایجاد پوشه.', 'error');
    }
  };

  const handleCreateTextFile = async (name: string, content: string) => {
    try {
      const parentId = activeView === 'drive' ? currentFolderId : null;
      const { item } = await createTextFileApi(name, content, parentId);
      pushToast(`فایل «${item.name}» ایجاد شد.`, 'success');
      if (activeView !== 'drive') {
        setActiveView('drive');
        setCurrentFolderId(null);
      } else {
        await loadItems();
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'خطا در ایجاد فایل.', 'error');
    }
  };

  const handleRename = async (id: number, newName: string) => {
    try {
      await updateItemApi(id, { name: newName });
      pushToast('نام با موفقیت تغییر یافت.', 'success');
      await loadItems();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'خطا در تغییر نام.', 'error');
    }
  };

  const handleToggleStar = async (item: DriveItem) => {
    try {
      const { item: updated } = await updateItemApi(item.id, {
        isStarred: !item.isStarred,
      });
      setItems((prev) =>
        activeView === 'starred' && !updated.isStarred
          ? prev.filter((i) => i.id !== updated.id)
          : prev.map((i) => (i.id === updated.id ? updated : i))
      );
      if (previewItem?.id === updated.id) setPreviewItem(updated);
      if (inspectedItem?.id === updated.id) setInspectedItem(updated);
      pushToast(
        updated.isStarred ? 'به ستاره‌دارها اضافه شد.' : 'از ستاره‌دارها حذف شد.',
        'info'
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'خطا در تغییر وضعیت.', 'error');
    }
  };

  const handleToggleShare = async (
    item: DriveItem,
    isShared: boolean
  ): Promise<DriveItem> => {
    const { item: updated } = await updateItemApi(item.id, { isShared });
    setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
    setShareTarget(updated);
    if (previewItem?.id === updated.id) setPreviewItem(updated);
    if (inspectedItem?.id === updated.id) setInspectedItem(updated);
    pushToast(
      updated.isShared ? 'لینک اشتراک‌گذاری فعال شد.' : 'اشتراک‌گذاری غیرفعال شد.',
      'success'
    );
    return updated;
  };

  const handleOpenMoveModal = async (ids: number[]) => {
    try {
      const { folders } = await fetchFolderTree();
      setAllFolders(folders);
      setMoveModalIds(ids);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'خطا در دریافت پوشه‌ها.', 'error');
    }
  };

  const handleMoveItems = async (ids: number[], targetParentId: number | null) => {
    try {
      await moveItemsApi(ids, targetParentId);
      pushToast(`${ids.length} مورد با موفقیت جابه‌جا شد.`, 'success');
      await loadItems();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'خطا در جابه‌جایی.', 'error');
    }
  };

  const handleTrashItems = async (ids: number[]) => {
    try {
      await trashItemsApi(ids);
      pushToast(`${ids.length} مورد به سطل زباله منتقل شد.`, 'info');
      await loadItems();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'خطا در حذف موقت.', 'error');
    }
  };

  const handleRestoreItems = async (ids: number[]) => {
    try {
      await restoreItemsApi(ids);
      pushToast(`${ids.length} مورد بازیابی شد.`, 'success');
      await loadItems();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'خطا در بازیابی.', 'error');
    }
  };

  const handleDeletePermanent = async (ids: number[]) => {
    try {
      await deleteItemsPermanentlyApi(ids);
      pushToast(`${ids.length} مورد برای همیشه حذف شد.`, 'info');
      await loadItems();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'خطا در حذف دائمی.', 'error');
    }
  };

  const handleEmptyTrash = async () => {
    try {
      await emptyTrashApi();
      pushToast('سطل زباله کاملاً خالی شد.', 'success');
      await loadItems();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'خطا در خالی کردن سطل زباله.', 'error');
    }
  };

  const handleDownload = async (item: DriveItem) => {
    try {
      await downloadFileToDevice(item);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'خطا در دانلود فایل.', 'error');
    }
  };

  // Selection helpers
  const handleToggleSelect = (id: number, multi: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(multi ? prev : []);
      if (multi && prev.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleSelectAll = () => {
    if (selectedIds.size === displayedItems.length && displayedItems.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(displayedItems.map((i) => i.id)));
    }
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if (e.key === '/' && !isTyping) {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'Escape') {
        setContextMenu(null);
        setSelectedIds(new Set());
      } else if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        !isTyping &&
        selectedIds.size > 0 &&
        !previewItem
      ) {
        e.preventDefault();
        const ids = Array.from(selectedIds);
        if (activeView === 'trash') {
          setConfirmDeleteState({ mode: 'items', ids });
        } else {
          handleTrashItems(ids);
        }
      } else if (e.key === 'F2' && !isTyping && selectedIds.size === 1) {
        e.preventDefault();
        const [onlyId] = Array.from(selectedIds);
        const found = items.find((i) => i.id === onlyId);
        if (found && !found.isTrashed) setRenameTarget(found);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedIds, activeView, items, previewItem]);

  // Internal Drag & Drop handlers
  const handleDragStartItem = (e: React.DragEvent, item: DriveItem) => {
    const ids = selectedIds.has(item.id) ? Array.from(selectedIds) : [item.id];
    setDraggingItemIds(ids);
    e.dataTransfer.setData('application/x-abrdrive-ids', JSON.stringify(ids));
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragEndItem = () => {
    setDraggingItemIds([]);
    setHoveredBreadcrumbId(null);
  };

  const handleDropOnFolder = async (targetFolderId: number, e: React.DragEvent) => {
    dragDepthRef.current = 0;
    setIsExternalDragging(false);

    const internalRaw = e.dataTransfer.getData('application/x-abrdrive-ids');
    if (internalRaw) {
      try {
        const ids: number[] = JSON.parse(internalRaw);
        if (ids.length > 0 && !ids.includes(targetFolderId)) {
          await handleMoveItems(ids, targetFolderId);
        }
      } catch {
        // ignore
      }
      setDraggingItemIds([]);
      return;
    }

    // External OS files dropped directly onto a folder card/row!
    const extracted = await extractFilesFromDataTransfer(e.dataTransfer);
    if (extracted.length > 0) {
      await uploadExtractedFiles(extracted, targetFolderId);
    }
  };

  // External OS Drag & Drop overlay handlers
  const isExternalFileDrag = (e: React.DragEvent) => {
    if (draggingItemIds.length > 0) return false;
    return Array.from(e.dataTransfer.types || []).includes('Files');
  };

  const handleViewportDragEnter = (e: React.DragEvent) => {
    if (!isExternalFileDrag(e)) return;
    e.preventDefault();
    dragDepthRef.current++;
    setIsExternalDragging(true);
  };

  const handleViewportDragOver = (e: React.DragEvent) => {
    if (!isExternalFileDrag(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleViewportDragLeave = (e: React.DragEvent) => {
    if (!isExternalFileDrag(e)) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsExternalDragging(false);
    }
  };

  const handleViewportDrop = async (e: React.DragEvent) => {
    if (!isExternalFileDrag(e)) return;
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsExternalDragging(false);

    if (activeView === 'trash') {
      pushToast('امکان بارگذاری فایل مستقیم داخل سطل زباله وجود ندارد.', 'error');
      return;
    }

    const extracted = await extractFilesFromDataTransfer(e.dataTransfer);
    if (extracted.length > 0) {
      const targetParent = activeView === 'drive' ? currentFolderId : null;
      await uploadExtractedFiles(extracted, targetParent);
    }
  };

  // File / Folder Input handlers
  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const extracted: ExtractedUploadFile[] = Array.from(fileList).map((file) => ({
      file,
      relativePath:
        (file as File & { webkitRelativePath?: string }).webkitRelativePath || undefined,
    }));
    e.target.value = '';
    const targetParent = activeView === 'drive' ? currentFolderId : null;
    await uploadExtractedFiles(extracted, targetParent);
  };

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="flex flex-col items-center gap-3 text-slate-500">
          <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
          <span className="text-sm">در حال بارگذاری ابردرایو...</span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated || !profile) {
    return (
      <LoginScreen
        darkMode={darkMode}
        onToggleDark={() => setDarkMode((d) => !d)}
      />
    );
  }

  const viewTitles: Record<DriveView, string> = {
    drive: 'درایو من',
    recent: 'فایل‌های اخیر',
    starred: 'ستاره‌دارها',
    trash: 'سطل زباله',
  };

  const categories: { id: FileCategory; label: string }[] = [
    { id: 'all', label: 'همه' },
    { id: 'folder', label: 'پوشه‌ها' },
    { id: 'image', label: 'تصاویر' },
    { id: 'document', label: 'اسناد' },
    { id: 'media', label: 'رسانه' },
    { id: 'code', label: 'کد و متن' },
  ];

  const selectedArray = Array.from(selectedIds);
  const singleSelectedItem =
    selectedArray.length === 1
      ? items.find((i) => i.id === selectedArray[0]) ?? null
      : null;

  return (
    <div
      className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
      onDragEnter={handleViewportDragEnter}
      onDragOver={handleViewportDragOver}
      onDragLeave={handleViewportDragLeave}
      onDrop={handleViewportDrop}
    >
      {/* Hidden File & Folder Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        onChange={handleFileInputChange}
        className="hidden"
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        webkitdirectory=""
        onChange={handleFileInputChange}
        className="hidden"
      />

      {/* Right Navigation Sidebar */}
      <Sidebar
        activeView={activeView}
        onSelectView={handleSelectView}
        onCreateFolderClick={() => setCreateFolderOpen(true)}
        onCreateTextClick={() => setCreateTextOpen(true)}
        onTriggerFileUpload={() => fileInputRef.current?.click()}
        onTriggerFolderUpload={() => folderInputRef.current?.click()}
        stats={stats}
        quotaBytes={profile?.storageQuotaBytes ?? 5368709120}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        draggingItemIds={draggingItemIds}
        onDropToRoot={(ids) => handleMoveItems(ids, null)}
        onDropToTrash={(ids) => handleTrashItems(ids)}
      />

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Sticky Top Header */}
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              aria-label="باز کردن منو"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Search Input */}
            <div className="relative flex-1 max-w-xl">
              <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="جستجو در فایل‌ها و پوشه‌ها..."
                className="w-full h-10 pr-10 pl-9 rounded-xl bg-slate-100/90 dark:bg-slate-800/80 border border-transparent focus:border-blue-500/60 focus:bg-white dark:focus:bg-slate-950 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  aria-label="پاک کردن جستجو"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Right/End Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="hidden sm:inline-flex h-9 px-3.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-medium items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>بارگذاری</span>
            </button>

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              title={darkMode ? 'حالت روشن' : 'حالت تاریک'}
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {darkMode ? <Sun className="w-4.5 h-4.5" /> : <Moon className="w-4.5 h-4.5" />}
            </button>

            {/* User Profile Dropdown */}
            <div className="relative" ref={accountMenuRef}>
              <button
                type="button"
                onClick={() => setAccountMenuOpen((v) => !v)}
                className="flex items-center gap-2 p-1 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                aria-label="حساب کاربری"
              >
                {profile.photoUrl ? (
                  <img
                    src={profile.photoUrl}
                    alt={profile.displayName || profile.username || 'کاربر'}
                    referrerPolicy="no-referrer"
                    className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-blue-600 text-white text-xs font-semibold flex items-center justify-center uppercase">
                    {(profile.displayName || profile.username || profile.email || 'ک')[0]}
                  </div>
                )}
              </button>

              {accountMenuOpen && (
                <div className="absolute left-0 top-12 z-40 w-64 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl p-4 space-y-3">
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {profile.displayName || profile.username || 'کاربر ابردرایو'}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate" dir="ltr">
                      {profile.username ? `@${profile.username}` : profile.email}
                    </p>
                  </div>
                  <div className="border-t border-slate-100 dark:border-slate-800 pt-2 space-y-1">
                    {profile.authProvider === 'password' && (
                      <button
                        type="button"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          setChangePasswordOpen(true);
                        }}
                        className="w-full px-3 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                      >
                        <KeyRound className="w-4 h-4 text-slate-500" />
                        <span>تغییر نام کاربری و رمز عبور</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        signOut();
                      }}
                      className="w-full px-3 py-2 rounded-lg text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-2 cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>خروج از حساب کاربری</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Body + Optional Details Drawer */}
        <div className="flex-1 flex min-w-0">
          <main
            className="flex-1 min-w-0 p-4 sm:p-6 space-y-5"
            onContextMenu={(event) => {
              if (activeView !== 'drive' || !(event.target instanceof Element) ||
                  event.target.closest('button, a, input, textarea, select') ||
                  window.getSelection()?.toString()) return;
              event.preventDefault();
              setContextMenu({ x: event.clientX, y: event.clientY, item: null });
            }}
          >
            {/* Breadcrumbs & Toolbar Row */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              {/* Breadcrumbs (also drop targets!) */}
              <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    if (activeView === 'drive') setCurrentFolderId(null);
                  }}
                  onDragOver={(e) => {
                    if (activeView === 'drive' && draggingItemIds.length > 0 && currentFolderId !== null) {
                      e.preventDefault();
                      setHoveredBreadcrumbId('root');
                    }
                  }}
                  onDragLeave={() => {
                    if (hoveredBreadcrumbId === 'root') setHoveredBreadcrumbId(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    setHoveredBreadcrumbId(null);
                    if (draggingItemIds.length > 0 && currentFolderId !== null) {
                      handleMoveItems(draggingItemIds, null);
                    }
                  }}
                  className={`text-lg font-bold tracking-tight px-2 py-1 -mr-2 rounded-lg transition-colors cursor-pointer ${
                    hoveredBreadcrumbId === 'root'
                      ? 'bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 ring-2 ring-blue-500'
                      : 'text-slate-900 dark:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                  }`}
                >
                  {debouncedSearch.trim()
                    ? `نتایج جستجو برای «${debouncedSearch.trim()}»`
                    : viewTitles[activeView]}
                </button>

                {activeView === 'drive' &&
                  !debouncedSearch.trim() &&
                  breadcrumbs.map((crumb, idx) => {
                    const isLast = idx === breadcrumbs.length - 1;
                    const isDropHovered = hoveredBreadcrumbId === crumb.id;

                    return (
                      <React.Fragment key={crumb.id}>
                        <ChevronLeft className="w-4 h-4 text-slate-400 shrink-0" />
                        <button
                          type="button"
                          onClick={() => setCurrentFolderId(crumb.id)}
                          onDragOver={(e) => {
                            if (!isLast && draggingItemIds.length > 0 && !draggingItemIds.includes(crumb.id)) {
                              e.preventDefault();
                              setHoveredBreadcrumbId(crumb.id);
                            }
                          }}
                          onDragLeave={() => {
                            if (hoveredBreadcrumbId === crumb.id) setHoveredBreadcrumbId(null);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            setHoveredBreadcrumbId(null);
                            if (!isLast && draggingItemIds.length > 0 && !draggingItemIds.includes(crumb.id)) {
                              handleMoveItems(draggingItemIds, crumb.id);
                            }
                          }}
                          className={`text-sm sm:text-base font-semibold px-2 py-1 rounded-lg max-w-44 truncate transition-colors cursor-pointer ${
                            isDropHovered
                              ? 'bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 ring-2 ring-blue-500'
                              : isLast
                                ? 'text-slate-900 dark:text-white'
                                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                          }`}
                        >
                          {crumb.name}
                        </button>
                      </React.Fragment>
                    );
                  })}
              </div>

              {/* Sort & View Controls */}
              <div className="flex items-center gap-2 shrink-0">
                {activeView === 'trash' && items.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteState({ mode: 'empty_trash' })}
                    className="h-9 px-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/70 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                  >
                    خالی کردن سطل زباله
                  </button>
                )}

                <div className="flex items-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-0.5">
                  <select
                    value={sortField}
                    onChange={(e) => setSortField(e.target.value as SortField)}
                    aria-label="مرتب‌سازی بر اساس"
                    className="h-8 px-2 bg-transparent text-xs font-medium text-slate-700 dark:text-slate-300 focus:outline-none cursor-pointer"
                  >
                    <option value="updatedAt" className="bg-white dark:bg-slate-900">
                      تاریخ تغییر
                    </option>
                    <option value="name" className="bg-white dark:bg-slate-900">
                      نام
                    </option>
                    <option value="sizeBytes" className="bg-white dark:bg-slate-900">
                      حجم فایل
                    </option>
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'))
                    }
                    title={sortDirection === 'asc' ? 'صعودی' : 'نزولی'}
                    className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    {sortDirection === 'asc' ? (
                      <ArrowUpAZ className="w-4 h-4" />
                    ) : (
                      <ArrowDownAZ className="w-4 h-4" />
                    )}
                  </button>
                </div>

                {/* Grid / List Switcher */}
                <div className="flex items-center bg-slate-200/70 dark:bg-slate-800 p-0.5 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setViewMode('grid')}
                    title="نمای شبکه‌ای"
                    className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                      viewMode === 'grid'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <LayoutGrid className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('list')}
                    title="نمای فهرستی"
                    className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                      viewMode === 'list'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <List className="w-4 h-4" />
                  </button>
                </div>

                {singleSelectedItem && (
                  <button
                    type="button"
                    onClick={() =>
                      setInspectedItem((cur) =>
                        cur?.id === singleSelectedItem.id ? null : singleSelectedItem
                      )
                    }
                    title="جزئیات فایل"
                    className={`p-2 rounded-lg border transition-colors cursor-pointer ${
                      inspectedItem?.id === singleSelectedItem.id
                        ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-500 text-blue-600 dark:text-blue-400'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Info className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Category Filter Tabs OR Bulk Selection Bar */}
            {selectedArray.length > 0 ? (
              <div className="h-11 px-4 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/70 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedIds(new Set())}
                    className="p-1 rounded-md text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 cursor-pointer"
                    aria-label="لغو انتخاب"
                  >
                    <X className="w-4 h-4" />
                  </button>
                  <span className="text-xs font-semibold text-blue-900 dark:text-blue-200 tabular-nums">
                    {selectedArray.length} مورد انتخاب شده
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  {activeView !== 'trash' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleOpenMoveModal(selectedArray)}
                        className="h-8 px-3 rounded-lg text-xs font-medium text-blue-900 dark:text-blue-200 hover:bg-blue-100 dark:hover:bg-blue-900/60 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <FolderInput className="w-3.5 h-3.5" />
                        <span>انتقال</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleTrashItems(selectedArray)}
                        className="h-8 px-3 rounded-lg text-xs font-medium text-red-700 dark:text-red-300 hover:bg-red-100/70 dark:hover:bg-red-950/60 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>حذف</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => handleRestoreItems(selectedArray)}
                        className="h-8 px-3 rounded-lg text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/60 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>بازیابی</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDeleteState({ mode: 'items', ids: selectedArray })
                        }
                        className="h-8 px-3 rounded-lg text-xs font-medium text-red-700 dark:text-red-300 hover:bg-red-100/70 dark:hover:bg-red-950/60 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>حذف دائمی</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-1 p-1 bg-slate-200/60 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl w-fit max-w-full overflow-x-auto">
                {categories.map((cat) => {
                  const active = categoryFilter === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategoryFilter(cat.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Error Banner */}
            {loadError && (
              <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 flex items-center justify-between gap-4">
                <p className="text-sm text-red-700 dark:text-red-300">{loadError}</p>
                <button
                  type="button"
                  onClick={loadItems}
                  className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700 cursor-pointer shrink-0"
                >
                  تلاش مجدد
                </button>
              </div>
            )}

            {/* Main Content: Skeleton / Empty State / File Grid & List */}
            {loadingItems ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
                {Array.from({ length: 8 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-44 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse"
                  />
                ))}
              </div>
            ) : displayedItems.length === 0 ? (
              <div className="py-20 px-6 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-900/40 text-center space-y-4">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center">
                  {activeView === 'trash' ? (
                    <Trash2 className="w-7 h-7" />
                  ) : (
                    <FolderOpen className="w-7 h-7" />
                  )}
                </div>

                <div className="space-y-1.5 max-w-md mx-auto">
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                    {debouncedSearch.trim()
                      ? 'هیچ فایلی با این عبارت پیدا نشد'
                      : activeView === 'trash'
                        ? 'سطل زباله خالی است'
                        : activeView === 'starred'
                          ? 'هنوز فایلی را ستاره‌دار نکرده‌اید'
                          : 'این پوشه خالی است'}
                  </h3>
                  <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                    {activeView === 'trash'
                      ? 'فایل‌ها و پوشه‌های حذف‌شده پیش از پاک شدن دائمی در این بخش نگهداری می‌شوند.'
                      : 'فایل‌ها یا پوشه‌های خود را از سیستم بکشید و اینجا رها کنید یا از دکمه‌های زیر استفاده کنید.'}
                  </p>
                </div>

                {activeView !== 'trash' && !debouncedSearch.trim() && (
                  <div className="pt-2 flex items-center justify-center gap-3 flex-wrap">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      <Upload className="w-4 h-4" />
                      <span>بارگذاری فایل</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setCreateFolderOpen(true)}
                      className="h-10 px-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      <FolderPlus className="w-4 h-4" />
                      <span>ایجاد پوشه</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <FileGridAndList
                items={displayedItems}
                viewMode={viewMode}
                activeView={activeView}
                selectedIds={selectedIds}
                draggingIds={draggingItemIds}
                onToggleSelect={handleToggleSelect}
                onSelectAll={handleSelectAll}
                onOpenItem={handleOpenItem}
                onContextMenu={(e, item) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const trigger = e.target instanceof Element
                    ? e.target.closest('button') ?? undefined
                    : undefined;
                  const anchor = e.type === 'click' || (e.clientX === 0 && e.clientY === 0)
                    ? e.currentTarget.getBoundingClientRect()
                    : null;
                  setContextMenu({ x: anchor?.left ?? e.clientX, y: anchor?.bottom ?? e.clientY, item, trigger });
                }}
                onToggleStar={handleToggleStar}
                onDownload={handleDownload}
                onInspect={(item) => setInspectedItem(item)}
                onDragStartItem={handleDragStartItem}
                onDragEndItem={handleDragEndItem}
                onDropOnFolder={handleDropOnFolder}
              />
            )}
          </main>

          {/* Details Inspector Drawer (inline on xl+) */}
          <div className="hidden xl:block">
            <DetailsDrawer
              item={inspectedItem}
              onClose={() => setInspectedItem(null)}
              onPreview={(item) => setPreviewItem(item)}
              onDownload={handleDownload}
              onRename={(item) => setRenameTarget(item)}
              onMove={handleOpenMoveModal}
              onToggleStar={handleToggleStar}
              onShare={(item) => setShareTarget(item)}
              onTrash={handleTrashItems}
            />
          </div>
        </div>
      </div>

      {/* Responsive Details Drawer Overlay (< xl) */}
      {inspectedItem && (
        <div
          className="xl:hidden fixed inset-0 z-40 flex justify-end bg-slate-950/45 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspectedItem(null);
          }}
        >
          <DetailsDrawer
            item={inspectedItem}
            isOverlay
            onClose={() => setInspectedItem(null)}
            onPreview={(item) => {
              setInspectedItem(null);
              setPreviewItem(item);
            }}
            onDownload={handleDownload}
            onRename={(item) => setRenameTarget(item)}
            onMove={handleOpenMoveModal}
            onToggleStar={handleToggleStar}
            onShare={(item) => setShareTarget(item)}
            onTrash={handleTrashItems}
          />
        </div>
      )}

      {/* Full-Viewport OS Drag & Drop Upload Overlay */}
      {isExternalDragging && (
        <div className="fixed inset-0 z-50 pointer-events-none bg-blue-600/12 dark:bg-blue-500/15 backdrop-blur-xs flex items-center justify-center p-6">
          <div className="w-full max-w-lg rounded-3xl border-2 border-dashed border-blue-600 dark:border-blue-400 bg-white/95 dark:bg-slate-900/95 p-10 text-center shadow-2xl space-y-4">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-blue-600 text-white flex items-center justify-center">
              <UploadCloud className="w-8 h-8" />
            </div>
            <div className="space-y-1">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                فایل‌ها را اینجا رها کنید
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                فایل‌ها و پوشه‌ها به‌طور مستقیم در مسیر فعلی بارگذاری می‌شوند.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Context Menu */}
      <ItemContextMenu
        menu={contextMenu}
        onClose={() => setContextMenu(null)}
        onCreateFolder={() => setCreateFolderOpen(true)}
        onUpload={() => fileInputRef.current?.click()}
        onOpen={handleOpenItem}
        onDownload={handleDownload}
        onRename={(item) => setRenameTarget(item)}
        onMove={handleOpenMoveModal}
        onToggleStar={handleToggleStar}
        onShare={(item) => setShareTarget(item)}
        onInspect={(item) => setInspectedItem(item)}
        onTrash={handleTrashItems}
        onRestore={handleRestoreItems}
        onDeletePermanent={(ids) =>
          setConfirmDeleteState({ mode: 'items', ids })
        }
      />

      {/* Preview Modal */}
      <FilePreviewModal
        item={previewItem}
        onClose={() => setPreviewItem(null)}
        onDownload={handleDownload}
        onToggleStar={handleToggleStar}
        onShare={(item) => setShareTarget(item)}
        onTrash={(item) => handleTrashItems([item.id])}
        onItemUpdated={(updated) => {
          setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
          setPreviewItem(updated);
          if (inspectedItem?.id === updated.id) setInspectedItem(updated);
        }}
      />

      {/* Action Modals */}
      <CreateFolderModal
        open={createFolderOpen}
        onClose={() => setCreateFolderOpen(false)}
        onSubmit={handleCreateFolder}
      />

      <CreateTextFileModal
        open={createTextOpen}
        onClose={() => setCreateTextOpen(false)}
        onSubmit={handleCreateTextFile}
      />

      <RenameModal
        item={renameTarget}
        onClose={() => setRenameTarget(null)}
        onSubmit={handleRename}
      />

      <MoveModal
        open={moveModalIds !== null}
        movingIds={moveModalIds || []}
        folders={allFolders}
        onClose={() => setMoveModalIds(null)}
        onSubmit={handleMoveItems}
      />

      <ShareModal
        item={shareTarget}
        onClose={() => setShareTarget(null)}
        onToggleShare={handleToggleShare}
      />

      <ConfirmDeleteModal
        open={confirmDeleteState !== null}
        title={
          confirmDeleteState?.mode === 'empty_trash'
            ? 'خالی کردن سطل زباله'
            : 'حذف دائمی'
        }
        description={
          confirmDeleteState?.mode === 'empty_trash'
            ? 'تمامی فایل‌ها و پوشه‌های داخل سطل زباله برای همیشه از سرور پاک می‌شوند. آیا مطمئن هستید؟'
            : 'موارد انتخاب‌شده برای همیشه حذف می‌شوند و امکان بازیابی آن‌ها وجود نخواهد داشت.'
        }
        confirmLabel={
          confirmDeleteState?.mode === 'empty_trash'
            ? 'خالی کردن سطل زباله'
            : 'حذف دائمی'
        }
        onClose={() => setConfirmDeleteState(null)}
        onConfirm={async () => {
          if (!confirmDeleteState) return;
          if (confirmDeleteState.mode === 'empty_trash') {
            await handleEmptyTrash();
          } else if (confirmDeleteState.ids) {
            await handleDeletePermanent(confirmDeleteState.ids);
          }
        }}
      />

      <ChangePasswordModal
        open={changePasswordOpen}
        currentUsername={profile.username || ''}
        onClose={() => setChangePasswordOpen(false)}
        onSubmit={async (payload) => {
          await updateCredentials(payload);
          pushToast('نام کاربری و رمز عبور با موفقیت بروزرسانی شد.', 'success');
        }}
      />

      {/* Floating Upload Progress Tray */}
      <UploadTray
        tasks={uploadTasks}
        onRetry={(id) => uploads.current.retries.get(id)?.()}
        onDismiss={() => {
          uploads.current.retries.clear();
          setUploadTasks([]);
        }}
      />

      {/* Toast Notifications */}
      {toasts.length > 0 && (
        <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`px-4 py-3 rounded-xl text-xs font-medium shadow-lg border ${
                toast.tone === 'error'
                  ? 'bg-red-600 text-white border-red-700'
                  : toast.tone === 'success'
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-800 dark:border-slate-200'
                    : 'bg-slate-800 text-white border-slate-700'
              }`}
            >
              {toast.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function App() {
  const shareToken = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('s') || params.get('share');
  }, []);

  if (shareToken) {
    return <SharedFileView token={shareToken} />;
  }

  return (
    <AuthProvider>
      <WorkspaceApp />
    </AuthProvider>
  );
}

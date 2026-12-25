import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Folder,
  Globe,
  HardDrive,
  Link2,
  Loader2,
  Lock,
  X,
} from 'lucide-react';
import type { DriveItem } from '../types/drive.ts';

interface ModalShellProps {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}

function ModalShell({
  title,
  onClose,
  children,
  maxWidth = 'max-w-md',
}: ModalShellProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${maxWidth} bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden`}
      >
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

export function CreateFolderModal({
  open,
  onClose,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) setName('پوشه بدون عنوان');
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      await onSubmit(name.trim());
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell title="ایجاد پوشه جدید" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="space-y-2">
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
            نام پوشه
          </label>
          <input
            type="text"
            autoFocus
            value={name}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setName(e.target.value)}
            placeholder="نام پوشه را وارد کنید"
            className="w-full h-11 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
          />
        </div>

        <div className="flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            انصراف
          </button>
          <button
            type="submit"
            disabled={submitting || !name.trim()}
            className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium flex items-center gap-2 cursor-pointer"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>ایجاد پوشه</span>
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function CreateTextFileModal({
  open,
  onClose,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (name: string, content: string) => Promise<void>;
}) {
  const [name, setName] = useState('یادداشت.txt');
  const [content, setContent] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setName('یادداشت.txt');
      setContent('');
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      await onSubmit(name.trim(), content);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell title="ایجاد سند متنی جدید" onClose={onClose} maxWidth="max-w-lg">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
            نام فایل (مثلاً note.md یا config.json)
          </label>
          <input
            type="text"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full h-10 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
          />
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
            محتوای اولیه
          </label>
          <textarea
            dir="auto"
            rows={7}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="متن خود را اینجا بنویسید..."
            className="w-full p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white font-mono-code leading-6 resize-y focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
          />
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            انصراف
          </button>
          <button
            type="submit"
            disabled={submitting || !name.trim()}
            className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium flex items-center gap-2 cursor-pointer"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>ایجاد فایل</span>
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function RenameModal({
  item,
  onClose,
  onSubmit,
}: {
  item: DriveItem | null;
  onClose: () => void;
  onSubmit: (id: number, newName: string) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (item) setName(item.name);
  }, [item]);

  if (!item) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || name.trim() === item.name) {
      onClose();
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit(item.id, name.trim());
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell title="تغییر نام" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="space-y-2">
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
            نام جدید
          </label>
          <input
            type="text"
            autoFocus
            value={name}
            onFocus={(e) => {
              const dot = e.currentTarget.value.lastIndexOf('.');
              if (item.kind === 'file' && dot > 0) {
                e.currentTarget.setSelectionRange(0, dot);
              } else {
                e.currentTarget.select();
              }
            }}
            onChange={(e) => setName(e.target.value)}
            className="w-full h-11 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
          />
        </div>

        <div className="flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            انصراف
          </button>
          <button
            type="submit"
            disabled={submitting || !name.trim()}
            className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium flex items-center gap-2 cursor-pointer"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>ذخیره نام</span>
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function MoveModal({
  open,
  movingIds,
  folders,
  onClose,
  onSubmit,
}: {
  open: boolean;
  movingIds: number[];
  folders: DriveItem[];
  onClose: () => void;
  onSubmit: (ids: number[], targetParentId: number | null) => Promise<void>;
}) {
  const [selectedFolderId, setSelectedFolderId] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Exclude moving folders and their descendants so user cannot pick an invalid cycle
  const blockedIds = useMemo(() => {
    const blocked = new Set<number>(movingIds);
    let added = true;
    while (added) {
      added = false;
      for (const f of folders) {
        if (f.parentId !== null && blocked.has(f.parentId) && !blocked.has(f.id)) {
          blocked.add(f.id);
          added = true;
        }
      }
    }
    return blocked;
  }, [folders, movingIds]);

  const childrenMap = useMemo(() => {
    const map = new Map<number | null, DriveItem[]>();
    for (const f of folders) {
      if (blockedIds.has(f.id)) continue;
      const list = map.get(f.parentId) || [];
      list.push(f);
      map.set(f.parentId, list);
    }
    return map;
  }, [folders, blockedIds]);

  useEffect(() => {
    if (open) setSelectedFolderId(null);
  }, [open]);

  if (!open) return null;

  const renderBranch = (parentId: number | null, depth: number) => {
    const list = childrenMap.get(parentId) || [];
    return list.map((folder) => {
      const selected = selectedFolderId === folder.id;
      return (
        <React.Fragment key={folder.id}>
          <button
            type="button"
            onClick={() => setSelectedFolderId(folder.id)}
            style={{ paddingRight: `${depth * 20 + 12}px` }}
            className={`w-full py-2.5 pl-3 rounded-lg text-sm flex items-center gap-2.5 transition-colors cursor-pointer ${
              selected
                ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-medium'
                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Folder className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span className="truncate">{folder.name}</span>
          </button>
          {renderBranch(folder.id, depth + 1)}
        </React.Fragment>
      );
    });
  };

  const handleConfirm = async () => {
    setSubmitting(true);
    try {
      await onSubmit(movingIds, selectedFolderId);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell
      title={`انتقال ${movingIds.length} مورد`}
      onClose={onClose}
      maxWidth="max-w-md"
    >
      <div className="space-y-4">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          پوشه مقصد را انتخاب کنید:
        </p>

        <div className="max-h-64 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-xl p-2 space-y-0.5 bg-slate-50/50 dark:bg-slate-950/40">
          <button
            type="button"
            onClick={() => setSelectedFolderId(null)}
            className={`w-full py-2.5 px-3 rounded-lg text-sm flex items-center gap-2.5 transition-colors cursor-pointer ${
              selectedFolderId === null
                ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-medium'
                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <HardDrive className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>درایو من (ریشه اصلی)</span>
          </button>
          {renderBranch(null, 1)}
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            انصراف
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting}
            className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium flex items-center gap-2 cursor-pointer"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>انتقال به اینجا</span>
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

export function ShareModal({
  item,
  onClose,
  onToggleShare,
}: {
  item: DriveItem | null;
  onClose: () => void;
  onToggleShare: (item: DriveItem, isShared: boolean) => Promise<DriveItem>;
}) {
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [shareError, setShareError] = useState('');

  if (!item) return null;

  const shareUrl = item.shareToken
    ? `${window.location.origin}/?s=${item.shareToken}`
    : '';

  const handleToggle = async () => {
    setBusy(true);
    setShareError('');
    try {
      await onToggleShare(item, !item.isShared);
    } catch (error) {
      setShareError(error instanceof Error ? error.message : 'خطا در ساخت لینک.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  return (
    <ModalShell title={`اشتراک‌گذاری «${item.name}»`} onClose={onClose}>
      <div className="space-y-5">
        {shareError && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{shareError}</p>}
        <div className="flex items-start justify-between gap-4 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-600/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 mt-0.5">
              {item.isShared ? (
                <Globe className="w-4.5 h-4.5" />
              ) : (
                <Lock className="w-4.5 h-4.5" />
              )}
            </div>
            <div className="space-y-1">
              <p className="text-sm font-medium text-slate-900 dark:text-white">
                {item.isShared ? 'دسترسی عمومی با لینک فعال است' : 'فقط شما دسترسی دارید'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-5">
                {item.isShared
                  ? 'هر کسی که لینک زیر را داشته باشد می‌تواند این مورد را دانلود کند.'
                  : 'با ساخت لینک، امکان دانلود عمومی این مورد فراهم می‌شود.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleToggle}
            disabled={busy}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              item.isShared
                ? 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/70'
                : 'bg-blue-600 hover:bg-blue-700 text-white'
            }`}
          >
            {busy ? '...' : item.isShared ? 'لغو اشتراک' : 'ساخت لینک'}
          </button>
        </div>

        {item.isShared && shareUrl && (
          <div className="space-y-2">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5" />
              <span>لینک اشتراک‌گذاری</span>
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                dir="ltr"
                value={shareUrl}
                className="flex-1 h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono-code text-slate-700 dark:text-slate-300 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleCopy}
                className="h-10 px-3.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium flex items-center gap-1.5 hover:opacity-90 transition-opacity cursor-pointer shrink-0"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'کپی شد' : 'کپی لینک'}</span>
              </button>
            </div>
          </div>
        )}

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            بستن
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

export function ConfirmDeleteModal({
  open,
  title,
  description,
  confirmLabel,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const handleConfirm = async () => {
    setBusy(true);
    try {
      await onConfirm();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell title={title} onClose={onClose}>
      <div className="space-y-5">
        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          {description}
        </p>

        <div className="flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            انصراف
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={busy}
            className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-sm font-medium flex items-center gap-2 cursor-pointer"
          >
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{confirmLabel}</span>
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

export function ChangePasswordModal({
  open,
  currentUsername,
  onClose,
  onSubmit,
}: {
  open: boolean;
  currentUsername: string;
  onClose: () => void;
  onSubmit: (payload: {
    currentPassword: string;
    newUsername?: string;
    newPassword?: string;
  }) => Promise<void>;
}) {
  const [newUsername, setNewUsername] = useState(currentUsername);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setNewUsername(currentUsername);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setError(null);
    }
  }, [open, currentUsername]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedUsername = newUsername.trim().toLowerCase();
    const usernameChanged = trimmedUsername && trimmedUsername !== currentUsername;

    if (!usernameChanged && !newPassword) {
      setError('لطفاً نام کاربری جدید یا رمز عبور جدید را وارد کنید.');
      return;
    }

    if (newPassword && newPassword.length < 3) {
      setError('رمز عبور جدید باید حداقل ۳ کاراکتر باشد.');
      return;
    }
    if (newPassword && newPassword !== confirmPassword) {
      setError('رمز عبور جدید و تکرار آن یکسان نیستند.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        currentPassword,
        newUsername: usernameChanged ? trimmedUsername : undefined,
        newPassword: newPassword || undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در تغییر اطلاعات ورود.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell title="تغییر نام کاربری و رمز عبور" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
            نام کاربری جدید
          </label>
          <input
            type="text"
            dir="ltr"
            autoComplete="username"
            value={newUsername}
            onChange={(e) => setNewUsername(e.target.value)}
            className="w-full h-10 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-left font-mono-code text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
          />
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
            رمز عبور فعلی (برای تأیید هویت)
          </label>
          <input
            type="password"
            dir="ltr"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="w-full h-10 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-left font-mono-code text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
          />
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
            رمز عبور جدید (در صورت عدم تغییر خالی بگذارید)
          </label>
          <input
            type="password"
            dir="ltr"
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="w-full h-10 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-left font-mono-code text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
          />
        </div>

        {newPassword && (
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              تکرار رمز عبور جدید
            </label>
            <input
              type="password"
              dir="ltr"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full h-10 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-left font-mono-code text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
            />
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            انصراف
          </button>
          <button
            type="submit"
            disabled={submitting || !currentPassword}
            className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium flex items-center gap-2 cursor-pointer"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>ذخیره تغییرات</span>
          </button>
        </div>
      </form>
    </ModalShell>
  );
}


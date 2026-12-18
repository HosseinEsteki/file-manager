import React, { useEffect, useState } from 'react';
import {
  Cloud,
  Eye,
  EyeOff,
  FolderOpen,
  KeyRound,
  Loader2,
  Lock,
  Moon,
  Share2,
  ShieldCheck,
  Sun,
  UploadCloud,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

interface LoginScreenProps {
  darkMode: boolean;
  onToggleDark: () => void;
}

export function LoginScreen({ darkMode, onToggleDark }: LoginScreenProps) {
  const {
    authStatus,
    authError,
    clearAuthError,
    setupInitialAdmin,
    loginWithPassword,
    registerWithPassword,
    signInWithGoogle,
  } = useAuth();

  const needsSetup = Boolean(authStatus?.needsAdminSetup);

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  useEffect(() => {
    if (needsSetup) {
      setUsername((prev) => prev || 'admin');
    }
  }, [needsSetup]);

  const switchMode = (nextMode: 'login' | 'register') => {
    setMode(nextMode);
    setLocalError(null);
    clearAuthError();
    setPassword('');
    setConfirmPassword('');
    if (nextMode === 'register' && username === 'admin') {
      setUsername('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearAuthError();

    if (!username.trim()) {
      setLocalError('لطفاً نام کاربری را وارد کنید.');
      return;
    }

    if (!password) {
      setLocalError('لطفاً رمز عبور را وارد کنید.');
      return;
    }

    if ((needsSetup || mode === 'register') && password.length < 3) {
      setLocalError('رمز عبور باید حداقل ۳ کاراکتر باشد.');
      return;
    }

    if ((needsSetup || mode === 'register') && password !== confirmPassword) {
      setLocalError('رمز عبور و تکرار آن یکسان نیستند.');
      return;
    }

    setSubmitting(true);
    try {
      if (needsSetup) {
        await setupInitialAdmin(username.trim(), password, 'مدیر سیستم');
      } else if (mode === 'register') {
        await registerWithPassword(
          username.trim(),
          password,
          displayName.trim() || undefined,
          rememberMe
        );
      } else {
        await loginWithPassword(username.trim(), password, rememberMe);
      }
    } catch {
      // Error already surfaced via authError
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setLocalError(null);
    clearAuthError();
    setGoogleBusy(true);
    try {
      await signInWithGoogle();
    } finally {
      setGoogleBusy(false);
    }
  };

  const visibleError = localError || authError;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Bar */}
      <header className="w-full border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center">
              <Cloud className="w-4.5 h-4.5" />
            </div>
            <span className="text-lg font-bold tracking-tight whitespace-nowrap">
              ابردرایو
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleDark}
            aria-label="تغییر پوسته روشن و تاریک"
            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            {darkMode ? <Sun className="w-4.5 h-4.5" /> : <Moon className="w-4.5 h-4.5" />}
          </button>
        </div>
      </header>

      {/* Main Split Content */}
      <main className="flex-1 flex items-center justify-center px-6 py-10">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          {/* Narrative & Features */}
          <div className="lg:col-span-6 space-y-8">
            <div className="space-y-4">
              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight leading-tight text-slate-900 dark:text-white [text-wrap:balance]">
                فضای ابری اختصاصی برای مدیریت سریع و امن فایل‌ها روی هاست
              </h1>
              <p className="text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
                فایل‌ها و پوشه‌های خود را با کشیدن و رها کردن بارگذاری و سازمان‌دهی کنید،
                تصاویر و اسناد را مستقیم در مرورگر ببینید و با لینک اختصاصی به اشتراک بگذارید.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <UploadCloud className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>کشیدن و رها کردن هوشمند</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-6">
                  آپلود همزمان فایل و پوشه از سیستم یا جابه‌جایی مستقیم بین پوشه‌ها و سطل زباله.
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <FolderOpen className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>پیش‌نمایش و ویرایشگر داخلی</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-6">
                  نمایش تصاویر، PDF، ویدیو، صوت و ویرایش آنلاین فایل‌های متنی و کد بدون دانلود.
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <Share2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>اشتراک‌گذاری با لینک امن</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-6">
                  تولید لینک عمومی قابل لغو برای هر فایل جهت دانلود سریع توسط همکاران.
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <Lock className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>حساب کاربری مجزا و ایمن</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-6">
                  ورود با نام کاربری و رمز عبور رمزنگاری‌شده روی سرور و فضای اختصاصی برای هر کاربر.
                </p>
              </div>
            </div>
          </div>

          {/* Auth Card */}
          <div className="lg:col-span-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-7 sm:p-8 space-y-6">
              {needsSetup ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 text-xs font-semibold">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>راه‌اندازی اولیه حساب مدیر</span>
                  </div>
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                    تعیین نام کاربری و رمز عبور مدیر
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-6">
                    می‌توانید نام کاربری و رمز عبور دلخواه خود را برای حساب مدیر انتخاب کنید تا بلافاصله فعال شود. پس از ورود نیز از منوی حساب کاربری قابل تغییر هستند.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="space-y-1">
                    <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                      {mode === 'login' ? 'ورود به ابردرایو' : 'ایجاد حساب کاربری جدید'}
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {mode === 'login'
                        ? 'نام کاربری و رمز عبور خود را وارد کنید.'
                        : 'برای داشتن فضای ذخیره‌سازی اختصاصی ثبت‌نام کنید.'}
                    </p>
                  </div>

                  {/* Mode Switcher */}
                  <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl">
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className={`h-9 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        mode === 'login'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      ورود به حساب
                    </button>
                    <button
                      type="button"
                      onClick={() => switchMode('register')}
                      className={`h-9 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        mode === 'register'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      ثبت‌نام کاربر جدید
                    </button>
                  </div>
                </div>
              )}

              {visibleError && (
                <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 leading-relaxed">
                  {visibleError}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {!needsSetup && mode === 'register' && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      نام نمایشی (اختیاری)
                    </label>
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="مثلاً علی رضایی"
                      className="w-full h-11 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {needsSetup ? 'نام کاربری مدیر' : 'نام کاربری'}
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      dir="ltr"
                      autoComplete="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="admin"
                      className="w-full h-11 pr-10 pl-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-left font-mono-code text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {needsSetup ? 'رمز عبور مدیر (حداقل ۳ کاراکتر)' : 'رمز عبور'}
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      dir="ltr"
                      autoComplete={
                        needsSetup || mode === 'register'
                          ? 'new-password'
                          : 'current-password'
                      }
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full h-11 pr-10 pl-10 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-left font-mono-code text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      aria-label={showPassword ? 'مخفی کردن رمز عبور' : 'نمایش رمز عبور'}
                      className="absolute left-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {(needsSetup || mode === 'register') && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      تکرار رمز عبور
                    </label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      dir="ltr"
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full h-11 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-left font-mono-code text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                    />
                  </div>
                )}

                {!needsSetup && (
                  <label className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 accent-blue-600 cursor-pointer"
                    />
                    <span>مرا به خاطر بسپار (ذخیره نشست با کوکی امن به مدت ۷ روز)</span>
                  </label>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-11 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 active:bg-blue-800 disabled:opacity-60 text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {needsSetup
                      ? 'ثبت رمز عبور و ورود'
                      : mode === 'register'
                        ? 'ایجاد حساب و ورود'
                        : 'ورود به ابردرایو'}
                  </span>
                </button>
              </form>

              <div className="relative flex items-center">
                <div className="flex-1 border-t border-slate-200 dark:border-slate-800" />
                <span className="px-3 text-xs text-slate-400">یا</span>
                <div className="flex-1 border-t border-slate-200 dark:border-slate-800" />
              </div>

              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={googleBusy}
                className="w-full h-11 px-4 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/70 disabled:opacity-60 text-slate-700 dark:text-slate-200 text-sm font-medium flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
              >
                <svg className="w-4.5 h-4.5 shrink-0" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                  />
                </svg>
                <span>{googleBusy ? 'در حال ورود...' : 'ورود با حساب گوگل'}</span>
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  fetchAuthStatus,
  fetchMe,
  loginWithPasswordApi,
  logoutApi,
  registerWithPasswordApi,
  setupInitialAdminApi,
  updateCredentialsApi,
} from '../lib/api.ts';
import { clearSessionToken, setSessionToken } from '../lib/session.ts';
import { clearThumbnailCache } from '../components/FileIcon.tsx';
import type { AuthStatusResponse, StorageStats, UserProfile } from '../types/drive.ts';

interface AuthContextValue {
  profile: UserProfile | null;
  stats: StorageStats | null;
  isAuthenticated: boolean;
  authStatus: AuthStatusResponse | null;
  loading: boolean;
  authError: string | null;
  clearAuthError: () => void;
  setupInitialAdmin: (username: string, password: string, displayName?: string) => Promise<void>;
  loginWithPassword: (
    username: string,
    password: string,
    rememberMe?: boolean
  ) => Promise<void>;
  registerWithPassword: (
    username: string,
    password: string,
    displayName?: string,
    rememberMe?: boolean
  ) => Promise<void>;
  signOut: () => Promise<void>;
  updateCredentials: (payload: {
    currentPassword: string;
    newUsername?: string;
    newPassword?: string;
  }) => Promise<void>;
  refreshProfile: () => Promise<void>;
  setStats: React.Dispatch<React.SetStateAction<StorageStats | null>>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [stats, setStats] = useState<StorageStats | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadAuthStatus = useCallback(async () => {
    try {
      const status = await fetchAuthStatus();
      setAuthStatus(status);
    } catch (err) {
      console.error('Failed to fetch auth status:', err);
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    try {
      const data = await fetchMe();
      setProfile(data.user);
      setStats(data.stats);
      setAuthError(null);
      return true;
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    Promise.all([loadAuthStatus(), fetchMe().then((data) => {
      if (!mounted) return;
      setProfile(data.user);
      setStats(data.stats);
    }).catch(() => {})]).finally(() => {
      if (mounted) setLoading(false);
    });
    return () => { mounted = false; };
  }, [loadAuthStatus]);

  const setupInitialAdmin = async (
    username: string,
    password: string,
    displayName?: string
  ) => {
    setAuthError(null);
    try {
      const data = await setupInitialAdminApi({ username, password, displayName });
      setSessionToken(data.token);
      setProfile(data.user);
      setStats(data.stats);
      setAuthStatus({
        needsAdminSetup: false,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'خطا در تنظیم حساب مدیر.';
      setAuthError(msg);
      throw err;
    }
  };

  const loginWithPassword = async (
    username: string,
    password: string,
    rememberMe = true
  ) => {
    setAuthError(null);
    try {
      const data = await loginWithPasswordApi({ username, password, rememberMe });
      setSessionToken(data.token);
      setProfile(data.user);
      setStats(data.stats);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ورود ناموفق بود.';
      setAuthError(msg);
      throw err;
    }
  };

  const registerWithPassword = async (
    username: string,
    password: string,
    displayName?: string,
    rememberMe = true
  ) => {
    setAuthError(null);
    try {
      const data = await registerWithPasswordApi({
        username,
        password,
        displayName,
        rememberMe,
      });
      setSessionToken(data.token);
      setProfile(data.user);
      setStats(data.stats);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ثبت‌نام ناموفق بود.';
      setAuthError(msg);
      throw err;
    }
  };

  const signOut = async () => {
    clearSessionToken();
    clearThumbnailCache();
    try {
      await logoutApi();
    } catch {
      // Ignore network errors when clearing cookie
    }
    setProfile(null);
    setStats(null);
    setAuthError(null);
    await loadAuthStatus();
  };

  const updateCredentials = async (payload: {
    currentPassword: string;
    newUsername?: string;
    newPassword?: string;
  }) => {
    const data = await updateCredentialsApi(payload);
    setSessionToken(data.token);
    setProfile(data.user);
  };

  return (
    <AuthContext.Provider
      value={{
        profile,
        stats,
        isAuthenticated: Boolean(profile),
        authStatus,
        loading,
        authError,
        clearAuthError: () => setAuthError(null),
        setupInitialAdmin,
        loginWithPassword,
        registerWithPassword,
        signOut,
        updateCredentials,
        refreshProfile: async () => {
          await refreshProfile();
        },
        setStats,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}

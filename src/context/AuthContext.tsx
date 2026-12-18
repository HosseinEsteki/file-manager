import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import {
  fetchAuthStatus,
  fetchMe,
  loginWithPasswordApi,
  logoutApi,
  registerWithPasswordApi,
  setupInitialAdminApi,
  updateCredentialsApi,
} from '../lib/api.ts';
import { clearSessionToken, getSessionToken, setSessionToken } from '../lib/session.ts';
import { clearThumbnailCache } from '../components/FileIcon.tsx';
import type { AuthStatusResponse, StorageStats, UserProfile } from '../types/drive.ts';

interface AuthContextValue {
  firebaseUser: User | null;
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
  signInWithGoogle: () => Promise<void>;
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
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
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
    let bootDone = false;
    let firebaseDone = false;
    let restoredFromCookie = false;

    const finishIfReady = () => {
      if (mounted && bootDone && firebaseDone) {
        setLoading(false);
      }
    };

    // 1. Check auth status and try restoring existing HttpOnly cookie session
    Promise.all([
      loadAuthStatus(),
      fetchMe()
        .then((data) => {
          if (!mounted) return;
          restoredFromCookie = true;
          setProfile(data.user);
          setStats(data.stats);
        })
        .catch(() => {
          // No active login cookie yet
        }),
    ]).finally(() => {
      bootDone = true;
      finishIfReady();
    });

    // 2. Also listen to Firebase Auth state for Google Sign-In users
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!mounted) return;
      setFirebaseUser(user);
      if (user && !getSessionToken() && !restoredFromCookie) {
        await refreshProfile();
      } else if (!user && !getSessionToken() && !restoredFromCookie) {
        setProfile(null);
        setStats(null);
      }
      firebaseDone = true;
      finishIfReady();
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [loadAuthStatus, refreshProfile]);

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

  const signInWithGoogle = async () => {
    setAuthError(null);
    try {
      clearSessionToken();
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user') {
        return;
      }
      setAuthError('ورود با حساب گوگل ناموفق بود. لطفاً دوباره تلاش کنید.');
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
    if (auth.currentUser) {
      await firebaseSignOut(auth);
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
        firebaseUser,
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
        signInWithGoogle,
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

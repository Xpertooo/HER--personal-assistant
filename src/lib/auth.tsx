import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import {
  loadAccounts,
  saveAccounts,
  getSavedSessionId,
  setSavedSessionId,
  createEmptyUserData,
  createDemoUserData,
  uid,
  type Profile,
  type UserData,
  type StoredUserAccount,
} from './store';
import { deviceTimezone } from './utils';

type AuthContextValue = {
  profile: Profile | null;
  userData: UserData | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error?: string }>;
  signInDemo: () => void;
  signUp: (name: string, email: string, password: string) => Promise<{ error?: string }>;
  signOut: () => void;
  updateProfile: (patch: Partial<Profile>) => void;
  updateUserData: (updater: (prev: UserData) => UserData) => void;
  resetDemoData: () => void;
  deleteAccount: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [accounts, setAccounts] = useState<Record<string, StoredUserAccount>>(() => loadAccounts());
  const [sessionId, setSessionId] = useState<string | null>(() => getSavedSessionId());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => setLoading(false), 180);
    return () => clearTimeout(t);
  }, []);

  const currentAccount = sessionId ? accounts[sessionId] ?? null : null;

  const persistAccounts = useCallback((next: Record<string, StoredUserAccount>) => {
    setAccounts(next);
    saveAccounts(next);
  }, []);

  const signIn = useCallback(
    async (email: string, password: string): Promise<{ error?: string }> => {
      const normalized = email.trim().toLowerCase();
      if (!normalized || !password) {
        return { error: 'Please fill in your email and password.' };
      }
      const match = Object.values(accounts).find(
        (acc) => acc.profile.email.toLowerCase() === normalized
      );
      if (!match) {
        return { error: 'That email or password is not right.' };
      }
      if (match.password && match.password !== password) {
        return { error: 'That email or password is not right.' };
      }
      setSavedSessionId(match.profile.id);
      setSessionId(match.profile.id);
      return {};
    },
    [accounts]
  );

  const signInDemo = useCallback(() => {
    const all = loadAccounts();
    setAccounts(all);
    setSavedSessionId('demo-aurora');
    setSessionId('demo-aurora');
  }, []);

  const signUp = useCallback(
    async (name: string, email: string, password: string): Promise<{ error?: string }> => {
      const normalized = email.trim().toLowerCase();
      if (!name.trim()) return { error: 'Please tell us your name.' };
      if (!/^\S+@\S+\.\S+$/.test(normalized)) return { error: 'Please enter a valid email address.' };
      if (password.length < 6) return { error: 'Password must be at least 6 characters.' };

      const exists = Object.values(accounts).some(
        (acc) => acc.profile.email.toLowerCase() === normalized
      );
      if (exists) {
        return { error: 'An account with this email already exists. Try signing in instead.' };
      }

      const id = uid();
      const now = new Date().toISOString();
      const newAccount: StoredUserAccount = {
        profile: {
          id,
          email: normalized,
          display_name: name.trim(),
          partner_email: null,
          avatar_color: '#E8A0B4',
          timezone: deviceTimezone(),
          units: 'metric',
          theme: 'light',
          onboarded: false,
          cycle_enabled: true,
          created_at: now,
          updated_at: now,
        },
        password,
        data: createEmptyUserData(),
      };
      const next = { ...accounts, [id]: newAccount };
      persistAccounts(next);
      setSavedSessionId(id);
      setSessionId(id);
      return {};
    },
    [accounts, persistAccounts]
  );

  const signOut = useCallback(() => {
    setSavedSessionId(null);
    setSessionId(null);
  }, []);

  const updateProfile = useCallback(
    (patch: Partial<Profile>) => {
      if (!sessionId) return;
      setAccounts((prev) => {
        const cur = prev[sessionId];
        if (!cur) return prev;
        const next = {
          ...prev,
          [sessionId]: {
            ...cur,
            profile: { ...cur.profile, ...patch, updated_at: new Date().toISOString() },
          },
        };
        saveAccounts(next);
        return next;
      });
    },
    [sessionId]
  );

  const updateUserData = useCallback(
    (updater: (prevData: UserData) => UserData) => {
      if (!sessionId) return;
      setAccounts((prev) => {
        const cur = prev[sessionId];
        if (!cur) return prev;
        const next = {
          ...prev,
          [sessionId]: {
            ...cur,
            data: updater(cur.data),
          },
        };
        saveAccounts(next);
        return next;
      });
    },
    [sessionId]
  );

  const resetDemoData = useCallback(() => {
    if (!sessionId) return;
    setAccounts((prev) => {
      const cur = prev[sessionId];
      if (!cur) return prev;
      const next = {
        ...prev,
        [sessionId]: {
          ...cur,
          data: createDemoUserData(),
        },
      };
      saveAccounts(next);
      return next;
    });
  }, [sessionId]);

  const deleteAccount = useCallback(() => {
    if (!sessionId) return;
    setAccounts((prev) => {
      const next = { ...prev };
      delete next[sessionId];
      saveAccounts(next);
      return next;
    });
    setSavedSessionId(null);
    setSessionId(null);
  }, [sessionId]);

  return (
    <AuthContext.Provider
      value={{
        profile: currentAccount?.profile ?? null,
        userData: currentAccount?.data ?? null,
        loading,
        signIn,
        signInDemo,
        signUp,
        signOut,
        updateProfile,
        updateUserData,
        resetDemoData,
        deleteAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

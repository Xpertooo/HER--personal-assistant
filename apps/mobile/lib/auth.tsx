import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import * as Linking from 'expo-linking';
import type { Session, User } from '@supabase/supabase-js';
import {
  supabase,
  isSupabaseConfigured,
  supabaseConfigError,
  ExpoSecureStoreAdapter,
} from './supabase';
import { createAuthDeepLinkProcessor } from './authDeepLinks';
import type { ProfileRow, ProfileUpdate } from './database.types';
import { cancelAllHerNotifications } from './notifications/scheduler';
import { deviceTimezone } from './utils';

export interface OnboardingPayload {
  displayName: string;
  avatarColor: string;
  cycleEnabled: boolean;
  notificationsGranted: boolean;
  healthConsentGranted: boolean;
  partnerInviteEnabled: boolean;
  partnerEmail: string;
}

export interface AuthResult {
  error?: string;
  needsEmailConfirmation?: boolean;
}

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: ProfileRow | null;
  loading: boolean;
  profileLoading: boolean;
  profileError: string | null;
  configured: boolean;
  configError: string | null;
  inPasswordRecovery: boolean;
  deepLinkError: string | null;
  deepLinkNotice: string | null;
  clearDeepLinkFeedback: () => void;
  clearPasswordRecovery: () => void;
  signIn: (email: string, password: string) => Promise<AuthResult>;
  signUp: (name: string, email: string, password: string) => Promise<AuthResult>;
  resendConfirmation: (email: string) => Promise<AuthResult>;
  signOut: () => Promise<void>;
  sendPasswordRecovery: (email: string) => Promise<AuthResult>;
  verifyRecoveryToken: (
    email: string,
    token: string,
    newPassword: string
  ) => Promise<AuthResult>;
  updatePassword: (newPassword: string) => Promise<AuthResult>;
  refreshProfile: () => Promise<void>;
  updateProfile: (patch: ProfileUpdate) => Promise<{ error?: string }>;
  completeOnboarding: (payload: OnboardingPayload) => Promise<{ error?: string }>;
  deleteAccount: () => Promise<{ error?: string }>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function mapAuthError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const lower = msg.toLowerCase();
  if (lower.includes('network') || lower.includes('fetch') || lower.includes('failed to fetch')) {
    return 'Unable to reach the server. Check your internet connection and try again.';
  }
  if (lower.includes('invalid login credentials')) {
    return 'Incorrect email or password.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Please confirm your email address using the link we sent you before signing in.';
  }
  if (lower.includes('already registered') || lower.includes('user already exists')) {
    return 'An account with this email already exists. Try signing in instead.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Too many attempts right now. Please wait a moment and try again.';
  }
  return msg || 'Authentication failed. Please try again.';
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [inPasswordRecovery, setInPasswordRecovery] = useState(false);
  const [deepLinkError, setDeepLinkError] = useState<string | null>(null);
  const [deepLinkNotice, setDeepLinkNotice] = useState<string | null>(null);
  const recoveryPendingRef = useRef(false);

  const loadOrBootstrapProfile = useCallback(async (activeUser: User) => {
    if (!supabase) return;
    setProfileLoading(true);
    setProfileError(null);
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', activeUser.id)
        .maybeSingle();

      if (error) {
        setProfileError(mapAuthError(error));
        return;
      }

      if (data) {
        setProfile(data as ProfileRow);
        return;
      }

      // If handle_new_user trigger wasn't installed yet, bootstrap the owner row safely
      const metaName =
        typeof activeUser.user_metadata?.display_name === 'string'
          ? activeUser.user_metadata.display_name.trim()
          : '';
      const { data: inserted, error: insertErr } = await supabase
        .from('profiles')
        .insert({
          id: activeUser.id,
          display_name: metaName || 'Beautiful',
          timezone: deviceTimezone(),
        })
        .select('*')
        .single();

      if (insertErr) {
        setProfileError(mapAuthError(insertErr));
        return;
      }
      setProfile(inserted as ProfileRow);
    } catch (err) {
      setProfileError(mapAuthError(err));
    } finally {
      setProfileLoading(false);
    }
  }, []);

  const deepLinkProcessorRef = useRef<ReturnType<typeof createAuthDeepLinkProcessor> | null>(null);
  if (!deepLinkProcessorRef.current) {
    deepLinkProcessorRef.current = createAuthDeepLinkProcessor({
      exchangeCodeForSession: async (code) => {
        if (!supabase) return { error: { message: 'Supabase is not configured.' } };
        return supabase.auth.exchangeCodeForSession(code);
      },
      setSession: async (tokens) => {
        if (!supabase) return { error: { message: 'Supabase is not configured.' } };
        return supabase.auth.setSession(tokens);
      },
      verifyOtp: async (params) => {
        if (!supabase) return { error: { message: 'Supabase is not configured.' } };
        return supabase.auth.verifyOtp(params);
      },
      onRecoveryPending: () => {
        recoveryPendingRef.current = true;
        setDeepLinkError(null);
        setDeepLinkNotice(null);
        setInPasswordRecovery(true);
      },
      onRecoveryReady: () => {
        recoveryPendingRef.current = false;
        setDeepLinkError(null);
        setDeepLinkNotice('Recovery link verified. Choose a new password below.');
        setInPasswordRecovery(true);
      },
      onSignupConfirmed: (message) => {
        recoveryPendingRef.current = false;
        setDeepLinkError(null);
        setDeepLinkNotice(message);
      },
      onError: (message, _isRecovery) => {
        if (recoveryPendingRef.current) {
          recoveryPendingRef.current = false;
          setInPasswordRecovery(false);
        }
        setDeepLinkNotice(null);
        setDeepLinkError(message);
      },
    });
  }

  const handleAuthDeepLink = useCallback(async (url: string | null) => {
    if (!url || !supabase || !deepLinkProcessorRef.current) return;
    await deepLinkProcessorRef.current.processUrl(url);
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setLoading(false);
      return;
    }

    let mounted = true;

    const restoreSession = supabase.auth
      .getSession()
      .then(async ({ data, error }) => {
        if (!mounted) return;
        if (error) {
          const envUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
          if (envUrl) {
            try {
              const ref = new URL(envUrl).hostname.split('.')[0];
              await ExpoSecureStoreAdapter.removeItem(`sb-${ref}-auth-token`);
            } catch {
              // Ignore URL parsing errors
            }
          }
          setSession(null);
          setProfile(null);
          return;
        }
        setSession(data.session ?? null);
        if (data.session?.user) {
          await loadOrBootstrapProfile(data.session.user);
        }
      })
      .catch(() => {});

    const processInitialUrl = Linking.getInitialURL()
      .then(handleAuthDeepLink)
      .catch(() => {});

    Promise.all([restoreSession, processInitialUrl]).finally(() => {
      if (mounted) setLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession ?? null);

      if (event === 'PASSWORD_RECOVERY') {
        recoveryPendingRef.current = false;
        setInPasswordRecovery(true);
      }

      if (event === 'SIGNED_OUT' || !nextSession?.user) {
        setProfile(null);
        setProfileError(null);
        if (event === 'SIGNED_OUT' || !recoveryPendingRef.current) {
          setInPasswordRecovery(false);
        }
        return;
      }

      // Defer DB call outside the synchronous auth listener callback
      setTimeout(() => {
        if (mounted && nextSession.user) {
          loadOrBootstrapProfile(nextSession.user);
        }
      }, 0);
    });

    const linkSub = Linking.addEventListener('url', ({ url }) => {
      handleAuthDeepLink(url).catch(() => {});
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
      linkSub.remove();
    };
  }, [loadOrBootstrapProfile, handleAuthDeepLink]);

  const signIn = useCallback(async (email: string, password: string): Promise<AuthResult> => {
    if (!supabase) {
      return { error: supabaseConfigError ?? 'Supabase is not configured.' };
    }
    const normalized = email.trim().toLowerCase();
    if (!EMAIL_RE.test(normalized)) {
      return { error: 'Please enter a valid email address.' };
    }
    if (!password) {
      return { error: 'Please enter your password.' };
    }

    const { error } = await supabase.auth.signInWithPassword({
      email: normalized,
      password,
    });
    if (error) {
      const lower = (error.message ?? '').toLowerCase();
      return {
        error: mapAuthError(error),
        needsEmailConfirmation: lower.includes('email not confirmed'),
      };
    }
    return {};
  }, []);

  const signUp = useCallback(
    async (name: string, email: string, password: string): Promise<AuthResult> => {
      if (!supabase) {
        return { error: supabaseConfigError ?? 'Supabase is not configured.' };
      }
      const trimmedName = name.trim();
      const normalized = email.trim().toLowerCase();

      if (!trimmedName) {
        return { error: 'Please enter your name.' };
      }
      if (!EMAIL_RE.test(normalized)) {
        return { error: 'Please enter a valid email address.' };
      }
      if (password.length < 8) {
        return { error: 'Password must be at least 8 characters long.' };
      }

      const { data, error } = await supabase.auth.signUp({
        email: normalized,
        password,
        options: {
          data: { display_name: trimmedName },
          emailRedirectTo: Linking.createURL('/(auth)/sign-in'),
        },
      });

      if (error) {
        return { error: mapAuthError(error) };
      }

      // If email confirmation is enabled on the project, session is null until verified
      if (!data.session) {
        return { needsEmailConfirmation: true };
      }
      return {};
    },
    []
  );

  const resendConfirmation = useCallback(async (email: string): Promise<AuthResult> => {
    if (!supabase) {
      return { error: supabaseConfigError ?? 'Supabase is not configured.' };
    }
    const normalized = email.trim().toLowerCase();
    if (!EMAIL_RE.test(normalized)) {
      return { error: 'Please enter a valid email address.' };
    }
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: normalized,
      options: {
        emailRedirectTo: Linking.createURL('/(auth)/sign-in'),
      },
    });
    if (error) {
      return { error: mapAuthError(error) };
    }
    return { needsEmailConfirmation: true };
  }, []);

  const signOut = useCallback(async () => {
    setProfile(null);
    setProfileError(null);
    setInPasswordRecovery(false);
    await cancelAllHerNotifications().catch(() => {});
    if (supabase) {
      await supabase.auth.signOut().catch(() => {});
    }
    setSession(null);
  }, []);

  const sendPasswordRecovery = useCallback(async (email: string): Promise<AuthResult> => {
    if (!supabase) {
      return { error: supabaseConfigError ?? 'Supabase is not configured.' };
    }
    const normalized = email.trim().toLowerCase();
    if (!EMAIL_RE.test(normalized)) {
      return { error: 'Please enter a valid email address.' };
    }
    const { error } = await supabase.auth.resetPasswordForEmail(normalized, {
      redirectTo: Linking.createURL('/(auth)/forgot-password'),
    });
    if (error) {
      return { error: mapAuthError(error) };
    }
    return {};
  }, []);

  const verifyRecoveryToken = useCallback(
    async (email: string, token: string, newPassword: string): Promise<AuthResult> => {
      if (!supabase) {
        return { error: supabaseConfigError ?? 'Supabase is not configured.' };
      }
      const normalized = email.trim().toLowerCase();
      if (!EMAIL_RE.test(normalized)) {
        return { error: 'Please enter your account email address.' };
      }
      if (!token.trim()) {
        return { error: 'Please enter the recovery code from your email.' };
      }
      if (newPassword.length < 8) {
        return { error: 'New password must be at least 8 characters long.' };
      }

      const { error: verifyErr } = await supabase.auth.verifyOtp({
        email: normalized,
        token: token.trim(),
        type: 'recovery',
      });
      if (verifyErr) {
        return { error: mapAuthError(verifyErr) };
      }

      const { error: updateErr } = await supabase.auth.updateUser({ password: newPassword });
      if (updateErr) {
        return { error: mapAuthError(updateErr) };
      }
      setInPasswordRecovery(false);
      return {};
    },
    []
  );

  const updatePassword = useCallback(async (newPassword: string): Promise<AuthResult> => {
    if (!supabase) {
      return { error: supabaseConfigError ?? 'Supabase is not configured.' };
    }
    if (newPassword.length < 8) {
      return { error: 'New password must be at least 8 characters long.' };
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      return { error: mapAuthError(error) };
    }
    setInPasswordRecovery(false);
    return {};
  }, []);

  const refreshProfile = useCallback(async () => {
    if (session?.user) {
      await loadOrBootstrapProfile(session.user);
    }
  }, [session, loadOrBootstrapProfile]);

  const updateProfile = useCallback(
    async (patch: ProfileUpdate): Promise<{ error?: string }> => {
      if (!supabase || !session?.user) {
        return { error: 'You must be signed in to update your profile.' };
      }
      const { data, error } = await supabase
        .from('profiles')
        .update(patch)
        .eq('id', session.user.id)
        .select('*')
        .single();

      if (error) {
        return { error: mapAuthError(error) };
      }
      setProfile(data as ProfileRow);
      return {};
    },
    [session]
  );

  const completeOnboarding = useCallback(
    async (payload: OnboardingPayload): Promise<{ error?: string }> => {
      if (!supabase || !session?.user) {
        return { error: 'You must be signed in to complete setup.' };
      }
      if (!payload.healthConsentGranted) {
        return {
          error:
            'HER. needs your explicit consent to store private health entries. Nothing is ever shared without your permission.',
        };
      }

      const uid = session.user.id;
      const normalizedPartner = payload.partnerEmail.trim().toLowerCase();
      const hasPartnerInvite = payload.partnerInviteEnabled && EMAIL_RE.test(normalizedPartner);

      if (payload.partnerInviteEnabled && !EMAIL_RE.test(normalizedPartner)) {
        return { error: 'Please enter a valid email address for your partner, or toggle invite off.' };
      }
      if (hasPartnerInvite && session.user.email?.toLowerCase() === normalizedPartner) {
        return { error: 'You cannot invite your own email address as your partner.' };
      }

      const now = new Date().toISOString();

      // 1. Persist explicit consent records
      const consentRows = [
        { user_id: uid, kind: 'health_tracking', granted: payload.healthConsentGranted, granted_at: now },
        { user_id: uid, kind: 'notifications', granted: payload.notificationsGranted, granted_at: now },
        { user_id: uid, kind: 'partner_share', granted: hasPartnerInvite, granted_at: now },
      ];
      const { error: consentErr } = await supabase
        .from('consents')
        .upsert(consentRows, { onConflict: 'user_id,kind' });
      if (consentErr) {
        return { error: mapAuthError(consentErr) };
      }

      // 2. Persist initial notification category preferences
      const categories = ['hydration', 'medications', 'cycle', 'skincare', 'sleep', 'fitness'];
      const notifRows = categories.map((category) => ({
        user_id: uid,
        category,
        enabled: payload.notificationsGranted,
      }));
      const { error: notifErr } = await supabase
        .from('notification_prefs')
        .upsert(notifRows, { onConflict: 'user_id,category' });
      if (notifErr) {
        return { error: mapAuthError(notifErr) };
      }

      // 3. Create pending partner invite if consented
      if (hasPartnerInvite) {
        const { error: linkErr } = await supabase.from('partner_links').upsert(
          {
            user_id: uid,
            partner_email: normalizedPartner,
            status: 'pending',
            share_love_content: true,
            invited_by_consent_at: now,
          },
          { onConflict: 'user_id,partner_email' }
        );
        if (linkErr) {
          return { error: mapAuthError(linkErr) };
        }
      }

      // 4. Mark profile onboarded
      const { data: updatedProfile, error: profErr } = await supabase
        .from('profiles')
        .update({
          display_name: payload.displayName.trim() || 'Beautiful',
          avatar_color: payload.avatarColor,
          cycle_enabled: payload.cycleEnabled,
          partner_email: hasPartnerInvite ? normalizedPartner : null,
          timezone: deviceTimezone(),
          onboarded: true,
        })
        .eq('id', uid)
        .select('*')
        .single();

      if (profErr) {
        return { error: mapAuthError(profErr) };
      }

      setProfile(updatedProfile as ProfileRow);
      return {};
    },
    [session]
  );

  const deleteAccount = useCallback(async (): Promise<{ error?: string }> => {
    if (!supabase || !session?.user) {
      return { error: 'You must be signed in to delete your account.' };
    }

    const { error } = await supabase.rpc('delete_my_account');
    if (error) {
      return { error: mapAuthError(error) };
    }

    await cancelAllHerNotifications().catch(() => {});
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    // Best-effort clear of any leftover storage key if Supabase uses default storage key
    const envUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
    if (envUrl) {
      try {
        const ref = new URL(envUrl).hostname.split('.')[0];
        await ExpoSecureStoreAdapter.removeItem(`sb-${ref}-auth-token`);
      } catch {
        // Ignore URL parsing errors
      }
    }
    setProfile(null);
    setSession(null);
    setInPasswordRecovery(false);
    return {};
  }, [session]);

  const clearDeepLinkFeedback = useCallback(() => {
    setDeepLinkError(null);
    setDeepLinkNotice(null);
  }, []);

  const clearPasswordRecovery = useCallback(() => {
    recoveryPendingRef.current = false;
    setInPasswordRecovery(false);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        profile,
        loading,
        profileLoading,
        profileError,
        configured: isSupabaseConfigured,
        configError: supabaseConfigError,
        inPasswordRecovery,
        deepLinkError,
        deepLinkNotice,
        clearDeepLinkFeedback,
        clearPasswordRecovery,
        signIn,
        signUp,
        resendConfirmation,
        signOut,
        sendPasswordRecovery,
        verifyRecoveryToken,
        updatePassword,
        refreshProfile,
        updateProfile,
        completeOnboarding,
        deleteAccount,
      }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

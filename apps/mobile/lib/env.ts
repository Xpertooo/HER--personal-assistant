import Constants from 'expo-constants';

export interface SupabaseEnvConfig {
  url: string | null;
  publishableKey: string | null;
  configured: boolean;
  configError: string | null;
}

function decodeJwtRole(token: string): string | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const jsonStr =
      typeof atob === 'function'
        ? atob(padded)
        : Buffer.from(padded, 'base64').toString('utf8');
    const payload = JSON.parse(jsonStr) as { role?: string };
    return typeof payload.role === 'string' ? payload.role : null;
  } catch {
    return null;
  }
}

function isValidSupabaseUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || (parsed.protocol === 'http:' && parsed.hostname === 'localhost');
  } catch {
    return false;
  }
}

export function getSupabaseEnv(): SupabaseEnvConfig {
  const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, unknown>;

  const rawUrl = (
    process.env.EXPO_PUBLIC_SUPABASE_URL ??
    (typeof extra.supabaseUrl === 'string' ? extra.supabaseUrl : '')
  ).trim();

  const rawKey = (
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ??
    (typeof extra.supabasePublishableKey === 'string' ? extra.supabasePublishableKey : '')
  ).trim();

  if (
    !rawUrl ||
    !rawKey ||
    rawUrl.includes('your-project-ref') ||
    rawKey.includes('your-supabase-publishable-key')
  ) {
    return {
      url: null,
      publishableKey: null,
      configured: false,
      configError:
        'Supabase project URL and publishable key are not configured yet. Copy apps/mobile/.env.example to apps/mobile/.env and set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY.',
    };
  }

  if (rawUrl.includes('supabase.com/dashboard')) {
    return {
      url: null,
      publishableKey: null,
      configured: false,
      configError:
        'EXPO_PUBLIC_SUPABASE_URL must be your Supabase Project API URL (https://<project-ref>.supabase.co), not the supabase.com/dashboard URL.',
    };
  }

  if (!isValidSupabaseUrl(rawUrl)) {
    return {
      url: null,
      publishableKey: null,
      configured: false,
      configError: 'EXPO_PUBLIC_SUPABASE_URL must be a valid https:// URL.',
    };
  }

  // Guard against accidental service_role key exposure in a client bundle
  if (rawKey.startsWith('sb_secret_') || decodeJwtRole(rawKey) === 'service_role') {
    return {
      url: null,
      publishableKey: null,
      configured: false,
      configError:
        'Refusing to initialize: a service_role or secret key was provided instead of a public publishable/anon key.',
    };
  }

  return {
    url: rawUrl,
    publishableKey: rawKey,
    configured: true,
    configError: null,
  };
}

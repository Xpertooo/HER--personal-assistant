import 'react-native-url-polyfill/auto';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseEnv } from './env';

/**
 * expo-secure-store enforces a 2048-byte limit per entry on Android and iOS.
 * Supabase auth sessions (JWT + refresh token + user JSON) commonly exceed 2KB,
 * so we transparently chunk values across indexed SecureStore keys with a count header.
 */
const CHUNK_SIZE = 1800;
const CHUNK_COUNT_SUFFIX = '__chunks';

function sanitizeKey(key: string): string {
  // SecureStore keys may only contain alphanumeric characters, ".", "-", and "_"
  return key.replace(/[^a-zA-Z0-9._-]/g, '_');
}

export const ExpoSecureStoreAdapter = {
  async getItem(key: string): Promise<string | null> {
    if (Platform.OS === 'web') {
      return null;
    }
    const baseKey = sanitizeKey(key);
    const countRaw = await SecureStore.getItemAsync(`${baseKey}${CHUNK_COUNT_SUFFIX}`);
    if (!countRaw) {
      return SecureStore.getItemAsync(baseKey);
    }
    const count = Number.parseInt(countRaw, 10);
    if (!Number.isFinite(count) || count <= 0) {
      return null;
    }
    const parts: string[] = [];
    for (let i = 0; i < count; i++) {
      const chunk = await SecureStore.getItemAsync(`${baseKey}__${i}`);
      if (chunk === null) {
        return null;
      }
      parts.push(chunk);
    }
    return parts.join('');
  },

  async setItem(key: string, value: string): Promise<void> {
    if (Platform.OS === 'web') {
      return;
    }
    const baseKey = sanitizeKey(key);
    await ExpoSecureStoreAdapter.removeItem(key);

    if (value.length <= CHUNK_SIZE) {
      await SecureStore.setItemAsync(baseKey, value);
      return;
    }

    const totalChunks = Math.ceil(value.length / CHUNK_SIZE);
    for (let i = 0; i < totalChunks; i++) {
      const slice = value.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
      await SecureStore.setItemAsync(`${baseKey}__${i}`, slice);
    }
    await SecureStore.setItemAsync(`${baseKey}${CHUNK_COUNT_SUFFIX}`, String(totalChunks));
  },

  async removeItem(key: string): Promise<void> {
    if (Platform.OS === 'web') {
      return;
    }
    const baseKey = sanitizeKey(key);
    const countRaw = await SecureStore.getItemAsync(`${baseKey}${CHUNK_COUNT_SUFFIX}`);
    if (countRaw) {
      const count = Number.parseInt(countRaw, 10);
      if (Number.isFinite(count) && count > 0) {
        for (let i = 0; i < count; i++) {
          await SecureStore.deleteItemAsync(`${baseKey}__${i}`).catch(() => {});
        }
      }
      await SecureStore.deleteItemAsync(`${baseKey}${CHUNK_COUNT_SUFFIX}`).catch(() => {});
    }
    await SecureStore.deleteItemAsync(baseKey).catch(() => {});
  },
};

const env = getSupabaseEnv();

let _client: SupabaseClient | null = null;

if (env.configured && env.url && env.publishableKey) {
  _client = createClient(env.url, env.publishableKey, {
    auth: {
      storage: ExpoSecureStoreAdapter,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
  });
}

export const isSupabaseConfigured = env.configured;
export const supabaseConfigError = env.configError;

export function getSupabaseClient(): SupabaseClient {
  if (!_client) {
    throw new Error(
      env.configError ??
        'Supabase is not configured. Provide EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY.'
    );
  }
  return _client;
}

export const supabase = _client;

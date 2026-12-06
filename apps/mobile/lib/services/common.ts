import { getSupabaseClient } from '@/lib/supabase';
import type { SupabaseClient } from '@supabase/supabase-js';

export interface ServiceResult<T> {
  data: T | null;
  error: string | null;
}

export async function requireAuthedContext(): Promise<{
  client: SupabaseClient;
  userId: string;
  email: string | null;
}> {
  const client = getSupabaseClient();
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) {
    throw new Error('Please sign in to access your private HER. data.');
  }
  return {
    client,
    userId: data.user.id,
    email: data.user.email?.toLowerCase() ?? null,
  };
}

export function formatDbError(err: unknown): string {
  let msg: string;
  if (err instanceof Error) {
    msg = err.message;
  } else if (
    typeof err === 'object' &&
    err !== null &&
    'message' in err &&
    typeof (err as { message?: unknown }).message === 'string'
  ) {
    msg = (err as { message: string }).message;
  } else {
    msg = String(err ?? 'Unknown error');
  }
  const lower = msg.toLowerCase();
  if (lower.includes('network') || lower.includes('fetch') || lower.includes('failed to fetch')) {
    return 'You appear to be offline or the server is unreachable. Please try again.';
  }
  if (lower.includes('row-level security') || lower.includes('permission denied')) {
    return 'You do not have permission to access or modify that record.';
  }
  if (lower.includes('cannot_invite_self')) {
    return 'You cannot invite your own email address as your partner.';
  }
  if (lower.includes('invalid_partner_email')) {
    return 'Please enter a valid partner email address.';
  }
  if (lower.includes('sharing_disabled')) {
    return 'Love space sharing is currently turned off by the account owner.';
  }
  if (lower.includes('not_linked') || lower.includes('invite_not_found')) {
    return 'No active or pending partner invitation was found.';
  }
  return msg;
}

export function isSafeHttpUrl(raw: string | null | undefined): boolean {
  if (!raw || !raw.trim()) return true;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

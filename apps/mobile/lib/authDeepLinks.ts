export type SupportedOtpType = 'recovery' | 'signup' | 'email';

export type ParsedAuthDeepLink =
  | { kind: 'ignored' }
  | { kind: 'malformed'; isRecovery: boolean; error: string }
  | {
      kind: 'error_param';
      isRecovery: boolean;
      errorCode: string;
      errorDescription: string;
      dedupeKey: string;
    }
  | {
      kind: 'pkce_code';
      code: string;
      isRecovery: boolean;
      dedupeKey: string;
    }
  | {
      kind: 'implicit_tokens';
      accessToken: string;
      refreshToken: string;
      isRecovery: boolean;
      dedupeKey: string;
    }
  | {
      kind: 'otp_hash';
      tokenHash: string;
      otpType: SupportedOtpType;
      isRecovery: boolean;
      dedupeKey: string;
    };

export interface AuthDeepLinkResult {
  status: 'ignored' | 'duplicate' | 'error' | 'signup_confirmed' | 'recovery_ready';
  message?: string;
}

export interface AuthDeepLinkDeps {
  exchangeCodeForSession: (code: string) => Promise<{ error: { message?: string } | null }>;
  setSession: (tokens: {
    access_token: string;
    refresh_token: string;
  }) => Promise<{ error: { message?: string } | null }>;
  verifyOtp: (params: {
    token_hash: string;
    type: SupportedOtpType;
  }) => Promise<{ error: { message?: string } | null }>;
  onRecoveryPending?: () => void;
  onRecoveryReady: () => void;
  onSignupConfirmed: (message: string) => void;
  onError: (message: string, isRecovery: boolean) => void;
}

const VALID_SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*$/;
const BLOCKED_SCHEMES = new Set(['javascript', 'data', 'vbscript', 'file']);
const SUPPORTED_OTP_TYPES = new Set<SupportedOtpType>(['recovery', 'signup', 'email']);

function extractRawParams(rawUrl: string): Record<string, string> {
  const result: Record<string, string> = {};
  const queryStart = rawUrl.indexOf('?');
  const hashStart = rawUrl.indexOf('#');

  const segments: string[] = [];
  if (queryStart >= 0) {
    const end = hashStart > queryStart ? hashStart : rawUrl.length;
    segments.push(rawUrl.slice(queryStart + 1, end));
  }
  if (hashStart >= 0) {
    segments.push(rawUrl.slice(hashStart + 1));
  }

  for (const seg of segments) {
    const params = new URLSearchParams(seg);
    params.forEach((value, key) => {
      result[key] = value;
    });
  }
  return result;
}

function extractNormalizedPath(rawUrl: string): string {
  const withoutScheme = rawUrl.replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//, '');
  const beforeParams = withoutScheme.split(/[?#]/)[0] ?? '';
  return beforeParams.toLowerCase();
}

export function mapDeepLinkErrorMessage(rawMessage: string, errorCode = ''): string {
  const combined = `${errorCode} ${rawMessage}`.toLowerCase();
  if (
    combined.includes('network') ||
    combined.includes('fetch') ||
    combined.includes('offline')
  ) {
    return 'Unable to verify this link right now. Check your internet connection and try again.';
  }
  if (combined.includes('expired') || combined.includes('otp_expired')) {
    return 'This email link has expired. Please request a new link or use your 6-digit recovery code.';
  }
  if (
    combined.includes('code verifier') ||
    combined.includes('pkce') ||
    combined.includes('invalid_grant') ||
    combined.includes('already used')
  ) {
    return 'This email link is invalid, already used, or was opened on a different device. Please request a new link or use your 6-digit recovery code.';
  }
  if (combined.includes('access_denied') || combined.includes('invalid')) {
    return 'This email link is invalid or no longer active. Please request a new one.';
  }
  return rawMessage.trim() || 'Unable to verify authentication link. Please request a new email.';
}

export function parseAuthDeepLink(rawUrl: unknown): ParsedAuthDeepLink {
  if (typeof rawUrl !== 'string') {
    return { kind: 'ignored' };
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { kind: 'ignored' };
  }

  if (/\s/.test(trimmed)) {
    return {
      kind: 'malformed',
      isRecovery: false,
      error: 'This authentication link appears malformed. Please request a new email.',
    };
  }

  const schemeSep = trimmed.indexOf('://');
  if (schemeSep <= 0) {
    return {
      kind: 'malformed',
      isRecovery: false,
      error: 'This authentication link is malformed. Please request a new email.',
    };
  }

  const scheme = trimmed.slice(0, schemeSep).toLowerCase();
  if (!VALID_SCHEME_RE.test(scheme) || BLOCKED_SCHEMES.has(scheme)) {
    return {
      kind: 'malformed',
      isRecovery: false,
      error: 'Unsupported authentication link format.',
    };
  }

  let params: Record<string, string>;
  try {
    params = extractRawParams(trimmed);
  } catch {
    return {
      kind: 'malformed',
      isRecovery: false,
      error: 'This authentication link could not be read. Please request a new email.',
    };
  }

  const path = extractNormalizedPath(trimmed);
  const isRecovery =
    params.type === 'recovery' ||
    params.flow === 'recovery' ||
    /(^|\/)forgot-password(\/|$)/.test(path);

  if (
    'error' in params ||
    'error_code' in params ||
    'error_description' in params
  ) {
    return {
      kind: 'error_param',
      isRecovery,
      errorCode: params.error_code ?? params.error ?? '',
      errorDescription: params.error_description ?? '',
      dedupeKey: `error:${trimmed}`,
    };
  }

  if ('code' in params) {
    const code = params.code.trim();
    if (!code) {
      return {
        kind: 'malformed',
        isRecovery,
        error: 'This verification link is missing its security code. Please request a new email.',
      };
    }
    return {
      kind: 'pkce_code',
      code,
      isRecovery,
      dedupeKey: `code:${code}`,
    };
  }

  if ('access_token' in params || 'refresh_token' in params) {
    const accessToken = (params.access_token ?? '').trim();
    const refreshToken = (params.refresh_token ?? '').trim();
    if (!accessToken || !refreshToken) {
      return {
        kind: 'malformed',
        isRecovery,
        error: 'This authentication link is incomplete. Please request a new email.',
      };
    }
    return {
      kind: 'implicit_tokens',
      accessToken,
      refreshToken,
      isRecovery,
      dedupeKey: `tokens:${accessToken}`,
    };
  }

  if ('token_hash' in params) {
    const tokenHash = params.token_hash.trim();
    const otpType = (params.type ?? '').trim().toLowerCase() as SupportedOtpType;
    if (!tokenHash || !SUPPORTED_OTP_TYPES.has(otpType)) {
      return {
        kind: 'malformed',
        isRecovery,
        error: 'This verification link is invalid or unsupported. Please request a new email.',
      };
    }
    return {
      kind: 'otp_hash',
      tokenHash,
      otpType,
      isRecovery: isRecovery || otpType === 'recovery',
      dedupeKey: `otp:${otpType}:${tokenHash}`,
    };
  }

  return { kind: 'ignored' };
}

/**
 * Stateful deep-link processor that guarantees duplicate link deliveries
 * (including cold-start `getInitialURL` + running `url` event overlap)
 * never execute `exchangeCodeForSession` more than once.
 */
export function createAuthDeepLinkProcessor(deps: AuthDeepLinkDeps) {
  const inFlightKeys = new Set<string>();
  const handledKeys = new Set<string>();

  async function processUrl(rawUrl: unknown): Promise<AuthDeepLinkResult> {
    const parsed = parseAuthDeepLink(rawUrl);

    if (parsed.kind === 'ignored') {
      return { status: 'ignored' };
    }

    if (parsed.kind === 'malformed') {
      deps.onError(parsed.error, parsed.isRecovery);
      return { status: 'error', message: parsed.error };
    }

    if (inFlightKeys.has(parsed.dedupeKey) || handledKeys.has(parsed.dedupeKey)) {
      return { status: 'duplicate' };
    }

    inFlightKeys.add(parsed.dedupeKey);
    try {
      if (parsed.kind === 'error_param') {
        const msg = mapDeepLinkErrorMessage(parsed.errorDescription, parsed.errorCode);
        handledKeys.add(parsed.dedupeKey);
        deps.onError(msg, parsed.isRecovery);
        return { status: 'error', message: msg };
      }

      if (parsed.isRecovery) {
        deps.onRecoveryPending?.();
      }

      if (parsed.kind === 'pkce_code') {
        const { error } = await deps.exchangeCodeForSession(parsed.code);
        handledKeys.add(parsed.dedupeKey);
        if (error) {
          const msg = mapDeepLinkErrorMessage(error.message ?? '');
          deps.onError(msg, parsed.isRecovery);
          return { status: 'error', message: msg };
        }
        if (parsed.isRecovery) {
          deps.onRecoveryReady();
          return { status: 'recovery_ready' };
        }
        const okMsg = 'Your email is confirmed and you are signed in.';
        deps.onSignupConfirmed(okMsg);
        return { status: 'signup_confirmed', message: okMsg };
      }

      if (parsed.kind === 'implicit_tokens') {
        const { error } = await deps.setSession({
          access_token: parsed.accessToken,
          refresh_token: parsed.refreshToken,
        });
        handledKeys.add(parsed.dedupeKey);
        if (error) {
          const msg = mapDeepLinkErrorMessage(error.message ?? '');
          deps.onError(msg, parsed.isRecovery);
          return { status: 'error', message: msg };
        }
        if (parsed.isRecovery) {
          deps.onRecoveryReady();
          return { status: 'recovery_ready' };
        }
        const okMsg = 'Your email is confirmed and you are signed in.';
        deps.onSignupConfirmed(okMsg);
        return { status: 'signup_confirmed', message: okMsg };
      }

      const { error } = await deps.verifyOtp({
        token_hash: parsed.tokenHash,
        type: parsed.otpType,
      });
      handledKeys.add(parsed.dedupeKey);
      if (error) {
        const msg = mapDeepLinkErrorMessage(error.message ?? '');
        deps.onError(msg, parsed.isRecovery);
        return { status: 'error', message: msg };
      }
      if (parsed.isRecovery) {
        deps.onRecoveryReady();
        return { status: 'recovery_ready' };
      }
      const okMsg = 'Your email is confirmed and you are signed in.';
      deps.onSignupConfirmed(okMsg);
      return { status: 'signup_confirmed', message: okMsg };
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err ?? '');
      const msg = mapDeepLinkErrorMessage(raw);
      deps.onError(msg, parsed.isRecovery);
      return { status: 'error', message: msg };
    } finally {
      inFlightKeys.delete(parsed.dedupeKey);
    }
  }

  return { processUrl };
}

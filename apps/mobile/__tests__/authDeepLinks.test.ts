import { describe, expect, it, vi } from 'vitest';
import {
  createAuthDeepLinkProcessor,
  mapDeepLinkErrorMessage,
  parseAuthDeepLink,
  type AuthDeepLinkDeps,
} from '@/lib/authDeepLinks';

function makeDeps(overrides: Partial<AuthDeepLinkDeps> = {}) {
  const events: string[] = [];
  const deps: AuthDeepLinkDeps = {
    exchangeCodeForSession: vi.fn(async () => ({ error: null })),
    setSession: vi.fn(async () => ({ error: null })),
    verifyOtp: vi.fn(async () => ({ error: null })),
    onRecoveryPending: vi.fn(() => {
      events.push('recovery_pending');
    }),
    onRecoveryReady: vi.fn(() => {
      events.push('recovery_ready');
    }),
    onSignupConfirmed: vi.fn((msg) => {
      events.push(`signup_confirmed:${msg}`);
    }),
    onError: vi.fn((msg, isRecovery) => {
      events.push(`error:${isRecovery ? 'recovery' : 'auth'}:${msg}`);
    }),
    ...overrides,
  };
  return { deps, events };
}

describe('parseAuthDeepLink', () => {
  it('parses signup PKCE confirmation URLs', () => {
    const parsed = parseAuthDeepLink('herapp://(auth)/sign-in?code=pkce-signup-123');
    expect(parsed).toEqual({
      kind: 'pkce_code',
      code: 'pkce-signup-123',
      isRecovery: false,
      dedupeKey: 'code:pkce-signup-123',
    });
  });

  it('parses password recovery PKCE URLs across custom scheme and Expo dev URLs', () => {
    expect(parseAuthDeepLink('herapp://(auth)/forgot-password?code=rec-1')).toEqual({
      kind: 'pkce_code',
      code: 'rec-1',
      isRecovery: true,
      dedupeKey: 'code:rec-1',
    });

    expect(
      parseAuthDeepLink('exp://127.0.0.1:8081/--/(auth)/forgot-password?code=rec-2')
    ).toEqual({
      kind: 'pkce_code',
      code: 'rec-2',
      isRecovery: true,
      dedupeKey: 'code:rec-2',
    });

    expect(parseAuthDeepLink('herapp://auth-callback?code=rec-3&type=recovery')).toEqual({
      kind: 'pkce_code',
      code: 'rec-3',
      isRecovery: true,
      dedupeKey: 'code:rec-3',
    });
  });

  it('rejects malformed URLs, blocked schemes, missing codes, and partial tokens safely', () => {
    expect(parseAuthDeepLink('not-a-url')).toMatchObject({ kind: 'malformed' });
    expect(parseAuthDeepLink('javascript://alert(1)?code=123')).toMatchObject({
      kind: 'malformed',
    });
    expect(parseAuthDeepLink('herapp://(auth)/forgot-password?code=has space')).toMatchObject({
      kind: 'malformed',
    });
    expect(parseAuthDeepLink('herapp://(auth)/sign-in?code=')).toMatchObject({
      kind: 'malformed',
      isRecovery: false,
    });
    expect(parseAuthDeepLink('herapp://(auth)/forgot-password?access_token=only-one')).toMatchObject({
      kind: 'malformed',
      isRecovery: true,
    });
    expect(parseAuthDeepLink('herapp://(auth)/sign-in?token_hash=abc&type=unknown')).toMatchObject({
      kind: 'malformed',
    });
  });

  it('ignores non-auth deep links cleanly', () => {
    expect(parseAuthDeepLink('herapp://(tabs)/love')).toEqual({ kind: 'ignored' });
    expect(parseAuthDeepLink('')).toEqual({ kind: 'ignored' });
    expect(parseAuthDeepLink(null)).toEqual({ kind: 'ignored' });
  });
});

describe('createAuthDeepLinkProcessor', () => {
  it('exchanges PKCE code once for signup confirmation without entering recovery mode', async () => {
    const { deps, events } = makeDeps();
    const processor = createAuthDeepLinkProcessor(deps);

    const res = await processor.processUrl('herapp://(auth)/sign-in?code=signup-code-1');

    expect(res.status).toBe('signup_confirmed');
    expect(deps.exchangeCodeForSession).toHaveBeenCalledTimes(1);
    expect(deps.exchangeCodeForSession).toHaveBeenCalledWith('signup-code-1');
    expect(deps.onRecoveryPending).not.toHaveBeenCalled();
    expect(deps.onRecoveryReady).not.toHaveBeenCalled();
    expect(deps.onSignupConfirmed).toHaveBeenCalledTimes(1);
    expect(events[0]).toContain('signup_confirmed:');
  });

  it('marks recovery pending before async PKCE exchange and signals recovery_ready on success', async () => {
    const { deps, events } = makeDeps();
    const processor = createAuthDeepLinkProcessor(deps);

    const res = await processor.processUrl('herapp://(auth)/forgot-password?code=rec-code-42');

    expect(res.status).toBe('recovery_ready');
    expect(deps.exchangeCodeForSession).toHaveBeenCalledWith('rec-code-42');
    expect(events).toEqual(['recovery_pending', 'recovery_ready']);
  });

  it('deduplicates cold-start initial URL and running URL listener deliveries (concurrent & sequential)', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { deps } = makeDeps({
      exchangeCodeForSession: vi.fn(async () => {
        await gate;
        return { error: null };
      }),
    });
    const processor = createAuthDeepLinkProcessor(deps);
    const url = 'herapp://(auth)/forgot-password?code=same-code-99';

    // Simulate getInitialURL() + Linking.addEventListener('url') firing concurrently
    const firstPromise = processor.processUrl(url);
    const concurrentDup = await processor.processUrl(url);
    expect(concurrentDup).toEqual({ status: 'duplicate' });

    release();
    const firstResult = await firstPromise;
    expect(firstResult.status).toBe('recovery_ready');

    // Subsequent delivery of the same code (or URL variant carrying the same code) is also deduplicated
    const seqDup = await processor.processUrl('herapp://(auth)/forgot-password?code=same-code-99&t=1');
    expect(seqDup).toEqual({ status: 'duplicate' });
    expect(deps.exchangeCodeForSession).toHaveBeenCalledTimes(1);
  });

  it('handles expired or invalid PKCE codes and Supabase error query params gracefully', async () => {
    const { deps: expiredDeps } = makeDeps({
      exchangeCodeForSession: vi.fn(async () => ({
        error: { message: 'Token has expired or is invalid' },
      })),
    });
    const expiredProcessor = createAuthDeepLinkProcessor(expiredDeps);
    const expiredRes = await expiredProcessor.processUrl(
      'herapp://(auth)/forgot-password?code=expired-1'
    );

    expect(expiredRes.status).toBe('error');
    expect(expiredRes.message).toContain('expired');
    expect(expiredDeps.onRecoveryPending).toHaveBeenCalledTimes(1);
    expect(expiredDeps.onRecoveryReady).not.toHaveBeenCalled();
    expect(expiredDeps.onError).toHaveBeenCalledWith(expect.stringContaining('expired'), true);

    const { deps: errParamDeps } = makeDeps();
    const errParamProcessor = createAuthDeepLinkProcessor(errParamDeps);
    const errParamRes = await errParamProcessor.processUrl(
      'herapp://(auth)/sign-in?error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'
    );
    expect(errParamRes.status).toBe('error');
    expect(errParamDeps.exchangeCodeForSession).not.toHaveBeenCalled();
    expect(errParamDeps.onError).toHaveBeenCalledWith(expect.stringContaining('expired'), false);
  });

  it('supports token_hash OTP links and implicit hash fragment tokens as fallback', async () => {
    const { deps } = makeDeps();
    const processor = createAuthDeepLinkProcessor(deps);

    const otpRes = await processor.processUrl(
      'herapp://(auth)/forgot-password?token_hash=th-1&type=recovery'
    );
    expect(otpRes.status).toBe('recovery_ready');
    expect(deps.verifyOtp).toHaveBeenCalledWith({ token_hash: 'th-1', type: 'recovery' });

    const impRes = await processor.processUrl(
      'herapp://(auth)/sign-in#access_token=at-1&refresh_token=rt-1&type=signup'
    );
    expect(impRes.status).toBe('signup_confirmed');
    expect(deps.setSession).toHaveBeenCalledWith({ access_token: 'at-1', refresh_token: 'rt-1' });
  });

  it('maps PKCE verifier / already-used messages clearly', () => {
    expect(mapDeepLinkErrorMessage('both auth code and code verifier should be non-empty')).toContain(
      '6-digit recovery code'
    );
  });
});

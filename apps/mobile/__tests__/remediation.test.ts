import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createInFlightLock, executeSafeWrite, OFFLINE_WRITE_ERROR } from '@/lib/actionGuard';

type OpStep = {
  table: string;
  op: 'select' | 'insert' | 'update' | 'upsert' | 'delete';
  payload?: unknown;
  filters: Array<[string, unknown]>;
};

const { ops, tableHandlers, mockClient } = vi.hoisted(() => {
  const ops: OpStep[] = [];
  const tableHandlers: Record<
    string,
    (step: OpStep) => { data: unknown; error: { message: string } | null }
  > = {};

  function makeChain(table: string) {
    let op: OpStep['op'] = 'select';
    let payload: unknown;
    const filters: Array<[string, unknown]> = [];

    const run = () => {
      const step: OpStep = { table, op, payload, filters: [...filters] };
      ops.push(step);
      const custom = tableHandlers[`${table}:${op}`] ?? tableHandlers[table];
      if (custom) return custom(step);
      if (op === 'upsert' && table === 'consents') {
        const p = (payload ?? {}) as Record<string, unknown>;
        return {
          data: {
            id: 'consent-1',
            user_id: p.user_id ?? 'owner-1',
            kind: p.kind ?? 'partner_share',
            granted: Boolean(p.granted),
            granted_at: p.granted_at ?? new Date().toISOString(),
          },
          error: null,
        };
      }
      if (table === 'partner_links') {
        const p = (payload ?? {}) as Record<string, unknown>;
        const row = {
          id: 'link-1',
          user_id: 'owner-1',
          partner_email: 'partner@example.com',
          partner_user_id: 'partner-1',
          status: p.status ?? 'active',
          share_love_content: p.share_love_content ?? false,
        };
        return {
          data: filters.some(([c]) => c === 'id') ? row : [row],
          error: null,
        };
      }
      return { data: [], error: null };
    };

    const chain: Record<string, unknown> = {
      select: () => chain,
      insert: (p: unknown) => {
        op = 'insert';
        payload = p;
        return chain;
      },
      update: (p: unknown) => {
        op = 'update';
        payload = p;
        return chain;
      },
      upsert: (p: unknown) => {
        op = 'upsert';
        payload = p;
        return chain;
      },
      delete: () => {
        op = 'delete';
        return chain;
      },
      eq: (col: string, val: unknown) => {
        filters.push([col, val]);
        return chain;
      },
      in: (col: string, val: unknown) => {
        filters.push([col, val]);
        return chain;
      },
      order: () => chain,
      single: async () => run(),
      maybeSingle: async () => run(),
      then: (resolve: (val: { data: unknown; error: { message: string } | null }) => void) => {
        resolve(run());
      },
    };
    return chain;
  }

  const mockClient = {
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: { id: 'owner-1', email: 'her@example.com' } },
        error: null,
      })),
    },
    from: vi.fn((table: string) => makeChain(table)),
  };

  return { ops, tableHandlers, mockClient };
});

vi.mock('@/lib/supabase', () => ({
  getSupabaseClient: () => mockClient,
  supabase: mockClient,
  supabaseConfigError: null,
}));

import {
  revokePartnerLink,
  setPartnerSharingEnabled,
  syncPartnerSharingConsent,
} from '@/lib/services/partnerService';

describe('Partner sharing consent synchronization', () => {
  beforeEach(() => {
    ops.length = 0;
    for (const key of Object.keys(tableHandlers)) {
      delete tableHandlers[key];
    }
  });

  it('disabling sharing from Profile updates partner_links.share_love_content = false BEFORE consents', async () => {
    const res = await syncPartnerSharingConsent(false);

    expect(res.error).toBeNull();
    expect(res.data?.consent.granted).toBe(false);
    expect(ops).toHaveLength(2);
    expect(ops[0]).toMatchObject({
      table: 'partner_links',
      op: 'update',
      payload: { share_love_content: false },
    });
    expect(ops[1]).toMatchObject({
      table: 'consents',
      op: 'upsert',
      payload: expect.objectContaining({ kind: 'partner_share', granted: false }),
    });
  });

  it('fails closed when partner_links update fails during disable so local UI does not show disabled', async () => {
    tableHandlers['partner_links:update'] = () => ({
      data: null,
      error: { message: 'network timeout' },
    });

    const res = await syncPartnerSharingConsent(false);

    expect(res.data).toBeNull();
    expect(res.error).toContain('offline or the server is unreachable');
    // consents was never flipped to false because partner_links update failed first
    expect(ops.some((o) => o.table === 'consents')).toBe(false);
  });

  it('returns an error when consents upsert fails during disable (never silently succeeds)', async () => {
    tableHandlers['consents:upsert'] = () => ({
      data: null,
      error: { message: 'consents write rejected' },
    });

    const res = await syncPartnerSharingConsent(false);
    expect(res.data).toBeNull();
    expect(res.error).toContain('consents write rejected');
  });

  it('rolls back consents.granted to false if enabling sharing fails on partner_links', async () => {
    tableHandlers['partner_links:update'] = () => ({
      data: null,
      error: { message: 'partner_links update failed' },
    });

    const res = await syncPartnerSharingConsent(true);

    expect(res.data).toBeNull();
    expect(res.error).toContain('partner_links update failed');
    const consentWrites = ops.filter((o) => o.table === 'consents');
    expect(consentWrites).toHaveLength(2);
    expect((consentWrites[0].payload as Record<string, unknown>).granted).toBe(true);
    expect((consentWrites[1].payload as Record<string, unknown>).granted).toBe(false);
  });

  it('syncs Love toggle (setPartnerSharingEnabled) fail-closed and propagates consent errors', async () => {
    const okOff = await setPartnerSharingEnabled('link-1', false);
    expect(okOff.error).toBeNull();
    expect(ops[0].table).toBe('partner_links');
    expect(ops[1].table).toBe('consents');

    ops.length = 0;
    tableHandlers['consents:upsert'] = () => ({
      data: null,
      error: { message: 'rls failure on consents' },
    });
    const errOff = await setPartnerSharingEnabled('link-1', false);
    expect(errOff.data).toBeNull();
    expect(errOff.error).toContain('rls failure on consents');
  });

  it('checks all DB results during revokePartnerLink instead of ignoring errors', async () => {
    tableHandlers['profiles:update'] = () => ({
      data: null,
      error: { message: 'profiles update failed' },
    });
    const res = await revokePartnerLink('link-1');
    expect(res.data).toBeNull();
    expect(res.error).toContain('profiles update failed');
  });
});

describe('Duplicate-tap & offline write guards', () => {
  it('blocks rapid concurrent double-taps on quick actions until settled', async () => {
    const lock = createInFlightLock();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const execute = vi.fn(async () => {
      await gate;
      return 'done';
    });

    const p1 = lock.run('hug:send', execute);
    expect(lock.isBusy('hug:send')).toBe(true);
    const p2 = await lock.run('hug:send', execute);
    expect(p2).toEqual({ executed: false });
    expect(execute).toHaveBeenCalledTimes(1);

    release();
    expect(await p1).toEqual({ executed: true, value: 'done' });
    expect(lock.isBusy('hug:send')).toBe(false);

    // Subsequent tap after settlement executes normally
    const p3 = await lock.run('hug:send', async () => 'second');
    expect(p3).toEqual({ executed: true, value: 'second' });
  });

  it('blocks offline writes without invoking Supabase and allows retry once online', async () => {
    const lock = createInFlightLock();
    const execute = vi.fn(async () => ({ data: { id: 'row-1' }, error: null }));
    const refreshNetwork = vi.fn(async () => {});

    const offlineOutcome = await executeSafeWrite({
      key: 'mood:save',
      lock,
      isConnected: false,
      refreshNetwork,
      execute,
    });

    expect(offlineOutcome).toEqual({ status: 'offline', error: OFFLINE_WRITE_ERROR });
    expect(refreshNetwork).toHaveBeenCalledTimes(1);
    expect(execute).not.toHaveBeenCalled();

    const retryOutcome = await executeSafeWrite({
      key: 'mood:save',
      lock,
      isConnected: true,
      execute,
    });
    expect(retryOutcome).toEqual({ status: 'success', data: { id: 'row-1' } });
    expect(execute).toHaveBeenCalledTimes(1);
  });
});

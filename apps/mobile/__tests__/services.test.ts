import { beforeEach, describe, expect, it, vi } from 'vitest';

const { queryLog, rpcLog, mockClient } = vi.hoisted(() => {
  const queryLog: Array<{ table: string; op: string; filters: Array<[string, unknown]>; payload?: unknown }> = [];
  const rpcLog: Array<{ fn: string; args?: unknown }> = [];

  function makeChain(table: string) {
    const filters: Array<[string, unknown]> = [];
    let op = 'select';
    let payload: unknown;

    const chain: Record<string, unknown> = {
      select: () => {
        if (op === 'select') op = 'select';
        return chain;
      },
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
      neq: () => chain,
      gte: () => chain,
      lte: () => chain,
      in: () => chain,
      limit: () => chain,
      order: () => chain,
      maybeSingle: async () => {
        queryLog.push({ table, op, filters, payload });
        return { data: null, error: null };
      },
      single: async () => {
        queryLog.push({ table, op, filters, payload });
        return { data: { id: `${table}-1`, user_id: 'owner-1' }, error: null };
      },
      then: (resolve: (val: { data: unknown[]; error: null }) => void) => {
        queryLog.push({ table, op, filters, payload });
        resolve({ data: [], error: null });
      },
    };

    return chain;
  }

  const mockClient = {
    auth: {
      getUser: vi.fn(async () => ({
        data: {
          user: { id: 'owner-1', email: 'her@example.com' },
        },
        error: null,
      })),
      getSession: vi.fn(async () => ({
        data: {
          session: {
            user: { id: 'owner-1', email: 'her@example.com' },
          },
        },
        error: null,
      })),
    },
    from: vi.fn((table: string) => makeChain(table)),
    rpc: vi.fn(async (fn: string, args?: unknown) => {
      rpcLog.push({ fn, args });
      return { data: [], error: null };
    }),
  };

  return { queryLog, rpcLog, mockClient };
});

vi.mock('@/lib/supabase', () => ({
  getSupabaseClient: () => mockClient,
  supabase: mockClient,
  supabaseConfigError: null,
}));

import {
  addExpense,
  addWishlistItem,
  deleteJournalEntry,
  deleteMedication,
  deletePeriod,
  deleteTask,
  deleteWaterLog,
  exportMyDataBundle,
  loadLoveSpace,
  markLoveMessageRead,
  updateJournalEntry,
  updatePeriod,
  upsertBudget,
  upsertRelationshipInfo,
} from '@/lib/services';

describe('Phase 5 Supabase service ownership & validation guards', () => {
  beforeEach(() => {
    queryLog.length = 0;
    rpcLog.length = 0;
  });

  it('scopes owner updates and deletes by user_id', async () => {
    await updatePeriod('p1', { flow: 'light' });
    await deletePeriod('p1');
    await deleteWaterLog('w1');
    await deleteMedication('m1');
    await deleteTask('t1');
    await updateJournalEntry('j1', { body: 'Updated' });
    await deleteJournalEntry('j1');
    await markLoveMessageRead('lm1');
    await upsertRelationshipInfo({ anniversary_date: '2024-06-01' });

    for (const entry of queryLog) {
      if (entry.op === 'upsert') {
        expect((entry.payload as Record<string, unknown>)?.user_id).toBe('owner-1');
      } else {
        expect(entry.filters).toContainEqual(['user_id', 'owner-1']);
      }
    }
  });

  it('rejects invalid finance amounts and unsafe wishlist URLs before hitting Supabase', async () => {
    const negExp = await addExpense({ date: '2026-04-15', amount: 0, category: 'food' });
    expect(negExp.error).toContain('greater than zero');

    const negBudget = await upsertBudget({ month: '2026-04', category: 'food', limit_amount: -10 });
    expect(negBudget.error).toContain('cannot be negative');

    const badUrl = await addWishlistItem({ name: 'Gift', url: 'javascript:alert(1)' });
    expect(badUrl.error).toContain('http:// or https://');

    expect(queryLog).toHaveLength(0);
  });

  it('omits journal_entries in exportMyDataBundle unless explicitly requested', async () => {
    const withoutJournal = await exportMyDataBundle({ includeJournal: false });
    expect(withoutJournal.error).toBeNull();
    expect(withoutJournal.data?.includes_private_journal).toBe(false);
    expect(queryLog.some((q) => q.table === 'journal_entries')).toBe(false);

    queryLog.length = 0;
    const withJournal = await exportMyDataBundle({ includeJournal: true });
    expect(withJournal.error).toBeNull();
    expect(withJournal.data?.includes_private_journal).toBe(true);
    expect(queryLog.some((q) => q.table === 'journal_entries')).toBe(true);
  });

  it('never queries private relationship_info or health/journal tables when loading partner Love space', async () => {
    const res = await loadLoveSpace('her-other-user-id');
    expect(res.error).toBeNull();

    const queriedTables = queryLog.map((q) => q.table);
    expect(queriedTables).not.toContain('relationship_info');
    expect(queriedTables).not.toContain('periods');
    expect(queriedTables).not.toContain('journal_entries');
    expect(queriedTables).not.toContain('expenses');
    expect(rpcLog.map((r) => r.fn)).toContain('partner_get_relationship_dates');
  });
});

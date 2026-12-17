import { ObjectId } from 'mongodb';
import { describe, expect, it } from 'vitest';
import { TOOL } from '../src/db.js';
import { SCENARIOS } from '../src/scenarios/index.js';
import { planSeed, writeSeed } from '../src/seed.js';

const chain = { _id: new ObjectId(), name: 'BSC Testnet', chainId: '61' };
const now = new Date('2026-12-17T08:00:00.000Z');
const plan = () => planSeed({ scenarios: SCENARIOS, chain, roleId: null, now });
const allDocs = () => plan().scenarios.flatMap((s) => Object.values(s.docs).flat());

/** Fields holding ids the seeder invents; each must start with MOCK- when present. */
const INVENTED_ID_FIELDS = [
  'telegramId', 'referralCode', 'cardId', 'orderId', 'subOrderId', 'orderCode', 'authId', 'userCode',
];

describe('planSeed', () => {
  it('marks every document with tool, scenario and runId', () => {
    for (const s of plan().scenarios) {
      for (const doc of Object.values(s.docs).flat()) {
        expect(doc._mock).toEqual({ tool: TOOL, scenario: s.scenario, runId: now.toISOString() });
      }
    }
  });

  it('starts every invented id with MOCK-', () => {
    for (const doc of allDocs()) {
      for (const field of INVENTED_ID_FIELDS) {
        if (doc[field] != null) expect(String(doc[field])).toMatch(/^MOCK-/);
      }
      if (doc.sourceKind === 'order') expect(String(doc.sourceCardIdOrOrderCode)).toMatch(/^MOCK-/);
    }
  });

  it('gives refund-to-send a payable refund to the mock user wallet on the chosen chain', () => {
    const [s] = plan().scenarios;
    const [wallet] = s.docs.wallets!;
    const [card] = s.docs.tevau_cards!;
    const [refund] = s.docs.tevau_refunds!;
    expect(refund).toMatchObject({
      sourceKind: 'card_close',
      sourceCardIdOrOrderCode: card.cardId,
      usd: '40.00',
      status: 'pending',
      chainId: chain._id,
      payoutAddress: wallet.address,
    });
    expect(card).toMatchObject({ lifecycle: 'closed', userId: s.userId });
    expect(wallet.address).toMatch(/^0x[0-9a-f]{40}$/);
  });

  it('never repeats an invented id in the collection that owns it', () => {
    const owners: Record<string, string[]> = {
      users: ['telegramId', 'referralCode'],
      tevau_cards: ['cardId'],
      tevau_transactions: ['orderId'],
      tevau_orders: ['orderCode'],
      tevau_three_ds_challenges: ['authId'],
      tevau_accounts: ['userCode'],
    };
    const scenarios = plan().scenarios;
    for (const [collection, fields] of Object.entries(owners)) {
      const docs = scenarios.flatMap((s) => (s.docs as Record<string, Record<string, unknown>[]>)[collection] ?? []);
      for (const field of fields) {
        const ids = docs.map((d) => d[field]);
        expect(new Set(ids).size, `${collection}.${field}`).toBe(ids.length);
      }
    }
  });
});

describe('writeSeed', () => {
  it('deletes every row of its runId and names the scenario when an insert fails', async () => {
    const deletes: { collection: string; filter: unknown }[] = [];
    const db = {
      collection: (name: string) => ({
        insertMany: async (rows: unknown[]) => {
          if (name === 'tevau_refunds') throw new Error('E11000 duplicate key');
          return { insertedIds: Object.fromEntries(rows.map((_, i) => [i, new ObjectId()])) };
        },
        findOne: async () => null,
        deleteMany: async (filter: unknown) => {
          deletes.push({ collection: name, filter });
          return { deletedCount: 0 };
        },
      }),
    };
    const p = plan();
    await expect(writeSeed(db as never, p)).rejects.toThrow(/Scenario refund-to-send \(user mock refund-to-send\) failed.*E11000/);
    expect(deletes.map((d) => d.collection)).toContain('users');
    expect(deletes.map((d) => d.collection)).toContain('tevau_cards');
    for (const d of deletes) expect(d.filter).toEqual({ '_mock.tool': TOOL, '_mock.runId': p.runId });
  });
});

describe('planSeed with --user', () => {
  const realUser = { userId: new ObjectId(), walletAddress: '0x' + 'ab'.repeat(20), label: 'alice', hasAccount: false };

  it('runs every scenario once per user and creates no users or wallets', () => {
    const bob = { ...realUser, userId: new ObjectId(), label: 'bob' };
    const p = planSeed({ scenarios: SCENARIOS, chain, roleId: null, now, users: [realUser, bob] });
    // kyc-rejected is skipped for each user: kyc-unverified already gave them their one account.
    expect(p.scenarios).toHaveLength((SCENARIOS.length - 1) * 2);
    expect(p.warnings).toEqual([
      'kyc-rejected skipped for user alice: the user already has a Tevau account',
      'kyc-rejected skipped for user bob: the user already has a Tevau account',
    ]);
    for (const user of [realUser, bob]) {
      const accounts = p.scenarios
        .filter((s) => String(s.userId) === String(user.userId))
        .flatMap((s) => s.docs.tevau_accounts ?? []);
      expect(accounts).toHaveLength(1);
    }
    for (const s of p.scenarios) {
      expect(s.docs.users).toBeUndefined();
      expect(s.docs.wallets).toBeUndefined();
      for (const doc of Object.values(s.docs).flat()) {
        if ('userId' in doc) expect(String(doc.userId)).toBe(String(s.userId));
      }
    }
    const refund = p.scenarios[0].docs.tevau_refunds![0];
    expect(refund.payoutAddress).toBe(realUser.walletAddress);
  });

  it('stops before writing when the user has no BSC wallet', () => {
    const noWallet = { ...realUser, walletAddress: null, label: 'superadmin' };
    expect(() => planSeed({ scenarios: SCENARIOS, chain, roleId: null, now, users: [noWallet] })).toThrow(
      /User superadmin has no active BSC wallet on BSC Testnet/,
    );
  });
});

describe('writeSeed with a runId already in the DB', () => {
  it('refuses before inserting or deleting anything', async () => {
    const calls: string[] = [];
    const db = {
      collection: (name: string) => ({
        findOne: async () => (name === 'users' ? { _id: new ObjectId() } : null),
        insertMany: async () => { calls.push(`insert ${name}`); return { insertedIds: {} }; },
        deleteMany: async () => { calls.push(`delete ${name}`); return { deletedCount: 0 }; },
      }),
    };
    await expect(writeSeed(db as never, plan())).rejects.toThrow(/already seeded \(users\); wipe first or pick another --now/);
    expect(calls).toEqual([]);
  });
});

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

  it('never repeats an invented id within a field across the run', () => {
    for (const field of INVENTED_ID_FIELDS) {
      const ids = allDocs().map((d) => d[field]).filter((v) => v != null);
      expect(new Set(ids).size, field).toBe(ids.length);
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
        deleteMany: async (filter: unknown) => {
          deletes.push({ collection: name, filter });
          return { deletedCount: 0 };
        },
      }),
    };
    const p = plan();
    await expect(writeSeed(db as never, p)).rejects.toThrow(/Scenario refund-to-send failed.*E11000/);
    expect(deletes.map((d) => d.collection)).toContain('users');
    expect(deletes.map((d) => d.collection)).toContain('tevau_cards');
    for (const d of deletes) expect(d.filter).toEqual({ '_mock.tool': TOOL, '_mock.runId': p.runId });
  });
});

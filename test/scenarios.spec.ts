import { ObjectId } from 'mongodb';
import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../src/scenarios/index.js';
import { planSeed } from '../src/seed.js';
import {
  ENUMS, EVENT_FIELDS, EVM_ADDRESS, NO_UPDATED_AT, OPTIONAL_FIELDS, SCHEMA_FIELDS, THREE_DS_TIME_FIELDS, TX_HASH, USD,
  TEVAU_DOCS,
} from './wallet-be-schema.js';

type Doc = Record<string, any>;
const chain = { _id: new ObjectId(), name: 'BSC Testnet', chainId: '61' };
const now = new Date('2026-12-17T08:00:00.000Z');
const META = ['_id', '_mock', 'createdAt', 'updatedAt'];

describe.each(SCENARIOS.map((s) => [s.name, s] as const))('%s', (_name, scenario) => {
  const [planned] = planSeed({ scenarios: [scenario], chain, roleId: null, now }).scenarios;
  const docs = planned.docs as Record<string, Doc[]>;

  it('sets every wallet-be schema field, and nothing else, on each Tevau doc', () => {
    for (const [collection, rows] of Object.entries(docs)) {
      const fields = SCHEMA_FIELDS[collection];
      if (!fields) continue;
      const allowed = [...fields, ...(OPTIONAL_FIELDS[collection] ?? []), ...META];
      for (const row of rows) {
        for (const field of fields) expect(row, `${collection}.${field}`).toHaveProperty(field);
        for (const key of Object.keys(row)) expect(allowed, `${collection}: unknown field ${key}`).toContain(key);
        expect(row.createdAt).toBeInstanceOf(Date);
        if (NO_UPDATED_AT.includes(collection)) expect(row).not.toHaveProperty('updatedAt');
        else expect(row.updatedAt).toBeInstanceOf(Date);
        if (row.txHash !== undefined) expect(row.txHash).toMatch(TX_HASH);
      }
    }
  });

  it('uses only valid enum values', () => {
    for (const c of docs.tevau_cards ?? []) {
      expect(ENUMS.cardKind).toContain(c.kind);
      expect(ENUMS.cardLifecycle).toContain(c.lifecycle);
      expect(ENUMS.frozenBy).toContain(c.frozenBy);
      expect(ENUMS.cardStatusLabel).toContain(c.lastKnownTevauStatus);
      expect(c.closedAt === null).toBe(c.lifecycle !== 'closed');
    }
    for (const o of docs.tevau_orders ?? []) {
      expect(ENUMS.orderKind).toContain(o.kind);
      expect(ENUMS.orderChain).toContain(o.chain);
      expect(ENUMS.orderStatus).toContain(o.status);
    }
    for (const a of docs.tevau_accounts ?? []) {
      expect(ENUMS.kycStatus).toContain(a.kycStatus);
      expect(ENUMS.livenessStatus).toContain(a.livenessStatus);
      // Photos would put the row in wallet-be's KYC poll, which calls Tevau.
      expect(a.kycDocumentKeys).toEqual([]);
      expect(a.kycRejectReason === null).toBe(a.kycStatus !== 'rejected');
    }
    for (const e of docs.tevau_card_events ?? []) expect(ENUMS.cardEventType).toContain(e.eventType);
    for (const c of docs.tevau_three_ds_challenges ?? []) {
      expect(ENUMS.threeDsStatus).toContain(c.status);
      expect(Object.keys(c.tevauTimes).sort()).toEqual([...THREE_DS_TIME_FIELDS].sort());
      expect(c.expiresAt).toBeInstanceOf(Date);
      expect(c.amount).toMatch(USD);
    }
    for (const r of docs.tevau_refunds ?? []) {
      expect(ENUMS.refundSourceKind).toContain(r.sourceKind);
      expect(ENUMS.refundStatus).toContain(r.status);
    }
    for (const t of docs.tevau_transactions ?? []) {
      expect(t.events.length).toBeGreaterThan(0);
      for (const e of t.events) {
        expect(Object.keys(e).sort()).toEqual([...EVENT_FIELDS].sort());
        expect(ENUMS.eventType).toContain(e.eventType);
        expect(e.at).toBeInstanceOf(Date);
      }
    }
  });

  it('writes money as USD strings, except the unknown amount of refund-amount-unknown', () => {
    for (const r of docs.tevau_refunds ?? []) {
      if (scenario.name === 'refund-amount-unknown') expect(r.usd).toBeNull();
      else expect(r.usd).toMatch(USD);
    }
    for (const o of docs.tevau_orders ?? []) {
      for (const f of ['payUsd', 'feeUsd', 'cardUsd']) expect(o[f]).toMatch(USD);
      expect(o.amountRaw).toMatch(/^\d+$/);
      for (const f of ['payerAddress', 'tokenAddress', 'receiveAddress']) expect(o[f]).toMatch(EVM_ADDRESS);
    }
    for (const t of docs.tevau_transactions ?? []) {
      for (const e of t.events) {
        for (const f of ['transAmount', 'principal', 'refund', 'reversal']) {
          if (e[f] !== null) expect(e[f]).toMatch(USD);
        }
      }
    }
  });

  it('links every row to the scenario user, and card rows to a card of this scenario', () => {
    const cardIds = new Set((docs.tevau_cards ?? []).map((c) => c.cardId));
    for (const [collection, rows] of Object.entries(docs)) {
      if (collection === 'users') continue;
      for (const row of rows) if ('userId' in row) expect(String(row.userId)).toBe(String(planned.userId));
    }
    for (const t of docs.tevau_transactions ?? []) expect(cardIds.has(t.cardId)).toBe(true);
    for (const e of docs.tevau_card_events ?? []) expect(cardIds.has(e.cardId)).toBe(true);
    for (const c of docs.tevau_three_ds_challenges ?? []) {
      expect(cardIds.has(c.cardId)).toBe(true);
      const card = docs.tevau_cards.find((x) => x.cardId === c.cardId);
      expect(c.cardLastFour).toBe(card?.cardNumberLastFour);
    }
    for (const o of docs.tevau_orders ?? []) {
      if (o.kind === 'open_card') expect(cardIds.has(o.cardId)).toBe(true);
    }
    for (const r of docs.tevau_refunds ?? []) {
      if (r.sourceKind === 'card_close') expect(cardIds.has(r.sourceCardIdOrOrderCode)).toBe(true);
    }
  });
});

describe.each(SCENARIOS.map((s) => [s.name, s] as const))("%s matches Tevau's documented values", (_name, scenario) => {
  const docs = planSeed({ scenarios: [scenario], chain, roleId: null, now }).scenarios[0].docs as Record<string, Doc[]>;

  it('purchases: event codes per type, fees always set, channel, ISO country/currency, MCC', () => {
    for (const t of docs.tevau_transactions ?? []) {
      expect(TEVAU_DOCS.channel).toContain(t.channel);
      expect(t.merchantCountry).toMatch(TEVAU_DOCS.isoCountry);
      expect(t.transCurrency).toMatch(TEVAU_DOCS.isoCurrency);
      expect(t.mccCode).toMatch(TEVAU_DOCS.mcc);
      for (const e of t.events) {
        expect(TEVAU_DOCS.status).toContain(e.status);
        expect(TEVAU_DOCS.subStatus).toContain(e.subStatus);
        expect(TEVAU_DOCS.subType).toContain(e.subType);
        const key = e.eventType === 'Authorization' && e.status === 2 ? 'declined Authorization' : e.eventType;
        expect([e.status, e.subStatus, e.subType], `${t.merchantName} ${key}`).toEqual(TEVAU_DOCS.eventCodes[key]);
        for (const fee of ['fxFee', 'authorizationFee', 'atmFee', 'cardFixedAmount']) expect(e[fee]).toMatch(USD);
        if (e.principal !== null) expect(e.principal).toMatch(USD);
        // A foreign purchase charges the card in USD with an FX fee.
        if (t.transCurrency !== 'USD' && e.principal !== null) expect(Number(e.fxFee)).toBeGreaterThan(0);
      }
    }
  });

  it('3DS: 290 s window and epoch-ms times', () => {
    for (const c of docs.tevau_three_ds_challenges ?? []) {
      expect(c.expiresAt.getTime() - c.createdAt.getTime()).toBe(TEVAU_DOCS.threeDsWindowMs);
      for (const v of Object.values(c.tevauTimes)) expect(v).toMatch(TEVAU_DOCS.epochMs);
      expect(Number(c.tevauTimes.expireTimeStamp)).toBe(c.expiresAt.getTime());
      expect(Number(c.tevauTimes.createTimeStamp)).toBe(c.createdAt.getTime());
    }
  });

  it('orders: 30 min TTL, swept 40 min after creation, open_card without a Tevau order number', () => {
    for (const o of docs.tevau_orders ?? []) {
      expect(o.expiresAt.getTime() - o.createdAt.getTime()).toBe(TEVAU_DOCS.orderTtlMs);
      if (o.status === 'expired') {
        expect(o.updatedAt.getTime() - o.createdAt.getTime()).toBe(TEVAU_DOCS.orderTtlMs + TEVAU_DOCS.orderGraceMs);
      }
      if (o.kind === 'open_card') expect(o.tevauOrderNo).toBeNull();
    }
  });

  it("card events reference their own MOCK- id, never an order's tevauOrderNo", () => {
    const orderNos = new Set((docs.tevau_orders ?? []).map((o) => o.tevauOrderNo).filter(Boolean));
    for (const e of docs.tevau_card_events ?? []) {
      expect(e.reference).toMatch(/^MOCK-/);
      expect(orderNos.has(e.reference)).toBe(false);
    }
  });
});

describe('scenario states the wallet screens rely on', () => {
  const build = (name: string) => {
    const scenario = SCENARIOS.find((s) => s.name === name)!;
    return planSeed({ scenarios: [scenario], chain, roleId: null, now }).scenarios[0].docs as Record<string, Doc[]>;
  };
  const MIN = 60_000;

  it('one account per user, in every scenario', () => {
    for (const s of SCENARIOS) {
      expect((build(s.name).tevau_accounts ?? []).length, s.name).toBeLessThanOrEqual(1);
    }
  });

  it('kyc scenarios', () => {
    expect(build('kyc-unverified').tevau_accounts[0]).toMatchObject({ kycStatus: 'unverified', livenessStatus: 'none', kycCheckedAt: null });
    expect(build('kyc-rejected').tevau_accounts[0]).toMatchObject({ kycStatus: 'rejected', kycSubmittedAt: null });
  });

  it('card-active: the cleared purchase is paid in EUR, the card charged in USD with an FX fee', () => {
    const groceries = build('card-active').tevau_transactions[0];
    expect(groceries).toMatchObject({ transCurrency: 'EUR', merchantCountry: 'DE' });
    expect(groceries.events[0]).toMatchObject({ transAmount: '21.50', principal: '23.45', fxFee: '0.47' });
  });

  it('card-active: completed order with tx, open active card, CardCreate event, 4 purchase outcomes', () => {
    const d = build('card-active');
    expect(d.tevau_orders[0]).toMatchObject({ kind: 'open_card', status: 'completed', cardId: d.tevau_cards[0].cardId });
    expect(d.tevau_orders[0].paidAmountRaw).toBe(d.tevau_orders[0].amountRaw);
    expect(d.tevau_orders[0].tevauOrderNo).toBeNull();
    expect(d.tevau_card_events[0].eventType).toBe('CardCreate');
    expect(d.tevau_card_events[0].reference).toMatch(/^MOCK-/);
    expect(d.tevau_cards[0]).toMatchObject({ lifecycle: 'open', lastKnownTevauStatus: 'active' });
    const last = (t: Doc) => t.events[t.events.length - 1];
    expect(d.tevau_transactions.map((t) => last(t).eventType)).toEqual(['Clearing', 'Refund', 'Reversal', 'Authorization']);
    expect(last(d.tevau_transactions[3]).status).toBe(2);
  });

  it('card-pending-purchase: one Authorization-only purchase', () => {
    const [t] = build('card-pending-purchase').tevau_transactions;
    expect(t.events.map((e: Doc) => e.eventType)).toEqual(['Authorization']);
  });

  it('card-frozen and card-risk-hold', () => {
    expect(build('card-frozen').tevau_cards[0]).toMatchObject({ lastKnownTevauStatus: 'frozen', frozenBy: 'owner', riskHoldSince: null });
    const risk = build('card-risk-hold').tevau_cards[0];
    expect(risk.frozenBy).toBeNull();
    expect(now.getTime() - risk.riskHoldSince.getTime()).toBe(60 * MIN);
  });

  it('three-ds: one pending with 280 s left of the 290 s window, one expired', () => {
    const [pending, expired] = build('three-ds').tevau_three_ds_challenges;
    expect(pending.status).toBe('pending');
    expect(pending.expiresAt.getTime() - now.getTime()).toBe(280_000);
    expect(expired.status).toBe('expired');
    expect(expired.expiresAt.getTime()).toBeLessThan(now.getTime());
  });

  it('topup-orders: awaiting (30 min left, unpaid), needs_ops with lastError, expired', () => {
    const [awaiting, needsOps, expired] = build('topup-orders').tevau_orders;
    expect(awaiting).toMatchObject({ kind: 'topup', status: 'awaiting_payment', paidAmountRaw: null });
    expect(awaiting).not.toHaveProperty('txHash');
    expect(awaiting.expiresAt.getTime() - now.getTime()).toBe(30 * MIN);
    expect(needsOps.status).toBe('needs_ops');
    expect(needsOps.lastError).toMatch(/.+/);
    expect(expired.status).toBe('expired');
  });
});

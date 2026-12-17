import { ObjectId } from 'mongodb';
import { describe, expect, it } from 'vitest';
import { ALL_SCENARIOS, OPT_IN_SCENARIOS } from '../src/scenarios/index.js';
import { planSeed } from '../src/seed.js';

/**
 * admin-be's refund dashboard rules (tonpass-wallet-admin-be src/admin/onecard/refund/{refund-row,
 * purchase-state,late-refund-rows,refund-summary}.ts), restated from their behavior, not copied:
 * the expected numbers are PLAN.md's table, so a drift in either side shows up here.
 */
type Doc = Record<string, any>;
const chain = { _id: new ObjectId(), name: 'BSC Testnet', chainId: '61' };
const now = new Date('2026-12-17T08:00:00.000Z');

const cents = (usd: string | null) => (usd && /^\d+(\.\d{1,2})?$/.test(usd) ? Math.round(Number(usd) * 100) : null);
const words = (eventType: string) => eventType.toLowerCase().split(/[^a-z]+/);

function purchaseIsPending(events: Doc[]): boolean {
  const latest = events.reduce((a, e) => (e.at.getTime() >= a.at.getTime() ? e : a), events[0]);
  const w = words(latest.eventType);
  if (w.includes('refund') || w.includes('reversal') || [2, 3].includes(latest.subStatus)) return false;
  if (latest.status === 2) return false;
  return !(w.includes('clearing') || latest.subStatus === 1);
}

function rowsOf(all: Record<string, Doc[]>): { status: string; usd: string | null; pending: number }[] {
  const rows = [];
  for (const r of all.tevau_refunds) {
    const card = all.tevau_cards.find((c) => c.cardId === r.sourceCardIdOrOrderCode);
    const purchases = card
      ? all.tevau_transactions.filter((t) => t.cardId === card.cardId && String(t.userId) === String(card.userId))
      : [];
    const pending = r.status === 'pending' ? purchases.filter((t) => purchaseIsPending(t.events)).length : 0;
    const wallets = all.wallets.filter((w) => String(w.userId) === String(r.userId) && w.chain === 'BSC' && w.isActive);
    const isUsersWallet = wallets.some(
      (w) => r.chainId && String(w.chainId) === String(r.chainId) && w.address.toLowerCase() === r.payoutAddress?.toLowerCase(),
    );
    const isBlocked =
      r.sourceKind !== 'card_close' || !card || String(card.userId) !== String(r.userId) ||
      card.lifecycle !== 'closed' || !r.payoutAddress || !isUsersWallet;
    let status = r.status;
    if (r.status === 'pending') {
      if (!((cents(r.usd) ?? 0) > 0)) status = 'amount_unknown';
      else if (pending > 0) status = 'on_hold';
      else if (isBlocked) status = 'blocked';
      else status = 'to_send';
    }
    rows.push({ status, usd: r.usd, pending });
  }
  for (const card of all.tevau_cards.filter((c) => c.lifecycle === 'closed' && c.closedAt)) {
    for (const t of all.tevau_transactions.filter((x) => x.cardId === card.cardId)) {
      for (const e of t.events) {
        const returnsMoney = words(e.eventType).some((w) => w === 'refund' || w === 'reversal') || [2, 3].includes(e.subStatus);
        if (returnsMoney && e.at.getTime() > card.closedAt.getTime()) {
          rows.push({ status: 'held_by_tevau', usd: e.refund ?? e.reversal, pending: 0 });
        }
      }
    }
  }
  return rows;
}

function summary(scenarios = ALL_SCENARIOS) {
  const plan = planSeed({ scenarios, chain, roleId: null, now });
  const all: Record<string, Doc[]> = {};
  for (const s of plan.scenarios) {
    for (const [c, docs] of Object.entries(s.docs)) (all[c] ??= []).push(...(docs as Doc[]));
  }
  for (const c of ['tevau_refunds', 'tevau_cards', 'tevau_transactions', 'wallets']) all[c] ??= [];
  const rows = rowsOf(all);
  const total = (...statuses: string[]) => {
    const hits = rows.filter((r) => statuses.includes(r.status));
    const sum = hits.reduce((acc, r) => acc + (cents(r.usd) ?? 0), 0);
    return { count: hits.length, totalUsd: (sum / 100).toFixed(2) };
  };
  return {
    toSend: total('to_send'),
    waitingForPendingPurchases: {
      ...total('on_hold'),
      pendingPurchaseCount: rows.filter((r) => r.status === 'on_hold').reduce((a, r) => a + r.pending, 0),
    },
    sentFromRefundFund: total('paid'),
    inFlight: total('approved', 'sending'),
    lateHeldByTevau: total('held_by_tevau'),
    blocked: total('blocked'),
    amountUnknown: { count: total('amount_unknown').count },
  };
}

describe('admin refund summary of the built docs', () => {
  it('--all matches the table in PLAN.md', () => {
    expect(summary()).toEqual({
      toSend: { count: 1, totalUsd: '40.00' },
      waitingForPendingPurchases: { count: 1, totalUsd: '25.00', pendingPurchaseCount: 1 },
      sentFromRefundFund: { count: 1, totalUsd: '10.00' },
      inFlight: { count: 0, totalUsd: '0.00' },
      lateHeldByTevau: { count: 1, totalUsd: '12.30' },
      blocked: { count: 4, totalUsd: '30.00' },
      amountUnknown: { count: 1 },
    });
  });

  it('refund-in-flight adds only to inFlight', () => {
    const s = summary([...ALL_SCENARIOS, ...OPT_IN_SCENARIOS]);
    expect(s.inFlight).toEqual({ count: 2, totalUsd: '50.00' });
    expect(s.toSend).toEqual({ count: 1, totalUsd: '40.00' });
    expect(s.blocked).toEqual({ count: 4, totalUsd: '30.00' });
  });

  it('--all never includes refund-in-flight', () => {
    expect(ALL_SCENARIOS.map((s) => s.name)).not.toContain('refund-in-flight');
  });
});

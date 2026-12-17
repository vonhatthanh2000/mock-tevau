import { buildAccount, KycStatus, LivenessStatus } from '../builders/account.js';
import { buildCard } from '../builders/card.js';
import { buildCardEvent } from '../builders/card-event.js';
import { buildOrder } from '../builders/order.js';
import { buildThreeDs } from '../builders/three-ds.js';
import { buildTransaction, EventInput } from '../builders/transaction.js';
import type { Scenario, ScenarioContext, ScenarioDocs } from './index.js';
import { ago, DAY_MS, HOUR_MS, MINUTE_MS, walletOf } from './shared.js';

const OPEN_CARD_FEE = '10.00';

function account(ctx: ScenarioContext, kycStatus: KycStatus, livenessStatus: LivenessStatus, rejectReason?: string) {
  return buildAccount({
    userId: ctx.user.userId,
    userCode: ctx.nextId('USER'),
    kycStatus,
    livenessStatus,
    kycRejectReason: rejectReason,
    checkedAt: kycStatus === 'unverified' ? null : ago(ctx, 20 * DAY_MS),
    createdAt: ago(ctx, 21 * DAY_MS),
    marker: ctx.marker,
  });
}

function openCard(ctx: ScenarioContext, lastFour: string, extra: Partial<Parameters<typeof buildCard>[0]> = {}) {
  return buildCard({
    userId: ctx.user.userId,
    cardId: ctx.nextId('CARD'),
    lastFour,
    lifecycle: 'open',
    lastKnownTevauStatus: 'active',
    closedAt: null,
    createdAt: ago(ctx, 14 * DAY_MS),
    marker: ctx.marker,
    ...extra,
  });
}

/** Approved KYC, the paid open-card order that produced the card, the card and its CardCreate event. */
function issuedCard(ctx: ScenarioContext, lastFour: string, extra: Partial<Parameters<typeof buildCard>[0]> = {}): ScenarioDocs {
  const card = openCard(ctx, lastFour, extra);
  const order = buildOrder({
    orderCode: ctx.nextId('ORDER'),
    userId: ctx.user.userId,
    kind: 'open_card',
    chainId: ctx.chain._id,
    payerAddress: walletOf(ctx),
    payUsd: OPEN_CARD_FEE,
    feeUsd: OPEN_CARD_FEE,
    cardUsd: '0.00',
    cardId: card.cardId,
    status: 'completed',
    createdAt: new Date(card.createdAt.getTime() - 10 * MINUTE_MS),
    marker: ctx.marker,
    txHash: ctx.nextTxHash(),
    isPaid: true,
    // wallet-be completes a virtual-card order with only the cardId (no Tevau order number).
    fulfillAttempts: 1,
    updatedAt: card.createdAt,
  });
  const event = buildCardEvent({ eventType: 'CardCreate', cardId: card.cardId, reference: ctx.nextId('TEVAU-ORDER'), createdAt: card.createdAt, marker: ctx.marker });
  return {
    tevau_accounts: [account(ctx, 'approved', 'passed')],
    tevau_orders: [order],
    tevau_cards: [card],
    tevau_card_events: [event],
  };
}

/** Approved KYC + an open card, without the order history (card-frozen, card-risk-hold, three-ds). */
function approvedWithCard(ctx: ScenarioContext, lastFour: string, extra: Partial<Parameters<typeof buildCard>[0]> = {}): ScenarioDocs {
  return { tevau_accounts: [account(ctx, 'approved', 'passed')], tevau_cards: [openCard(ctx, lastFour, extra)] };
}

type Abroad = { transCurrency: string; merchantCountry: string; merchantCity: string };

function purchase(ctx: ScenarioContext, cardId: string, merchantName: string, events: EventInput[], abroad?: Abroad) {
  return buildTransaction({
    ...abroad,
    orderId: ctx.nextId('TX'),
    subOrderIds: () => ctx.nextId('SUB'),
    cardId,
    userId: ctx.user.userId,
    merchantName,
    events,
    marker: ctx.marker,
  });
}

export const kycUnverified: Scenario = {
  name: 'kyc-unverified',
  description: 'Tevau account, KYC not started (wallet: KYC not started)',
  accountOnly: true,
  build: (ctx) => ({ tevau_accounts: [account(ctx, 'unverified', 'none')] }),
};

export const kycRejected: Scenario = {
  name: 'kyc-rejected',
  description: 'Tevau account, KYC rejected with a reason (wallet: KYC rejected)',
  accountOnly: true,
  build: (ctx) => ({
    tevau_accounts: [account(ctx, 'rejected', 'passed', 'Mock: the document photo is blurry; please submit again')],
  }),
};

export const cardActive: Scenario = {
  name: 'card-active',
  description: 'Approved KYC, paid open-card order, active card, 4 purchases: cleared, refunded, reversed, declined',
  build(ctx) {
    const docs = issuedCard(ctx, '4242');
    const cardId = String(docs.tevau_cards![0].cardId);
    const t = (days: number) => ago(ctx, days * DAY_MS);
    const later = (d: Date, ms: number) => new Date(d.getTime() + ms);
    docs.tevau_transactions = [
      // Paid abroad: €21.50 at the merchant, 23.45 USD on the card plus a 0.47 FX fee.
      purchase(
        ctx,
        cardId,
        'Mock Groceries',
        [
          { eventType: 'Authorization', at: t(6), amount: '23.45', merchantAmount: '21.50', fxFee: '0.47' },
          { eventType: 'Clearing', at: later(t(6), DAY_MS), amount: '23.45', merchantAmount: '21.50', fxFee: '0.47' },
        ],
        { transCurrency: 'EUR', merchantCountry: 'DE', merchantCity: 'Berlin' },
      ),
      purchase(ctx, cardId, 'Mock Shoes', [
        { eventType: 'Authorization', at: t(5), amount: '59.90' },
        { eventType: 'Clearing', at: later(t(5), DAY_MS), amount: '59.90' },
        { eventType: 'Refund', at: t(2), amount: '59.90' },
      ]),
      purchase(ctx, cardId, 'Mock Hotel', [
        { eventType: 'Authorization', at: t(4), amount: '120.00' },
        { eventType: 'Reversal', at: later(t(4), 2 * HOUR_MS), amount: '120.00' },
      ]),
      purchase(ctx, cardId, 'Mock Electronics', [
        { eventType: 'Authorization', at: t(3), amount: '899.00', declined: true, failureReason: 'Insufficient balance' },
      ]),
    ];
    return docs;
  },
};

export const cardPendingPurchase: Scenario = {
  name: 'card-pending-purchase',
  description: 'As card-active, with one purchase only authorized (wallet: pending purchase)',
  build(ctx) {
    const docs = issuedCard(ctx, '5151');
    const cardId = String(docs.tevau_cards![0].cardId);
    docs.tevau_transactions = [
      purchase(ctx, cardId, 'Mock Coffee', [{ eventType: 'Authorization', at: ago(ctx, 30 * MINUTE_MS), amount: '4.80' }]),
    ];
    return docs;
  },
};

export const cardFrozen: Scenario = {
  name: 'card-frozen',
  description: 'Approved KYC + open card frozen by its owner (wallet: frozen)',
  build: (ctx) => approvedWithCard(ctx, '7777', { lastKnownTevauStatus: 'frozen', frozenBy: 'owner' }),
};

export const cardRiskHold: Scenario = {
  name: 'card-risk-hold',
  description: 'Approved KYC + open card on Tevau risk hold since 1 h ago (wallet: risk hold)',
  build: (ctx) => approvedWithCard(ctx, '8888', { lastKnownTevauStatus: 'frozen', riskHoldSince: ago(ctx, HOUR_MS) }),
};

export const threeDs: Scenario = {
  name: 'three-ds',
  description: 'Approved KYC + open card + one pending 3DS check (expires in 5 min) and one expired',
  build(ctx) {
    const docs = approvedWithCard(ctx, '3333');
    const card = docs.tevau_cards![0];
    const challenge = (status: 'pending' | 'expired', createdAt: Date, merchantName: string, amount: string) =>
      buildThreeDs({
        authId: ctx.nextId('AUTH'),
        cardId: String(card.cardId),
        userId: ctx.user.userId,
        cardLastFour: String(card.cardNumberLastFour),
        merchantName,
        amount,
        createdAt,
        status,
        marker: ctx.marker,
      });
    docs.tevau_three_ds_challenges = [
      // Received 10 s ago: 280 s left of Tevau's 290 s window.
      challenge('pending', ago(ctx, 10_000), 'Mock Airline', '245.00'),
      challenge('expired', ago(ctx, DAY_MS), 'Mock Marketplace', '18.99'),
    ];
    return docs;
  },
};

export const topupOrders: Scenario = {
  name: 'topup-orders',
  description: 'Top-up orders: awaiting payment (15 min left), needs ops with an error, expired',
  build(ctx) {
    const cardId = ctx.runCardId();
    const topup = (status: 'awaiting_payment' | 'needs_ops' | 'expired', createdAt: Date, cardUsd: string, feeUsd: string, payUsd: string, extra: Partial<Parameters<typeof buildOrder>[0]> = {}) =>
      buildOrder({
        orderCode: ctx.nextId('ORDER'),
        userId: ctx.user.userId,
        kind: 'topup',
        chainId: ctx.chain._id,
        payerAddress: walletOf(ctx),
        payUsd,
        feeUsd,
        cardUsd,
        cardId,
        status,
        createdAt,
        marker: ctx.marker,
        ...extra,
      });
    return {
      tevau_orders: [
        // Created now: expiresAt = now + 30 min.
        topup('awaiting_payment', ctx.now, '50.00', '1.00', '51.00'),
        topup('needs_ops', ago(ctx, 3 * HOUR_MS), '100.00', '2.00', '102.00', {
          txHash: ctx.nextTxHash(),
          isPaid: true,
          fulfillAttempts: 5,
          lastError: 'Mock: Tevau rechargeCard failed (2020012 card status not allowed)',
          updatedAt: ago(ctx, HOUR_MS),
        }),
        // Swept 40 min after creation: 30 min TTL + wallet-be's 10 min grace.
        topup('expired', ago(ctx, 2 * DAY_MS), '20.00', '0.40', '20.40', { updatedAt: ago(ctx, 2 * DAY_MS - 40 * MINUTE_MS) }),
      ],
    };
  },
};

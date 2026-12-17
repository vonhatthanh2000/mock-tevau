import { buildOrder, MOCK_USDT_ADDRESS } from '../builders/order.js';
import { buildRefund, usdToRaw } from '../builders/refund.js';
import { buildTransaction } from '../builders/transaction.js';
import { mockAddress } from '../refs.js';
import type { Scenario, ScenarioContext } from './index.js';
import { ago, card, closeRefund, DAY_MS, HOUR_MS, MINUTE_MS, walletOf } from './shared.js';

function purchase(ctx: ScenarioContext, cardId: string, merchantName: string, events: Parameters<typeof buildTransaction>[0]['events']) {
  return buildTransaction({
    orderId: ctx.nextId('TX'),
    subOrderIds: () => ctx.nextId('SUB'),
    cardId,
    userId: ctx.user.userId,
    merchantName,
    events,
    marker: ctx.marker,
  });
}

export const refundOnHold: Scenario = {
  name: 'refund-on-hold',
  description: 'Closed card + pending refund "25.00" + one Authorization-only purchase "7.50" (admin: on_hold)',
  build(ctx) {
    const c = card(ctx, '2525', 'closed');
    const tx = purchase(ctx, c.cardId, 'Mock Coffee', [
      { eventType: 'Authorization', at: ago(ctx, 3 * HOUR_MS), amount: '7.50', status: 1 },
    ]);
    return { tevau_cards: [c], tevau_refunds: [closeRefund(ctx, c, '25.00')], tevau_transactions: [tx] };
  },
};

export const refundLate: Scenario = {
  name: 'refund-late',
  description: 'Closed card + paid refund "10.00" + merchant Refund "12.30" 30 min after close (admin: paid + held_by_tevau)',
  build(ctx) {
    const c = card(ctx, '1010', 'closed');
    const closedAt = c.closedAt!;
    const paidAt = ago(ctx, HOUR_MS);
    const refund = buildRefund({
      sourceKind: 'card_close',
      source: c.cardId,
      userId: ctx.user.userId,
      usd: '10.00',
      chainId: ctx.chain._id,
      payoutAddress: walletOf(ctx),
      createdAt: closedAt,
      marker: ctx.marker,
      status: 'paid',
      tokenAddress: MOCK_USDT_ADDRESS,
      txHash: ctx.nextTxHash(),
      amountRaw: usdToRaw('10.00'),
      paidAt,
    });
    const tx = purchase(ctx, c.cardId, 'Mock Shoes', [
      { eventType: 'Authorization', at: new Date(closedAt.getTime() - DAY_MS), amount: '12.30', status: 1 },
      { eventType: 'Clearing', at: new Date(closedAt.getTime() - DAY_MS + HOUR_MS), amount: '12.30', status: 1, subStatus: 1 },
      { eventType: 'Refund', at: new Date(closedAt.getTime() + 30 * MINUTE_MS), amount: '12.30', status: 2 },
    ]);
    return { tevau_cards: [c], tevau_refunds: [refund], tevau_transactions: [tx] };
  },
};

export const refundAmountUnknown: Scenario = {
  name: 'refund-amount-unknown',
  description: 'Closed card + pending refund with usd null (admin: amount_unknown)',
  build(ctx) {
    const c = card(ctx, '0000', 'closed');
    return { tevau_cards: [c], tevau_refunds: [closeRefund(ctx, c, null)] };
  },
};

export const refundBlocked: Scenario = {
  name: 'refund-blocked',
  description: 'Three pending "5.00" refunds: no payout, payout not the user\'s wallet, card still closing (admin: blocked x3)',
  build(ctx) {
    const noPayout = card(ctx, '5001', 'closed');
    const foreign = card(ctx, '5002', 'closed');
    const closing = card(ctx, '5003', 'closing');
    return {
      tevau_cards: [noPayout, foreign, closing],
      tevau_refunds: [
        closeRefund(ctx, noPayout, '5.00', { address: null }),
        closeRefund(ctx, foreign, '5.00', { address: mockAddress('tevau-mock:not-the-users-wallet') }),
        closeRefund(ctx, closing, '5.00'),
      ],
    };
  },
};

export const refundOrder: Scenario = {
  name: 'refund-order',
  description: 'Refunded top-up order + pending order refund "15.00" (admin: blocked, unsupported source)',
  build(ctx) {
    const createdAt = ago(ctx, DAY_MS);
    const order = buildOrder({
      orderCode: ctx.nextId('ORDER'),
      userId: ctx.user.userId,
      kind: 'topup',
      chainId: ctx.chain._id,
      payerAddress: walletOf(ctx),
      payUsd: '15.00',
      feeUsd: '0.30',
      cardUsd: '14.70',
      cardId: null,
      status: 'refunded',
      createdAt,
      marker: ctx.marker,
      txHash: ctx.nextTxHash(),
      isPaid: true,
      fulfillAttempts: 3,
      lastError: 'Mock: Tevau refused the top-up',
      updatedAt: ago(ctx, 2 * HOUR_MS),
    });
    const refund = buildRefund({
      sourceKind: 'order',
      source: order.orderCode,
      userId: ctx.user.userId,
      usd: '15.00',
      chainId: ctx.chain._id,
      payoutAddress: walletOf(ctx),
      createdAt: ago(ctx, 2 * HOUR_MS),
      marker: ctx.marker,
    });
    return { tevau_orders: [order], tevau_refunds: [refund] };
  },
};

export const IN_FLIGHT_WARNING =
  'refund-in-flight: a locally running wallet-be refund signer would sign the approved row (testnet USDT) ' +
  "and rebroadcast the sending row's fake signedTx. Don't run the signer while these rows exist.";

export const refundInFlight: Scenario = {
  name: 'refund-in-flight',
  description: 'Only with --include-in-flight: an approved "20.00" and a sending "30.00" refund (admin: inFlight)',
  build(ctx) {
    const approvedCard = card(ctx, '2020', 'closed');
    const sendingCard = card(ctx, '3030', 'closed');
    // Approved rows have no transfer yet: the signer claims `{ status: 'approved', txHash: null }`.
    const approved = { ...closeRefund(ctx, approvedCard, '20.00'), status: 'approved' as const };
    const sending = buildRefund({
      sourceKind: 'card_close',
      source: sendingCard.cardId,
      userId: ctx.user.userId,
      usd: '30.00',
      chainId: ctx.chain._id,
      payoutAddress: walletOf(ctx),
      createdAt: sendingCard.closedAt!,
      marker: ctx.marker,
      status: 'sending',
      tokenAddress: MOCK_USDT_ADDRESS,
      txHash: ctx.nextTxHash(),
      amountRaw: usdToRaw('30.00'),
      nonce: 900_000,
      signedTx: '0x' + 'f8'.padEnd(200, '0'),
    });
    return { tevau_cards: [approvedCard, sendingCard], tevau_refunds: [approved, sending] };
  },
};

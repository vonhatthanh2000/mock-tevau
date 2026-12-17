import { buildCard } from '../builders/card.js';
import { buildPendingCloseRefund } from '../builders/refund.js';
import type { Scenario } from './index.js';

const HOUR_MS = 60 * 60 * 1000;

export const refundToSend: Scenario = {
  name: 'refund-to-send',
  description: 'Closed card + pending card_close refund "40.00" to the user\'s wallet (admin: to_send)',
  build(ctx) {
    const cardId = ctx.nextId('CARD');
    const closedAt = new Date(ctx.now.getTime() - 2 * HOUR_MS);
    const card = buildCard({
      userId: ctx.user.userId,
      cardId,
      lastFour: '4040',
      lifecycle: 'closed',
      lastKnownTevauStatus: 'closed',
      closedAt,
      createdAt: new Date(ctx.now.getTime() - 30 * 24 * HOUR_MS),
      marker: ctx.marker,
    });
    const refund = buildPendingCloseRefund({
      cardId,
      userId: ctx.user.userId,
      usd: '40.00',
      chainId: ctx.chain._id,
      payoutAddress: ctx.user.walletAddress,
      createdAt: closedAt,
      marker: ctx.marker,
    });
    return { tevau_cards: [card], tevau_refunds: [refund] };
  },
};

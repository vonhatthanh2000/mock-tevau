import type { Scenario } from './index.js';
import { card, closeRefund } from './shared.js';

export const refundToSend: Scenario = {
  name: 'refund-to-send',
  description: 'Closed card + pending card_close refund "40.00" to the user\'s wallet (admin: to_send)',
  build(ctx) {
    const c = card(ctx, '4040', 'closed');
    return { tevau_cards: [c], tevau_refunds: [closeRefund(ctx, c, '40.00')] };
  },
};

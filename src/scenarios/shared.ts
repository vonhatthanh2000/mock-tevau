import { buildCard } from '../builders/card.js';
import { buildRefund } from '../builders/refund.js';
import type { ScenarioContext } from './index.js';

export const MINUTE_MS = 60 * 1000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

/** The user's BSC wallet; the seeder never creates wallets for real users, so a missing one stops the run. */
export function walletOf(ctx: ScenarioContext): string {
  if (ctx.user.walletAddress) return ctx.user.walletAddress;
  throw new Error(
    `User ${ctx.user.label} has no active BSC wallet on ${ctx.chain.name}; the seeder doesn't create wallets for real users`,
  );
}

export const ago = (ctx: ScenarioContext, ms: number) => new Date(ctx.now.getTime() - ms);

/** A card opened 30 days ago; `closed` cards closed 2 hours ago. */
export function card(ctx: ScenarioContext, lastFour: string, lifecycle: 'open' | 'closing' | 'closed') {
  const closedAt = lifecycle === 'closed' ? ago(ctx, 2 * HOUR_MS) : null;
  return buildCard({
    userId: ctx.user.userId,
    cardId: ctx.nextId('CARD'),
    lastFour,
    lifecycle,
    lastKnownTevauStatus: lifecycle === 'open' ? 'active' : lifecycle,
    closedAt,
    createdAt: ago(ctx, 30 * DAY_MS),
    marker: ctx.marker,
  });
}

/** Pending card_close refund to the user's wallet, created when the card closed. */
export function closeRefund(
  ctx: ScenarioContext,
  c: ReturnType<typeof card>,
  usd: string | null,
  payout: { address: string | null } = { address: walletOf(ctx) },
) {
  return buildRefund({
    sourceKind: 'card_close',
    source: c.cardId,
    userId: ctx.user.userId,
    usd,
    chainId: payout.address ? ctx.chain._id : null,
    payoutAddress: payout.address,
    createdAt: c.closedAt ?? ago(ctx, HOUR_MS),
    marker: ctx.marker,
  });
}

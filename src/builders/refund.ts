import { ObjectId } from 'mongodb';
import type { Marker } from '../db.js';

export type RefundStatus = 'pending' | 'approved' | 'sending' | 'paid';

/** Every field of wallet-be's TevauRefund schema (pinned 4adf1d20), plus timestamps. */
export function buildRefund(p: {
  sourceKind: 'card_close' | 'order';
  source: string;
  userId: ObjectId;
  usd: string | null;
  chainId: ObjectId | null;
  payoutAddress: string | null;
  createdAt: Date;
  marker: Marker;
  status?: RefundStatus;
  tokenAddress?: string | null;
  txHash?: string;
  amountRaw?: string | null;
  nonce?: number | null;
  signedTx?: string | null;
  paidAt?: Date | null;
}) {
  return {
    sourceKind: p.sourceKind,
    sourceCardIdOrOrderCode: p.source,
    userId: p.userId,
    usd: p.usd,
    payoutAddress: p.payoutAddress,
    status: p.status ?? 'pending',
    chainId: p.chainId,
    tokenAddress: p.tokenAddress ?? null,
    // wallet-be leaves txHash unset (not null) until a transfer exists; its unique index is partial on string.
    ...(p.txHash ? { txHash: p.txHash } : {}),
    amountRaw: p.amountRaw ?? null,
    nonce: p.nonce ?? null,
    signedTx: p.signedTx ?? null,
    paidAt: p.paidAt ?? null,
    paidByAdminId: null,
    createdAt: p.createdAt,
    updatedAt: p.paidAt ?? p.createdAt,
    _mock: p.marker,
  };
}

/** USD "12.30" → base units of an 18-decimal token, as an integer string. */
export function usdToRaw(usd: string, decimals = 18): string {
  const [whole, frac = ''] = usd.split('.');
  return (BigInt(whole + frac.padEnd(2, '0')) * 10n ** BigInt(decimals - 2)).toString();
}

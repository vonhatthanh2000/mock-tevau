import { ObjectId } from 'mongodb';
import type { Marker } from '../db.js';

/** Every field of wallet-be's TevauRefund schema (pinned 4adf1d20), plus timestamps; a pending row. */
export function buildPendingCloseRefund(p: {
  cardId: string;
  userId: ObjectId;
  usd: string | null;
  chainId: ObjectId | null;
  payoutAddress: string | null;
  createdAt: Date;
  marker: Marker;
}) {
  return {
    sourceKind: 'card_close',
    sourceCardIdOrOrderCode: p.cardId,
    userId: p.userId,
    usd: p.usd,
    payoutAddress: p.payoutAddress,
    status: 'pending',
    chainId: p.chainId,
    tokenAddress: null,
    amountRaw: null,
    nonce: null,
    signedTx: null,
    paidAt: null,
    paidByAdminId: null,
    createdAt: p.createdAt,
    updatedAt: p.createdAt,
    _mock: p.marker,
  };
}

import { ObjectId } from 'mongodb';
import type { Marker } from '../db.js';

/** Tevau 3.15: an answer is accepted for 290 s after the 3DS webhook. */
export const THREE_DS_WINDOW_MS = 290_000;

export type ThreeDsStatus = 'pending' | 'deciding' | 'approved' | 'rejected' | 'expired';

/** Every field of wallet-be's TevauThreeDsChallenge schema (pinned 4adf1d20), plus timestamps. */
export function buildThreeDs(p: {
  authId: string;
  cardId: string;
  userId: ObjectId;
  cardLastFour: string;
  merchantName: string;
  amount: string;
  createdAt: Date;
  status: ThreeDsStatus;
  marker: Marker;
}) {
  const expiresAt = new Date(p.createdAt.getTime() + THREE_DS_WINDOW_MS);
  return {
    authId: p.authId,
    cardId: p.cardId,
    userId: p.userId,
    cardLastFour: p.cardLastFour,
    merchantName: p.merchantName,
    amount: p.amount,
    currency: 'USD',
    // Tevau 8.4 sends all four as epoch milliseconds; wallet-be keeps them as text and never derives expiry from them.
    tevauTimes: {
      expiredTime: String(expiresAt.getTime()),
      createdTime: String(p.createdAt.getTime()),
      expireTimeStamp: String(expiresAt.getTime()),
      createTimeStamp: String(p.createdAt.getTime()),
    },
    expiresAt,
    status: p.status,
    attemptedApprove: null,
    decidedBy: null,
    decidedAt: null,
    createdAt: p.createdAt,
    updatedAt: p.createdAt,
    _mock: p.marker,
  };
}

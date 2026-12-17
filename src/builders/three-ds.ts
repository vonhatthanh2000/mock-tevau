import { ObjectId } from 'mongodb';
import type { Marker } from '../db.js';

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
  expiresAt: Date;
  status: ThreeDsStatus;
  marker: Marker;
}) {
  return {
    authId: p.authId,
    cardId: p.cardId,
    userId: p.userId,
    cardLastFour: p.cardLastFour,
    merchantName: p.merchantName,
    amount: p.amount,
    currency: 'USD',
    // Kept as Tevau would send them (text); wallet-be never derives expiry from these.
    tevauTimes: {
      expiredTime: p.expiresAt.toISOString().replace('T', ' ').slice(0, 19),
      createdTime: p.createdAt.toISOString().replace('T', ' ').slice(0, 19),
      expireTimeStamp: String(p.expiresAt.getTime()),
      createTimeStamp: String(p.createdAt.getTime()),
    },
    expiresAt: p.expiresAt,
    status: p.status,
    attemptedApprove: null,
    decidedBy: null,
    decidedAt: null,
    createdAt: p.createdAt,
    updatedAt: p.createdAt,
    _mock: p.marker,
  };
}

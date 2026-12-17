import { ObjectId } from 'mongodb';
import type { Marker } from '../db.js';

/** Every field of wallet-be's TevauCard schema (pinned 4adf1d20), plus timestamps. */
export function buildCard(p: {
  userId: ObjectId;
  cardId: string;
  lastFour: string;
  lifecycle: 'open' | 'closing' | 'closed';
  lastKnownTevauStatus: string | null;
  closedAt: Date | null;
  createdAt: Date;
  marker: Marker;
}) {
  return {
    userId: p.userId,
    cardId: p.cardId,
    kind: 'virtual',
    cardNumberLastFour: p.lastFour,
    lastKnownTevauStatus: p.lastKnownTevauStatus,
    lifecycle: p.lifecycle,
    closedAt: p.closedAt,
    riskHoldSince: null,
    frozenBy: null,
    notifiedFreezeStatus: null,
    createdAt: p.createdAt,
    updatedAt: p.closedAt ?? p.createdAt,
    _mock: p.marker,
  };
}

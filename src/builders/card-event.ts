import type { Marker } from '../db.js';

/** Every field of wallet-be's TevauCardEvent schema (pinned 4adf1d20); createdAt only, no updatedAt. */
export function buildCardEvent(p: { eventType: string; cardId: string; reference: string; createdAt: Date; marker: Marker }) {
  return {
    eventType: p.eventType,
    cardId: p.cardId,
    reference: p.reference,
    createdAt: p.createdAt,
    _mock: p.marker,
  };
}

import { ObjectId } from 'mongodb';
import type { Marker } from '../db.js';

export type EventType =
  | 'Authorization'
  | 'Additional Authorization'
  | 'Advice'
  | 'Clearing'
  | 'Reversal'
  | 'Refund';

export interface EventInput {
  eventType: EventType;
  at: Date;
  /** Card-currency amount: principal/transAmount on Authorization/Clearing, else refund/reversal. */
  amount: string;
  status?: number | null;
  subStatus?: number | null;
  failureReason?: string | null;
}

/** Every field of wallet-be's TevauTransactionEvent (pinned 4adf1d20). */
export function buildEvent(subOrderId: string, e: EventInput) {
  const isCharge = e.eventType !== 'Refund' && e.eventType !== 'Reversal';
  return {
    subOrderId,
    eventType: e.eventType,
    status: e.status ?? null,
    subStatus: e.subStatus ?? null,
    subType: null,
    transAmount: isCharge ? e.amount : null,
    principal: isCharge ? e.amount : null,
    fxFee: null,
    authorizationFee: null,
    atmFee: null,
    cardFixedAmount: null,
    refund: e.eventType === 'Refund' ? e.amount : null,
    reversal: e.eventType === 'Reversal' ? e.amount : null,
    failureReason: e.failureReason ?? null,
    at: e.at,
  };
}

/** Every field of wallet-be's TevauTransaction schema (pinned 4adf1d20), plus timestamps. */
export function buildTransaction(p: {
  orderId: string;
  subOrderIds: () => string;
  cardId: string;
  userId: ObjectId;
  merchantName: string;
  events: EventInput[];
  marker: Marker;
}) {
  const events = p.events.map((e) => buildEvent(p.subOrderIds(), e));
  const times = events.map((e) => e.at.getTime());
  const occurredAt = new Date(Math.min(...times));
  return {
    orderId: p.orderId,
    cardId: p.cardId,
    userId: p.userId,
    transCurrency: 'USD',
    merchantName: p.merchantName,
    merchantCountry: 'US',
    merchantCity: 'San Francisco',
    mccCode: '5734',
    channel: 'ecommerce',
    events,
    occurredAt,
    createdAt: occurredAt,
    updatedAt: new Date(Math.max(...times)),
    _mock: p.marker,
  };
}

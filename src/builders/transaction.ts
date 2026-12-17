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
  /** Card amount in USD (Tevau's `principal`, or the refunded / reversed amount). */
  amount: string;
  /** Merchant amount in the purchase's `transCurrency`; defaults to `amount` (a USD purchase). */
  merchantAmount?: string;
  /** Tevau reports a USD purchase fee as fxFee too; "0" when none. */
  fxFee?: string;
  /** A failed Authorization (status 2, subType 13). */
  declined?: boolean;
  failureReason?: string | null;
}

/**
 * Tevau 8.5 codes per event (docs checked 2026-12-17, PLAN Decisions → Data shapes).
 * wallet-be stores subStatus as a number and subType as text.
 */
const CODES: Record<EventType, { status: number; subStatus: number | null; subType: string }> = {
  Authorization: { status: 1, subStatus: 5, subType: '1' },
  'Additional Authorization': { status: 1, subStatus: 4, subType: '2' },
  Advice: { status: 1, subStatus: 1, subType: '12' },
  Clearing: { status: 1, subStatus: 1, subType: '12' },
  Reversal: { status: 2, subStatus: 2, subType: '5' },
  Refund: { status: 2, subStatus: null, subType: '9' },
};
const DECLINED = { status: 2, subType: '13' };

/** Every field of wallet-be's TevauTransactionEvent (pinned 4adf1d20). */
export function buildEvent(subOrderId: string, e: EventInput) {
  const isCharge = e.eventType !== 'Refund' && e.eventType !== 'Reversal';
  const codes = { ...CODES[e.eventType], ...(e.declined ? DECLINED : {}) };
  return {
    subOrderId,
    eventType: e.eventType,
    status: codes.status,
    subStatus: codes.subStatus,
    subType: codes.subType,
    transAmount: isCharge ? (e.merchantAmount ?? e.amount) : null,
    principal: isCharge ? e.amount : null,
    fxFee: e.fxFee ?? '0',
    authorizationFee: '0',
    atmFee: '0',
    cardFixedAmount: '0',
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
  /** Merchant currency; USD unless the purchase was abroad. */
  transCurrency?: string;
  merchantCountry?: string;
  merchantCity?: string;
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
    transCurrency: p.transCurrency ?? 'USD',
    merchantName: p.merchantName,
    merchantCountry: p.merchantCountry ?? 'US',
    merchantCity: p.merchantCity ?? 'San Francisco',
    mccCode: '5734',
    channel: 'ECOMMERCE',
    events,
    occurredAt,
    createdAt: occurredAt,
    updatedAt: new Date(Math.max(...times)),
    _mock: p.marker,
  };
}

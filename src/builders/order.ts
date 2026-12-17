import { ObjectId } from 'mongodb';
import type { Marker } from '../db.js';
import { mockAddress } from '../refs.js';
import { usdToRaw } from './refund.js';

/** Fixed, valid mock addresses: wallet-be ABI-encodes receiveAddress for unpaid orders. */
export const MOCK_USDT_ADDRESS = mockAddress('tevau-mock:usdt');
export const MOCK_RECEIVE_ADDRESS = mockAddress('tevau-mock:receive');
/** wallet-be's ORDER_TTL_MS (src/tevau-card/order/tevau-order.service.ts). */
export const ORDER_TTL_MS = 30 * 60 * 1000;

export type OrderStatus =
  | 'awaiting_payment' | 'submitted' | 'paid' | 'fulfilling'
  | 'completed' | 'expired' | 'needs_ops' | 'refunded';

/** Every field of wallet-be's TevauOrder schema (pinned 4adf1d20), plus timestamps. */
export function buildOrder(p: {
  orderCode: string;
  userId: ObjectId;
  kind: 'open_card' | 'topup';
  chainId: ObjectId;
  payerAddress: string;
  payUsd: string;
  feeUsd: string;
  cardUsd: string;
  cardId: string | null;
  status: OrderStatus;
  createdAt: Date;
  marker: Marker;
  txHash?: string;
  isPaid?: boolean;
  tevauOrderNo?: string | null;
  fulfillAttempts?: number;
  lastError?: string | null;
  updatedAt?: Date;
}) {
  const amountRaw = usdToRaw(p.payUsd);
  return {
    orderCode: p.orderCode,
    userId: p.userId,
    kind: p.kind,
    chain: 'BSC',
    chainId: p.chainId,
    payerAddress: p.payerAddress,
    tokenAddress: MOCK_USDT_ADDRESS,
    receiveAddress: MOCK_RECEIVE_ADDRESS,
    tokenDecimals: 18,
    amountRaw,
    payUsd: p.payUsd,
    feeUsd: p.feeUsd,
    cardUsd: p.cardUsd,
    cardId: p.cardId,
    openCardRequest: null,
    expiresAt: new Date(p.createdAt.getTime() + ORDER_TTL_MS),
    status: p.status,
    ...(p.txHash ? { txHash: p.txHash } : {}),
    paidAmountRaw: p.isPaid ? amountRaw : null,
    tevauOrderNo: p.tevauOrderNo ?? null,
    fulfillAttempts: p.fulfillAttempts ?? 0,
    fulfillStartedAt: null,
    nextAttemptAt: null,
    lastError: p.lastError ?? null,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt ?? p.createdAt,
    _mock: p.marker,
  };
}

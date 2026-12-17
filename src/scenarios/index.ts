import type { ObjectId } from 'mongodb';
import type { CollectionName, Marker } from '../db.js';
import type { BscChain, ScenarioUser } from '../refs.js';
import { refundToSend } from './refund-to-send.js';
import {
  refundAmountUnknown,
  refundBlocked,
  refundInFlight,
  refundLate,
  refundOnHold,
  refundOrder,
} from './refunds-admin.js';
import {
  cardActive,
  cardFrozen,
  cardPendingPurchase,
  cardRiskHold,
  kycRejected,
  kycUnverified,
  threeDs,
  topupOrders,
} from './wallet.js';

export interface ScenarioContext {
  user: ScenarioUser;
  chain: BscChain;
  now: Date;
  marker: Marker;
  /** Unique per run: `MOCK-<serial>-<n>` ids never collide across runs. */
  nextId: (prefix: string) => string;
  /** Fake `0x` + 64-hex tx hash derived from the run counter; never a real hash. */
  nextTxHash: () => string;
  roleId: ObjectId | null;
  /** An open card this user got earlier in the run (e.g. from card-active), for top-ups; else null. */
  runCardId: () => string | null;
}

export type ScenarioDocs = Partial<Record<CollectionName, Record<string, unknown>[]>>;

export interface Scenario {
  name: string;
  description: string;
  /** Only shows an account state: skipped (with a warning) when the user already has an account. */
  accountOnly?: boolean;
  build(ctx: ScenarioContext): ScenarioDocs;
}

/** `--all` runs these, in this order. */
export const ALL_SCENARIOS: Scenario[] = [
  refundToSend,
  refundOnHold,
  refundLate,
  refundAmountUnknown,
  refundBlocked,
  refundOrder,
  kycUnverified,
  kycRejected,
  cardActive,
  cardPendingPurchase,
  cardFrozen,
  cardRiskHold,
  threeDs,
  topupOrders,
];

/** Opt-in only (`--include-in-flight`): never part of `--all`. */
export const OPT_IN_SCENARIOS: Scenario[] = [refundInFlight];

export const SCENARIOS: Scenario[] = [...ALL_SCENARIOS, ...OPT_IN_SCENARIOS];

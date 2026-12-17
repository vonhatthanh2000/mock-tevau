import type { ObjectId } from 'mongodb';
import type { CollectionName, Marker } from '../db.js';
import type { BscChain, MockUser } from '../refs.js';
import { refundToSend } from './refund-to-send.js';

export interface ScenarioContext {
  user: MockUser;
  chain: BscChain;
  now: Date;
  marker: Marker;
  /** Unique per run: `MOCK-<serial>-<n>` ids never collide across runs. */
  nextId: (prefix: string) => string;
  roleId: ObjectId | null;
}

export type ScenarioDocs = Partial<Record<CollectionName, Record<string, unknown>[]>>;

export interface Scenario {
  name: string;
  description: string;
  build(ctx: ScenarioContext): ScenarioDocs;
}

export const SCENARIOS: Scenario[] = [refundToSend];

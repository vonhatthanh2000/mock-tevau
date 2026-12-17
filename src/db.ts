import { Db, MongoClient } from 'mongodb';
import type { Config } from './config.js';

export const TOOL = 'tevau-mock';

/** Every collection the seeder writes; wipe and list walk these. */
export const COLLECTIONS = [
  'users',
  'wallets',
  'tevau_accounts',
  'tevau_cards',
  'tevau_card_events',
  'tevau_orders',
  'tevau_transactions',
  'tevau_three_ds_challenges',
  'tevau_refunds',
] as const;
export type CollectionName = (typeof COLLECTIONS)[number];

export interface Marker {
  tool: typeof TOOL;
  scenario: string;
  runId: string;
}

export const MOCK_FILTER = { '_mock.tool': TOOL };

export async function connect(config: Config): Promise<{ client: MongoClient; db: Db }> {
  const client = new MongoClient(config.mongoUri, { serverSelectionTimeoutMS: 5000 });
  await client.connect();
  return { client, db: client.db(config.dbName) };
}

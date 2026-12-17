import { Db, ObjectId } from 'mongodb';
import { createHash } from 'node:crypto';
import type { Marker } from './db.js';

export interface BscChain {
  _id: ObjectId;
  name: string;
  chainId: string;
}

export interface MockUser {
  userId: ObjectId;
  walletAddress: string;
}

/** Same query as wallet-be's bscChain() (src/family-wallet/stampy-airdrop/stampy-bsc.ts). */
export async function resolveBscChain(db: Db, network: string): Promise<BscChain> {
  const chains = await db
    .collection('chains')
    .find({ chainType: 'EVM', chainId: { $in: ['38', '61'] }, network, isActive: true })
    .toArray();
  if (chains.length !== 1) {
    throw new Error(`Expected one active BSC chain on network "${network}", found ${chains.length}`);
  }
  const [chain] = chains;
  return { _id: chain._id, name: chain.name, chainId: chain.chainId };
}

/** Valid 0x + 40 hex, stable for the same seed text. */
export function mockAddress(seed: string): string {
  return '0x' + createHash('sha256').update(seed).digest('hex').slice(0, 40);
}

/** A mock user plus an active BSC wallet on the chosen chain. */
export function buildMockUser(params: {
  scenario: string;
  serial: string;
  chain: BscChain;
  roleId: ObjectId | null;
  now: Date;
  marker: Marker;
}): { user: Record<string, unknown>; wallet: Record<string, unknown>; ref: MockUser } {
  const { scenario, serial, chain, roleId, now, marker } = params;
  const userId = new ObjectId();
  const walletAddress = mockAddress(String(userId));
  const title = scenario.replace(/(^|-)(\w)/g, (_m, dash: string, c: string) => (dash ? ' ' : '') + c.toUpperCase());
  const user = {
    _id: userId,
    telegramId: `MOCK-${serial}`,
    // users.referralCode is unique and not sparse, and a real user already holds the null slot.
    referralCode: `MOCK-${serial}`,
    username: `mock_${scenario.replace(/-/g, '_')}`,
    displayName: `Mock ${title}`,
    firstName: 'Mock',
    isActive: true,
    role: roleId,
    createdAt: now,
    updatedAt: now,
    _mock: marker,
  };
  const wallet = {
    userId,
    chain: 'BSC',
    chainId: chain._id,
    address: walletAddress,
    isActive: true,
    isHidden: false,
    selected: false,
    createdAt: now,
    updatedAt: now,
    _mock: marker,
  };
  return { user, wallet, ref: { userId, walletAddress } };
}

/** wallet-be gives new users the role named "user"; null if the local DB has none. */
export async function resolveUserRole(db: Db): Promise<ObjectId | null> {
  const role = await db.collection('roles').findOne({ name: 'user' });
  return role?._id ?? null;
}

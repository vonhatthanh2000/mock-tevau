import { Db, ObjectId } from 'mongodb';
import { createHash } from 'node:crypto';
import type { Marker } from './db.js';

export interface BscChain {
  _id: ObjectId;
  name: string;
  chainId: string;
}

/** The user a scenario writes for: a mock user, or an existing one picked with --user. */
export interface ScenarioUser {
  userId: ObjectId;
  /** Active BSC wallet on the chosen chain; null only for an existing user who has none. */
  walletAddress: string | null;
  /** How the user was named on the command line, for messages. */
  label: string;
  /** Already has a tevau_accounts row (unique per user): scenarios reuse it instead of inserting. */
  hasAccount: boolean;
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
  userId: ObjectId;
  chain: BscChain;
  roleId: ObjectId | null;
  now: Date;
  marker: Marker;
}): { user: Record<string, unknown>; wallet: Record<string, unknown>; ref: ScenarioUser } {
  const { scenario, serial, userId, chain, roleId, now, marker } = params;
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
  return { user, wallet, ref: { userId, walletAddress, label: `mock ${scenario}`, hasAccount: false } };
}

/** wallet-be gives new users the role named "user"; null if the local DB has none. */
export async function resolveUserRole(db: Db): Promise<ObjectId | null> {
  const role = await db.collection('roles').findOne({ name: 'user' });
  return role?._id ?? null;
}

/** `--user <ObjectId|username|telegramId>`: exactly one existing user, and its active BSC wallet if any. */
export async function resolveExistingUser(db: Db, ref: string, chain: BscChain): Promise<ScenarioUser> {
  const or: Record<string, unknown>[] = [{ username: ref }, { telegramId: ref }];
  if (/^[0-9a-f]{24}$/i.test(ref)) or.unshift({ _id: new ObjectId(ref) });
  const users = await db.collection('users').find({ $or: or }, { projection: { _id: 1 } }).limit(2).toArray();
  if (users.length === 0) throw new Error(`--user ${ref}: no user with that id, username or telegramId`);
  if (users.length > 1) throw new Error(`--user ${ref}: matches several users; pass the ObjectId`);
  const userId = users[0]._id as ObjectId;
  const wallet = await db
    .collection('wallets')
    .findOne({ userId, chain: 'BSC', chainId: chain._id, isActive: true }, { sort: { createdAt: 1 } });
  const account = await db.collection('tevau_accounts').findOne({ userId }, { projection: { _id: 1 } });
  return { userId, walletAddress: wallet?.address ?? null, label: ref, hasAccount: !!account };
}

/** ObjectId = `now` in seconds + 8 bytes hashed from the seed: same `now` and seed, same id. */
export function mockObjectId(now: Date, seed: string): ObjectId {
  const time = Math.floor(now.getTime() / 1000).toString(16).padStart(8, '0');
  return new ObjectId(time + createHash('sha256').update(seed).digest('hex').slice(0, 16));
}

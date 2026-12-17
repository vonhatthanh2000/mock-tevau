import type { Db, ObjectId } from 'mongodb';
import { createHash } from 'node:crypto';
import { COLLECTIONS, CollectionName, Marker, TOOL } from './db.js';
import { BscChain, buildMockUser, mockObjectId, ScenarioUser } from './refs.js';
import type { Scenario, ScenarioDocs } from './scenarios/index.js';

export interface SeedInput {
  scenarios: Scenario[];
  chain: BscChain;
  roleId: ObjectId | null;
  now: Date;
  /** Existing users from --user: every scenario runs once per user. Empty → one mock user per scenario. */
  users?: ScenarioUser[];
}

export interface PlannedScenario {
  scenario: string;
  userId: ObjectId;
  userLabel: string;
  docs: ScenarioDocs;
}

export interface SeedPlan {
  runId: string;
  scenarios: PlannedScenario[];
  /** Scenarios skipped because they only show an account state the user already has. */
  warnings: string[];
}

/** Pure: builds every document of the run, nothing is written. */
export function planSeed({ scenarios, chain, roleId, now, users = [] }: SeedInput): SeedPlan {
  const runId = now.toISOString();
  const serial = String(now.getTime());
  let counter = 0;
  const nextId = (prefix: string) => `MOCK-${prefix}-${serial}-${++counter}`;
  const nextTxHash = () =>
    '0x' + createHash('sha256').update(`tevau-mock:tx:${serial}:${++counter}`).digest('hex');
  const warnings: string[] = [];
  const accountOf = new Set<string>();
  const openCardsOf = new Map<string, string[]>();
  const plan = (scenario: Scenario, user: ScenarioUser, userDocs: ScenarioDocs): PlannedScenario | null => {
    const key = String(user.userId);
    const marker: Marker = { tool: TOOL, scenario: scenario.name, runId };
    const runCardId = () => openCardsOf.get(key)?.[0] ?? null;
    const built = scenario.build({ user, chain, now, marker, nextId, nextTxHash, roleId, runCardId });
    // One tevau_accounts row per user (unique userId): the first one of the run, or the existing one, wins.
    if (built.tevau_accounts?.length && (user.hasAccount || accountOf.has(key))) {
      if (scenario.accountOnly) {
        warnings.push(`${scenario.name} skipped for user ${user.label}: the user already has a Tevau account`);
        return null;
      }
      delete built.tevau_accounts;
    }
    if (built.tevau_accounts?.length) accountOf.add(key);
    const openCards = (built.tevau_cards ?? []).filter((c) => c.lifecycle === 'open').map((c) => String(c.cardId));
    openCardsOf.set(key, [...(openCardsOf.get(key) ?? []), ...openCards]);
    return { scenario: scenario.name, userId: user.userId, userLabel: user.label, docs: { ...userDocs, ...built } };
  };
  const planned =
    users.length > 0
      ? users.flatMap((user) => scenarios.map((s) => plan(s, user, {})))
      : scenarios.map((scenario) => {
          const marker: Marker = { tool: TOOL, scenario: scenario.name, runId };
          const userSerial = `${serial}-${++counter}`;
          const userId = mockObjectId(now, `tevau-mock:user:${userSerial}`);
          const mock = buildMockUser({ scenario: scenario.name, serial: userSerial, userId, chain, roleId, now, marker });
          return plan(scenario, mock.ref, { users: [mock.user], wallets: [mock.wallet] });
        });
  return { runId, scenarios: planned.filter((p): p is PlannedScenario => p !== null), warnings };
}

export type InsertedIds = Partial<Record<CollectionName, ObjectId[]>>;

/**
 * Inserts the plan scenario by scenario. On any error every row of this runId is deleted again,
 * and the error names the scenario that hit it.
 */
export async function writeSeed(db: Db, plan: SeedPlan): Promise<InsertedIds[]> {
  // The rollback deletes by runId, so a runId must never be shared with rows already there (a repeated --now).
  for (const collection of COLLECTIONS) {
    const existing = await db.collection(collection).findOne({ '_mock.tool': TOOL, '_mock.runId': plan.runId });
    if (existing) {
      throw new Error(`Run ${plan.runId} is already seeded (${collection}); wipe first or pick another --now`);
    }
  }
  const inserted: InsertedIds[] = [];
  for (const planned of plan.scenarios) {
    try {
      const ids: InsertedIds = {};
      for (const [collection, rows] of Object.entries(planned.docs) as [CollectionName, Record<string, unknown>[]][]) {
        if (!rows?.length) continue;
        const result = await db.collection(collection).insertMany(rows);
        ids[collection] = Object.values(result.insertedIds);
      }
      inserted.push(ids);
    } catch (error) {
      await deleteRun(db, plan.runId);
      throw new Error(`Scenario ${planned.scenario} (user ${planned.userLabel}) failed, run ${plan.runId} rolled back: ${(error as Error).message}`);
    }
  }
  return inserted;
}

export async function deleteRun(db: Db, runId: string): Promise<void> {
  for (const collection of COLLECTIONS) {
    await db.collection(collection).deleteMany({ '_mock.tool': TOOL, '_mock.runId': runId });
  }
}

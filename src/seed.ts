import type { Db, ObjectId } from 'mongodb';
import { COLLECTIONS, CollectionName, Marker, TOOL } from './db.js';
import { BscChain, buildMockUser } from './refs.js';
import type { Scenario, ScenarioDocs } from './scenarios/index.js';

export interface SeedInput {
  scenarios: Scenario[];
  chain: BscChain;
  roleId: ObjectId | null;
  now: Date;
}

export interface PlannedScenario {
  scenario: string;
  userId: ObjectId;
  docs: ScenarioDocs;
}

export interface SeedPlan {
  runId: string;
  scenarios: PlannedScenario[];
}

/** Pure: builds every document of the run, nothing is written. */
export function planSeed({ scenarios, chain, roleId, now }: SeedInput): SeedPlan {
  const runId = now.toISOString();
  const serial = String(now.getTime());
  let counter = 0;
  const nextId = (prefix: string) => `MOCK-${prefix}-${serial}-${++counter}`;
  return {
    runId,
    scenarios: scenarios.map((scenario) => {
      const marker: Marker = { tool: TOOL, scenario: scenario.name, runId };
      const mock = buildMockUser({
        scenario: scenario.name,
        serial: `${serial}-${++counter}`,
        chain,
        roleId,
        now,
        marker,
      });
      const built = scenario.build({ user: mock.ref, chain, now, marker, nextId, roleId });
      return {
        scenario: scenario.name,
        userId: mock.ref.userId,
        docs: { users: [mock.user], wallets: [mock.wallet], ...built },
      };
    }),
  };
}

export type InsertedIds = Partial<Record<CollectionName, ObjectId[]>>;

/**
 * Inserts the plan scenario by scenario. On any error every row of this runId is deleted again,
 * and the error names the scenario that hit it.
 */
export async function writeSeed(db: Db, plan: SeedPlan): Promise<Map<string, InsertedIds>> {
  const inserted = new Map<string, InsertedIds>();
  for (const planned of plan.scenarios) {
    try {
      const ids: InsertedIds = {};
      for (const [collection, rows] of Object.entries(planned.docs) as [CollectionName, Record<string, unknown>[]][]) {
        if (!rows?.length) continue;
        const result = await db.collection(collection).insertMany(rows);
        ids[collection] = Object.values(result.insertedIds);
      }
      inserted.set(planned.scenario, ids);
    } catch (error) {
      await deleteRun(db, plan.runId);
      throw new Error(`Scenario ${planned.scenario} failed, run ${plan.runId} rolled back: ${(error as Error).message}`);
    }
  }
  return inserted;
}

export async function deleteRun(db: Db, runId: string): Promise<void> {
  for (const collection of COLLECTIONS) {
    await db.collection(collection).deleteMany({ '_mock.tool': TOOL, '_mock.runId': runId });
  }
}

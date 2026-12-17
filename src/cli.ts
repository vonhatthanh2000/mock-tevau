import type { Db } from 'mongodb';
import { loadConfig } from './config.js';
import { COLLECTIONS, connect, MOCK_FILTER } from './db.js';
import { resolveBscChain, resolveUserRole } from './refs.js';
import { SCENARIOS } from './scenarios/index.js';
import { planSeed, writeSeed } from './seed.js';

interface Args {
  command: string | undefined;
  positionals: string[];
  env?: string;
}

function parseArgs(argv: string[]): Args {
  const [command, ...rest] = argv;
  const positionals: string[] = [];
  let env: string | undefined;
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '--env') env = rest[++i];
    else positionals.push(rest[i]);
  }
  return { command, positionals, env };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.command === 'scenarios') {
    for (const s of SCENARIOS) console.log(`${s.name.padEnd(24)} ${s.description}`);
    return;
  }
  if (!['seed', 'list', 'wipe'].includes(args.command ?? '')) {
    throw new Error('Usage: tevau-mock <scenarios|seed <scenario...>|list|wipe> [--env <path>]');
  }
  const config = loadConfig(args.env);
  console.log(`db ${config.dbName} @ ${config.hosts.join(',')}`);
  const { client, db } = await connect(config);
  try {
    if (args.command === 'seed') await seed(db, config.bscNetwork, args.positionals);
    if (args.command === 'list') await list(db);
    if (args.command === 'wipe') await wipe(db);
  } finally {
    await client.close();
  }
}

async function seed(db: Db, network: string, names: string[]) {
  if (names.length === 0) throw new Error('seed needs at least one scenario name');
  const scenarios = names.map((name) => {
    const found = SCENARIOS.find((s) => s.name === name);
    if (!found) throw new Error(`Unknown scenario "${name}"; see \`tevau-mock scenarios\``);
    return found;
  });
  const chain = await resolveBscChain(db, network);
  const roleId = await resolveUserRole(db);
  const plan = planSeed({ scenarios, chain, roleId, now: new Date() });
  console.log(`chain ${chain.name} (${chain.chainId}) · runId ${plan.runId}`);
  const inserted = await writeSeed(db, plan);
  for (const planned of plan.scenarios) {
    const ids = inserted.get(planned.scenario) ?? {};
    const cardIds = (planned.docs.tevau_cards ?? []).map((card) => card.cardId);
    console.log(`\n${planned.scenario}`);
    console.log(`  user     ${planned.userId}`);
    console.log(`  cards    ${cardIds.join(', ') || '-'}`);
    console.log(`  refunds  ${(ids.tevau_refunds ?? []).join(', ') || '-'}`);
  }
}

async function list(db: Db) {
  for (const collection of COLLECTIONS) {
    const groups = await db
      .collection(collection)
      .aggregate<{ _id: string; n: number }>([
        { $match: MOCK_FILTER },
        { $group: { _id: '$_mock.scenario', n: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ])
      .toArray();
    const total = groups.reduce((sum, g) => sum + g.n, 0);
    const detail = groups.map((g) => `${g._id}: ${g.n}`).join(', ');
    console.log(`${collection.padEnd(28)} ${String(total).padStart(4)}${detail ? `  (${detail})` : ''}`);
  }
}

async function wipe(db: Db) {
  for (const collection of COLLECTIONS) {
    const { deletedCount } = await db.collection(collection).deleteMany(MOCK_FILTER);
    console.log(`${collection.padEnd(28)} deleted ${deletedCount}`);
  }
}

main().catch((error: Error) => {
  console.error(`error: ${error.message}`);
  process.exit(1);
});

import { resolve } from 'node:path';
import type { Db } from 'mongodb';
import { loadConfig } from './config.js';
import { COLLECTIONS, connect, MOCK_FILTER } from './db.js';
import { resolveBscChain, resolveExistingUser, resolveUserRole } from './refs.js';
import { ALL_SCENARIOS, OPT_IN_SCENARIOS, SCENARIOS } from './scenarios/index.js';
import { IN_FLIGHT_WARNING, refundInFlight } from './scenarios/refunds-admin.js';
import { planSeed, writeSeed } from './seed.js';

interface Args {
  command: string | undefined;
  positionals: string[];
  env?: string;
  users: string[];
  all: boolean;
  includeInFlight: boolean;
  now?: Date;
}

function parseArgs(argv: string[]): Args {
  const [command, ...rest] = argv;
  const args: Args = { command, positionals: [], users: [], all: false, includeInFlight: false };
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    const value = () => {
      const next = rest[++i];
      if (!next || next.startsWith('--')) throw new Error(`${arg} needs a value`);
      return next;
    };
    // npm run starts in the package folder; INIT_CWD is where the command was typed.
    if (arg === '--env') args.env = resolve(process.env.INIT_CWD ?? process.cwd(), value());
    else if (arg === '--user') args.users.push(value());
    else if (arg === '--all') args.all = true;
    else if (arg === '--include-in-flight') args.includeInFlight = true;
    else if (arg === '--now') {
      const raw = value();
      const now = new Date(raw);
      if (Number.isNaN(now.getTime())) throw new Error(`--now ${raw} is not an ISO date`);
      args.now = now;
    }
    else if (arg.startsWith('--')) throw new Error(`Unknown option ${arg}`);
    else args.positionals.push(arg);
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.command === 'scenarios') {
    for (const s of SCENARIOS) console.log(`${s.name.padEnd(24)} ${s.description}`);
    return;
  }
  if (!['seed', 'list', 'wipe'].includes(args.command ?? '')) {
    throw new Error('Usage: tevau-mock scenarios | seed (<scenario...> | --all) [--user <id|username|telegramId>]... [--include-in-flight] [--now <iso>] | list | wipe   [--env <path>]');
  }
  const config = loadConfig(args.env);
  console.log(`db ${config.dbName} @ ${config.hosts.join(',')}`);
  const { client, db } = await connect(config);
  try {
    if (args.command === 'seed') await seed(db, config.bscNetwork, args);
    if (args.command === 'list') await list(db);
    if (args.command === 'wipe') await wipe(db);
  } finally {
    await client.close();
  }
}

async function seed(db: Db, network: string, args: Args) {
  const names = args.positionals;
  if (args.all && names.length > 0) throw new Error('Use either --all or scenario names, not both');
  if (!args.all && names.length === 0) throw new Error('seed needs scenario names or --all');
  const named = names.map((name) => {
    const found = SCENARIOS.find((s) => s.name === name);
    if (!found) throw new Error(`Unknown scenario "${name}"; see \`tevau-mock scenarios\``);
    return found;
  });
  const scenarios = args.all ? [...ALL_SCENARIOS] : named;
  for (const optIn of OPT_IN_SCENARIOS) {
    const isNamed = scenarios.includes(optIn);
    if (isNamed && !args.includeInFlight) throw new Error(`${optIn.name} needs --include-in-flight`);
    if (args.all && args.includeInFlight) scenarios.push(optIn);
  }
  if (scenarios.includes(refundInFlight)) console.warn(`WARNING ${IN_FLIGHT_WARNING}`);

  const chain = await resolveBscChain(db, network);
  const roleId = await resolveUserRole(db);
  const resolved = await Promise.all(args.users.map((ref) => resolveExistingUser(db, ref, chain)));
  // The same person named twice (e.g. by username and by id) gets the scenarios once.
  const users = resolved.filter((u, i) => resolved.findIndex((o) => o.userId.equals(u.userId)) === i);
  if (args.now) {
    console.warn(`WARNING --now ${args.now.toISOString()}: wallet-be compares against its own clock, so rows can look expired or stale`);
  }
  const plan = planSeed({ scenarios, chain, roleId, now: args.now ?? new Date(), users });
  console.log(`chain ${chain.name} (${chain.chainId}) · runId ${plan.runId}`);
  for (const warning of plan.warnings) console.warn(`WARNING ${warning}`);
  const inserted = await writeSeed(db, plan);
  plan.scenarios.forEach((planned, i) => {
    const cardIds = (planned.docs.tevau_cards ?? []).map((card) => card.cardId);
    console.log(`\n${planned.scenario}`);
    console.log(`  user     ${planned.userId} (${planned.userLabel})`);
    console.log(`  cards    ${cardIds.join(', ') || '-'}`);
    console.log(`  refunds  ${(inserted[i].tevau_refunds ?? []).join(', ') || '-'}`);
  });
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

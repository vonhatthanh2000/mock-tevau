import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'dotenv';

/** tevau-mock's own `.env`, found from this file so the shell's working directory doesn't matter. */
export const DEFAULT_ENV_PATH = resolve(dirname(fileURLToPath(import.meta.url)), '..', '.env');
const SETUP_HINT = 'copy .env.example to .env and set MONGO_URI to the local Mongo admin-be/wallet-be use';
const LOCAL_HOSTS = ['localhost', '127.0.0.1'];

export interface Config {
  mongoUri: string;
  dbName: string;
  hosts: string[];
  bscNetwork: string;
}

/** Reads MONGO_URI + TEVAU_BSC_NETWORK from the env file; refuses any non-local host before connecting. */
export function loadConfig(envPath = DEFAULT_ENV_PATH): Config {
  const path = resolve(envPath);
  if (!existsSync(path)) throw new Error(`No env file at ${path}: ${SETUP_HINT}`);
  const env = parse(readFileSync(path));
  if (!env.MONGO_URI) throw new Error(`MONGO_URI missing in ${path}: ${SETUP_HINT}`);
  return { ...assertLocalUri(env.MONGO_URI), bscNetwork: env.TEVAU_BSC_NETWORK || 'testnet' };
}

/**
 * Only `mongodb://` with every host `localhost` or `127.0.0.1` (any port) passes. `mongodb+srv://`
 * is refused outright: its real hosts come from DNS, so they can't be checked here.
 */
export function assertLocalUri(uri: string): { mongoUri: string; dbName: string; hosts: string[] } {
  const scheme = 'mongodb://';
  if (!uri.startsWith(scheme)) {
    throw new Error('Refusing MONGO_URI: only mongodb:// URIs to localhost are allowed');
  }
  const rest = uri.slice(scheme.length);
  const authorityEnd = firstIndex(rest, ['/', '?']);
  const authority = rest.slice(0, authorityEnd);
  // Credentials end at the last '@'; anything before it is never a host.
  const hostList = authority.slice(authority.lastIndexOf('@') + 1);
  const hosts = hostList.split(',');
  const nonLocal = hosts.filter((host) => !isLocalHost(host));
  if (hosts.length === 0 || nonLocal.length > 0) {
    throw new Error(`Refusing non-local Mongo host(s): ${nonLocal.join(', ') || '(none)'}`);
  }
  const path = rest.slice(authorityEnd);
  const dbName = path.startsWith('/') ? decodeURIComponent(path.slice(1).split('?')[0]) : '';
  return { mongoUri: uri, dbName: dbName || 'test', hosts };
}

function isLocalHost(hostPort: string): boolean {
  const match = /^([^:]+)(?::(\d{1,5}))?$/.exec(hostPort);
  return !!match && LOCAL_HOSTS.includes(match[1].toLowerCase());
}

function firstIndex(text: string, chars: string[]): number {
  const found = chars.map((c) => text.indexOf(c)).filter((i) => i >= 0);
  return found.length ? Math.min(...found) : text.length;
}

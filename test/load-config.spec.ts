import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_ENV_PATH, loadConfig } from '../src/config.js';

const dir = mkdtempSync(join(tmpdir(), 'tevau-mock-env-'));
const envFile = (name: string, body: string) => {
  const path = join(dir, name);
  writeFileSync(path, body);
  return path;
};

describe('loadConfig', () => {
  it("defaults to tevau-mock's own .env at the repo root", () => {
    expect(DEFAULT_ENV_PATH).toBe(join(__dirname, '..', '.env'));
  });

  it('stops with the setup hint when the env file is missing', () => {
    expect(() => loadConfig(join(dir, 'nope.env'))).toThrow(/No env file at .*copy \.env\.example to \.env/);
  });

  it('stops with the setup hint when MONGO_URI is missing', () => {
    const path = envFile('no-uri.env', 'TEVAU_BSC_NETWORK=testnet\n');
    expect(() => loadConfig(path)).toThrow(/MONGO_URI missing .*copy \.env\.example to \.env/);
  });

  it('reads MONGO_URI and TEVAU_BSC_NETWORK, defaulting the network to testnet', () => {
    const path = envFile('ok.env', 'MONGO_URI=mongodb://127.0.0.1:27019/onedollar_wallet\n');
    expect(loadConfig(path)).toMatchObject({ dbName: 'onedollar_wallet', bscNetwork: 'testnet' });
    const mainnet = envFile('main.env', 'MONGO_URI=mongodb://localhost/x\nTEVAU_BSC_NETWORK=mainnet\n');
    expect(loadConfig(mainnet).bscNetwork).toBe('mainnet');
  });

  it('refuses a non-local MONGO_URI from the file', () => {
    const path = envFile('remote.env', 'MONGO_URI=mongodb://10.0.0.5:27017/x\n');
    expect(() => loadConfig(path)).toThrow(/Refusing non-local/);
  });
});

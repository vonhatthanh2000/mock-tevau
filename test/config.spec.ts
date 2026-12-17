import { describe, expect, it } from 'vitest';
import { assertLocalUri } from '../src/config.js';

describe('assertLocalUri', () => {
  it.each([
    ['mongodb://localhost:27017/app', 'app'],
    ['mongodb://127.0.0.1:27019/onedollar_wallet?authSource=admin', 'onedollar_wallet'],
    ['mongodb://LOCALHOST/app', 'app'],
    ['mongodb://user:p%40ss@127.0.0.1:27019/app?authSource=admin', 'app'],
    ['mongodb://evil.example.com@127.0.0.1/app', 'app'],
    ['mongodb://localhost:27017,127.0.0.1:27018/app?replicaSet=rs0', 'app'],
    ['mongodb://127.0.0.1', 'test'],
  ])('accepts %s', (uri, dbName) => {
    expect(assertLocalUri(uri).dbName).toBe(dbName);
  });

  it.each([
    'mongodb+srv://cluster0.example.mongodb.net/app',
    'mongodb+srv://localhost/app',
    'mongodb://10.0.0.5:27017/app',
    'mongodb://db.internal/app',
    'mongodb://localhost.evil.com/app',
    'mongodb://127.0.0.1.nip.io/app',
    'mongodb://127.0.0.1@evil.com/app',
    'mongodb://user:p@ss@evil.com/app',
    'mongodb://localhost:27017,prod-db:27017/app?replicaSet=rs0',
    'mongodb://0.0.0.0/app',
    'mongodb://[::1]:27017/app',
    'postgres://localhost/app',
    '',
  ])('refuses %s', (uri) => {
    expect(() => assertLocalUri(uri)).toThrow(/Refusing/);
  });
});

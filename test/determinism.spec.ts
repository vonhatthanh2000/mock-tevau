import { ObjectId } from 'mongodb';
import { describe, expect, it } from 'vitest';
import { ALL_SCENARIOS, OPT_IN_SCENARIOS } from '../src/scenarios/index.js';
import { planSeed } from '../src/seed.js';

const chain = { _id: new ObjectId('6b166a6ad333b5c5527c4526'), name: 'BSC Testnet', chainId: '61' };
const roleId = new ObjectId('6b166a6a8a372c5f28266615');
const now = new Date('2026-12-17T08:00:00.000Z');
const build = (at = now) => planSeed({ scenarios: [...ALL_SCENARIOS, ...OPT_IN_SCENARIOS], chain, roleId, now: at });

describe('--now pinning', () => {
  it('builds identical documents for the same now', () => {
    expect(build()).toEqual(build());
  });

  it('changes ids and times when now changes', () => {
    const a = build();
    const b = build(new Date(now.getTime() + 1000));
    expect(String(b.scenarios[0].userId)).not.toBe(String(a.scenarios[0].userId));
    expect(b.runId).not.toBe(a.runId);
  });

  it('embeds now in mock user ObjectIds', () => {
    for (const s of build().scenarios) expect(s.userId.getTimestamp().getTime()).toBe(now.getTime());
  });

  it('keeps the --all output shape (scenarios, collections, docs)', () => {
    expect(build()).toMatchSnapshot();
  });
});

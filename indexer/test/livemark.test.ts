// index.json marks: Chainlink for a feed token, the freshest NAV / DEX / reference price otherwise, stale after 3 sessions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isStale, pickLiveMark, sessionsOpenedBetween } from '../src/livemark.ts';

const at = (iso: string) => Math.floor(Date.parse(iso) / 1000);
const FRI_CLOSE = at('2026-12-04T21:00:00Z');
const WED = at('2026-12-09T15:00:00Z'); // Wednesday 10:00 ET
const iso = (t: number) => new Date(t * 1000).toISOString();

test('sessions and staleness', () => {
  assert.equal(sessionsOpenedBetween(FRI_CLOSE, at('2026-12-07T17:00:00Z')), 1);
  assert.equal(sessionsOpenedBetween(FRI_CLOSE, WED), 3);
  assert.equal(sessionsOpenedBetween(at('2026-11-25T21:00:00Z'), at('2026-11-27T15:00:00Z')), 1); // Thanksgiving
  assert.equal(isStale(FRI_CLOSE, at('2026-12-08T20:00:00Z')), false);
  assert.equal(isStale(FRI_CLOSE, WED), true);
});

test('feed token: Chainlink, even when a DEX price is newer', () => {
  const m = pickLiveMark({ chainlink: { usd: 134.5, at: WED - 600 }, nav: { usd: 134.1, at: WED - 300 }, dex: { usd: 135, at: WED - 60 } }, WED);
  assert.deepEqual(m, { usd: 134.5, source: 'chainlink', at: iso(WED - 600), stale: false });
});

test('feed token over a weekend: the Friday answer is still the mark', () => {
  const sat = at('2026-12-05T12:00:00Z');
  assert.equal(pickLiveMark({ chainlink: { usd: 134.5, at: FRI_CLOSE }, dex: { usd: 136, at: sat } }, sat)?.source, 'chainlink');
});

test('no feed, fresh DEX: the DEX price as of its read', () => {
  const m = pickLiveMark({ dex: { usd: 41.234567891, at: WED - 120 }, reference: { usd: 41, at: FRI_CLOSE } }, WED);
  assert.deepEqual(m, { usd: 41.234568, source: 'dex', at: iso(WED - 120), stale: false });
});

test('no feed, fresh NAV: NAV wins over an older reference price, and a tie with DEX', () => {
  assert.equal(pickLiveMark({ nav: { usd: 80, at: WED - 3600 }, reference: { usd: 79, at: WED - 7200 } }, WED)?.source, 'nav');
  assert.equal(pickLiveMark({ nav: { usd: 80, at: WED - 60 }, dex: { usd: 81, at: WED - 60 } }, WED)?.source, 'nav');
});

test('stale: a feed frozen for 3 sessions falls to a fresh DEX price; with nothing fresh, the mark is flagged', () => {
  assert.equal(pickLiveMark({ chainlink: { usd: 100, at: FRI_CLOSE }, dex: { usd: 104, at: WED - 60 } }, WED)?.source, 'dex');
  const m = pickLiveMark({ reference: { usd: 50, at: FRI_CLOSE }, nav: { usd: 49, at: FRI_CLOSE - 3600 } }, WED);
  assert.deepEqual(m, { usd: 50, source: 'reference', at: iso(FRI_CLOSE), stale: true });
});

test('no observation with a time is no mark', () => {
  assert.equal(pickLiveMark({ dex: { usd: 10, at: NaN }, nav: null }, WED), null);
});

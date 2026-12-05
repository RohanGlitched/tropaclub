/**
 * Cut marks are observed at the cut, never copied. Older captures read the composite source, where
 * StoreMarkSource answered first for every token without a Chainlink feed: the previous cut's mark was
 * written again at the new cut with one more "stored:" on its source, so it never aged out.
 */
import { describe, expect, it } from 'vitest';
import { matchdayOf } from '../src/calendar';
import { captureMarks, CompositePriceSource, IndexerPriceSource, StaticPriceSource, StoreMarkSource, withoutStored } from '../src/prices';
import { MemoryDocStore } from '../src/store/memory';
import { COL, type MarkDoc } from '../src/types';
import { Clock, FakeChain, TOK, addr, hash, makeService } from './helpers';

const at = (iso: string) => Math.floor(Date.parse(iso) / 1000);
const HOUR = 3600;
const DAY = 86_400;

/** index.json as the indexer publishes it: prices are as of `asOf`. */
function indexJson(asOf: number | null, prices: Record<string, number>) {
  const body = { ...(asOf == null ? {} : { asOf: new Date(asOf * 1000).toISOString() }), block: 1, tokens: Object.entries(prices).map(([address, priceUsd]) => ({ address, priceUsd })) };
  let calls = 0;
  const fetchImpl = (async () => {
    calls++;
    return new Response(JSON.stringify(body), { status: 200 });
  }) as unknown as typeof fetch;
  return { fetchImpl, calls: () => calls };
}

const cut1 = matchdayOf('2026-12-02').day.closeAt;
const cut2 = matchdayOf('2026-12-03').day.closeAt; // a Thursday: the cron then dates marks at this close

describe('IndexerPriceSource', () => {
  it('returns the index.json price as of its asOf, for a t near that asOf', async () => {
    const { fetchImpl } = indexJson(cut2 + 600, { [TOK.SNDKc]: 42 });
    const m = await new IndexerPriceSource({ fetchImpl }).markAt(TOK.SNDKc, cut2);
    expect(m).toEqual({ usd: 42, at: cut2 + 600, source: 'indexer:dex' });
  });

  it('an index.json days old is not a mark now', async () => {
    const { fetchImpl } = indexJson(cut2 - 3 * DAY, { [TOK.SNDKc]: 42 });
    expect(await new IndexerPriceSource({ fetchImpl }).markAt(TOK.SNDKc, cut2)).toBeNull();
    expect(await new IndexerPriceSource({ fetchImpl }).markAt(TOK.SNDKc, Math.floor(Date.now() / 1000))).toBeNull();
  });

  it('an index.json without asOf is not a mark at any time', async () => {
    const { fetchImpl } = indexJson(null, { [TOK.SNDKc]: 42 });
    expect(await new IndexerPriceSource({ fetchImpl }).markAt(TOK.SNDKc, Math.floor(Date.now() / 1000))).toBeNull();
  });

  it('honours liveWindowSec on both sides of asOf', async () => {
    const { fetchImpl } = indexJson(cut2, { [TOK.SNDKc]: 42 });
    const src = new IndexerPriceSource({ fetchImpl, liveWindowSec: HOUR });
    expect((await src.markAt(TOK.SNDKc, cut2 + HOUR))?.usd).toBe(42);
    expect((await src.markAt(TOK.SNDKc, cut2 - HOUR))?.usd).toBe(42);
    expect(await src.markAt(TOK.SNDKc, cut2 + HOUR + 1)).toBeNull();
    expect(await src.markAt(TOK.SNDKc, cut2 - HOUR - 1)).toBeNull();
  });
});

describe('StoreMarkSource', () => {
  it('labels what it reads once, and never reads a copy of an earlier stored mark', async () => {
    const store = new MemoryDocStore();
    await store.set<MarkDoc>(COL.marks, 'orig', { id: 'orig', token: TOK.SNDKc, t: cut1, usd: 40, source: 'indexer:dex' });
    // left by older captures: the same old price re-dated to a later cut
    await store.set<MarkDoc>(COL.marks, 'copy', { id: 'copy', token: TOK.SNDKc, t: cut2, usd: 40, source: 'stored:stored:indexer:dex' });
    const m = await new StoreMarkSource(store).markAt(TOK.SNDKc, cut2 + 60);
    expect(m).toEqual({ usd: 40, at: cut1, source: 'stored:indexer:dex' });
  });

  it('a mark kept alive only by copies ages out', async () => {
    const store = new MemoryDocStore();
    const old = cut2 - 10 * DAY;
    await store.set<MarkDoc>(COL.marks, 'orig', { id: 'orig', token: TOK.SNDKc, t: old, usd: 40, source: 'indexer:dex' });
    for (let i = 1; i <= 10; i++)
      await store.set<MarkDoc>(COL.marks, `c${i}`, { id: `c${i}`, token: TOK.SNDKc, t: old + i * DAY, usd: 40, source: `${'stored:'.repeat(i)}indexer:dex` });
    expect(await new StoreMarkSource(store).markAt(TOK.SNDKc, cut2 + 60)).toBeNull();
  });
});

describe('withoutStored', () => {
  it('takes every StoreMarkSource out, nested composites included', async () => {
    const store = new MemoryDocStore();
    await store.set<MarkDoc>(COL.marks, 'm', { id: 'm', token: TOK.SNDKc, t: cut1, usd: 40, source: 'indexer:dex' });
    const fresh = new StaticPriceSource({ [TOK.NVDAc]: [[cut2, 150]] }, 4 * DAY, 'chainlink');
    const src = new CompositePriceSource([new StoreMarkSource(store), new CompositePriceSource([new StoreMarkSource(store), fresh])]);
    const out = withoutStored(src)!;
    expect(await out.markAt(TOK.SNDKc, cut2)).toBeNull();
    expect((await out.markAt(TOK.NVDAc, cut2))?.source).toBe('chainlink');
    expect(withoutStored(new StoreMarkSource(store))).toBeNull();
  });
});

describe('cut mark capture', () => {
  function setup(indexAsOf: number) {
    const store = new MemoryDocStore();
    const chainlink = new StaticPriceSource({ [TOK.NVDAc]: [[cut2 - 60, 150]] }, 4 * DAY, 'chainlink');
    const { fetchImpl } = indexJson(indexAsOf, { [TOK.SNDKc]: 44, [TOK.TSLAc]: 300 });
    // the production order: Chainlink, then stored marks, then the indexer
    const prices = new CompositePriceSource([chainlink, new StoreMarkSource(store, 4 * DAY, 0), new IndexerPriceSource({ fetchImpl })]);
    const clock = new Clock(cut2 + 5 * 60);
    const { svc } = makeService({ store, clock, prices: prices as unknown as StaticPriceSource });
    return { store, svc };
  }

  it('never writes a stored mark again: a token with no fresh price gets no mark at the cut', async () => {
    const { store, svc } = setup(cut2 - 3 * DAY); // index.json three days old
    await store.set<MarkDoc>(COL.marks, `${TOK.SNDKc}_${cut1}`, { id: `${TOK.SNDKc}_${cut1}`, token: TOK.SNDKc, t: cut1, usd: 40, source: 'indexer:dex' });
    expect(await svc.captureCutMarks()).toBe(1);
    const at2 = (await store.query<MarkDoc>(COL.marks)).filter((m) => m.t === cut2);
    expect(at2.map((m) => [m.token, m.source, m.usd])).toEqual([[TOK.NVDAc, 'chainlink', 150]]);
    expect((await store.query<MarkDoc>(COL.marks)).some((m) => m.source.startsWith('stored:'))).toBe(false);
  });

  it('writes the indexer price when index.json is fresh at the cut', async () => {
    const { store, svc } = setup(cut2 + 3 * 60);
    await store.set<MarkDoc>(COL.marks, `${TOK.SNDKc}_${cut1}`, { id: `${TOK.SNDKc}_${cut1}`, token: TOK.SNDKc, t: cut1, usd: 40, source: 'indexer:dex' });
    expect(await svc.captureCutMarks()).toBe(3);
    const at2 = new Map((await store.query<MarkDoc>(COL.marks)).filter((m) => m.t === cut2).map((m) => [m.token, m]));
    expect(at2.get(TOK.NVDAc)).toMatchObject({ source: 'chainlink', usd: 150 });
    expect(at2.get(TOK.SNDKc)).toMatchObject({ source: 'indexer:dex', usd: 44 });
    expect(at2.get(TOK.TSLAc)).toMatchObject({ source: 'indexer:dex', usd: 300 });
  });

  it('captureMarks with only a stored-mark source writes nothing', async () => {
    const store = new MemoryDocStore();
    await store.set<MarkDoc>(COL.marks, 'm', { id: 'm', token: TOK.SNDKc, t: cut1, usd: 40, source: 'chainlink' });
    expect(await captureMarks(store, new StoreMarkSource(store), [TOK.SNDKc], cut2)).toEqual([]);
    expect(await captureMarks(store, new CompositePriceSource([new StoreMarkSource(store)]), [TOK.SNDKc], cut2)).toEqual([]);
    expect(await store.query<MarkDoc>(COL.marks)).toHaveLength(1);
  });
});

describe('buys and stale copies', () => {
  it('a copied mark cannot reject a buy as price_off_mark', async () => {
    const store = new MemoryDocStore();
    const chain = new FakeChain();
    const t = at('2026-12-04T15:00:00Z');
    const clock = new Clock(t + 120);
    // a real mark of $100 an hour before the buy, and an old $50 price re-dated to after it
    await store.set<MarkDoc>(COL.marks, 'real', { id: 'real', token: TOK.SNDKc, t: t - HOUR, usd: 100, source: 'indexer:dex' });
    await store.set<MarkDoc>(COL.marks, 'copy1', { id: 'copy1', token: TOK.SNDKc, t: t - 60, usd: 50, source: 'stored:indexer:dex' });
    await store.set<MarkDoc>(COL.marks, 'copy2', { id: 'copy2', token: TOK.SNDKc, t: t + 600, usd: 50, source: 'stored:stored:indexer:dex' });
    const prices = new CompositePriceSource([new StoreMarkSource(store, 4 * DAY, 0)]);
    const { svc } = makeService({ store, chain, clock, prices: prices as unknown as StaticPriceSource });
    const W = addr(91);
    const tx = hash(9191);
    chain.addBuy({ hash: tx, wallet: W, token: TOK.SNDKc, raw: 100_000_000n, usdc: 100_000_000n, block: 60_000_200n, time: t });
    const r = await svc.recordBuy({ txHash: tx, wallet: W, clubId: null, country: 'BR' });
    expect(r).toMatchObject({ ok: true });
    const buy = await store.get<{ priceAtBuy: number; markSource: string }>(COL.buys, tx);
    expect(buy).toMatchObject({ priceAtBuy: 100, markSource: 'stored:indexer:dex' });
  });

  it('with only copies around the buy, it waits for a real mark instead of using one', async () => {
    const store = new MemoryDocStore();
    const chain = new FakeChain();
    const t = at('2026-12-04T15:00:00Z');
    const clock = new Clock(t + 120);
    await store.set<MarkDoc>(COL.marks, 'copy1', { id: 'copy1', token: TOK.SNDKc, t: t - 60, usd: 50, source: 'stored:indexer:dex' });
    await store.set<MarkDoc>(COL.marks, 'copy2', { id: 'copy2', token: TOK.SNDKc, t: t + 600, usd: 50, source: 'stored:stored:indexer:dex' });
    const prices = new CompositePriceSource([new StoreMarkSource(store, 4 * DAY, 0)]);
    const { svc } = makeService({ store, chain, clock, prices: prices as unknown as StaticPriceSource });
    const W = addr(92);
    const tx = hash(9292);
    chain.addBuy({ hash: tx, wallet: W, token: TOK.SNDKc, raw: 100_000_000n, usdc: 100_000_000n, block: 60_000_300n, time: t });
    const r = await svc.recordBuy({ txHash: tx, wallet: W, clubId: null, country: 'BR' });
    expect(r).not.toMatchObject({ reason: 'price_off_mark' });
  });
});

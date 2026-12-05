/**
 * Every buy is checked against a fresh, honest mark (Dec 5 2026).
 *
 * Before: ~163 tokens with no Chainlink feed had no fresh observation at any close (index.json was
 * fresh at a close only if the 6-hourly indexer ran within 2 h of it), so their cut marks were copies
 * of copies ("stored:stored:...:indexer:dex") and never refreshed. Now index.json carries a mark per
 * token with its own source and time, a mark 3 NYSE sessions old is stale everywhere, and a buy with
 * no fresh mark is checked against the live mark its own quote was guarded with.
 *
 * NVDAc stands for a token with a Chainlink feed; SNDKc and TSLAc stand for tokens without one (the
 * test wires the sources, so only NVDAc gets a "chainlink" source here).
 */
import { describe, expect, it } from 'vitest';
import { isStaleMark, sessionsOpenedBetween } from '../src/calendar';
import { captureMarks, CompositePriceSource, FreshestPriceSource, IndexerPriceSource, preferMark, StaticPriceSource, StoreMarkSource } from '../src/prices';
import { MemoryDocStore } from '../src/store/memory';
import { COL, type BuyDoc, type MarkDoc, type PendingBuyDoc } from '../src/types';
import { Clock, FakeChain, TOK, addr, hash, makeService } from './helpers';

const at = (iso: string) => Math.floor(Date.parse(iso) / 1000);
const HOUR = 3600;
const DAY = 86_400;

const FRI_CLOSE = at('2026-12-04T21:00:00Z');
const MON_MID = at('2026-12-07T17:00:00Z');
const WED_BUY = at('2026-12-09T15:00:00Z'); // Wednesday 10:00 ET, in session

type Mark = { usd: number; source: 'chainlink' | 'nav' | 'dex' | 'reference'; at: number };
/** index.json as the indexer publishes it since Dec 5: a mark per token with its own source and time. */
function indexJson(asOf: number, marks: Record<string, Mark>) {
  const body = {
    asOf: new Date(asOf * 1000).toISOString(),
    block: 1,
    tokens: Object.entries(marks).map(([address, m]) => ({
      address,
      priceUsd: Math.round(m.usd * 100) / 100,
      priceSource: m.source === 'reference' ? 'reference' : 'dex',
      mark: { usd: m.usd, source: m.source, at: new Date(m.at * 1000).toISOString(), stale: false },
    })),
  };
  return (async () => new Response(JSON.stringify(body), { status: 200 })) as unknown as typeof fetch;
}

function setup(o: { now: number; chainlink?: [number, number][]; index?: Record<string, Mark>; indexAsOf?: number }) {
  const store = new MemoryDocStore();
  const chain = new FakeChain();
  const clock = new Clock(o.now);
  const chainlink = new StaticPriceSource(o.chainlink ? { [TOK.NVDAc]: o.chainlink } : {}, 4 * DAY, 'chainlink');
  const indexer = new IndexerPriceSource({ fetchImpl: indexJson(o.indexAsOf ?? o.now - HOUR, o.index ?? {}) });
  // the production shape (service.ts productionPrices): Chainlink, else the freshest of indexer and stored captures
  const prices = new CompositePriceSource([chainlink, new FreshestPriceSource([indexer, new StoreMarkSource(store, 4 * DAY, 0)])]);
  const { svc } = makeService({ store, chain, clock, prices: prices as unknown as StaticPriceSource });
  return { store, chain, clock, svc, prices };
}

let n = 0;
async function buy(s: ReturnType<typeof setup>, token: string, usd: number, tokens: number, time: number, quote?: { usd: number; source: string; at: number }) {
  const W = addr(500 + ++n);
  const tx = hash(50_000 + n);
  s.chain.addBuy({ hash: tx, wallet: W, token, raw: BigInt(Math.round(tokens * 1e8)), usdc: BigInt(Math.round(usd * 1e6)), block: 60_100_000n + BigInt(n), time });
  if (quote) await s.svc.recordQuote({ wallet: W, token, usd, at: time - 60, mark: quote });
  const r = await s.svc.recordBuy({ txHash: tx, wallet: W, clubId: null, country: 'BR' });
  return { r, tx, buy: await s.store.get<BuyDoc>(COL.buys, tx) };
}

describe('mark staleness (3 NYSE sessions)', () => {
  it('counts sessions opened after the mark', () => {
    expect(sessionsOpenedBetween(FRI_CLOSE, MON_MID)).toBe(1);
    expect(sessionsOpenedBetween(FRI_CLOSE, at('2026-12-09T14:29:00Z'))).toBe(2);
    expect(sessionsOpenedBetween(FRI_CLOSE, WED_BUY)).toBe(3);
    // Thanksgiving is not a session
    expect(sessionsOpenedBetween(at('2026-11-25T21:00:00Z'), at('2026-11-27T15:00:00Z'))).toBe(1);
  });

  it('a Friday close is fresh over the weekend and Monday, stale at Wednesday open', () => {
    expect(isStaleMark(FRI_CLOSE, at('2026-12-06T12:00:00Z'))).toBe(false);
    expect(isStaleMark(FRI_CLOSE, MON_MID)).toBe(false);
    expect(isStaleMark(FRI_CLOSE, WED_BUY)).toBe(true);
  });

  it('preferMark: Chainlink wins where there is a feed, else the later observation', () => {
    const cl = { usd: 150, at: WED_BUY - 600, source: 'chainlink' };
    const twap = { usd: 160, at: WED_BUY, source: 'quote:twap' };
    const dex = { usd: 300, at: WED_BUY - 2 * HOUR, source: 'indexer:dex' };
    expect(preferMark(cl, twap)).toBe(cl);
    expect(preferMark(twap, cl)).toBe(cl);
    expect(preferMark(dex, twap)).toBe(twap);
    expect(preferMark(null, dex)).toBe(dex);
    expect(preferMark(null, null)).toBeNull();
  });
});

describe('feed token', () => {
  it('is checked against Chainlink, even when a later DEX price or a quote mark exists', async () => {
    const s = setup({ now: WED_BUY + 120, chainlink: [[WED_BUY - 600, 150]], index: { [TOK.NVDAc]: { usd: 170, source: 'dex', at: WED_BUY - 60 } } });
    const { r, buy: b } = await buy(s, TOK.NVDAc, 150, 1, WED_BUY, { usd: 171, source: 'quote:twap', at: WED_BUY - 60 });
    expect(r).toMatchObject({ ok: true });
    expect(b).toMatchObject({ markSource: 'chainlink', markAt: WED_BUY - 600, priceAtBuy: 150 });
  });
});

describe('token with no feed', () => {
  it('a fresh DEX mark from index.json checks the buy, and beats an older capture', async () => {
    const s = setup({ now: WED_BUY + 120, index: { [TOK.TSLAc]: { usd: 300, source: 'dex', at: WED_BUY - 2 * HOUR } } });
    // the last close's capture is $250: the fill below is 21% over it, and 1% over the fresh DEX mark
    await s.store.set<MarkDoc>(COL.marks, 'tue', { id: 'tue', token: TOK.TSLAc, t: at('2026-12-08T21:00:00Z'), usd: 250, source: 'indexer:dex' });
    const { r, buy: b } = await buy(s, TOK.TSLAc, 303, 1, WED_BUY);
    expect(r).toMatchObject({ ok: true });
    expect(b).toMatchObject({ markSource: 'indexer:dex', markAt: WED_BUY - 2 * HOUR, priceAtBuy: 303 });
  });

  it('a fresh Coinbase NAV mark from index.json checks the buy', async () => {
    const s = setup({ now: WED_BUY + 120, index: { [TOK.SNDKc]: { usd: 80, source: 'nav', at: WED_BUY - 3 * HOUR } } });
    const { r, buy: b } = await buy(s, TOK.SNDKc, 40.4, 0.5, WED_BUY);
    expect(r).toMatchObject({ ok: true });
    expect(b).toMatchObject({ markSource: 'indexer:nav', markAt: WED_BUY - 3 * HOUR });
  });

  it('a wildly off fill against a fresh mark is refused', async () => {
    const s = setup({ now: WED_BUY + 120, index: { [TOK.TSLAc]: { usd: 300, source: 'dex', at: WED_BUY - HOUR } } });
    const { r } = await buy(s, TOK.TSLAc, 450, 1, WED_BUY);
    expect(r).toMatchObject({ ok: false, reason: 'price_off_mark' });
  });
});

describe('stale marks', () => {
  const staleIndex = { [TOK.TSLAc]: { usd: 200, source: 'dex' as const, at: FRI_CLOSE } };
  const copies = async (s: ReturnType<typeof setup>) => {
    // what Firestore held on Dec 5: the last real observation, then copies of it re-dated to every close
    await s.store.set<MarkDoc>(COL.marks, 'real', { id: 'real', token: TOK.TSLAc, t: at('2026-11-22T03:33:47Z'), usd: 200, source: 'indexer:dex' });
    await s.store.set<MarkDoc>(COL.marks, 'c1', { id: 'c1', token: TOK.TSLAc, t: at('2026-12-08T21:00:00Z'), usd: 200, source: 'stored:stored:stored:indexer:dex' });
  };

  it('a mark 3 sessions old is not a mark: no source answers', async () => {
    const s = setup({ now: WED_BUY, index: staleIndex });
    await copies(s);
    expect(await s.prices.markAt(TOK.TSLAc, WED_BUY)).toBeNull();
    // the same index mark is fine on Monday
    expect(await s.prices.markAt(TOK.TSLAc, MON_MID)).toMatchObject({ usd: 200, source: 'indexer:dex', at: FRI_CLOSE });
  });

  it('a correct buy is never rejected for it: checked against its quote’s live mark', async () => {
    const s = setup({ now: WED_BUY + 120, index: staleIndex });
    await copies(s);
    // the fill is 52% over the stale $200: the old rule would have refused it
    const { r, buy: b } = await buy(s, TOK.TSLAc, 303, 1, WED_BUY, { usd: 300, source: 'twap', at: WED_BUY - 60 });
    expect(r).toMatchObject({ ok: true });
    expect(b).toMatchObject({ markSource: 'quote:twap', markAt: WED_BUY - 60, priceAtBuy: 303 });
  });

  it('without a quote mark the buy waits for a fresh mark instead of being refused', async () => {
    const s = setup({ now: WED_BUY + 120, index: staleIndex });
    await copies(s);
    const { r, tx } = await buy(s, TOK.TSLAc, 303, 1, WED_BUY);
    expect(r).toMatchObject({ ok: false, reason: 'cannot_verify_now', retryable: true });
    expect(await s.store.get<PendingBuyDoc>(COL.pendingBuys, tx)).toMatchObject({ why: 'no usable mark for that block' });
    expect(await s.store.get(COL.buyRejects, tx)).toBeNull();
  });

  it('a wildly off fill is still refused against the quote’s live mark', async () => {
    const s = setup({ now: WED_BUY + 120, index: staleIndex });
    const { r } = await buy(s, TOK.TSLAc, 450, 1, WED_BUY, { usd: 300, source: 'twap', at: WED_BUY - 60 });
    expect(r).toMatchObject({ ok: false, reason: 'price_off_mark' });
  });
});

describe('cut captures', () => {
  it('store the observation time, and skip a stale mark', async () => {
    const cut = at('2026-12-09T21:00:00Z');
    const store = new MemoryDocStore();
    const indexer = new IndexerPriceSource({
      fetchImpl: indexJson(cut - 3 * HOUR, {
        [TOK.TSLAc]: { usd: 301, source: 'dex', at: cut - 3 * HOUR },
        [TOK.SNDKc]: { usd: 80, source: 'reference', at: FRI_CLOSE },
      }),
    });
    const docs = await captureMarks(store, new CompositePriceSource([new FreshestPriceSource([indexer, new StoreMarkSource(store)])]), [TOK.TSLAc, TOK.SNDKc], cut);
    expect(docs).toEqual([{ id: `${TOK.TSLAc}_${cut}`, token: TOK.TSLAc, t: cut, usd: 301, source: 'indexer:dex', observedAt: cut - 3 * HOUR }]);
    // read back, the capture keeps its real time
    expect(await new StoreMarkSource(store, 4 * DAY, 0).markAt(TOK.TSLAc, cut + HOUR)).toEqual({ usd: 301, at: cut - 3 * HOUR, source: 'stored:indexer:dex' });
  });
});

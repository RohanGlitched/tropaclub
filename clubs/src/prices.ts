/**
 * Price sources. Unit everywhere: USD per WHOLE RAW TOKEN (10^8 raw units).
 *
 * That is the Chainlink "Coinbase <TICKER>" total-return unit (underlying price x ERC-8056 uiMultiplier) and
 * the DEX unit, so raw quantity x mark is the position value with no multiplier adjustment, through splits
 * and stock dividends alike. A per-SHARE price (e.g. an equity quote) must go through perShareToPerRaw().
 */
import { STOCK_FEEDS } from '@tropaclub/buy';
import { type PublicClient, getAddress, parseAbi } from 'viem';
import type { DocStore } from './store/docstore';
import { COL, type MarkDoc } from './types';
import { DAY, HOUR } from './util';
import { isStaleMark } from './calendar';

export interface PriceMark {
  usd: number;
  at: number;
  source: string;
}

export interface PriceSource {
  /** Latest mark at or before t (within the source's tolerance), else null. */
  markAt(token: string, t: number): Promise<PriceMark | null>;
}

export const perShareToPerRaw = (usdPerShare: number, multiplier: number) => usdPerShare * multiplier;
export const perRawToPerShare = (usdPerRaw: number, multiplier: number) => usdPerRaw / multiplier;

/** Step series in memory (tests, demo seeds, or a pre-loaded snapshot). */
export class StaticPriceSource implements PriceSource {
  private series = new Map<string, [number, number][]>();
  constructor(
    series: Record<string, [t: number, usd: number][]> = {},
    private maxAgeSec = 30 * DAY,
    private label = 'static',
  ) {
    for (const [k, v] of Object.entries(series)) this.series.set(k.toLowerCase(), [...v].sort((a, b) => a[0] - b[0]));
  }
  add(token: string, t: number, usd: number) {
    const s = this.series.get(token.toLowerCase()) ?? [];
    s.push([t, usd]);
    s.sort((a, b) => a[0] - b[0]);
    this.series.set(token.toLowerCase(), s);
  }
  async markAt(token: string, t: number): Promise<PriceMark | null> {
    const s = this.series.get(token.toLowerCase());
    if (!s) return null;
    let hit: [number, number] | null = null;
    for (const p of s) if (p[0] <= t) hit = p;
    if (!hit || t - hit[0] > this.maxAgeSec) return null;
    return { usd: hit[1], at: hit[0], source: this.label };
  }
}

/** Prefix StoreMarkSource puts on what it reads back. A mark with it is a copy, never an observation. */
export const STORED = 'stored:';
export const isStoredCopy = (source: string) => source.startsWith(STORED);

/**
 * Marks captured into Firestore (`marks`) at every matchday close. Reads only: what it returns is
 * labelled `stored:<original source>`, and captureMarks never writes such a mark back.
 */
export class StoreMarkSource implements PriceSource {
  private cache = new Map<string, { at: number; rows: MarkDoc[] }>();
  constructor(
    private store: DocStore,
    private maxAgeSec = 4 * DAY,
    private cacheMs = 60_000,
  ) {}
  async markAt(token: string, t: number): Promise<PriceMark | null> {
    const k = token.toLowerCase();
    let c = this.cache.get(k);
    if (!c || Date.now() - c.at > this.cacheMs) {
      // marks written from single buys (older versions did this) are never trusted, and neither are
      // copies of an earlier stored mark (older cut captures did this): a copy carries the new cut's
      // time but an old price, so it would keep a mark alive past maxAgeSec forever
      const rows = (await this.store.query<MarkDoc>(COL.marks, { where: [['token', '==', k]] })).filter((r) => r.source !== 'buy' && !isStoredCopy(r.source));
      rows.sort((a, b) => a.t - b.t);
      c = { at: Date.now(), rows };
      this.cache.set(k, c);
    }
    let hit: MarkDoc | null = null;
    for (const r of c.rows) if (r.t <= t) hit = r;
    if (!hit) return null;
    // the price's own time: when it was observed (captures since Dec 5 keep it), else the cut it was stored at
    const seen = Math.min(hit.observedAt ?? hit.t, hit.t);
    if (t - seen > this.maxAgeSec || isStaleMark(seen, t)) return null;
    return { usd: hit.usd, at: seen, source: `${STORED}${hit.source}` };
  }
  invalidate() {
    this.cache.clear();
  }
}

const roundAbi = parseAbi([
  'function latestRoundData() view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)',
  'function getRoundData(uint80 _roundId) view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)',
]);

/**
 * Chainlink "Coinbase <TICKER>" feeds: the last round with updatedAt <= t, by binary search over the
 * current phase's aggregator round ids (~15 eth_calls). Feeds hold the last value nights, weekends and
 * holidays, which is exactly the "mark at the cut" we want.
 */
export class ChainlinkHistorySource implements PriceSource {
  private memo = new Map<string, PriceMark | null>();
  constructor(
    private client: PublicClient,
    private feeds: Record<string, { feed: string }> = STOCK_FEEDS,
    private maxAgeSec = 4 * DAY,
  ) {}
  async markAt(token: string, t: number): Promise<PriceMark | null> {
    const entry = this.feeds[token.toLowerCase()];
    if (!entry) return null;
    const key = `${token.toLowerCase()}:${t}`;
    if (this.memo.has(key)) return this.memo.get(key)!;
    const feed = getAddress(entry.feed);
    const read = (roundId: bigint) => this.client.readContract({ address: feed, abi: roundAbi, functionName: 'getRoundData', args: [roundId] });
    const latest = await this.client.readContract({ address: feed, abi: roundAbi, functionName: 'latestRoundData' });
    let result: PriceMark | null = null;
    if (Number(latest[3]) <= t) {
      result = { usd: Number(latest[1]) / 1e8, at: Number(latest[3]), source: 'chainlink' };
    } else {
      const phase = latest[0] >> 64n;
      let lo = 1n;
      let hi = latest[0] & 0xffffffffffffffffn;
      let best: readonly [bigint, bigint, bigint, bigint, bigint] | null = null;
      while (lo <= hi) {
        const mid = (lo + hi) / 2n;
        const r = await read((phase << 64n) | mid).catch(() => null);
        if (!r || Number(r[3]) === 0) {
          lo = mid + 1n;
          continue;
        }
        if (Number(r[3]) <= t) {
          best = r;
          lo = mid + 1n;
        } else hi = mid - 1n;
      }
      if (best) result = { usd: Number(best[1]) / 1e8, at: Number(best[3]), source: 'chainlink' };
    }
    if (result && (t - result.at > this.maxAgeSec || isStaleMark(result.at, t))) result = null;
    this.memo.set(key, result);
    return result;
  }
}

/** A token's mark in index.json (indexer, Dec 5 2026 on): the price buys are checked against, its source and time. */
export interface IndexMark {
  usd: number;
  source: 'chainlink' | 'nav' | 'dex' | 'reference';
  /** ISO time the price was observed (feed updatedAt, nav_price_updated_at, DEX read, last stock trade). */
  at: string;
  stale: boolean;
}

/**
 * Indexer files. index.json carries, per token, a mark with its own source and as-of time (`mark`):
 * it answers for a t at or after that time until it goes stale (isStaleMark), and for a t up to
 * `liveWindowSec` before it. An older index.json without per-token marks: the price as of `asOf`, for a
 * t within `liveWindowSec` of that asOf (an index.json days old is never "now"). Optional daily
 * average prices (indexer state `dailyPx`: token -> unix day -> USD per token).
 */
export class IndexerPriceSource implements PriceSource {
  private index: { fetchedAt: number; asOf: number | null; prices: Map<string, { usd: number; source: string }>; marks: Map<string, { usd: number; at: number; source: string }> } | null = null;
  constructor(
    private opts: {
      indexUrl?: string;
      dailyPx?: Record<string, Record<number, number>>;
      liveWindowSec?: number;
      maxAgeSec?: number;
      fetchImpl?: typeof fetch;
    } = {},
  ) {}
  private async live() {
    if (this.index && Date.now() - this.index.fetchedAt < 5 * 60_000) return this.index;
    const url = this.opts.indexUrl ?? `${process.env.DATA_BASE_URL ?? 'https://storage.googleapis.com/tropaclub-data/public'}/index.json`;
    const res = await (this.opts.fetchImpl ?? fetch)(url);
    if (!res.ok) throw new Error(`index.json ${res.status}`);
    const j = (await res.json()) as { asOf?: string; tokens: { address: string; priceUsd: number | null; priceSource?: string | null; mark?: IndexMark | null }[] };
    const prices = new Map<string, { usd: number; source: string }>();
    const marks = new Map<string, { usd: number; at: number; source: string }>();
    for (const t of j.tokens) {
      const k = t.address.toLowerCase();
      if (t.priceUsd) prices.set(k, { usd: t.priceUsd, source: t.priceSource === 'reference' ? 'reference' : 'dex' });
      const m = t.mark;
      const at = m ? Math.floor(Date.parse(m.at) / 1000) : NaN;
      if (m && Number.isFinite(m.usd) && m.usd > 0 && Number.isFinite(at)) marks.set(k, { usd: m.usd, at, source: m.source });
    }
    const ms = typeof j.asOf === 'string' ? Date.parse(j.asOf) : NaN;
    this.index = { fetchedAt: Date.now(), asOf: Number.isFinite(ms) ? Math.floor(ms / 1000) : null, prices, marks };
    return this.index;
  }
  async markAt(token: string, t: number): Promise<PriceMark | null> {
    const k = token.toLowerCase();
    const idx = await this.live().catch(() => null);
    const win = this.opts.liveWindowSec ?? 2 * HOUR;
    const m = idx?.marks.get(k);
    if (m) {
      // observed at m.at: a mark from then until it goes stale (never a price observed long after t)
      if (m.at - t <= win && t - m.at <= (this.opts.maxAgeSec ?? 5 * DAY) && !isStaleMark(m.at, t)) return { usd: m.usd, at: m.at, source: `indexer:${m.source}` };
    } else if (idx?.asOf != null && Math.abs(t - idx.asOf) <= win) {
      // no asOf: the price's time is unknown, so it is not a mark at any t
      const v = idx.prices.get(k);
      if (v) return { usd: v.usd, at: idx.asOf, source: `indexer:${v.source}` };
    }
    const days = this.opts.dailyPx?.[k];
    if (days) {
      const d = Math.floor(t / DAY);
      for (let x = d; x >= d - 3; x--) if (days[x]) return { usd: days[x]!, at: x * DAY, source: 'indexer:daily' };
    }
    return null;
  }
}

export class CompositePriceSource implements PriceSource {
  constructor(readonly sources: PriceSource[]) {}
  async markAt(token: string, t: number): Promise<PriceMark | null> {
    for (const s of this.sources) {
      const m = await s.markAt(token, t).catch(() => null);
      if (m && Number.isFinite(m.usd) && m.usd > 0) return m;
    }
    return null;
  }
}

/**
 * Of several sources, the mark observed last (each source has already dropped what is stale at t).
 * For tokens with no Chainlink feed: a capture stored at the last close and the indexer's latest
 * price both answer, and the newer one is the better mark.
 */
export class FreshestPriceSource implements PriceSource {
  constructor(readonly sources: PriceSource[]) {}
  async markAt(token: string, t: number): Promise<PriceMark | null> {
    const all = await Promise.all(this.sources.map((s) => s.markAt(token, t).catch(() => null)));
    let best: PriceMark | null = null;
    for (const m of all) if (m && Number.isFinite(m.usd) && m.usd > 0 && (!best || m.at > best.at)) best = m;
    return best;
  }
}

const isChainlink = (m: PriceMark) => /(^|:)chainlink$/.test(m.source);

/**
 * The mark a buy is checked against, from the price sources' mark and the mark the quote was guarded
 * with (a live Chainlink, Coinbase NAV or 30-minute pool average read when the quote was made). A
 * Chainlink observation wins where the token has a feed; otherwise the one observed last.
 */
export function preferMark(a: PriceMark | null | undefined, b: PriceMark | null | undefined): PriceMark | null {
  const ok = (m: PriceMark | null | undefined): m is PriceMark => !!m && Number.isFinite(m.usd) && m.usd > 0;
  if (!ok(a)) return ok(b) ? b : null;
  if (!ok(b)) return a;
  if (isChainlink(a) !== isChainlink(b)) return isChainlink(a) ? a : b;
  return b.at > a.at ? b : a;
}

/**
 * The same source with every stored-mark reader taken out (composites included), for capturing: a cut
 * mark must be observed at that cut (Chainlink, or an index.json fresh at the cut), never copied from
 * an earlier stored mark.
 */
export function withoutStored(source: PriceSource): PriceSource | null {
  if (source instanceof StoreMarkSource) return null;
  if (source instanceof FreshestPriceSource) {
    const rest = source.sources.map(withoutStored).filter((s): s is PriceSource => s != null);
    return rest.length ? new FreshestPriceSource(rest) : null;
  }
  if (source instanceof CompositePriceSource) {
    const rest = source.sources.map(withoutStored).filter((s): s is PriceSource => s != null);
    return rest.length ? new CompositePriceSource(rest) : null;
  }
  return source;
}

/**
 * Cron helper: capture a mark per token at a cut (called after every matchday close). Stored marks
 * are never a source, and a token with no fresh price at t gets no mark (readers then fall back to
 * the last real one, until it is older than their max age).
 */
export async function captureMarks(store: DocStore, source: PriceSource, tokens: string[], t: number): Promise<MarkDoc[]> {
  const out: MarkDoc[] = [];
  const fresh = withoutStored(source);
  if (!fresh) return out;
  for (const token of tokens) {
    const m = await fresh.markAt(token, t).catch(() => null);
    if (!m || !Number.isFinite(m.usd) || !(m.usd > 0) || isStoredCopy(m.source) || isStaleMark(m.at, t)) continue;
    // stored at the cut, with the time the price was really observed
    const doc: MarkDoc = { id: `${token.toLowerCase()}_${t}`, token: token.toLowerCase(), t, usd: m.usd, source: m.source, ...(m.at < t ? { observedAt: m.at } : {}) };
    await store.set(COL.marks, doc.id, doc);
    out.push(doc);
  }
  return out;
}

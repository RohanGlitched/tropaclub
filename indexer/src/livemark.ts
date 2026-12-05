// The mark per token published in index.json: the price buys are checked against, with its source and the time
// that price was observed. Units: USD per whole raw token (share price x uiMultiplier), like every mark here.
//
//   chainlink  Chainlink "Coinbase <TICKER>" feed answer, at its updatedAt (tokens with a feed)
//   nav        Coinbase tokenized-stocks API nav_price, at nav_price_updated_at
//   dex        deepest DEX pair (DexScreener), at the time this run read it
//   reference  underlying stock's last trade (Yahoo regularMarketPrice x multiplier), at regularMarketTime
//
// A token with a feed uses Chainlink while it is fresh. Otherwise the most recently observed fresh price wins
// (ties: nav, then dex, then reference). Nothing is ever copied forward from an earlier run: every candidate is an
// observation made by this run (or the observation time the source reports), and a mark is stale once 3 NYSE
// sessions have opened since it was observed. A stale mark is still published, flagged, so readers can say why
// a token has no price check; the clubs engine never checks or scores a buy against one.
import { DAY, dayIdx, etOffset } from './time.ts';

export type LiveMarkSource = 'chainlink' | 'nav' | 'dex' | 'reference';
export interface LiveMark { usd: number; source: LiveMarkSource; at: string; stale: boolean }
export interface Observation { usd: number; at: number }

// NYSE full closures (ET dates) in the season window. Same list as clubs/src/calendar.ts NYSE_HOLIDAYS.
export const NYSE_HOLIDAYS = new Set(['2026-11-26', '2026-12-25', '2027-01-01', '2027-01-18']);
export const MARK_STALE_AFTER_SESSIONS = 3;

const isoDate = (d: number) => new Date(d * DAY * 1000).toISOString().slice(0, 10);
const isTradingDay = (d: number) => { const wd = new Date(d * DAY * 1000).getUTCDay(); return wd >= 1 && wd <= 5 && !NYSE_HOLIDAYS.has(isoDate(d)); };
// 09:30 ET on UTC day index d (an ET date has the same calendar date)
const openOf = (d: number) => { const local = d * DAY + 9.5 * 3600; return local - etOffset(local + 5 * 3600); };

/** NYSE regular sessions that opened after `a` and at or before `b`. */
export function sessionsOpenedBetween(a: number, b: number): number {
  if (!(b > a)) return 0;
  let n = 0;
  for (let d = dayIdx(a) - 1, end = dayIdx(b) + 1, i = 0; d <= end && i < 400; d++, i++) {
    if (!isTradingDay(d)) continue;
    const o = openOf(d);
    if (o > a && o <= b) n++;
  }
  return n;
}
export const isStale = (at: number, now: number) => sessionsOpenedBetween(at, now) >= MARK_STALE_AFTER_SESSIONS;

const ok = (o: Observation | null | undefined): o is Observation => !!o && Number.isFinite(o.usd) && o.usd > 0 && Number.isFinite(o.at) && o.at > 0;
const round8 = (x: number) => Number(x.toPrecision(8));

export function pickLiveMark(c: { chainlink?: Observation | null; nav?: Observation | null; dex?: Observation | null; reference?: Observation | null }, now: number): LiveMark | null {
  const mk = (o: Observation, source: LiveMarkSource): LiveMark => ({ usd: round8(o.usd), source, at: new Date(o.at * 1000).toISOString(), stale: isStale(o.at, now) });
  if (ok(c.chainlink) && !isStale(c.chainlink.at, now)) return mk(c.chainlink, 'chainlink');
  const cands: [Observation, LiveMarkSource][] = [];
  for (const k of ['nav', 'dex', 'reference'] as const) { const o = c[k]; if (ok(o)) cands.push([o, k]); }
  const fresh = cands.filter(([o]) => !isStale(o.at, now));
  if (fresh.length) {
    let best = fresh[0];
    for (const x of fresh) if (x[0].at > best[0].at) best = x; // strictly later wins: ties keep nav > dex > reference
    return mk(best[0], best[1]);
  }
  // everything is stale: publish the latest observation, flagged
  const all: [Observation, LiveMarkSource][] = ok(c.chainlink) ? [[c.chainlink, 'chainlink'], ...cands] : cands;
  if (!all.length) return null;
  let best = all[0];
  for (const x of all) if (x[0].at > best[0].at) best = x;
  return mk(best[0], best[1]);
}

// Season 1 (the Caps leaderboard) for pages and routes: the public numbers, one wallet's
// standing. Cached 60 s per instance like the boards.
import 'server-only';
import type { SeasonStanding, SeasonStats } from '@tropaclub/clubs';
import { tryClubs } from './clubs';

export type { SeasonStanding, SeasonStats };

const TTL_MS = 60_000;
const memo = new Map<string, { at: number; p: Promise<unknown> }>();
function cached<T>(key: string, run: () => Promise<T | null>): Promise<T | null> {
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.p as Promise<T | null>;
  const p = run().then((v) => {
    if (v == null) memo.delete(key); // a failure is not kept
    return v;
  });
  if (memo.size > 2000) memo.clear();
  memo.set(key, { at: Date.now(), p });
  return p;
}

/** Totals, provisional counts and the exclusion-reason counts. Null if the clubhouse is slow. */
export const getSeasonStats = (ms = 8000) => cached<SeasonStats>('stats', () => tryClubs((svc) => svc.seasonStats(), ms));

/** One wallet's Season 1 Caps, rank and breakdown (public: no handle). */
export const getSeasonStanding = (wallet: string, ms = 8000) =>
  cached<SeasonStanding>(`w:${wallet.toLowerCase()}`, () => tryClubs((svc) => svc.seasonStanding(wallet), ms));


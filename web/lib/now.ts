// Where the season stands right now, worked out from the NYSE calendar (clubs/src/calendar.ts), so
// every time-bound line reads correctly on any date: "Now: GW1, Mon Nov 30 – Fri Dec 4, closes 21:00 UTC".
// Server only (the calendar shares a module with node:crypto); pages pass the strings down.
import { SEASON, currentGameweek, gameweekById, type Gameweek } from '@clubs/calendar';
import rules from './rules.json';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Mon Nov 30" for an ET calendar date (YYYY-MM-DD). */
export const etDayLabel = (date: string) => {
  const d = new Date(`${date}T12:00:00Z`);
  return `${DAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
};
/** "21:00 UTC" for a unix time. */
const utcClock = (tSec: number) => {
  const d = new Date(tSec * 1000);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`;
};

export { listAnd } from './site';

/** "Mon Nov 30 – Fri Dec 4": a gameweek's first and last trading day. */
export const gwDays = (g: Gameweek) => `${etDayLabel(g.tradingDays[0]!.date)} – ${etDayLabel(g.tradingDays[g.tradingDays.length - 1]!.date)}`;

const S1_END = Math.floor(Date.parse(rules.season1.endAt) / 1000);
const S1_GWS = rules.season1.gameweeks as string[];
const S1_END_DAY = etDayLabel(gameweekById(S1_GWS[S1_GWS.length - 1]!).tradingDays.at(-1)!.date);
/** GW1, the first gameweek with fixtures. */
const FIXTURES_FROM = gameweekById('GW1');

export interface NowState {
  /** The gameweek whose buy window holds this moment (after a Friday close, the next one). */
  gw: Gameweek | null;
  /** "Now: GW1, Mon Nov 30 – Fri Dec 4, closes 21:00 UTC" */
  line: string;
  /** The same without "Now: ", for a line that already carries a Now tag. */
  label: string;
  /** "The second of Season 1's three gameweeks." Or the practice week, or "Season 1 ended …". */
  note: string;
  /** The gameweek has not reached its first open yet (a weekend, or Monday before 09:30 ET). */
  upcoming: boolean;
}

/** Where the season stands at `tMs` (Date.now() by default). */
export function nowState(tMs = Date.now()): NowState {
  const t = Math.floor(tMs / 1000);
  const first = SEASON[0]!;
  const g = currentGameweek(t);
  if (!g) {
    if (t <= first.buyFrom) return { gw: null, line: `Next: GW0, ${gwDays(first)}`, label: `GW0 is next, ${gwDays(first)}`, note: 'The practice week. Buying opens on its first day.', upcoming: true };
    return { gw: null, line: 'The season is over', label: 'The season is over', note: 'Every gameweek of this season has closed.', upcoming: false };
  }
  const upcoming = t < g.openAt;
  const closes = utcClock(g.cutAt);
  const label = upcoming ? `GW${g.index} is next, ${gwDays(g)}; buys from now count for it` : `GW${g.index}, ${gwDays(g)}, closes ${closes}`;
  const pos = S1_GWS.indexOf(g.id);
  const ORD = ['first', 'second', 'third', 'fourth', 'fifth'];
  const count = ['one', 'two', 'three', 'four', 'five'][S1_GWS.length - 1] ?? String(S1_GWS.length);
  let note: string;
  if (t >= S1_END) note = `Season 1 ended ${S1_END_DAY}. Its Caps are being settled before allocations are published.`;
  else if (pos === S1_GWS.length - 1) note = `The last gameweek of Season 1, which ends at this close.`;
  else if (pos >= 0) note = `${g.preseason ? 'The practice week, and the ' : 'The '}${ORD[pos] ?? `${pos + 1}th`} of Season 1’s ${count} gameweeks.`;
  else note = g.preseason ? 'The practice week.' : '';
  return { gw: g, line: `Now: ${label}`, label, note, upcoming };
}

/** Have weekly fixtures started (GW1's Monday open)? */
export const fixturesStarted = (tMs = Date.now()) => tMs / 1000 >= FIXTURES_FROM.openAt;
/** "Mon Nov 30": the day fixtures started (or start). */
export const FIXTURES_FROM_DAY = etDayLabel(FIXTURES_FROM.tradingDays[0]!.date);
/**
 * "Clubs of 3 or more have been paired each week since Mon Nov 30" (or "From Mon Nov 30, clubs of 3
 * or more are paired each week" before that). No trailing full stop.
 */
export const pairedLine = (tMs = Date.now()) =>
  fixturesStarted(tMs) ? `Clubs of 3 or more have been paired each week with a club of a similar size since ${FIXTURES_FROM_DAY}` : `From ${FIXTURES_FROM_DAY}, clubs of 3 or more are paired each week with a club of a similar size`;

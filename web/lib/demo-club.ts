// The example club at /club/demo: static, made-up data that shows how a club page works while
// there are no real clubs to point at. Nothing here is read from the clubs service, Firestore or
// the chain, and nothing is written. Every wallet is a placeholder (0x000…dE01 to dE06) that no
// one holds, and every name is invented.
import type { CrestRecipe } from '@/components/ds/Pennant';
import { PLAY_USD } from './site';

export interface DemoMember {
  wallet: string;
  /** null shows the shortened wallet instead, as a real club page does for a member with no nickname. */
  nickname: string | null;
  played: boolean;
  /** As streakBadge() prints it, with ", " in place of " · " (the real page does the same). */
  badge: string | null;
  /** This week's return on what they bought: bragging rights only, it decides nothing. */
  returnPct: number | null;
  /** Small print for a Bench member. */
  note?: string;
}

export interface DemoFixture {
  gw: string;
  label: string;
  opponent: string | null;
  /** A key of the FIXTURE wording map on the club page. */
  status: 'preseason' | 'leading' | 'won' | 'lost' | 'drawn' | 'upcoming';
  ours: { played: number; members: number } | null;
  theirs: { played: number; members: number } | null;
  note: string;
}

export interface DemoTableRow {
  id: string;
  name: string;
  crest: CrestRecipe;
  note?: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  bonus: number;
  points: number;
}

export const DEMO_CLUB = {
  name: 'Sunday League Savers',
  kind: 'Private club',
  crest: { primary: '#12A874', secondary: '#F4F1E8', pattern: 'chevron', emblem: 'sun' } as CrestRecipe,
  gw: { id: 'GW1', label: 'GW1, Nov 30 – Dec 4', close: 'Fri 4:00 PM ET' },
  /** The member the page is shown as: she has played this week, so she can nudge. */
  viewer: 'Ana',
  members: [
    { wallet: '0x000000000000000000000000000000000000dE01', nickname: 'Ana', played: true, badge: 'Regular, 4 paydays', returnPct: 1.84 },
    { wallet: '0x000000000000000000000000000000000000dE02', nickname: 'Kofi', played: true, badge: 'Payday streak, 3', returnPct: 0.64 },
    { wallet: '0x000000000000000000000000000000000000dE03', nickname: 'Mei', played: true, badge: 'Payday streak, 2', returnPct: 0.1 },
    { wallet: '0x000000000000000000000000000000000000dE04', nickname: 'Diego', played: true, badge: 'First payday', returnPct: -0.35 },
    { wallet: '0x000000000000000000000000000000000000dE05', nickname: 'Sam', played: false, badge: 'First payday', returnPct: null, note: 'Bought in the practice week, not yet this week' },
    { wallet: '0x000000000000000000000000000000000000dE06', nickname: null, played: false, badge: null, returnPct: null, note: 'Joined this week, not bought yet' },
  ] as DemoMember[],
  /** The middle return of the members who played (the median of 1.84, 0.64, 0.10 and -0.35). */
  middleReturnPct: 0.37,
  opponent: {
    name: 'Harbour Road Five',
    crest: { primary: '#8AB8FF', secondary: '#121037', pattern: 'hoops', emblem: 'anchor' } as CrestRecipe,
    members: 5,
    played: 2,
  },
  fixtures: [
    { gw: 'GW0', label: 'GW0, Nov 24 – Nov 27', opponent: null, status: 'preseason', ours: { played: 4, members: 5 }, theirs: null, note: 'Practice week: no pairing and no points. 4 of the 5 members then bought.' },
    { gw: 'GW1', label: 'GW1, Nov 30 – Dec 4', opponent: 'Harbour Road Five', status: 'leading', ours: { played: 4, members: 6 }, theirs: { played: 2, members: 5 }, note: 'This week, still open. The result is set at the Friday close.' },
    { gw: 'GW2', label: 'GW2, Dec 7 – Dec 11', opponent: null, status: 'upcoming', ours: null, theirs: null, note: 'The pairing is drawn when the week opens, with a club of a similar size.' },
  ] as DemoFixture[],
  /** How the table would stand if GW1 closed now. Every club in it is made up. */
  table: [
    { id: 'old-mill', name: 'Old Mill Regulars', crest: { primary: '#FF5C4D', secondary: '#F4F1E8', pattern: 'halves', emblem: 'peak' }, note: '5 of 6 bought', played: 1, won: 1, drawn: 0, lost: 0, bonus: 1, points: 4 },
    { id: 'demo', name: 'Sunday League Savers', crest: { primary: '#12A874', secondary: '#F4F1E8', pattern: 'chevron', emblem: 'sun' }, note: 'This example club', played: 1, won: 1, drawn: 0, lost: 0, bonus: 0, points: 3 },
    { id: 'quiz', name: 'Tuesday Quiz Team', crest: { primary: '#121037', secondary: '#8AB8FF', pattern: 'sash', emblem: 'star' }, note: '3 of 5 bought', played: 1, won: 0, drawn: 1, lost: 0, bonus: 0, points: 1 },
    { id: 'canal', name: 'Canal Street Collective', crest: { primary: '#F4F1E8', secondary: '#12A874', pattern: 'quarters', emblem: 'leaf' }, note: '4 of 7 bought', played: 1, won: 0, drawn: 1, lost: 0, bonus: 0, points: 1 },
    { id: 'harbour', name: 'Harbour Road Five', crest: { primary: '#8AB8FF', secondary: '#121037', pattern: 'hoops', emblem: 'anchor' }, note: '2 of 5 bought', played: 1, won: 0, drawn: 0, lost: 1, bonus: 0, points: 0 },
    { id: 'night', name: 'Night Shift Savers', crest: { primary: '#121037', secondary: '#FF5C4D', pattern: 'chevron', emblem: 'bolt' }, note: '1 of 4 bought', played: 1, won: 0, drawn: 0, lost: 1, bonus: 0, points: 0 },
  ] as DemoTableRow[],
} as const;

/** The nudge message a member who played sends a teammate on the Bench, in the real message's shape. */
export const demoNudgeText = (from: string) =>
  `${from} sent you a nudge for ${DEMO_CLUB.name} this week. We need you for the 80% bonus: buy $${PLAY_USD} or more before ${DEMO_CLUB.gw.id} closes ${DEMO_CLUB.gw.close}.`;

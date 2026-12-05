import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { nowState, pairedLine, fixturesStarted } from '../lib/now';
import { splitWeeks } from '../lib/weeks';
import { statSentence } from '../lib/ticket';
import { CHANGELOG, changelogAt, listAnd } from '../lib/site';

const at = (iso: string) => Date.parse(iso);

describe('the computed "Now" line', () => {
  it('names the gameweek in play, its trading days and its close, from the NYSE calendar', () => {
    expect(nowState(at('2026-12-01T12:00:00Z')).line).toBe('Now: GW1, Mon Nov 30 – Fri Dec 4, closes 21:00 UTC');
    expect(nowState(at('2026-12-01T12:00:00Z')).note).toBe('The second of Season 1’s three gameweeks.');
    expect(nowState(at('2026-11-25T12:00:00Z')).line).toBe('Now: GW0, Tue Nov 24 – Fri Nov 27, closes 18:00 UTC'); // half day
    expect(nowState(at('2026-12-09T12:00:00Z')).note).toBe('The last gameweek of Season 1, which ends at this close.');
  });
  it('says what comes next over a weekend, and that Season 1 has ended after Dec 11', () => {
    const sat = nowState(at('2026-12-05T12:00:00Z'));
    expect(sat.upcoming).toBe(true);
    expect(sat.line).toBe('Now: GW2 is next, Mon Dec 7 – Fri Dec 11; buys from now count for it');
    expect(nowState(at('2026-12-15T12:00:00Z')).note).toMatch(/^Season 1 ended Fri Dec 11\./);
  });
  it('words the fixtures line for before and after Mon Nov 30', () => {
    expect(fixturesStarted(at('2026-11-30T10:00:00Z'))).toBe(false);
    expect(pairedLine(at('2026-11-27T10:00:00Z'))).toMatch(/^From Mon Nov 30, clubs of 3 or more are paired/);
    expect(pairedLine(at('2026-12-02T10:00:00Z'))).toMatch(/have been paired each week .* since Mon Nov 30$/);
  });
});

describe('weekly numbers use complete weeks', () => {
  const weeks = [
    { weekStart: '2026-11-16', buyers: 7128, newBuyers: 2587, medianBuyUsd: 10.33 },
    { weekStart: '2026-11-23', buyers: 7362, newBuyers: 3094, medianBuyUsd: 4.64 },
    { weekStart: '2026-11-30', buyers: 502, newBuyers: 142, medianBuyUsd: 23.97 },
  ];
  it('keeps the running week apart as "so far"', () => {
    const s = splitWeeks(weeks, '2026-11-30T05:10:34.000Z');
    expect(s.last?.weekStart).toBe('2026-11-23');
    expect(s.partial?.weekStart).toBe('2026-11-30');
    expect(s.complete).toHaveLength(2);
  });
  it('counts a week as complete once its Sunday has ended', () => {
    expect(splitWeeks(weeks, '2026-12-07T00:00:00.000Z').partial).toBeNull();
  });
});

describe('ticket lines', () => {
  const best = { key: 'longestHold' as const, label: 'Longest holders', pct: 0.5 };
  it('says "Joint longest" for a tie and only says "Longest" for the real longest hold', () => {
    expect(statSentence(best, { days: 105, maxDays: 105, tiedAtMax: 14 })).toBe('Joint longest holder (105 days)');
    expect(statSentence(best, { days: 105, maxDays: 105, tiedAtMax: 1 })).toBe('Longest holder in the ground (105 days)');
    expect(statSentence(best, { days: 101, maxDays: 105, tiedAtMax: 3 })).toBe('Held longer than 99% of real holders (101 days)');
    expect(statSentence(best)).toBe('Among the longest-holding 1% of real holders');
  });
});

describe('the changelog', () => {
  it('moves dated next steps into the log once they have happened', () => {
    const before = changelogAt(at('2026-11-30T06:00:00Z'));
    expect(before.next.map((u) => u.date)).toEqual(['Mon Nov 30', 'Fri Dec 11', 'Fri Dec 18']);
    const after = changelogAt(at('2026-12-12T00:00:00Z'));
    expect(after.next.map((u) => u.date)).toEqual(['Fri Dec 18']);
    expect(after.log[0]!.text).toMatch(/^Season 1 ended/);
    expect(after.log.some((l) => /^Weekly pairings \(fixtures\) started/.test(l.text))).toBe(true);
  });
  it('records Caps as leaderboard points, with the season dates and no extension story', () => {
    expect(CHANGELOG.some((c) => c.date === '5 Dec 2026' && /leaderboard points/.test(c.text) && /Tue Nov 24 to Fri Dec 11/.test(c.text))).toBe(true);
    expect(CHANGELOG.some((c) => /extended|deadline moved/i.test(c.text))).toBe(false);
  });
  it('joins lists in plain English', () => {
    expect(listAnd(['GW0', 'GW1', 'GW2'])).toBe('GW0, GW1 and GW2');
  });
});

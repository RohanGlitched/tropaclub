import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import rules from '../lib/rules.json';
import { CAPS_COPY, CAPS_COPY_LINK, TERMS_HREF } from '../lib/season';
import { capsPointsLine } from '../lib/site';

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const web = path.join(here, '..');
const docs = path.join(web, '..', 'docs', 'src');

function files(dir: string, exts: string[]): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...files(p, exts));
    else if (exts.some((x) => e.name.endsWith(x))) out.push(p);
  }
  return out;
}

describe('Season 1 Caps copy', () => {
  it('keeps the Season 1 rules: leaderboard points, no token', () => {
    expect(rules.season1.terms).toHaveLength(5);
    expect(rules.season1.terms[0]).toContain('no cash or token value');
    expect(rules.season1.terms).toContain('Buying and clubs are offered outside the US and sanctioned regions; checking a wallet works everywhere.');
    expect(rules.regionLine).toBe('Buying and clubs are offered outside the US and sanctioned regions; checking a wallet works everywhere.');
  });
  it('has no social quests: Caps come only from verified buys', () => {
    const s = rules.season1.social;
    expect([s.follow, s.likeRepost, s.post, s.max]).toEqual([0, 0, 0, 0]);
    expect('socialTerms' in rules.season1).toBe(false);
    expect(rules.season1.faq.map((f) => f.q)).toContain('Are Caps worth money?');
  });
  it('names no token or airdrop in the short lines', () => {
    expect(rules.season1.banner).not.toMatch(/TROPA|airdrop/i);
    expect(CAPS_COPY).not.toMatch(/TROPA|airdrop/i);
    expect(CAPS_COPY_LINK).toEqual({ label: 'How Caps work.', href: '/season#rules' });
    expect(TERMS_HREF).toBe('/season#rules');
  });
  it('leaves no page, lib or docs source with a token, an airdrop or a social quest', () => {
    const all = [...files(path.join(web, 'app'), ['.ts', '.tsx']), ...files(path.join(web, 'components'), ['.ts', '.tsx']), ...files(path.join(web, 'lib'), ['.ts', '.tsx', '.json']), ...files(docs, ['.html'])];
    const bad = all.filter((f) => /\$TROPA|airdrop|Like and repost|Follow @tropaclubxyz/i.test(fs.readFileSync(f, 'utf8')));
    expect(bad.map((f) => path.relative(web, f))).toEqual([]);
  });
  it('runs Season 1 to the GW2 close, Fri Dec 11 21:00 UTC', () => {
    expect(rules.season1.startAt).toBe('2026-11-24T14:30:00.000Z');
    expect(rules.season1.endAt).toBe('2026-12-11T21:00:00.000Z');
    expect(rules.season1.gameweeks).toEqual(['GW0', 'GW1', 'GW2']);
    const end = rules.season1.timeline.find((t) => t.title.startsWith('Season 1 ends'))!;
    expect(end.at).toBe(rules.season1.endAt);
    expect(end.text).toContain('Fri Dec 11');
    expect(end.text).toContain('Fri Dec 18');
    expect(JSON.stringify(rules)).not.toMatch(/Dec 4|GW0 and GW1/);
  });
  it('prints the ticket Caps line with the Season 1 rank', () => {
    expect(capsPointsLine({ caps: 3.5, rank: 12 })).toBe('3.5 Caps · rank #12 in Season 1');
  });
  it('leaves no page or docs source with the old Caps lines', () => {
    const all = [...files(path.join(web, 'app'), ['.ts', '.tsx']), ...files(path.join(web, 'components'), ['.ts', '.tsx']), ...files(path.join(web, 'lib'), ['.ts', '.tsx', '.json']), ...files(docs, ['.html'])];
    expect(all.length).toBeGreaterThan(20);
    const stale = all.filter((f) => /announced separately|Not money, not a token|Cosmetic only: nothing here/i.test(fs.readFileSync(f, 'utf8')));
    expect(stale.map((f) => path.relative(web, f))).toEqual([]);
  });
});

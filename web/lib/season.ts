// Season 1 (the Caps leaderboard season): values and copy from rules.json (season1), safe for
// client components. The engine reads the same file (clubs/src/seasondefs.ts).
import rules from './rules.json';

const s1 = rules.season1;
export const SEASON1 = {
  ...s1,
  startAtMs: Date.parse(s1.startAt),
  endAtMs: Date.parse(s1.endAt),
  founderCaps: rules.caps.founder,
  caps: rules.caps,
} as const;

export const SEASON_PATH = '/season';
export const TERMS_HREF = '/season#rules';
export const X_HANDLE = s1.social.handle;
export const X_URL = `https://x.com/${s1.social.handle}`;

/** "Caps are season points, … for bragging rights." (then the "How Caps work." link) */
export const CAPS_COPY: string = rules.caps.copy;
export const CAPS_COPY_LINK: { label: string; href: string } = rules.caps.copyLink;


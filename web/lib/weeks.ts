import type { StatsFile } from '@shared/types';

type Week = StatsFile['weeklyBuyers'][number];

/**
 * The weekly buyer counts split into complete weeks and the week still running. A week (Monday to
 * Sunday, UTC) is complete once its Sunday has ended before the count was taken. Headline numbers
 * use the last complete week; the running week is only ever shown as "so far".
 */
export function splitWeeks(weeks: Week[], asOf: string): { complete: Week[]; last: Week | null; partial: Week | null } {
  const at = Date.parse(asOf);
  const ends = (w: Week) => Date.parse(`${w.weekStart}T00:00:00Z`) + 7 * 86_400_000;
  const complete = isNaN(at) ? weeks : weeks.filter((w) => ends(w) <= at);
  const partial = !isNaN(at) ? weeks.find((w) => ends(w) > at) ?? null : null;
  return { complete, last: complete[complete.length - 1] ?? null, partial };
}

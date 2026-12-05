import type { StatsFile } from '@shared/types';
import { fmtDate, fmtInt } from '@/lib/format';

/**
 * Weekly buyers: returning and first-time, stacked. Plain bars with direct labels and a table fallback.
 * `partial` is the week still running: drawn faint and labelled "so far", never scaled as if complete.
 */
export default function WeeklyChart({ weeks, partial = null, asOf }: { weeks: StatsFile['weeklyBuyers']; partial?: StatsFile['weeklyBuyers'][number] | null; asOf?: string }) {
  // "so far" only while the count is from today (UTC); otherwise the faint bar names its count time
  const fresh = !asOf || asOf.slice(0, 10) === new Date().toISOString().slice(0, 10);
  const done = weeks.slice(partial ? -5 : -6);
  const data = partial ? [...done, partial] : done;
  if (!data.length) return <p className="muted">Weekly buyer counts are not published yet.</p>;
  const max = Math.max(...data.map((w) => w.buyers), 1);
  const H = 170;
  const bw = 64;
  const gap = 34;
  const W = data.length * (bw + gap) - gap;
  return (
    <figure className="weekly">
      <svg viewBox={`0 0 ${W} ${H + (partial ? 62 : 48)}`} role="img" aria-label={`Wallets that bought a stock token each week: ${data.map((w) => `${fmtInt(w.buyers)} in the week of ${fmtDate(w.weekStart)}${w === partial ? ' (so far)' : ''}`).join(', ')}.`}>
        {data.map((w, i) => {
          const x = i * (bw + gap);
          const h = (w.buyers / max) * H;
          const hn = (Math.min(w.newBuyers, w.buyers) / max) * H;
          const sofar = w === partial;
          return (
            <g key={w.weekStart} className={sofar ? 'bar-sofar' : undefined}>
              <rect x={x} y={H - h + 22} width={bw} height={Math.max(0, h - hn - 2)} className="bar-ret" />
              <rect x={x} y={H - hn + 22} width={bw} height={hn} className="bar-new" />
              <text x={x + bw / 2} y={H - h + 14} textAnchor="middle" className="bar-val">{fmtInt(w.buyers)}</text>
              <text x={x + bw / 2} y={H + 42} textAnchor="middle" className="bar-lab">{fmtDate(w.weekStart).replace(/ \d{4}$/, '')}</text>
              {sofar && <text x={x + bw / 2} y={H + 58} textAnchor="middle" className="bar-lab">{fresh ? 'so far' : 'latest count'}</text>}
            </g>
          );
        })}
      </svg>
      <figcaption>
        <span><i className="sw sw-ret" />Bought before</span>
        <span><i className="sw sw-new" />First-ever buy</span>
        <span className="muted">Week starting (Monday, UTC). {partial ? (fresh ? 'The faint bar is this week so far. ' : `The faint bar is the running week, latest count: ${fmtDate(asOf, true)}. `) : ''}Bots with over 50 swaps removed. All of Base, not Tropa Club users.</span>
      </figcaption>
    </figure>
  );
}

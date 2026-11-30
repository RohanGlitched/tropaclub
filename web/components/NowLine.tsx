import { nowState } from '@/lib/now';

/**
 * "NOW  GW1, Mon Nov 30 – Fri Dec 4, closes 21:00 UTC. The second of Season 1’s three gameweeks."
 * Worked out from the NYSE calendar at render time, so it is right on any date. Pages that show it
 * are rendered per request.
 */
export default function NowLine({ className, note = true }: { className?: string; note?: boolean }) {
  const s = nowState();
  return (
    <p className={`now-line${className ? ` ${className}` : ''}`}>
      <span className="tag">Now</span>
      <span>
        <b className="num">{s.label}</b>
        {note && s.note ? <span className="now-note"> · {s.note}</span> : null}
      </span>
    </p>
  );
}

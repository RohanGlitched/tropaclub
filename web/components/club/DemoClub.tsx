'use client';

// The example club's interactive parts (/club/demo). Same TeamSheet and LeagueTable as a real club,
// but nothing here fetches, posts or opens another app: a nudge only shows its message.
import { useState } from 'react';
import TeamSheet, { type Member } from '@/components/ds/TeamSheet';
import LeagueTable, { type LeagueColumn } from '@/components/ds/LeagueTable';
import { Pennant, type CrestRecipe } from '@/components/ds/Pennant';
import type { DemoTableRow } from '@/lib/demo-club';

interface Nudge { id: string; name: string; text: string }

/** The roster with a nudge preview: tapping "Send a nudge" shows the message, and sends nothing. */
export function DemoRoster({ members, crest, nudges, clubName, from }: { members: Member[]; crest: CrestRecipe; nudges: Nudge[]; clubName: string; from: string }) {
  const [list, setList] = useState(members);
  const [open, setOpen] = useState<Nudge | null>(nudges[0] ?? null);
  const onCallUp = (id: string) => {
    const n = nudges.find((x) => x.id === id);
    if (!n) return;
    setList((l) => l.map((m) => (m.id === id ? { ...m, calledUp: true } : m)));
    setOpen(n);
  };
  return (
    <div>
      <TeamSheet members={list} kit={crest} onCallUp={onCallUp} playingLabel="Played" />
      {open && (
        <div className="callup demo-callup" role="status" id="nudge">
          <h4>Nudge preview: {from} to {open.name}</h4>
          <p className="callup-text">{open.text}</p>
          <p className="muted small">A real nudge also carries a link to the club page.</p>
          <div className="share-row" aria-label="Preview only: these buttons are switched off">
            <button type="button" className="btn btn-sm" disabled>Copy link</button>
            <button type="button" className="btn btn-sm" disabled>WhatsApp</button>
            <button type="button" className="btn btn-sm" disabled>Telegram</button>
          </div>
          <p className="muted small">Preview only: on this example nothing opens and nothing is sent. One nudge per teammate each gameweek. {clubName} gets a bonus point if 80% of members buy this week.</p>
        </div>
      )}
    </div>
  );
}

const lead = (r: DemoTableRow) => (
  <span className={`demo-lead${r.id === 'demo' ? ' demo-lead-us' : ''}`}>
    <Pennant kit={r.crest} width={18} emblem="none" />
    <span>
      {r.name}
      {r.note && <small>{r.note}</small>}
    </span>
  </span>
);

/** The same columns as the real club table on /league, with names that link nowhere. */
export function DemoTable({ rows }: { rows: DemoTableRow[] }) {
  const columns: LeagueColumn<DemoTableRow>[] = [
    { key: 'played', label: 'Weeks paired', value: (r) => r.played },
    { key: 'won', label: 'Higher (3)', value: (r) => r.won },
    { key: 'drawn', label: 'Level (1)', value: (r) => r.drawn },
    { key: 'lost', label: 'Lower (0)', value: (r) => r.lost },
    { key: 'bonus', label: 'Bonus', value: (r) => r.bonus },
    { key: 'points', label: 'Points', strong: true, value: (r) => r.points },
  ];
  return <LeagueTable rows={rows} columns={columns} rowKey={(r) => r.id} lead={lead} leadLabel="Club" leadText={(r) => r.name} initialSort="points" caption="Example club rankings if gameweek 1 closed now. Every club is made up." controls={false} />;
}

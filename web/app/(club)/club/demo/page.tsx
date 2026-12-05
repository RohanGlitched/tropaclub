import type { Metadata } from 'next';
import Link from 'next/link';
import { Crumbs, NextStrip } from '@/components/nav/Wayfinding';
import PageSections from '@/components/nav/PageSections';
import Anchor from '@/components/nav/Anchor';
import { Crest, Pennant } from '@/components/ds/Pennant';
import Scoreboard from '@/components/ds/Scoreboard';
import type { Member } from '@/components/ds/TeamSheet';
import { DemoRoster, DemoTable } from '@/components/club/DemoClub';
import { DEMO_CLUB, demoFixtures, demoNudgeText, type DemoGw } from '@/lib/demo-club';
import { SEASON } from '@clubs/calendar';
import { gwDays, nowState } from '@/lib/now';
import { shortAddr } from '@/lib/format';
import { FIXTURE_SHORT, FIXTURE_STEPS, HABIT_USD, PLAY_USD, RULE_LINE, STREAK_SHORT } from '@/lib/site';

// An example club with made-up members, so a first-time visitor can see a club page before any
// real club exists. Static fixture data only (lib/demo-club.ts): no clubs service, no chain, no writes.
// Rendered at most every 10 minutes so the example week always matches the gameweek in play.
export const revalidate = 600;

export const metadata: Metadata = {
  title: 'Example club: a walkthrough with sample members',
  description: 'An example Tropa Club page with sample members: the Matchday card, who played and who is on the Bench, the weekly pairing and how a nudge works.',
  robots: { index: false, follow: false },
};

const signed = (n: number | null | undefined) => (n == null ? null : `${n > 0 ? '+' : ''}${n.toFixed(2)}%`);
// The same wording as the real club page (app/(club)/club/[id]/page.tsx).
const FIXTURE: Record<string, string> = {
  preseason: 'Practice week: clubs are listed by turnout, with no pairing and no points',
  leading: 'More of your club has played so far in this week’s pairing',
  won: 'More of your club played this week: 3 points',
  lost: 'Fewer of your club played this week: 0 points',
  drawn: 'Level this week: 1 point each',
  upcoming: 'Not paired yet',
};
const pctOf = (s: { played: number; members: number } | null) => (s && s.members ? Math.round((s.played / s.members) * 100) : null);

function ExampleTag() {
  return <span className="tag tag-quiet demo-tag">Example</span>;
}

export default function DemoClubPage() {
  const club = DEMO_CLUB;
  // the gameweek in play (after the last one, the last one), and its neighbours
  const g = nowState().gw ?? SEASON[SEASON.length - 1]!;
  const asDemo = (x: (typeof SEASON)[number] | undefined): DemoGw | null => (x ? { id: x.id, index: x.index, preseason: x.preseason, label: `${x.id}, ${gwDays(x)}` } : null);
  const cur = asDemo(g)!;
  const fixtures = demoFixtures(asDemo(SEASON[g.index - 1]), cur, asDemo(SEASON[g.index + 1]));
  const closeAt = new Date(g.cutAt * 1000);
  const close = `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][closeAt.getUTCDay()]} ${String(closeAt.getUTCHours()).padStart(2, '0')}:${String(closeAt.getUTCMinutes()).padStart(2, '0')} UTC`;
  const crest = club.crest;
  const nameOf = (m: (typeof club.members)[number]) => m.nickname ?? shortAddr(m.wallet);
  const members: Member[] = club.members.map((m) => {
    const ret = signed(m.returnPct);
    return {
      id: m.wallet,
      name: nameOf(m),
      status: m.played ? 'playing' : 'bench',
      badge: m.badge,
      note: m.played ? (ret ? `${ret} this week` : undefined) : m.note ?? 'Not bought yet this week',
      canCallUp: !m.played,
    };
  });
  const nudges = club.members.filter((m) => !m.played).map((m) => ({ id: m.wallet, name: nameOf(m), text: demoNudgeText(club.viewer, cur.id, close) }));
  const total = club.members.length;
  const played = club.members.filter((m) => m.played).length;
  const benched = total - played;
  const turnout = Math.round((played / total) * 100);
  const need = Math.max(0, Math.ceil(total * 0.8) - played);
  const top = club.members.filter((m) => m.returnPct != null).sort((a, b) => (b.returnPct ?? 0) - (a.returnPct ?? 0))[0];
  const opp = club.opponent;
  const oppPct = Math.round((opp.played / opp.members) * 100);

  return (
    <main id="main">
      <PageSections
        sections={[
          { id: 'card', label: 'Matchday card' },
          { id: 'team', label: 'Members' },
          { id: 'nudges', label: 'Nudges' },
          { id: 'fixtures', label: 'Weekly pairings' },
          { id: 'table', label: 'League table' },
          { id: 'rules', label: 'How it is scored' },
        ]}
      />
      <section className="wrap page-head">
        <div className="demo-banner" role="note" aria-label="Example club">
          <p className="demo-banner-title">Example club: a walkthrough with sample members.</p>
          <p>Every name, number and wallet on this page is a sample, to show how a club works week by week.</p>
          <p><Link className="demo-banner-link" href="/clubs#start">Start your club</Link></p>
        </div>
        <Crumbs trail={[{ label: 'Clubs', href: '/clubs' }, { label: 'Example club' }]} note={`${club.kind}, example`} />
        <div className="club-title">
          <Crest recipe={crest} width={64} title={`Crest of ${club.name}, an example club`} />
          <div>
            <h1>{club.name} <ExampleTag /></h1>
            <p className="ground-line">
              <span className="num">{total}</span> members. <span className="num">{played}</span> bought this week.
            </p>
          </div>
        </div>
        <p className="lede">
          This is how a private club&rsquo;s page looks midway through a week. You see it the way {club.viewer}, a member who has already bought this week, would see it. Friends each buy about ${HABIT_USD} of stock tokens a week from their own wallets; the page shows who bought and who is on the Bench.
        </p>
      </section>

      <section className="wrap section-tight club-main" id="card" aria-label="Matchday card, example">
        <div className="club-board">
          <Scoreboard
            title="Matchday card (example)"
            kicker={`${cur.label}, example midweek`}
            cells={[
              { label: 'Played', value: played },
              { label: 'Bench', value: benched },
              { label: 'Turnout %', value: turnout, pad: 2 },
            ]}
            foot={
              <>
                {turnout >= 80 ? 'Bonus point earned: 80% or more bought. ' : `${need} more ${need === 1 ? 'needs' : 'need'} to buy for the 80% bonus point. `}
                {top && <>Highest return {top.nickname ?? shortAddr(top.wallet)}, {signed(top.returnPct)}. </>}
                Club middle return {signed(club.middleReturnPct)}.
              </>
            }
          />
          <p className="fixture">
            <b>{FIXTURE.leading}</b> paired with {opp.name}, another sample club ({turnout}% of your club played, {oppPct}% of theirs)
          </p>
          <p className="muted small">Returns are for bragging rights only: no prize depends on them. Past results don’t predict future results. Not advice.</p>
          <div className="club-actions">
            <Link className="btn btn-accent" href="/clubs#start">Start your club</Link>
            <p className="muted small">This is a walkthrough. To join or buy, start your own club or join one with an invite.</p>
          </div>
        </div>

        <div className="club-sheet" id="team">
          <h2 className="h3">Members, {cur.id} <ExampleTag /><Anchor id="team" label="Members" /></h2>
          <DemoRoster members={members} crest={crest} nudges={nudges} clubName={club.name} from={club.viewer} />
          <p className="muted small demo-wallets">
            Wallets shown are sample placeholders: {club.members.map((m) => shortAddr(m.wallet)).join(', ')}.
          </p>
        </div>
      </section>

      <section className="band" id="nudges">
        <div className="wrap">
          <div className="section-head">
            <h2>How a nudge works <ExampleTag /><Anchor id="nudges" label="How a nudge works" /></h2>
          </div>
          <ol className="steps demo-steps">
            <li><h3>Buy first</h3><p>Only a member who has bought ${PLAY_USD} or more this week can nudge. Here that is {club.members.filter((m) => m.played).map(nameOf).join(', ').replace(/, (?=[^,]*$)/, ' and ')}.</p></li>
            <li><h3>Pick someone on the Bench</h3><p>Tap &ldquo;Send a nudge&rdquo; next to a teammate who hasn&rsquo;t bought yet. One nudge per teammate each week.</p></li>
            <li><h3>Send it yourself</h3><p>Tropa Club writes the message; you send it in WhatsApp or Telegram. Your friend then buys from their own wallet, or not.</p></li>
          </ol>
          <p className="after-table"><a className="btn" href="#team">See the nudge preview</a></p>
        </div>
      </section>

      <section className="wrap section" id="fixtures">
        <div className="section-head">
          <h2>Weekly pairings <ExampleTag /><Anchor id="fixtures" label="Weekly pairings" /></h2>
          <p>Each week a club of 3 or more is paired with a club of a similar size. Turnout decides it, never returns. {FIXTURE_SHORT}</p>
        </div>
        <ol className="demo-fixtures">
          {fixtures.map((f) => {
            const ours = pctOf(f.ours);
            const theirs = pctOf(f.theirs);
            return (
              <li key={f.gw} data-now={f.status === 'leading' || undefined}>
                <span className="demo-fx-gw num">{f.label}</span>
                <span className="demo-fx-vs">
                  <b>{f.opponent ? <>vs {f.opponent}</> : f.status === 'preseason' ? 'Practice week' : 'Not paired yet'}</b>
                  <small>{f.status === 'upcoming' ? f.note : `${FIXTURE[f.status] ?? 'Weekly pairing'}. ${f.note}`}</small>
                </span>
                <span className="demo-fx-score num">
                  {ours != null ? `${ours}%` : '—'}
                  {f.theirs ? <> to {theirs}%</> : null}
                </span>
                <span className="demo-fx-state">{f.status === 'leading' ? 'Leading' : f.status === 'preseason' ? 'No points' : f.status === 'upcoming' ? 'Next' : f.status === 'won' ? 'Won, 3 pts' : f.status}</span>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="wrap section" id="table">
        <div className="section-head">
          <h2>League table <ExampleTag /><Anchor id="table" label="League table" /></h2>
          <p>How this gameweek&rsquo;s results would stand if {cur.id} closed now. Every club in it is a sample. Points come from pairings and the 80% bonus; size and returns never count.</p>
        </div>
        <DemoTable rows={[...club.table]} />
      </section>

      <section className="wrap section" id="rules">
        <div className="section-head">
          <h2>How this club is scored<Anchor id="rules" label="How this club is scored" /></h2>
        </div>
        <ul className="limits">
          <li><h3>Played or Bench</h3><p>{RULE_LINE} Any stock token counts. Members who haven&rsquo;t bought yet that week are on the Bench.</p></li>
          <li><h3>The 80% bonus</h3><p>If 80% or more of members buy that week, the club gets a bonus point. One nudge per teammate each week helps get there.</p></li>
          <li>
            <h3>Weekly pairings (fixtures)</h3>
            <p>{FIXTURE_STEPS.lead}</p>
            <ol className="tiebreak">
              {FIXTURE_STEPS.steps.map((s) => <li key={s}>{s}</li>)}
            </ol>
            <p>{FIXTURE_STEPS.after} <Link href="/clubs#how-scored">The full rule</Link></p>
          </li>
          <li><h3>Payday streak</h3><p>{STREAK_SHORT} A habit badge: it never changes a score.</p></li>
          <li><h3>Status, not prizes</h3><p>Scores are bragging rights. Nothing of value is ever handed out for a return.</p></li>
          <li><h3>Your records</h3><p>In your club every member can open their own cost-basis statement. The sample members here have none.</p></li>
        </ul>
        <p className="after-table">
          <Link className="btn" href="/league">League</Link>
        </p>
      </section>

      <section className="closing">
        <div className="wrap closing-in">
          <div className="closing-crests" aria-hidden="true"><Pennant kit={crest} width={34} rail /></div>
          <h2>Start your club</h2>
          <p>Name it, get a crest, send the invite to your group chat. It is free and needs no buy.</p>
          <p className="closing-links"><Link className="btn btn-accent" href="/clubs#start">Start a club</Link><Link href="/clubs">All clubs</Link><Link href="/league">League</Link></p>
        </div>
      </section>

      <NextStrip
        items={[
          { title: 'Start a club', sub: 'Free, and needs no buy', href: '/clubs#start' },
          { title: 'League', sub: 'Club rankings, week by week', href: '/league' },
        ]}
      />
    </main>
  );
}

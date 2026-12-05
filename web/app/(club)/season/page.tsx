import type { Metadata } from 'next';
import Link from 'next/link';
import Term from '@/components/nav/Term';
import { Crumbs, NextStrip } from '@/components/nav/Wayfinding';
import PageSections from '@/components/nav/PageSections';
import Anchor from '@/components/nav/Anchor';
import OpensAt from '@/components/OpensAt';
import Countdown from '@/components/Countdown';
import SeasonMine from '@/components/season/SeasonMine';
import { CapsCopy } from '@/components/season/CapsCopy';
import NowLine from '@/components/NowLine';
import ExamplePanel from '@/components/ExamplePanel';
import { getSeasonStats } from '@/lib/server/season';
import { fmtDate, fmtInt } from '@/lib/format';
import { SEASON1, X_HANDLE, X_URL } from '@/lib/season';
import { DOCS_URL, PAUSED_MESSAGE, PLAY_USD, REGION_LINE, SCOUT_RULES, buyState, listAnd, notAffiliated, seasonPhase, utcDay, utcWhen } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Season 1 Caps',
  description: 'Season 1 runs Tue Nov 24 to Fri Dec 11 2026 (gameweeks GW0, GW1 and GW2). Caps are leaderboard points for buying through Tropa Club, holding and bringing friends: how to earn them, the checks, the rules and your Caps.',
};

const caps2 = (n: number) => n.toFixed(2);
const C = SEASON1.caps;

/** Every Cap value of Season 1, from rules.json. */
const EARN: { what: React.ReactNode; caps: string; note: string; max?: boolean }[] = [
  { what: <>Played a <Term id="gameweek">gameweek</Term>: a verified buy of ${PLAY_USD} or more through Tropa Club in it</>, caps: caps2(C.played), note: 'Once a gameweek.' },
  { what: <>That buy still held, ${SCOUT_RULES.holdUsd} or more, 7 days later (day 7)</>, caps: `+${caps2(C.heldD7)}`, note: 'Added on day 7.' },
  { what: <>Each credited friend (a <Term id="scout">scout</Term> credit)</>, caps: `+${caps2(C.scout)}`, note: `Up to ${C.scoutPerGw} friends a gameweek.` },
  { what: 'Most you can earn in one gameweek', caps: caps2(C.perGw), note: 'Played, holding and friends together.', max: true },
  { what: 'Founder Cap', caps: `+${caps2(SEASON1.founderCaps)}`, note: `${SEASON1.earn.founderRule} ${SEASON1.earn.founderNote}` },
];

/** A sample Season 1 table (made-up values) showing how the table reads. Placeholder wallets only. */
const EXAMPLE_TABLE: { who: string; caps: string; from: string; note?: string }[] = [
  { who: '0x0000…E001', caps: '3.50', from: 'Played GW0 and GW1, both held at day 7, 2 friends credited' },
  { who: '0x0000…E002', caps: '3.50', from: 'Played GW0, GW1 and GW2, founder Cap', note: 'Level on Caps: the earlier first buy ranks higher' },
  { who: '0x0000…E003', caps: '1.75', from: 'Played GW1, held at day 7, 1 friend credited' },
  { who: '0x0000…E004', caps: '1.00', from: 'Played GW2', note: 'Provisional: a new wallet, decided when the season closes' },
];

/** The anti-farming checks, in plain words. */
const CHECKS: { title: string; text: string }[] = [
  { title: 'Shared funders', text: 'A friend funded from the scout’s wallet, or sharing a first funder with the scout or with another of the scout’s friends, earns the scout nothing. A first funder is the first wallet that sent it money, native ETH included. The same rule applies to the founder Cap.' },
  { title: 'Wash trades', text: 'A buy, then a sell, then another buy of the same token within 24 hours scores nothing, for either buy.' },
  { title: 'Buys that don’t verify', text: 'Only buys made through Tropa Club that pass every check count: from the wallet itself, through the pinned route, at a fair price, with the stock token received. Anything else earns no Caps.' },
  { title: 'Team wallets', text: 'Founder, test and contest wallets are on a public exclusion list and stay off the table. The list is on the stats page.' },
  { title: 'New wallets are provisional', text: `A wallet first seen less than ${SEASON1.provisionalHours} hours before its first verified buy is held as provisional. Its Caps show on the table and are decided when the season closes.` },
];

export default async function SeasonPage() {
  const stats = await getSeasonStats();
  const now = Date.now();
  const phase = seasonPhase(now);
  const buy = buyState(now);
  const counting = !!stats && (stats.capsIssued > 0 || stats.wallets > 0);
  const excluded = stats?.excluded ?? [];

  return (
    <main id="main">
      <PageSections
        sections={[
          { id: 'numbers', label: 'Season 1 so far' },
          { id: 'yours', label: 'Your Caps' },
          { id: 'earn', label: 'How to earn' },
          { id: 'timeline', label: 'Timeline' },
          { id: 'checks', label: 'Checks' },
          { id: 'rules', label: 'Rules' },
          { id: 'faq', label: 'Questions' },
        ]}
      />

      <section className="wrap page-head s1-head">
        <Crumbs trail={[{ label: SEASON1.navLabel }]} />
        <div className="s1-head-grid">
          <div className="s1-head-text">
            <p className="hero-pitch">{SEASON1.name} · {utcDay(SEASON1.startAt)} to {utcDay(SEASON1.endAt)}</p>
            <h1>{SEASON1.headline}</h1>
            <p className="lede">
              Play each <Term id="gameweek">gameweek</Term>, keep holding and bring friends. The <Term id="caps">Caps</Term> you earn in <Term id="season-1">Season 1</Term> rank you on the season leaderboard, for bragging rights. The amount you buy doesn&rsquo;t matter: a ${PLAY_USD} buy counts the same as a $500 one.
            </p>
            {phase === 'before' ? (
              <>
                <p className="s1-status"><span className="tag">Opens soon</span> Season 1 opens <OpensAt at={SEASON1.startAt} />.</p>
                <p className="s1-count">Starts <Countdown at={SEASON1.startAt} now={now} /></p>
              </>
            ) : phase === 'during' ? (
              <>
                <p className="s1-status">
                  <span className="tag">On now</span> {buy === 'paused' ? `${PAUSED_MESSAGE} ` : 'Season 1 is on. '}It closes on <OpensAt at={SEASON1.endAt} />.
                </p>
                <NowLine />
              </>
            ) : (
              <p className="s1-status">
                <span className="tag tag-quiet">Ended</span> Season 1 ended {utcWhen(SEASON1.endAt)}. Day-7 checks finish on Fri Dec 18, then the final table is published.
              </p>
            )}
            <p className="hero-cta">
              <a className="btn btn-accent" href="#earn">How to earn</a>
              <a className="btn" href="#rules">The rules</a>
            </p>
            <p className="asof"><span className="tag tag-quiet">Points only</span> Caps are leaderboard points with no cash or token value. They are earned only by a verified stock-token buy of ${PLAY_USD} or more and holding it, and they can&rsquo;t be bought directly or transferred. Not financial advice.</p>
          </div>
          <aside className="s1-glance" aria-label="Season 1 at a glance">
            <p className="s1-glance-title">Season 1 at a glance</p>
            <dl>
              <div><dt>Opens</dt><dd className="num">{utcWhen(SEASON1.startAt)}</dd></div>
              <div><dt>Closes</dt><dd className="num">{utcWhen(SEASON1.endAt)}</dd></div>
              <div><dt>Gameweeks</dt><dd>{listAnd(SEASON1.gameweeks)}</dd></div>
              <div><dt>Most a gameweek</dt><dd className="num">{caps2(C.perGw)} Caps</dd></div>
              <div><dt>Founder Cap</dt><dd className="num">+{caps2(SEASON1.founderCaps)}, once</dd></div>
              <div><dt>Amount bought</dt><dd>Doesn&rsquo;t count</dd></div>
            </dl>
            <p className="s1-glance-foot">Leaderboard points for bragging rights.</p>
          </aside>
        </div>
      </section>

      <section className="wrap section-tight" id="numbers" aria-labelledby="numbers-h">
        <h2 className="h3" id="numbers-h">Season 1 so far<Anchor id="numbers" label="Season 1 so far" /></h2>
        {!stats ? (
          <p className="notice">The Season 1 numbers could not be loaded just now. Nothing is lost; try again in a minute.</p>
        ) : (
          <>
            <dl className="figures s1-figures">
              <div>
                <dt>Caps issued</dt>
                <dd className="num">{caps2(stats.capsIssued)}</dd>
                <p>{counting ? `Across every wallet with Caps. ${fmtInt(stats.founderCaps)} founder ${stats.founderCaps === 1 ? 'Cap' : 'Caps'} in all.` : phase === 'before' ? 'Counting starts when Season 1 opens.' : 'Caps are issued as verified buys are recorded.'}</p>
              </div>
              <div>
                <dt>Wallets with Caps</dt>
                <dd className="num">{fmtInt(stats.wallets)}</dd>
                <p>Wallets on the Season 1 table. Team wallets are left out.</p>
              </div>
              <div>
                <dt>Provisional wallets</dt>
                <dd className="num">{fmtInt(stats.provisionalWallets)}</dd>
                <p>{stats.provisionalWallets ? `Holding ${caps2(stats.provisionalCaps)} Caps, decided when the season closes.` : 'New wallets are held here until the season closes.'}</p>
              </div>
            </dl>
            <p className="asof">Updated {fmtDate(stats.updatedAt, true)}. The numbers refresh about every minute.</p>
            {!counting && (
              <ExamplePanel title="How the Season 1 table reads" note="Sample layout (made-up values).">
                <table className="mini-table">
                  <caption className="sr">Sample Season 1 Caps table, made-up values</caption>
                  <thead><tr><th scope="col">Rank</th><th scope="col">Wallet (sample)</th><th scope="col" className="r">Caps</th><th scope="col">Where they came from</th></tr></thead>
                  <tbody>
                    {EXAMPLE_TABLE.map((r, i) => (
                      <tr key={r.who}><td className="num">{i + 1}</td><th scope="row" className="num">{r.who}</th><td className="r num">{r.caps}</td><td>{r.from}{r.note ? <><br /><span className="muted small">{r.note}</span></> : null}</td></tr>
                    ))}
                  </tbody>
                </table>
              </ExamplePanel>
            )}
          </>
        )}
      </section>

      <section className="band" id="yours" aria-labelledby="yours-h">
        <div className="wrap split s1-yours">
          <div className="split-text">
            <h2 id="yours-h">Your Caps<Anchor id="yours" label="Your Caps" /></h2>
            <p>Signed in, your own Caps, rank and where they came from show here. Any wallet&rsquo;s Season 1 total is public, like the table, so you can also paste one to check it.</p>
            <ul className="ticks">
              <li>Holding at day 7 and friends are added on day 7, so a total can still grow after a gameweek ends.</li>
              <li>A provisional wallet&rsquo;s Caps are decided when the season closes.</li>
              <li>Ties on the table go to the earlier first verified buy.</li>
            </ul>
            <p><Link href="/league?tab=caps" prefetch={false}>See the whole Season 1 table</Link></p>
          </div>
          <SeasonMine />
        </div>
      </section>

      <section className="wrap section" id="earn" aria-labelledby="earn-h">
        <div className="section-head">
          <h2 id="earn-h">How to earn Caps<Anchor id="earn" label="How to earn Caps" /></h2>
          <p>Small fixed values, a fixed most per gameweek, and nothing for the size of a buy: a ${PLAY_USD} buy counts the same as a $500 one. Season 1 is gameweeks {listAnd(SEASON1.gameweeks)}.</p>
        </div>
        <table className="mini-table s1-earn">
          <caption className="sr">Season 1 Caps values</caption>
          <thead>
            <tr><th scope="col">For</th><th scope="col" className="r">Caps</th><th scope="col">Limit</th></tr>
          </thead>
          <tbody>
            {EARN.map((r, i) => (
              <tr key={i} className={r.max ? 's1-earn-max' : undefined}>
                <th scope="row">{r.what}</th>
                <td className="r num">{r.caps}</td>
                <td>{r.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="limits s1-earn-notes">
          <li><h3>The amount doesn&rsquo;t count</h3><p>Only playing and holding count. ${PLAY_USD} and $500 earn the same Caps, and returns decide nothing.</p></li>
          <li><h3>An example week</h3><p>Buy ${PLAY_USD} in a gameweek and still hold it a week later: {caps2(C.played + C.heldD7)} Caps. Two friends who buy through your link and still hold on day 7 add {caps2(2 * C.scout)}.</p></li>
          <li><h3>Written once</h3><p>Every award goes into an append-only ledger, so a total is the sum of what was earned and is never recalculated upward.</p></li>
        </ul>
        <p className="board-copy"><CapsCopy /></p>
        <p className="after-table">
          <Link className="btn" href="/league?tab=caps" prefetch={false}>The Season 1 table</Link>{' '}
          <a className="btn" href={`${DOCS_URL}/season-1-caps`} rel="noopener">The rules in the docs</a>
        </p>
      </section>

      <section className="wrap section-tight us-only">
        <p className="notice">{REGION_LINE} You can still read the rules and check any wallet&rsquo;s Caps.</p>
      </section>

      <section className="wrap section" id="timeline" aria-labelledby="timeline-h">
        <div className="section-head">
          <h2 id="timeline-h">Season 1 timeline<Anchor id="timeline" label="Season 1 timeline" /></h2>
          <p>All times in UTC. Dates still to come are announced on <a href={X_URL} rel="noopener">@{X_HANDLE}</a> first.</p>
        </div>
        <ol className="s1-timeline">
          {SEASON1.timeline.map((t, i) => {
            const past = t.at != null && Date.parse(t.at) <= now;
            return (
              <li key={t.title} data-past={past || undefined}>
                <span className="s1-tl-no num" aria-hidden="true">{i + 1}</span>
                <div>
                  <p className="s1-tl-when">{t.at ? <time dateTime={t.at}>{utcWhen(t.at)}</time> : 'Date to come'}{past && <span className="tag tag-quiet">Done</span>}</p>
                  <h3>{t.title}</h3>
                  <p>{t.text}</p>
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="band" id="checks" aria-labelledby="checks-h">
        <div className="wrap">
          <div className="section-head">
            <h2 id="checks-h">Checks and exclusions<Anchor id="checks" label="Checks and exclusions" /></h2>
            <p>Caps are meant for people who buy and hold, so farming them with many wallets doesn&rsquo;t work. These checks run before anything counts, and again before the final table.</p>
          </div>
          <ul className="limits">
            {CHECKS.map((c) => (
              <li key={c.title}><h3>{c.title}</h3><p>{c.text}</p></li>
            ))}
          </ul>
          <h3 className="table-title s1-ex-h">What the checks have caught</h3>
          {excluded.length ? (
            <table className="mini-table s1-ex">
              <caption className="sr">Season 1 exclusions, counts only</caption>
              <thead><tr><th scope="col">Reason</th><th scope="col" className="r">Count</th></tr></thead>
              <tbody>
                {excluded.map((e) => (
                  <tr key={e.key}><th scope="row">{e.label}</th><td className="r num">{fmtInt(e.count)}</td></tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="notice">{stats ? 'Exclusion counts by reason appear here as the checks flag wallets.' : 'The counts could not be loaded just now. Try again in a minute.'}</p>
          )}
          <p className="muted small s1-ex-note">Counts only, never addresses. <Link href="/stats" prefetch={false}>The team and test wallets are listed on the stats page.</Link></p>
        </div>
      </section>

      <section className="wrap section" id="rules" aria-labelledby="rules-h">
        <span id="terms" aria-hidden="true" />
        <div className="section-head">
          <h2 id="rules-h">Season 1 rules<Anchor id="rules" label="Season 1 rules" /></h2>
          <p>The Season 1 rules in full.</p>
        </div>
        <div className="split s1-terms">
          <div className="split-text">
            <h3>Caps</h3>
            <ol className="s1-terms-list">
              {SEASON1.terms.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ol>
          </div>
          <div className="split-text">
            <h3>Where it applies</h3>
            <p>{REGION_LINE}</p>
            <p className="muted small">{notAffiliated([])} Past results don&rsquo;t predict future results. Nothing here is advice.</p>
          </div>
        </div>
      </section>

      <section className="band" id="faq" aria-labelledby="faq-h">
        <div className="wrap">
          <div className="section-head"><h2 id="faq-h">Questions<Anchor id="faq" label="Questions" /></h2></div>
          <dl className="defs s1-faq">
            {SEASON1.faq.map((f) => (
              <div key={f.q}><dt>{f.q}</dt><dd>{f.a}</dd></div>
            ))}
            <div><dt>Where do I hear about changes?</dt><dd>On <a href={X_URL} rel="noopener">@{X_HANDLE}</a> on X. The rules may be updated before the season ends, and every change is announced there.</dd></div>
          </dl>
        </div>
      </section>

      <section className="closing">
        <div className="wrap closing-in">
          <h2>Play your first Season 1 gameweek</h2>
          <p>Buy ${PLAY_USD} or more through Tropa Club in a gameweek and you have your first Cap. Bring friends in a club and they count too.</p>
          <p className="closing-links"><Link className="btn btn-accent" href="/attendance">Pick a stock token</Link><Link href="/clubs#start">Start a club</Link><Link href="/clubs#join">Join a club</Link><Link href="/league?tab=caps">The Season 1 table</Link></p>
          <p className="muted small s1-close-note">{phase === 'before' ? <>Buying opens <OpensAt at={SEASON1.startAt} />. </> : ''}{REGION_LINE}</p>
        </div>
      </section>

      <NextStrip
        items={[
          { title: 'Season 1 points (Caps)', sub: 'Every wallet with Caps, ranked', href: '/league?tab=caps' },
          { title: 'Clubs', sub: 'Start or join a club for your group chat', href: '/clubs' },
        ]}
      />
    </main>
  );
}

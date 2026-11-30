import type { Metadata } from 'next';
import Link from 'next/link';
import { APPROVALS, ensureStockClubs, tryClubs } from '@/lib/server/clubs';
import { getIndex, getStats } from '@/lib/server/data';
import { fmtDate, fmtInt, fmtUsd, shortAddr } from '@/lib/format';
import { BUILDER_CODE, DOCS_URL, PLAY_USD, buyState } from '@/lib/site';
import BuyWhen from '@/components/buy/BuyWhen';
import Term from '@/components/nav/Term';
import { Crumbs, NextStrip } from '@/components/nav/Wayfinding';
import PageSections from '@/components/nav/PageSections';
import Anchor from '@/components/nav/Anchor';
import ExamplePanel, { BaseWide } from '@/components/ExamplePanel';
import { splitWeeks } from '@/lib/weeks';
import { nowState } from '@/lib/now';
import { utcWhen } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Stats: Tropa Club’s own numbers',
  description: 'How many people have bought through Tropa Club and kept holding, counted from public Base records: buyers, buys and approvals, dollars, hold rates after 1, 3 and 7 days, repeat buying and club members. Team wallets are left out.',
};

const rate = (n: number | null) => (n == null ? '—' : `${(n * 100).toFixed(0)}%`);

export default async function StatsPage() {
  const [{ data: index }, { data: crowd }, res] = await Promise.all([
    getIndex(),
    getStats(),
    tryClubs(async (svc) => {
      await ensureStockClubs(svc);
      const [s, approvals, clubs] = await Promise.all([svc.getStats(), svc.ctx.store.query<{ txHash: string }>(APPROVALS).catch(() => []), svc.listClubs()]);
      return { s, approvals: approvals.length, clubs };
    }, 25_000),
  ]);
  // headline numbers use the last complete week, never the few hours of the week still running
  const { last: lastWeek } = splitWeeks(crowd.weeklyBuyers, crowd.asOf || index.asOf);
  const seatsHeld = index.tokens.reduce((a, t) => a + t.realFans, 0);

  if (!res) {
    return (
      <main id="main">
        <section className="wrap page-head empty">
          <Crumbs trail={[{ label: 'Stats' }]} />
          <h1>Tropa Club&rsquo;s own numbers</h1>
          <p className="lede">The numbers could not be counted just now. Try again in a minute.</p>
          <p className="closing-links"><Link className="btn" href="/stats">Try again</Link></p>
        </section>
      </main>
    );
  }
  const { s, approvals, clubs } = res;
  const pre = s.attributedTx === 0 && s.submittedTx === 0;
  const totalSeats = s.seats.bench + s.seats.playing;
  const league = clubs.filter((c) => c.kind !== 'stock');
  const stockAll = clubs.filter((c) => c.kind === 'stock');
  const stockWith = stockAll.filter((c) => c.memberCount > 0).length;
  const retention = s.retention.filter((c) => c.eligible > 0);
  const gw0 = s.gw0Retention.filter((c) => c.eligible > 0);
  const noTeam = s.exclusions.length === 0;
  const NO_TEAM = 'No team wallet has bought; any we use will be listed here first.';
  const gwNow = nowState().gw;

  return (
    <main id="main">
      <PageSections
        sections={[
          { id: 'buys', label: pre ? 'Before the first buy' : 'Builder Code buys' },
          ...(!pre ? [{ id: 'holding', label: 'Do buyers keep holding?' }] : []),
          { id: 'members', label: 'Members and buyers' },
          { id: 'how', label: 'How buys are counted' },
        ]}
      />
      <section className="wrap page-head">
        <Crumbs trail={[{ label: 'Stats' }]} />
        <h1>Tropa Club&rsquo;s own numbers</h1>
        <p className="lede">
          How many people have bought through Tropa Club and kept holding, counted from public Base records. Only transactions the member signed are counted, and only buys tagged with our <Term id="builder-code">Builder Code</Term> (a label Base uses to credit an app). {noTeam ? `Team wallets are left out of every number. ${NO_TEAM}` : 'Team wallets are left out and listed below.'}
        </p>
        <p className="hero-cta"><a className="btn" href="#how">See how we count</a></p>
        <p className="asof">Club numbers are live. Stock token holders were counted {fmtDate(index.asOf, true)}.</p>
      </section>

      {pre ? (
        <section className="wrap section-tight" id="buys">
          <div className="season-opens">
            <p className="opens"><BuyWhen state={buyState()} /></p>
            <h2>No buy has gone through Tropa Club yet<Anchor id="buys" label="Before the first buy" /></h2>
            <p>
              From the first buy, this page counts how many people bought, how many buys and approvals carry Builder Code <code>{BUILDER_CODE}</code>, total dollars, and how many buyers still hold after 1, 3 and 7 days. Nothing is shown here until it has been measured: today every Tropa Club number is 0.
            </p>
            <p><a href={DOCS_URL} rel="noopener">How each number is counted</a></p>
          </div>
          <ExamplePanel title="What this section will look like" note="Made-up numbers for a small first week, to show the layout. Not real buys; the real numbers above are 0.">
            <dl className="figures">
              <div><dt>Club members</dt><dd className="num">14</dd><p>In 3 friend clubs.</p></div>
              <div><dt>People who bought</dt><dd className="num">9</dd><p>Wallets with a counted buy.</p></div>
              <div><dt>Builder Code buys</dt><dd className="num">12</dd><p>Every one carrying <code>{BUILDER_CODE}</code>.</p></div>
              <div><dt>Total dollars</dt><dd className="num">$131</dd><p>Paid from members&rsquo; own wallets.</p></div>
            </dl>
            <table className="mini-table">
              <caption className="sr">Example hold rates, not real</caption>
              <thead><tr><th scope="col">Still holding after</th><th scope="col" className="r">Eligible</th><th scope="col" className="r">Still holding</th><th scope="col" className="r">Rate</th></tr></thead>
              <tbody>
                <tr><th scope="row">1 day</th><td className="r num">9</td><td className="r num">9</td><td className="r num">100%</td></tr>
                <tr><th scope="row">3 days</th><td className="r num">8</td><td className="r num">7</td><td className="r num">88%</td></tr>
                <tr><th scope="row">7 days</th><td className="r num">6</td><td className="r num">5</td><td className="r num">83%</td></tr>
              </tbody>
            </table>
          </ExamplePanel>
          <h3 className="table-title crowd-title"><BaseWide /> Stock token holders and buyers</h3>
          <dl className="figures">
            <div><dt>Wallets that are real holders</dt><dd className="num">{fmtInt(crowd.realWallets)}</dd><p>{fmtInt(seatsHeld)} real holdings across {index.tokens.length} tokens.</p></div>
            <div><dt>Buyers last full week</dt><dd className="num">{lastWeek ? fmtInt(lastWeek.buyers) : '—'}</dd><p>{lastWeek ? <>Week of {fmtDate(lastWeek.weekStart)} (Monday to Sunday, UTC). </> : null}Wallets that bought any stock token on an exchange.</p></div>
            <div><dt>First-time buyers last full week</dt><dd className="num">{lastWeek ? fmtInt(lastWeek.newBuyers) : '—'}</dd><p>Of those, wallets buying a stock token on an exchange for the first time.</p></div>
          </dl>
          <p className="muted small">These three cover every wallet on Base, from the stock rankings. They are not Tropa Club buys.</p>
        </section>
      ) : (
        <section className="wrap section-tight" id="buys" aria-label="Builder Code counter">
          <h2 className="h3 table-title">Buys tagged with Builder Code <code>{BUILDER_CODE}</code>, live<Anchor id="buys" label="Builder Code buys" /></h2>
          <dl className="figures">
            <div><dt>People who bought</dt><dd className="num">{fmtInt(s.uniqueSigners)}</dd><p>Wallets with at least one counted buy.</p></div>
            <div><dt>Buys</dt><dd className="num">{fmtInt(s.attributedTx)}</dd><p>{s.pctAttributed == null ? 'Carrying the code.' : `${s.pctAttributed.toFixed(0)}% of ${fmtInt(s.submittedTx)} submitted. ${fmtInt(s.attributedVia.tx)} plain, ${fmtInt(s.attributedVia.userop)} smart-wallet.`}</p></div>
            <div><dt>Approvals</dt><dd className="num">{fmtInt(approvals)}</dd><p>Sent as their own transaction by some wallets. Counted apart, never as a buy.</p></div>
            <div><dt>Total dollars</dt><dd className="num">{fmtUsd(s.usdRouted, 0)}</dd><p>Paid by members to public exchanges from their own wallets. Tropa Club never held any of it.</p></div>
          </dl>
          <p className="muted small">{fmtInt(s.qualifyingBuys)} buys count as played and toward streaks. {fmtInt(s.belowMinBuys)} under ${PLAY_USD} and {fmtInt(s.washBuys)} buy-and-sell-back are left out.</p>
        </section>
      )}

      {!pre && (
        <section className="band" id="holding">
          <div className="wrap split">
            <div className="split-text">
              <h2>Do buyers keep holding?<Anchor id="holding" label="Do buyers keep holding?" /></h2>
              <p>A buyer counts as still holding if at least half of what they bought through Tropa Club is in the wallet that many days later.</p>
              {retention.length ? (
                <table className="mini-table">
                  <caption className="sr">Hold rate after the first counted buy</caption>
                  <thead><tr><th scope="col">After</th><th scope="col" className="r">Eligible</th><th scope="col" className="r">Still holding</th><th scope="col" className="r">Rate</th></tr></thead>
                  <tbody>
                    {retention.map((c) => (
                      <tr key={c.day}><th scope="row">{c.day} {c.day === 1 ? 'day' : 'days'}</th><td className="r num">{fmtInt(c.eligible)}</td><td className="r num">{fmtInt(c.held)}</td><td className="r num">{rate(c.rate)}</td></tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="notice">The first hold rate appears one day after the first buy.</p>
              )}
              {gw0.length > 0 && (
                <>
                  <h3>Club members who bought in week 0</h3>
                  <p className="muted small">The group named in advance for the day-7 comparison.</p>
                  <table className="mini-table">
                    <caption className="sr">Hold rate for club members who bought in week 0</caption>
                    <thead><tr><th scope="col">After</th><th scope="col" className="r">Eligible</th><th scope="col" className="r">Still holding</th><th scope="col" className="r">Rate</th></tr></thead>
                    <tbody>
                      {gw0.map((c) => (
                        <tr key={c.day}><th scope="row">{c.day} {c.day === 1 ? 'day' : 'days'}</th><td className="r num">{fmtInt(c.eligible)}</td><td className="r num">{fmtInt(c.held)}</td><td className="r num">{rate(c.rate)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
            </div>
            <div className="split-text">
              <h2>Do they come back?</h2>
              <p>Of the wallets that bought in one gameweek, how many bought again in the next.</p>
              {s.repeatBuy.some((r) => r.buyers > 0) ? (
                <table className="mini-table">
                  <caption className="sr">Week on week repeat buying</caption>
                  <thead><tr><th scope="col">Weeks</th><th scope="col" className="r">Buyers</th><th scope="col" className="r">Bought again</th><th scope="col" className="r">Rate</th></tr></thead>
                  <tbody>
                    {s.repeatBuy.filter((r) => r.buyers > 0).map((r) => (
                      <tr key={r.gw}><th scope="row">{r.gw} to {r.nextGw}</th><td className="r num">{fmtInt(r.buyers)}</td><td className="r num">{fmtInt(r.repeat)}</td><td className="r num">{rate(r.rate)}</td></tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="notice">The first week-on-week figure appears at the close after a gameweek with buys{gwNow ? <>; the next close is {utcWhen(new Date(gwNow.cutAt * 1000).toISOString())}</> : null}.</p>
              )}
              {(s.twoPlus.buyers > 0 || s.callups > 0) && (
                <dl className="figures figures-2">
                  {s.twoPlus.buyers > 0 && <div><dt>Bought twice or more</dt><dd className="num">{rate(s.twoPlus.share)}</dd><p>{fmtInt(s.twoPlus.twoPlus)} of {fmtInt(s.twoPlus.buyers)} buyers.</p></div>}
                  {s.callups > 0 && <div><dt>Nudges sent</dt><dd className="num">{fmtInt(s.callups)}</dd><p>Messages to teammates who hadn&rsquo;t bought yet.</p></div>}
                </dl>
              )}
            </div>
          </div>
        </section>
      )}

      <section className="wrap section" id="members">
        <div className="split">
          <div className="split-text">
            <h2>Members and buyers<Anchor id="members" label="Members and buyers" /></h2>
            <p>Joining a club is free, so we report members and buyers separately. Joins can&rsquo;t make the buying look bigger.</p>
            <dl className="figures figures-2 figures-lead">
              <div><dt>Clubs started</dt><dd className="num">{fmtInt(league.length)}</dd><p>Friend clubs: {fmtInt(s.clubs.private)} private, {fmtInt(s.clubs.pickup)} pick-up. Open clubs are not counted here.</p></div>
              <div><dt>Club memberships</dt><dd className="num">{fmtInt(totalSeats)}</dd><p>Across all clubs, open clubs included. One wallet can be in several. Joining needs no buy.</p></div>
              <div><dt>Playing clubs{s.clubs.gw ? `, ${s.clubs.gw}` : ''}</dt><dd className="num">{fmtInt(s.clubs.clubsWith3Played)}</dd><p>Friend clubs with 3 or more members who bought in this gameweek. Members on the Bench don&rsquo;t count. {fmtInt(s.clubs.clubsWith3Members)} {s.clubs.clubsWith3Members === 1 ? 'club has' : 'clubs have'} 3 or more members.</p></div>
            </dl>
            {totalSeats > 0 ? (
              <>
                <div className="gate-bar" role="img" aria-label={`${fmtInt(s.seats.playing)} memberships that bought this week and ${fmtInt(s.seats.bench)} that have not`}>
                  <span className="gate-seg seat-playing" style={{ flexGrow: Math.max(s.seats.playing, 0.001) }} />
                  <span className="gate-seg gate-dust" style={{ flexGrow: Math.max(s.seats.bench, 0.001) }} />
                </div>
                <dl className="figures figures-2">
                  <div><dt>Bought this week</dt><dd className="num">{fmtInt(s.seats.playing)}</dd><p>{fmtInt(s.seats.walletsPlaying)} wallets. {((s.seats.playing / totalSeats) * 100).toFixed(0)}% of memberships.</p></div>
                  <div><dt>On the Bench (not bought yet)</dt><dd className="num">{fmtInt(s.seats.bench)}</dd><p>{fmtInt(s.seats.walletsBench)} wallets yet to buy.</p></div>
                  <div><dt>Open clubs with members</dt><dd className="num">{fmtInt(stockWith)}</dd><p>Of {fmtInt(stockAll.length)}, one for every stock token.</p></div>
                </dl>
              </>
            ) : (
              <p className="notice">Nobody has joined a club yet. <Link href="/clubs#start">Start a club</Link></p>
            )}
          </div>
          <div className="split-text">
            <h2>Do clubs help people keep holding?</h2>
            <p><strong>Published 7 days after the first members join and buy.</strong>{pre ? ' No club member has bought yet, so the group is empty for now (n = 0).' : ''}</p>
            <p>We&rsquo;ll compare club members with similar first-time buyers of the same token in the same week who didn&rsquo;t join. A second comparison group is first-time buyers that week who were paid a trading reward (cashback) by another app, found from their public claims on the Merkl reward contract. The method was fixed before any data existed.</p>
            <p className="muted small">This shows a pattern, not proof: people choose to join. <a href={`${DOCS_URL}/retention-evidence`} rel="noopener">Read the method in the docs</a></p>
          </div>
        </div>
      </section>

      <section className="band" id="how">
        <div className="wrap split">
          <div className="split-text">
            <h2 id="how-h">How buys are counted<Anchor id="how" label="How buys are counted" /></h2>
            <ul className="ticks">
              <li>Each buy carries Builder Code <code>{BUILDER_CODE}</code> at the end of the transaction, the way Base attributes activity to an app.</li>
              <li>After a buy confirms, the server reads the transaction itself and checks the code. A buy without it is not counted.</li>
              <li>A regular check also finds buys the website missed.</li>
              <li>Some wallets send the approval and the swap as two transactions. Both carry the code. They are counted in separate columns, so an approval never inflates the buy count.</li>
            </ul>
          </div>
          <div className="split-text" id="left-out">
            <h2>Wallets left out<Anchor id="left-out" label="Wallets left out" /></h2>
            {s.exclusions.length ? (
              <ul className="ghost-list">
                {s.exclusions.map((e) => (
                  <li key={e.wallet}><span className="num">{shortAddr(e.wallet)}</span><span>{e.label}: {e.reason}</span></li>
                ))}
              </ul>
            ) : (
              <p className="notice">{NO_TEAM} Founder and test wallets are added to this list before they are used, so they never reach a count.</p>
            )}
          </div>
        </div>
      </section>

      <section className="closing">
        <div className="wrap closing-in">
          <h2>Add to the count</h2>
          <p>Every member and every buy on this page comes from someone who chose to join or buy.</p>
          <p className="closing-links"><Link className="btn btn-accent" href="/clubs#start">Start a club</Link><Link href="/league">League</Link></p>
        </div>
      </section>

      <NextStrip
        items={[
          { title: 'Stock rankings', sub: 'Real holders of every stock token, ranked', href: '/attendance' },
          { title: 'League', sub: 'Club scores, open clubs, Season 1 points (Caps) and Scouts', href: '/league' },
        ]}
      />
    </main>
  );
}

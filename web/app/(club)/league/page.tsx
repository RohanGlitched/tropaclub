import type { Metadata } from 'next';
import Link from 'next/link';
import { ClubLeagueTable, PreseasonTable, SupportersTable } from '@/components/club/Tables';
import StockClubList from '@/components/club/StockClubList';
import Term from '@/components/nav/Term';
import { Crumbs, NextStrip } from '@/components/nav/Wayfinding';
import PageSections from '@/components/nav/PageSections';
import Anchor from '@/components/nav/Anchor';
import { Pennant } from '@/components/ds/Pennant';
import { crestOf, ensureStockClubs, tryClubs } from '@/lib/server/clubs';
import { getIndex, getStats } from '@/lib/server/data';
import PreSeason from '@/components/PreSeason';
import { fmtInt } from '@/lib/format';
import { isListedClub, publicName } from '@tropaclub/clubs';
import { BOARD_PAGE, BoardPager, CapsBoard, ScoutsBoard } from '@/components/club/Boards';
import { boardNames, capsBoard, scoutsBoard } from '@/lib/server/honours';
import { CapsCopy } from '@/components/season/CapsCopy';
import { SEASON1, SEASON_PATH, TERMS_HREF, X_HANDLE } from '@/lib/season';
import { CAPS_RULES, DOCS_URL, FIXTURE_SHORT, OPENS, PLAY_USD, REAL_FAN_USD, RULE_LINE, SCOUT_COPY, SCOUT_COUNTS, SCOUT_FUNDER_RULE, SCOUT_RULES, STREAK_SHORT, LAUNCH_AT, buyState, openClubName } from '@/lib/site';
import NowLine from '@/components/NowLine';
import { FIXTURES_FROM_DAY, fixturesStarted, pairedLine } from '@/lib/now';

type Tab = 'tables' | 'caps' | 'scouts';
type Search = { searchParams: Promise<{ tab?: string | string[]; page?: string | string[] }> };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';
/** Made-up clubs for the example table: what the rankings look like once clubs are paired. */
const EXAMPLE: { name: string; points: number; turnout: number; pairing: string }[] = [
  { name: 'Sunday League Savers', points: 9, turnout: 100, pairing: 'vs The Tuesday Five, 100% to 60%' },
  { name: 'Night Shift FC', points: 7, turnout: 80, pairing: 'vs Harbour Lights, level at 80%' },
  { name: 'Harbour Lights', points: 6, turnout: 80, pairing: 'vs Night Shift FC, level at 80%' },
  { name: 'The Tuesday Five', points: 4, turnout: 60, pairing: 'vs Sunday League Savers, 60% to 100%' },
  { name: 'Back Row Boys', points: 3, turnout: 50, pairing: 'vs Rainy City XI, 50% to 40%' },
  { name: 'Rainy City XI', points: 1, turnout: 40, pairing: 'vs Back Row Boys, 40% to 50%' },
];

const TABS: { id: Tab; label: string; href: string }[] = [
  { id: 'tables', label: 'Rankings', href: '/league' },
  { id: 'caps', label: 'Season 1 points (Caps)', href: '/league?tab=caps' },
  { id: 'scouts', label: 'Top referrers (Scouts)', href: '/league?tab=scouts' },
];

// Each tab has its own title.
export async function generateMetadata({ searchParams }: Search): Promise<Metadata> {
  const t = one((await searchParams).tab);
  if (t === 'caps') return { title: 'Season 1 points (Caps)', description: 'The Season 1 Caps table: points for buying each gameweek, still holding a week later, credited friends, founding a club and a few social quests. Season 1 Caps count toward the planned $TROPA airdrop, which may never launch.' };
  if (t === 'scouts') return { title: 'Top referrers (Scouts)', description: 'Members whose referred friends bought through Tropa Club and still held at day 7. Each credited friend earns Caps toward the planned $TROPA airdrop. Nothing is paid in cash.' };
  return { title: 'League: friend clubs and open clubs', description: 'Friend clubs on Tropa Club are paired each week and collect points, with a bonus for turnout. Open clubs are ranked only on how many members buy. No prize depends on returns.' };
}

export default async function LeaguePage({ searchParams }: Search) {
  const sp = await searchParams;
  const tab: Tab = one(sp.tab) === 'caps' ? 'caps' : one(sp.tab) === 'scouts' ? 'scouts' : 'tables';
  const page = Math.max(1, Math.min(10_000, Math.floor(Number(one(sp.page)) || 1)));
  const tabs = (
    <nav className="board-tabs" aria-label="League pages">
      {TABS.map((t) => (
        <Link key={t.id} href={t.href} prefetch={false} aria-current={t.id === tab ? 'page' : undefined}>{t.label}</Link>
      ))}
    </nav>
  );
  if (tab !== 'tables') return <BoardPage tab={tab} page={page} tabs={tabs} />;

  const [{ data: index }, { data: stats }, data] = await Promise.all([
    getIndex(),
    getStats(),
    tryClubs(async (svc) => {
      await ensureStockClubs(svc);
      const [league, pre, sup, clubs] = await Promise.all([svc.getLeagueTable(), svc.getPreseasonTable(), svc.getSupportersTable(), svc.listClubs()]);
      return { league, pre, sup, clubs };
    }),
  ]);
  const byId = new Map((data?.clubs ?? []).map((c) => [c.id, c]));
  const crest = (id: string, seed: string) => crestOf(byId.get(id) ?? { crestSeed: seed });
  // Names are public here: cleaned and capped, and a hidden club, or one whose name is not allowed, is never named.
  const shown = (id: string, name: string) => {
    const c = byId.get(id);
    return c && c.kind !== 'stock' && (c.hidden === true || !isListedClub({ ...c, memberCount: Math.max(c.memberCount, 2) })) ? 'Name withheld' : publicName(name);
  };
  const league = (data?.league.rows ?? []).map((r) => ({ ...r, name: shown(r.clubId, r.name), crest: crest(r.clubId, r.crestSeed), note: r.form.length ? `Form ${r.form.slice(-5).join(' ')}` : null }));
  const pre = (data?.pre ?? []).map((r) => ({ ...r, name: shown(r.clubId, r.name), crest: crest(r.clubId, r.crestSeed), note: null }));
  const tokenOf = (s: string | null | undefined) => index.tokens.find((t) => t.symbol === s);
  const sup = (data?.sup.rows ?? []).filter((r) => r.members > 0).map((r) => {
    const t = tokenOf(r.stockSymbol);
    return { ...r, name: t ? openClubName(t.name, t.symbol) : r.name, crest: crest(r.clubId, r.crestSeed), note: r.stockSymbol };
  });
  const season = league.length > 0;
  const started = (data?.clubs ?? []).filter((c) => c.kind !== 'stock');
  // A club is listed once it has a second member or a member has made a qualifying buy.
  const founding = started.filter((c) => isListedClub(c)).sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
  const stock = new Map((data?.clubs ?? []).filter((c) => c.kind === 'stock').map((c) => [c.stockSymbol, c]));
  const stockRows = index.tokens.map((t) => ({ symbol: t.symbol, name: t.name, realFans: t.realFans, supporters: stock.get(t.symbol)?.memberCount ?? 0, playing: stock.get(t.symbol)?.playingCount ?? 0 }));
  const preLaunch = buyState() === 'before';
  const openAt = LAUNCH_AT;
  // the pre-season line is shown once: under "First clubs" when that is empty, else over the open clubs
  const preseasonTop = preLaunch && !season && !pre.length && !founding.length;

  return (
    <main id="main">
      <PageSections
        sections={[
          { id: 'week', label: 'How a week works' },
          { id: 'league', label: season ? 'Friend clubs' : pre.length ? 'Practice week' : 'First clubs' },
          ...(data ? [{ id: 'supporters', label: 'Open clubs' }] : []),
          { id: 'how', label: 'How the rankings work' },
        ]}
      />
      <section className="wrap page-head">
        <Crumbs trail={[{ label: 'League' }]} />
        <p className="hero-pitch">Club scores and weekly rankings</p>
        <h1>League</h1>
        <p className="lede">
          Friend clubs (private and <Term id="pickup-club">pick-up clubs</Term>) are paired each week with a club of a similar size and collect points, plus a bonus point whenever 80% or more of members buy. <Term id="stock-club">Open clubs</Term> are ranked only on how many members buy. Nothing here depends on how much money anyone holds: every number is a head count or a percentage.
        </p>
        <p className="hero-cta"><Link className="btn btn-accent" href="/clubs#start">Start a club</Link><Link className="btn" href="/club/demo">See an example club</Link></p>
        <NowLine />
        <p className="asof">
          {season
            ? `Through ${data?.league.throughGw?.replace('GW', 'gameweek ') ?? 'the last gameweek'}.`
            : pre.length && !fixturesStarted()
              ? 'Week 0 is a practice week: no pairings yet, so clubs are listed by turnout.'
              : preLaunch
                ? `Week 0 starts ${OPENS}. It’s a practice week. Clubs start being paired from ${FIXTURES_FROM_DAY}.`
                : `Week 0, the practice week, ran from ${OPENS}. ${pairedLine()}; no club has a fixture result yet.`}
        </p>
      </section>

      <section className="wrap section-tight" id="week" aria-labelledby="week-h">
        <h2 className="h3" id="week-h">How a week works<Anchor id="week" label="How a week works" /></h2>
        <ul className="limits">
          <li><h3>One <Term id="gameweek">gameweek</Term></h3><p>From the first US stock market session of the week (usually Monday) to the last close (usually Friday).</p></li>
          <li><h3>Buy ${PLAY_USD}, and you&rsquo;ve played</h3><p>{RULE_LINE} Members who haven&rsquo;t bought yet are on the <Term id="bench">Bench</Term>.</p></li>
          <li><h3>{fixturesStarted() ? `Paired weekly since ${FIXTURES_FROM_DAY}` : `Paired from ${FIXTURES_FROM_DAY}`}</h3><p>Clubs with 3 or more members are paired with a club of a similar size each week (a <Term id="fixture">fixture</Term>). Bragging rights only.</p></li>
        </ul>
      </section>

      <div className="wrap">{tabs}</div>

      {!data ? (
        <section className="wrap section-tight"><p className="notice">The tables could not be loaded just now. Try again in a minute.</p></section>
      ) : season || pre.length ? (
        <section className="wrap section-tight" id="league" aria-label={season ? 'Friend club rankings' : 'Practice week rankings'}>
          <h2 className="h3 table-title">{season ? 'Friend club rankings' : 'Practice week rankings, by turnout'}<Anchor id="league" label="Friend club rankings" /></h2>
          {season ? <ClubLeagueTable rows={league} /> : <PreseasonTable rows={pre} />}
        </section>
      ) : (
        <section className="wrap section-tight" id="league" aria-label="First clubs">
          <div className="split">
            <div className="split-text">
              <h2 className="h3 table-title">First clubs<Anchor id="league" label="First clubs" /></h2>
              {founding.length ? (
                <>
                  <p className="muted">Clubs started before the first gameweek, in the order they were started. A club is listed once a second member joins or a member buys, and needs three members to be ranked.</p>
                  <ol className="founding">
                    {founding.slice(0, 30).map((c, i) => (
                      <li key={c.id}>
                        <span className="founding-no num">No. {i + 1}</span>
                        <Pennant kit={crestOf(c)} width={20} />
                        <Link href={`/club/${c.id}`} prefetch={false}>{publicName(c.name)}</Link>
                        <span className="founding-n">{fmtInt(c.memberCount)} {c.memberCount === 1 ? 'member' : 'members'}{c.memberCount < 3 ? `, ${3 - c.memberCount} more to be ranked` : ''}</span>
                      </li>
                    ))}
                  </ol>
                  {founding.length > 30 && <p className="muted small">And {fmtInt(founding.length - 30)} more.</p>}
                </>
              ) : (
                <>
                  {preseasonTop && <PreSeason openAt={openAt} holders={stats.realWallets} />}
                  <p className="notice">{started.length ? 'No club has a second member yet. A club is listed here once one joins or a member buys.' : 'The first club started is listed here as club No. 1.'}</p>
                </>
              )}
              <p className="after-table"><Link className="btn btn-accent" href="/clubs#start">{started.length ? `Start club No. ${fmtInt(started.length + 1)}` : 'Start the first club'}</Link></p>
            </div>
            <div className="split-text example">
              <h2 className="h3 table-title"><span className="tag">Example</span> What the rankings will look like</h2>
              <p className="muted">Six made-up clubs, not real results. Each week, from GW1, each club is paired with one of a similar size; points add up over the season, and turnout is the share of members who bought that week.</p>
              <table className="mini-table example-table">
                <caption className="sr">Example club rankings with made-up clubs</caption>
                <thead>
                  <tr><th scope="col">Club (example)</th><th scope="col" className="r">Points</th><th scope="col" className="r">Turnout</th><th scope="col">This week&rsquo;s pairing</th></tr>
                </thead>
                <tbody>
                  {EXAMPLE.map((r) => (
                    <tr key={r.name}><th scope="row">{r.name}</th><td className="r num">{r.points}</td><td className="r num">{r.turnout}%</td><td>{r.pairing}</td></tr>
                  ))}
                </tbody>
              </table>
              <p className="muted small"><Link href="/clubs#how-scored">How a club is scored</Link></p>
            </div>
          </div>
        </section>
      )}

      {data && (
        <section className="band" id="supporters">
          <div className="wrap">
            <div className="section-head">
              <h2>Open club rankings<Anchor id="supporters" label="Open club rankings" /></h2>
              <p>One open club for every stock token, open to anyone. Ranked on the share of members who bought this gameweek, then on the share on a buying streak. Returns play no part.</p>
            </div>
            {sup.length ? (
              <SupportersTable rows={sup} />
            ) : (
              <>
                {preLaunch && !preseasonTop && <PreSeason openAt={openAt} holders={stats.realWallets} />}
                <p className="muted">{preLaunch ? 'Open clubs are ranked once members start buying. Join one for free now and it appears here.' : 'No open club has a member yet, so there is nothing to rank. Join one for free and it appears here.'} The biggest tokens come first.</p>
                <StockClubList rows={stockRows} first={8} />
              </>
            )}
          </div>
        </section>
      )}

      <section className="wrap section" id="how">
        <div className="section-head"><h2>How the rankings work<Anchor id="how" label="How the rankings work" /></h2></div>
        <ul className="limits">
          <li><h3>Friend clubs: points from the pairing</h3><p>{FIXTURE_SHORT} Plus a bonus point when 80% or more of members buy. <Link href="/clubs#how-scored">The full rule</Link></p></li>
          <li><h3>Open clubs: turnout, then streaks</h3><p>Ranked on the share of members who bought this gameweek, then the share on a payday streak. Never paired.</p></li>
          <li><h3>Payday streak</h3><p>{STREAK_SHORT}</p></li>
          <li><h3>Turnout counts, not money</h3><p>A $5 buy counts as much as a $500 one. Every number here is a head count or a percentage, and returns decide nothing.</p></li>
        </ul>
        <p className="after-table"><Link className="btn" href="/clubs#how-scored">How a club is scored</Link> <a className="btn" href={`${DOCS_URL}/scoring-and-seasons`} rel="noopener">Scoring rules in the docs</a></p>
      </section>

      <section className="closing">
        <div className="wrap closing-in">
          <h2>Put your club in the rankings</h2>
          <p>Three members and one gameweek is all it takes.</p>
          <p className="closing-links"><Link className="btn btn-accent" href="/clubs#start">Start a club</Link><Link href="/stats">Stats</Link></p>
        </div>
      </section>

      <NextStrip
        items={[
          { title: 'Your ticket', sub: 'Your rank in every ground you are in', mine: 'ticket' },
          { title: 'Stats', sub: 'Numbers on Tropa Club’s own use', href: '/stats' },
        ]}
      />
    </main>
  );
}

/** The Caps and Top scouts tabs. Computed per request (the tables are cached for 60 s), top 50 a page. */
async function BoardPage({ tab, page, tabs }: { tab: 'caps' | 'scouts'; page: number; tabs: React.ReactNode }) {
  const caps = tab === 'caps';
  const all = caps ? await capsBoard() : await scoutsBoard();
  const total = all?.length ?? 0;
  const pages = Math.max(1, Math.ceil(total / BOARD_PAGE));
  const at = Math.min(page, pages);
  const slice = (all ?? []).slice((at - 1) * BOARD_PAGE, at * BOARD_PAGE);
  const names = await boardNames(slice.map((r) => r.wallet));
  const start = (at - 1) * BOARD_PAGE;

  return (
    <main id="main">
      <PageSections
        sections={[
          { id: 'board', label: caps ? 'Season 1 table' : 'Referrers table' },
          { id: 'earn', label: caps ? 'How Caps are earned' : 'How referring works' },
        ]}
      />
      <section className="wrap page-head">
        <Crumbs trail={[{ label: 'League', href: '/league' }, { label: caps ? 'Season 1 points (Caps)' : 'Top referrers (Scouts)' }]} />
        <h1>{caps ? 'Season 1 points (Caps)' : 'Top referrers (Scouts)'}</h1>
        <p className="lede">
          {caps
            ? <>You get <Term id="caps">Caps</Term>, our season points, for buying in a <Term id="gameweek">gameweek</Term>, for still holding a week later and for friends who count. <Term id="season-1">Season 1</Term> adds a founder Cap and a few social quests. Never for the size of a buy.</>
            : <>Members whose referred friends bought ${SCOUT_RULES.holdUsd} or more through Tropa Club and still held it on day 7 (<Term id="scout">Scouts</Term>). Ranked on friends who count and still hold, then on friends who count.</>}
        </p>
        <p className="asof">
          {caps ? (
            <>Season 1 Caps count toward the planned $TROPA airdrop. <Link href={TERMS_HREF} prefetch={false}>See the terms.</Link> <Link href={SEASON_PATH} prefetch={false}>{SEASON1.navLabel}</Link></>
          ) : (
            <>{SCOUT_COPY} <Link href={TERMS_HREF} prefetch={false}>See the terms.</Link></>
          )}
        </p>
      </section>
      <section className="wrap section-tight" id="board" aria-label={caps ? 'Season 1 Caps table' : 'Top referrers table'}>
        {tabs}
        {!all ? (
          <p className="notice">The table could not be loaded just now. Try again in a minute.</p>
        ) : !total ? (
          <p className="notice">
            {caps
              ? buyState() === 'before' ? `No Caps yet. The first are given once week 0 buys are recorded, from ${OPENS}.` : 'No Caps yet: no buy has gone through Tropa Club so far. The first Cap is given within the hour after the first verified buy.'
              : 'No referrer has a friend who counts yet. A credit is decided on day 7 after a friend’s first buy.'}
          </p>
        ) : caps ? (
          <CapsBoard rows={(slice as { wallet: string; caps: number; social?: number; provisional?: boolean; rank: number; firstBuyAt: number | null }[]).map((r) => ({ rank: r.rank, name: names.get(r.wallet)!, caps: r.caps, social: r.social ?? 0, provisional: r.provisional === true, firstBuyAt: r.firstBuyAt }))} />
        ) : (
          <ScoutsBoard rows={(slice as { wallet: string; credited: number; stillHolding: number; badge: string | null }[]).map((r, i) => ({ rank: start + i + 1, name: names.get(r.wallet)!, stillHolding: r.stillHolding, credited: r.credited, badge: r.badge }))} />
        )}
        <BoardPager tab={tab} page={at} total={total} />
        {caps ? (
          <>
            {total > 0 && <p className="muted small board-note">Season 1 totals, social quests included. <Term id="provisional">Provisional</Term> wallets are marked: their Caps are decided at the <Term id="snapshot">snapshot</Term>.</p>}
            <p className="board-copy"><CapsCopy /></p>
          </>
        ) : (
          <p className="board-copy">{SCOUT_COUNTS}</p>
        )}
      </section>

      <section className="band" id="earn">
        <div className="wrap">
          <div className="section-head"><h2>{caps ? 'How Caps are earned' : 'How referring works'}<Anchor id="earn" label={caps ? 'How Caps are earned' : 'How referring works'} /></h2></div>
          {caps ? (
            <ul className="limits">
              <li><h3>{CAPS_RULES.played} Cap for playing</h3><p>You bought ${PLAY_USD} or more through Tropa Club that gameweek.</p></li>
              <li><h3>{CAPS_RULES.heldD7} Caps for still holding</h3><p>That buy is still in your wallet, ${SCOUT_RULES.holdUsd} or more, 7 days later.</p></li>
              <li><h3>{CAPS_RULES.scout} Caps per friend who counts</h3><p>For each friend you referred whose first buy is still held on day 7, up to {CAPS_RULES.scoutPerGw} a gameweek.</p></li>
              <li><h3>{CAPS_RULES.perGw} Caps at most</h3><p>The most you can earn in a gameweek from playing, holding and friends.</p></li>
              <li><h3>{CAPS_RULES.founder} Caps for founding a club</h3><p>{SEASON1.earn.founderRule} {SEASON1.earn.founderNote}</p></li>
              <li><h3>Up to {SEASON1.social.max} Caps for social quests</h3><p>Follow @{X_HANDLE} ({SEASON1.social.follow}), like and repost the Season 1 post ({SEASON1.social.likeRepost}) and post your ticket ({SEASON1.social.post}). {SEASON1.earn.socialNote} Self-reported, spot-checked, and counted only after your first verified Season 1 buy. <Link href="/season#quests" prefetch={false}>The quests</Link></p></li>
              <li><h3>Nothing for sign-ups</h3><p>No Caps for signing up or joining a club, and none for history before launch. The size of a buy never counts.</p></li>
              <li><h3>Ties</h3><p>Equal totals are split by the earlier first buy through Tropa Club.</p></li>
            </ul>
          ) : (
            <ul className="limits">
              <li><h3>Your link</h3><p>Every member gets a personal link (tropaclub.xyz/j/ plus a code). Club invites you send carry it too.</p></li>
              <li><h3>First link counts</h3><p>A new wallet that arrives through a link is linked to that member once, and that never changes. You cannot refer yourself.</p></li>
              <li><h3>Only real buys count</h3><p>The friend&rsquo;s first buy through Tropa Club, still held at ${SCOUT_RULES.holdUsd} or more on day 7. Nothing for sign-ups or joins. (This is not the ${REAL_FAN_USD} real-holder line.)</p></li>
              <li><h3>No credit for wallets you funded</h3><p>{SCOUT_FUNDER_RULE}</p></li>
              <li><h3>Badges</h3><p>A Scout stamp on your ticket at {SCOUT_RULES.scoutAt === 1 ? '1 friend who counts' : `${SCOUT_RULES.scoutAt} friends who count`}, a Captain&rsquo;s armband at {SCOUT_RULES.captainAt}. The first {fmtInt(SCOUT_RULES.foundersLimit)} wallets whose first buy is still held on day 7 get the First {fmtInt(SCOUT_RULES.foundersLimit)} stamp.</p></li>
              <li><h3>Caps for each friend</h3><p>{CAPS_RULES.scout} Caps per credited friend, up to {CAPS_RULES.scoutPerGw} a gameweek. {SCOUT_COPY}</p></li>
            </ul>
          )}
          <p className="after-table">{caps && <Link className="btn btn-accent" href={SEASON_PATH} prefetch={false}>{SEASON1.navLabel}</Link>} <a className="btn" href={`${DOCS_URL}/scoring-and-seasons#${caps ? 'caps' : 'scouts'}`} rel="noopener">The rules in the docs</a></p>
        </div>
      </section>

      <NextStrip
        items={[
          { title: 'Your ticket', sub: 'Your rank in every ground you are in', mine: 'ticket' },
          caps ? { title: SEASON1.navLabel, sub: 'Your Caps, the quests and the terms', href: SEASON_PATH } : { title: 'Season 1 points (Caps)', sub: 'Points for buying, holding and friends', href: '/league?tab=caps' },
        ]}
      />
    </main>
  );
}

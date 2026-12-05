![Tropa Club](docs/cover.png)

# Tropa Club

Tropa Club is a free place to invest with friends. People start a club in a group chat, pick stocks together, and follow the club through weekly gameweeks, a league table and a Matchday card. The stocks are Coinbase B20 stock tokens on Base. Everyone buys from their own wallet, and Tropa Club never holds anyone's funds.

Independent project built on Base; not affiliated with or endorsed by Base, Coinbase or any listed company. Not financial advice.

- Site: https://tropaclub.xyz
- Docs: https://docs.tropaclub.xyz
- X: https://x.com/tropaclubxyz
- Data feed: https://storage.googleapis.com/tropaclub-data/public/ (start with `index.json`; the files are `index.json`, `tokens/<symbol>.json`, `wallets/<2hex>.json` and `stats.json`, described in the data feed docs)

## How it works

1. **Indexer** (`indexer/`). Every 6 hours it counts every holder of every Coinbase stock token on Base (173 as of Dec 2 2026), sorts real holders from dust, giveaway wallets, contracts and pools, and publishes the result as public JSON.
2. **The Ground** (`web/`). Each stock gets a ground: one seat per holder wallet, real fans lit up, and a matchday ticket for each wallet.
3. **Clubs** (`clubs/`). Group-chat clubs with seats, weekly gameweeks, fixtures, the league, Matchday and payday streaks. State lives in Firestore.
4. **Buying and attribution** (`buy/`). A buy goes through the KyberSwap router into Aerodrome Slipstream pools. Every buy carries Builder Code `bc_vdp89s9b` as an ERC-8021 data suffix.

### Two price checks

Every buy passes two separate price checks, one before the wallet signs and one after the fill:

1. **Pre-sign price guard, 1.5%.** Before the wallet is asked to sign, the quote is compared with a reference price (a fresh Chainlink feed, else Coinbase's `nav_price`, else a 30-minute pool average). The swap's minimum output is set to the reference less 1.5%, in raw token units, so the swap reverts on-chain rather than fill worse than that. A quote already worse than the guard is never offered.
2. **Post-fill check, 10% / 20%.** After the transaction confirms, the server reads the receipt and checks the price actually paid against the mark at that block: within 10% in NYSE market hours, within 20% outside them (when the mark is the last close and pools drift). The mark is the Chainlink feed where the token has one. For tokens without a feed it is the most recent of the indexer's per-token mark (Coinbase `nav_price`, the DEX price, or the stock's last trade, each with the time it was observed), the capture at the last close, and the live reference the buy's own quote was guarded with. A mark is stale once three NYSE sessions have opened since it was observed, and a stale mark never checks or scores a buy: such a buy is checked against its quote's live reference, or waits and is checked again. A buy only counts for a club when this and the rest of the receipt check out:
   - the pinned router logged a `Swapped` event for the wallet;
   - the payment went to the router side, and the stock came out of a verified Aerodrome pool;
   - the cost basis recorded is the higher of the mark and the fill, so a stale mark can never inflate a return.

The buy flow was proven with a **dry run on Base mainnet** (`eth_simulateV1`, approve plus swap) for NVDAc, SNDKc and TSLAc: `cd buy && npm run test:live`.

## Season 1 and Caps

Caps are the Season 1 leaderboard points, for bragging rights, with no cash or token value. They are earned only by verified stock-token buys of $5 or more through Tropa Club: playing a gameweek, still holding at day 7, credited friends and a founder Cap. They can't be bought, sold or transferred.

Season 1 runs Tue Nov 24 to Fri Dec 11 2026 (GW0, GW1 and GW2). The final table is published on Fri Dec 18, after the day-7 checks.

- Live table and rules: https://tropaclub.xyz/season
- Rules in full: https://docs.tropaclub.xyz/season-1-caps

Buying and clubs are offered outside the US and sanctioned regions; checking a wallet works everywhere.

Stock tokens track a share price; holding one is separate from owning the share (no vote).

## Built during Stocks Maxxing (Nov 21 onward)

- **Nov 21:** specs and research: the idea, the Builder Code (`bc_vdp89s9b`), the brand, a full replay of every stock-token transfer on Base, and the buy path checked in a dry run on Base mainnet.
- **Nov 22:** the first commit, `0d0e31b`, bundles the first night's build: The Ground, The Attendance, clubs, the buy engine, the indexer and the docs. The same day shipped grounds, the public index and feed, a ticket for every real holder, the cost-basis statement, verified buys only on a pinned router swap at the market price (v8, v9), smart-wallet attribution and the region gate (v10), red-team fixes, Scouts and Caps (v12), fixtures by turnout (v14), the kill switch and quote freshness (v16), navigation (v17), fresh counts within a minute and holder history (v18), and Season 1 (v19). The retention method was pre-registered in `clubs/COHORT-METHOD.md`.
- **Nov 24:** buying and clubs opened at 14:30 UTC, in GW0.
- **Nov 30:** GW1 fixtures between clubs of 3 or more; the Season 1 calendar to Fri Dec 11 (GW2); indexer sanity checks for organic growth; v20 (a "Now" line with the current gameweek, an example club, date-proof copy, Basenames, a More menu) and v20b.
- **Dec 5:** v21: Season 1 Caps as leaderboard points (Caps come only from verified buys); a clubs-first home page; the example club follows the gameweek in play; count labels show their time; retention method Amendment 1 (treated group GW0 to GW2). Fresh marks for every token: index.json publishes a mark per token with its source and time, and marks older than three sessions are flagged stale.

The full dated record is in the [changelog](https://docs.tropaclub.xyz/changelog).

### Open-source dependencies

| Package | Used for |
|---|---|
| [Next.js](https://nextjs.org) | The web app, its pages and API routes (`web/`). |
| [React](https://react.dev) | The user interface. |
| [viem](https://viem.sh) | Reading Base, building swap calls, checking receipts (`web/`, `buy/`, `clubs/`). |
| [wagmi](https://wagmi.sh) | Wallet connection and sending calls from the browser. |
| [TanStack Query](https://tanstack.com/query) | Request caching for wagmi. |
| [ox](https://oxlib.sh) | Low-level Ethereum encoding, including the ERC-8021 suffix. |
| [firebase-admin](https://github.com/firebase/firebase-admin-node) | Firestore, where club state lives. |
| [@google-cloud/storage](https://github.com/googleapis/nodejs-storage) | Writing and reading the public JSON feed. |
| [maxmind](https://github.com/runk/node-maxmind) | The country lookup behind the region gate. |
| [sharp](https://sharp.pixelplumbing.com) | Share images for tickets. |
| [tsx](https://tsx.is), [TypeScript](https://www.typescriptlang.org), [Vitest](https://vitest.dev) | Running the indexer, type checks and tests. |
| [firebase-tools](https://github.com/firebase/firebase-tools) | The Firestore emulator for the clubs tests. |

External services: KyberSwap's aggregator API for routes, Aerodrome Slipstream pools for fills, Chainlink price feeds for marks, and Base's public RPC.

## Repository layout

| Path | What it holds |
|---|---|
| `web/` | The Next.js app: The Ground, tickets, club pages, API routes. See `web/DESIGN.md`. |
| `clubs/` | The server-side clubs engine (TypeScript library, Firestore or in-memory store) and the Firestore rules. |
| `buy/` | The buy engine: quotes, price guard, swap calls, ERC-8021 suffix, simulation. It never signs or sends. |
| `indexer/` | The holder indexer and its public JSON output. |
| `shared/` | Types shared between packages. |
| `docs/` | The static docs site served at docs.tropaclub.xyz. |
| `infra/` | Build and hosting configuration. |
| `geo/` | The country database used by the region gate. |

## Running locally

Node 20 or newer.

```
cd web && npm ci && npm run dev     # http://localhost:3055
```

With no Firestore configured, the app runs on sample data and an in-memory store. Environment variables are listed by name, with comments, in `web/.env.example`; copy it to `web/.env.local` and fill in only what you need.

Tests, per package (run `npm ci` in each first):

```
cd buy     && npm run test:unit
cd clubs   && npm test               # in-memory store
cd clubs   && npm run test:emulator  # same suites plus Firestore rules, on the Firestore emulator (needs a JDK)
cd web     && npm test
cd indexer && npm run typecheck
```

`npm run typecheck` is available in `web/`, `clubs/` and `buy/`.

## Security notes

- **No custody.** Users buy from their own wallets. The site never holds funds or keys.
- **Pinned contracts.** Only one KyberSwap router and its executor are accepted. A transaction that does not show a swap through them by the buyer's wallet is not counted.
- **Receipt verification.** Every buy is checked from its on-chain receipt, not from what the browser reports.
- **Region gate.** Buying is blocked for the US and its territories, sanctioned countries, Tor exits, and when the country cannot be determined.
- **Sessions.** Sign-in is SIWE. The session is an httpOnly cookie carrying a per-wallet session version, so signing out revokes it everywhere.
- **Origin.** The API only answers on tropaclub.xyz.
- **Firestore rules.** Clients can read only public aggregates; all other reads and writes go through the server.

To report a vulnerability, open a private security advisory on this repository (Security tab, "Report a vulnerability"). Please do not open a public issue.

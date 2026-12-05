// The buy sheet runs recordBuy's price rule on the quote, so nobody signs a buy their club would
// then refuse: within 10% of the mark in NYSE regular hours, 20% outside them.
import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const NVDA = '0xb20000000000000000000078ee7ce2fe4908108c';

vi.mock('../lib/server/clubs', async () => {
  const { StaticPriceSource } = await import('@tropaclub/clubs');
  const prices = new StaticPriceSource({ [NVDA]: [[Date.parse('2026-11-20T21:00:00Z') / 1000, 131]] }, 30 * 86400, 'chainlink');
  return { getClubs: async () => ({ ctx: { prices } }) };
});

const at = (iso: string) => Math.floor(Date.parse(iso) / 1000);
const SESSION = at('2026-11-24T15:00:00Z'); // Tue 10:00 ET
const SATURDAY = at('2026-11-28T15:00:00Z');
/** Raw tokens (1e8 per whole token) that $usd buys at a given price per token. */
const out = (usd: number, price: number) => BigInt(Math.round((usd / price) * 1e8));

describe('quote: would the club count this buy?', () => {
  let check: typeof import('../lib/server/buy').clubCountCheck;
  beforeAll(async () => {
    check = (await import('../lib/server/buy')).clubCountCheck;
  }, 60_000);

  it('passes a quote near the mark', async () => {
    expect((await check(NVDA, 10, [out(10, 133), out(10, 135)], SESSION)).hold).toBeNull();
  });

  it('blocks a quote 15% off the mark in market hours, with the reason', async () => {
    const msg = (await check(NVDA, 10, [out(10, 131 * 0.85)], SESSION)).hold;
    expect(msg).toBe("The pool price is 15% away from the market price right now, so this buy wouldn't count for your club. Try again in a few minutes.");
  });

  it('allows 15% at the weekend but blocks 25%', async () => {
    expect((await check(NVDA, 10, [out(10, 131 * 0.85)], SATURDAY)).hold).toBeNull();
    expect((await check(NVDA, 10, [out(10, 131 * 0.75)], SATURDAY)).hold).toBe("The pool price is 25% away from the market price right now, so this buy wouldn't count for your club. Try again during market hours.");
  });

  it('checks the minimum the router enforces too, and the stricter limit just before the open', async () => {
    // the quote is fine, but the guaranteed minimum would be 12% off in market hours
    expect((await check(NVDA, 10, [out(10, 131), out(10, 131 * 1.12)], SESSION)).hold).toMatch(/12% away/);
    // 09:29 ET: 15% off passes now, but the open is a minute away, so it is blocked
    expect((await check(NVDA, 10, [out(10, 131 * 0.85)], at('2026-11-24T14:29:00Z'))).hold).toMatch(/15% away/);
  });

  const TSLA = '0xb2000000000000000000001e800a7f5189430cd0'; // no mark in the price sources here

  it("with no fresh mark anywhere, nothing is signed and the sentence is neutral", async () => {
    expect(await check(TSLA, 10, [1n], SESSION)).toEqual({ hold: 'Price check unavailable for this token right now; try again shortly.', mark: null });
  });

  it("with no fresh stored mark, the quote's own live guard mark is the check", async () => {
    const live = { usd: 300, source: 'quote:twap', at: SESSION - 30 };
    expect(await check(TSLA, 10, [out(10, 301), out(10, 304.5)], SESSION, live)).toEqual({ hold: null, mark: live });
    // and a fill far from it is still held
    expect((await check(TSLA, 10, [out(10, 360)], SESSION, live)).hold).toMatch(/20% away/);
  });

  it('a feed mark stays the check even when the live guard mark is newer', async () => {
    const live = { usd: 160, source: 'quote:twap', at: SESSION - 30 };
    expect((await check(NVDA, 10, [out(10, 131 * 0.85)], SESSION, live)).hold).toMatch(/15% away/);
  });
});

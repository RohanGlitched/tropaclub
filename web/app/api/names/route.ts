import { fail, guarded, ok, rateLimited } from '@/lib/server/api';
import { basenames } from '@/lib/server/basename';

export const dynamic = 'force-dynamic';

// GET /api/names?w=0x…,0x…  -> { names: { "0x…": "name.base.eth" } }
// Verified Basenames for up to 50 public wallets (lists drawn in the browser, like the longest
// holders). Wallets with no name, or one not answered yet, are simply left out.
export const GET = (req: Request) =>
  guarded(async () => {
    if (rateLimited('names', req, 60)) return fail(429, 'Too many lookups at once. Wait a minute.');
    const raw = new URL(req.url).searchParams.get('w') ?? '';
    const wallets = [...new Set(raw.toLowerCase().split(',').map((s) => s.trim()).filter((s) => /^0x[0-9a-f]{40}$/.test(s)))].slice(0, 50);
    if (!wallets.length) return fail(400, 'No wallet addresses');
    const names = await basenames(wallets, 2500);
    return ok({ names: Object.fromEntries(names) }, 'public, max-age=300, s-maxage=600');
  });

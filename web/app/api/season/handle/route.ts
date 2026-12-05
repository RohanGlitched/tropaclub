import { fail } from '@/lib/server/api';

export const dynamic = 'force-dynamic';

// Season 1 social quests were retired on Dec 5 2026: Caps come only from verified buys. No social
// claim was ever counted, so the Caps ledger is unchanged.
const retired = () => fail(410, 'Social quests are retired. Caps come only from verified buys.');
export const GET = retired;
export const POST = retired;

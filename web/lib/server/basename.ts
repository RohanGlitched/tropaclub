// Basenames beside public wallets (tickets, longest holders, rosters, tables). Read straight from
// Base: the wallet's primary name from the L2 reverse registrar (ENSIP-19), or the older reverse
// record in the Basenames L2 resolver, then checked forward (the name must point
// back at the same wallet), so nobody can show a name they do not own. Never blocks a page: a lookup
// gets a short deadline, unanswered wallets render as a short address and are filled in for the next
// view, and answers (a name, or none) are kept for 6 hours.
import 'server-only';
import { encodePacked, keccak256, namehash, type Address, type Hex } from 'viem';
import { baseClient } from './chain';

/** The Basenames L2 resolver on Base (the default resolver of *.base.eth names). */
export const BASENAME_RESOLVER: Address = '0xC6d566A56A1aFf6508b41f6c90ff131615583BCD';
const RESOLVER_ABI = [
  { type: 'function', name: 'name', stateMutability: 'view', inputs: [{ name: 'node', type: 'bytes32' }], outputs: [{ type: 'string' }] },
  { type: 'function', name: 'addr', stateMutability: 'view', inputs: [{ name: 'node', type: 'bytes32' }], outputs: [{ type: 'address' }] },
] as const;
/** The ENSIP-19 L2 reverse registrar on Base, where wallets set their primary name today. */
export const L2_REVERSE_REGISTRAR: Address = '0x0000000000D8e504002cC26E3Ec46D81971C1664';
const REVERSE_ABI = [{ type: 'function', name: 'nameForAddr', stateMutability: 'view', inputs: [{ name: 'addr', type: 'address' }], outputs: [{ type: 'string' }] }] as const;

/** Base's coin type for reverse records (ENSIP-11): 0x80000000 | 8453. */
const BASE_REVERSE = namehash(`${(0x80000000 | 8453).toString(16).toUpperCase()}.reverse`);
/** The reverse node of a wallet on Base: keccak(reverse base node, keccak(lowercase hex address)). */
export const reverseNode = (address: string): Hex => keccak256(encodePacked(['bytes32', 'bytes32'], [BASE_REVERSE, keccak256(new TextEncoder().encode(address.toLowerCase().slice(2)))]));

const OK_NAME = /^[a-z0-9-]{1,63}\.base\.eth$/;
const TTL_MS = 6 * 3600_000;
const MISS_TTL_MS = 10 * 60_000; // a failed read is retried sooner than a wallet with no name
const memo = new Map<string, { at: number; ttl: number; name: string | null }>();
let pending: Promise<void> | null = null;
const queue = new Set<string>();

const fresh = (w: string) => {
  const m = memo.get(w);
  return m && Date.now() - m.at < m.ttl ? m : null;
};
const put = (w: string, name: string | null, ttl = TTL_MS) => {
  if (memo.size > 20_000) memo.clear();
  memo.set(w, { at: Date.now(), ttl, name });
};

async function lookup(wallets: string[]): Promise<void> {
  const client = baseClient();
  for (let i = 0; i < wallets.length; i += 100) {
    const chunk = wallets.slice(i, i + 100);
    try {
      const [rev19, revOld] = await Promise.all([
        client.multicall({ allowFailure: true, contracts: chunk.map((w) => ({ address: L2_REVERSE_REGISTRAR, abi: REVERSE_ABI, functionName: 'nameForAddr', args: [w as Address] }) as const) }),
        client.multicall({ allowFailure: true, contracts: chunk.map((w) => ({ address: BASENAME_RESOLVER, abi: RESOLVER_ABI, functionName: 'name', args: [reverseNode(w)] }) as const) }),
      ]);
      const val = (r: { status: string; result?: unknown } | undefined) => (r?.status === 'success' ? String(r.result).toLowerCase() : '');
      const named = chunk.map((w, k) => ({ w, name: OK_NAME.test(val(rev19[k])) ? val(rev19[k]) : val(revOld[k]) })).filter((x) => OK_NAME.test(x.name));
      for (const w of chunk) if (!named.some((x) => x.w === w)) put(w, null);
      if (!named.length) continue;
      const fwd = await client.multicall({ allowFailure: true, contracts: named.map((x) => ({ address: BASENAME_RESOLVER, abi: RESOLVER_ABI, functionName: 'addr', args: [namehash(x.name)] }) as const) });
      named.forEach((x, k) => {
        const back = fwd[k]!.status === 'success' ? String(fwd[k]!.result).toLowerCase() : '';
        put(x.w, back === x.w ? x.name : null);
      });
    } catch {
      for (const w of chunk) put(w, null, MISS_TTL_MS);
    }
  }
}

/** Start (or join) a background lookup of every queued wallet. */
function drain(): Promise<void> {
  if (pending) return pending;
  pending = (async () => {
    while (queue.size) {
      const batch = [...queue].slice(0, 500);
      for (const w of batch) queue.delete(w);
      await lookup(batch);
    }
  })().finally(() => {
    pending = null;
  });
  return pending;
}

/**
 * Basenames of these wallets, as far as known within `ms`. Wallets not answered in time are looked
 * up in the background, so the next page view has them. Lowercase keys; only wallets with a
 * verified name are in the map.
 */
export async function basenames(wallets: string[], ms = 900): Promise<Map<string, string>> {
  const want = [...new Set(wallets.map((w) => w.toLowerCase()).filter((w) => /^0x[0-9a-f]{40}$/.test(w)))];
  const missing = want.filter((w) => !fresh(w));
  if (missing.length) {
    for (const w of missing) queue.add(w);
    const run = drain().catch(() => undefined);
    await Promise.race([run, new Promise((r) => setTimeout(r, ms))]);
  }
  const out = new Map<string, string>();
  for (const w of want) {
    const n = fresh(w)?.name;
    if (n) out.set(w, n);
  }
  return out;
}

/** One wallet's Basename, or null (same rules as basenames). */
export const basenameOf = async (wallet: string, ms = 900) => (await basenames([wallet], ms)).get(wallet.toLowerCase()) ?? null;

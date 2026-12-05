// Minimal JSON-RPC client over public Base endpoints (read-only).
import { PROVIDERS, CALL_PROVIDERS, type Provider } from './config.ts';

// 'archive' = the endpoint no longer serves this (old) block without a paid/personal key: move its edge up, never retry there.
export type RpcKind = 'range' | 'rate' | 'archive' | 'other';
// Kept narrow on purpose: "header not found" also means "ahead of this node's head", which must not move an edge.
// publicnode's rate-limit message also mentions a personal token, so a rate limit is never read as an archive edge.
const ARCHIVE_MSG = /archive|pruned|missing trie node/i;
const RATE_MSG = /rate limit|429|too many requests|request limit|-32005/i;
export const isArchiveMsg = (msg: string) => ARCHIVE_MSG.test(msg) && !RATE_MSG.test(msg);

export class RpcError extends Error {
  constructor(msg: string, public provider: string, public kind: RpcKind) { super(msg); }
}

// Providers that failed many requests in a row this run (5xx, non-JSON, refused) sit out the rest of the run, as long
// as another provider is still up: a down endpoint (bloXroute answered 503 on Dec 5) must not exhaust a unit's tries.
export const deadProviders = new Set<string>();
export const alive = () => PROVIDERS.filter((p) => !deadProviders.has(p.name));

// A free endpoint's archive edge moves (publicnode served >= 51.05M on Nov 22, only >= ~52.5M on Dec 5, and asks for a
// "personal token" below it). On such an error, raise that provider's minBlock past the request, so the work goes to a
// provider that still serves it (Tenderly: full history, 1k blocks per request) and is never counted as a failed try.
export function raiseEdge(p: Provider, block: number, msg: string) {
  if (block <= p.minBlock) return;
  console.warn(`rpc: ${p.name} no longer serves blocks below ${block} (${msg.slice(0, 120)}); minBlock ${p.minBlock} -> ${block}`);
  p.minBlock = block;
}

let rpcCalls = 0;
export const rpcStats = () => rpcCalls;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export { sleep };

function classify(msg: string): RpcKind {
  if (isArchiveMsg(msg)) return 'archive';
  if (/max results|too many|exceed|range|limit is|response size|10000|20000|timeout|aborted|abort/i.test(msg) && !/request limit reached|rate/i.test(msg)) return 'range';
  if (/429|rate|too many requests|request limit|capacity|busy/i.test(msg)) return 'rate';
  return 'other';
}

export async function rpcRaw(p: Provider, body: unknown, timeoutMs = 90_000): Promise<any> {
  rpcCalls++;
  let r: Response;
  try {
    r = await fetch(p.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'user-agent': 'tropa-indexer/1.0' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e: any) {
    const m = String(e?.message || e);
    throw new RpcError(`${p.name} fetch: ${m}`, p.name, /abort|timeout/i.test(m) ? 'range' : 'other');
  }
  const txt = await r.text();
  let j: any;
  try { j = JSON.parse(txt); } catch {
    throw new RpcError(`${p.name} non-json ${r.status} ${txt.slice(0, 120)}`, p.name, r.status === 429 ? 'rate' : 'other');
  }
  return j;
}

export async function rpcOn(p: Provider, method: string, params: unknown[], timeoutMs?: number): Promise<any> {
  const j = await rpcRaw(p, { jsonrpc: '2.0', id: 1, method, params }, timeoutMs);
  if (j.error) {
    const m = JSON.stringify(j.error).slice(0, 300);
    throw new RpcError(`${p.name} ${method}: ${m}`, p.name, classify(m));
  }
  return j.result;
}

const byName = (n: string) => PROVIDERS.find((p) => p.name === n)!;
const callOrder = (block?: number) => {
  const all = CALL_PROVIDERS.map(byName).filter((p) => block === undefined || block >= p.minBlock);
  const up = all.filter((p) => !deadProviders.has(p.name));
  return up.length ? up : all;
};

// Point call with failover across providers. `block` (if numeric) restricts to providers that serve it.
export async function call(method: string, params: unknown[], block?: number): Promise<any> {
  let last: unknown;
  for (let att = 0; att < 8; att++) {
    const order = callOrder(block);
    const p = order[att % order.length];
    try { return await rpcOn(p, method, params, 60_000); } catch (e) {
      last = e;
      if (e instanceof RpcError && e.kind === 'archive' && block !== undefined) raiseEdge(p, block + 1, e.message);
      await sleep(500 * (att + 1));
    }
  }
  throw last;
}

// Batched calls. Returns results in input order; throws if any item errors after retries.
export async function batch(reqs: { method: string; params: unknown[] }[], opts: { block?: number; size?: number; conc?: number; allowItemErrors?: boolean } = {}): Promise<any[]> {
  const size = opts.size ?? 50, conc = opts.conc ?? 3;
  const out: any[] = new Array(reqs.length);
  const chunks: number[] = [];
  for (let i = 0; i < reqs.length; i += size) chunks.push(i);
  let ci = 0;
  async function worker() {
    while (ci < chunks.length) {
      const start = chunks[ci++];
      const part = reqs.slice(start, start + size);
      let ok = false, last: unknown;
      // 12 tries, longer waits on rate limits: with bloXroute down (Dec 5) only two free providers answer point calls
      for (let att = 0; att < 12 && !ok; att++) {
        const order = callOrder(opts.block);
        const p = order[att % order.length];
        try {
          const j = await rpcRaw(p, part.map((r, k) => ({ jsonrpc: '2.0', id: k, method: r.method, params: r.params })), 60_000);
          if (!Array.isArray(j)) throw new Error(`${p.name} batch non-array ${JSON.stringify(j).slice(0, 200)}`);
          const res: any[] = new Array(part.length);
          for (const x of j) {
            if (x.error && opts.allowItemErrors && !/rate|limit|capacity|busy|timeout/i.test(JSON.stringify(x.error))) { res[x.id] = null; continue; }
            if (x.error || x.result === undefined) throw new Error(`${p.name} batch item error ${JSON.stringify(x.error).slice(0, 200)}`);
            res[x.id] = x.result;
          }
          if (res.some((v) => v === undefined)) throw new Error(`${p.name} batch missing ids`);
          for (let k = 0; k < part.length; k++) out[start + k] = res[k];
          ok = true;
        } catch (e) {
          last = e;
          if (opts.block !== undefined && isArchiveMsg(String((e as Error)?.message))) raiseEdge(p, opts.block + 1, String((e as Error).message));
          await sleep((RATE_MSG.test(String((e as Error)?.message)) ? 2500 : 700) * Math.min(att + 1, 6));
        }
      }
      if (!ok) throw last;
    }
  }
  await Promise.all(Array.from({ length: conc }, worker));
  return out;
}

export async function headBlock(): Promise<number> {
  const results = await Promise.allSettled(PROVIDERS.filter((p) => p.name !== 'tenderly').map((p) => rpcOn(p, 'eth_blockNumber', [], 20_000)));
  const nums = results.filter((r): r is PromiseFulfilledResult<string> => r.status === 'fulfilled').map((r) => parseInt(r.value, 16));
  if (!nums.length) return parseInt(await call('eth_blockNumber', []), 16);
  return Math.min(...nums); // the slowest provider defines a head every provider can serve
}

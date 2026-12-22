// Hourly Solana momentum rotation (paper, deterministic, no network, no real funds).
// Score = weighted multi-horizon return (6h/12h/24h) penalised by realised volatility,
// so a pullback inside a rising day outranks an extended spike. Every 12 bars the book
// rotates into the top 4 positive-score symbols at the 25% weight cap each (full
// exposure when the tape is rising, cash when nothing scores positive, which is how
// it can beat buy-and-hold in a falling final window). A held symbol is also cut
// early if it drops 10% from the
// highest close seen since entry (trailing stop), protecting the 25% drawdown guardrail.
// Orders decided on bar k fill at bar k+1 open, so sells are sent first and the buys
// they fund go out on the next batch once proceeds are cash.
import { BPS, runBars, type BarsState, type BuyInput, type OrderInput } from './vendor/makefun-bars.ts';

const REBALANCE_EVERY = 12;
const TOP_N = 4;
const TRAIL_STOP = 0.1;
const SLIP = 10_000;

const closes = new Map<string, number[]>();
const peak = new Map<string, number>();
let nextRebalance = 24;
let entering: string[] | null = null;

function ret(hist: number[], bars: number): number | null {
  if (hist.length <= bars) return null;
  const then = hist[hist.length - 1 - bars];
  const now = hist[hist.length - 1];
  return then > 0 ? now / then - 1 : null;
}

function volatility(hist: number[], bars: number): number {
  const slice = hist.slice(-bars - 1);
  if (slice.length < 3) return 0.02;
  const rs: number[] = [];
  for (let i = 1; i < slice.length; i++) if (slice[i - 1] > 0) rs.push(Math.log(slice[i] / slice[i - 1]));
  const mean = rs.reduce((a, b) => a + b, 0) / rs.length;
  const varr = rs.reduce((a, b) => a + (b - mean) ** 2, 0) / rs.length;
  return Math.sqrt(varr) || 0.001;
}

function score(hist: number[]): number | null {
  const r6 = ret(hist, 6);
  const r12 = ret(hist, 12);
  const r24 = ret(hist, 24);
  if (r6 === null || r12 === null || r24 === null) return null;
  // Buy the dip inside an uptrend: long horizons must be up, the last 6h pulling
  // back scores higher than the last 6h already extended (chasing hourly spikes
  // was the dev window's losing trade).
  const trend = -0.3 * r6 + 0.4 * r12 + 0.6 * r24;
  // Reward trend per unit of hourly noise; cap the divisor so calm majors (JITOSOL/WETH)
  // do not win on near-zero volatility alone.
  return trend / Math.max(volatility(hist, 24), 0.006);
}

function target(state: BarsState): string[] {
  const ranked: { symbol: string; s: number }[] = [];
  for (const { symbol } of state.hello.symbols) {
    const hist = closes.get(symbol);
    if (!hist) continue;
    const s = score(hist);
    if (s !== null && s > 0) ranked.push({ symbol, s });
  }
  ranked.sort((a, b) => b.s - a.s || (a.symbol < b.symbol ? -1 : 1));
  const slots = Math.min(TOP_N, state.hello.caps.max_open_positions);
  return ranked.slice(0, slots).map((x) => x.symbol);
}

function buys(state: BarsState, symbols: readonly string[]): BuyInput[] {
  const { caps, fees } = state.hello;
  const coming = symbols.filter((s) => !state.positions.has(s) && state.close(s) !== null);
  if (coming.length === 0) return [];
  const cap = (BigInt(caps.max_weight_bps) * state.equity) / BPS;
  // Spend 99.5% of cash across the entrants, never above the per-symbol cap.
  const even = (state.cash * 995n) / 1000n / BigInt(coming.length);
  const slice = even < cap ? even : cap;
  if (slice < BigInt(fees.min_notional_quote_units)) return [];
  return coming.map((symbol) => ({
    side: 'buy' as const,
    symbol,
    notional_quote_units: slice,
    max_slippage_bps: SLIP,
  }));
}

await runBars({
  onHello(state) {
    nextRebalance = Math.max(24, state.warmupBars);
  },
  onBatch(state, batch) {
    for (const { symbol } of state.hello.symbols) {
      const c = state.close(symbol);
      const hist = closes.get(symbol) ?? [];
      hist.push(c === null ? (hist[hist.length - 1] ?? 0) : Number(c));
      closes.set(symbol, hist);
      if (state.positions.has(symbol)) {
        const last = hist[hist.length - 1];
        peak.set(symbol, Math.max(peak.get(symbol) ?? last, last));
      } else {
        peak.delete(symbol);
      }
    }
    if (state.warmingUp) return [];
    if (entering !== null) {
      const orders = buys(state, entering);
      entering = null;
      return orders;
    }
    // Trailing stop between rebalances.
    const stopped: OrderInput[] = [];
    for (const [symbol, p] of state.positions) {
      const hist = closes.get(symbol)!;
      const last = hist[hist.length - 1];
      const pk = peak.get(symbol) ?? last;
      if (pk > 0 && last < pk * (1 - TRAIL_STOP)) {
        stopped.push({ side: 'sell', symbol, qty: p.qty, max_slippage_bps: SLIP });
      }
    }
    if (batch.seq < nextRebalance) return stopped;
    nextRebalance = batch.seq + REBALANCE_EVERY;
    const want = target(state);
    const sells: OrderInput[] = [...state.positions]
      .filter(([symbol]) => !want.includes(symbol))
      .map(([symbol, p]) => ({ side: 'sell' as const, symbol, qty: p.qty, max_slippage_bps: SLIP }));
    const allSells = [...sells, ...stopped.filter((s) => !sells.some((x) => x.symbol === s.symbol))];
    if (allSells.length === 0) return buys(state, want);
    entering = want;
    return allSells;
  },
});

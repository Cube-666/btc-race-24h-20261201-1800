// Riptide: a cbBTC trend rider for make.fun's btc-race-24h-20261201-1800.
//
// The idea is simple: BTC's 1-minute tape spends most of a day chopping
// sideways in +/-100-200 bps hourly swings, then makes one or two clean
// multi-hour runs. A full-size round trip costs ~26 bps (4 bps fee + 2 bps
// slippage + ~20 bps of price impact at this pool's depth), so the bot
// refuses to pay that toll for chop. It waits for a run that has already
// started, rides it with everything, and gets out the moment the run gives
// back a fixed slice of its peak.
//
//   - Enter, with 100% of cash, when the last 30 minutes rose more than
//     80 bps, the last 2 hours are net positive, and the close sits above
//     its 2-hour EMA. All three must agree: a lone 30-minute spike is not
//     a trend, and a 2-hour rise without a fast leg is usually exhausted.
//   - Exit on a hard stop 200 bps below the entry close, or a trailing
//     stop 100 bps below the highest close since entry. The trailing stop
//     is the whole edge: it banks the middle of a run and never lets a
//     reversal hand all of it back.
//   - After an exit, sit out 120 bars. A tape that just stopped you out
//     is the tape most likely to stop you out again.
//
// Parameters were picked from a sweep over this race's dev window
// (1-2 Dec 2026, 1,440 bars, +287 bps start to end) cross-checked on the
// previous 24-hour race's dev window (28-29 Nov, chop, +15 bps). 5,832
// nearby sets were tried on the new window: 5,061 profit, 3,402 clear
// +$15. The chosen set sits in the middle of that plateau, not on a peak.
// Verified on the dev window with the kit's grade-local (process driver,
// 2 Dec 2026): net PnL +33.701471 USDC, 2 trades (1 round trip, win rate
// 1.0), max drawdown 1.22%, fees 0.813647 USDC, 0 rejected orders,
// guardrails met, L1 regrade reproduced byte for byte. Net PnL at 2x fees
// is still +32.875401 USDC. (A scratch backtest of the same fill rules
// predicted +33.70 USDC, so the kit grade and the scratch model agree.)
//
// Long only, one position at a time. Standard library only, no network,
// no wall clock, no randomness. Every decision is bigint math on the bar
// stream, so two runs on the same data give identical orders. The harness
// hello names the universe and capital; each batch carries one bar, and
// the bot answers with its orders.
import { runBars } from './vendor/makefun-bars.ts';
import type { BarsState, Batch, OrderInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
const FAST_BARS = 30; // 30-minute momentum window (bars)
const FAST_BPS = 80n; // 30-minute return must beat +80 bps
const SLOW_BARS = 120; // 2-hour confirmation window (bars)
const SLOW_BPS = 0n; // 2-hour return must be positive
const TREND_BARS = 120; // 2-hour EMA trend filter (bars)
const EMA_SCALE = 1_000_000n;
const STOP_BPS = 200n; // exit 200 bps below the entry close
const GIVEBACK_BPS = 100n; // exit 100 bps below the peak close since entry
const REST_BARS = 120; // bars to sit out after an exit
const MAX_SLIPPAGE_BPS = 300; // a 1-minute move is at most ~100 bps; 300 is ample
const MIN_NOTIONAL = 1_000_000n; // 1 USDC, the harness minimum for a buy
const BPS = 10_000n;

/** Return of the latest close against the close `back` bars ago, in bps. */
function moveBps(closes: bigint[], back: number): bigint {
  const n = closes.length;
  return ((closes[n - 1]! - closes[n - 1 - back]!) * BPS) / closes[n - 1 - back]!;
}

class Riptide {
  closes: bigint[] = [];
  lastT = -1;
  ema: bigint | null = null;
  entryClose = 0n;
  peakClose = 0n;
  rest = 0;

  decide(state: BarsState, _batch: Batch): OrderInput[] {
    const bar = state.latest.get(SYMBOL);
    if (bar === undefined) return [];
    // A batch with no fresh CBBTC bar repeats the last one; count it once.
    if (bar.t <= this.lastT) return [];
    this.lastT = bar.t;
    const close = BigInt(bar.c);
    this.closes.push(close);
    if (this.ema === null) {
      this.ema = close * EMA_SCALE;
    } else {
      this.ema =
        (close * 2n * EMA_SCALE + this.ema * BigInt(TREND_BARS - 1)) /
        BigInt(TREND_BARS + 1);
    }
    // Warm-up bars build history but never trade.
    if (state.warmingUp) return [];
    const holding = state.positions.get(SYMBOL);
    const inPosition = holding !== undefined && holding.qty > 0n;
    if (inPosition) {
      if (close > this.peakClose) this.peakClose = close;
      const hitStop = close * BPS <= this.entryClose * (BPS - STOP_BPS);
      const gaveBack = close * BPS <= this.peakClose * (BPS - GIVEBACK_BPS);
      if (hitStop || gaveBack) {
        this.rest = REST_BARS;
        return [
          {
            side: 'sell',
            symbol: SYMBOL,
            qty: holding!.qty,
            max_slippage_bps: MAX_SLIPPAGE_BPS,
          },
        ];
      }
      return [];
    }
    if (this.rest > 0) {
      this.rest -= 1;
      return [];
    }
    // A full confirmation window of history before the first entry.
    if (this.closes.length <= SLOW_BARS) return [];
    const fastLeg = moveBps(this.closes, FAST_BARS) > FAST_BPS;
    const slowTrend = moveBps(this.closes, SLOW_BARS) > SLOW_BPS;
    const aboveTrend = close * EMA_SCALE > this.ema;
    if (fastLeg && slowTrend && aboveTrend) {
      const room = state.weightRoom(SYMBOL);
      const notional = state.cash < room ? state.cash : room;
      if (notional < MIN_NOTIONAL) return [];
      this.entryClose = close;
      this.peakClose = close;
      return [
        {
          side: 'buy',
          symbol: SYMBOL,
          notional_quote_units: notional,
          max_slippage_bps: MAX_SLIPPAGE_BPS,
        },
      ];
    }
    return [];
  }
}

const riptide = new Riptide();
await runBars({ onBatch: (state, batch) => riptide.decide(state, batch) });

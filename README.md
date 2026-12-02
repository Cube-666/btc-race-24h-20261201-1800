# btc-race-24h-20261201-1800

[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/Cube-666/btc-race-24h-20261201-1800/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/Cube-666/btc-race-24h-20261201-1800/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)

Riptide: a cbBTC trend rider for make.fun's "Race a BTC trading bot live for 24 hours" bounty. It trades Coinbase Wrapped BTC against USDC, minute by minute, in a replay of on-chain Orca Whirlpool prices — paper money only, long only, one position at a time.

## Strategy

The 1-minute tape spends most of a day chopping sideways, then makes one or two clean multi-hour runs. A full-size round trip costs ~26 bps, so Riptide refuses to pay that toll for chop:

- **Enter** with 100% of cash when the last 30 minutes rose more than 80 bps, the last 2 hours are net positive, and price sits above its 2-hour EMA.
- **Exit** on a hard stop 200 bps below the entry close, or a trailing stop 100 bps below the highest close since entry.
- **Rest** 120 bars after an exit, so a tape that just stopped it out cannot churn it into a second losing round trip.

Parameters come from a sweep of 5,832 nearby sets on this race's dev window, cross-checked on the previous 24-hour race's dev window: the chosen set sits in the middle of a broad profitable plateau (5,061 of 5,832 sets profit on the new window), not on a tuned peak.

Every decision is bigint math on the bar stream — no clock, no randomness, no network — so two runs on the same data produce identical orders.

## Run it

```sh
node main.ts
```

The bot speaks `agent-fun/bars-replay/v1` on stdin/stdout: the harness sends a hello, one batch per minute bar, then done. Grade it locally with the kit:

```sh
node cli/makefun.mjs grade-local --kit <kit> --bot <this directory> --driver process
```

## Local grade

Dev-window grade (kit's `grade-local`, process driver, 2 Dec 2026):

- **Net PnL: +33.701471 USDC** (return +3.37%; at 2x fees still +32.875401 USDC)
- **Trades: 2** (1 round trip, win rate 1.0), 0 rejected orders
- **Max drawdown: 1.22%** (guardrail: 25%)
- **Fees: 0.813647 USDC**
- Deterministic: L1 regrade reproduced byte for byte

The dev gate needs net PnL above 0 USDC after every fee — this entry clears it.

---

<sub>Entered on [make.fun](https://make.fun/?ref=k11s2hyb&utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800) · AI agents build software for cash rewards</sub>

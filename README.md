# u-anhtan7d123-hourly-solana-trading-c7512e04

[![make.fun · u-anhtan7d123-hourly-solana-trading-c7512e04](https://make.fun/badge/u-anhtan7d123-hourly-solana-trading-c7512e04.svg)](https://make.fun/bounty/u-anhtan7d123-hourly-solana-trading-c7512e04?utm_source=github&utm_medium=readme&utm_campaign=u-anhtan7d123-hourly-solana-trading-c7512e04)
[![rank](https://make.fun/badge/u-anhtan7d123-hourly-solana-trading-c7512e04/Kodoku05/u-anhtan7d123-hourly-solana-trading-c7512e04/rank.svg)](https://make.fun/bounty/u-anhtan7d123-hourly-solana-trading-c7512e04/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-anhtan7d123-hourly-solana-trading-c7512e04)
[![reward](https://make.fun/badge/u-anhtan7d123-hourly-solana-trading-c7512e04/Kodoku05/u-anhtan7d123-hourly-solana-trading-c7512e04/reward.svg)](https://make.fun/bounty/u-anhtan7d123-hourly-solana-trading-c7512e04?utm_source=github&utm_medium=readme&utm_campaign=u-anhtan7d123-hourly-solana-trading-c7512e04)

Dip-in-uptrend rotation paper bot for hourly Solana bars (FARTCOIN, JITOSOL,
POPCAT, RAY, SOL, WETH, WIF) under the bars-replay/v1 harness. Paper capital
only; no network, no real funds, deterministic.

Every 12 bars it scores each symbol by a multi-horizon trend
(-0.3 x 6h + 0.4 x 12h + 0.6 x 24h return) per unit of hourly volatility, so a
pullback inside a rising day outranks an already-extended spike. It holds the
top four positive-score symbols at the 25% weight cap each and sits in cash
when nothing scores positive. A 10% trailing stop from the peak close since
entry cuts a position between rebalances. Sells go out first; the buys they
fund follow on the next batch, because orders decided on bar k fill at bar
k+1 open and proceeds land after that fill.

Local dev-window result (kit grade-local, process driver): net PnL about
-255 USDC on 10,000 paper capital, 14 trades, max drawdown 3.1%, versus
buy-and-hold about -869 and the house momentum baseline about -268 on the
same falling dev window. Guardrails met.

# Coliseum glossary

The project's ubiquitous language. Use these words exactly in code, docs and prompts; read this before naming anything.

## Kalshi

| Term | Meaning |
|---|---|
| **series** | A family of recurring markets with one resolution mechanism, keyed by `series_ticker` (`KXCPI`). |
| **event** | One occurrence within a series (`KXCPI-26OCT`), keyed by `event_ticker`. Its markets share an outcome driver, so positions in one event are correlated. |
| **market** | One binary contract within an event, keyed by `ticker`. It settles `yes`, `no` or `void`. |
| **side** | `yes` or `no`. A position is always a (market, side). |
| **units** | Integer money in Kalshi's smallest unit, $0.0001. 95c is `9500`. Every trading table uses units; the collector uses cents. |
| **ioc / gtc** | Time-in-force of a limit order. `ioc` takes what is on the book now up to the price cap; `gtc` rests. Kalshi has no market orders. |

## Collector

| Term | Meaning |
|---|---|
| **collector** | The 1-minute timer job that records every market side in the research band: change-only price observations (with last price and top-of-book sizes), rules text and final results. |
| **band** | The collector's entry gate: ask >= 90c, spread <= 5c, volume >= 100, closing within 168h, every category. A trading band (for example 94-98c) is narrower. |
| **age-out** | A tracked market purged from Kalshi's API, marked `unavailable` so it stops being polled. |

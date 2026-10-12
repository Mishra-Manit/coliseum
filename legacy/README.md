# Coliseum legacy (Python, retired 2026-10-11)

This is the first version of Coliseum: a Python pipeline of PydanticAI agents that traded Kalshi. It is kept for reference only. Nothing here runs, and nothing new depends on it. The replacement lives at the repo root (see `/CLAUDE.md` and `/plans/coliseum-v2.md`).

## What it did

```
daemon.py  every 120 min ──► Scout ──► Analyst ──► Trader          (pipeline.py)
           every 15 s    ──► Guardian (sync, stop-loss, reconcile)
collector  every 5 min   ──► collector_markets / collector_observations  (never deployed)
FastAPI    api/server.py ──► Next.js dashboard (frontend/)
```

| Stage | Code | What it did |
|---|---|---|
| Scout | `backend/coliseum/agents/scout/` | Code prefilter (`filters.py`, `main.py:_prefetch_markets_for_scan`), then an LLM picked one market |
| Analyst | `agents/analyst/` | Web and X research (`researcher.py`), then a flip-risk recommender (`recommender.py`) |
| Trader | `agents/trader/main.py` | LLM decision, then code placed a limit order and repriced +2c up to 3 times, keeping a partial fill above 25% |
| Guardian | `agents/guardian/main.py` | Kalshi sync, a stop-loss (last 20 min, mid < 0.72, spread <= 10c), closed-position reconcile. `scribe.py` wrote learnings |
| Market context | `agents/markets_context/` | Per-series resolution notes, refreshed every 12 cycles and seeded from `seed_data.py` |
| Collector | `coliseum/collectors/` | Research sweep of 90c+ markets into Postgres. Ported to `/workers/collector` and `/src/lib/helpers/collector` |

## The strategy

The strategy bought the favored side of Kalshi markets that close soon.

| Parameter | Value | Source |
|---|---|---|
| Entry price | 94-96c | `backend/config.yaml` `scout` |
| Max spread | 3c | same |
| Min volume | 1000 | same |
| Closes within | 48 h | same |
| Series allowlist | 16 series | `backend/coliseum/agents/scout/filters.py` |
| Contracts | 3 | `trading.contracts` |
| Stop-loss | last 20 min, mid < 0.72, spread <= 10c | `guardian` |

`markets_data_dive.md` holds the evidence for the 16-series allowlist (resolved accuracy at >=94c per series).

## Known problems (why it was retired)

- **The research veto never worked.** The Recommender's PROCEED/HOLD/REJECT was never persisted (`agents/analyst/recommender.py`), and the Trader prompt said "default to BUY".
- **Research ran twice.** The Analyst repeated the Scout's web and X research. A paper run took about 160 s from market to trade on grok-4.5.
- **Agents were hand-held.** LLMs picked one market and returned verdicts, while code made every real decision.
- **State was spread across 13 tables.** Balances and positions were stored rather than derived.

## Data

These tables were dumped to a file and dropped at cutover. The Kalshi account started fresh, with no open positions.

| Table | Held |
|---|---|
| `opportunities`, `opportunity_analysis`, `seen_tickers` | Scout and Analyst output |
| `open_positions`, `closed_positions`, `trades`, `trade_closes` | Portfolio and trade history |
| `portfolio_state`, `portfolio_snapshots`, `run_cycles` | Stored balances and the NAV curve |
| `decisions`, `learnings`, `market_category_context` | Trader decisions, Scribe lessons, series notes |

## Running it (reference only)

The move to `legacy/` broke the virtualenv's absolute paths, so recreate it first:

```bash
cd legacy/backend
python -m venv venv && source venv/bin/activate && pip install -r requirements.txt
python -m coliseum pipeline   # check backend/config.yaml paper_mode first; it was left at false (live)
```

`deploy.sh` and `infra/*.service` assume the old `backend/` path and are not used.

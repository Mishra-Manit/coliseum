"""DB repository for the Kalshi research collector; the caller owns the session and commit."""

import logging
from collections.abc import Iterator, Sequence

from sqlalchemy import select, text
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from coliseum.collectors.models import NewMarket, Observation, Resolution, TrackedMarket
from coliseum.services.supabase.models import CollectorMarket

logger = logging.getLogger(__name__)

# Arbitrary but stable key naming the collector cycle lock across every host.
CYCLE_LOCK_KEY = 7261195382041001

# Only insert_markets is bound-parameter-count-bound: asyncpg caps a statement at 32,767
# parameters, which 14 fields per row hits near 2,340. The array-binding statements chunk
# only to bound statement latency.
CHUNK_SIZE = 500

_INSERT_CHANGED_OBSERVATIONS = text(
    """
    INSERT INTO collector_observations
        (ts, market_id, volume, open_interest, yes_bid, yes_ask, no_bid, no_ask, status)
    SELECT v.ts, v.market_id, v.volume, v.open_interest,
           v.yes_bid, v.yes_ask, v.no_bid, v.no_ask, v.status
    FROM unnest(
        cast(:ts AS timestamptz[]), cast(:market_id AS int[]), cast(:volume AS int[]),
        cast(:open_interest AS int[]), cast(:yes_bid AS smallint[]),
        cast(:yes_ask AS smallint[]), cast(:no_bid AS smallint[]),
        cast(:no_ask AS smallint[]), cast(:status AS text[])
    ) AS v(ts, market_id, volume, open_interest, yes_bid, yes_ask, no_bid, no_ask, status)
    LEFT JOIN LATERAL (
        SELECT o.yes_bid, o.yes_ask, o.no_bid, o.no_ask, o.status
        FROM collector_observations o
        WHERE o.market_id = v.market_id ORDER BY o.ts DESC LIMIT 1
    ) prev ON true
    WHERE (v.yes_bid, v.yes_ask, v.no_bid, v.no_ask, v.status)
       IS DISTINCT FROM (prev.yes_bid, prev.yes_ask, prev.no_bid, prev.no_ask, prev.status)
    ON CONFLICT (market_id, ts) DO NOTHING
    """
)

_APPLY_RESOLUTIONS = text(
    """
    UPDATE collector_markets m
    SET resolved_at = v.resolved_at,
        close_price = v.close_price,
        result = v.result
    FROM unnest(
        cast(:market_id AS int[]), cast(:resolved_at AS timestamptz[]),
        cast(:close_price AS smallint[]), cast(:result AS text[])
    ) AS v(market_id, resolved_at, close_price, result)
    WHERE m.id = v.market_id AND m.resolved_at IS NULL
    """
)


def _chunks[T](rows: Sequence[T], size: int = CHUNK_SIZE) -> Iterator[Sequence[T]]:
    """Yield successive slices of rows, never mutating the input."""
    for start in range(0, len(rows), size):
        yield rows[start : start + size]


async def try_cycle_lock(session: AsyncSession) -> bool:
    """Take the collector advisory lock; False means another host is mid-cycle."""
    result = await session.execute(
        text("SELECT pg_try_advisory_xact_lock(:key)"), {"key": CYCLE_LOCK_KEY}
    )
    return bool(result.scalar_one())


async def observation_staleness_seconds(session: AsyncSession) -> float | None:
    """Seconds since the newest observation, or None when the table is empty."""
    result = await session.execute(
        text("SELECT EXTRACT(EPOCH FROM (now() - max(ts))) FROM collector_observations")
    )
    seconds = result.scalar_one_or_none()
    if seconds is None:
        return None
    return float(seconds)


async def load_tracked(session: AsyncSession) -> dict[tuple[str, str], TrackedMarket]:
    """Load every tracked market keyed by (ticker, side) as id map, dedupe set and work list."""
    result = await session.execute(
        select(
            CollectorMarket.id,
            CollectorMarket.ticker,
            CollectorMarket.side,
            CollectorMarket.close_time,
            CollectorMarket.resolved_at,
        )
    )
    return {
        (row.ticker, row.side): TrackedMarket(
            id=row.id,
            ticker=row.ticker,
            side=row.side,
            close_time=row.close_time,
            resolved=row.resolved_at is not None,
        )
        for row in result
    }


async def insert_markets(session: AsyncSession, rows: Sequence[NewMarket]) -> int:
    """Insert newly banded markets, skipping any (ticker, side) already tracked."""
    if not rows:
        return 0

    # Concurrent multi-row upserts touching the same rows in opposite order deadlock;
    # a stable sort across hosts is free insurance.
    ordered = sorted(rows, key=lambda row: (row.ticker, row.side))

    inserted = 0
    for chunk in _chunks(ordered):
        stmt = (
            pg_insert(CollectorMarket)
            .values([row.model_dump() for row in chunk])
            .on_conflict_do_nothing(index_elements=["ticker", "side"])
        )
        result = await session.execute(stmt)
        inserted += result.rowcount or 0

    logger.info("Inserted %d of %d banded collector markets", inserted, len(ordered))
    return inserted


async def insert_changed_observations(session: AsyncSession, rows: Sequence[Observation]) -> int:
    """Insert only observations whose book or status differs from the market's latest row."""
    if not rows:
        return 0

    written = 0
    for chunk in _chunks(rows):
        params = {
            "ts": [row.ts for row in chunk],
            "market_id": [row.market_id for row in chunk],
            # volume and open_interest are stored but excluded from the change comparison:
            # they tick constantly on any active market, so including them would suppress
            # nothing and make change-only detection meaningless.
            "volume": [row.volume for row in chunk],
            "open_interest": [row.open_interest for row in chunk],
            "yes_bid": [row.yes_bid for row in chunk],
            "yes_ask": [row.yes_ask for row in chunk],
            "no_bid": [row.no_bid for row in chunk],
            "no_ask": [row.no_ask for row in chunk],
            "status": [row.status for row in chunk],
        }
        result = await session.execute(_INSERT_CHANGED_OBSERVATIONS, params)
        written += result.rowcount or 0

    logger.info("Wrote %d changed observations of %d sampled", written, len(rows))
    return written


async def apply_resolutions(session: AsyncSession, rows: Sequence[Resolution]) -> int:
    """Write terminal outcomes onto still-unresolved markets; idempotent across hosts."""
    if not rows:
        return 0

    updated = 0
    for chunk in _chunks(rows):
        params = {
            "market_id": [row.market_id for row in chunk],
            "resolved_at": [row.resolved_at for row in chunk],
            "close_price": [row.close_price for row in chunk],
            "result": [row.result for row in chunk],
        }
        result = await session.execute(_APPLY_RESOLUTIONS, params)
        updated += result.rowcount or 0

    logger.info("Resolved %d of %d collector markets", updated, len(rows))
    return updated

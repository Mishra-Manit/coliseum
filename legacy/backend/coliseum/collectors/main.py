"""Collector orchestration: one sweep-driven cycle under a Postgres advisory lock."""

from __future__ import annotations

import logging
import socket
import time
from datetime import datetime, timezone

import logfire

from coliseum.collectors.models import CycleStats
from coliseum.collectors.plan import band_candidates, plan_cycle, plan_observations
from coliseum.collectors.sweep import fetch_events
from coliseum.config import Settings, get_settings
from coliseum.services.kalshi.client import KalshiClient
from coliseum.services.kalshi.config import KalshiConfig
from coliseum.services.supabase.db import get_db_session
from coliseum.services.supabase.repositories.collector import (
    apply_resolutions,
    insert_changed_observations,
    insert_markets,
    load_tracked,
    observation_staleness_seconds,
    try_cycle_lock,
)

logger = logging.getLogger(__name__)


async def run_once(settings: Settings | None = None) -> CycleStats:
    """Run one sweep -> plan -> write cycle; the whole cycle is one transaction."""
    settings = settings or get_settings()
    cfg = settings.collector

    with logfire.span("collector cycle", host=socket.gethostname()) as span:
        async with KalshiClient(config=KalshiConfig()) as client:
            # The open sweep is the cycle's largest single fetch and needs nothing from
            # Postgres, so it runs before the lock: holding an advisory lock across ~20s
            # of HTTP would idle a Supabase connection in-transaction and block the other
            # host for the whole cycle. The event and resolution fetches stay inside the
            # lock deliberately - both are derived from load_tracked, and taking the lock
            # twice to hoist them would reopen the race the lock exists to close.
            epoch = int(time.time())
            open_markets, sweep_complete = await client.sweep_markets(
                status="open",
                min_close_ts=epoch + cfg.min_close_hours * 3600,
                max_close_ts=epoch + cfg.max_close_hours * 3600,
            )

            async with get_db_session() as session:
                # A plain read, taken before the lock so the host that loses the race
                # still reports cadence drift.
                staleness = await observation_staleness_seconds(session)
                if staleness is None:
                    # inf, not a negative sentinel: an empty table is the end state of a
                    # missing migration and must trip a `staleness > 400s` alert.
                    staleness = float("inf")
                span.set_attribute("staleness_seconds", staleness)

                if not await try_cycle_lock(session):
                    logger.info("Collector cycle skipped: another host holds the lock")
                    span.set_attribute("skipped_locked", True)
                    return CycleStats(skipped_locked=True, staleness_seconds=staleness)

                tracked = await load_tracked(session)

                candidates, event_tickers = band_candidates(open_markets, tracked, cfg)
                events = await fetch_events(
                    client, event_tickers, cfg.event_fetch_concurrency
                )
                unresolved = sorted(
                    {t.ticker for t in tracked.values() if not t.resolved}
                )
                fetched, resolutions_complete = await client.get_markets_by_tickers(
                    unresolved
                )

                # Stamped after the fetches: `now` dates the data, and taking it first
                # would back-date every ts and resolved_at by a whole cycle duration.
                now = datetime.now(timezone.utc)

                plan = plan_cycle(
                    open_markets,
                    candidates,
                    events,
                    fetched,
                    tracked,
                    now,
                    cfg,
                    resolutions_complete=resolutions_complete,
                )

                inserted = await insert_markets(session, plan.new_markets)
                if plan.new_markets:
                    # Re-read for the surrogate ids: ON CONFLICT DO NOTHING ... RETURNING
                    # does not hand back pre-existing rows.
                    tracked = await load_tracked(session)
                    plan = plan.model_copy(
                        update={
                            "observations": plan_observations(open_markets, tracked, now)
                        }
                    )

                written = await insert_changed_observations(session, plan.observations)
                resolved = await apply_resolutions(session, plan.resolutions)
                await session.commit()

        stats = CycleStats(
            markets_seen=len(open_markets),
            markets_inserted=inserted,
            observations_written=written,
            observations_skipped_unchanged=len(plan.observations) - written,
            resolutions_updated=resolved,
            # Kalshi never returns "unavailable"; it is only ever the reaper's marker.
            aged_out=sum(1 for r in plan.resolutions if r.result == "unavailable"),
            events_failed=len(event_tickers) - len(events),
            sweep_complete=sweep_complete,
            resolutions_complete=resolutions_complete,
            staleness_seconds=staleness,
        )

        for name, value in stats.model_dump().items():
            span.set_attribute(name, value)

        logger.info("Collector cycle complete: %s", stats.model_dump())
        return stats

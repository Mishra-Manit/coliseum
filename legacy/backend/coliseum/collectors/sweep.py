"""Kalshi event lookups for one collector cycle: bounded concurrency, per-event isolation."""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Sequence

from coliseum.collectors.models import EventInfo
from coliseum.services.kalshi.client import KalshiClient

logger = logging.getLogger(__name__)


async def _fetch_event(
    client: KalshiClient,
    event_ticker: str,
    sem: asyncio.Semaphore,
) -> EventInfo | None:
    """Fetch one event; None on failure so a 5xx is never mistaken for a blank category."""
    async with sem:
        try:
            event = await client.get_event(event_ticker)
        except Exception as e:
            logger.warning("Event fetch failed for %s: %s", event_ticker, e)
            return None

    return EventInfo(
        event_ticker=event_ticker,
        event_title=event.get("title") or "",
        category=event.get("category") or "",
        series_ticker=event.get("series_ticker") or "",
    )


async def fetch_events(
    client: KalshiClient,
    event_tickers: Sequence[str],
    concurrency: int,
) -> dict[str, EventInfo]:
    """Fetch metadata for this cycle's candidate events; failures are omitted, not blanked."""
    sem = asyncio.Semaphore(concurrency)
    infos = await asyncio.gather(
        *(_fetch_event(client, ticker, sem) for ticker in event_tickers)
    )
    return {info.event_ticker: info for info in infos if info is not None}

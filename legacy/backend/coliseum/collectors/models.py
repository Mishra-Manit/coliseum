"""Row models for the Kalshi research collector."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field


class TrackedMarket(BaseModel):
    """A collector_markets row as the cycle needs it."""

    id: int
    ticker: str
    side: str
    close_time: datetime | None = None
    resolved: bool = False


class Candidate(BaseModel):
    """A market side that passed the band gates, before its event is known."""

    ticker: str
    side: str
    event_ticker: str
    title: str
    subtitle: str
    entry_price: int
    entry_volume: int
    entry_open_interest: int
    close_time: datetime | None = None


class EventInfo(BaseModel):
    """Event metadata carried onto a new market row as immutable entry facts."""

    event_ticker: str
    event_title: str = ""
    category: str = ""
    series_ticker: str = ""


class NewMarket(BaseModel):
    """A (ticker, side) crossing the entry band for the first time."""

    ticker: str
    side: str
    entry_time: datetime
    close_time: datetime | None = None
    entry_price: int
    entry_volume: int = 0
    entry_open_interest: int = 0
    title: str = ""
    subtitle: str = ""
    event_ticker: str = ""
    event_title: str = ""
    series_ticker: str = ""
    category: str = ""


class Observation(BaseModel):
    """One top-of-book sample bound to a collector_markets id."""

    market_id: int
    ts: datetime
    yes_bid: int | None = None
    yes_ask: int | None = None
    no_bid: int | None = None
    no_ask: int | None = None
    volume: int = 0
    open_interest: int = 0
    status: str = ""


class Resolution(BaseModel):
    """Terminal outcome for a tracked market id."""

    market_id: int
    resolved_at: datetime
    close_price: int | None = None
    result: str


class CyclePlan(BaseModel):
    """Everything one cycle intends to write, computed without I/O."""

    new_markets: list[NewMarket] = Field(default_factory=list)
    observations: list[Observation] = Field(default_factory=list)
    resolutions: list[Resolution] = Field(default_factory=list)


class CycleStats(BaseModel):
    """Counters emitted by one collector cycle."""

    markets_seen: int = 0
    markets_inserted: int = 0
    observations_written: int = 0
    observations_skipped_unchanged: int = 0
    resolutions_updated: int = 0
    aged_out: int = 0
    events_failed: int = 0
    sweep_complete: bool = True
    resolutions_complete: bool = True
    # inf is the "no observations yet" sentinel: an OTel span attribute cannot be None,
    # and a negative number hides an empty table from a `staleness > 400s` alert.
    staleness_seconds: float = float("inf")
    skipped_locked: bool = False

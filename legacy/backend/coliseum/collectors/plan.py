"""Pure cycle logic for the research collector: no I/O, `now` is always a parameter."""

from __future__ import annotations

import logging

from datetime import datetime, timedelta, timezone

from coliseum.collectors.models import (
    Candidate,
    CyclePlan,
    EventInfo,
    NewMarket,
    Observation,
    Resolution,
    TrackedMarket,
)
from coliseum.config import CollectorConfig
from coliseum.services.kalshi.models import Market

logger = logging.getLogger(__name__)


def series_of(event_ticker: str) -> str:
    """Derive the series prefix from an event ticker."""
    return event_ticker.partition("-")[0]


def side_qualifies(ask: int | None, bid: int | None, cfg: CollectorConfig) -> bool:
    """Return True when one side sits inside the research entry band."""
    # A 0 price is Kalshi's "no quote", not a real bid/ask.
    if not ask or not bid:
        return False
    if ask < cfg.min_entry_price:
        return False
    if (ask - bid) > cfg.max_spread_cents:
        return False
    return True


def band_candidates(
    open_markets: list[Market],
    tracked: dict[tuple[str, str], TrackedMarket],
    cfg: CollectorConfig,
) -> tuple[list[Candidate], list[str]]:
    """Apply volume/band/spread gates and return candidates plus their distinct events."""
    candidates: list[Candidate] = []
    event_tickers: list[str] = []
    seen_events: set[str] = set()

    for market in open_markets:
        if market.volume < cfg.min_volume:
            continue

        # Both sides are checked: a ticker can cross the band on yes and no.
        sides = (
            ("yes", market.yes_ask, market.yes_bid),
            ("no", market.no_ask, market.no_bid),
        )
        for side, ask, bid in sides:
            if not side_qualifies(ask, bid, cfg):
                continue
            if (market.ticker, side) in tracked:
                continue
            candidates.append(
                Candidate(
                    ticker=market.ticker,
                    side=side,
                    event_ticker=market.event_ticker,
                    title=market.title,
                    subtitle=market.subtitle,
                    entry_price=ask,
                    entry_volume=market.volume,
                    entry_open_interest=market.open_interest,
                    close_time=market.close_time,
                )
            )
            if market.event_ticker and market.event_ticker not in seen_events:
                seen_events.add(market.event_ticker)
                event_tickers.append(market.event_ticker)

    return candidates, event_tickers


def plan_new_markets(
    candidates: list[Candidate],
    events: dict[str, EventInfo],
    now: datetime,
    cfg: CollectorConfig,
) -> list[NewMarket]:
    """Stamp event facts onto candidates, then apply the category gate."""
    allowed = {c.lower() for c in cfg.allowed_categories if c}
    rows: list[NewMarket] = []

    for candidate in candidates:
        info = events.get(candidate.event_ticker)
        if info is None:
            # Entry facts are written once under ON CONFLICT DO NOTHING, so a blank
            # category from a failed event fetch would never be repaired. The candidate
            # is not yet tracked, so skipping simply retries it next cycle.
            continue
        series_ticker = info.series_ticker or series_of(candidate.event_ticker)

        if allowed and info.category.lower() not in allowed:
            continue

        rows.append(
            NewMarket(
                ticker=candidate.ticker,
                side=candidate.side,
                entry_time=now,
                close_time=candidate.close_time,
                entry_price=candidate.entry_price,
                entry_volume=candidate.entry_volume,
                entry_open_interest=candidate.entry_open_interest,
                title=candidate.title,
                subtitle=candidate.subtitle,
                event_ticker=candidate.event_ticker,
                event_title=info.event_title,
                series_ticker=series_ticker,
                category=info.category,
            )
        )

    return rows


def plan_observations(
    open_markets: list[Market],
    tracked: dict[tuple[str, str], TrackedMarket],
    now: datetime,
) -> list[Observation]:
    """One observation per tracked unresolved market present in the sweep."""
    rows: list[Observation] = []

    for market in open_markets:
        for side in ("yes", "no"):
            entry = tracked.get((market.ticker, side))
            if entry is None or entry.resolved:
                continue
            rows.append(
                Observation(
                    market_id=entry.id,
                    # Real sample time, not bucketed: the advisory lock handles concurrency.
                    ts=now,
                    # 0 is Kalshi's "no quote" sentinel; storing it as NULL keeps one
                    # representation of absent, which the change detection depends on.
                    yes_bid=market.yes_bid or None,
                    yes_ask=market.yes_ask or None,
                    no_bid=market.no_bid or None,
                    no_ask=market.no_ask or None,
                    volume=market.volume,
                    open_interest=market.open_interest,
                    status=market.status,
                )
            )

    return rows


def plan_resolutions(
    fetched: list[Market],
    tracked: dict[tuple[str, str], TrackedMarket],
    now: datetime,
) -> list[Resolution]:
    """Turn settled markets into resolution rows; a falsy result means still open."""
    rows: list[Resolution] = []

    for market in fetched:
        result = market.result or ""
        # Kalshi returns "" for unsettled, so this is truthiness, never `is not None`.
        if not result:
            continue

        for side in ("yes", "no"):
            entry = tracked.get((market.ticker, side))
            if entry is None or entry.resolved:
                continue

            if result in ("yes", "no"):
                if result == side:
                    close_price = 100
                else:
                    close_price = 0
            else:
                # scalar / voided: a real outcome with no binary payout.
                close_price = None

            rows.append(
                Resolution(
                    market_id=entry.id,
                    resolved_at=now,
                    close_price=close_price,
                    result=result,
                )
            )

    return rows


def plan_age_outs(
    tracked: dict[tuple[str, str], TrackedMarket],
    seen_tickers: set[str],
    now: datetime,
    cfg: CollectorConfig,
) -> list[Resolution]:
    """Reap markets purged from the V2 endpoint so they stop being polled forever."""
    cutoff = now - timedelta(hours=cfg.purge_after_hours)
    rows: list[Resolution] = []

    for entry in tracked.values():
        if entry.resolved:
            continue
        if entry.close_time is None or entry.close_time >= cutoff:
            continue
        if entry.ticker in seen_tickers:
            continue
        rows.append(
            Resolution(
                market_id=entry.id,
                resolved_at=now,
                close_price=None,
                result="unavailable",
            )
        )

    return rows


def plan_cycle(
    open_markets: list[Market],
    candidates: list[Candidate],
    events: dict[str, EventInfo],
    fetched: list[Market],
    tracked: dict[tuple[str, str], TrackedMarket],
    now: datetime,
    cfg: CollectorConfig,
    resolutions_complete: bool = True,
) -> CyclePlan:
    """Compose one cycle's intended writes from already-fetched data."""
    seen_tickers = {m.ticker for m in open_markets} | {m.ticker for m in fetched}
    requested = {t.ticker for t in tracked.values() if not t.resolved}

    # An age-out candidate is past close_time, so it can never appear in the open sweep:
    # `fetched` is the only thing standing between a live market and a permanent
    # result='unavailable'. The signal has to come from the fetch itself, not from
    # len(fetched): the lookup is one request per 150 tickers, so a partial degradation
    # returns a truthy list while starving 13 of 14 chunks, and apply_resolutions'
    # `resolved_at IS NULL` guard makes the mistake unrecoverable.
    # Settlements that did come back are always safe to write: they are positive
    # evidence. Only the reaper, which infers death from absence, needs the guard.
    resolutions = plan_resolutions(fetched, tracked, now)
    if resolutions_complete or not requested:
        resolutions = resolutions + plan_age_outs(tracked, seen_tickers, now, cfg)
    else:
        logger.warning(
            "Resolution fetch was incomplete for %d tickers; skipping age-out",
            len(requested),
        )

    return CyclePlan(
        new_markets=plan_new_markets(candidates, events, now, cfg),
        observations=plan_observations(open_markets, tracked, now),
        resolutions=resolutions,
    )


def _market(ticker: str, **kwargs: object) -> Market:
    """Build a Market for the self-check with quiet, qualifying defaults."""
    fields = {
        "event_ticker": "KXTEST-26SEP06",
        "title": "t",
        "subtitle": "s",
        "yes_bid": 93,
        "yes_ask": 95,
        "no_bid": 3,
        "no_ask": 5,
        "volume": 5000,
        "open_interest": 4000,
        "status": "active",
    }
    return Market(ticker=ticker, **{**fields, **kwargs})


if __name__ == "__main__":
    cfg = CollectorConfig()
    now = datetime(2026, 9, 6, 12, 0, tzinfo=timezone.utc)

    assert series_of("KXBTCD-26JUL0817-T61249") == "KXBTCD"

    assert side_qualifies(95, 93, cfg)
    assert not side_qualifies(95, 80, cfg), "wide spread must be rejected"
    assert not side_qualifies(85, 84, cfg), "sub-threshold price must be rejected"
    assert not side_qualifies(0, 0, cfg), "an empty book must be rejected"

    good = _market("A")
    thin = _market("B", volume=10)
    candidates, event_tickers = band_candidates([good, thin], {}, cfg)
    assert [c.ticker for c in candidates] == ["A"], candidates
    assert [c.side for c in candidates] == ["yes"]
    assert candidates[0].entry_price == 95
    assert event_tickers == ["KXTEST-26SEP06"]

    both = _market("D", yes_bid=93, yes_ask=95, no_bid=93, no_ask=95)
    two_sided, _ = band_candidates([both], {}, cfg)
    assert [c.side for c in two_sided] == ["yes", "no"], two_sided

    already = {("A", "yes"): TrackedMarket(id=1, ticker="A", side="yes")}
    assert band_candidates([good], already, cfg)[0] == []

    events = {
        "KXTEST-26SEP06": EventInfo(
            event_ticker="KXTEST-26SEP06",
            event_title="Test event",
            category="Crypto",
            series_ticker="KXTEST",
        )
    }
    rows = plan_new_markets(candidates, events, now, cfg)
    assert len(rows) == 1 and rows[0].category == "Crypto"
    assert rows[0].series_ticker == "KXTEST" and rows[0].entry_time == now

    no_series = {"KXTEST-26SEP06": EventInfo(event_ticker="KXTEST-26SEP06", category="Crypto")}
    assert plan_new_markets(candidates, no_series, now, cfg)[0].series_ticker == "KXTEST", (
        "a blank series on the event must fall back to the ticker prefix"
    )

    assert plan_new_markets(candidates, {}, now, cfg) == [], (
        "entry facts are written once, so a failed event fetch must defer, never blank"
    )
    assert plan_new_markets(candidates, {}, now, CollectorConfig(allowed_categories=["Crypto"])) == []

    assert plan_new_markets(candidates, events, now, CollectorConfig(allowed_categories=["Crypto"]))
    assert not plan_new_markets(
        candidates, events, now, CollectorConfig(allowed_categories=["Politics"])
    ), "allowed_categories must drop off-category markets"

    tracked = {
        ("A", "yes"): TrackedMarket(id=1, ticker="A", side="yes"),
        ("A", "no"): TrackedMarket(id=2, ticker="A", side="no"),
        ("Z", "yes"): TrackedMarket(id=3, ticker="Z", side="yes", resolved=True),
    }
    observations = plan_observations([good, _market("Z")], tracked, now)
    assert sorted(o.market_id for o in observations) == [1, 2], observations
    assert observations[0].ts == now and observations[0].yes_ask == 95

    settled_no = plan_resolutions([_market("A", result="no")], tracked, now)
    by_id = {r.market_id: r for r in settled_no}
    assert by_id[2].close_price == 100, "the no side pays 100 when result is no"
    assert by_id[1].close_price == 0
    assert by_id[1].result == "no"

    scalar = plan_resolutions([_market("A", result="scalar")], tracked, now)
    assert all(r.close_price is None for r in scalar), scalar
    assert len(scalar) == 2

    assert plan_resolutions([_market("A", result="")], tracked, now) == [], (
        "an empty result means unsettled: the market stays active"
    )
    assert plan_resolutions([_market("A", result=None)], tracked, now) == []

    stale = {
        ("P", "yes"): TrackedMarket(
            id=9,
            ticker="P",
            side="yes",
            close_time=now - timedelta(hours=80),
        )
    }
    fresh = {
        ("P", "yes"): TrackedMarket(
            id=9,
            ticker="P",
            side="yes",
            close_time=now - timedelta(hours=10),
        )
    }
    aged = plan_age_outs(stale, set(), now, cfg)
    assert len(aged) == 1 and aged[0].result == "unavailable"
    assert aged[0].close_price is None
    assert plan_age_outs(fresh, set(), now, cfg) == [], "inside the window nothing ages out"
    assert plan_age_outs(stale, {"P"}, now, cfg) == [], "a market still in the sweep survives"
    assert plan_age_outs(
        {("P", "yes"): TrackedMarket(id=9, ticker="P", side="yes")}, set(), now, cfg
    ) == [], "no close_time means no age-out"

    plan = plan_cycle([good], candidates, events, [_market("A", result="yes")], tracked, now, cfg)
    assert len(plan.new_markets) == 1
    assert len(plan.observations) == 2
    assert len(plan.resolutions) == 2

    reapable = {**tracked, **stale}
    healthy = plan_cycle(
        [good], [], {}, [_market("A", result="yes")], reapable, now, cfg
    )
    assert sorted(r.result for r in healthy.resolutions) == ["unavailable", "yes", "yes"], (
        "a non-empty resolution fetch must still let the reaper run"
    )

    degraded = plan_cycle([good], [], {}, [], reapable, now, cfg, resolutions_complete=False)
    assert degraded.resolutions == [], (
        "an incomplete resolution fetch for a non-empty request must reap nothing"
    )
    assert len(degraded.observations) == 2, "a degraded fetch must not stop observations"

    partial = plan_cycle(
        [good], [], {}, [_market("A", result="yes")], reapable, now, cfg,
        resolutions_complete=False,
    )
    assert "unavailable" not in [r.result for r in partial.resolutions], (
        "a truthy but incomplete fetch must reap nothing: one good chunk out of fourteen "
        "still leaves the rest of the population unaccounted for"
    )
    assert "yes" in [r.result for r in partial.resolutions], (
        "a settlement that did come back is positive evidence and must still be written; "
        "only the reaper, which infers death from absence, is gated"
    )

    all_resolved = {("Z", "yes"): TrackedMarket(id=3, ticker="Z", side="yes", resolved=True)}
    assert plan_cycle(
        [good], [], {}, [], all_resolved, now, cfg, resolutions_complete=False
    ).resolutions == [], "nothing requested means the empty response is honest, not degraded"

    print("plan.py self-check passed")

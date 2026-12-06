"""SQLAlchemy ORM models mapping to the Supabase schema defined in online_db.md."""

from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    ARRAY,
    Boolean,
    CheckConstraint,
    ForeignKey,
    Identity,
    Integer,
    Numeric,
    PrimaryKeyConstraint,
    SmallInteger,
    Text,
    TIMESTAMP,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from coliseum.memory.enums import LearningCategory
from coliseum.services.supabase.db import Base

_category_values = ", ".join(f"'{v.value}'" for v in LearningCategory)


class Opportunity(Base):
    __tablename__ = "opportunities"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    market_ticker: Mapped[str] = mapped_column(Text, nullable=False)
    event_ticker: Mapped[str] = mapped_column(Text, nullable=False)
    event_title: Mapped[str] = mapped_column(Text, nullable=False)
    market_title: Mapped[str] = mapped_column(Text, nullable=False)
    subtitle: Mapped[str | None] = mapped_column(Text, nullable=True)
    yes_price: Mapped[Decimal] = mapped_column(Numeric(5, 4), nullable=False)
    no_price: Mapped[Decimal] = mapped_column(Numeric(5, 4), nullable=False)
    close_time: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True), nullable=False)
    discovered_at: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True), nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False)
    outcome_status: Mapped[str] = mapped_column(Text, nullable=False)
    risk_level: Mapped[str] = mapped_column(Text, nullable=False)
    action: Mapped[str | None] = mapped_column(Text, nullable=True)
    trader_decision: Mapped[str | None] = mapped_column(Text, nullable=True)
    research_completed_at: Mapped[datetime | None] = mapped_column(TIMESTAMP(timezone=True), nullable=True)
    recommendation_completed_at: Mapped[datetime | None] = mapped_column(TIMESTAMP(timezone=True), nullable=True)
    failed_stage: Mapped[str | None] = mapped_column(Text, nullable=True)
    failure_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    failed_at: Mapped[datetime | None] = mapped_column(TIMESTAMP(timezone=True), nullable=True)
    paper: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))


class OpportunityAnalysis(Base):
    __tablename__ = "opportunity_analysis"

    opportunity_id: Mapped[str] = mapped_column(
        Text, ForeignKey("opportunities.id"), primary_key=True
    )
    rationale: Mapped[str] = mapped_column(Text, nullable=False)
    resolution_source: Mapped[str | None] = mapped_column(Text, nullable=True)
    evidence_bullets: Mapped[list[str]] = mapped_column(
        ARRAY(Text), nullable=False, server_default=text("'{}'::text[]")
    )
    remaining_risks: Mapped[list[str]] = mapped_column(
        ARRAY(Text), nullable=False, server_default=text("'{}'::text[]")
    )
    scout_sources: Mapped[list[str]] = mapped_column(
        ARRAY(Text), nullable=False, server_default=text("'{}'::text[]")
    )
    research_synthesis: Mapped[str | None] = mapped_column(Text, nullable=True)
    trader_tldr: Mapped[str | None] = mapped_column(Text, nullable=True)
    research_duration_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)


class OpenPosition(Base):
    __tablename__ = "open_positions"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    market_ticker: Mapped[str] = mapped_column(Text, nullable=False)
    side: Mapped[str] = mapped_column(Text, nullable=False)
    contracts: Mapped[int] = mapped_column(Integer, nullable=False)
    average_entry: Mapped[Decimal] = mapped_column(Numeric(5, 4), nullable=False)
    current_price: Mapped[Decimal] = mapped_column(Numeric(5, 4), nullable=False)
    opportunity_id: Mapped[str | None] = mapped_column(
        Text, ForeignKey("opportunities.id"), nullable=True
    )
    close_time: Mapped[datetime | None] = mapped_column(
        TIMESTAMP(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True), nullable=False, server_default=text("now()")
    )
    updated_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True), nullable=False, server_default=text("now()")
    )


class ClosedPosition(Base):
    __tablename__ = "closed_positions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    market_ticker: Mapped[str] = mapped_column(Text, nullable=False)
    side: Mapped[str] = mapped_column(Text, nullable=False)
    contracts: Mapped[int] = mapped_column(Integer, nullable=False)
    entry_price: Mapped[Decimal] = mapped_column(Numeric(5, 4), nullable=False)
    exit_price: Mapped[Decimal] = mapped_column(Numeric(5, 4), nullable=False)
    pnl: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    opportunity_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    closed_at: Mapped[datetime | None] = mapped_column(TIMESTAMP(timezone=True), nullable=True)
    entry_rationale: Mapped[str | None] = mapped_column(Text, nullable=True)


class Trade(Base):
    __tablename__ = "trades"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    position_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    opportunity_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    market_ticker: Mapped[str] = mapped_column(Text, nullable=False)
    side: Mapped[str] = mapped_column(Text, nullable=False)
    action: Mapped[str] = mapped_column(Text, nullable=False)
    contracts: Mapped[int] = mapped_column(Integer, nullable=False)
    price: Mapped[Decimal] = mapped_column(Numeric(5, 4), nullable=False)
    total: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    paper: Mapped[bool] = mapped_column(Boolean, nullable=False)
    executed_at: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True), nullable=False)


class TradeClose(Base):
    __tablename__ = "trade_closes"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    opportunity_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    market_ticker: Mapped[str] = mapped_column(Text, nullable=False)
    side: Mapped[str] = mapped_column(Text, nullable=False)
    contracts: Mapped[int] = mapped_column(Integer, nullable=False)
    entry_price: Mapped[Decimal] = mapped_column(Numeric(5, 4), nullable=False)
    exit_price: Mapped[Decimal] = mapped_column(Numeric(5, 4), nullable=False)
    pnl: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    entry_rationale: Mapped[str | None] = mapped_column(Text, nullable=True)
    closed_at: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True), nullable=False)


class PortfolioState(Base):
    __tablename__ = "portfolio_state"
    __table_args__ = (
        CheckConstraint("id = 1", name="ck_portfolio_state_singleton"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, server_default=text("1"))
    cash_balance: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    positions_value: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    total_value: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True), nullable=False, server_default=text("now()")
    )


class PortfolioSnapshot(Base):
    __tablename__ = "portfolio_snapshots"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    total_value: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    cash_balance: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    positions_value: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    open_positions: Mapped[int] = mapped_column(Integer, nullable=False)
    realized_pnl: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    snapshot_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True), nullable=False, server_default=text("now()")
    )


class SeenTicker(Base):
    __tablename__ = "seen_tickers"

    ticker: Mapped[str] = mapped_column(Text, primary_key=True)
    first_seen_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True), nullable=False, server_default=text("now()")
    )


class Decision(Base):
    __tablename__ = "decisions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    ts: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True), nullable=False)
    opportunity_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    ticker: Mapped[str] = mapped_column(Text, nullable=False)
    action: Mapped[str] = mapped_column(Text, nullable=False)
    price: Mapped[Decimal] = mapped_column(Numeric(5, 4), nullable=False)
    contracts: Mapped[int] = mapped_column(Integer, nullable=False)
    confidence: Mapped[Decimal] = mapped_column(Numeric(5, 4), nullable=False)
    reasoning: Mapped[str] = mapped_column(Text, nullable=False)
    tldr: Mapped[str | None] = mapped_column(Text, nullable=True)
    execution_status: Mapped[str] = mapped_column(Text, nullable=False)


class RunCycle(Base):
    __tablename__ = "run_cycles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    cycle_at: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True), nullable=False)
    duration_seconds: Mapped[int] = mapped_column(Integer, nullable=False)
    scout_scanned: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    scout_found: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    analyst_results: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    trader_results: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    cash_balance: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    positions_value: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    total_value: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    open_positions: Mapped[int | None] = mapped_column(Integer, nullable=True)
    errors: Mapped[list[str]] = mapped_column(
        ARRAY(Text), nullable=False, server_default=text("'{}'::text[]")
    )


class MarketCategoryContext(Base):
    __tablename__ = "market_category_context"

    category_key: Mapped[str] = mapped_column(Text, primary_key=True)
    label: Mapped[str] = mapped_column(Text, nullable=False)
    resolution_desc_template: Mapped[str] = mapped_column(Text, nullable=False)
    uses_slug: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))
    resolution_rules: Mapped[str] = mapped_column(Text, nullable=False)
    known_disputes: Mapped[str] = mapped_column(Text, nullable=False)
    edge_cases: Mapped[str] = mapped_column(Text, nullable=False)
    risk_questions: Mapped[list] = mapped_column(JSONB, nullable=False)
    sources: Mapped[list] = mapped_column(JSONB, nullable=False, server_default=text("'[]'::jsonb"))
    last_refreshed_at: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True), nullable=False)
    refresh_duration_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)


class Learning(Base):
    __tablename__ = "learnings"
    __table_args__ = (
        CheckConstraint(
            f"category IN ({_category_values})",
            name="ck_learnings_category",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    category: Mapped[str] = mapped_column(Text, nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True), nullable=False, server_default=text("now()")
    )
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))


class CollectorMarket(Base):
    __tablename__ = "collector_markets"
    __table_args__ = (
        UniqueConstraint("ticker", "side", name="uq_collector_markets_ticker_side"),
        # Kalshi returns result='scalar' and voided results with no close price, so the
        # resolution pair is biconditional while close_price stays independently nullable.
        CheckConstraint(
            "num_nonnulls(resolved_at, result) IN (0, 2)",
            name="ck_collector_markets_resolution_pair",
        ),
        CheckConstraint(
            "close_price IS NULL OR resolved_at IS NOT NULL",
            name="ck_collector_markets_close_price_resolved",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, Identity(always=True), primary_key=True)
    ticker: Mapped[str] = mapped_column(Text, nullable=False)
    side: Mapped[str] = mapped_column(Text, nullable=False)
    entry_time: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True), nullable=False)
    close_time: Mapped[datetime | None] = mapped_column(TIMESTAMP(timezone=True), nullable=True)
    entry_price: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    entry_volume: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    entry_open_interest: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("0")
    )
    title: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("''"))
    subtitle: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("''"))
    event_ticker: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("''"))
    event_title: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("''"))
    series_ticker: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("''"))
    category: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("''"))
    resolved_at: Mapped[datetime | None] = mapped_column(TIMESTAMP(timezone=True), nullable=True)
    result: Mapped[str | None] = mapped_column(Text, nullable=True)
    close_price: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)


class CollectorObservation(Base):
    __tablename__ = "collector_observations"
    # The composite PK is uniqueness guard, change-detection lookup index, and FK cascade
    # index at once; a surrogate id plus a separate unique would be a second index for nothing.
    __table_args__ = (PrimaryKeyConstraint("market_id", "ts", name="pk_collector_observations"),)

    # Columns declared largest-alignment-first to avoid padding on the high-row-count table.
    ts: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True), nullable=False)
    market_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("collector_markets.id", ondelete="CASCADE"), nullable=False
    )
    volume: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    open_interest: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    yes_bid: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    yes_ask: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    no_bid: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    no_ask: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("''"))

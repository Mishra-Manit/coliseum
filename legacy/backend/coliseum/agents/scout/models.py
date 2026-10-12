"""Data models for the Scout agent."""

from pydantic import BaseModel, Field

from coliseum.config import Settings
from coliseum.domain.opportunity import OpportunitySignal


class ScoutDependencies(BaseModel):
    """Dependencies injected into Scout agent."""

    model_config = {"arbitrary_types_allowed": True}

    settings: Settings
    prefetched_markets: list[dict] = Field(
        description="Pre-fetched Scout candidate dataset with actionable entry-side fields"
    )


class ScoutSelection(BaseModel):
    """One market the Scout selected, with its qualitative assessment.

    Deliberately carries no market facts. Prices, titles, tickers and timestamps are
    filled in from the prefetched candidate the agent points at, so the agent never
    has to transcribe data the system already holds.
    """

    market_ticker: str = Field(
        description="The `ticker` value of the chosen candidate, copied character-for-character from PREFETCHED_MARKETS_JSON"
    )
    rationale: str = Field(
        description="1-2 sentence prose summary of why this market qualifies. No URLs, no risk labels."
    )
    outcome_status: str = Field(description="CONFIRMED | NEAR-DECIDED | STRONGLY FAVORED")
    risk_level: str = Field(description="NEGLIGIBLE | LOW | MODERATE | HIGH")
    resolution_source: str = Field(description="One sentence on the resolution mechanism")
    evidence_bullets: list[str] = Field(
        default_factory=list, description="2-4 specific quantitative facts supporting the selection"
    )
    remaining_risks: list[str] = Field(
        default_factory=list, description="1-3 brief risk items"
    )
    scout_sources: list[str] = Field(
        default_factory=list, description="At least one real https:// URL from research"
    )


class ScoutAgentOutput(BaseModel):
    """Raw agent output: which candidate to take, and why."""

    opportunities: list[ScoutSelection] = Field(
        description="0 or 1 selected candidates. Empty when no candidate passes the checklist."
    )
    scan_summary: str = Field(
        description="Brief 2-3 sentence summary covering candidate quality and any notable rejections"
    )


class ScoutOutput(BaseModel):
    """Resolved Scout scan result, assembled in code from the agent's selections."""

    opportunities: list[OpportunitySignal]
    scan_summary: str
    markets_scanned: int
    opportunities_found: int
    filtered_out: int

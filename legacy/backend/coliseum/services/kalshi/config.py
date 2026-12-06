from pydantic import BaseModel


class KalshiConfig(BaseModel):
    """Configuration for Kalshi API client."""

    base_url: str = "https://api.elections.kalshi.com/trade-api/v2"
    timeout_seconds: float = 30.0
    max_connections: int = 100
    max_keepalive_connections: int = 20
    default_page_size: int = 200
    # Separate from default_page_size: live-trading call sites clamp against that
    # one, and /markets accepts up to 1000 per page for bulk sweeps.
    sweep_page_size: int = 1000
    max_retries: int = 3

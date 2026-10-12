"""LLM Provider and Model Enums for easy model selection and hotswapping."""

from enum import StrEnum


class OpenAIModel(StrEnum):
    """OpenAI models available via API."""

    GPT_5_4 = "gpt-5.4"
    GPT_5_2 = "gpt-5.2"
    GPT_5_MINI = "gpt-5-mini"
    GPT_5_NANO = "gpt-5-nano"


class AnthropicModel(StrEnum):
    """Anthropic Claude models available via API."""

    CLAUDE_OPUS_4_5 = "claude-opus-4-5"
    CLAUDE_SONNET_4_5 = "claude-sonnet-4-5"
    CLAUDE_HAIKU_4_5 = "claude-haiku-4-5"


class FireworksModel(StrEnum):
    """Fireworks AI models available via API."""

    LLAMA_3_3_70B_INSTRUCT = "accounts/fireworks/models/llama-v3p3-70b-instruct"
    LLAMA_3_1_405B_INSTRUCT = "accounts/fireworks/models/llama-v3p1-405b-instruct"
    LLAMA_3_1_70B_INSTRUCT = "accounts/fireworks/models/llama-v3p1-70b-instruct"
    LLAMA_3_1_8B_INSTRUCT = "accounts/fireworks/models/llama-v3p1-8b-instruct"

    # DeepSeek
    DEEPSEEK_V3_2 = "accounts/fireworks/models/deepseek-v3p2"

    # Kimi
    KIMI_K_2_5 = "accounts/fireworks/models/kimi-k2p5"


class GrokModel(StrEnum):
    """xAI Grok models available via API."""

    # grok-4.6/4.5/4.3 are hybrid reasoning models. "Non-reasoning" behavior
    # is achieved by pinning reasoning effort to its lowest tier in the xAI model
    # settings; true reasoning='none' requires xai_sdk with EFFORT_NONE.
    GROK_4_6 = "grok-4.6"
    GROK_4_5 = "grok-4.5"
    GROK_4_3 = "grok-4.3"
    GROK_4_20_REASONING = "grok-4.20-0309-reasoning"
    GROK_4_20_NON_REASONING = "grok-4.20-0309-non-reasoning"
    GROK_4_20_MULTI_AGENT = "grok-4.20-multi-agent-0309"


def get_model_string(model: OpenAIModel | AnthropicModel | FireworksModel | GrokModel) -> str:
    """Get the API model string for any supported model."""
    if isinstance(model, OpenAIModel):
        return f"openai-responses:{model.value}"
    elif isinstance(model, AnthropicModel):
        return f"anthropic:{model.value}"
    elif isinstance(model, FireworksModel):
        return f"fireworks:{model.value}"
    elif isinstance(model, GrokModel):
        return f"xai:{model.value}"
    return model.value

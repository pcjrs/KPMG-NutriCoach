from pydantic_settings import BaseSettings
from functools import lru_cache
from typing import List
from pathlib import Path
from dotenv import load_dotenv
import os

# Load .env file explicitly for os.getenv to work
env_path = Path(__file__).parent.parent / ".env"
load_dotenv(env_path)


class Settings(BaseSettings):
    supabase_url: str
    supabase_anon_key: str
    supabase_service_role_key: str  # For write operations (bypasses RLS)
    supabase_jwt_secret: str
    n8n_base_url: str = "https://n8n.kaso.ca"

    # Single key for backwards compatibility (optional if using numbered keys)
    gemini_api_key: str = ""

    @property
    def google_api_key(self) -> str:
        """Alias for gemini_api_key for backwards compatibility"""
        return self.gemini_api_key

    class Config:
        env_file = ".env"
        case_sensitive = False
        extra = "ignore"  # Allow extra env vars (GEMINI_API_KEY_1, etc.)


def load_gemini_api_keys() -> List[str]:
    """
    Load all Gemini API keys from environment variables.

    Scans for GEMINI_API_KEY_1, GEMINI_API_KEY_2, etc. until no more are found.
    Falls back to single GEMINI_API_KEY if numbered keys not present.

    Returns:
        List of API keys (at least one)
    """
    keys = []

    # Scan for numbered keys: GEMINI_API_KEY_1, GEMINI_API_KEY_2, ...
    i = 1
    while True:
        key = os.getenv(f"GEMINI_API_KEY_{i}")
        if key:
            keys.append(key)
            i += 1
        else:
            break

    # Fallback to single key if no numbered keys found
    if not keys:
        single_key = os.getenv("GEMINI_API_KEY")
        if single_key:
            keys.append(single_key)

    if not keys:
        raise ValueError(
            "No Gemini API keys found. "
            "Set GEMINI_API_KEY_1, GEMINI_API_KEY_2, etc. in .env"
        )

    return keys


@lru_cache()
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
gemini_api_keys = load_gemini_api_keys()

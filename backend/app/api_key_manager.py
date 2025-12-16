"""
Gemini API Key Manager with automatic fallback rotation.

Handles quota exhaustion (429 errors) by rotating through multiple API keys.
Keys are loaded dynamically from environment variables: GEMINI_API_KEY_1, GEMINI_API_KEY_2, etc.
"""

import google.generativeai as genai
from typing import List, Optional
import logging

logger = logging.getLogger(__name__)


class GeminiKeyManager:
    """Manages multiple Gemini API keys with automatic rotation on quota errors."""

    def __init__(self, keys: List[str]):
        """
        Initialize the key manager with a list of API keys.

        Args:
            keys: List of Gemini API keys (must have at least one)
        """
        if not keys:
            raise ValueError("At least one API key is required")

        self._keys = keys
        self._current_index = 0
        self._exhausted_keys: set = set()

        # Configure with the first key
        self.configure_genai()
        logger.info(f"GeminiKeyManager initialized with {len(keys)} API key(s)")

    @property
    def current_key(self) -> str:
        """Get the current active API key."""
        return self._keys[self._current_index]

    @property
    def current_key_number(self) -> int:
        """Get the current key number (1-indexed for user display)."""
        return self._current_index + 1

    @property
    def total_keys(self) -> int:
        """Get total number of available keys."""
        return len(self._keys)

    @property
    def available_keys_count(self) -> int:
        """Get number of keys not yet exhausted."""
        return len(self._keys) - len(self._exhausted_keys)

    def configure_genai(self) -> None:
        """Apply the current API key to the genai library."""
        genai.configure(api_key=self.current_key)
        logger.debug(f"Configured genai with key #{self.current_key_number}")

    def rotate_to_next_key(self) -> bool:
        """
        Rotate to the next available API key.

        Returns:
            True if rotation successful, False if all keys exhausted
        """
        # Mark current key as exhausted
        self._exhausted_keys.add(self._current_index)
        logger.warning(f"API key #{self.current_key_number} marked as exhausted (quota exceeded)")

        # Find next non-exhausted key
        for i in range(len(self._keys)):
            next_index = (self._current_index + 1 + i) % len(self._keys)
            if next_index not in self._exhausted_keys:
                self._current_index = next_index
                self.configure_genai()
                logger.info(f"Rotated to API key #{self.current_key_number}")
                return True

        logger.error("All API keys exhausted - no fallback available")
        return False

    def handle_quota_error(self) -> bool:
        """
        Handle a quota exceeded error by rotating keys.

        Call this when you receive a 429/ResourceExhausted error.

        Returns:
            True if rotation successful and retry should be attempted,
            False if all keys exhausted
        """
        return self.rotate_to_next_key()

    def reset_exhausted_keys(self) -> None:
        """
        Reset all keys to available status.

        Call this periodically (e.g., daily) to allow keys to recover quota.
        """
        self._exhausted_keys.clear()
        self._current_index = 0
        self.configure_genai()
        logger.info("All API keys reset to available status")

    def get_status(self) -> dict:
        """Get current status of all keys for monitoring."""
        return {
            "total_keys": self.total_keys,
            "current_key_number": self.current_key_number,
            "exhausted_count": len(self._exhausted_keys),
            "available_count": self.available_keys_count,
            "all_exhausted": self.available_keys_count == 0
        }


# Global instance - will be initialized by config
key_manager: Optional[GeminiKeyManager] = None


def initialize_key_manager(keys: List[str]) -> GeminiKeyManager:
    """Initialize the global key manager instance."""
    global key_manager
    key_manager = GeminiKeyManager(keys)
    return key_manager


def get_key_manager() -> GeminiKeyManager:
    """Get the global key manager instance."""
    if key_manager is None:
        raise RuntimeError("GeminiKeyManager not initialized. Call initialize_key_manager first.")
    return key_manager

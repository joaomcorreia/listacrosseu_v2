"""Local draft profile with ONLY the existing development AI configuration loaded."""
import os
from pathlib import Path
from decouple import RepositoryEnv

# The integration profile deliberately disables AI. Capture only explicit AI
# process configuration before importing it; never load deployment destinations.
_keys = ("OPENAI_API_KEY", "OPENAI_API_URL", "OPENAI_MODEL", "AI_SUGGESTIONS_MODEL", "AI_SUGGESTIONS_ENABLED")
_explicit = {key: os.environ[key] for key in _keys if key in os.environ}
from .generated_engine_integration import *  # noqa: F403,E402

_file = Path(__file__).resolve().parents[2] / ".env"
_local = RepositoryEnv(str(_file)).data if _file.is_file() else {}
for _key in _keys:
    if _key in _explicit or _key in _local:
        os.environ[_key] = _explicit.get(_key, _local.get(_key, ""))
os.environ["AI_SUGGESTIONS_ENABLED"] = _explicit.get("AI_SUGGESTIONS_ENABLED", _local.get("AI_SUGGESTIONS_ENABLED", "1"))

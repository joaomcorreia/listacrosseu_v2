"""Existing regression suite with an in-memory DB and no external services."""
from .generated_engine_local import *  # noqa: F403
import os

# Existing provider unit tests supply their own fake key and mock urlopen.
os.environ["AI_SUGGESTIONS_ENABLED"] = "1"
os.environ["OPENAI_API_KEY"] = ""

ROOT_URLCONF = "listacrosseu_backend.urls"
GENERATED_ENGINE_LOCAL = False
PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]

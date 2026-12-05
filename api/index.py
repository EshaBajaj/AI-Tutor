"""Vercel serverless entry point: the whole FastAPI app as one Python function.
vercel.json routes /api/* here; the React build in public/ is served by Vercel's CDN."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.main import app  # noqa: E402,F401
